<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('buses', function (Blueprint $table) {
            $table->timestamp('last_location_captured_at')->nullable()->after('longitude_actuelle');
            $table->timestamp('last_location_received_at')->nullable()->after('last_location_captured_at');
            $table->date('insurance_expires_at')->nullable()->after('last_location_received_at');
            $table->date('inspection_expires_at')->nullable()->after('insurance_expires_at');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->date('license_expires_at')->nullable()->after('cin');
        });

        Schema::table('trips', function (Blueprint $table) {
            $table->string('incident_reason', 500)->nullable()->after('status');
            $table->string('incident_severity', 24)->nullable()->after('incident_reason');
            $table->timestamp('incident_reported_at')->nullable()->after('incident_severity');
        });
    }

    public function down(): void
    {
        Schema::table('buses', function (Blueprint $table) {
            $table->dropColumn([
                'last_location_captured_at',
                'last_location_received_at',
                'insurance_expires_at',
                'inspection_expires_at',
            ]);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('license_expires_at');
        });

        Schema::table('trips', function (Blueprint $table) {
            $table->dropColumn([
                'incident_reason',
                'incident_severity',
                'incident_reported_at',
            ]);
        });
    }
};
