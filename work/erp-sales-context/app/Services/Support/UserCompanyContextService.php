<?php

namespace App\Services\Support;

use App\Models\Support\UserCompanyContext;
use App\Services\BaseService;
use Illuminate\Support\Facades\DB;

class UserCompanyContextService extends BaseService
{
    public function __construct(UserCompanyContext $model)
    {
        $this->model = $model;
    }

    /**
     * Asignar usuario a empresa con rol
     */
    public function assign(int $userId, int $companyId, int $roleId): UserCompanyContext
    {
        return DB::transaction(function () use ($userId, $companyId, $roleId) {

            return $this->model->create([
                'user_id'    => $userId,
                'company_id' => $companyId,
                'role_id'    => $roleId,
            ]);
        });
    }

    /**
     * Cambiar rol dentro de la empresa
     */
    public function updateRole(int $id, int $roleId): UserCompanyContext
    {
        $ucr = $this->show($id);
        $ucr->update(['role_id' => $roleId]);
        return $ucr;
    }

    /**
     * Quitar usuario de la empresa
     */
}
