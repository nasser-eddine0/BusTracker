<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use App\Services\FirebaseMembershipSynchronizer;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('firebase:dispatch-membership-syncs {--limit=100}', function (FirebaseMembershipSynchronizer $synchronizer) {
    $count = $synchronizer->dispatchDue(max(1, min(1000, (int) $this->option('limit'))));
    $this->info("Dispatched {$count} Firebase projection synchronization record(s).");
})->purpose('Dispatch due Firebase projection synchronization records for recovery');

Schedule::command('firebase:dispatch-membership-syncs')
    ->everyFiveMinutes()
    ->withoutOverlapping();
