<?php

namespace App\Models;

use App\Traits\BelongsToSchool;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Trip extends Model
{
    use BelongsToSchool, SoftDeletes;

    public const ACTIVE_STATUSES = ['in_progress', 'delayed', 'emergency'];

    protected $fillable = [
        'school_id',
        'bus_id',
        'driver_id',
        'type',
        'trip_date',
        'status',
        'incident_reason',
        'incident_severity',
        'incident_reported_at',
        'started_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'trip_date' => 'date',
            'incident_reported_at' => 'datetime',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    public function bus(): BelongsTo
    {
        return $this->belongsTo(Bus::class);
    }

    public function driver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'driver_id');
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class);
    }

    public function presences(): HasMany
    {
        return $this->hasMany(Presence::class, 'trip_id');
    }

    public function driverAssignments(): HasMany
    {
        return $this->hasMany(TripDriverAssignment::class, 'trip_id');
    }
}
