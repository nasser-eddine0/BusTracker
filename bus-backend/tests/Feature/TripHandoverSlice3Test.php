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

class TripHandoverSlice3Test extends TestCase
{
    use RefreshDatabase;

    public function test_active_driver_can_request_backup_with_mounted_count_and_last_gps_while_others_are_rejected(): void
    {
        $school = School::create(['name' => 'School S3', 'subdomain' => 's3', 'is_active' => true, 'subscription_status' => 'active']);
        $admin = User::factory()->create(['school_id' => $school->id, 'role' => 'admin', 'status' => 'active']);
        $driver = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active', 'name' => 'Hassan']);
        $otherDriver = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);

        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus 05',
            'plate_number' => 'S3-005',
            'capacity' => 24,
            'driver_id' => $driver->id,
            'latitude_actuelle' => 33.5891,
            'longitude_actuelle' => -7.6123,
            'last_location_received_at' => now()->subSeconds(10),
            'trip_status' => 'in_progress',
        ]);
        Student::create([
            'school_id' => $school->id,
            'full_name' => 'Lina',
            'grade' => 'CM1',
            'address' => 'Casa',
            'reg_code' => 'S3KID1',
            'bus_id' => $bus->id,
            'status' => 'mounted',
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

        // Unassigned driver rejected
        Sanctum::actingAs($otherDriver);
        $this->postJson('/api/driver/trip/request-backup', [
            'tripId' => $trip->id,
            'reason' => 'Unauthorized',
        ])->assertStatus(404);

        // Active driver requests backup -> alerts admin with mountedCount & lastLocation
        Sanctum::actingAs($driver);
        $this->postJson('/api/driver/trip/request-backup', [
            'tripId' => $trip->id,
            'reason' => 'Engine failure',
        ])->assertOk()
            ->assertJsonPath('status', 'emergency')
            ->assertJsonPath('mountedCount', 1)
            ->assertJsonPath('lastLocation.lat', 33.5891);

        $this->assertDatabaseHas('notifications', [
            'recipient_user_id' => $admin->id,
            'type' => 'handover_requested',
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'school_id' => $school->id,
            'action' => 'trip_handover_requested',
        ]);
    }

    public function test_silent_gps_trip_alerts_school_admin_once_within_cooldown(): void
    {
        $school = School::create(['name' => 'School Silent', 'subdomain' => 'silent', 'is_active' => true, 'subscription_status' => 'active']);
        $admin = User::factory()->create(['school_id' => $school->id, 'role' => 'admin', 'status' => 'active']);
        $driver = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);

        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus Silent',
            'plate_number' => 'SIL-001',
            'capacity' => 20,
            'driver_id' => $driver->id,
            'last_location_received_at' => now()->subMinutes(5),
            'trip_status' => 'in_progress',
        ]);
        Student::create([
            'school_id' => $school->id,
            'full_name' => 'Sami',
            'grade' => 'CE2',
            'address' => 'Rabat',
            'reg_code' => 'SIL01',
            'bus_id' => $bus->id,
            'status' => 'mounted',
        ]);
        Trip::create([
            'school_id' => $school->id,
            'bus_id' => $bus->id,
            'driver_id' => $driver->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now()->subMinutes(10),
        ]);

        $this->artisan('handovers:escalate-expired')->assertExitCode(0);
        $this->assertSame(1, Notification::where('recipient_user_id', $admin->id)->where('type', 'trip_gps_silent')->count());

        // Second run within cooldown does not duplicate alert
        $this->artisan('handovers:escalate-expired')->assertExitCode(0);
        $this->assertSame(1, Notification::where('recipient_user_id', $admin->id)->where('type', 'trip_gps_silent')->count());
    }
}
