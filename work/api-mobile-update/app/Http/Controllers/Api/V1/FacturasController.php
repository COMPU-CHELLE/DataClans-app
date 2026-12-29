<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Middleware\Api\ApiCan;
use App\Models\Tenant\Item;
use App\Services\Api\MobileQuotationInvoicingService;
use App\Services\Tenant\SalesInvoiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class FacturasController extends Controller
{
    public function __construct(
        private ApiCan $can,
        private SalesInvoiceService $invoices,
        private MobileQuotationInvoicingService $quotationInvoicing
    ) {}

    /** Catálogos del formulario de factura; los productos y clientes se consultan por sus APIs. */
    public function create(): JsonResponse
    {
        abort_unless($this->can->allows(config('mobile.modules.facturas'), 'POST'), 403,
            'No tiene permiso para crear facturas.');

        $db = DB::connection('tenant');
        $opciones = fn (string $tabla) => $db->table($tabla)->where('state', 1)->whereNull('deleted_at')->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])
            ->values();
        $branches = $db->table('branches')->where('state', 1)->whereNull('deleted_at')
            ->when(session('branch_id'), fn ($query, $id) => $query->where('codmov', $id))
            ->orderBy('code')->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])
            ->values();
        $costCenters = $db->table('cost_centers')->where('state', 1)->whereNull('deleted_at')
            ->when(session('coscen_id'), fn ($query, $id) => $query->where('codmov', $id))
            ->orderBy('code')->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])
            ->values();
        $paymentForms = $db->table('payment_forms')->where('state', 1)->whereNull('deleted_at')->orderBy('code')
            ->get(['codmov', 'code', 'name', 'forpay']);
        $prefixes = [];
        foreach (['FV' => 2, 'FT' => 1] as $tipdoc => $codmod) {
            $prefixQuery = $db->table('prefixes')->where('state', 1)->where('codmod', $codmod)->where('tipdoc', $tipdoc)->whereNull('deleted_at');
            if (filled(session('prefac_id'))) $prefixQuery->where('codmov', session('prefac_id'));
              $prefixes[$tipdoc] = $prefixQuery->orderBy('code')->get(['codmov', 'code', 'name', 'tipdoc', 'docele', 'tipcta', 'tipmov', 'codsed', 'numact'])
                ->map(fn ($row) => ['id' => (int) $row->codmov, 'value' => (string) $row->code,
                    'label' => trim($row->code . ' - ' . $row->name), 'tipdoc' => $row->tipdoc, 'electronica' => (bool) $row->docele,
                    'tipcta' => $row->tipcta !== null ? (string) $row->tipcta : '', 'tipmov' => $row->tipmov !== null ? (string) $row->tipmov : '',
                      'next_number' => str_pad((string) ((int) ($row->numact ?? 1)), 9, '0', STR_PAD_LEFT),
                    'codsed' => $row->codsed !== null ? (string) $row->codsed : ''])
                ->values();
        }

        return response()->json(['data' => ['catalogos' => [
            'prefixes' => $prefixes,
            'branches' => $branches,
            'cost_centers' => $costCenters,
            'price_lists' => $opciones('price_lists'),
            'account_types' => $db->table('account_types')->where('state', 1)->whereNull('deleted_at')->whereIn('codmod', [1, 2])->orderBy('code')->get(['codmov', 'code', 'name'])->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
            'movement_types' => $db->table('inventory_types')->where('state', 1)->whereNull('deleted_at')->whereIn('codmod', [1, 2])->orderBy('code')->get(['codmov', 'code', 'name'])->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
            'defaults' => ['codsed' => session('branch_id'), 'codcos' => session('coscen_id')],
            'payment_types' => $paymentForms->where('forpay', 0)->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
            'payment_forms' => $paymentForms->where('forpay', 1)->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
        ]]]);
    }


    public function index(Request $request): JsonResponse
    {
        abort_unless(
            $this->can->allows(config('mobile.modules.facturas'), 'GET'),
            403,
            'No tiene permiso para consultar facturas.'
        );

        $validated = $request->validate([
            'tipdoc' => ['required', 'string', Rule::in(['FV', 'FT'])],
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        $tipdoc = $validated['tipdoc'];
        $search = trim($validated['search'] ?? '');
        $perPage = (int) ($validated['per_page'] ?? 15);
        $operatorCode = trim((string) $request->user()->code);

        $paginator = DB::connection('tenant')
            ->table('sales_invoices as si')
            ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'si.codter')
            ->leftJoin('sales_orders as so', 'so.codmov', '=', 'si.codord')
            ->where('si.codope', $operatorCode)
            ->where('si.tipdoc', $tipdoc)
            ->whereNull('si.deleted_at')
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($sub) use ($search) {
                    $sub->where('si.number', 'like', "%{$search}%")
                        ->orWhere('cs.code', 'like', "%{$search}%")
                        ->orWhere('cs.razsoc', 'like', "%{$search}%")
                        ->orWhere('cs.nomuno', 'like', "%{$search}%")
                        ->orWhere('cs.apeuno', 'like', "%{$search}%");
                });
            })
            ->select([
                'si.codmov',
                'si.codord',
                'si.codshi',
                'si.prefij',
                'si.number',
                'si.tipdoc',
                'si.fecope',
                'si.codter',
                'si.address',
                'si.email',
                'si.phone',
                'si.detail',
                'si.lispre',
                'si.codcos',
                'si.codsed',
                'si.tippag',
                'si.forpag',
                'si.days',
                'si.period',
                'si.canite',
                'si.valnet',
                'si.valiva',
                'si.valrte',
                'si.valfle',
                'si.valseg',
                'si.valtot',
                'si.valpag',
                'si.state',
                'cs.code as third_code',
                'cs.nomuno',
                'cs.nomdos',
                'cs.apeuno',
                'cs.apedos',
                'cs.razsoc',
                'so.prefij as ord_prefij',
                'so.number as ord_number',
            ])
            ->orderByDesc('si.codmov')
            ->paginate($perPage)
            ->withQueryString();

        $invoiceIds = collect($paginator->items())
            ->pluck('codmov')
            ->filter()
            ->values();

        $detailsByInvoice = collect();
        $notesByInvoice = collect();

        if ($invoiceIds->isNotEmpty()) {
            $detailsByInvoice = DB::connection('tenant')
                ->table('sales_invoice_details as d')
                ->leftJoin('items as i', 'i.code', '=', 'd.refere')
                ->whereIn('d.codivo', $invoiceIds)
                ->orderBy('d.codmov')
                ->get([
                    'd.codmov',
                    'd.codivo',
                    'd.refere',
                    'd.undmed',
                    'd.cantid',
                    'd.valund',
                    'd.valdes',
                    'd.poriva',
                    'd.valiva',
                    'd.valnet',
                    'd.state',
                    'i.codmov as product_id',
                    'i.name as product_name',
                ])
                ->groupBy('codivo');

            $notesByInvoice = DB::connection('tenant')
                ->table('sales_notes')
                ->whereIn('codivo', $invoiceIds)
                ->where('state', 1)
                ->whereNull('deleted_at')
                ->get([
                    'codivo',
                    'prefij',
                    'number',
                    'fecope',
                ])
                ->groupBy('codivo');
        }

        $data = collect($paginator->items())
            ->map(function ($row) use ($detailsByInvoice, $notesByInvoice) {
                $customerName = trim((string) (
                    $row->razsoc ?: implode(' ', array_filter([
                        $row->nomuno,
                        $row->nomdos,
                        $row->apeuno,
                        $row->apedos,
                    ]))
                ));

                $details = collect(
                    $detailsByInvoice->get($row->codmov, collect())
                )->map(function ($d) {
                    $lineBase = (float) $d->cantid * (float) $d->valund;

                    $discountPercent = $lineBase > 0
                        ? round(((float) $d->valdes * 100) / $lineBase, 2)
                        : 0;

                    return [
                        'id' => (int) $d->codmov,
                        'product_id' => (int) ($d->product_id ?? 0),
                        'refere' => (string) ($d->refere ?? ''),
                        'name' => (string) ($d->product_name ?? ''),
                        'quantity' => (float) ($d->cantid ?? 0),
                        'unit' => (string) ($d->undmed ?? ''),
                        'unit_price' => (float) ($d->valund ?? 0),
                        'discount' => $discountPercent,
                        'tax_rate' => (float) ($d->poriva ?? 0),
                        'tax' => (float) ($d->valiva ?? 0),
                        'net' => (float) ($d->valnet ?? 0),
                        'state' => (int) ($d->state ?? 1),
                    ];
                })->values();

                $notes = collect(
                    $notesByInvoice->get($row->codmov, collect())
                )->map(fn ($note) => [
                    'document' => trim(
                        ($note->prefij ?? '') . ' ' . ($note->number ?? '')
                    ),
                    'date' => $note->fecope ?? '',
                ])->values();

                return [
                    'id' => (int) $row->codmov,
                    'prefix' => (string) ($row->prefij ?? ''),
                    'number' => (string) ($row->number ?? ''),
                    'document' => trim(
                        ($row->prefij ?? '') . ' ' . ($row->number ?? '')
                    ),
                    'tipdoc' => (string) $row->tipdoc,
                    'date' => $row->fecope,
                    'customer' => [
                        'id' => (int) ($row->codter ?? 0),
                        'code' => (string) ($row->third_code ?? ''),
                        'name' => $customerName ?: 'Sin nombre',
                    ],
                    'quotation' => !empty($row->ord_number)
                        ? trim(($row->ord_prefij ?? 'COT') . ' ' . $row->ord_number)
                        : null,
                    'source_type' => !empty($row->codshi)
                        ? 'shipment'
                        : (!empty($row->codord) ? 'quotation' : 'direct'),
                    'branch_id' => (int) ($row->codsed ?? 0),
                    'cost_center_id' => (int) ($row->codcos ?? 0),
                    'payment' => [
                        'type' => (string) ($row->tippag ?? ''),
                        'form' => (string) ($row->forpag ?? ''),
                        'days' => (int) ($row->days ?? 0),
                    ],
                    'detail' => (string) ($row->detail ?? ''),
                    'items_count' => (int) ($row->canite ?? 0),
                    'subtotal' => (float) ($row->valnet ?? 0),
                    'tax' => (float) ($row->valiva ?? 0),
                    'retention' => (float) ($row->valrte ?? 0),
                    'freight' => (float) ($row->valfle ?? 0),
                    'insurance' => (float) ($row->valseg ?? 0),
                    'total' => (float) ($row->valtot ?? 0),
                    'payable' => (float) ($row->valpag ?? 0),
                    'state' => (int) ($row->state ?? 0),
                    'electronic_emission' => $this->estadoEmisionElectronica($row),
                    'details' => $details,
                    'notes' => $notes,
                ];
            })->values();

        return response()->json([
            'data' => $data,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
            ],
            'links' => [
                'first' => $paginator->url(1),
                'last' => $paginator->url($paginator->lastPage()),
                'prev' => $paginator->previousPageUrl(),
                'next' => $paginator->nextPageUrl(),
            ],
        ]);
}

    private function estadoEmisionElectronica($invoice): array
    {
        $db = DB::connection('tenant');
        $prefix = $db->table('prefixes')->where('code',$invoice->prefij)->where('state',1)->whereNull('deleted_at')->first(['docele']);
        if (!$prefix || (int)$prefix->docele !== 1) return ['requerida'=>false,'estado'=>'no_aplica'];
        $request = $db->table('factus_documents_requests')->where('document_table','sales_invoices')
            ->where('document_id',$invoice->codmov)->orderByDesc('codmov')
            ->first(['status','document_number','cufe','public_url','created_at']);
        return ['requerida'=>true,'estado'=>$request->status ?? 'pendiente',
            'numero'=>$request->document_number ?? null,'cufe'=>$request->cufe ?? null,
            'url_publica'=>$request->public_url ?? null,'fecha_envio'=>$request->created_at ?? null];
    }

    public function prefijos(Request $request): JsonResponse
    {
        abort_unless(
            $this->can->allows(config('mobile.modules.facturas'), 'GET'),
            403,
            'No tiene permiso para consultar prefijos de facturación.'
        );

        $validated = $request->validate([
            'tipdoc' => ['nullable', 'string', Rule::in(['FV', 'FT'])],
        ]);

        // El ERP utiliza FV para codmod 2 y FT para codmod 1.
        $tipdoc = $validated['tipdoc'] ?? 'FV';
        $codmod = $tipdoc === 'FT' ? 1 : 2;

        $prefijoAsignado = session('prefac_id');

        $query = DB::connection('tenant')
            ->table('prefixes as p')
            ->where('p.state', 1)
            ->where('p.codmod', $codmod)
            ->where('p.tipdoc', $tipdoc)
            ->whereNull('p.deleted_at');

        // Si el usuario tiene prefijo asignado, solo puede consultar ese.
        // Si está vacío, puede consultar todos los prefijos activos del tipo solicitado.
        if (filled($prefijoAsignado)) {
            $query->where('p.codmov', $prefijoAsignado);
        }

        $prefijos = $query
            ->orderBy('p.code')
            ->get([
                'p.codmov',
                'p.code',
                'p.name',
                'p.tipcta',
                'p.tipmov',
                'p.codsed',
                'p.afecon',
                'p.afeinv',
                'p.afecar',
                'p.tipdoc',
            ])
            ->map(fn ($p) => [
                'id' => (int) $p->codmov,
                'value' => (string) $p->code,
                'label' => trim($p->code . ' - ' . $p->name),
                'tipcta' => $p->tipcta !== null ? (string) $p->tipcta : '',
                'tipmov' => $p->tipmov !== null ? (string) $p->tipmov : '',
                'codsed' => $p->codsed !== null ? (string) $p->codsed : '',
                'afecon' => (int) ($p->afecon ?? 0),
                'afeinv' => (int) ($p->afeinv ?? 0),
                'afecar' => (int) ($p->afecar ?? 0),
                'tipdoc' => (string) $p->tipdoc,
                'asignado' => filled($prefijoAsignado)
                    && (int) $prefijoAsignado === (int) $p->codmov,
            ])
            ->values();

        return response()->json([
            'data' => $prefijos,
            'meta' => [
                'tipdoc' => $tipdoc,
                'total' => $prefijos->count(),
            ],
        ]);
    }

    /**
     * POST /api/v1/facturas/cotizacion
     * Invoices only the quantities requested from an active quotation.
     */
    public function storeDesdeCotizacion(Request $request): JsonResponse
    {
        abort_unless(
            $this->can->allows(config('mobile.modules.facturas'), 'POST'),
            403,
            'No tiene permiso para crear facturas.'
        );

        $validated = $request->validate([
            'codord' => ['required', 'integer', 'min:1'],
            'tipdoc' => ['required', 'string', Rule::in(['FV', 'FT'])],
            'prefij' => ['required', 'string', 'max:30'],
            'fecope' => ['nullable', 'date'],
            'detail' => ['nullable', 'string', 'max:1000'],
            'tippag' => ['nullable', 'integer', 'min:1'],
            'forpag' => ['nullable', 'integer', 'min:1'],
            'tipcta' => ['nullable', 'integer', 'min:1'],
            'tipmov' => ['nullable', 'integer', 'min:1'],
            'days' => ['nullable', 'integer', 'min:0'],
            'period' => ['nullable', 'string', 'max:30'],
            'details' => ['required', 'array', 'min:1'],
            'details.*.refere' => ['required', 'string', 'max:50'],
            'details.*.cantid' => ['required', 'numeric', 'gt:0'],
        ]);

        $result = $this->quotationInvoicing->store($validated);
        $invoice = $result['invoice'];

        return response()->json([
            'data' => [
                'id' => (int) $invoice->codmov,
                'prefix' => (string) $invoice->prefij,
                'number' => (string) $invoice->number,
                'tipdoc' => (string) $invoice->tipdoc,
                'date' => $invoice->fecope,
                'total' => (float) $invoice->valtot,
                'source_type' => 'quotation',
                'quotation_id' => (int) $invoice->codord,
                'has_pending' => $result['has_pending'],
                'pending_by_item' => $result['pending_by_item'],
                'emision_electronica' => $this->estadoEmisionElectronica($invoice),
            ],
        ], 201);
    }

    /**
     * POST /api/v1/facturas/directa
     * La app solo puede crear facturas directas. Los datos de costo y los
     * vínculos con cotizaciones/remisiones se resuelven fuera del payload.
     */
    public function storeDirecta(Request $request): JsonResponse
    {
        abort_unless(
            $this->can->allows(config('mobile.modules.facturas'), 'POST'),
            403,
            'No tiene permiso para crear facturas.'
        );

        $validated = $request->validate([
            'tipdoc' => ['required', 'string', Rule::in(['FV', 'FT'])],
            'prefij' => ['required', 'string', 'max:30'],
            'codter' => ['required', 'integer', 'min:1'],
            'fecope' => ['nullable', 'date'],
            'address' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'detail' => ['nullable', 'string', 'max:1000'],
            'lispre' => ['nullable', 'integer', 'min:1'],
            'codcos' => ['nullable', 'integer', 'min:1'],
            'codsed' => ['nullable', 'integer', 'min:1'],
            'tipcta' => ['nullable', 'integer', 'min:1'],
            'tipmov' => ['nullable', 'integer', 'min:1'],
            'tippag' => ['nullable', 'integer', 'min:1'],
            'forpag' => ['nullable', 'integer', 'min:1'],
            'days' => ['nullable', 'integer', 'min:0'],
            'period' => ['nullable', 'string', 'max:30'],
            'valfle' => ['nullable', 'numeric', 'min:0'],
            'valseg' => ['nullable', 'numeric', 'min:0'],
            'details' => ['required', 'array', 'min:1'],
            'details.*.refere' => ['required', 'string', 'max:50'],
            'details.*.cantid' => ['required', 'numeric', 'gt:0'],
            'details.*.undmed' => ['nullable', 'integer', 'min:1'],
            'details.*.valund' => ['nullable', 'numeric', 'gt:0'],
            'details.*.pordes' => ['nullable', 'numeric', 'between:0,100'],
        ]);

        $db = DB::connection('tenant');
        $prefixQuery = $db->table('prefixes')
            ->where('code', $validated['prefij'])
            ->where('tipdoc', $validated['tipdoc'])
            ->where('codmod', $validated['tipdoc'] === 'FT' ? 1 : 2)
            ->where('state', 1)
            ->whereNull('deleted_at');

        $assignedPrefix = session('prefac_id');
        if (filled($assignedPrefix)) {
            $prefixQuery->where('codmov', $assignedPrefix);
        }
        $prefix = $prefixQuery->first(['code', 'tipdoc', 'tipcta', 'tipmov', 'codsed']);
        if (!$prefix) {
            throw ValidationException::withMessages([
                'prefij' => 'El prefijo no existe, está inactivo o no está asignado al usuario.',
            ]);
        }

        $customer = $db->table('clients_suppliers')
            ->where('codmov', $validated['codter'])
            ->where('iscli', 1)
            ->where('state', 1)
            ->whereNull('deleted_at')
            ->first(['codmov', 'codlis', 'address', 'email', 'phone']);
        if (!$customer) {
            throw ValidationException::withMessages([
                'codter' => 'El cliente no existe o está inactivo.',
            ]);
        }

        $tipctaId = (int) ($prefix->tipcta ?: ($validated['tipcta'] ?? 0));
        $tipmovId = (int) ($prefix->tipmov ?: ($validated['tipmov'] ?? 0));
        if ($tipctaId < 1 || !$db->table('account_types')->where('codmov', $tipctaId)->where('state', 1)->whereNull('deleted_at')->exists()) {
            throw ValidationException::withMessages(['tipcta' => 'Selecciona un tipo de cuenta activo para este prefijo.']);
        }
        if ($tipmovId < 1 || !$db->table('inventory_types')->where('codmov', $tipmovId)->where('state', 1)->whereNull('deleted_at')->exists()) {
            throw ValidationException::withMessages(['tipmov' => 'Selecciona un tipo de movimiento activo para este prefijo.']);
        }

        $branchId = (int) (session('branch_id') ?: ($validated['codsed'] ?? $prefix->codsed ?? 0));
        $listId = (int) ($customer->codlis ?: ($validated['lispre'] ?? 0));
        if ($branchId > 0 && !$db->table('branches')->where('codmov', $branchId)->where('state', 1)->whereNull('deleted_at')->exists()) {
            throw ValidationException::withMessages(['codsed' => 'La sede asignada por usuario o prefijo no está activa.']);
        }
        if ($listId > 0 && !$db->table('price_lists')->where('codmov', $listId)->where('state', 1)->whereNull('deleted_at')->exists()) {
            throw ValidationException::withMessages(['lispre' => 'La lista de precios del cliente no está activa.']);
        }

        foreach ([
            'codsed' => 'branches',
            'codcos' => 'cost_centers',
            'lispre' => 'price_lists',
        ] as $field => $table) {
            if (empty($validated[$field])) {
                continue;
            }

            $exists = $db->table($table)
                ->where('codmov', $validated[$field])
                ->where('state', 1)
                ->whereNull('deleted_at')
                ->exists();

            if (!$exists) {
                throw ValidationException::withMessages([
                    $field => 'La selección no existe o está inactiva.',
                ]);
            }
        }

        foreach ([
            'tippag' => 0,
            'forpag' => 1,
        ] as $field => $paymentType) {
            if (empty($validated[$field])) {
                continue;
            }

            $exists = $db->table('payment_forms')
                ->where('codmov', $validated[$field])
                ->where('forpay', $paymentType)
                ->where('state', 1)
                ->whereNull('deleted_at')
                ->exists();

            if (!$exists) {
                throw ValidationException::withMessages([
                    $field => 'La forma de pago no existe o está inactiva.',
                ]);
            }
        }

        $codes = collect($validated['details'])->pluck('refere')->unique()->values();
        $items = Item::query()
            ->whereIn('code', $codes)
            ->where('state', 1)
            ->get(['codmov', 'code', 'name', 'undmed', 'undpaq', 'conpaq', 'valcos', 'valven', 'poriva'])
            ->keyBy('code');

        $details = collect($validated['details'])->map(function (array $line) use ($items, $db, $listId, $branchId) {
            $item = $items->get($line['refere']);
            if (!$item) {
                throw ValidationException::withMessages([
                    'details' => "El producto {$line['refere']} no existe o está inactivo.",
                ]);
            }

            $unitId = (int) ($line['undmed'] ?? $item->undmed);
            if (!in_array($unitId, array_filter([(int) $item->undmed, (int) $item->undpaq]), true)) {
                throw ValidationException::withMessages([
                    'details' => "La unidad seleccionada no corresponde al producto {$item->code}.",
                ]);
            }

            $basePrice = (float) $item->valven;
            if ($listId > 0 && $branchId > 0) {
                $listPrice = $db->table('item_price_branch')->where('codref', $item->codmov)->where('codsed', $branchId)->where('codlis', $listId)->value('valor');
                if ($listPrice !== null) $basePrice = round((float) $listPrice * (1 + (float) $item->poriva / 100), 2);
            }
            $packFactor = (float) ($item->conpaq ?: 1);
            $unitPrice = $unitId === (int) $item->undpaq && (int) $item->undpaq > 0
                ? $basePrice / $packFactor
                : $basePrice;
            $price = (float) ($line['valund'] ?? $unitPrice);
            if ($price <= 0) throw ValidationException::withMessages(['details' => "El producto {$item->code} no tiene un precio de venta válido."]);

            return [
                'refere' => $item->code,
                'name' => $item->name,
                'undmed' => $unitId,
                'cantid' => (float) $line['cantid'],
                'valund' => $price,
                'pordes' => (float) ($line['pordes'] ?? 0),
                // El costo siempre viene del ERP; el request no permite fijarlo.
                'valcos' => (float) ($item->valcos ?? 0),
            ];
        })->values()->all();

        if (!((int) session('coscen_id') ?: (int) ($validated['codcos'] ?? 0))) {
            throw ValidationException::withMessages(['codcos' => 'Indique el centro de costo.']);
        }

        $payload = [
            'tipdoc' => $validated['tipdoc'],
            'prefij' => $prefix->code,
            'codter' => (int) $validated['codter'],
            'fecope' => $validated['fecope'] ?? now()->toDateString(),
            'address' => $validated['address'] ?? $customer->address,
            'email' => $validated['email'] ?? $customer->email,
            'phone' => $validated['phone'] ?? $customer->phone,
            'detail' => $validated['detail'] ?? null,
            'lispre' => $listId ?: null,
            'codcos' => $validated['codcos'] ?? null,
            'codsed' => $branchId ?: null,
            'tipcta' => $tipctaId,
            'tipmov' => $tipmovId,
            'tippag' => $validated['tippag'] ?? null,
            'forpag' => $validated['forpag'] ?? null,
            'days' => $validated['days'] ?? null,
            'period' => $validated['period'] ?? null,
            'valfle' => $validated['valfle'] ?? 0,
            'valseg' => $validated['valseg'] ?? 0,
            'codord' => null,
            'codshi' => null,
            'details' => $details,
        ];

        $result = $this->invoices->store($payload, true);
        $invoice = $result['data'];

        return response()->json([
            'data' => [
                'id' => (int) $invoice->codmov,
                'prefix' => (string) $invoice->prefij,
                'number' => (string) $invoice->number,
                'tipdoc' => (string) $invoice->tipdoc,
                'date' => $invoice->fecope,
                'total' => (float) $invoice->valtot,
                'source_type' => 'direct',
                'emision_electronica' => $this->estadoEmisionElectronica($invoice),
            ],
        ], 201);
    }
}
