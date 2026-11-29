<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Bus;
use App\Models\Notification;
use App\Models\Student;
use App\Models\Trip;
use App\Models\TripDriverAssignment;
use App\Models\TripHandover;
use App\Models\User;
use App\Services\AdminNotificationRecipients;
use App\Services\AuditLogger;
use App\Services\NotificationBroadcaster;
use App\Services\TripHandoverEscalator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class TripHandoverController extends Controller
{
    public function initiate(
        Request $request,
        Trip $trip,
        NotificationBroadcaster $broadcaster,
        AuditLogger $auditLogger,
    ): JsonResponse {
        $admin = $request->user();
        $schoolId = (int) $admin->school_id;

        $validated = $request->validate([
            'driverId' => ['required', 'integer'],
            'reason' => ['required', 'string', 'max:500'],
            'emergencyOverride' => ['nullable', 'boolean'],
            'overrideReason' => ['nullable', 'string', 'max:500'],
            'timeoutMinutes' => ['nullable', 'integer', 'min:1', 'max:60'],
        ]);

        $backupDriver = User::query()
            ->where('school_id', $schoolId)
            ->where('role', 'driver')
            ->where('status', 'active')
            ->find($validated['driverId']);

        if (! $backupDriver) {
            return response()->json(['message' => 'Backup driver must be an active driver in your school.'], 422);
        }

        $isOverride = (bool) ($validated['emergencyOverride'] ?? false);
        $overrideReason = trim((string) ($validated['overrideReason'] ?? ''));
        if ($backupDriver->license_expires_at && $backupDriver->license_expires_at->isPast()) {
            if (! $isOverride || $overrideReason === '') {
                return response()->json([
                    'message' => 'Backup driver license is expired. Explicit emergency override with a written reason is required.',
                ], 422);
            }
        }

        $result = DB::transaction(function () use ($schoolId, $trip, $backupDriver, $admin, $validated, $isOverride, $overrideReason) {
            $lockedTrip = Trip::query()
                ->where('school_id', $schoolId)
                ->lockForUpdate()
                ->findOrFail($trip->id);

            if (! in_array($lockedTrip->status, Trip::ACTIVE_STATUSES, true)) {
                return ['error' => 'Only active trips can be handed over.', 'status' => 409];
            }

            if ((int) $lockedTrip->driver_id === (int) $backupDriver->id) {
                return ['error' => 'This driver is already leading the active trip.', 'status' => 422];
            }

            $busyElsewhere = Trip::query()
                ->where('school_id', $schoolId)
                ->where('driver_id', $backupDriver->id)
                ->whereIn('status', Trip::ACTIVE_STATUSES)
                ->exists();

            if ($busyElsewhere) {
                return ['error' => 'Selected backup driver is already on an active trip.', 'status' => 422];
            }

            $alreadyOpen = TripHandover::query()
                ->where('school_id', $schoolId)
                ->where('trip_id', $lockedTrip->id)
                ->whereIn('status', TripHandover::OPEN_STATUSES)
                ->exists();

            if ($alreadyOpen) {
                return ['error' => 'An open handover already exists for this trip.', 'status' => 409];
            }

            $mountedStudents = Student::query()
                ->where('school_id', $schoolId)
                ->where('bus_id', $lockedTrip->bus_id)
                ->whereIn('status', ['mounted', 'in_bus'])
                ->orderBy('full_name')
                ->get(['id', 'full_name']);

            $timeoutMinutes = (int) ($validated['timeoutMinutes'] ?? 5);

            $handover = TripHandover::create([
                'school_id' => $schoolId,
                'trip_id' => $lockedTrip->id,
                'from_driver_id' => $lockedTrip->driver_id,
                'to_driver_id' => $backupDriver->id,
                'bus_id' => $lockedTrip->bus_id,
                'status' => 'pending',
                'reason' => trim($validated['reason']),
                'expected_mounted_count' => $mountedStudents->count(),
                'expected_student_ids' => $mountedStudents->pluck('id')->map(fn ($id) => (int) $id)->values()->all(),
                'emergency_override' => $isOverride,
                'override_reason' => $isOverride ? $overrideReason : null,
                'initiated_by' => $admin->id,
                'expires_at' => now()->addMinutes($timeoutMinutes),
            ]);

            return ['handover' => $handover, 'trip' => $lockedTrip];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        /** @var TripHandover $handover */
        $handover = $result['handover'];
        /** @var Trip $lockedTrip */
        $lockedTrip = $result['trip'];

        $notification = Notification::create([
            'school_id' => $schoolId,
            'recipient_user_id' => $backupDriver->id,
            'created_by_user_id' => $admin->id,
            'trip_id' => $lockedTrip->id,
            'bus_id' => $lockedTrip->bus_id,
            'type' => 'handover_assigned',
            'title' => 'Relève urgente requise',
            'message' => sprintf('Vous êtes assigné(e) en relève (%d enfants à bord). Veuillez confirmer à votre arrivée.', $handover->expected_mounted_count),
            'date_envoi' => now(),
            'payload' => ['handover_id' => $handover->id, 'trip_id' => $lockedTrip->id],
        ]);
        $broadcaster->broadcast($notification);

        $auditLogger->log([
            'school_id' => $schoolId,
            'user_id' => $admin->id,
            'auditable' => $handover,
            'action' => $isOverride ? 'trip_handover_emergency_override' : 'trip_handover_initiated',
            'severity' => $isOverride ? 'critical' : 'warning',
            'description' => $isOverride
                ? "Emergency license override handover initiated: {$overrideReason}"
                : "Pending handover initiated to backup driver #{$backupDriver->id}.",
            'new_values' => [
                'trip_id' => $lockedTrip->id,
                'to_driver_id' => $backupDriver->id,
                'reason' => $handover->reason,
                'emergency_override' => $isOverride,
            ],
        ]);

        return response()->json([
            'handover' => $this->serializeHandover($handover),
        ], 201);
    }

    public function confirm(
        Request $request,
        TripHandover $handover,
        NotificationBroadcaster $broadcaster,
        AdminNotificationRecipients $adminRecipients,
        AuditLogger $auditLogger,
    ): JsonResponse {
        $driver = $request->user();
        $schoolId = (int) $driver->school_id;

        if ((int) $handover->school_id !== $schoolId || (int) $handover->to_driver_id !== (int) $driver->id) {
            return response()->json(['message' => 'You are not authorized to confirm this handover.'], 403);
        }

        $validated = $request->validate([
            'confirmedStudentIds' => ['present', 'array'],
            'confirmedStudentIds.*' => ['integer'],
            'extraCount' => ['nullable', 'integer', 'min:0'],
        ]);

        $outcome = DB::transaction(function () use ($handover, $schoolId, $driver, $validated) {
            $lockedHandover = TripHandover::query()
                ->where('school_id', $schoolId)
                ->lockForUpdate()
                ->findOrFail($handover->id);

            $lockedTrip = Trip::query()
                ->where('school_id', $schoolId)
                ->lockForUpdate()
                ->findOrFail($lockedHandover->trip_id);

            if ($lockedHandover->status !== 'pending') {
                return ['error' => 'This handover is no longer pending.', 'status' => 409];
            }

            $expected = collect($lockedHandover->expected_student_ids ?? [])->map(fn ($id) => (int) $id)->unique()->sort()->values()->all();
            $confirmed = collect($validated['confirmedStudentIds'])->map(fn ($id) => (int) $id)->unique()->sort()->values()->all();
            $extraCount = (int) ($validated['extraCount'] ?? 0);

            if ($expected !== $confirmed || $extraCount > 0) {
                $unaccounted = array_values(array_diff($expected, $confirmed));
                $lockedHandover->update([
                    'status' => 'mismatch_frozen',
                    'confirmed_student_ids' => $confirmed,
                    'unaccounted_student_ids' => array_map('strval', $unaccounted),
                    'extra_count' => $extraCount,
                ]);

                return [
                    'mismatch' => true,
                    'handover' => $lockedHandover,
                    'trip' => $lockedTrip,
                    'unaccounted' => $unaccounted,
                ];
            }

            $this->finalizeTransfer($lockedTrip, $lockedHandover, $driver, 'completed', null);

            return ['mismatch' => false, 'handover' => $lockedHandover->fresh(), 'trip' => $lockedTrip->fresh()];
        });

        if (isset($outcome['error'])) {
            return response()->json(['message' => $outcome['error']], $outcome['status']);
        }

        /** @var TripHandover $lockedHandover */
        $lockedHandover = $outcome['handover'];
        /** @var Trip $lockedTrip */
        $lockedTrip = $outcome['trip'];

        if ($outcome['mismatch']) {
            $unaccountedNames = Student::query()
                ->where('school_id', $schoolId)
                ->whereIn('id', $outcome['unaccounted'])
                ->pluck('full_name')
                ->all();

            foreach ($adminRecipients->activeForSchool($schoolId) as $admin) {
                $notif = Notification::create([
                    'school_id' => $schoolId,
                    'recipient_user_id' => $admin->id,
                    'created_by_user_id' => $driver->id,
                    'trip_id' => $lockedTrip->id,
                    'bus_id' => $lockedTrip->bus_id,
                    'type' => 'handover_mismatch',
                    'title' => 'Écart détecté lors de la relève',
                    'message' => count($unaccountedNames) > 0
                        ? 'Enfants non comptabilisés : '.implode(', ', $unaccountedNames)
                        : 'Écart de nombre détecté lors de la relève.',
                    'date_envoi' => now(),
                    'payload' => ['handover_id' => $lockedHandover->id, 'unaccounted' => $outcome['unaccounted']],
                ]);
                $broadcaster->broadcast($notif);
            }

            $auditLogger->log([
                'school_id' => $schoolId,
                'user_id' => $driver->id,
                'auditable' => $lockedHandover,
                'action' => 'trip_handover_mismatch_frozen',
                'severity' => 'critical',
                'description' => 'Handover frozen due to student count/list mismatch.',
                'new_values' => ['unaccounted_student_ids' => $outcome['unaccounted'], 'extra_count' => $lockedHandover->extra_count],
            ]);

            return response()->json([
                'message' => 'Student list mismatch. Handover frozen pending administrator resolution.',
                'status' => 'mismatch_frozen',
                'unaccountedStudentIds' => array_map('strval', $outcome['unaccounted']),
            ], 422);
        }

        $this->notifyParentsAndAuditTransfer($schoolId, $lockedTrip, $lockedHandover, $driver, 'trip_handover_completed', $broadcaster, $auditLogger);

        return response()->json([
            'handover' => $this->serializeHandover($lockedHandover),
        ]);
    }

    public function manualComplete(
        Request $request,
        Trip $trip,
        NotificationBroadcaster $broadcaster,
        AuditLogger $auditLogger,
    ): JsonResponse {
        $admin = $request->user();
        $schoolId = (int) $admin->school_id;

        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
            'emergencyOverride' => ['nullable', 'boolean'],
            'overrideReason' => ['nullable', 'string', 'max:500'],
        ]);

        $outcome = DB::transaction(function () use ($schoolId, $trip, $admin, $validated) {
            $lockedTrip = Trip::query()
                ->where('school_id', $schoolId)
                ->lockForUpdate()
                ->findOrFail($trip->id);

            if (! in_array($lockedTrip->status, Trip::ACTIVE_STATUSES, true)) {
                return ['error' => 'Only active trips can be handed over.', 'status' => 409];
            }

            $lockedHandover = TripHandover::query()
                ->where('school_id', $schoolId)
                ->where('trip_id', $lockedTrip->id)
                ->whereIn('status', TripHandover::OPEN_STATUSES)
                ->lockForUpdate()
                ->latest('id')
                ->first();

            if (! $lockedHandover) {
                return ['error' => 'No open handover found for this trip.', 'status' => 404];
            }

            $backupDriver = User::query()
                ->where('school_id', $schoolId)
                ->where('role', 'driver')
                ->where('status', 'active')
                ->find($lockedHandover->to_driver_id);

            if (! $backupDriver) {
                return ['error' => 'Backup driver is no longer active in your school.', 'status' => 422];
            }

            $busyElsewhere = Trip::query()
                ->where('school_id', $schoolId)
                ->where('id', '!=', $lockedTrip->id)
                ->where('driver_id', $backupDriver->id)
                ->whereIn('status', Trip::ACTIVE_STATUSES)
                ->exists();

            if ($busyElsewhere) {
                return ['error' => 'Selected backup driver is already on an active trip.', 'status' => 422];
            }

            $isOverride = $lockedHandover->emergency_override || (bool) ($validated['emergencyOverride'] ?? false);
            $overrideReason = trim((string) ($validated['overrideReason'] ?? $lockedHandover->override_reason ?? ''));

            if ($backupDriver->license_expires_at && $backupDriver->license_expires_at->isPast()) {
                if (! $isOverride || $overrideReason === '') {
                    return [
                        'error' => 'Backup driver license is expired. Explicit emergency override with a written reason is required.',
                        'status' => 422,
                    ];
                }
            }

            $this->finalizeTransfer($lockedTrip, $lockedHandover, $admin, 'manual_completed', trim($validated['reason']));

            return ['handover' => $lockedHandover->fresh(), 'trip' => $lockedTrip->fresh()];
        });

        if (isset($outcome['error'])) {
            return response()->json(['message' => $outcome['error']], $outcome['status']);
        }

        $this->notifyParentsAndAuditTransfer(
            $schoolId,
            $outcome['trip'],
            $outcome['handover'],
            $admin,
            'trip_handover_manual_completed',
            $broadcaster,
            $auditLogger
        );

        return response()->json([
            'handover' => $this->serializeHandover($outcome['handover']),
        ]);
    }

    public function cancel(
        Request $request,
        Trip $trip,
        NotificationBroadcaster $broadcaster,
        AuditLogger $auditLogger,
    ): JsonResponse {
        $admin = $request->user();
        $schoolId = (int) $admin->school_id;

        $handover = DB::transaction(function () use ($schoolId, $trip, $admin) {
            $lockedTrip = Trip::query()->where('school_id', $schoolId)->lockForUpdate()->findOrFail($trip->id);
            $lockedHandover = TripHandover::query()
                ->where('school_id', $schoolId)
                ->where('trip_id', $lockedTrip->id)
                ->whereIn('status', TripHandover::OPEN_STATUSES)
                ->lockForUpdate()
                ->latest('id')
                ->first();

            if (! $lockedHandover) {
                return null;
            }

            $lockedHandover->update([
                'status' => 'cancelled',
                'resolved_by' => $admin->id,
            ]);

            return $lockedHandover;
        });

        if (! $handover) {
            return response()->json(['message' => 'No open handover to cancel.'], 404);
        }

        foreach (array_unique([$handover->from_driver_id, $handover->to_driver_id]) as $driverId) {
            $notif = Notification::create([
                'school_id' => $schoolId,
                'recipient_user_id' => $driverId,
                'created_by_user_id' => $admin->id,
                'trip_id' => $handover->trip_id,
                'type' => 'handover_cancelled',
                'title' => 'Relève annulée',
                'message' => 'La demande de relève a été annulée par l\'administration.',
                'date_envoi' => now(),
            ]);
            $broadcaster->broadcast($notif);
        }

        $auditLogger->log([
            'school_id' => $schoolId,
            'user_id' => $admin->id,
            'auditable' => $handover,
            'action' => 'trip_handover_cancelled',
            'severity' => 'info',
            'description' => 'School administrator cancelled pending trip handover.',
        ]);

        return response()->json(['handover' => $this->serializeHandover($handover)]);
    }

    public function escalateExpired(Request $request, TripHandoverEscalator $escalator): JsonResponse
    {
        $schoolId = (int) $request->user()->school_id;

        return response()->json([
            'escalatedCount' => $escalator->escalateExpired($schoolId),
        ]);
    }

    public function requestBackup(
        Request $request,
        NotificationBroadcaster $broadcaster,
        AdminNotificationRecipients $adminRecipients,
        AuditLogger $auditLogger,
    ): JsonResponse {
        $driver = $request->user();
        $schoolId = (int) $driver->school_id;

        $validated = $request->validate([
            'tripId' => ['required', 'integer'],
            'reason' => ['required', 'string', 'max:500'],
        ]);

        $trip = Trip::query()
            ->where('school_id', $schoolId)
            ->with('bus')
            ->where('id', $validated['tripId'])
            ->where('driver_id', $driver->id)
            ->whereIn('status', Trip::ACTIVE_STATUSES)
            ->first();

        if (! $trip) {
            return response()->json(['message' => 'Active trip not found for this driver.'], 404);
        }

        $mountedCount = Student::query()
            ->where('school_id', $schoolId)
            ->where('bus_id', $trip->bus_id)
            ->whereIn('status', ['mounted', 'in_bus'])
            ->count();

        $trip->update([
            'status' => 'emergency',
            'incident_reason' => trim($validated['reason']),
            'incident_severity' => 'high',
            'incident_reported_at' => now(),
        ]);

        if ($trip->bus) {
            $trip->bus->update(['trip_status' => 'emergency']);
        }

        $bus = $trip->bus;
        $payload = [
            'trip_id' => (int) $trip->id,
            'bus_id' => (int) $trip->bus_id,
            'mounted_count' => $mountedCount,
            'last_lat' => $bus?->latitude_actuelle !== null ? (float) $bus->latitude_actuelle : null,
            'last_lng' => $bus?->longitude_actuelle !== null ? (float) $bus->longitude_actuelle : null,
            'last_location_at' => $bus?->last_location_received_at?->toIso8601String(),
        ];

        $message = sprintf(
            '%s demande une relève urgente (%d enfant(s) à bord) : %s',
            $driver->name,
            $mountedCount,
            trim($validated['reason'])
        );

        foreach ($adminRecipients->activeForSchool($schoolId) as $admin) {
            $notif = Notification::create([
                'school_id' => $schoolId,
                'recipient_user_id' => $admin->id,
                'created_by_user_id' => $driver->id,
                'trip_id' => $trip->id,
                'bus_id' => $trip->bus_id,
                'type' => 'handover_requested',
                'title' => 'Demande urgente de chauffeur de secours',
                'message' => $message,
                'date_envoi' => now(),
                'payload' => $payload,
            ]);
            $broadcaster->broadcast($notif);
        }

        $auditLogger->log([
            'school_id' => $schoolId,
            'user_id' => $driver->id,
            'auditable' => $trip,
            'action' => 'trip_handover_requested',
            'severity' => 'critical',
            'description' => "Driver requested urgent backup: {$validated['reason']}",
            'new_values' => $payload,
        ]);

        return response()->json([
            'status' => 'emergency',
            'mountedCount' => $mountedCount,
            'lastLocation' => $payload['last_lat'] !== null && $payload['last_lng'] !== null
                ? ['lat' => $payload['last_lat'], 'lng' => $payload['last_lng']]
                : null,
        ]);
    }

    public function scheduleTrip(Request $request, Bus $bus): JsonResponse
    {
        $admin = $request->user();
        $schoolId = (int) $admin->school_id;

        $validated = $request->validate([
            'driverId' => [
                'required',
                'integer',
                Rule::exists('users', 'id')->where(fn ($q) => $q
                    ->where('school_id', $schoolId)
                    ->where('role', 'driver')
                    ->where('status', 'active')),
            ],
            'type' => ['required', Rule::in(['aller', 'retour'])],
        ]);

        $trip = Trip::create([
            'school_id' => $schoolId,
            'bus_id' => $bus->id,
            'driver_id' => (int) $validated['driverId'],
            'type' => $validated['type'],
            'trip_date' => now()->toDateString(),
            'status' => 'scheduled',
        ]);

        return response()->json([
            'trip' => [
                'id' => (string) $trip->id,
                'busId' => (string) $trip->bus_id,
                'driverId' => (string) $trip->driver_id,
                'type' => $trip->type,
                'status' => $trip->status,
            ],
        ], 201);
    }

    private function finalizeTransfer(
        Trip $lockedTrip,
        TripHandover $lockedHandover,
        User $actor,
        string $status,
        ?string $resolutionNote,
    ): void {
        $now = now();

        // Close any open assignment row so at most one row has to_at = null
        TripDriverAssignment::query()
            ->where('school_id', $lockedTrip->school_id)
            ->where('trip_id', $lockedTrip->id)
            ->whereNull('to_at')
            ->update(['to_at' => $now]);

        TripDriverAssignment::create([
            'school_id' => $lockedTrip->school_id,
            'trip_id' => $lockedTrip->id,
            'driver_id' => $lockedHandover->to_driver_id,
            'bus_id' => $lockedTrip->bus_id,
            'from_at' => $now,
            'reason' => $resolutionNote ?: $lockedHandover->reason,
            'changed_by' => $actor->id,
        ]);

        $lockedTrip->update(['driver_id' => $lockedHandover->to_driver_id]);

        $lockedHandover->update([
            'status' => $status,
            'resolved_by' => $actor->id,
            'resolution_note' => $resolutionNote,
            'confirmed_at' => $now,
        ]);
    }

    private function notifyParentsAndAuditTransfer(
        int $schoolId,
        Trip $trip,
        TripHandover $handover,
        User $actor,
        string $auditAction,
        NotificationBroadcaster $broadcaster,
        AuditLogger $auditLogger,
    ): void {
        $backupDriver = User::query()->find($handover->to_driver_id);
        $firstName = $backupDriver ? explode(' ', trim($backupDriver->name))[0] : 'Chauffeur';

        $parentIds = Student::query()
            ->where('school_id', $schoolId)
            ->where('bus_id', $trip->bus_id)
            ->whereNotNull('parent_id')
            ->pluck('parent_id')
            ->unique();

        foreach ($parentIds as $parentId) {
            $notif = Notification::create([
                'school_id' => $schoolId,
                'recipient_user_id' => (int) $parentId,
                'created_by_user_id' => $actor->id,
                'trip_id' => $trip->id,
                'bus_id' => $trip->bus_id,
                'type' => 'handover_completed',
                'title' => 'Changement de chauffeur',
                'message' => "Le trajet continue avec notre chauffeur de relève certifié : {$firstName}.",
                'date_envoi' => now(),
            ]);
            $broadcaster->broadcast($notif);
        }

        $auditLogger->log([
            'school_id' => $schoolId,
            'user_id' => $actor->id,
            'auditable' => $handover,
            'action' => $auditAction,
            'severity' => 'warning',
            'description' => "Trip #{$trip->id} handed over from driver #{$handover->from_driver_id} to #{$handover->to_driver_id}.",
            'new_values' => [
                'from_driver_id' => $handover->from_driver_id,
                'to_driver_id' => $handover->to_driver_id,
                'status' => $handover->status,
            ],
        ]);
    }

    private function serializeHandover(TripHandover $handover): array
    {
        return [
            'id' => (string) $handover->id,
            'tripId' => (string) $handover->trip_id,
            'fromDriverId' => (string) $handover->from_driver_id,
            'toDriverId' => (string) $handover->to_driver_id,
            'status' => $handover->status,
            'reason' => $handover->reason,
            'expectedMountedCount' => (int) $handover->expected_mounted_count,
            'expectedStudentIds' => array_map('strval', $handover->expected_student_ids ?? []),
            'unaccountedStudentIds' => array_map('strval', $handover->unaccounted_student_ids ?? []),
            'expiresAt' => $handover->expires_at?->toIso8601String(),
        ];
    }
}
