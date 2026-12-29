<?php

namespace App\Http\Controllers\Support;

use App\Http\Controllers\BaseController;
use App\Services\Support\UserService;
use Illuminate\Http\Request;

class UserController extends BaseController
{
    public function __construct(UserService $service){
        $this->service = $service;
    }

    public function index(Request $request)
    {
        if ($request->wantsJson()) {
            return response()->json(
                $this->service->index([
                    'search' => $request->query('search'),
                ])->map(fn ($r) => [
                    'value' => $r->codmov,
                    'label' => "{$r->code} - {$r->name}",
                ])
            );
        }

        $users = $this->paginate($request);

        return inertia('Support/User/Index', [
            'users' => $users,
            'filters'     => $request->only('search'),
        ]);
    }
}

