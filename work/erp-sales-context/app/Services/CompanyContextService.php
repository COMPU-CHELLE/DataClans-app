<?php

namespace App\Services;

use App\Models\Support\Company;
use Illuminate\Support\Str;
class CompanyContextService
{
    public function resolveDatabase(Company $company): string
    {
        $dbName = Str::lower($company->code);

        return $dbName;
    }
}

