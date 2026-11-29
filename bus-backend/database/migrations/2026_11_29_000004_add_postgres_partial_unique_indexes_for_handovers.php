<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();

        if (in_array($driver, ['pgsql', 'sqlite'], true)) {
            DB::statement(
                'CREATE UNIQUE INDEX trip_driver_assignments_one_open_per_trip ON trip_driver_assignments (trip_id) WHERE to_at IS NULL'
            );
            DB::statement(
                "CREATE UNIQUE INDEX trip_handovers_one_open_per_trip ON trip_handovers (trip_id) WHERE status IN ('pending', 'mismatch_frozen')"
            );
        }
    }

    public function down(): void
    {
        $driver = DB::getDriverName();

        if (in_array($driver, ['pgsql', 'sqlite'], true)) {
            DB::statement('DROP INDEX IF EXISTS trip_driver_assignments_one_open_per_trip');
            DB::statement('DROP INDEX IF EXISTS trip_handovers_one_open_per_trip');
        }
    }
};
