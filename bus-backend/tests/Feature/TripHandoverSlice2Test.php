<?php

namespace Tests\Feature;

use App\Models\Bus;
use App\Models\Notification;
use App\Models\School;
use App\Models\Student;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TripHandoverSlice2Test extends TestCase
{
    use RefreshDatabase;

    private function seedActiveTripSetup(): array
    {
        $school = School::create(['name' => 'School H', 'subdomain' => 'school-h', 'is_active' => true, 'subscription_status' => 'active']);
        $admin = User::factory()->create(['school_id' => $school->id, 'role' => 'admin', 'status' => 'active']);
        $driverA = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active', 'name' => 'Karim Alami', 'license_expires_at' => now()->addYear()->toDateString()]);
        $driverB = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active', 'name' => 'Rachid Benali', 'phone' => '0611223344', 'license_expires_at' => now()->addYear()->toDateString()]);
        $parent = User::factory()->create(['school_id' => $school->id, 'role' => 'parent', 'status' => 'active']);

        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus 03',
            'route_name' => 'Route 3',
            'plate_number' => 'HND-003',
            'capacity' => 24,
            'driver_id' => $driverA->id,
            'trip_status' => 'in_progress',
        ]);
        $student1 = Student::create([
            'school_id' => $school->id,
            'full_name' => 'Salma Tazi',
            'grade' => 'CM1',
            'address' => 'Rabat',
            'reg_code' => 'HND001',
            'parent_id' => $parent->id,
            'bus_id' => $bus->id,
            'status' => 'mounted',
        ]);
        $student2 = Student::create([
            'school_id' => $school->id,
            'full_name' => 'Omar Idrissi',
            'grade' => 'CM2',
            'address' => 'Rabat',
            'reg_code' => 'HND002',
            'parent_id' => $parent->id,
            'bus_id' => $bus->id,
            'status' => 'mounted',
        ]);
        $trip = Trip::create([
            'school_id' => $school->id,
            'bus_id' => $bus->id,
            'driver_id' => $driverA->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now(),
        ]);

        return compact('school', 'admin', 'driverA', 'driverB', 'parent', 'bus', 'student1', 'student2', 'trip');
    }

    public function test_admin_cannot_assign_driver_from_another_school_or_busy_driver(): void
    {
        $data = $this->seedActiveTripSetup();
        $otherSchool = School::create(['name' => 'Other', 'subdomain' => 'other-h', 'is_active' => true, 'subscription_status' => 'active']);
        $foreignDriver = User::factory()->create(['school_id' => $otherSchool->id, 'role' => 'driver', 'status' => 'active']);

        // Busy driver in same school
        $busyBus = Bus::create([
            'school_id' => $data['school']->id,
            'bus_name' => 'Bus Busy',
            'plate_number' => 'BSY-001',
            'capacity' => 20,
            'driver_id' => $data['driverB']->id,
            'trip_status' => 'in_progress',
        ]);
        Trip::create([
            'school_id' => $data['school']->id,
            'bus_id' => $busyBus->id,
            'driver_id' => $data['driverB']->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now(),
        ]);

        Sanctum::actingAs($data['admin']);

        // Foreign driver rejected
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $foreignDriver->id,
            'reason' => 'Bus breakdown',
        ])->assertStatus(422);

        // Busy driver rejected
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Bus breakdown',
        ])->assertStatus(422);
    }

    public function test_expired_license_is_rejected_unless_explicit_emergency_override_with_reason(): void
    {
        $data = $this->seedActiveTripSetup();
        $data['driverB']->update(['license_expires_at' => now()->subDay()->toDateString()]);

        Sanctum::actingAs($data['admin']);

        // Blocked by default
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Driver sick',
        ])->assertStatus(422);

        // Emergency override without reason still rejected
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Driver sick',
            'emergencyOverride' => true,
        ])->assertStatus(422);

        // Emergency override with written reason succeeds as pending
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Driver sick',
            'emergencyOverride' => true,
            'overrideReason' => 'Only available driver near site, license renewal in progress',
        ])->assertStatus(201)->assertJsonPath('handover.status', 'pending');

        $this->assertDatabaseHas('audit_logs', [
            'school_id' => $data['school']->id,
            'action' => 'trip_handover_emergency_override',
        ]);
    }

    public function test_pending_keeps_original_driver_until_assigned_backup_confirms_exact_students(): void
    {
        $data = $this->seedActiveTripSetup();
        $otherDriver = User::factory()->create(['school_id' => $data['school']->id, 'role' => 'driver', 'status' => 'active']);

        Sanctum::actingAs($data['admin']);
        $res = $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Bus breakdown',
        ])->assertStatus(201);

        $handoverId = $res->json('handover.id');

        // Original driver STILL owns trip during pending
        $this->assertDatabaseHas('trips', ['id' => $data['trip']->id, 'driver_id' => $data['driverA']->id]);

        // Another driver cannot confirm
        Sanctum::actingAs($otherDriver);
        $this->postJson("/api/driver/handovers/{$handoverId}/confirm", [
            'confirmedStudentIds' => [$data['student1']->id, $data['student2']->id],
        ])->assertStatus(403);

        // Assigned backup driver confirms exact list -> transfers trip, locks old driver, notifies parent with first name only
        Sanctum::actingAs($data['driverB']);
        $this->postJson("/api/driver/handovers/{$handoverId}/confirm", [
            'confirmedStudentIds' => [$data['student1']->id, $data['student2']->id],
        ])->assertOk()->assertJsonPath('handover.status', 'completed');

        $this->assertDatabaseHas('trips', ['id' => $data['trip']->id, 'driver_id' => $data['driverB']->id]);

        // Parent notification contains first name "Rachid", NOT phone "0611223344"
        $notif = Notification::where('recipient_user_id', $data['parent']->id)->latest('id')->first();
        $this->assertNotNull($notif);
        $this->assertStringContainsString('Rachid', $notif->message);
        $this->assertStringNotContainsString('0611223344', $notif->message);
    }

    public function test_mismatch_freezes_handover_and_admin_can_complete_manually_with_reason(): void
    {
        $data = $this->seedActiveTripSetup();

        Sanctum::actingAs($data['admin']);
        $res = $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Flat tire',
        ])->assertStatus(201);
        $handoverId = $res->json('handover.id');

        // Backup confirms only 1 of 2 students -> frozen, original driver stays responsible
        Sanctum::actingAs($data['driverB']);
        $this->postJson("/api/driver/handovers/{$handoverId}/confirm", [
            'confirmedStudentIds' => [$data['student1']->id],
        ])->assertStatus(422)
            ->assertJsonPath('status', 'mismatch_frozen')
            ->assertJsonPath('unaccountedStudentIds', [(string) $data['student2']->id]);

        $this->assertDatabaseHas('trips', ['id' => $data['trip']->id, 'driver_id' => $data['driverA']->id]);

        // Admin manually completes handover with written reason
        Sanctum::actingAs($data['admin']);
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover/manual-complete", [
            'reason' => 'Confirmed by phone: Omar picked up directly by father at stop.',
        ])->assertOk();

        $this->assertDatabaseHas('trips', ['id' => $data['trip']->id, 'driver_id' => $data['driverB']->id]);
        $this->assertDatabaseHas('audit_logs', [
            'school_id' => $data['school']->id,
            'action' => 'trip_handover_manual_completed',
        ]);
    }

    public function test_admin_cancel_pending_prevents_backup_confirmation_and_expired_pending_escalates(): void
    {
        $data = $this->seedActiveTripSetup();

        Sanctum::actingAs($data['admin']);
        $res = $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Medical check',
        ])->assertStatus(201);
        $handoverId = $res->json('handover.id');

        // Driver A cannot cancel pending (Admin only)
        Sanctum::actingAs($data['driverA']);
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover/cancel")->assertStatus(403);

        // Admin cancels pending -> backup confirmation rejected
        Sanctum::actingAs($data['admin']);
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover/cancel")->assertOk();

        Sanctum::actingAs($data['driverB']);
        $this->postJson("/api/driver/handovers/{$handoverId}/confirm", [
            'confirmedStudentIds' => [$data['student1']->id, $data['student2']->id],
        ])->assertStatus(409);

        // New pending handover that expires -> escalation alerts admin without transferring trip
        Sanctum::actingAs($data['admin']);
        $res2 = $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Timeout check',
        ])->assertStatus(201);

        \DB::table('trip_handovers')->where('id', $res2->json('handover.id'))->update([
            'expires_at' => now()->subMinute(),
        ]);

        $this->postJson('/api/admin/trips/handovers/escalate-expired')
            ->assertOk()
            ->assertJsonPath('escalatedCount', 1);

        $this->assertDatabaseHas('trips', ['id' => $data['trip']->id, 'driver_id' => $data['driverA']->id]);
        $this->assertDatabaseHas('notifications', [
            'recipient_user_id' => $data['admin']->id,
            'type' => 'handover_escalated',
        ]);
    }

    public function test_scheduled_trip_assigns_driver_before_start_without_changing_permanent_bus_driver(): void
    {
        $data = $this->seedActiveTripSetup();
        $data['trip']->update(['status' => 'completed']);
        $data['bus']->update(['trip_status' => 'idle']);

        Sanctum::actingAs($data['admin']);
        $sched = $this->postJson("/api/admin/buses/{$data['bus']->id}/schedule-trip", [
            'driverId' => $data['driverB']->id,
            'type' => 'retour',
        ])->assertStatus(201);

        $scheduledTripId = $sched->json('trip.id');

        // Permanent driver A cannot start the scheduled trip assigned to B; buses.driver_id untouched
        $this->assertDatabaseHas('buses', ['id' => $data['bus']->id, 'driver_id' => $data['driverA']->id]);

        Sanctum::actingAs($data['driverA']);
        $this->postJson('/api/driver/trip/start', [
            'busId' => $data['bus']->id,
            'type' => 'retour',
            'tripId' => $scheduledTripId,
        ])->assertStatus(403);

        Sanctum::actingAs($data['driverB']);
        $this->postJson('/api/driver/trip/start', [
            'busId' => $data['bus']->id,
            'type' => 'retour',
            'tripId' => $scheduledTripId,
        ])->assertStatus(201);

        $this->assertDatabaseHas('trips', ['id' => $scheduledTripId, 'status' => 'in_progress', 'driver_id' => $data['driverB']->id]);
        $this->assertDatabaseHas('buses', ['id' => $data['bus']->id, 'driver_id' => $data['driverA']->id]);
    }

    public function test_confirmed_handover_integration_locks_previous_driver_routes_parent_notifications_and_blocks_duplicate(): void
    {
        $data = $this->seedActiveTripSetup();

        Sanctum::actingAs($data['admin']);
        $res = $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Relief',
        ])->assertStatus(201);
        $handoverId = $res->json('handover.id');

        // Duplicate handover initiation while pending is rejected (409)
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Duplicate',
        ])->assertStatus(409);

        // Confirm handover
        Sanctum::actingAs($data['driverB']);
        $this->postJson("/api/driver/handovers/{$handoverId}/confirm", [
            'confirmedStudentIds' => [$data['student1']->id, $data['student2']->id],
        ])->assertOk();

        // Only ONE open assignment row exists (to_at = null)
        $this->assertSame(1, \App\Models\TripDriverAssignment::where('trip_id', $data['trip']->id)->whereNull('to_at')->count());

        // Previous driver is rejected on pingLocation and updateStudentStatus
        Sanctum::actingAs($data['driverA']);
        $this->postJson('/api/driver/trip/ping-location', [
            'tripId' => $data['trip']->id,
            'latitude' => 33.55,
            'longitude' => -7.55,
        ])->assertStatus(404);
        $this->postJson("/api/driver/students/{$data['student1']->id}/status", [
            'busId' => $data['bus']->id,
            'status' => 'absent',
        ])->assertStatus(403);

        // Parent declareReady notifies Driver B, NOT Driver A
        Sanctum::actingAs($data['parent']);
        $this->postJson('/api/parent/ready', [
            'studentId' => $data['student1']->id,
        ])->assertOk();

        $this->assertDatabaseHas('notifications', [
            'recipient_user_id' => $data['driverB']->id,
            'type' => 'child_ready',
        ]);
        $this->assertDatabaseMissing('notifications', [
            'recipient_user_id' => $data['driverA']->id,
            'type' => 'child_ready',
        ]);
    }

    public function test_manual_complete_enforces_safety_checks_and_artisan_scheduler_escalates_expired(): void
    {
        $data = $this->seedActiveTripSetup();

        Sanctum::actingAs($data['admin']);
        $res = $this->postJson("/api/admin/trips/{$data['trip']->id}/handover", [
            'driverId' => $data['driverB']->id,
            'reason' => 'Test',
        ])->assertStatus(201);

        // If backup driver's license expires before manual completion, manualComplete blocks without override
        $data['driverB']->update(['license_expires_at' => now()->subDay()->toDateString()]);
        $this->postJson("/api/admin/trips/{$data['trip']->id}/handover/manual-complete", [
            'reason' => 'Trying without override',
        ])->assertStatus(422);

        // Artisan scheduled command escalates expired pending handovers automatically
        \DB::table('trip_handovers')->where('id', $res->json('handover.id'))->update([
            'expires_at' => now()->subMinute(),
        ]);
        $this->artisan('handovers:escalate-expired')->assertExitCode(0);
        $this->assertDatabaseHas('notifications', [
            'recipient_user_id' => $data['admin']->id,
            'type' => 'handover_escalated',
        ]);
    }

    public function test_db_partial_unique_indexes_and_mismatch_frozen_escalation_cooldown(): void
    {
        $data = $this->seedActiveTripSetup();

        // DB partial unique index prevents two open trip_driver_assignments for the same trip
        \App\Models\TripDriverAssignment::create([
            'school_id' => $data['school']->id,
            'trip_id' => $data['trip']->id,
            'driver_id' => $data['driverA']->id,
            'bus_id' => $data['bus']->id,
            'from_at' => now(),
        ]);

        $this->expectException(\Illuminate\Database\QueryException::class);
        \App\Models\TripDriverAssignment::create([
            'school_id' => $data['school']->id,
            'trip_id' => $data['trip']->id,
            'driver_id' => $data['driverB']->id,
            'bus_id' => $data['bus']->id,
            'from_at' => now(),
        ]);
    }

    public function test_mismatch_frozen_escalates_and_does_not_spam_every_minute(): void
    {
        $data = $this->seedActiveTripSetup();
        $handover = \App\Models\TripHandover::create([
            'school_id' => $data['school']->id,
            'trip_id' => $data['trip']->id,
            'from_driver_id' => $data['driverA']->id,
            'to_driver_id' => $data['driverB']->id,
            'bus_id' => $data['bus']->id,
            'status' => 'mismatch_frozen',
            'reason' => 'Frozen test',
            'expected_mounted_count' => 2,
            'expected_student_ids' => [$data['student1']->id, $data['student2']->id],
            'initiated_by' => $data['admin']->id,
        ]);

        \DB::table('trip_handovers')->where('id', $handover->id)->update([
            'updated_at' => now()->subMinutes(3),
        ]);

        // First escalation sends notification
        $this->artisan('handovers:escalate-expired')->assertExitCode(0);
        $this->assertSame(1, Notification::where('type', 'handover_mismatch_escalated')->count());

        // Running again immediately does NOT spam
        $this->artisan('handovers:escalate-expired')->assertExitCode(0);
        $this->assertSame(1, Notification::where('type', 'handover_mismatch_escalated')->count());
    }
}
