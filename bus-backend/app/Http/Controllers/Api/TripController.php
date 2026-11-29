<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Bus;
use App\Models\Notification;
use App\Models\Presence;
use App\Models\Student;
use App\Models\Trip;
use App\Models\TripDriverAssignment;
use App\Services\AdminNotificationRecipients;
use App\Services\AuditLogger;
use App\Services\FirebaseService;
use App\Services\NotificationBroadcaster;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

class TripController extends Controller
{
    public function start(Request $request, NotificationBroadcaster $broadcaster, AdminNotificationRecipients $adminRecipients): JsonResponse
    {
        $schoolId = (int) $request->user()->school_id;

        $validated = $request->validate([
            'busId' => ['required', 'integer', $this->tenantExists('buses', $schoolId)],
            'type' => ['nullable', Rule::in(['aller', 'retour'])],
            'tripId' => ['nullable', 'integer', $this->tenantExists('trips', $schoolId)],
        ]);

        $driver = $request->user();

        if (! empty($validated['tripId'])) {
            $scheduledCheck = Trip::query()
                ->where('school_id', $schoolId)
                ->where('id', $validated['tripId'])
                ->where('bus_id', $validated['busId'])
                ->where('status', 'scheduled')
                ->first();

            if ($scheduledCheck && (int) $scheduledCheck->driver_id !== (int) $driver->id) {
                return response()->json(['message' => 'This scheduled trip is assigned to another driver.'], 403);
            }
        }

        [$bus, $trip, $staleActiveTrip] = DB::transaction(function () use ($schoolId, $validated, $driver) {
            $scheduledTrip = ! empty($validated['tripId'])
                ? Trip::query()
                    ->where('school_id', $schoolId)
                    ->where('id', $validated['tripId'])
                    ->where('bus_id', $validated['busId'])
                    ->where('status', 'scheduled')
                    ->where('driver_id', $driver->id)
                    ->lockForUpdate()
                    ->first()
                : null;

            $busQuery = Bus::query()
                ->where('school_id', $schoolId)
                ->where('id', $validated['busId'])
                ->lockForUpdate();

            if (! $scheduledTrip) {
                $busQuery->where('driver_id', $driver->id);
            }

            $bus = $busQuery->firstOrFail();

            $bus->load(['students.parent', 'activeTrip']);
            $staleActiveTrip = $bus->activeTrip;

            // Force-complete any active trip so a fresh one can be created.
            if ($staleActiveTrip) {
                $staleActiveTrip->update(['status' => 'completed', 'completed_at' => now()]);
            }

            // Reset all students to waiting before starting a new trip
            $bus->students()->update(['status' => 'waiting']);

            if ($scheduledTrip) {
                $scheduledTrip->update([
                    'status' => 'in_progress',
                    'started_at' => now(),
                ]);
                $trip = $scheduledTrip;
            } else {
                $trip = $driver->startTrip($bus, $validated['type'] ?? 'aller');
            }

            $bus->update([
                'trip_status' => 'in_progress',
                'trip_started_at' => now(),
                'trip_completed_at' => null,
            ]);

            TripDriverAssignment::create([
                'school_id' => $bus->school_id,
                'trip_id' => $trip->id,
                'driver_id' => $driver->id,
                'bus_id' => $bus->id,
                'from_at' => now(),
                'changed_by' => $driver->id,
            ]);

            // Bulk-insert presence records for all students assigned to this bus
            $presenceRows = $bus->students->map(fn (Student $student) => [
                'school_id' => $bus->school_id,
                'student_id' => $student->id,
                'trip_id' => $trip->id,
                'status' => 'waiting',
                'recorded_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ])->all();

            if (count($presenceRows)) {
                DB::table('presences')->insert($presenceRows);
            }

            return [$bus, $trip, $staleActiveTrip];
        });

        $notifications = [];
        $now = now();
        $tripStartedMessage = $trip->type === 'retour'
            ? "{$bus->bus_name} is returning from school."
            : "{$bus->bus_name} has started the route to school.";

        foreach ($bus->students as $student) {
            if ($student->parent_id) {
                $notifications[] = [
                    'recipient_user_id' => $student->parent_id,
                    'school_id' => $bus->school_id,
                    'parent_id' => $student->parent_id,
                    'student_id' => $student->id,
                    'bus_id' => $bus->id,
                    'trip_id' => $trip->id,
                    'created_by_user_id' => $driver->id,
                    'type' => 'trip_started',
                    'title' => 'Trip started',
                    'message' => $tripStartedMessage,
                    'date_envoi' => $now,
                    'payload' => json_encode([
                        'studentName' => $student->full_name,
                        'busName' => $bus->bus_name,
                        'tripType' => $trip->type,
                    ]),
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }
        }

        foreach ($adminRecipients->activeForSchool((int) $bus->school_id) as $admin) {
            $notifications[] = [
                'recipient_user_id' => $admin->id,
                'school_id' => $bus->school_id,
                'parent_id' => null,
                'student_id' => null,
                'bus_id' => $bus->id,
                'trip_id' => $trip->id,
                'created_by_user_id' => $driver->id,
                'type' => 'trip_started',
                'title' => 'Trajet demarre',
                'message' => "{$bus->bus_name} a commence sa tournee.",
                'date_envoi' => $now,
                'payload' => json_encode([
                    'busName' => $bus->bus_name,
                    'driverName' => $driver->name,
                ]),
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        $this->createAndBroadcastNotifications($notifications, $broadcaster);

        if ($staleActiveTrip) {
            $this->projectRealtime('trip_stale_completed', [
                'trip_id' => (int) $staleActiveTrip->id,
                'bus_id' => (int) $bus->id,
                'school_id' => (int) $bus->school_id,
            ], fn (FirebaseService $firebase) => $firebase->completeTrip(
                (int) $bus->id,
                (int) $staleActiveTrip->id,
                (int) $bus->school_id
            ));
        }

        $this->projectRealtime('trip_started', [
            'trip_id' => (int) $trip->id,
            'bus_id' => (int) $bus->id,
            'school_id' => (int) $bus->school_id,
        ], fn (FirebaseService $firebase) => $firebase->projectTripStarted($trip));

        return response()->json([
            'message' => 'Trip started.',
            'tripId' => (string) $trip->id,
            'trip' => [
                'id' => (string) $trip->id,
                'status' => $trip->status,
                'type' => $trip->type,
                'tripDate' => optional($trip->trip_date)->toDateString(),
                'startedAt' => optional($trip->started_at)->toIso8601String(),
            ],
        ], 201);
    }

    public function finalize(Request $request, Trip $trip, NotificationBroadcaster $broadcaster, AdminNotificationRecipients $adminRecipients): JsonResponse
    {
        $schoolId = (int) $request->user()->school_id;

        $validated = $request->validate([
            'attendance' => ['required', 'array', 'min:1'],
            'attendance.*.student_id' => ['required', 'integer', $this->tenantExists('students', $schoolId)],
            'attendance.*.status' => ['required', Rule::in(['waiting', 'mounted', 'absent', 'dropped'])],
            'attendance.*.recorded_at' => ['nullable', 'date'],
            'final_location' => ['nullable', 'array'],
            'final_location.lat' => ['required_with:final_location', 'numeric', 'between:-90,90'],
            'final_location.lng' => ['required_with:final_location', 'numeric', 'between:-180,180'],
        ]);

        $driver = $request->user();
        $trip->loadMissing(['bus.students.parent', 'driver']);

        if ((int) $trip->driver_id !== (int) $driver->id) {
            return response()->json(['message' => 'You are not allowed to finalize this trip.'], 403);
        }

        if (! in_array($trip->status, Trip::ACTIVE_STATUSES, true)) {
            return response()->json(['message' => 'This trip is not active.'], 409);
        }

        $attendanceRows = collect($validated['attendance'])
            ->map(fn (array $entry) => [
                'student_id' => (int) $entry['student_id'],
                'school_id' => $trip->school_id,
                'trip_id' => (int) $trip->id,
                'status' => $entry['status'],
                'recorded_at' => !empty($entry['recorded_at'])
                    ? \Illuminate\Support\Carbon::parse($entry['recorded_at'])
                    : now(),
            ])
            ->values();

        $allowedStudentIds = $trip->bus->students->pluck('id')->map(fn ($id) => (int) $id)->all();
        $invalidStudentIds = $attendanceRows
            ->pluck('student_id')
            ->reject(fn (int $studentId) => in_array($studentId, $allowedStudentIds, true))
            ->values();

        if ($invalidStudentIds->isNotEmpty()) {
            return response()->json([
                'message' => 'One or more students are not assigned to this bus.',
                'studentIds' => $invalidStudentIds->all(),
            ], 422);
        }

        DB::transaction(function () use ($trip, $attendanceRows, $validated) {
            DB::table('presences')->upsert(
                $attendanceRows->all(),
                ['student_id', 'trip_id'],
                ['school_id', 'status', 'recorded_at']
            );

            Student::query()
                ->where('school_id', $trip->school_id)
                ->whereIn('id', $attendanceRows->pluck('student_id')->all())
                ->get()
                ->each(function (Student $student) use ($attendanceRows): void {
                    $status = $attendanceRows->firstWhere('student_id', (int) $student->id)['status'] ?? null;
                    if ($status !== null) {
                        $student->update(['status' => $status]);
                    }
                });

            $trip->update([
                'status' => 'completed',
                'completed_at' => now(),
            ]);

            $trip->bus->update([
                'trip_status' => 'completed',
                'trip_completed_at' => now(),
                'latitude_actuelle' => $validated['final_location']['lat'] ?? $trip->bus->latitude_actuelle,
                'longitude_actuelle' => $validated['final_location']['lng'] ?? $trip->bus->longitude_actuelle,
            ]);
        });

        $notifications = [];
        $now = now();

        foreach ($trip->bus->students as $student) {
            $status = $attendanceRows->firstWhere('student_id', (int) $student->id)['status'] ?? null;
            if (!$status || !$student->parent_id) {
                continue;
            }

            $message = ($status === 'dropped')
                ? ($trip->type === 'retour' ? "{$student->full_name} has arrived home." : "{$student->full_name} has arrived at school.")
                : "{$student->full_name} was finalized as {$status}.";

            $notifications[] = [
                'recipient_user_id' => $student->parent_id,
                'school_id' => $trip->school_id,
                'parent_id' => $student->parent_id,
                'student_id' => $student->id,
                'bus_id' => $trip->bus_id,
                'trip_id' => $trip->id,
                'created_by_user_id' => $driver->id,
                'type' => 'trip_finalized',
                'title' => 'Trip finalized',
                'message' => $message,
                'date_envoi' => $now,
                'payload' => json_encode([
                    'studentName' => $student->full_name,
                    'busName' => $trip->bus->bus_name,
                    'tripType' => $trip->type,
                    'studentStatus' => $status,
                ]),
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        foreach ($adminRecipients->activeForSchool((int) $trip->school_id) as $admin) {
            $notifications[] = [
                'recipient_user_id' => $admin->id,
                'school_id' => $trip->school_id,
                'parent_id' => null,
                'student_id' => null,
                'bus_id' => $trip->bus_id,
                'trip_id' => $trip->id,
                'created_by_user_id' => $driver->id,
                'type' => 'trip_completed',
                'title' => 'Trajet termine',
                'message' => "{$trip->bus->bus_name} a termine la tournee.",
                'date_envoi' => $now,
                'payload' => json_encode([
                    'busName' => $trip->bus->bus_name,
                    'driverName' => $driver->name,
                    'tripId' => (string) $trip->id,
                ]),
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        $this->createAndBroadcastNotifications($notifications, $broadcaster);

        $this->projectRealtime('trip_finalized', [
            'trip_id' => (int) $trip->id,
            'bus_id' => (int) $trip->bus_id,
            'school_id' => (int) $trip->school_id,
        ], fn (FirebaseService $firebase) => $firebase->completeTrip(
            (int) $trip->bus_id,
            (int) $trip->id,
            (int) $trip->school_id
        ));

        return response()->json([
            'message' => 'Trip finalized.',
            'tripId' => (string) $trip->id,
            'presencesCount' => $attendanceRows->count(),
        ]);
    }

    public function pingLocation(Request $request, NotificationBroadcaster $broadcaster): JsonResponse
    {
        $schoolId = (int) $request->user()->school_id;

        $validated = $request->validate([
            'tripId' => ['required', 'integer', $this->tenantExists('trips', $schoolId)],
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'currentTargetId' => ['nullable', 'integer', $this->tenantExists('students', $schoolId)],
            'capturedAt' => ['nullable', 'date'],
            'idempotencyKey' => ['nullable', 'string', 'max:100'],
        ]);

        $driver = $request->user();
        $trip = Trip::query()
            ->where('school_id', $schoolId)
            ->with('bus')
            ->where('id', $validated['tripId'])
            ->where('driver_id', $driver->id)
            ->whereIn('status', Trip::ACTIVE_STATUSES)
            ->firstOrFail();

        if (! empty($validated['idempotencyKey'])) {
            $dedupKey = "gps_ping:{$trip->id}:".sha1($validated['idempotencyKey']);
            if (! Cache::add($dedupKey, true, 300)) {
                return response()->json([
                    'deduplicated' => true,
                    'alerts' => [],
                ]);
            }
        }

        $receivedAt = now();
        $capturedAt = ! empty($validated['capturedAt'])
            ? Carbon::parse($validated['capturedAt'])->utc()
            : $receivedAt;

        // Update bus live coordinates & timestamps
        $trip->bus->update([
            'latitude_actuelle' => $validated['latitude'],
            'longitude_actuelle' => $validated['longitude'],
            'last_location_captured_at' => $capturedAt,
            'last_location_received_at' => $receivedAt,
        ]);

        $this->projectRealtime('trip_location_updated', [
            'trip_id' => (int) $trip->id,
            'bus_id' => (int) $trip->bus_id,
            'school_id' => (int) $trip->school_id,
            'latitude' => (float) $validated['latitude'],
            'longitude' => (float) $validated['longitude'],
            'captured_at' => $capturedAt->toISOString(),
            'received_at' => $receivedAt->toISOString(),
        ], fn (FirebaseService $firebase) => $firebase->updateTripLocation(
            $trip,
            (float) $validated['latitude'],
            (float) $validated['longitude'],
            $capturedAt->toISOString()
        ));

        $alerts = [];

        // Geofencing: check distance to current target student
        if ($validated['currentTargetId'] ?? null) {
            $student = Student::query()
                ->where('school_id', $schoolId)
                ->with('parent')
                ->where('id', $validated['currentTargetId'])
                ->where('bus_id', $trip->bus_id)
                ->first();

            if ($student && $student->latitude !== null && $student->longitude !== null) {
                $distance = $this->haversineMeters(
                    $validated['latitude'],
                    $validated['longitude'],
                    $student->latitude,
                    $student->longitude
                );

                // Trigger 1: <= 2000m (≈5 min away) — "bus is near"
                $nearCacheKey = "trip_{$trip->id}_student_{$student->id}_near";
                if ($distance <= 2000 && !Cache::has($nearCacheKey) && $student->parent_id) {
                    $this->createParentNotification(
                        $student,
                        $trip->bus,
                        $trip,
                        (int) $driver->id,
                        'bus_near',
                        'Bus approaching',
                        "Le bus est proche, environ 5 minutes. Préparez {$student->full_name}.",
                        $broadcaster
                    );
                    Cache::put($nearCacheKey, true, now()->addHours(2));
                    $alerts[] = 'near';
                }

                // Trigger 2: <= 50m — "bus is at the door"
                $arrivedCacheKey = "trip_{$trip->id}_student_{$student->id}_arrived";
                if ($distance <= 50 && !Cache::has($arrivedCacheKey) && $student->parent_id) {
                    $this->createParentNotification(
                        $student,
                        $trip->bus,
                        $trip,
                        (int) $driver->id,
                        'bus_arrived',
                        'Bus arrived',
                        "Le bus est devant la porte pour {$student->full_name}.",
                        $broadcaster
                    );
                    Cache::put($arrivedCacheKey, true, now()->addHours(2));
                    $alerts[] = 'arrived';
                }

                return response()->json([
                    'distance' => round($distance),
                    'alerts' => $alerts,
                    'capturedAt' => $capturedAt->toISOString(),
                    'receivedAt' => $receivedAt->toISOString(),
                ]);
            }
        }

        return response()->json([
            'distance' => null,
            'alerts' => $alerts,
            'capturedAt' => $capturedAt->toISOString(),
            'receivedAt' => $receivedAt->toISOString(),
        ]);
    }

    public function reportIncident(
        Request $request,
        NotificationBroadcaster $broadcaster,
        AdminNotificationRecipients $adminRecipients,
        AuditLogger $auditLogger,
    ): JsonResponse {
        $driver = $request->user();
        $schoolId = (int) $driver->school_id;

        $validated = $request->validate([
            'tripId' => ['required', 'integer', $this->tenantExists('trips', $schoolId)],
            'kind' => ['required', Rule::in(['delayed', 'emergency'])],
            'severity' => ['required', Rule::in(['low', 'medium', 'high'])],
            'reason' => ['required', 'string', 'max:500'],
        ]);

        $trip = Trip::query()
            ->where('school_id', $schoolId)
            ->with('bus')
            ->where('id', $validated['tripId'])
            ->where('driver_id', $driver->id)
            ->whereIn('status', Trip::ACTIVE_STATUSES)
            ->firstOrFail();

        $reportedAt = now();
        $trip->update([
            'status' => $validated['kind'],
            'incident_reason' => trim($validated['reason']),
            'incident_severity' => $validated['severity'],
            'incident_reported_at' => $reportedAt,
        ]);

        if ($trip->bus) {
            $trip->bus->update(['trip_status' => $validated['kind']]);
        }

        $isEmergency = $validated['kind'] === 'emergency';
        $title = $isEmergency
            ? 'Urgence signalée sur le trajet'
            : 'Retard signalé sur le trajet';
        $message = sprintf(
            '%s (%s) : %s',
            $trip->bus?->bus_name ?? 'Bus',
            $validated['severity'],
            trim($validated['reason'])
        );

        $parentIds = Student::query()
            ->where('school_id', $schoolId)
            ->where('bus_id', $trip->bus_id)
            ->whereNotNull('parent_id')
            ->pluck('parent_id')
            ->unique()
            ->values();

        $parentNotifications = $parentIds->map(fn ($parentId) => [
            'school_id' => $schoolId,
            'recipient_user_id' => (int) $parentId,
            'created_by_user_id' => (int) $driver->id,
            'trip_id' => (int) $trip->id,
            'type' => $validated['kind'],
            'title' => $title,
            'message' => $message,
            'date_envoi' => $reportedAt,
            'payload' => [
                'trip_id' => (int) $trip->id,
                'bus_id' => (int) $trip->bus_id,
                'kind' => $validated['kind'],
                'severity' => $validated['severity'],
            ],
        ])->all();

        $this->createAndBroadcastNotifications($parentNotifications, $broadcaster);
        $this->createAdminNotifications(
            $schoolId,
            (int) $driver->id,
            $validated['kind'],
            $title,
            $message,
            [
                'trip_id' => (int) $trip->id,
                'bus_id' => (int) $trip->bus_id,
                'kind' => $validated['kind'],
                'severity' => $validated['severity'],
            ],
            $broadcaster,
            $adminRecipients
        );

        $auditLogger->log([
            'school_id' => $schoolId,
            'user_id' => $driver->id,
            'auditable' => $trip,
            'action' => 'trip_incident_reported',
            'severity' => $isEmergency ? 'critical' : 'warning',
            'description' => sprintf('Driver reported %s (%s): %s', $validated['kind'], $validated['severity'], trim($validated['reason'])),
            'new_values' => [
                'kind' => $validated['kind'],
                'severity' => $validated['severity'],
                'reason' => trim($validated['reason']),
            ],
        ]);

        return response()->json([
            'status' => $trip->status,
            'incidentSeverity' => $trip->incident_severity,
            'incidentReason' => $trip->incident_reason,
            'incidentReportedAt' => $reportedAt->toISOString(),
        ]);
    }

    public function nudgeParent(Request $request, NotificationBroadcaster $broadcaster): JsonResponse
    {
        $schoolId = (int) $request->user()->school_id;

        $validated = $request->validate([
            'tripId' => ['required', 'integer', $this->tenantExists('trips', $schoolId)],
            'studentId' => ['required', 'integer', $this->tenantExists('students', $schoolId)],
        ]);

        $driver = $request->user();
        $trip = Trip::query()
            ->where('school_id', $schoolId)
            ->with('bus')
            ->where('id', $validated['tripId'])
            ->where('driver_id', $driver->id)
            ->whereIn('status', Trip::ACTIVE_STATUSES)
            ->firstOrFail();

        $student = Student::query()
            ->where('school_id', $schoolId)
            ->with('parent')
            ->where('id', $validated['studentId'])
            ->where('bus_id', $trip->bus_id)
            ->firstOrFail();

        if (!$student->parent_id) {
            return response()->json(['message' => 'Student has no linked parent.'], 422);
        }

        $this->createParentNotification(
            $student,
            $trip->bus,
            $trip,
            (int) $driver->id,
            'nudge',
            'Veuillez vous preparer',
            "Le bus attend {$student->full_name}. Veuillez vous preparer rapidement.",
            $broadcaster
        );

        return response()->json(['message' => 'Nudge sent.']);
    }

    /**
     * Haversine formula returns distance in meters between two GPS coordinates.
     */
    private function haversineMeters(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $earthRadius = 6371000; // meters

        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);

        $a = sin($dLat / 2) ** 2
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;

        $c = 2 * atan2(sqrt($a), sqrt(1 - $a));

        return $earthRadius * $c;
    }

    private function createParentNotification(
        Student $student,
        Bus $bus,
        ?Trip $trip,
        int $authorId,
        string $type,
        string $title,
        string $message,
        NotificationBroadcaster $broadcaster,
        array $extraPayload = [],
    ): void {
        if (!$student->parent_id) {
            return;
        }

        $notification = Notification::create([
            'recipient_user_id' => $student->parent_id,
            'parent_id' => $student->parent_id,
            'student_id' => $student->id,
            'bus_id' => $bus->id,
            'trip_id' => $trip?->id,
            'created_by_user_id' => $authorId,
            'type' => $type,
            'title' => $title,
            'message' => $message,
            'date_envoi' => now(),
            'payload' => array_merge([
                'studentName' => $student->full_name,
                'busName' => $bus->bus_name,
            ], $extraPayload),
        ]);

        $broadcaster->broadcast($notification);
    }

    private function createAdminNotifications(
        int $schoolId,
        int $authorId,
        string $type,
        string $title,
        string $message,
        array $payload,
        NotificationBroadcaster $broadcaster,
        AdminNotificationRecipients $adminRecipients,
    ): void {
        foreach ($adminRecipients->activeForSchool($schoolId) as $admin) {
            $notification = Notification::create([
                'school_id' => $schoolId,
                'recipient_user_id' => $admin->id,
                'created_by_user_id' => $authorId,
                'type' => $type,
                'title' => $title,
                'message' => $message,
                'date_envoi' => now(),
                'payload' => $payload,
            ]);

            $broadcaster->broadcast($notification);
        }
    }

    private function createAndBroadcastNotifications(array $notifications, NotificationBroadcaster $broadcaster): void
    {
        foreach ($notifications as $notificationData) {
            if (isset($notificationData['payload']) && is_string($notificationData['payload'])) {
                $notificationData['payload'] = json_decode($notificationData['payload'], true) ?: [];
            }

            unset($notificationData['created_at'], $notificationData['updated_at']);

            $notification = Notification::create($notificationData);
            $broadcaster->broadcast($notification);
        }
    }

    private function tenantExists(string $table, int $schoolId, string $column = 'id'): \Illuminate\Validation\Rules\Exists
    {
        return Rule::exists($table, $column)->where(fn ($query) => $query->where('school_id', $schoolId));
    }
}
