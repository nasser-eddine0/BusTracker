<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Bus;
use App\Models\School;
use App\Models\Student;
use App\Models\Trip;
use App\Models\User;
use App\Services\TotpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SafetyGpsAndIncidentTest extends TestCase
{
    use RefreshDatabase;

    public function test_ping_location_records_captured_at_deduplicates_and_parent_detects_stale_signal(): void
    {
        $school = School::create(['name' => 'School GPS', 'subdomain' => 'school-gps', 'is_active' => true, 'subscription_status' => 'active']);
        $driver = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);
        $parent = User::factory()->create(['school_id' => $school->id, 'role' => 'parent', 'status' => 'active']);
        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus GPS',
            'plate_number' => 'GPS-001',
            'capacity' => 20,
            'driver_id' => $driver->id,
            'trip_status' => 'in_progress',
        ]);
        Student::create([
            'school_id' => $school->id,
            'full_name' => 'Test Kid',
            'grade' => 'CM1',
            'address' => 'Rabat',
            'reg_code' => 'GPSKID01',
            'parent_id' => $parent->id,
            'bus_id' => $bus->id,
            'status' => 'waiting',
        ]);
        $trip = Trip::create([
            'school_id' => $school->id,
            'bus_id' => $bus->id,
            'driver_id' => $driver->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now(),
        ]);

        Sanctum::actingAs($driver);
        $capturedAt = now()->subSeconds(5)->toISOString();

        $first = $this->postJson('/api/driver/trip/ping-location', [
            'tripId' => $trip->id,
            'latitude' => 33.5731,
            'longitude' => -7.5898,
            'capturedAt' => $capturedAt,
            'idempotencyKey' => 'ping-key-1',
        ]);
        $first->assertOk()->assertJsonPath('capturedAt', $capturedAt);

        $duplicate = $this->postJson('/api/driver/trip/ping-location', [
            'tripId' => $trip->id,
            'latitude' => 33.9999,
            'longitude' => -7.9999,
            'capturedAt' => $capturedAt,
            'idempotencyKey' => 'ping-key-1',
        ]);
        $duplicate->assertOk()->assertJsonPath('deduplicated', true);

        // Fresh signal -> not stale
        Sanctum::actingAs($parent);
        $this->getJson('/api/parent/dashboard')
            ->assertOk()
            ->assertJsonPath('bus.isLocationStale', false);

        // Age the ping > 60 seconds -> stale
        $bus->update(['last_location_received_at' => now()->subSeconds(90)]);
        $this->getJson('/api/parent/dashboard')
            ->assertOk()
            ->assertJsonPath('bus.isLocationStale', true);
    }

    public function test_driver_can_report_incident_notifies_parent_and_admin_and_updates_trip_status(): void
    {
        $school = School::create(['name' => 'School Inc', 'subdomain' => 'school-inc', 'is_active' => true, 'subscription_status' => 'active']);
        $admin = User::factory()->create(['school_id' => $school->id, 'role' => 'admin', 'status' => 'active']);
        $driver = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);
        $parent = User::factory()->create(['school_id' => $school->id, 'role' => 'parent', 'status' => 'active']);
        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus Alpha',
            'plate_number' => 'INC-001',
            'capacity' => 20,
            'driver_id' => $driver->id,
            'trip_status' => 'in_progress',
        ]);
        Student::create([
            'school_id' => $school->id,
            'full_name' => 'Salma',
            'grade' => 'CE2',
            'address' => 'Casablanca',
            'reg_code' => 'SALMA01',
            'parent_id' => $parent->id,
            'bus_id' => $bus->id,
            'status' => 'waiting',
        ]);
        $trip = Trip::create([
            'school_id' => $school->id,
            'bus_id' => $bus->id,
            'driver_id' => $driver->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now(),
        ]);

        Sanctum::actingAs($driver);
        $this->postJson('/api/driver/trip/report-incident', [
            'tripId' => $trip->id,
            'kind' => 'delayed',
            'severity' => 'medium',
            'reason' => 'Heavy traffic near Maarif',
        ])->assertOk()
            ->assertJsonPath('status', 'delayed')
            ->assertJsonPath('incidentReason', 'Heavy traffic near Maarif');

        $this->assertDatabaseHas('notifications', [
            'recipient_user_id' => $parent->id,
            'type' => 'delayed',
        ]);
        $this->assertDatabaseHas('notifications', [
            'recipient_user_id' => $admin->id,
            'type' => 'delayed',
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'school_id' => $school->id,
            'action' => 'trip_incident_reported',
        ]);
    }

    public function test_school_admin_can_toggle_optional_2fa_and_view_only_own_audit_logs(): void
    {
        $schoolA = School::create(['name' => 'School A', 'subdomain' => 'school-a', 'is_active' => true, 'subscription_status' => 'active']);
        $schoolB = School::create(['name' => 'School B', 'subdomain' => 'school-b', 'is_active' => true, 'subscription_status' => 'active']);
        $adminA = User::factory()->create([
            'school_id' => $schoolA->id,
            'role' => 'admin',
            'status' => 'active',
            'password' => 'SecretPass123!',
        ]);

        AuditLog::create([
            'school_id' => $schoolA->id,
            'action' => 'school_a_event',
            'severity' => 'info',
            'description' => 'Event in school A',
        ]);
        AuditLog::create([
            'school_id' => $schoolB->id,
            'action' => 'school_b_event',
            'severity' => 'critical',
            'description' => 'Secret event in school B',
        ]);

        Sanctum::actingAs($adminA);

        $logsResponse = $this->getJson('/api/admin/audit-logs')->assertOk();
        $actions = collect($logsResponse->json('logs'))->pluck('action')->all();
        $this->assertContains('school_a_event', $actions);
        $this->assertNotContains('school_b_event', $actions);

        $setup = $this->postJson('/api/admin/security/2fa/setup')->assertOk();
        $secret = $setup->json('secret');
        $code = app(TotpService::class)->codeForSlice($secret, (int) floor(time() / 30));

        $this->postJson('/api/admin/security/2fa/confirm', ['code' => $code])
            ->assertOk()
            ->assertJsonPath('two_factor_enabled', true);

        $this->postJson('/api/admin/security/2fa/disable', [
            'current_password' => 'SecretPass123!',
            'code' => $code,
        ])->assertOk()->assertJsonPath('two_factor_enabled', false);
    }
}
