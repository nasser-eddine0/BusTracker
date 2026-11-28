<?php

namespace App\Http\Controllers;

use App\Jobs\RetryFirebaseProjection;
use App\Models\FirebaseSyncFailure;
use App\Services\FirebaseService;
use Illuminate\Support\Facades\Log;
use Throwable;

abstract class Controller
{
    /**
     * Project a realtime event to Firebase, recording a durable retry job if projection fails.
     */
    protected function projectRealtime(string $event, array $context, callable $callback): void
    {
        try {
            $callback(app(FirebaseService::class));
        } catch (Throwable $exception) {
            Log::warning("Firebase realtime projection failed: {$event}", $context + [
                'error' => $exception->getMessage(),
            ]);

            $failure = FirebaseSyncFailure::create([
                'operation' => $event,
                'context' => $context,
                'school_id' => isset($context['school_id']) ? (int) $context['school_id'] : null,
                'attempts' => 1,
                'status' => 'failed',
                'last_attempt_at' => now(),
                'next_retry_at' => now()->addMinute(),
                'last_error' => $exception->getMessage(),
            ]);

            try {
                RetryFirebaseProjection::dispatch($failure->id);
            } catch (Throwable $dispatchException) {
                Log::warning("Firebase projection retry dispatch failed: {$event}", $context + [
                    'sync_id' => $failure->id,
                    'error' => $dispatchException->getMessage(),
                ]);
            }
        }
    }
}
