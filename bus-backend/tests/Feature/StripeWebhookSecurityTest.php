<?php

namespace Tests\Feature;

use App\Models\School;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class StripeWebhookSecurityTest extends TestCase
{
    use RefreshDatabase;

    public function test_webhook_rejects_missing_signature(): void
    {
        config(['services.stripe.webhook_secret' => 'whsec_test']);

        $this->postJson('/api/stripe/webhook', ['id' => 'evt_missing_signature'])
            ->assertStatus(400);
    }

    public function test_webhook_marks_failed_invoice_past_due_once(): void
    {
        config(['services.stripe.webhook_secret' => 'whsec_test']);

        $school = School::create([
            'name' => 'Webhook School',
            'subdomain' => 'webhook-school',
            'max_buses' => 5,
            'is_active' => true,
            'subscription_status' => 'active',
            'stripe_customer_id' => 'cus_test',
            'stripe_subscription_id' => 'sub_test',
        ]);

        $payload = json_encode([
            'id' => 'evt_payment_failed_once',
            'type' => 'invoice.payment_failed',
            'data' => [
                'object' => [
                    'customer' => 'cus_test',
                    'subscription' => 'sub_test',
                    'subscription_details' => [
                        'metadata' => [
                            'school_id' => (string) $school->id,
                        ],
                    ],
                ],
            ],
        ], JSON_THROW_ON_ERROR);

        $server = [
            'HTTP_STRIPE_SIGNATURE' => $this->stripeSignature($payload, 'whsec_test'),
            'CONTENT_TYPE' => 'application/json',
        ];

        $this->call('POST', '/api/stripe/webhook', [], [], [], $server, $payload)->assertOk();
        $this->call('POST', '/api/stripe/webhook', [], [], [], $server, $payload)->assertOk()->assertJsonPath('duplicate', true);

        $this->assertSame('past_due', $school->fresh()->subscription_status);
        $this->assertSame(1, DB::table('stripe_webhook_logs')->where('stripe_event_id', 'evt_payment_failed_once')->count());
        $this->assertDatabaseHas('audit_logs', [
            'school_id' => $school->id,
            'action' => 'subscription_payment_failed',
            'severity' => 'critical',
        ]);
    }

    public function test_failed_webhook_is_reprocessed_on_stripe_retry(): void
    {
        config(['services.stripe.webhook_secret' => 'whsec_test']);

        $school = School::create([
            'name' => 'Retry Webhook School',
            'subdomain' => 'retry-webhook-school',
            'max_buses' => 5,
            'is_active' => true,
            'subscription_status' => 'active',
            'stripe_customer_id' => 'cus_retry',
            'stripe_subscription_id' => 'sub_retry',
        ]);

        $payload = json_encode([
            'id' => 'evt_retry_payment_failed',
            'type' => 'invoice.payment_failed',
            'data' => ['object' => [
                'customer' => 'cus_retry',
                'subscription' => 'sub_retry',
                'subscription_details' => ['metadata' => ['school_id' => (string) $school->id]],
            ]],
        ], JSON_THROW_ON_ERROR);

        $server = [
            'HTTP_STRIPE_SIGNATURE' => $this->stripeSignature($payload, 'whsec_test'),
            'CONTENT_TYPE' => 'application/json',
        ];

        DB::table('stripe_webhook_logs')->insert([
            'stripe_event_id' => 'evt_retry_payment_failed',
            'event_type' => 'invoice.payment_failed',
            'status' => 'failed',
            'payload' => $payload,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->call('POST', '/api/stripe/webhook', [], [], [], $server, $payload)->assertOk();

        $this->assertSame('past_due', $school->fresh()->subscription_status);
        $this->assertDatabaseHas('stripe_webhook_logs', [
            'stripe_event_id' => 'evt_retry_payment_failed',
            'status' => 'processed',
        ]);
    }

    public function test_billing_rejects_unallowed_redirect_url_origins(): void
    {
        config(['cors.allowed_origins' => ['http://localhost:5173']]);
        config(['app.url' => 'http://localhost']);

        $school = School::create([
            'name' => 'Billing School',
            'subdomain' => 'billing-school',
            'max_buses' => 5,
            'is_active' => true,
            'subscription_status' => 'active',
            'stripe_customer_id' => 'cus_billing_test',
        ]);

        $admin = User::create([
            'school_id' => $school->id,
            'name' => 'Billing Admin',
            'email' => 'billing-admin@example.com',
            'password' => 'password123',
            'role' => 'admin',
            'status' => 'active',
        ]);

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/billing/subscribe', [
                'plan_id' => 'pro',
                'success_url' => 'https://evil-phishing.example/success',
                'cancel_url' => 'http://localhost:5173/admin/billing?cancel=1',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['success_url']);

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/billing/portal', [
                'return_url' => 'https://evil-phishing.example/portal-return',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['return_url']);
    }

    public function test_webhook_syncs_firebase_memberships_when_subscription_eligibility_changes(): void
    {
        config(['services.stripe.webhook_secret' => 'whsec_test']);

        $school = School::create([
            'name' => 'Webhook Sync School',
            'subdomain' => 'webhook-sync-school',
            'max_buses' => 5,
            'is_active' => true,
            'subscription_status' => 'active',
            'stripe_customer_id' => 'cus_sync_test',
            'stripe_subscription_id' => 'sub_sync_test',
        ]);

        $activeDriver = User::create([
            'school_id' => $school->id,
            'name' => 'Active Driver',
            'email' => 'webhook-driver@example.com',
            'password' => 'password123',
            'role' => 'driver',
            'status' => 'active',
        ]);

        $disabledParent = User::create([
            'school_id' => $school->id,
            'name' => 'Disabled Parent',
            'email' => 'webhook-disabled-parent@example.com',
            'password' => 'password123',
            'role' => 'parent',
            'status' => 'disabled',
        ]);

        // 1. Cancel subscription (with past period end so no grace remains) -> eligibility becomes false
        $cancelPayload = json_encode([
            'id' => 'evt_sub_canceled_sync',
            'type' => 'customer.subscription.deleted',
            'data' => [
                'object' => [
                    'id' => 'sub_sync_test',
                    'customer' => 'cus_sync_test',
                    'current_period_end' => now()->subDay()->timestamp,
                    'metadata' => ['school_id' => (string) $school->id],
                ],
            ],
        ], JSON_THROW_ON_ERROR);

        $this->call('POST', '/api/stripe/webhook', [], [], [], [
            'HTTP_STRIPE_SIGNATURE' => $this->stripeSignature($cancelPayload, 'whsec_test'),
            'CONTENT_TYPE' => 'application/json',
        ], $cancelPayload)->assertOk();

        $this->assertDatabaseHas('firebase_sync_failures', [
            'operation' => 'membership_sync',
            'user_id' => $activeDriver->id,
            'school_id' => $school->id,
            'desired_active' => false,
            'superseded_at' => null,
        ]);

        // 2. Reactivate subscription -> active users get desired_active = true, disabled users stay false
        $renewPayload = json_encode([
            'id' => 'evt_sub_renewed_sync',
            'type' => 'customer.subscription.updated',
            'data' => [
                'object' => [
                    'id' => 'sub_sync_test',
                    'customer' => 'cus_sync_test',
                    'status' => 'active',
                    'items' => ['data' => [['price' => ['id' => 'price_pro']]]],
                    'metadata' => ['school_id' => (string) $school->id, 'max_buses' => '20'],
                ],
            ],
        ], JSON_THROW_ON_ERROR);

        $this->call('POST', '/api/stripe/webhook', [], [], [], [
            'HTTP_STRIPE_SIGNATURE' => $this->stripeSignature($renewPayload, 'whsec_test'),
            'CONTENT_TYPE' => 'application/json',
        ], $renewPayload)->assertOk();

        $this->assertDatabaseHas('firebase_sync_failures', [
            'operation' => 'membership_sync',
            'user_id' => $activeDriver->id,
            'school_id' => $school->id,
            'desired_active' => true,
            'superseded_at' => null,
        ]);

        $this->assertDatabaseHas('firebase_sync_failures', [
            'operation' => 'membership_sync',
            'user_id' => $disabledParent->id,
            'school_id' => $school->id,
            'desired_active' => false,
            'superseded_at' => null,
        ]);
    }

    public function test_webhook_ignores_stale_out_of_order_events(): void
    {
        config(['services.stripe.webhook_secret' => 'whsec_test']);
        $latestTimestamp = now()->timestamp;

        $school = School::create([
            'name' => 'Order Guard School',
            'subdomain' => 'order-guard-school',
            'max_buses' => 20,
            'is_active' => true,
            'subscription_status' => 'active',
            'stripe_customer_id' => 'cus_order_test',
            'stripe_subscription_id' => 'sub_order_test',
            'stripe_last_event_at' => $latestTimestamp,
        ]);

        // Stale canceled event from an earlier timestamp should be ignored
        $stalePayload = json_encode([
            'id' => 'evt_stale_cancel',
            'type' => 'customer.subscription.deleted',
            'created' => $latestTimestamp - 300,
            'data' => [
                'object' => [
                    'id' => 'sub_order_test',
                    'customer' => 'cus_order_test',
                    'metadata' => ['school_id' => (string) $school->id],
                ],
            ],
        ], JSON_THROW_ON_ERROR);

        $this->call('POST', '/api/stripe/webhook', [], [], [], [
            'HTTP_STRIPE_SIGNATURE' => $this->stripeSignature($stalePayload, 'whsec_test'),
            'CONTENT_TYPE' => 'application/json',
        ], $stalePayload)->assertOk();

        $this->assertSame('active', $school->fresh()->subscription_status);
        $this->assertSame($latestTimestamp, $school->fresh()->stripe_last_event_at);
    }

    private function stripeSignature(string $payload, string $secret): string
    {
        $timestamp = time();
        $signature = hash_hmac('sha256', "{$timestamp}.{$payload}", $secret);

        return "t={$timestamp},v1={$signature}";
    }
}
