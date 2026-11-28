<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('schools', function (Blueprint $table): void {
            $table->string('address')->nullable()->after('primary_color');
            $table->string('phone', 40)->nullable()->after('address');
            $table->string('email')->nullable()->after('phone');
            $table->string('school_hours', 120)->nullable()->after('email');
            $table->text('holidays')->nullable()->after('school_hours');
        });
    }

    public function down(): void
    {
        Schema::table('schools', function (Blueprint $table): void {
            $table->dropColumn(['address', 'phone', 'email', 'school_hours', 'holidays']);
        });
    }
};
