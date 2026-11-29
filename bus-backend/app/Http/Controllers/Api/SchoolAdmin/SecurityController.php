<?php

namespace App\Http\Controllers\Api\SchoolAdmin;

use App\Http\Controllers\Controller;
use App\Services\AuditLogger;
use App\Services\TotpService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class SecurityController extends Controller
{
    public function status(Request $request): JsonResponse
    {
        return response()->json([
            'two_factor_enabled' => (bool) $request->user()->two_factor_enabled,
        ]);
    }

    public function setupTwoFactor(Request $request, TotpService $totp): JsonResponse
    {
        $user = $request->user();
        $secret = $totp->generateSecret();
        Cache::put("2fa_setup:{$user->id}", $secret, now()->addMinutes(10));

        return response()->json([
            'secret' => $secret,
            'otpauth_uri' => $totp->provisioningUri('Transpory', $user->email, $secret),
        ]);
    }

    public function confirmTwoFactor(Request $request, TotpService $totp, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'digits:6'],
        ]);

        $user = $request->user();
        $secret = Cache::get("2fa_setup:{$user->id}");

        if (! is_string($secret) || ! $totp->verifyCode($secret, $validated['code'])) {
            return response()->json(['message' => 'Invalid or expired two-factor verification code.'], 422);
        }

        $user->two_factor_secret = $secret;
        $user->two_factor_enabled = true;
        $user->save();
        Cache::forget("2fa_setup:{$user->id}");

        $audit->log([
            'school_id' => $user->school_id,
            'action' => 'school_admin_2fa_enabled',
            'severity' => 'warning',
            'description' => 'School administrator enabled two-factor authentication.',
            'auditable' => $user,
        ]);

        return response()->json([
            'message' => 'Two-factor authentication enabled.',
            'two_factor_enabled' => true,
        ]);
    }

    public function disableTwoFactor(Request $request, TotpService $totp, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'current_password:sanctum'],
            'code' => ['required', 'digits:6'],
        ]);

        $user = $request->user();
        if (! $user->two_factor_enabled || ! $user->two_factor_secret || ! $totp->verifyCode((string) $user->two_factor_secret, $validated['code'])) {
            return response()->json(['message' => 'Invalid two-factor authentication code.'], 422);
        }

        $user->two_factor_secret = null;
        $user->two_factor_enabled = false;
        $user->save();

        $audit->log([
            'school_id' => $user->school_id,
            'action' => 'school_admin_2fa_disabled',
            'severity' => 'warning',
            'description' => 'School administrator disabled two-factor authentication.',
            'auditable' => $user,
        ]);

        return response()->json([
            'message' => 'Two-factor authentication disabled.',
            'two_factor_enabled' => false,
        ]);
    }
}
