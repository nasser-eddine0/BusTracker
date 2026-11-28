<?php

namespace App\Imports;

use App\Models\Student;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Maatwebsite\Excel\Concerns\ToCollection;
use Maatwebsite\Excel\Concerns\WithHeadingRow;

class StudentsImport implements ToCollection, WithHeadingRow
{
    /**
     * Dynamic column mapping: DB field => Excel header key.
     *
     * Example: ['student_name' => 'nom_eleve', 'parent_cin' => 'cin_du_pere', ...]
     */
    private array $mapping;
    private int $schoolId;
    protected array $affectedParentIds = [];

    public function __construct(array $mapping = [], int $schoolId = 0)
    {
        $this->mapping = $mapping;
        $this->schoolId = $schoolId;
    }

    /**
     * Get the unique IDs of all parents created or updated during the import.
     */
    public function getAffectedParentIds(): array
    {
        return array_values(array_unique(array_filter($this->affectedParentIds)));
    }

    /**
     * Read a value from a row using the dynamic mapping.
     * Falls back to null if the mapping key or row value doesn't exist.
     */
    private function mapped(Collection $row, string $field): ?string
    {
        $excelKey = $this->mapping[$field] ?? null;

        if ($excelKey === null) {
            return null;
        }

        // Normalize: lowercase, strip everything except letters and digits
        $normalize = fn(string $s): string => preg_replace('/[^a-z0-9]/', '', strtolower($s));
        $target = $normalize($excelKey);

        // Try direct access first (fastest path)
        $value = $row->get($excelKey);

        // If not found, search through ALL row keys with normalized comparison
        // This handles any difference between Str::slug() and Maatwebsite's heading formatter
        if ($value === null) {
            foreach ($row as $key => $val) {
                if ($normalize((string) $key) === $target) {
                    $value = $val;
                    break;
                }
            }
        }

        if ($value === null) {
            return null;
        }

        $trimmed = trim((string) $value);
        return $trimmed !== '' ? $trimmed : null;
    }

    private function normalizedAddress(?string $address): ?string
    {
        if ($address === null) {
            return null;
        }

        return strcasecmp($address, 'unknown') === 0 ? null : $address;
    }

    private function generatedParentEmail(string $parentCin): string
    {
        $safeCin = trim((string) preg_replace('/[^a-z0-9]+/', '-', strtolower($parentCin)), '-');
        if ($safeCin === '') {
            $safeCin = 'parent-' . Str::lower(Str::random(6));
        }

        return $safeCin . '.school-' . $this->schoolId . '@parent.generated';
    }

    private function uniqueGeneratedParentEmail(string $parentCin, ?int $existingParentId = null): string
    {
        $baseEmail = $this->generatedParentEmail($parentCin);
        $candidate = $baseEmail;
        $counter = 1;

        while (User::withoutGlobalScope('school')
            ->withTrashed()
            ->where('email', $candidate)
            ->when($existingParentId, fn ($q) => $q->where('id', '!=', $existingParentId))
            ->exists()
        ) {
            [$name, $domain] = explode('@', $baseEmail, 2);
            $candidate = "{$name}-{$counter}@{$domain}";
            $counter++;
        }

        return $candidate;
    }

    private function resolveParentEmail(?string $excelEmail, string $parentCin, ?int $existingParentId = null): string
    {
        $trimmedEmail = $excelEmail !== null ? strtolower(trim($excelEmail)) : null;

        if (!empty($trimmedEmail) && filter_var($trimmedEmail, FILTER_VALIDATE_EMAIL)) {
            $taken = User::withoutGlobalScope('school')
                ->withTrashed()
                ->where('email', $trimmedEmail)
                ->when($existingParentId, fn ($q) => $q->where('id', '!=', $existingParentId))
                ->exists();

            if (!$taken) {
                return $trimmedEmail;
            }
        }

        return $this->uniqueGeneratedParentEmail($parentCin, $existingParentId);
    }

    private function uniqueRegCode(): string
    {
        do {
            $code = strtoupper(Str::random(8));
        } while (Student::withoutGlobalScope('school')->where('reg_code', $code)->exists());

        return $code;
    }

    public function collection(Collection $rows)
    {
        DB::transaction(function () use ($rows) {
            foreach ($rows as $row) {
                $parentCin  = $this->mapped($row, 'parent_cin');
                $studentName = $this->mapped($row, 'student_name');

                // Skip rows missing critical data
                if (empty($parentCin) || empty($studentName)) {
                    continue;
                }

                // 1. Find or Create the Parent using CIN as unique key within the school
                $parent = User::withoutGlobalScope('school')
                    ->where('school_id', $this->schoolId)
                    ->where('cin', $parentCin)
                    ->first();

                if (! $parent) {
                    $parent = User::create([
                        'school_id' => $this->schoolId,
                        'name'      => $this->mapped($row, 'parent_name') ?? 'Parent',
                        'email'     => $this->resolveParentEmail($this->mapped($row, 'parent_email'), $parentCin),
                        'phone'     => $this->mapped($row, 'parent_phone'),
                        'password'  => Str::password(16),
                        'role'      => 'parent',
                        'status'    => 'active',
                        'cin'       => $parentCin,
                    ]);
                } else {
                    $updates = [];
                    $excelName  = $this->mapped($row, 'parent_name');
                    $excelEmail = $this->mapped($row, 'parent_email');
                    $excelPhone = $this->mapped($row, 'parent_phone');

                    if ($excelName && $excelName !== $parent->name) {
                        $updates['name'] = $excelName;
                    }
                    if ($excelPhone && $excelPhone !== $parent->phone) {
                        $updates['phone'] = $excelPhone;
                    }
                    if ($excelEmail) {
                        $trimmedExcelEmail = strtolower(trim($excelEmail));
                        if ($trimmedExcelEmail !== strtolower($parent->email) && filter_var($trimmedExcelEmail, FILTER_VALIDATE_EMAIL)) {
                            $isTaken = User::withoutGlobalScope('school')
                                ->withTrashed()
                                ->where('email', $trimmedExcelEmail)
                                ->where('id', '!=', $parent->id)
                                ->exists();

                            if (! $isTaken) {
                                $updates['email'] = $trimmedExcelEmail;
                            }
                        }
                    }

                    if (!empty($updates)) {
                        $parent->update($updates);
                    }
                }

                $this->affectedParentIds[] = (int) $parent->id;

                // 2. Find or Create the Student (unique combo: name + parent + school)
                $student = Student::withoutGlobalScope('school')
                    ->where('school_id', $this->schoolId)
                    ->where('full_name', $studentName)
                    ->where('parent_id', $parent->id)
                    ->first();

                if (! $student) {
                    $student = Student::create([
                        'school_id'          => $this->schoolId,
                        'full_name'          => $studentName,
                        'parent_id'          => $parent->id,
                        'reg_code'           => $this->uniqueRegCode(),
                        'address'            => $this->normalizedAddress($this->mapped($row, 'student_address')) ?? 'N/A',
                        'grade'              => $this->mapped($row, 'grade'),
                        'bus_id'             => null,
                        'home_lat'           => null,
                        'home_lng'           => null,
                        'latitude'           => null,
                        'longitude'          => null,
                        'location_conformee' => false,
                        'status'             => 'waiting',
                    ]);
                } else {
                    $studentUpdates = [];
                    $newAddress = $this->normalizedAddress($this->mapped($row, 'student_address'));
                    $newGrade   = $this->mapped($row, 'grade');

                    if ($newAddress && $newAddress !== $student->address) {
                        $studentUpdates['address'] = $newAddress;
                    }
                    if ($newGrade && $newGrade !== $student->grade) {
                        $studentUpdates['grade'] = $newGrade;
                    }

                    if (!empty($studentUpdates)) {
                        $student->update($studentUpdates);
                    }
                }
            }
        });
    }
}
