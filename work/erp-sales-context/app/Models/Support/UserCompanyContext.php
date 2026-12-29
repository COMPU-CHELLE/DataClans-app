<?php

namespace App\Models\Support;

use App\Models\BaseModel;
use App\Models\Tenant\Branch;
use App\Models\Tenant\CostCenter;
use App\Models\Tenant\Prefix;
use App\Models\Tenant\Profile;
use Illuminate\Database\Eloquent\Builder;

class UserCompanyContext extends BaseModel
{
    const MODULE = 'SOPORTE';
    const LOG_NAME = 'ROLES DE USUARIOS EN EMPRESAS';

    protected $table = 'user_company_context';

    protected $fillable = [
        'user_id',
        'company_id',
        'role_id',
        'profile_id',
        'branch_id',
        'coscen_id',
        'prepos_id',
        'prefac_id'
    ];

    protected $casts = [
        'user_id' => 'integer',
        'company_id' => 'integer',
        'role_id' => 'integer',
        'profile_id' => 'integer',
        'branch_id' => 'integer',
        'coscen_id' => 'integer',
        'prepos_id' => 'integer',
        'prefac_id' => 'integer',
    ];

    public function user()
    {
        return $this->belongsTo(User::class,    'user_id',    'codmov');
    }

    public function company()
    {
        return $this->belongsTo(Company::class, 'company_id', 'codmov');
    }

    public function role()
    {
        return $this->belongsTo(Role::class,    'role_id',    'codmov');
    }

    public function profile()
    {
        return $this->belongsTo(Profile::class, 'profile_id', 'codmov');
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class,  'branch_id',    'codmov');
    }

    public function costCenter()
    {
        return $this->belongsTo(CostCenter::class, 'coscen_id', 'codmov');
    }

    public function prefix_pos()
    {
        return $this->belongsTo(Prefix::class, 'prepos_id', 'codmov');
    }

    public function prefix_fac()
    {
        return $this->belongsTo(Prefix::class, 'prefac_id', 'codmov');
    }

    public function scopeForUser(Builder $query, int $userId): Builder
    {
        return $query->where('user_id', $userId);
    }

    public function scopeForCompany(Builder $query, int $companyId): Builder
    {
        return $query->where('company_id', $companyId);
    }

    public function scopeForUserCompany(Builder $query, int $userId, int $companyId): Builder
    {
        return $query
            ->forUser($userId)
            ->forCompany($companyId);
    }

    public function hasTenantContext(): bool
    {
        return !is_null($this->profile_id)
            || !is_null($this->branch_id)
            || !is_null($this->coscen_id)
            || !is_null($this->prepos_id)
            || !is_null($this->prefac_id);
    }
}

