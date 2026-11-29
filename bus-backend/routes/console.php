<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use App\Services\FirebaseMembershipSynchronizer;
use App\Services\TripHandoverEscalator;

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

Artisan::command('handovers:escalate-expired', function (TripHandoverEscalator $escalator) {
    $count = $escalator->escalateExpired();
    $silent = $escalator->alertSilentTrips();
    $this->info("Escalated {$count} expired handover(s) and alerted {$silent} silent trip(s).");
})->purpose('Escalate expired pending trip handovers and silent GPS trips to school administrators');

Schedule::command('handovers:escalate-expired')
    ->everyMinute()
    ->withoutOverlapping();
