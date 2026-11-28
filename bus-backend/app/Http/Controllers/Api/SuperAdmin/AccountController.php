<?php

namespace App\Http\Controllers\Api\SuperAdmin;

use App\Http\Controllers\Controller;
use App\Services\AuditLogger;
use App\Services\TotpService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class AccountController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json([
            'account' => $request->user()->fresh()->only(['name', 'email', 'phone', 'two_factor_enabled']),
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
            'action' => 'super_admin_2fa_enabled',
            'severity' => 'warning',
            'description' => 'Super admin enabled two-factor authentication.',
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
            'action' => 'super_admin_2fa_disabled',
            'severity' => 'warning',
            'description' => 'Super admin disabled two-factor authentication.',
            'auditable' => $user,
        ]);

        return response()->json([
            'message' => 'Two-factor authentication disabled.',
            'two_factor_enabled' => false,
        ]);
    }

    public function update(Request $request, AuditLogger $audit): JsonResponse
    {
        $request->merge(['email' => strtolower(trim((string) $request->input('email')))]);
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users')->ignore($request->user()->id)],
            'phone' => ['nullable', 'string', 'max:40'],
            'current_password' => ['required', 'current_password:sanctum'],
        ]);

        return DB::transaction(function () use ($request, $validated, $audit) {
            $user = $request->user()->newQuery()->lockForUpdate()->findOrFail($request->user()->id);
            if (! Hash::check($validated['current_password'], $user->password)) {
                throw ValidationException::withMessages(['current_password' => 'The current password is incorrect.']);
            }
            $before = $user->only(['name', 'email', 'phone']);
            $user->fill(collect($validated)->only(['name', 'email', 'phone'])->all());
            if ($user->isDirty('email')) {
                $user->email_verified_at = null;
            }
            $user->save();
            $audit->log([
                'action' => 'super_admin_profile_updated', 'description' => 'Super admin updated their account profile.',
                'auditable' => $user, 'old_values' => $before, 'new_values' => $user->only(['name', 'email', 'phone']),
            ]);

            return response()->json(['message' => 'Account saved.', 'account' => $user->only(['name', 'email', 'phone'])]);
        });
    }

    public function password(Request $request, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'current_password:sanctum'],
            'password' => ['required', 'string', 'min:8', 'confirmed', 'different:current_password'],
        ]);

        return DB::transaction(function () use ($request, $validated, $audit) {
            $user = $request->user()->newQuery()->lockForUpdate()->findOrFail($request->user()->id);
            if (! Hash::check($validated['current_password'], $user->password)) {
                throw ValidationException::withMessages(['current_password' => 'The current password is incorrect.']);
            }
            $user->update(['password' => $validated['password']]);
            $current = $request->user()->currentAccessToken();
            $user->tokens()->when($current instanceof PersonalAccessToken, fn ($query) => $query->where('id', '!=', $current->id))->delete();
            $audit->log([
                'action' => 'super_admin_password_changed', 'severity' => 'warning',
                'description' => 'Super admin changed their password and revoked other API sessions.', 'auditable' => $user,
            ]);

            return response()->json(['message' => 'Password changed. Other API sessions were revoked.']);
        });
    }

    public function sessions(Request $request): JsonResponse
    {
        $current = $request->user()->currentAccessToken();
        $sessions = $request->user()->tokens()->orderByDesc('id')->get()->map(fn ($token) => [
            'id' => (string) $token->id, 'name' => $token->name,
            'created_at' => $token->created_at, 'last_used_at' => $token->last_used_at,
            'expires_at' => $token->expires_at,
            'current' => $current instanceof PersonalAccessToken && $current->id === $token->id,
        ]);

        return response()->json(['sessions' => $sessions]);
    }

    public function revoke(Request $request, string $session, AuditLogger $audit): JsonResponse
    {
        return DB::transaction(function () use ($request, $session, $audit) {
            $token = $request->user()->tokens()->lockForUpdate()->findOrFail($session);
            $current = $request->user()->currentAccessToken();
            abort_if($current instanceof PersonalAccessToken && $current->id === $token->id, 422, 'Use sign out to end your current session.');
            $token->delete();
            $audit->log([
                'action' => 'super_admin_session_revoked', 'severity' => 'warning',
                'description' => 'Super admin revoked an API session.', 'new_values' => ['session_id' => (string) $token->id],
            ]);

            return response()->json(['message' => 'Session revoked.']);
        });
    }
}
