<?php

namespace App\Http\Controllers\Tenant;

use App\Models\Support\UserCompanyContext;

use App\Http\Controllers\BaseController;
use App\Models\Tenant\SalesShipment;
use App\Services\Tenant\SalesShipmentService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SalesShipmentController extends BaseController
{
    public function __construct(
        SalesShipmentService $service
    ) { $this->service = $service; }

    public function index(Request $request)
    {
        $search = trim((string) $request->get('search', ''));
        $perPage = (int) $request->get('per_page', 15);

        if ($request->boolean('pending_quotes')) {
            $codter = (int) $request->query('codter', 0);
            if ($codter <= 0) {
                return response()->json([]);
            }
            $search = trim((string) $request->query('search', ''));
            $rows = DB::connection('tenant')
                ->table('sales_orders as so')
                ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'so.codter')
                ->where('so.prefij', 'COT')
                ->where('so.state', 1)
                ->where('so.codter', $codter)
                ->whereNotExists(function ($query) {
                    $query->select(DB::raw(1))
                        ->from('sales_shipments as ss')
                        ->leftJoin('sales_return_shipments as srs', function ($join) {
                            $join->on('srs.codshi', '=', 'ss.codmov')
                                ->where('srs.state', 1)
                                ->whereNull('srs.deleted_at');
                        })
                        ->whereColumn('ss.codord', 'so.codmov')
                        ->where('ss.state', 1)
                        ->whereNull('ss.deleted_at')
                        ->whereNull('srs.codmov');
                })
                ->when($search !== '', function ($query) use ($search) {
                    $query->where(function ($sub) use ($search) {
                        $sub->where('so.number', 'like', "%{$search}%")
                            ->orWhere('so.detail', 'like', "%{$search}%")
                            ->orWhere('cs.code', 'like', "%{$search}%")
                            ->orWhere('cs.razsoc', 'like', "%{$search}%");
                    });
                })
                ->orderByDesc('so.codmov')
                ->get([
                    'so.codmov',
                    'so.prefij',
                    'so.number',
                    'so.fecope',
                    'so.days',
                    'so.codter',
                    'so.address',
                    'so.email',
                    'so.phone',
                    'so.detail',
                    'so.lispre',
                    'so.canite',
                    'so.codcos',
                    'so.codsed',
                    'so.tipcta',
                    'so.tipmov',
                    'so.tippag',
                    'so.forpag',
                    'so.period',
                    'so.valtot',
                    'so.valrte',
                    'so.valfle',
                    'so.valseg',
                    'so.valpag',
                ]);

            $detailsByOrder = collect();
            $orderIds = $rows->pluck('codmov')->filter()->values();
            if ($orderIds->isNotEmpty()) {
                $detailsByOrder = DB::connection('tenant')
                    ->table('sales_order_details')
                    ->whereIn('codord', $orderIds)
                    ->orderBy('codmov')
                    ->get([
                        'codord',
                        'refere',
                        'undmed',
                        'cantid',
                        'valund',
                        'valdes',
                        'poriva',
                        'valcos',
                        'state',
                    ])
                    ->groupBy('codord');
            }

            return response()->json(
                $rows->map(function ($row) use ($detailsByOrder) {
                    $details = collect($detailsByOrder->get($row->codmov, collect()))
                        ->map(function ($detail) {
                            $lineBase = ((float) ($detail->cantid ?? 0)) * ((float) ($detail->valund ?? 0));
                            $discountPercent = $lineBase > 0
                                ? round((((float) ($detail->valdes ?? 0)) * 100) / $lineBase, 2)
                                : 0;

                            return [
                                'refere' => (string) ($detail->refere ?? ''),
                                'name' => (string) ($detail->name ?? ''),
                                'cantid' => (float) ($detail->cantid ?? 0),
                                'undmed' => (string) ($detail->undmed ?? ''),
                                'unit_type' => 'UNDMED',
                                'valund' => (float) ($detail->valund ?? 0),
                                'base_valven' => (float) ($detail->valund ?? 0),
                                'conpaq' => 1,
                                'poriva' => (float) ($detail->poriva ?? 0),
                                'pordes' => (float) $discountPercent,
                                'valcos' => (float) ($detail->valcos ?? 0),
                                'state' => (int) ($detail->state ?? 1),
                            ];
                        })
                        ->values()
                        ->all();

                    return [
                        'codmov' => (int) $row->codmov,
                        'document' => trim(($row->prefij ?? 'COT') . ' ' . ($row->number ?? '')),
                        'number' => (string) ($row->number ?? ''),
                        'date' => (string) ($row->fecope ?? ''),
                        'days' => (int) ($row->days ?? 0),
                        'codter' => (string) ($row->codter ?? ''),
                        'address' => (string) ($row->address ?? ''),
                        'email' => (string) ($row->email ?? ''),
                        'phone' => (string) ($row->phone ?? ''),
                        'detail' => (string) ($row->detail ?? ''),
                        'lispre' => (string) ($row->lispre ?? ''),
                        'canite' => (float) ($row->canite ?? 0),
                        'codcos' => (string) ($row->codcos ?? ''),
                        'codsed' => (string) ($row->codsed ?? ''),
                        'tipcta' => (string) ($row->tipcta ?? ''),
                        'tipmov' => (string) ($row->tipmov ?? ''),
                        'tippag' => (string) ($row->tippag ?? ''),
                        'forpag' => (string) ($row->forpag ?? ''),
                        'period' => (string) ($row->period ?? ''),
                        'valtot' => (float) ($row->valtot ?? 0),
                        'valrte' => (float) ($row->valrte ?? 0),
                        'valfle' => (float) ($row->valfle ?? 0),
                        'valseg' => (float) ($row->valseg ?? 0),
                        'valpag' => (float) ($row->valpag ?? 0),
                        'details' => $details,
                    ];
                })->values()
            );
        }

        $assignedContext = UserCompanyContext::query()
            ->forUser((int) auth()->user()->codmov)
            ->forCompany((int) session('company_id'))
            ->first(['branch_id', 'coscen_id']);

        $companyContext = (object) [
            'branch_id' => $assignedContext?->branch_id ?? session('branch_id'),
            'coscen_id' => $assignedContext?->coscen_id ?? session('coscen_id'),
        ];

        $thirdParties = DB::connection('tenant')
            ->table('clients_suppliers')
            ->where('state', 1)
            ->where(function ($query) {
                $query->where('iscli', 1);
            })
            ->orderBy('code')
            ->get([
                'codmov',
                'code',
                'nomuno',
                'nomdos',
                'apeuno',
                'apedos',
                'razsoc',
                'codlis',
                'codsub',
                'address',
                'email',
                'phone',
                'conret',
                'codret_cli',
            ]);

        $subzones = DB::connection('mysql')->table('subzones')->get(['codmov', 'code', 'name'])->keyBy('codmov');
        $thirdParties = $thirdParties->map(function ($row) use ($subzones) {
            $name = trim((string) ($row->razsoc ?: implode(' ', array_filter([
                $row->nomuno,
                $row->nomdos,
                $row->apeuno,
                $row->apedos,
            ]))));
            $city = '';
            if ($row->codsub && isset($subzones[$row->codsub])) {
                $city = (string) $subzones[$row->codsub]->name;
            }
            return [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . ($name ?: 'Sin nombre')),
                'code' => $row->code,
                'name' => $name,
                'city' => $city,
                'codlis' => $row->codlis,
                'address' => $row->address,
                'email' => $row->email,
                'phone' => $row->phone,
                'conret' => (int) $row->conret,
                'codret_cli' => $row->codret_cli,
            ];
        })->values();
        $costCenters = DB::connection('tenant')
            ->table('cost_centers')
            ->where('state', 1)
            ->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
            ])
            ->values();

        $branches = DB::connection('tenant')
            ->table('branches')
            ->where('state', 1)
            ->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
            ])
            ->values();

        $accountTypes = DB::connection('tenant')
            ->table('account_types')
            ->where('state', 1)
            ->whereIn('codmod', [1,2])
            ->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
            ])
            ->values();

        $paymentForms = DB::connection('tenant')
            ->table('payment_forms')
            ->where('forpay', 1)
            ->where('state', 1)
            ->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
            ])
            ->values();
        $paymentMethod = DB::connection('tenant')
            ->table('payment_forms')
            ->where('forpay', 0)
            ->where('state', 1)
            ->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
            ])
            ->values();

        $movementTypes = DB::connection('tenant')
            ->table('inventory_types')
            ->where('state', 1)
            ->whereIn('codmod', [1,2])
            ->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
            ])
            ->values();

        $prefixes = DB::connection('tenant')
            ->table('prefixes as p')
            ->leftJoin('inventory_types as it', 'it.codmov', '=', 'p.tipmov')
            ->where('p.state', 1)
            ->whereNull('p.deleted_at')
            ->where('p.codmod', 2)
            ->where('p.tipdoc', 'RM')
            ->orderBy('p.code')
            ->get([
                'p.code',
                'p.name',
                'p.tipcta',
                'p.tipmov',
                'p.codsed',
                'p.numact',
                'p.numfin',
                'p.afecon',
                'p.afeinv',
                'p.afecar',
                'p.tipdoc',
            ])
            ->map(function ($row) {
                $digits = max(strlen((string) ($row->numfin ?? 999999)), 6);
                return [
                    'value' => (string) $row->code,
                    'label' => trim($row->code . ' - ' . $row->name),
                    'next_number' => str_pad((string) ((int) ($row->numact ?? 1)), $digits, '0', STR_PAD_LEFT),
                    'tipcta' => $row->tipcta ? (string) $row->tipcta : '',
                    'tipmov' => $row->tipmov ? (string) $row->tipmov : '',
                    'codsed' => $row->codsed ? (string) $row->codsed : '',
                    'afecon' => (int) ($row->afecon ?? 0),
                    'afeinv' => (int) ($row->afeinv ?? 0),
                    'afecar' => (int) ($row->afecar ?? 0),
                ];
            })
            ->values();

        $defaultPrefix = $prefixes->first();
        $retentionTypes = DB::connection('tenant')
            ->table('retention_types')
            ->where('state', 1)
            ->orderBy('code')
            ->get(['codmov', 'code', 'name', 'porrte', 'basrte'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
                'porrte' => (float) ($row->porrte ?? 0),
                'basrte' => (float) ($row->basrte ?? 0),
            ])
            ->values();

        // Filtrar productos con stock > 0 en la sede seleccionada o asignada por sesión
        $branchId = session('branch_id') ?: $request->get('codsed');

        $products = DB::connection('tenant')
            ->table('items as i')
            ->leftJoin('units as um', 'um.codmov', '=', 'i.undmed')
            ->leftJoin('units as up', 'up.codmov', '=', 'i.undpaq')
            ->where('i.state', 1)
            // Con sede: stock en esa sede. Sin sede: stock en cualquiera.
            ->whereExists(function ($q) use ($branchId) {
                $q->select(DB::raw(1))
                    ->from('item_stock_branch as sb')
                    ->whereColumn('sb.codref', 'i.codmov')
                    ->where('sb.cantid', '>', 0)
                    ->when($branchId, fn ($q) => $q->where('sb.codsed', $branchId));
            })
            ->orderBy('i.code')
            ->get([
                'i.codmov',
                'i.code',
                'i.name',
                'i.valven',
                'i.valcos',
                'i.poriva',
                'i.conpaq',
                'i.undmed as undmed_id',
                'i.undpaq as undpaq_id',
                'um.code as undmed_code',
                'up.code as undpaq_code',
            ])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
                'code' => $row->code,
                'name' => $row->name,
                'valven' => (float) ($row->valven ?? 0),
                'valcos' => (float) ($row->valcos ?? 0),
                'poriva' => (float) ($row->poriva ?? 0),
                'conpaq' => (float) ($row->conpaq ?? 1),
                'undmed' => [
                    'id' => $row->undmed_id ? (string) $row->undmed_id : null,
                    'code' => (string) ($row->undmed_code ?? ''),
                ],
                'undpaq' => [
                    'id' => $row->undpaq_id ? (string) $row->undpaq_id : null,
                    'code' => (string) ($row->undpaq_code ?? ''),
                ],
            ])
            ->values();

        $priceLists = DB::connection('tenant')
            ->table('price_lists')
            ->where('state', 1)
            ->orderBy('code')
            ->get(['codmov', 'code', 'name'])
            ->map(fn ($row) => [
                'value' => (string) $row->codmov,
                'label' => trim($row->code . ' - ' . $row->name),
            ])
            ->values();

        $itemPrices = DB::connection('tenant')
            ->table('item_price_branch')
            ->get(['codref', 'codsed', 'codlis', 'valor'])
            ->map(fn ($row) => [
                'codref' => (string) $row->codref,
                'codsed' => (string) $row->codsed,
                'codlis' => (string) $row->codlis,
                'valor' => (float) ($row->valor ?? 0),
            ])
            ->values();

        $stockByBranch = DB::connection('tenant')
            ->table('item_stock_branch')
            ->where('cantid', '>', 0)
            ->get(['codref', 'codsed', 'cantid'])
            ->map(fn ($row) => [
                'codref' => (string) $row->codref,
                'codsed' => (string) $row->codsed,
                'cantid' => (float) ($row->cantid ?? 0),
            ])
            ->values();

        $productsByCode = $products->mapWithKeys(fn ($product) => [
            (string) ($product['code'] ?? '') => $product,
        ]);

        $shipmentsQuery = DB::connection('tenant')
            ->table('sales_shipments as ss')
            ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'ss.codter')
            ->select([
                'ss.*',
                'cs.code as third_code',
                'cs.nomuno',
                'cs.nomdos',
                'cs.apeuno',
                'cs.apedos',
                'cs.razsoc',
            ])
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($subQuery) use ($search) {
                    $subQuery->where('ss.number', 'like', "%{$search}%")
                        ->orWhere('cs.code', 'like', "%{$search}%")
                        ->orWhere('cs.razsoc', 'like', "%{$search}%")
                        ->orWhere('cs.nomuno', 'like', "%{$search}%")
                        ->orWhere('cs.apeuno', 'like', "%{$search}%");
                });
            });

        $shipmentsPaginator = $shipmentsQuery
            ->orderByDesc('ss.codmov')
            ->paginate($perPage)
            ->withQueryString();

        $shipmentIds = collect($shipmentsPaginator->items())
            ->pluck('codmov')
            ->filter()
            ->values();

        $detailsByShipment = collect();
        $invoicesByShipment = collect();
        $returnsByShipment = collect();
        if ($shipmentIds->isNotEmpty()) {
            $detailsByShipment = DB::connection('tenant')
                ->table('sales_shipment_details')
                ->whereIn('codshi', $shipmentIds)
                ->orderBy('codmov')
                ->get([
                    'codmov',
                    'codshi',
                    'refere',
                    'undmed',
                    'cantid',
                    'valund',
                    'valdes',
                    'poriva',
                    'valiva',
                    'valnet',
                    'valcos',
                    'state',
                ])
                ->groupBy('codshi');
            // Facturas asociadas
            $invoicesByShipment = DB::connection('tenant')
                ->table('sales_invoices')
                ->whereIn('codshi', $shipmentIds)
                ->whereNull('deleted_at')
                ->get(['codshi', 'prefij', 'number', 'fecope'])
                ->groupBy('codshi');

            // Devoluciones asociadas
            $returnsByShipment = DB::connection('tenant')
                ->table('sales_return_shipments')
                ->whereIn('codshi', $shipmentIds)
                ->where('state', 1)
                ->whereNull('deleted_at')
                ->get(['codshi', 'prefij', 'number', 'fecope'])
                ->groupBy('codshi');
        }

        $shipmentsRows = collect($shipmentsPaginator->items())
            ->map(function ($row) use ($detailsByShipment, $productsByCode, $invoicesByShipment, $returnsByShipment) {
                $name = trim((string) ($row->razsoc ?: implode(' ', array_filter([
                    $row->nomuno,
                    $row->nomdos,
                    $row->apeuno,
                    $row->apedos,
                ]))));

                $details = collect($detailsByShipment->get($row->codmov, collect()))
                    ->map(function ($detail) use ($productsByCode) {
                        $refere = (string) ($detail->refere ?? '');
                        $product = $productsByCode->get($refere);
                        $lineBase = ((float) ($detail->cantid ?? 0)) * ((float) ($detail->valund ?? 0));
                        $discountPercent = $lineBase > 0
                            ? round((((float) ($detail->valdes ?? 0)) * 100) / $lineBase, 2)
                            : 0;

                        $productUndmedCode = (string) data_get($product, 'undmed.code', '');
                        $productUndpaqCode = (string) data_get($product, 'undpaq.code', '');
                        $unitType = (
                            $productUndpaqCode !== ''
                            && strtoupper((string) ($detail->undmed ?? '')) === strtoupper($productUndpaqCode)
                        ) ? 'UNDPAQ' : 'UNDMED';

                        return [
                            'codmov' => (int) $detail->codmov,
                            'product_id' => (string) data_get($product, 'value', ''),
                            'refere' => (string) ($detail->refere ?? ''),
                            'name' => (string) ($detail->name ?? ''), // El nombre del producto se cargará en el frontend para evitar joins complejos
                            'cantid' => (float) ($detail->cantid ?? 0),
                            'undmed' => (string) ($detail->undmed ?? ''),
                            'unit_type' => $unitType,
                            'valund' => (float) ($detail->valund ?? 0),
                            'base_valven' => (float) ($detail->valund ?? 0),
                            'conpaq' => 1,
                            'poriva' => (float) ($detail->poriva ?? 0),
                            'pordes' => (float) $discountPercent,
                            'valcos' => (float) ($detail->valcos ?? 0),
                            'state' => (int) ($detail->state ?? 1),
                        ];
                    })
                    ->values()
                    ->all();

                $invoices = collect($invoicesByShipment->get($row->codmov, collect()))
                    ->map(fn ($i) => [
                        'document' => trim(($i->prefij ?? '') . ' ' . ($i->number ?? '')),
                        'date'     => $i->fecope ?? '',
                    ])
                    ->values()
                    ->all();

                $returns = collect($returnsByShipment->get($row->codmov, collect()))
                    ->map(fn ($r) => [
                        'document' => trim(($r->prefij ?? '') . ' ' . ($r->number ?? '')),
                        'date'     => $r->fecope ?? '',
                    ])
                    ->values()
                    ->all();

                return [
                    'codmov' => (int) $row->codmov,
                    'codord' => (string) ($row->codord ?? ''),
                    'prefij' => (string) ($row->prefij ?? 'REM'),
                    'number' => (string) ($row->number ?? ''),
                    'days' => (int) ($row->days ?? 0),
                    'codter' => (string) ($row->codter ?? ''),
                    'address' => (string) ($row->address ?? ''),
                    'email' => (string) ($row->email ?? ''),
                    'phone' => (string) ($row->phone ?? ''),
                    'detail' => (string) ($row->detail ?? ''),
                    'lispre' => (string) ($row->lispre ?? ''),
                    'codcos' => (string) ($row->codcos ?? ''),
                    'codsed' => (string) ($row->codsed ?? ''),
                    'tipcta' => (string) ($row->tipcta ?? ''),
                    'tipmov' => (string) ($row->tipmov ?? ''),
                    'tippag' => (string) ($row->tippag ?? ''),
                    'forpag' => (string) ($row->forpag ?? ''),
                    'fecope' => (string) ($row->fecope ?? ''),
                    'period' => (string) ($row->period ?? ''),
                    'valrte' => (float) ($row->valrte ?? 0),
                    'valfle' => (float) ($row->valfle ?? 0),
                    'valseg' => (float) ($row->valseg ?? 0),
                    'valpag' => (float) ($row->valpag ?? 0),
                    'details' => $details,
                    'document' => trim(($row->prefij ?? '') . ' ' . ($row->number ?? '')),
                    'date' => $row->fecope,
                    'third_party' => trim(($row->third_code ?? '') . ' - ' . ($name ?: 'Sin nombre')),
                    'canite' => (int) ($row->canite ?? 0),
                    'subtotal' => (float) ($row->valnet ?? 0),
                    'tax' => (float) ($row->valiva ?? 0),
                    'retention' => (float) ($row->valrte ?? 0),
                    'total' => (float) ($row->valtot ?? 0),
                    'payable' => (float) ($row->valpag ?? 0),
                    'state' => (int) ($row->state ?? 0),
                    'invoices' => $invoices,
                    'returns' => $returns,
                    'deleted_at' => $row->deleted_at,
                ];
            })
            ->values();

        $shipments = [
            'data' => $shipmentsRows,
            'meta' => [
                'current_page' => $shipmentsPaginator->currentPage(),
                'from' => $shipmentsPaginator->firstItem(),
                'to' => $shipmentsPaginator->lastItem(),
                'last_page' => $shipmentsPaginator->lastPage(),
                'per_page' => $shipmentsPaginator->perPage(),
                'total' => $shipmentsPaginator->total(),
            ],
            'links' => [
                'first' => $shipmentsPaginator->url(1),
                'last' => $shipmentsPaginator->url($shipmentsPaginator->lastPage()),
                'prev' => $shipmentsPaginator->previousPageUrl(),
                'next' => $shipmentsPaginator->nextPageUrl(),
            ],
        ];

        return inertia('User/Sales/SalesShipment/Index', [
            'shipment' => [
                'prefij' => (string) data_get($defaultPrefix, 'value', ''),
                'next_number' => (string) data_get($defaultPrefix, 'next_number', ''),
                'tipcta' => (string) data_get($defaultPrefix, 'tipcta', ''),
                'tipmov' => (string) data_get($defaultPrefix, 'tipmov', ''),
                'codsed' => (string) data_get($defaultPrefix, 'codsed', ''),
                'prefixes' => $prefixes,
            ],
            'third_parties' => $thirdParties,
            'cost_centers' => $costCenters,
            'branches' => $branches,
            'account_types' => $accountTypes,
            'forpay' => $paymentForms,
            'payment_method' => $paymentMethod,
            'movement_types' => $movementTypes,
            'products' => $products,
            'price_lists' => $priceLists,
            'item_prices' => $itemPrices,
            'stock_by_branch' => $stockByBranch,
            'retention_types' => $retentionTypes,
            'shipments' => $shipments,
            'filters' => [
                'search' => $search,
            ],
            'context' => [
                'branch_id' => $companyContext?->branch_id,
                'coscen_id' => $companyContext?->coscen_id,
            ],
        ]);
    }

    public function print($id, \Illuminate\Http\Request $request)
    {
        return $this->printModule(
            $id,
            SalesShipment::class,
            ['details', 'details.product', 'orden', 'tercero', 'costcenter', 'branch', 'priceList', 'vendedor'],
            'Sales.Shipment_Print',
            'shipment',
            [],
            $request->query('format') === 'pdf',
            'sales_shipment'
        );
    }
}
