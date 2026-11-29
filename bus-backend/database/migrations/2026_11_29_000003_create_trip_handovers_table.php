<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('trip_handovers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('school_id')->constrained('schools')->cascadeOnDelete();
            $table->foreignId('trip_id')->constrained('trips')->cascadeOnDelete();
            $table->foreignId('from_driver_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('to_driver_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('bus_id')->nullable()->constrained('buses')->nullOnDelete();
            $table->string('status', 32)->default('pending');
            $table->string('reason', 500);
            $table->unsignedInteger('expected_mounted_count')->default(0);
            $table->json('expected_student_ids');
            $table->json('confirmed_student_ids')->nullable();
            $table->json('unaccounted_student_ids')->nullable();
            $table->unsignedInteger('extra_count')->default(0);
            $table->boolean('emergency_override')->default(false);
            $table->string('override_reason', 500)->nullable();
            $table->foreignId('initiated_by')->constrained('users')->cascadeOnDelete();
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('resolution_note', 500)->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('escalated_at')->nullable();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamps();

            $table->index(['school_id', 'trip_id', 'status']);
            $table->index(['school_id', 'to_driver_id', 'status']);
            $table->index(['status', 'expires_at', 'escalated_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trip_handovers');
    }
};
