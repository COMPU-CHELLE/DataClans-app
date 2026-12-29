<?php

namespace App\Models\Support;

use App\Traits\Auditable;
use App\Traits\HasAuditFields;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;
use Illuminate\Database\Eloquent\SoftDeletes;

class User extends Authenticatable
{
    use HasApiTokens, SoftDeletes, Auditable, HasAuditFields;

    const MODULE = 'SOPORTE';
    const LOG_NAME = 'USUARIOS';


    // 🔥 PRIMARY KEY REAL
    protected $primaryKey = 'codmov';
    public $incrementing = true;
    protected $keyType = 'int';
    protected $guarded = ['codmov'];
    protected $connection = 'mysql';

    protected $hidden = [
        'password',
        'remember_token',
    ];

    public function getAuthIdentifierName()
    {
        return 'codmov';
    }

    public function companies()
    {
        return $this->belongsToMany(
            Company::class,
            'user_company_context',
            'user_id',
            'company_id'
        )->withPivot([
            'role_id',
            'profile_id',
            'branch_id',
            'coscen_id',
            'prepos_id',
            'prefac_id'
        ])->withTimestamps();
    }

    public function roles()
    {
        return $this->belongsToMany(
            Role::class,
            'user_company_context',
            'user_id',
            'role_id'
        )->withPivot([
            'company_id',
            'profile_id',
            'branch_id',
            'coscen_id',
            'prepos_id',
            'prefac_id',
        ])->withTimestamps();
    }

    // Si es Soporte
    public function supportRoles()
    {
        return $this->belongsToMany(
            Role::class,
            'user_roles',
            'user_id',
            'role_id'
        );
    }

    /**
     * ¿Es usuario SOPORTE? (exento de la regla de sesión única)
     */
    public function isSupport(): bool
    {
        return UserRole::query()
            ->where('user_id', $this->codmov)
            ->whereHas('role', function ($q) {
                $q->whereRaw('UPPER(code) = ?', ['SOPORTE'])
                    ->orWhereRaw('UPPER(name) = ?', ['SOPORTE']);
            })
            ->exists();
    }

    public function contexts()
    {
        return $this->hasMany(
            UserCompanyContext::class,
            'user_id',
            'codmov'
        );
    }

    public function contextForCompany(int $companyId)
    {
        return $this->hasOne(
            UserCompanyContext::class,
            'user_id',
            'codmov'
        )->where('company_id', $companyId);
    }

}

