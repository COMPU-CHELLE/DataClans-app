<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Middleware\Api\ApiCan;
use App\Models\Tenant\Item;
use App\Services\Tenant\SalesOrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class CotizacionController extends Controller
{
    public function __construct(
        private ApiCan $can,
        private SalesOrderService $service
    ) {}

    /** Catálogos tenant requeridos por los formularios móviles de cotización. */
    private function catalogos(): array
    {
        $db = DB::connection('tenant');
        $lastNumber = $db->table('sales_orders')->where('prefij', 'COT')->orderByDesc('codmov')->value('number');
        $nextNumber = str_pad((string) (((int) ($lastNumber ?? 0)) + 1), 9, '0', STR_PAD_LEFT);
        $opciones = fn (string $tabla) => $db->table($tabla)
            ->where('state', 1)->whereNull('deleted_at')->orderBy('code')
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

        return [
            'prefix' => 'COT',
            'next_number' => $nextNumber,
            'branches' => $branches,
            'cost_centers' => $costCenters,
            'price_lists' => $opciones('price_lists'),
            'account_types' => $db->table('account_types')->where('state', 1)->whereNull('deleted_at')->whereIn('codmod', [1, 2])->orderBy('code')->get(['codmov', 'code', 'name'])->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
            'movement_types' => $db->table('inventory_types')->where('state', 1)->whereNull('deleted_at')->whereIn('codmod', [1, 2])->orderBy('code')->get(['codmov', 'code', 'name'])->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
            'defaults' => [
                'tipcta' => $db->table('account_types')->where('code', 'VENTA')->where('state', 1)->whereNull('deleted_at')->value('codmov'),
                'tipmov' => $db->table('inventory_types')->where('code', 'VENTA_SAL')->where('state', 1)->whereNull('deleted_at')->value('codmov'),
                'codsed' => session('branch_id'), 'codcos' => session('coscen_id'),
            ],
            'payment_types' => $paymentForms->where('forpay', 0)->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
            'payment_forms' => $paymentForms->where('forpay', 1)->map(fn ($row) => ['value' => (string) $row->codmov, 'label' => trim($row->code . ' - ' . $row->name)])->values(),
        ];
    }

    /** GET /api/v1/cotizaciones/create — catálogos para crear en el tenant activo. */
    public function create(): JsonResponse
    {
        abort_unless($this->can->allows(config('mobile.modules.cotizaciones'), 'POST'), 403,
            'No tiene permiso para crear cotizaciones.');
        return response()->json(['data' => ['cotizacion' => null, 'catalogos' => $this->catalogos()]]);
    }

    /** GET /api/v1/cotizaciones/{id}/edit — respeta el bloqueo de cotizaciones vinculadas. */
    public function edit(int $id): JsonResponse
    {
        abort_unless($this->can->allows(config('mobile.modules.cotizaciones'), 'PUT'), 403,
            'No tiene permiso para editar cotizaciones.');
        $db = DB::connection('tenant');
        $editable = $db->table('sales_orders')->where('codmov', $id)->where('prefij', 'COT')->where('state', 1)->whereNull('deleted_at')->exists();
        abort_unless($editable, 404, 'Cotización no encontrada o cerrada.');
        abort_if($db->table('sales_shipments')->where('codord', $id)->where('state', 1)->whereNull('deleted_at')->exists()
            || $db->table('sales_invoices')->where('codord', $id)->where('state', 1)->whereNull('deleted_at')->exists(),
            409, 'No se puede editar una cotización con remisiones o facturas activas.');

        $cotizacion = $this->show($id)->getData(true)['data'];
        return response()->json(['data' => ['cotizacion' => $cotizacion, 'catalogos' => $this->catalogos()]]);
    }

    /** POST /api/v1/cotizaciones */
    public function store(Request $request): JsonResponse
    {
        abort_unless($this->can->allows(config('mobile.modules.cotizaciones'), 'POST'), 403,
            'No tiene permiso para crear cotizaciones.');
        $order = $this->service->store($this->validarYPreparar($request))['data'];
        return response()->json(['data' => $this->resumenGuardado($order)], 201);
    }

    /** PUT /api/v1/cotizaciones/{id} — conserva la lógica de cálculo del ERP. */
    public function update(Request $request, int $id): JsonResponse
    {
        abort_unless($this->can->allows(config('mobile.modules.cotizaciones'), 'PUT'), 403,
            'No tiene permiso para editar cotizaciones.');
        $payload = $this->validarYPreparar($request);
        $order = DB::connection('tenant')->transaction(function () use ($id, $payload) {
            $db = DB::connection('tenant');
            $current = $db->table('sales_orders')->where('codmov',$id)->where('prefij','COT')
                ->where('state',1)->whereNull('deleted_at')->lockForUpdate()->first();
            abort_unless($current, 404, 'Cotización no encontrada o cerrada.');
            $hasShipments = $db->table('sales_shipments')->where('codord',$id)->where('state',1)->whereNull('deleted_at')->exists();
            $hasInvoices = $db->table('sales_invoices')->where('codord',$id)->where('state',1)->whereNull('deleted_at')->exists();
            if ($hasShipments || $hasInvoices) {
                throw ValidationException::withMessages(['id' => 'No se puede editar una cotización con remisiones o facturas activas.']);
            }
            return $this->service->update($id, $payload)['data'];
        });
        return response()->json(['data' => $this->resumenGuardado($order)]);
    }

    private function validarYPreparar(Request $request): array
    {
        $data = Validator::make($request->all(), [
            'codter' => ['required','integer','min:1'], 'codsed' => ['nullable','integer','min:1'],
            'codcos' => ['nullable','integer','min:1'], 'lispre' => ['nullable','integer','min:1'],
            'days' => ['required','integer','min:0','max:65535'], 'fecope' => ['required','date'],
            'address' => ['nullable','string','max:255'], 'email' => ['nullable','email','max:255'],
            'phone' => ['nullable','string','max:100'], 'detail' => ['nullable','string','max:10000'],
            'tippag' => ['nullable','integer','min:1'], 'forpag' => ['nullable','integer','min:1'],
            'valfle' => ['nullable','numeric','min:0'], 'valseg' => ['nullable','numeric','min:0'],
            'details' => ['required','array','min:1','max:200'],
            'tipcta' => ['nullable','integer','min:1'], 'tipmov' => ['nullable','integer','min:1'],
            'details.*.product_id' => ['required','integer','min:1'], 'details.*.cantid' => ['required','numeric','gt:0'],
            'details.*.undmed' => ['required','integer','min:1'], 'details.*.pordes' => ['nullable','numeric','between:0,100'],
            'details.*.valund' => ['nullable','numeric','gt:0'],
        ])->validate();
        $db = DB::connection('tenant');
        $customer = $db->table('clients_suppliers')->where('codmov',$data['codter'])->where('iscli',1)->where('state',1)->whereNull('deleted_at')->first();
        if (!$customer) throw ValidationException::withMessages(['codter'=>'El cliente no existe o está inactivo.']);
        $branchId = (int)session('branch_id',0) ?: (int)($data['codsed'] ?? 0);
        $costId = (int)session('coscen_id',0) ?: (int)($data['codcos'] ?? 0);
        $this->requireActive($db,'branches',$branchId,'codsed');
        $this->requireActive($db,'cost_centers',$costId,'codcos');
        $listId = !empty($customer->codlis) ? (int)$customer->codlis : (int)($data['lispre'] ?? 0);
        if ($listId > 0) $this->requireActive($db,'price_lists',$listId,'lispre');
        $tipcta = $db->table('account_types')->where('code','VENTA')->where('state',1)->whereNull('deleted_at')->value('codmov') ?: ($data['tipcta'] ?? null);
        $tipmov = $db->table('inventory_types')->where('code','VENTA_SAL')->where('state',1)->whereNull('deleted_at')->value('codmov') ?: ($data['tipmov'] ?? null);
        $this->requireActive($db, 'account_types', (int) $tipcta, 'tipcta');
        $this->requireActive($db, 'inventory_types', (int) $tipmov, 'tipmov');
        foreach (['tippag'=>0,'forpag'=>1] as $field=>$forpay) {
            if (!empty($data[$field]) && !$db->table('payment_forms')->where('codmov',$data[$field])->where('forpay',$forpay)->where('state',1)->whereNull('deleted_at')->exists()) {
                throw ValidationException::withMessages([$field=>'La opción de pago no existe o está inactiva.']);
            }
        }
        $details=[];
        foreach ($data['details'] as $index=>$line) {
            $item=Item::query()->whereKey($line['product_id'])->where('state',1)->first();
            if (!$item) throw ValidationException::withMessages(["details.{$index}.product_id"=>'El producto no existe o está inactivo.']);
            $unit=(int)$line['undmed'];
            if (!in_array($unit,array_filter([(int)$item->undmed,(int)$item->undpaq]),true)) throw ValidationException::withMessages(["details.{$index}.undmed"=>'La unidad no corresponde al producto.']);
            $base=(float)$item->valven;
            if ($listId>0) {
                $listPrice=$db->table('item_price_branch')->where('codref',$item->codmov)->where('codsed',$branchId)->where('codlis',$listId)->value('valor');
                if ($listPrice!==null) $base=round((float)$listPrice*(1+(float)$item->poriva/100),2);
            }
            $packFactor = (float) ($item->conpaq ?: 1);
            $price=$unit===(int)$item->undpaq && (int)$item->undpaq>0 ? $base/$packFactor : $base;
            $price=(float)($line['valund'] ?? $price);
            if ($price<=0) throw ValidationException::withMessages(["details.{$index}.product_id"=>'El producto no tiene un precio válido.']);
            $details[]=['refere'=>(string)$item->code,'name'=>(string)$item->name,'undmed'=>$unit,'cantid'=>(float)$line['cantid'],
                'valund'=>round($price,2),'pordes'=>(float)($line['pordes']??0),'valcos'=>(float)$item->valcos,'state'=>1];
        }
        return ['days'=>(int)$data['days'],'codter'=>(int)$customer->codmov,'address'=>$data['address']??$customer->address,
            'email'=>$data['email']??$customer->email,'phone'=>$data['phone']??$customer->phone,'detail'=>$data['detail']??null,
            'codcos'=>$costId,'codsed'=>$branchId,'lispre'=>$listId?:null,'tipcta'=>(int)$tipcta,'tipmov'=>(int)$tipmov,
            'tippag'=>$data['tippag']??null,'forpag'=>$data['forpag']??null,'fecope'=>$data['fecope'],
            'period'=>str_replace('-','',substr((string)$data['fecope'],0,7)),'valfle'=>(float)($data['valfle']??0),
            'valseg'=>(float)($data['valseg']??0),'details'=>$details];
    }

    private function resumenGuardado($order): array
    {
        return ['id'=>(int)$order->codmov,'prefix'=>(string)$order->prefij,'number'=>(string)$order->number,
            'date'=>$order->fecope,'customer_id'=>(int)$order->codter,'branch_id'=>(int)$order->codsed,
            'cost_center_id'=>(int)$order->codcos,'total'=>(float)$order->valtot,'tax'=>(float)$order->valiva,
            'discount'=>(float)$order->valdes,'retention'=>(float)$order->valrte,'payable'=>(float)$order->valpag];
    }

    private function requireActive($db, string $table, int $id, string $field): void
    {
        if (!$db->table($table)->where('codmov', $id)->where('state', 1)->whereNull('deleted_at')->exists()) {
            throw ValidationException::withMessages([$field => 'El registro no existe o está inactivo.']);
        }
    }

    /** GET /api/v1/cotizaciones/{id} — detalle de la cotización para edición. */
    public function show(int $id): JsonResponse
    {
        abort_unless($this->can->allows(config('mobile.modules.cotizaciones'), 'GET'), 403,
            'No tiene permiso para consultar cotizaciones.');
        $db = DB::connection('tenant');
        $order = $db->table('sales_orders as so')->leftJoin('clients_suppliers as cs','cs.codmov','=','so.codter')
            ->where('so.codmov',$id)->where('so.prefij','COT')->where('so.codope', trim((string) request()->user()->code))->where('so.state',1)->whereNull('so.deleted_at')
            ->select('so.*','cs.code as third_code','cs.razsoc','cs.nomuno','cs.nomdos','cs.apeuno','cs.apedos')->first();
        abort_unless($order, 404, 'Cotización no encontrada.');
        $details = $db->table('sales_order_details as d')->leftJoin('items as i','i.code','=','d.refere')
            ->where('d.codord',$id)->whereNull('d.deleted_at')->orderBy('d.codmov')
            ->get(['d.codmov','d.refere','d.name','d.undmed','d.cantid','d.valund','d.valdes','d.poriva','d.valiva','d.valnet','d.state','i.codmov as product_id'])
            ->map(function ($d) {
                $base = (float)$d->cantid * (float)$d->valund;
                return ['id'=>(int)$d->codmov,'product_id'=>(int)($d->product_id ?? 0),'refere'=>(string)$d->refere,
                    'name'=>(string)$d->name,'unit_id'=>(int)($d->undmed ?? 0),'quantity'=>(float)$d->cantid,
                    'unit_price'=>(float)$d->valund,'discount_percent'=>$base > 0 ? round((float)$d->valdes * 100 / $base,2) : 0,
                    'tax_rate'=>(float)$d->poriva,'tax'=>(float)$d->valiva,'net'=>(float)$d->valnet,'state'=>(int)$d->state];
            })->values();
        $invoicedByReference = $db->table('sales_invoice_details as d')
            ->join('sales_invoices as i', 'i.codmov', '=', 'd.codivo')
            ->where('i.codord', $id)->where('i.state', 1)->whereNull('i.deleted_at')->whereNull('d.deleted_at')
            ->select('d.refere')->selectRaw('SUM(d.cantid) as quantity')->groupBy('d.refere')->pluck('quantity', 'refere');
        $pendingByItem = $details->groupBy('refere')->map(function ($lines, $reference) use ($invoicedByReference) {
            $ordered = (float) $lines->sum('quantity');
            $invoiced = (float) ($invoicedByReference->get($reference) ?? 0);
            return ['refere' => (string) $reference, 'name' => (string) ($lines->first()['name'] ?? ''),
                'quantity_ordered' => $ordered, 'quantity_invoiced' => $invoiced,
                'quantity_pending' => max(0, $ordered - $invoiced)];
        })->values();
        $hasActiveShipments = $db->table('sales_shipments')->where('codord', $id)->where('state', 1)->whereNull('deleted_at')->exists();
        $hasActiveInvoices = $db->table('sales_invoices')->where('codord', $id)->where('state', 1)->whereNull('deleted_at')->exists();
        $customerName = trim((string)($order->razsoc ?: implode(' ', array_filter([$order->nomuno,$order->nomdos,$order->apeuno,$order->apedos]))));

        return response()->json(['data' => [
            'id'=>(int)$order->codmov,'prefix'=>(string)$order->prefij,'number'=>(string)$order->number,
            'date'=>$order->fecope,'days'=>(int)$order->days,'customer'=>['id'=>(int)$order->codter,'code'=>(string)($order->third_code ?? ''),'name'=>$customerName],
            'address'=>$order->address,'email'=>$order->email,'phone'=>$order->phone,'detail'=>$order->detail,
            'branch_id'=>(int)$order->codsed,'cost_center_id'=>(int)$order->codcos,'price_list_id'=>$order->lispre,
            'tipcta'=>(int)$order->tipcta,'tipmov'=>(int)$order->tipmov,
            'payment_type_id'=>$order->tippag,'payment_form_id'=>$order->forpag,'freight'=>(float)$order->valfle,'insurance'=>(float)$order->valseg,
            'total'=>(float)$order->valtot,'tax'=>(float)$order->valiva,'discount'=>(float)$order->valdes,'retention'=>(float)$order->valrte,
            'payable'=>(float)$order->valpag,'details'=>$details,'pending_by_item'=>$pendingByItem,
            'has_pending'=>$pendingByItem->contains(fn ($item) => $item['quantity_pending'] > 0),
            'editable'=>!$hasActiveShipments && !$hasActiveInvoices,
        ]]);
    }

    /**
     * GET /api/v1/cotizaciones
     */
    public function index(Request $request): JsonResponse
    {
        abort_unless(
            $this->can->allows(
                config('mobile.modules.cotizaciones'),
                'GET'
            ),
            403,
            'No tiene permiso para consultar cotizaciones.'
        );

        $db = DB::connection('tenant');

        $search = trim((string) $request->query('search', ''));
        $perPage = min(max((int) $request->query('per_page', 15), 1), 100);
        $operatorCode = trim((string) $request->user()->code);

        $paginator = $db->table('sales_orders as so')
            ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'so.codter')
            ->where('so.prefij', 'COT')
            ->where('so.codope', $operatorCode)
            ->where('so.state', 1)
            ->whereNull('so.deleted_at')
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($q) use ($search) {
                    $q->where('so.number', 'like', "%{$search}%")
                        ->orWhere('cs.code', 'like', "%{$search}%")
                        ->orWhere('cs.razsoc', 'like', "%{$search}%")
                        ->orWhere('cs.nomuno', 'like', "%{$search}%")
                        ->orWhere('cs.apeuno', 'like', "%{$search}%");
                });
            })
            ->orderByDesc('so.codmov')
            ->select('so.*', 'cs.code as third_code',
                'cs.razsoc', 'cs.nomuno', 'cs.nomdos',
                'cs.apeuno', 'cs.apedos')
            ->paginate($perPage)
            ->withQueryString();

        $ids = collect($paginator->items())
            ->pluck('codmov')
            ->all();

        $detailsByOrder = collect();
        $invoicesByOrder = collect();
        $shipmentsByOrder = collect();
        $invoicedByOrder = collect();

        if (!empty($ids)) {
            $detailsByOrder = $db->table('sales_order_details')
                ->whereIn('codord', $ids)
                ->whereNull('deleted_at')
                ->orderBy('codmov')
                ->get([
                    'codmov', 'codord', 'refere', 'name',
                    'undmed', 'cantid', 'valund', 'valdes',
                    'poriva', 'valiva', 'valnet', 'state',
                ])
                ->groupBy('codord');

            $invoicesByOrder = $db->table('sales_invoices')
                ->whereIn('codord', $ids)
                ->whereNull('deleted_at')
                ->orderBy('codmov')
                ->get(['codmov', 'codord', 'prefij', 'number', 'fecope'])
                ->groupBy('codord');

            $shipmentsByOrder = $db->table('sales_shipments')
                ->whereIn('codord', $ids)
                ->where('state', 1)
                ->whereNull('deleted_at')
                ->get(['codmov', 'codord'])
                ->groupBy('codord');

            $invoiceIds = $invoicesByOrder
                ->flatten(1)
                ->pluck('codmov')
                ->all();

            if (!empty($invoiceIds)) {
                $invoicedByOrder = $db->table('sales_invoice_details as d')
                    ->join('sales_invoices as i', 'i.codmov', '=', 'd.codivo')
                    ->whereIn('i.codmov', $invoiceIds)
                    ->whereNull('i.deleted_at')
                    ->whereNull('d.deleted_at')
                    ->select('i.codord', 'd.refere')
                    ->selectRaw('SUM(d.cantid) as quantity')
                    ->groupBy('i.codord', 'd.refere')
                    ->get()
                    ->groupBy('codord');
            }
        }

        $data = collect($paginator->items())->map(function ($order) use (
            $detailsByOrder,
            $invoicesByOrder,
            $shipmentsByOrder,
            $invoicedByOrder
        ) {
            $invoiced = collect($invoicedByOrder->get($order->codmov, []))
                ->keyBy('refere');

            $details = collect($detailsByOrder->get($order->codmov, []))
                ->groupBy('refere')
                ->map(function ($lines, $reference) use ($invoiced) {
                    $quantity = (float) $lines->sum('cantid');
                    $billed = (float) ($invoiced->get($reference)->quantity ?? 0);

                    return [
                        'refere' => (string) $reference,
                        'name' => (string) ($lines->first()->name ?? ''),
                        'quantity_ordered' => $quantity,
                        'quantity_invoiced' => $billed,
                        'quantity_pending' => max(0, $quantity - $billed),
                        'lines' => $lines->map(fn ($line) => [
                            'id' => (int) $line->codmov,
                            'unit' => (string) ($line->undmed ?? ''),
                            'quantity' => (float) $line->cantid,
                            'unit_price' => (float) $line->valund,
                            'discount' => (float) $line->valdes,
                            'tax_rate' => (float) $line->poriva,
                            'tax' => (float) $line->valiva,
                            'net' => (float) $line->valnet,
                        ])->values(),
                    ];
                })->values();

            $customerName = trim((string) (
                $order->razsoc ?: implode(' ', array_filter([
                    $order->nomuno,
                    $order->nomdos,
                    $order->apeuno,
                    $order->apedos,
                ]))
            ));

            return [
                'id' => (int) $order->codmov,
                'prefix' => (string) $order->prefij,
                'number' => (string) $order->number,
                'date' => $order->fecope,
                'customer' => [
                    'id' => (int) $order->codter,
                    'code' => (string) ($order->third_code ?? ''),
                    'name' => $customerName,
                ],
                'branch_id' => $order->codsed,
                'cost_center_id' => $order->codcos,
                'price_list_id' => $order->lispre,
                'details' => $details,
                'invoices' => collect($invoicesByOrder->get($order->codmov, []))
                    ->map(fn ($invoice) => [
                        'id' => (int) $invoice->codmov,
                        'prefix' => $invoice->prefij,
                        'number' => $invoice->number,
                        'date' => $invoice->fecope,
                    ])->values(),
                'editable' => collect($invoicesByOrder->get($order->codmov, []))->isEmpty()
                    && collect($shipmentsByOrder->get($order->codmov, []))->isEmpty(),
                'has_pending' => $details->contains(
                    fn ($detail) => $detail['quantity_pending'] > 0
                ),
            ];
        })->values();

        return response()->json([
            'data' => $data,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }
}
