<?php

namespace App\Models;

use App\Traits\BelongsToSchool;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Bus extends Model
{
    use BelongsToSchool, SoftDeletes;

    protected $fillable = [
        'school_id',
        'bus_name',
        'plate_number',
        'capacity',
        'driver_id',
        'route_name',
        'school_name',
        'latitude_actuelle',
        'longitude_actuelle',
        'last_location_captured_at',
        'last_location_received_at',
        'insurance_expires_at',
        'inspection_expires_at',
        'trip_status',
        'trip_started_at',
        'trip_completed_at',
    ];

    protected function casts(): array
    {
        return [
            'latitude_actuelle' => 'float',
            'longitude_actuelle' => 'float',
            'last_location_captured_at' => 'datetime',
            'last_location_received_at' => 'datetime',
            'insurance_expires_at' => 'date',
            'inspection_expires_at' => 'date',
            'trip_started_at' => 'datetime',
            'trip_completed_at' => 'datetime',
        ];
    }

    public function driver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'driver_id');
    }

    public function driverUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'driver_id');
    }

    public function students(): HasMany
    {
        return $this->hasMany(Student::class);
    }

    public function trips(): HasMany
    {
        return $this->hasMany(Trip::class);
    }

    public function activeTrip(): HasOne
    {
        return $this->hasOne(Trip::class)
            ->whereIn('trips.status', Trip::ACTIVE_STATUSES)
            ->whereDate('trips.trip_date', now()->toDateString())
            ->latestOfMany();
    }

    public function chauffeur(): HasOne
    {
        return $this->hasOne(User::class, 'id', 'driver_id');
    }
}
