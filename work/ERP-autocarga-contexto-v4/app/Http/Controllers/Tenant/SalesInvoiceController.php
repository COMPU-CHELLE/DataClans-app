<?php

namespace App\Http\Controllers\Tenant;

use App\Models\Support\UserCompanyContext;

use App\Http\Controllers\BaseController;
use App\Models\Tenant\Branch;
use App\Models\Tenant\ClientSupplier;
use App\Models\Tenant\SalesInvoice;
use App\Services\Tenant\SalesInvoiceService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class SalesInvoiceController extends BaseController
{
    public function __construct(SalesInvoiceService $service)
    {
        $this->service = $service;
    }

    // Método reutilizable para obtener los datos base del index, filtrando por tipdoc o pendientes
    public function datosIndex(Request $request, $tipdoc = 'FV', $pendingType = null)
    {
        $search  = trim((string) $request->get('search', ''));
        $perPage = (int) $request->get('per_page', 15);
        $assignedContext = UserCompanyContext::query()
            ->forUser((int) auth()->user()->codmov)
            ->forCompany((int) session('company_id'))
            ->first(['branch_id', 'coscen_id']);

        $companyContext = (object) [
            'branch_id' => $assignedContext?->branch_id ?? session('branch_id'),
            'coscen_id' => $assignedContext?->coscen_id ?? session('coscen_id'),
        ];

        $codter = (int) $request->query('codter', 0);

        // ── Remisiones pendientes de facturar ──
        if ($pendingType === 'shipments' && $request->boolean('pending_shipments') && $codter > 0) {
            $rows = DB::connection('tenant')
                ->table('sales_shipments as ss')
                ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'ss.codter')
                ->leftJoin('sales_orders as so', 'so.codmov', '=', 'ss.codord')
                ->where('ss.state', 1)
                ->whereNull('ss.deleted_at')
                ->where('ss.codter', $codter)
                // No facturadas
                ->whereNotExists(function ($query) {
                    $query->select(DB::raw(1))
                        ->from('sales_invoices as si')
                        ->whereColumn('si.codshi', 'ss.codmov')
                        ->whereNull('si.deleted_at');
                })
                // Sin devoluciones vigentes: devolución y facturación no se mezclan
                ->whereNotExists(function ($query) {
                    $query->select(DB::raw(1))
                        ->from('sales_return_shipments as srs')
                        ->whereColumn('srs.codshi', 'ss.codmov')
                        ->where('srs.state', 1)
                        ->whereNull('srs.deleted_at');
                })
                ->when($search !== '', function ($query) use ($search) {
                    $query->where(function ($sub) use ($search) {
                        $sub->where('ss.number', 'like', "%{$search}%")
                            ->orWhere('ss.detail', 'like', "%{$search}%")
                            ->orWhere('cs.code', 'like', "%{$search}%")
                            ->orWhere('cs.razsoc', 'like', "%{$search}%");
                    });
                })
                ->orderByDesc('ss.codmov')
                ->get([
                    'ss.codmov', 'ss.codord', 'ss.prefij', 'ss.number', 'ss.fecope', 'ss.days', 'ss.codter',
                    'ss.address', 'ss.email', 'ss.phone', 'ss.detail', 'ss.lispre', 'ss.codcos',
                    'ss.codsed', 'ss.tipcta', 'ss.tipmov', 'ss.tippag', 'ss.forpag', 'ss.period',
                    'ss.canite', 'ss.valtot', 'ss.valrte', 'ss.valfle', 'ss.valseg', 'ss.valpag',
                    'so.prefij as ord_prefij', 'so.number as ord_number',
                ]);

            $detailsByShipment = collect();
            $shipmentIds = $rows->pluck('codmov')->filter()->values();
            if ($shipmentIds->isNotEmpty()) {
                $detailsByShipment = DB::connection('tenant')
                    ->table('sales_shipment_details')
                    ->whereIn('codshi', $shipmentIds)
                    ->orderBy('codmov')
                    ->get([
                        'codshi', 'refere', 'undmed', 'cantid', 'valund', 'valdes', 'poriva', 'valcos', 'state',
                    ])
                    ->groupBy('codshi');
            }

            return response()->json(
                $rows->map(function ($row) use ($detailsByShipment) {
                    $details = collect($detailsByShipment->get($row->codmov, collect()))
                        ->map(function ($detail) {
                            $lineBase = ((float) ($detail->cantid ?? 0)) * ((float) ($detail->valund ?? 0));
                            $discountPercent = $lineBase > 0
                                ? round((((float) ($detail->valdes ?? 0)) * 100) / $lineBase, 2)
                                : 0;
                            return [
                                'refere' => (string) ($detail->refere ?? ''),
                                'name' => '',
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
                        'codord' => (string) ($row->codord ?? ''),
                        'quotation_document' => !empty($row->ord_number)
                            ? trim(($row->ord_prefij ?? 'COT') . ' ' . ($row->ord_number ?? ''))
                            : '',
                        'document' => trim(($row->prefij ?? 'REM') . ' ' . ($row->number ?? '')),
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

        // ── Cotizaciones pendientes de facturar ──
        if ($pendingType === 'quotes' && $request->boolean('pending_quotes') && $codter > 0) {
            $rows = DB::connection('tenant')
                ->table('sales_orders as so')
                ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'so.codter')
                ->where('so.prefij', 'COT')
                ->where('so.state',  1)
                ->where('so.codter', $codter)
                // Sin remisión vigente (no devuelta) asociada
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
                // Sin factura vigente asociada
                ->whereNotExists(function ($query) {
                    $query->select(DB::raw(1))
                        ->from('sales_invoices as si')
                        ->whereColumn('si.codord', 'so.codmov')
                        ->whereNull('si.deleted_at');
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
                    'so.codmov', 'so.prefij', 'so.number', 'so.fecope', 'so.days', 'so.codter',
                    'so.address', 'so.email', 'so.phone', 'so.detail', 'so.lispre', 'so.codcos',
                    'so.codsed', 'so.tipcta', 'so.tipmov', 'so.tippag', 'so.forpag', 'so.period',
                    'so.canite', 'so.valtot', 'so.valrte', 'so.valfle', 'so.valseg', 'so.valpag',
                ]);

            $detailsByOrder = collect();
            $orderIds = $rows->pluck('codmov')->filter()->values();
            if ($orderIds->isNotEmpty()) {
                $detailsByOrder = DB::connection('tenant')
                    ->table('sales_order_details')
                    ->whereIn('codord', $orderIds)
                    ->orderBy('codmov')
                    ->get([
                        'codord', 'refere', 'undmed', 'cantid', 'valund', 'valdes', 'poriva', 'valcos', 'state',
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
                                'name' => '',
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

        $thirdParties = DB::connection('tenant')
            ->table('clients_suppliers')
            ->where('state', 1)
            ->where(function ($q) { $q->where('iscli', 1); })
            ->orderBy('code')
            ->get([
                'codmov',
                'code',
                'nomuno',
                'nomdos',
                'apeuno',
                'apedos',
                'razsoc',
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
            $name = trim((string) ($row->razsoc ?: implode(' ', array_filter([$row->nomuno,$row->nomdos,$row->apeuno,$row->apedos]))));
            $city = '';
            if ($row->codsub && isset($subzones[$row->codsub])) {
                $city = (string) $subzones[$row->codsub]->name;
            }
            return [
                'value'      => (string) $row->codmov,
                'label'      => trim($row->code . ' - ' . ($name ?: 'Sin nombre')),
                'code'       => $row->code,
                'name'       => $name,
                'city'       => $city,
                'address'    => $row->address,
                'email'      => $row->email,
                'phone'      => $row->phone,
                'conret'     => (int) $row->conret,
                'codret_cli' => $row->codret_cli,
                'codlis'     => $row->codlis,
            ];
        })->values();
        $costCenters = DB::connection('tenant')
            ->table('cost_centers')->where('state', 1)->orderBy('code')
            ->get(['codmov','code','name'])
            ->map(fn ($r) => ['value' => (string) $r->codmov, 'label' => trim($r->code . ' - ' . $r->name)])
            ->values();
        $branches = DB::connection('tenant')
            ->table('branches')->where('state', 1)->orderBy('code')
            ->get(['codmov','code','name'])
            ->map(fn ($r) => ['value' => (string) $r->codmov, 'label' => trim($r->code . ' - ' . $r->name)])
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
            ->table('inventory_types')->where('state', 1)->whereIn('codmod', [1,2])->orderBy('code')
            ->get(['codmov','code','name'])
            ->map(fn ($r) => ['value' => (string) $r->codmov, 'label' => trim($r->code . ' - ' . $r->name)])
            ->values();
        $retentionTypes = DB::connection('tenant')
            ->table('retention_types')->where('state', 1)->orderBy('code')
            ->get(['codmov','code','name','porrte','basrte'])
            ->map(fn ($r) => [
                'value'  => (string) $r->codmov,
                'label'  => trim($r->code . ' - ' . $r->name),
                'porrte' => (float) ($r->porrte ?? 0),
                'basrte' => (float) ($r->basrte ?? 0),
            ])
            ->values();

        // Todos los productos activos: el formulario filtra por sede con stock_by_branch.
        // No se filtra aquí porque una remisión ya descontó inventario y sus ítems
        // pueden estar en 0 y aun así deben mostrarse con nombre.
        $products = DB::connection('tenant')
            ->table('items as i')
            ->leftJoin('units as um', 'um.codmov', '=', 'i.undmed')
            ->leftJoin('units as up', 'up.codmov', '=', 'i.undpaq')
            ->where('i.state', 1)
            ->orderBy('i.code')
            ->get(['i.codmov','i.code','i.name','i.valven','i.valcos','i.poriva','i.conpaq','i.undmed as undmed_id','i.undpaq as undpaq_id','um.code as undmed_code','up.code as undpaq_code'])
            ->map(fn ($r) => [
                'value'  => (string) $r->codmov,
                'label'  => trim($r->code . ' - ' . $r->name),
                'code'   => $r->code,
                'name'   => $r->name,
                'valven' => (float) ($r->valven ?? 0),
                'valcos' => (float) ($r->valcos ?? 0),
                'poriva' => (float) ($r->poriva ?? 0),
                'conpaq' => (float) ($r->conpaq ?? 1),
                'undmed' => ['id' => $r->undmed_id ? (string) $r->undmed_id : null, 'code' => (string) ($r->undmed_code ?? '')],
                'undpaq' => ['id' => $r->undpaq_id ? (string) $r->undpaq_id : null, 'code' => (string) ($r->undpaq_code ?? '')],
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
        // Solo filas con existencias: sin fila, el formulario asume stock 0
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

        if ($tipdoc === 'FT') {
            $codmod = 1; // Factura de venta
        } else {
            $codmod = 2; // Factura POS
        }
        // Prefijos: codmod = 1 y tipmov = 3 (facturas)
        $prefixes = DB::connection('tenant')
            ->table('prefixes as p')
            ->leftJoin('inventory_types as it', 'it.codmov', '=', 'p.tipmov')
            ->where('p.state', 1)
            ->where('p.codmod', $codmod)
            ->where('p.tipdoc', $tipdoc)
            ->whereNull('p.deleted_at')
            ->orderBy('p.code')
            ->get(['p.code','p.name','p.tipcta','p.tipmov','p.codsed','p.numact','p.numfin','p.afecon','p.afeinv','p.afecar', 'p.tipdoc'])
            ->map(function ($row) {
                return [
                    'value'       => (string) $row->code,
                    'label'       => trim($row->code . ' - ' . $row->name),
                    'next_number' => str_pad((string) ((int) ($row->numact ?? 1)), 9, '0', STR_PAD_LEFT),
                    'tipcta'      => $row->tipcta ? (string) $row->tipcta : '',
                    'tipmov'      => $row->tipmov ? (string) $row->tipmov : '',
                    'codsed'      => $row->codsed ? (string) $row->codsed : '',
                    'afecon'      => (int) ($row->afecon ?? 0),
                    'afeinv'      => (int) ($row->afeinv ?? 0),
                    'afecar'      => (int) ($row->afecar ?? 0),
                    'tipdoc'      => $row->tipdoc ? (string) $row->tipdoc : '', // Se agrega tipdoc para mostrarlo en la vista
                ];
            })
            ->values();
        $defaultPrefix = $prefixes->first();
        $invoicesPaginator = DB::connection('tenant')
            ->table('sales_invoices as si')
            ->leftJoin('clients_suppliers as cs', 'cs.codmov', '=', 'si.codter')
            ->leftJoin('sales_orders as so', 'so.codmov', '=', 'si.codord')
            ->leftJoin('sales_shipments as ss', 'ss.codmov', '=', 'si.codshi')
            ->select([
                'si.*',
                'cs.code as third_code',
                'cs.nomuno',
                'cs.nomdos',
                'cs.apeuno',
                'cs.apedos',
                'cs.razsoc',
                'so.prefij as ord_prefij',
                'so.number as ord_number',
                'ss.prefij as shi_prefij',
                'ss.number as shi_number',
            ])
            ->where('si.tipdoc', $tipdoc)
            ->when($search !== '', function ($q) use ($search) {
                $q->where(function ($sub) use ($search) {
                    $sub->where('si.number', 'like', "%{$search}%")
                        ->orWhere('cs.code', 'like', "%{$search}%")
                        ->orWhere('cs.razsoc', 'like', "%{$search}%")
                        ->orWhere('cs.nomuno', 'like', "%{$search}%")
                        ->orWhere('cs.apeuno', 'like', "%{$search}%");
                });
            })
            ->orderByDesc('si.codmov')
            ->paginate($perPage)
            ->withQueryString();
        $invoiceIds = collect($invoicesPaginator->items())->pluck('codmov')->filter()->values();
        $detailsByInvoice = collect();
        $notesByInvoice = collect();
        if ($invoiceIds->isNotEmpty()) {
            $detailsByInvoice = DB::connection('tenant')
                ->table('sales_invoice_details as d')
                ->leftJoin('items as i', 'i.code', '=', 'd.refere')
                ->whereIn('d.codivo', $invoiceIds)
                ->orderBy('d.codmov')
                ->get([
                    'd.codmov','d.codivo','d.refere','d.undmed','d.cantid','d.valund','d.valdes','d.poriva','d.valiva','d.valnet','d.valcos','d.state',
                    'i.codmov as product_id','i.name as product_name'
                ])
                ->groupBy('codivo');

            // Cargar las notas asociadas a las facturas (1:1)
            $notesByInvoice = DB::connection('tenant')
                ->table('sales_notes')
                ->whereIn('codivo', $invoiceIds)
                ->where('state', 1)
                ->whereNull('deleted_at')
                ->get(['codivo', 'prefij', 'number', 'fecope'])
                ->groupBy('codivo');
        }
        // Obtener datafactus por document_id (codmov)
        $datafactusByInvoice = collect();
        if ($invoiceIds->isNotEmpty()) {
            $datafactusByInvoice = DB::connection('tenant')
                ->table('factus_documents_requests')
                ->where('document_table', 'sales_invoices')
                ->whereIn('document_id', $invoiceIds)
                ->orderByDesc('codmov')
                ->get()
                ->groupBy('document_id');
        }
        $invoicesRows = collect($invoicesPaginator->items())
            ->map(function ($row) use ($detailsByInvoice, $datafactusByInvoice, $notesByInvoice) {
                $name = trim((string) ($row->razsoc ?: implode(' ', array_filter([$row->nomuno,$row->nomdos,$row->apeuno,$row->apedos]))));
                $details = collect($detailsByInvoice->get($row->codmov, collect()))
                    ->map(function ($d) {
                        $lineBase = ((float) ($d->cantid ?? 0)) * ((float) ($d->valund ?? 0));
                        $discountPercent = $lineBase > 0
                            ? round((((float) ($d->valdes ?? 0)) * 100) / $lineBase, 2)
                            : 0;
                        return [
                            'codmov'      => (int) $d->codmov,
                            'product_id'  => (string) ($d->product_id ?? ''),
                            'refere'      => (string) ($d->refere ?? ''),
                            'name'        => (string) ($d->product_name ?? ''),
                            'cantid'      => (float) ($d->cantid ?? 0),
                            'undmed'      => (string) ($d->undmed ?? ''),
                            'unit_type'   => 'UNDMED',
                            'valund'      => (float) ($d->valund ?? 0),
                            'base_valven' => (float) ($d->valund ?? 0),
                            'conpaq'      => 1,
                            'poriva'      => (float) ($d->poriva ?? 0),
                            'pordes'      => (float) $discountPercent,
                            'valcos'      => (float) ($d->valcos ?? 0),
                            'state'       => (int) ($d->state ?? 1),
                        ];
                    })
                    ->values()
                    ->all();
                // Tomar el último registro de datafactus para este documento
                $datafactus = null;
                $factusList = $datafactusByInvoice->get($row->codmov, collect());
                if ($factusList && $factusList->count() > 0) {
                    $datafactus = (array) $factusList->first();
                }
                // Obtener eventos Factus usando el modelo (si existe)
                $factusEvents = [];
                try {
                    $invoiceModel = \App\Models\Tenant\SalesInvoice::find($row->codmov);
                    if ($invoiceModel) {
                        $factusEvents = $invoiceModel->factusEvents()->get()->toArray();
                    }
                } catch (\Throwable $e) {
                    $factusEvents = [];
                }
                return [
                    ...[
                        'codmov'   => (int) $row->codmov,
                        'codord'   => (string) ($row->codord ?? ''),
                        'codshi'   => (string) ($row->codshi ?? ''),
                        'source_type' => !empty($row->codshi) ? 'shipment' : 'quotation',
                        'quotation_document' => !empty($row->ord_number)
                            ? trim(($row->ord_prefij ?? 'COT') . ' ' . ($row->ord_number ?? ''))
                            : '',
                        'shipment_document' => !empty($row->shi_number)
                            ? trim(($row->shi_prefij ?? 'REM') . ' ' . ($row->shi_number ?? ''))
                            : '',
                        'prefij'   => (string) ($row->prefij ?? ''),
                        'number'   => (string) ($row->number ?? ''),
                        'days'     => (int) ($row->days ?? 0),
                        'codter'   => (string) ($row->codter ?? ''),
                        'address'  => (string) ($row->address ?? ''),
                        'email'    => (string) ($row->email ?? ''),
                        'phone'    => (string) ($row->phone ?? ''),
                        'detail'   => (string) ($row->detail ?? ''),
                        'lispre'   => (string) ($row->lispre ?? ''),
                        'codcos'   => (string) ($row->codcos ?? ''),
                        'codsed'   => (string) ($row->codsed ?? ''),
                        'tipcta'   => (string) ($row->tipcta ?? ''),
                        'tipmov'   => (string) ($row->tipmov ?? ''),
                        'tippag'   => (string) ($row->tippag ?? ''),
                        'forpag'   => (string) ($row->forpag ?? ''),
                        'fecope'   => (string) ($row->fecope ?? ''),
                        'period'   => (string) ($row->period ?? ''),
                        'valrte'   => (float) ($row->valrte ?? 0),
                        'valfle'   => (float) ($row->valfle ?? 0),
                        'valseg'   => (float) ($row->valseg ?? 0),
                        'valpag'   => (float) ($row->valpag ?? 0),
                        'details'  => $details,
                        'document' => trim(($row->prefij ?? '') . ' ' . ($row->number ?? '')),
                        'date'     => $row->fecope,
                        'third_party' => trim(($row->third_code ?? '') . ' - ' . ($name ?: 'Sin nombre')),
                        'canite'   => (int) ($row->canite ?? 0),
                        'subtotal' => (float) ($row->valnet ?? 0),
                        'tax'      => (float) ($row->valiva ?? 0),
                        'retention'=> (float) ($row->valrte ?? 0),
                        'total'    => (float) ($row->valtot ?? 0),
                        'payable'  => (float) ($row->valpag ?? 0),
                        'state'    => (int) ($row->state ?? 0),
                        'deleted_at' => $row->deleted_at,
                        'note'    => collect($notesByInvoice->get($row->codmov, collect()))
                            ->map(fn ($i) => [
                                'document' => trim(($i->prefij ?? '') . ' ' . ($i->number ?? '')),
                                'date'     => $i->fecope ?? '',
                            ])
                            ->values()
                            ->all(),
                    ],
                    'datafactus' => $datafactus,
                    'factusEvents' => $factusEvents,
                ];
            })
            ->values();
        $invoices = [
            'data'  => $invoicesRows,
            'meta'  => [
                'current_page' => $invoicesPaginator->currentPage(),
                'from'         => $invoicesPaginator->firstItem(),
                'to'           => $invoicesPaginator->lastItem(),
                'last_page'    => $invoicesPaginator->lastPage(),
                'per_page'     => $invoicesPaginator->perPage(),
                'total'        => $invoicesPaginator->total(),
            ],
            'links' => [
                'first' => $invoicesPaginator->url(1),
                'last'  => $invoicesPaginator->url($invoicesPaginator->lastPage()),
                'prev'  => $invoicesPaginator->previousPageUrl(),
                'next'  => $invoicesPaginator->nextPageUrl(),
            ],
        ];
        return [
            'invoice' => [
                'prefij'      => (string) data_get($defaultPrefix, 'value', ''),
                'next_number' => (string) data_get($defaultPrefix, 'next_number', ''),
                'tipcta'      => (string) data_get($defaultPrefix, 'tipcta', ''),
                'tipmov'      => (string) data_get($defaultPrefix, 'tipmov', ''),
                'codsed'      => (string) data_get($defaultPrefix, 'codsed', ''),
                'prefixes'    => $prefixes,
            ],
            'third_parties'  => $thirdParties,
            'cost_centers'   => $costCenters,
            'branches'       => $branches,
            'account_types'  => $accountTypes,
            'forpay'         => $paymentForms,
            'payment_method' => $paymentMethod,
            'movement_types' => $movementTypes,
            'products'       => $products,
            'price_lists'    => $priceLists,
            'item_prices'    => $itemPrices,
            'stock_by_branch'=> $stockByBranch,
            'retention_types'=> $retentionTypes,
            'invoices'       => $invoices,
            'filters'        => ['search' => $search],
            'context'        => [
                'branch_id' => $companyContext?->branch_id,
                'coscen_id' => $companyContext?->coscen_id,
            ],
        ];
    }

    // Index para POS/caja rápida (unificado)
    public function indexPos(Request $request)
    {
        if ($request->boolean('pending_shipments') && $request->filled('codter')) {
            return $this->datosIndex($request, 'FT', 'shipments');
        }
        if ($request->boolean('pending_quotes') && $request->filled('codter')) {
            return $this->datosIndex($request, 'FT', 'quotes');
        }
        $data = $this->datosIndex($request, 'FT');
        return inertia('User/Sales/Quick_Checkout/Index', $data);
    }

    // Index para factura tradicional y lookup de remisiones/cotizaciones pendientes (unificado)
    public function indexAc(Request $request)
    {
        if ($request->boolean('pending_shipments') && $request->filled('codter')) {
            return $this->datosIndex($request, 'FV', 'shipments');
        }
        if ($request->boolean('pending_quotes') && $request->filled('codter')) {
            return $this->datosIndex($request, 'FV', 'quotes');
        }
        $data = $this->datosIndex($request, 'FV');
        return inertia('User/Sales/SalesInvoice/Index', $data);
    }

    public function print($id)
    {
        $invoice = SalesInvoice::findOrFail($id);
        if ($invoice->tipdoc === 'FT') {
            $template = 'Sales.invoice_pos';
        } else {
            $template = 'Sales.invoice_print';
        }

        return $this->printModule(
            $id,
            SalesInvoice::class,
            [
                'details', 'details.product', 'orden', 'shipment', 'tercero', 'costcenter',
                'branch', 'priceList', 'paymentForm', 'vendedor', 'datafactus',
                'accountType', 'movementType'
            ],
            $template,
            'invoice',
            [],
            false,
            'sales_invoice'
        );
    }


    public function factusEmit($id)
    {
        $invoice = SalesInvoice::where('codmov', $id)->firstOrFail();
        $factus = app(\App\Services\Factus\FactusDocumentService::class, [
            'companyId' => session('company_id')
        ]);
        $customer = ClientSupplier::with(['subzone', 'tipdoc'])->findOrFail($invoice->codter);
        $branch = Branch::with(['subzone'])->findOrFail($invoice->codsed);
        $detailsForStore = $invoice->details->map(function ($row) {
            return [
                'refere' => (string) ($row->refere ?? ''),
                'name'   => (string) ($row->name ?? $row->product->name ?? ''),
                'undmed' => (string) ($row->undmed ?? ''),
                'cantid' => (float) ($row->cantid ?? 0),
                'valund' => (float) ($row->valund ?? 0),
                'valdes' => (float) ($row->valdes ?? 0),
                'poriva' => (float) ($row->poriva ?? 0),
                'valiva' => (float) ($row->valiva ?? 0),
                'valnet' => (float) ($row->valnet ?? 0),
                'valcos' => (float) ($row->valcos ?? 0),
            ];
        })->filter(fn ($row) => !empty($row['refere']) && $row['cantid'] > 0)->values();
        $prefix = $invoice->prefix()->with(['movementType', 'activeResolution'])->first();

        $factusService = \App\Models\Support\FactusService::where('codemp', session('company_id'))->where('active', 1)->first();
        $factusVersion = $factusService->api_version ?? 'v1';
        if ($factusVersion === 'v2') {
            $builder = \App\Services\Factus\Builders\V2\SalesInvoiceFactusBuilder::class;
        } else {
            $builder = \App\Services\Factus\Builders\V1\SalesInvoiceFactusBuilder::class;
        }

        $payload = app($builder)->build(
            $invoice->toArray(),
            $detailsForStore,
            $prefix,
            $customer,
            $branch
        );

        try {
            $result = $factus->create(
                payload: $payload,
                documentType: 'Factura electrónica de Venta',
                documentTable: 'sales_invoices',
                documentId: $invoice->codmov
            );

            return back()->with('factus_success', 'Documento emitido correctamente en Factus.');

        } catch (\Throwable $e) {

            Log::error('Factus error', [
                'invoice_id' => $invoice->codmov,
                'error' => $e->getMessage(),
            ]);

            return back()->withErrors([
                'factus' => $e->getMessage(),
            ]);
        }
    }

    public function factusShow($id)
    {
        $invoice = $this->service->findOrFail($id);
        $data = $this->service->getFactusBillData($invoice);
        return response()->json($data);
    }

    public function factusDownloadPdf($number)
    {
        $companyId = session('company_id');
        $factus = app(\App\Services\Factus\FactusBillService::class, [
            'companyId' => $companyId,
        ]);
        $data = $factus->downloadPdf($number);
        $payload = $data['data'] ?? [];
        if (!empty($payload['pdf_base_64_encoded'])) {
            return response(
                base64_decode($payload['pdf_base_64_encoded']),
                200,
                [
                    'Content-Type' => 'application/pdf',
                    'Content-Disposition' => "attachment; filename={$payload['file_name']}.pdf",
                ]
            );
        }
        return response()->json([
            'error' => 'No se pudo obtener el PDF',
            'factus_response' => $data
        ], 404);
    }

    public function factusDownloadXml($number)
    {
        $companyId = session('company_id');
        $factus = app(\App\Services\Factus\FactusBillService::class, [
            'companyId' => $companyId,
        ]);
        $data = $factus->downloadXml($number);
        $payload = $data['data'] ?? [];
        if (!empty($payload['xml_base_64_encoded'])) {
            return response(
                base64_decode($payload['xml_base_64_encoded']),
                200,
                [
                    'Content-Type' => 'application/xml',
                    'Content-Disposition' => "attachment; filename={$payload['file_name']}.xml",
                ]
            );
        }
        return response()->json([
            'error' => 'No se pudo obtener el XML',
            'factus_response' => $data
        ], 404);
    }

    public function factusResendEmail(Request $request, $id)
    {
        $invoice = $this->service->findOrFail($id);
        $email = $request->input('email');
        $data = $this->service->resendFactusEmail($invoice, $email);
        return response()->json($data);
    }
}
