<?php

namespace App\Http\Controllers\Tenant;

use App\Models\Support\UserCompanyContext;

use App\Http\Controllers\BaseController;
use App\Models\Tenant\SalesOrder;
use App\Services\Tenant\SalesOrderService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SalesOrderController extends BaseController
{
    public function __construct(
        SalesOrderService $service
    ) { $this->service = $service; }

    public function index(Request $request)
    {
        $search = trim((string) $request->get('search', ''));
        $perPage = (int) $request->get('per_page', 15);

        // Resolver la asignación vigente directamente evita depender de una sesión desactualizada.
        $assignedContext = UserCompanyContext::query()
            ->forUser((int) auth()->user()->codmov)
            ->forCompany((int) session('company_id'))
            ->first(['branch_id', 'coscen_id']);

        $companyContext = (object) [
            'branch_id' => $assignedContext?->branch_id ?? session('branch_id'),
            'coscen_id' => $assignedContext?->coscen_id ?? session('coscen_id'),
        ];

        $nextNumber = $this->resolveNextQuotationNumber();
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
                'codlis',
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
        $products = DB::connection('tenant')
            ->table('items as i')
            ->leftJoin('units as um', 'um.codmov', '=', 'i.undmed')
            ->leftJoin('units as up', 'up.codmov', '=', 'i.undpaq')
            ->where('i.state', 1)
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

        $quotationsQuery = DB::connection('tenant')
            ->table('sales_orders as so')
            ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'so.codter')
            ->select([
                'so.*',
                'cs.code as third_code',
                'cs.nomuno',
                'cs.nomdos',
                'cs.apeuno',
                'cs.apedos',
                'cs.razsoc',
            ])
            ->where('so.prefij', 'COT')
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($subQuery) use ($search) {
                    $subQuery->where('so.number', 'like', "%{$search}%")
                        ->orWhere('cs.code', 'like', "%{$search}%")
                        ->orWhere('cs.razsoc', 'like', "%{$search}%")
                        ->orWhere('cs.nomuno', 'like', "%{$search}%")
                        ->orWhere('cs.apeuno', 'like', "%{$search}%");
                });
            });

        $quotationsPaginator = $quotationsQuery
            ->orderByDesc('so.codmov')
            ->paginate($perPage)
            ->withQueryString();

        $quotationIds = collect($quotationsPaginator->items())
            ->pluck('codmov')
            ->filter()
            ->values();

        $detailsByOrder = collect();
        $shipmentsByOrder = collect();
        $invoicesByOrder  = collect();
        if ($quotationIds->isNotEmpty()) {
            $detailsByOrder = DB::connection('tenant')
                ->table('sales_order_details')
                ->whereIn('codord', $quotationIds)
                ->orderBy('codmov')
                ->get([
                    'codmov',
                    'codord',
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
                ->groupBy('codord');

            $shipmentsByOrder = DB::connection('tenant')
                ->table('sales_shipments')
                ->whereIn('codord', $quotationIds)
                ->whereNull('deleted_at')
                ->get(['codord', 'prefij', 'number', 'fecope'])
                ->groupBy('codord');

            $invoicesByOrder = DB::connection('tenant')
                ->table('sales_invoices')
                ->whereIn('codord', $quotationIds)
                ->whereNull('deleted_at')
                ->get(['codord', 'prefij', 'number', 'fecope'])
                ->groupBy('codord');
        }

        $quotationsRows = collect($quotationsPaginator->items())
            ->map(function ($row) use ($detailsByOrder, $productsByCode, $shipmentsByOrder, $invoicesByOrder) {
                $name = trim((string) ($row->razsoc ?: implode(' ', array_filter([
                    $row->nomuno,
                    $row->nomdos,
                    $row->apeuno,
                    $row->apedos,
                ]))));

                $details = collect($detailsByOrder->get($row->codmov, collect()))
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
                            'refere' => $refere,
                            'name' => (string) data_get($product, 'name', ''),
                            'cantid' => (float) ($detail->cantid ?? 0),
                            'undmed' => (string) ($detail->undmed ?? ''),
                            'unit_type' => $unitType,
                            'valund' => (float) ($detail->valund ?? 0),
                            'base_valven' => (float) data_get($product, 'valven', (float) ($detail->valund ?? 0)),
                            'conpaq' => (float) data_get($product, 'conpaq', 1),
                            'poriva' => (float) ($detail->poriva ?? 0),
                            'pordes' => (float) $discountPercent,
                            'valcos' => (float) ($detail->valcos ?? 0),
                            'state' => (int) ($detail->state ?? 1),
                        ];
                    })
                    ->values()
                    ->all();

                return [
                    'codmov' => $row->codmov,
                    'prefij' => (string) ($row->prefij ?? 'COT'),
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
                    'deleted_at' => $row->deleted_at,
                    'linked_shipments' => collect($shipmentsByOrder->get($row->codmov, collect()))
                        ->map(fn ($s) => [
                            'document' => trim(($s->prefij ?? '') . ' ' . ($s->number ?? '')),
                            'date'     => $s->fecope ?? '',
                        ])
                        ->values()
                        ->all(),
                    'linked_invoices'  => collect($invoicesByOrder->get($row->codmov, collect()))
                        ->map(fn ($i) => [
                            'document' => trim(($i->prefij ?? '') . ' ' . ($i->number ?? '')),
                            'date'     => $i->fecope ?? '',
                        ])
                        ->values()
                        ->all(),
                ];
            })
            ->values();

        $quotations = [
            'data' => $quotationsRows,
            'meta' => [
                'current_page' => $quotationsPaginator->currentPage(),
                'from' => $quotationsPaginator->firstItem(),
                'to' => $quotationsPaginator->lastItem(),
                'last_page' => $quotationsPaginator->lastPage(),
                'per_page' => $quotationsPaginator->perPage(),
                'total' => $quotationsPaginator->total(),
            ],
            'links' => [
                'first' => $quotationsPaginator->url(1),
                'last' => $quotationsPaginator->url($quotationsPaginator->lastPage()),
                'prev' => $quotationsPaginator->previousPageUrl(),
                'next' => $quotationsPaginator->nextPageUrl(),
            ],
        ];

        $tipcta = DB::connection('tenant')->table('account_types')->where('code', 'VENTA')->value('codmov');
        $tipmov = DB::connection('tenant')->table('inventory_types')->where('code', 'VENTA_SAL')->value('codmov');

        return inertia('User/Sales/SalesOrder/Index', [
            'quotation' => [
                'prefij' => 'COT',
                'next_number' => str_pad((string) ((int) ($nextNumber ?? 1)), 9, '0', STR_PAD_LEFT),
                'tipcta' => $tipcta,
                'tipmov' => $tipmov,
            ],
            'third_parties' => $thirdParties,
            'cost_centers' => $costCenters,
            'branches' => $branches,
            'account_types' => $accountTypes,
            'movement_types' => $movementTypes,
            'forpay' => $paymentForms,
            'payment_method' => $paymentMethod,
            'products' => $products,
            'price_lists' => $priceLists,
            'item_prices' => $itemPrices,
            'stock_by_branch' => $stockByBranch,
            'quotations' => $quotations,
            'retention_types' => $retentionTypes,
            'filters' => [
                'search' => $search,
            ],
            'context' => [
                'branch_id' => $companyContext?->branch_id,
                'coscen_id' => $companyContext?->coscen_id,
            ],
        ]);
    }

    private function resolveNextQuotationNumber(): string
    {
        $lastNumber = DB::connection('tenant')
            ->table('sales_orders')
            ->where('prefij', 'COT')
            ->orderByDesc('codmov')
            ->value('number');

        if (!$lastNumber) {
            return '1';
        }

        return (string) ((int) $lastNumber + 1);

    }

    public function print($id, \Illuminate\Http\Request $request)
    {
        return $this->printModule(
            $id,
            SalesOrder::class,
            ['details', 'details.product', 'tercero', 'costcenter', 'priceList', 'vendedor'],
            'Sales.Order_Print',
            'order',
            [],
            $request->query('format') === 'pdf',
            'sales_order'
        );
    }
}
