<?php

namespace App\Services\Support;

use App\Models\Support\User;
use App\Models\Support\UserCompanyContext;
use App\Services\BaseService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class UserService extends BaseService
{    /**
     * Obtener todos los usuarios de soporte con relaciones (sin tenant)
     */
    public function allWithRelations()
    {
        return User::with(['companies', 'roles', 'contexts'])->get();
    }

    public function __construct()
    {
        $this->model = new User();
    }

     public function list(array $filters = [])
    {
        return $this->index($filters);
    }

    /**
     * 🔥 Limitar columnas usadas en SEARCH GLOBAL
     */
    protected function getSearchableColumns(): array
    {
        return [
            'code',
            'name',
            'email',
        ];
    }
    /* ============================================================
     |  STORE
     |============================================================ */
    public function store(array $data): array
    {
        $data = $data['data'] ?? $data;

        if (!empty($data['password'])) {
            $data['password'] = Hash::make($data['password']);
        } else {
            abort(422, 'La contraseña es obligatoria');
        }

        return DB::transaction(function () use ($data) {

            $user = parent::store($data)['data'];

            if (
                !empty($data['company_id']) &&
                !empty($data['role_id'])
            ) {
                UserCompanyContext::create([
                    'user_id'    => $user->codmov,
                    'company_id' => $data['company_id'],
                    'role_id'    => $data['role_id'],
                    'profile_id' => $data['profile_id'] ?? null,
                    'branch_id'  => $data['branch_id'] ?? null,
                    'coscen_id'  => $data['coscen_id'] ?? null,
                    'prepos_id'  => $data['prepos_id'] ?? null,
                    'prefac_id'  => $data['prefac_id'] ?? null,
                ]);
            }

            return [
                'data'  => $user,
                'flash' => $this->toast('Usuario creado correctamente'),
            ];
        });
    }

    /* ============================================================
    |  UPDATE
    |============================================================ */
    public function update($id, array $data): array
    {
        $data = $data['data'] ?? $data;

        return DB::transaction(function () use ($id, $data) {

            $nullableContextFields = [
                'profile_id',
                'branch_id',
                'coscen_id',
                'prepos_id',
                'prefac_id',
            ];

            foreach ($nullableContextFields as $field) {
                if (array_key_exists($field, $data) && $data[$field] === '') {
                    $data[$field] = null;
                }
            }

            if (!empty($data['password'])) {
                $data['password'] = Hash::make($data['password']);
            } else {
                unset($data['password']);
            }

            $user = parent::update($id, $data)['data'];

            // 👉 actualizar contexto si viene
            if (
                !empty($data['company_id']) &&
                !empty($data['role_id'])
            ) {
                UserCompanyContext::updateOrCreate(
                    [
                        'user_id'    => $user->codmov,
                        'company_id' => $data['company_id'],
                    ],
                    [
                        'role_id'    => $data['role_id'],
                        'profile_id' => $data['profile_id'] ?? null,
                        'branch_id'  => $data['branch_id'] ?? null,
                        'coscen_id'  => $data['coscen_id'] ?? null,
                        'prepos_id'  => $data['prepos_id'] ?? null,
                        'prefac_id'  => $data['prefac_id'] ?? null,
                    ]
                );
            }

            return [
                'data'  => $user,
                'flash' => $this->toast('Usuario actualizado correctamente'),
            ];
        });
    }

    /* ===========|
    |  QUERY BASE |
    |=============|*/
    protected function baseQuery(array $filters = []): Builder
    {

        $query = parent::baseQuery($filters);

        $roleName = strtoupper((string) session('role_name'));
        $with = [
            'companies',
            'roles',
            'supportRoles',
        ];
        if ($roleName !== 'SOPORTE') {
            $with = array_merge($with, [
                'contexts.profile',
                'contexts.branch',
                'contexts.costCenter',
                'contexts.prefix_pos',
                'contexts.prefix_fac',
            ]);
        }
        $query->with($with);

        $companyId = session('company_id');

        if ($roleName === 'SOPORTE') {
            // SOPORTE ve todos los usuarios, sin filtro extra
            // No aplicar ningún filtro
        } elseif ($roleName === 'ADMIN') {
            // ADMIN solo ve usuarios con rol USER de su empresa
            if ($companyId) {
                $query->whereHas('companies', function ($q) use ($companyId) {
                    $q->where('companies.codmov', $companyId);
                });
            }
            $query->whereHas('roles', function ($q) {
                $q->whereRaw('UPPER(name) = ?', ['USER']);
            });
        } else {
            // Otros roles: lógica previa (empresa actual y sin soporte)
            if ($companyId) {
                $query->whereHas('companies', function ($q) use ($companyId) {
                    $q->where('companies.codmov', $companyId);
                });
            }
            $query->whereDoesntHave('supportRoles', function ($q) {
                $q->whereRaw('UPPER(name) = ?', ['SOPORTE']);
            });
        }

        /*
        |--------------------------------------------------------------------------
        | 🔎 SEARCH
        |--------------------------------------------------------------------------
        */
        if (!empty($filters['search'])) {
            $term = $filters['search'];
            $query->where(function ($q) use ($term) {
                $q->where('name', 'like', "%{$term}%")
                ->orWhere('email', 'like', "%{$term}%")
                ->orWhere('code', 'like', "%{$term}%");
            });
        }

        return $query;
    }

    public function detachCompany(int $userId, int $companyId): array
    {
        return DB::transaction(function () use ($userId, $companyId) {

            $relations = UserCompanyContext::where('user_id', $userId)->get();

            // ❌ No puede quedar sin empresas
            if ($relations->count() <= 1) {
                abort(422, 'El usuario debe tener al menos una empresa');
            }

            $context = $relations->firstWhere('company_id', $companyId);

            if (!$context) {
                abort(404, 'Relación no encontrada');
            }

            // ❌ Si tiene contexto tenant, no se puede borrar
            foreach ([
                'profile_id',
                'branch_id',
                'coscen_id',
                'prepos_id',
                'prefac_id',
            ] as $field) {
                if (!is_null($context->{$field})) {
                    abort(
                        422,
                        'No se puede eliminar: la empresa tiene contexto operativo'
                    );
                }
            }

            $context->delete();

            return [
                'flash' => $this->toast('Empresa desvinculada correctamente'),
            ];
        });
    }

    /* ============================================================
    |  CONTEXTOS
    |============================================================ */
    public function companies(int $userId)
    {
        return $this->model
            ->with(['companies', 'roles'])
            ->findOrFail($userId);
    }
}

