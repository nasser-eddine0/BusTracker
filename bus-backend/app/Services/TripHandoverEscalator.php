<?php

namespace App\Services;

use App\Models\Notification;
use App\Models\Student;
use App\Models\Trip;
use App\Models\TripHandover;
use Illuminate\Support\Facades\Cache;

class TripHandoverEscalator
{
    public function __construct(
        private readonly NotificationBroadcaster $broadcaster,
        private readonly AdminNotificationRecipients $adminRecipients,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function escalateExpired(?int $schoolId = null): int
    {
        $query = TripHandover::query()
            ->where('status', 'pending')
            ->whereNull('escalated_at')
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', now());

        if ($schoolId !== null) {
            $query->where('school_id', $schoolId);
        }

        $expired = $query->get();

        foreach ($expired as $handover) {
            $handover->update(['escalated_at' => now()]);
            $admins = $this->adminRecipients->activeForSchool((int) $handover->school_id);

            foreach ($admins as $admin) {
                $notif = Notification::create([
                    'school_id' => $handover->school_id,
                    'recipient_user_id' => $admin->id,
                    'trip_id' => $handover->trip_id,
                    'bus_id' => $handover->bus_id,
                    'type' => 'handover_escalated',
                    'title' => 'Relève en attente expirée',
                    'message' => 'La relève en attente a dépassé le délai sans confirmation du chauffeur de secours.',
                    'date_envoi' => now(),
                    'payload' => ['handover_id' => $handover->id, 'trip_id' => $handover->trip_id],
                ]);
                $this->broadcaster->broadcast($notif);
            }

            $this->auditLogger->log([
                'school_id' => $handover->school_id,
                'auditable' => $handover,
                'action' => 'trip_handover_escalated',
                'severity' => 'critical',
                'description' => 'Pending trip handover timed out and escalated to school administrators.',
            ]);
        }

        // Also escalate unresolved mismatch_frozen handovers (repeat at most every 5 minutes)
        $frozenQuery = TripHandover::query()
            ->where('status', 'mismatch_frozen')
            ->where('updated_at', '<=', now()->subMinutes(2))
            ->where(function ($q) {
                $q->whereNull('escalated_at')
                    ->orWhere('escalated_at', '<=', now()->subMinutes(5));
            });

        if ($schoolId !== null) {
            $frozenQuery->where('school_id', $schoolId);
        }

        $frozen = $frozenQuery->get();

        foreach ($frozen as $handover) {
            $handover->update(['escalated_at' => now()]);
            $admins = $this->adminRecipients->activeForSchool((int) $handover->school_id);

            foreach ($admins as $admin) {
                $notif = Notification::create([
                    'school_id' => $handover->school_id,
                    'recipient_user_id' => $admin->id,
                    'trip_id' => $handover->trip_id,
                    'bus_id' => $handover->bus_id,
                    'type' => 'handover_mismatch_escalated',
                    'title' => 'Écart relève non résolu (Urgent)',
                    'message' => 'Des élèves restent non comptabilisés sur une relève gelée. Intervention immédiate requise.',
                    'date_envoi' => now(),
                    'payload' => ['handover_id' => $handover->id, 'trip_id' => $handover->trip_id],
                ]);
                $this->broadcaster->broadcast($notif);
            }

            $this->auditLogger->log([
                'school_id' => $handover->school_id,
                'auditable' => $handover,
                'action' => 'trip_handover_mismatch_escalated',
                'severity' => 'critical',
                'description' => 'Unresolved mismatch_frozen handover escalated to school administrators.',
            ]);
        }

        return $expired->count() + $frozen->count();
    }

    public function alertSilentTrips(?int $schoolId = null, int $silentMinutes = 3): int
    {
        $cutoff = now()->subMinutes($silentMinutes);

        $query = Trip::query()
            ->whereIn('status', Trip::ACTIVE_STATUSES)
            ->where('started_at', '<=', $cutoff)
            ->with('bus');

        if ($schoolId !== null) {
            $query->where('school_id', $schoolId);
        }

        $alerted = 0;
        foreach ($query->get() as $trip) {
            $bus = $trip->bus;
            if (! $bus) {
                continue;
            }

            $lastPing = $bus->last_location_received_at;
            if ($lastPing && $lastPing->gt($cutoff)) {
                continue;
            }

            if (! Cache::add("silent_trip_alert:{$trip->id}", true, 300)) {
                continue;
            }

            $mountedCount = Student::query()
                ->where('school_id', $trip->school_id)
                ->where('bus_id', $trip->bus_id)
                ->whereIn('status', ['mounted', 'in_bus'])
                ->count();

            $admins = $this->adminRecipients->activeForSchool((int) $trip->school_id);
            foreach ($admins as $admin) {
                $notif = Notification::create([
                    'school_id' => $trip->school_id,
                    'recipient_user_id' => $admin->id,
                    'trip_id' => $trip->id,
                    'bus_id' => $trip->bus_id,
                    'type' => 'trip_gps_silent',
                    'title' => 'Signal GPS interrompu',
                    'message' => sprintf(
                        '%s sans signal GPS depuis plus de %d min (%d enfant(s) à bord).',
                        $bus->bus_name,
                        $silentMinutes,
                        $mountedCount
                    ),
                    'date_envoi' => now(),
                    'payload' => [
                        'trip_id' => (int) $trip->id,
                        'bus_id' => (int) $trip->bus_id,
                        'mounted_count' => $mountedCount,
                        'last_lat' => $bus->latitude_actuelle !== null ? (float) $bus->latitude_actuelle : null,
                        'last_lng' => $bus->longitude_actuelle !== null ? (float) $bus->longitude_actuelle : null,
                    ],
                ]);
                $this->broadcaster->broadcast($notif);
            }

            $alerted++;
        }

        return $alerted;
    }
}
