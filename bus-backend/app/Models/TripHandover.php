<?php

namespace App\Models;

use App\Traits\BelongsToSchool;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TripHandover extends Model
{
    use BelongsToSchool;

    public const OPEN_STATUSES = ['pending', 'mismatch_frozen'];

    protected $fillable = [
        'school_id',
        'trip_id',
        'from_driver_id',
        'to_driver_id',
        'bus_id',
        'status',
        'reason',
        'expected_mounted_count',
        'expected_student_ids',
        'confirmed_student_ids',
        'unaccounted_student_ids',
        'extra_count',
        'emergency_override',
        'override_reason',
        'initiated_by',
        'resolved_by',
        'resolution_note',
        'expires_at',
        'escalated_at',
        'confirmed_at',
    ];

    protected function casts(): array
    {
        return [
            'expected_student_ids' => 'array',
            'confirmed_student_ids' => 'array',
            'unaccounted_student_ids' => 'array',
            'emergency_override' => 'boolean',
            'expires_at' => 'datetime',
            'escalated_at' => 'datetime',
            'confirmed_at' => 'datetime',
        ];
    }

    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    public function fromDriver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'from_driver_id');
    }

    public function toDriver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'to_driver_id');
    }

    public function bus(): BelongsTo
    {
        return $this->belongsTo(Bus::class);
    }
}
