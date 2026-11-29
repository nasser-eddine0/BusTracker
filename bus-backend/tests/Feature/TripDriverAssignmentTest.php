<?php

namespace Tests\Feature;

use App\Models\Bus;
use App\Models\School;
use App\Models\Student;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TripDriverAssignmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_previous_driver_is_rejected_and_current_trip_driver_can_operate_after_handover(): void
    {
        $school = School::create([
            'name' => 'School Slice 1',
            'subdomain' => 'slice-1',
            'is_active' => true,
            'subscription_status' => 'active',
        ]);
        $driverA = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);
        $driverB = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);
        $parent = User::factory()->create(['school_id' => $school->id, 'role' => 'parent', 'status' => 'active']);

        // Permanent bus belongs to Driver A
        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus 01',
            'plate_number' => 'SL1-001',
            'capacity' => 24,
            'driver_id' => $driverA->id,
            'trip_status' => 'in_progress',
        ]);

        $student = Student::create([
            'school_id' => $school->id,
            'full_name' => 'Youssef',
            'grade' => 'CM2',
            'address' => 'Rabat',
            'reg_code' => 'SLICE101',
            'parent_id' => $parent->id,
            'bus_id' => $bus->id,
            'status' => 'mounted',
        ]);

        // Active trip is currently driven by Driver B (buses.driver_id remains Driver A)
        $trip = Trip::create([
            'school_id' => $school->id,
            'bus_id' => $bus->id,
            'driver_id' => $driverB->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now(),
        ]);

        // 1. Previous driver (Driver A) MUST be rejected on student status update
        Sanctum::actingAs($driverA);
        $this->postJson("/api/driver/students/{$student->id}/status", [
            'busId' => $bus->id,
            'status' => 'absent',
        ])->assertStatus(403);

        // 2. Previous driver MUST NOT see activeTripId on dashboard
        $this->getJson('/api/driver/dashboard')
            ->assertOk()
            ->assertJsonPath('bus.activeTripId', null);

        // 3. Current trip driver (Driver B) MUST see the bus, preserved mounted student, and activeTripId
        Sanctum::actingAs($driverB);
        $this->getJson('/api/driver/dashboard')
            ->assertOk()
            ->assertJsonPath('bus.id', (string) $bus->id)
            ->assertJsonPath('bus.activeTripId', (string) $trip->id)
            ->assertJsonPath("students.{$student->id}.status", 'mounted');

        // 4. Current trip driver (Driver B) MUST be able to update student status
        $this->postJson("/api/driver/students/{$student->id}/status", [
            'busId' => $bus->id,
            'status' => 'absent',
        ])->assertOk();

        $this->assertDatabaseHas('students', [
            'id' => $student->id,
            'status' => 'absent',
        ]);
    }

    public function test_driver_from_another_school_and_driver_without_active_trip_are_rejected(): void
    {
        $schoolA = School::create(['name' => 'School A', 'subdomain' => 'sa-s1', 'is_active' => true, 'subscription_status' => 'active']);
        $schoolB = School::create(['name' => 'School B', 'subdomain' => 'sb-s1', 'is_active' => true, 'subscription_status' => 'active']);

        $driverA = User::factory()->create(['school_id' => $schoolA->id, 'role' => 'driver', 'status' => 'active']);
        $driverB = User::factory()->create(['school_id' => $schoolB->id, 'role' => 'driver', 'status' => 'active']);
        $idleDriverA = User::factory()->create(['school_id' => $schoolA->id, 'role' => 'driver', 'status' => 'active']);

        $busA = Bus::create([
            'school_id' => $schoolA->id,
            'bus_name' => 'Bus A',
            'plate_number' => 'SA-001',
            'capacity' => 20,
            'driver_id' => $driverA->id,
            'trip_status' => 'in_progress',
        ]);
        $studentA = Student::create([
            'school_id' => $schoolA->id,
            'full_name' => 'Amina',
            'grade' => 'CE1',
            'address' => 'Fes',
            'reg_code' => 'AMINA01',
            'bus_id' => $busA->id,
            'status' => 'waiting',
        ]);
        Trip::create([
            'school_id' => $schoolA->id,
            'bus_id' => $busA->id,
            'driver_id' => $driverA->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now(),
        ]);

        // Cross-school driver rejected
        Sanctum::actingAs($driverB);
        $this->postJson("/api/driver/students/{$studentA->id}/status", [
            'busId' => $busA->id,
            'status' => 'mounted',
        ])->assertStatus(404);

        // Same-school driver without active trip or bus sees null bus and is rejected
        Sanctum::actingAs($idleDriverA);
        $this->getJson('/api/driver/dashboard')
            ->assertOk()
            ->assertJsonPath('bus', null);

        $this->postJson("/api/driver/students/{$studentA->id}/status", [
            'busId' => $busA->id,
            'status' => 'mounted',
        ])->assertStatus(403);
    }

    public function test_permanent_driver_can_start_next_trip_and_creates_assignment_record(): void
    {
        $school = School::create(['name' => 'School Next', 'subdomain' => 's-next', 'is_active' => true, 'subscription_status' => 'active']);
        $driverA = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);
        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus Next',
            'plate_number' => 'NXT-001',
            'capacity' => 20,
            'driver_id' => $driverA->id,
            'trip_status' => 'idle',
        ]);

        Sanctum::actingAs($driverA);
        $response = $this->postJson('/api/driver/trip/start', [
            'busId' => $bus->id,
            'type' => 'aller',
        ])->assertStatus(201);

        $tripId = (int) $response->json('trip.id');
        $this->assertDatabaseHas('trip_driver_assignments', [
            'school_id' => $school->id,
            'trip_id' => $tripId,
            'driver_id' => $driverA->id,
            'bus_id' => $bus->id,
            'to_at' => null,
        ]);
    }

    public function test_previous_driver_is_rejected_on_gps_ping_incident_and_finalize_while_current_driver_succeeds(): void
    {
        $school = School::create(['name' => 'School GPS Auth', 'subdomain' => 'gps-auth', 'is_active' => true, 'subscription_status' => 'active']);
        $driverA = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);
        $driverB = User::factory()->create(['school_id' => $school->id, 'role' => 'driver', 'status' => 'active']);

        $bus = Bus::create([
            'school_id' => $school->id,
            'bus_name' => 'Bus GPS Auth',
            'plate_number' => 'GA-001',
            'capacity' => 20,
            'driver_id' => $driverA->id,
            'latitude_actuelle' => 33.5000,
            'longitude_actuelle' => -7.5000,
            'trip_status' => 'in_progress',
        ]);
        $student = Student::create([
            'school_id' => $school->id,
            'full_name' => 'Karim',
            'grade' => 'CM1',
            'address' => 'Casa',
            'reg_code' => 'KARIM01',
            'bus_id' => $bus->id,
            'status' => 'mounted',
        ]);
        $trip = Trip::create([
            'school_id' => $school->id,
            'bus_id' => $bus->id,
            'driver_id' => $driverB->id,
            'type' => 'aller',
            'trip_date' => now()->toDateString(),
            'status' => 'in_progress',
            'started_at' => now(),
        ]);

        // Previous driver (Driver A) must be rejected on GPS ping and must NOT overwrite live coordinates
        Sanctum::actingAs($driverA);
        $this->postJson('/api/driver/trip/ping-location', [
            'tripId' => $trip->id,
            'latitude' => 34.0000,
            'longitude' => -6.8000,
        ])->assertStatus(404);

        $bus->refresh();
        $this->assertEquals(33.5, (float) $bus->latitude_actuelle);

        // Previous driver must be rejected on incident report & finalize
        $this->postJson('/api/driver/trip/report-incident', [
            'tripId' => $trip->id,
            'kind' => 'delayed',
            'severity' => 'low',
            'reason' => 'Unauthorized',
        ])->assertStatus(404);

        $this->postJson("/api/trips/{$trip->id}/finalize", [
            'attendance' => [['student_id' => $student->id, 'status' => 'dropped']],
        ])->assertStatus(403);

        // Current trip driver (Driver B) succeeds on GPS ping and finalize
        Sanctum::actingAs($driverB);
        $this->postJson('/api/driver/trip/ping-location', [
            'tripId' => $trip->id,
            'latitude' => 33.5800,
            'longitude' => -7.5900,
        ])->assertOk();

        $this->postJson("/api/trips/{$trip->id}/finalize", [
            'attendance' => [['student_id' => $student->id, 'status' => 'dropped']],
        ])->assertOk();
    }
}
