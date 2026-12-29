<?php

namespace App\Http\Middleware;

use Closure;
use App\Models\Support\UserRole;
use App\Models\Support\UserCompanyContext;

class ResolveUserContext
{
    public function handle($request, Closure $next)
    {
        if (!auth()->check()) {
            return $next($request);
        }

        $user = auth()->user();

        /*
        |--------------------------------------------------------------------------
        | 1️⃣ SOPORTE (GLOBAL)
        |--------------------------------------------------------------------------
        */
        $supportRole = UserRole::query()
            ->where('user_id', $user->codmov)
            ->whereHas('role', function ($q) {
                $q->whereRaw('UPPER(code) = ?', ['SOPORTE'])
                    ->orWhereRaw('UPPER(name) = ?', ['SOPORTE']);
            })
            ->with('role')
            ->first();

        if ($supportRole?->role) {
            $selectedCompanyId = session('soporte_company_id');
            if ($selectedCompanyId && $selectedCompanyId !== 'all') {
                // SOPORTE: Permitir seleccionar cualquier empresa aunque no tenga UserCompanyContext
                $company = \App\Models\Support\Company::find($selectedCompanyId);
                // Validar que la empresa esté activa
                if ($company && $company->state == 1) {
                    $this->flushMenuCacheIfContextChanged(
                        $company->codmov,
                        $supportRole->role_id,
                        null
                    );
                    session([
                        'company_id'   => $company->codmov,
                        'company_name' => $company->empnom,
                        'company_code' => $company->code,
                        'role_id'      => $supportRole->role_id,
                        'role_name'    => $supportRole->role->name,
                        'profile_id'   => null,
                        'branch_id'    => null,
                        'coscen_id'    => null,
                        'prepos_id'    => null,
                        'prefac_id'    => null,
                    ]);
                    return $next($request);
                }
                // Si la empresa no es válida o está inactiva, limpiar selección y seguir global
                session()->forget('soporte_company_id');
                if ($company && $company->state != 1) {
                    abort(403, 'La empresa no está activa');
                }
            }

            $this->flushMenuCacheIfContextChanged(
                null,
                $supportRole->role_id,
                null
            );

            session()->forget([
                'company_id',
                'company_name',
                'company_code',
                'profile_id',
                'branch_id',
                'coscen_id',
                'prepos_id',
                'prefac_id',
            ]);

            session([
                'role_id'   => $supportRole->role_id,
                'role_name' => $supportRole->role->name,
            ]);

            return $next($request);
        }

        $assignments = UserCompanyContext::query()
            ->forUser($user->codmov)
            ->with(['company', 'role'])
            ->get();

        if ($assignments->isEmpty()) {
            abort(403, 'Usuario sin empresas asignadas');
        }

        /*
        |--------------------------------------------------------------------------
        | 2️⃣ CONTEXTO EN SESIÓN (VALIDAR + HIDRATAR)
        |--------------------------------------------------------------------------
        */
        if (session()->has('company_id')) {
            $companyId = (int) session('company_id');

            $context = $assignments->firstWhere('company_id', $companyId);

            // Validar que la empresa esté activa
            $company = $context?->company;
            if ($context && $company && $company->state == 1) {
                $this->hydrateSessionFromContext($context);
                return $next($request);
            }

            session()->forget([
                'company_id',
                'company_name',
                'company_code',
                'role_id',
                'role_name',
                'profile_id',
                'branch_id',
                'coscen_id',
                'prepos_id',
                'prefac_id',
                'menu',
                'permissions',
                'profile_name',
                'menu_role_name',
                'menu_profile_id',
            ]);
            if ($company && $company->state != 1) {
                abort(403, 'La empresa no está activa');
            }
        }

        /*
        |--------------------------------------------------------------------------
        | 3️⃣ UNA SOLA EMPRESA → AUTOSELECCIÓN
        |--------------------------------------------------------------------------
        */
        if ($assignments->count() === 1) {
            $this->hydrateSessionFromContext($assignments->first());

            return $next($request);
        }

        /*
        |--------------------------------------------------------------------------
        | 4️⃣ MULTIEMPRESA → SELECCIÓN
        |--------------------------------------------------------------------------
        */
        if (!$request->routeIs('company.*')) {
            $request->session()->reflash();
            return redirect()->route('company.select');
        }

        return $next($request);
    }

    protected function hydrateSessionFromContext(UserCompanyContext $context): void
    {
        $this->flushMenuCacheIfContextChanged(
            $context->company_id,
            $context->role_id,
            $context->profile_id
        );

        session([
            'company_id'   => $context->company_id,
            'company_name' => $context->company?->empnom,
            'company_code' => $context->company?->code,

            'role_id'      => $context->role_id,
            'role_name'    => $context->role?->name,

            'profile_id'   => $context->profile_id,
            'branch_id'    => $context->branch_id,
            'coscen_id'    => $context->coscen_id,
            'prepos_id'    => $context->prepos_id,
            'prefac_id'    => $context->prefac_id,
        ]);
    }

    protected function flushMenuCacheIfContextChanged(?int $companyId, ?int $roleId, ?int $profileId): void
    {
        $currentCompanyId = session('company_id');
        $currentRoleId = session('role_id');
        $currentProfileId = session('profile_id');

        $sameCompany = (string) $currentCompanyId === (string) $companyId;
        $sameRole = (string) $currentRoleId === (string) $roleId;
        $sameProfile = (string) $currentProfileId === (string) $profileId;

        if ($sameCompany && $sameRole && $sameProfile) {
            return;
        }

        session()->forget([
            'menu',
            'permissions',
            'profile_name',
            'menu_role_name',
            'menu_profile_id',
        ]);
    }
}

