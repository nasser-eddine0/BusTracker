<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('schools', function (Blueprint $table): void {
            if (! Schema::hasColumn('schools', 'stripe_last_event_at')) {
                $table->unsignedBigInteger('stripe_last_event_at')->nullable()->after('subscription_ends_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('schools', function (Blueprint $table): void {
            if (Schema::hasColumn('schools', 'stripe_last_event_at')) {
                $table->dropColumn('stripe_last_event_at');
            }
        });
    }
};
