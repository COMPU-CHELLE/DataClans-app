<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Middleware\Api\ApiCan;
use App\Services\Tenant\ItemService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Consulta de productos (referencias) para la app. Reutiliza ItemService.
 * No se expone el costo: la app es de ventas.
 */
class ProductoController extends Controller
{
    public function __construct(private ItemService $service, private ApiCan $can) {}

    /** Ver productos, o poder crear cotizaciones/facturas (para seleccionarlos en ventas). */
    private function autorizar(): void
    {
        $ok = $this->can->allows(config('mobile.modules.productos'), 'GET')
            || $this->can->allows(config('mobile.modules.cotizaciones'), 'POST')
            || $this->can->allows(config('mobile.modules.facturas'), 'POST');

        abort_unless($ok, 403, 'No tiene permiso para consultar productos.');
    }

    private function presentar($i): array
    {
        return [
            'id'            => (int) $i->codmov,
            'codigo'        => $i->code,
            'codigo_barras' => $i->codbar,
            'nombre'        => $i->name,
            'detalle'       => $i->detail,
            'unidad'        => $i->unitMeasure?->code,
            'unidad_nombre' => $i->unitMeasure?->name,
            'unidad_id'     => (int) ($i->undmed ?? 0),
            'unidad_paquete_id' => (int) ($i->undpaq ?? 0),
            'unidad_paquete_nombre' => $i->unitPackage?->name,
            'factor_paquete' => (float) ($i->conpaq ?? 0),
            'clase_nombre'  => $i->itemClass?->name,
            'grupo_nombre'  => $i->itemGroup?->name,
            'precio_venta'  => (float) $i->valven,
            'iva'           => (float) $i->poriva,
            'excluido'      => (bool) $i->excluded,
            'es_servicio'   => (bool) $i->service,
            'imagen'        => $i->image ? url($i->image) : null,
            'estado'        => (int) $i->state,
        ];
    }

    public function index(Request $request): JsonResponse
    {
        $this->autorizar();

        $filters = ['search' => trim((string) $request->query('search', ''))];
        foreach (['codcla' => 'clase', 'codgru' => 'grupo'] as $col => $param) {
            if ($request->filled($param)) {
                $filters[$col] = (int) $request->query($param);
            }
        }

        $perPage = max(1, min(50, (int) $request->query('per_page', 20)));

        $p = $this->service->query($filters)
            ->with([
                'unitMeasure:codmov,code,name',
                'unitPackage:codmov,code,name',
                'itemClass:codmov,code,name',
                'itemGroup:codmov,code,name',
            ])
            ->orderBy('name')
            ->paginate($perPage);

        return response()->json([
            'data' => collect($p->items())->map(fn ($i) => $this->presentar($i))->values(),
            'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'per_page' => $p->perPage(), 'total' => $p->total()],
        ]);
    }

    /** Existencias actuales del producto por sede activa. */
    public function existencias(int $id): JsonResponse
    {
        $this->autorizar();

        $item = $this->service->show($id);
        abort_unless((int) $item->state === 1, 404, 'Producto no encontrado.');

        $branchId = (int) session('branch_id', 0);
        $existencias = DB::connection('tenant')
            ->table('branches as b')
            ->leftJoin('item_stock_branch as stock', function ($join) use ($id) {
                $join->on('stock.codsed', '=', 'b.codmov')
                    ->where('stock.codref', '=', $id);
            })
            ->where('b.state', 1)
            ->whereNull('b.deleted_at')
            ->when($branchId > 0, fn ($query) => $query->where('b.codmov', $branchId))
            ->orderBy('b.code')
            ->get([
                'b.codmov as sede_id',
                'b.code as sede_codigo',
                'b.name as sede_nombre',
                'stock.cantid as cantidad',
            ])
            ->map(fn ($row) => [
                'sede_id' => (int) $row->sede_id,
                'sede_codigo' => (string) $row->sede_codigo,
                'sede_nombre' => (string) $row->sede_nombre,
                'cantidad' => (float) ($row->cantidad ?? 0),
            ])
            ->values();

        return response()->json([
            'data' => [
                'producto' => [
                    'id' => (int) $item->codmov,
                    'codigo' => (string) $item->code,
                    'nombre' => (string) $item->name,
                ],
                'existencias_por_sede' => $existencias,
                'cantidad_total' => (float) $existencias->sum('cantidad'),
            ],
        ]);
    }

    /** Detalle con los precios por lista de precios (de la sede del usuario, o de todas si no tiene sede). */
    public function show(int $id): JsonResponse
    {
        $this->autorizar();

        $item = $this->service->show($id, [
            'unitMeasure:codmov,code,name',
            'unitPackage:codmov,code,name',
            'itemClass:codmov,code,name',
            'itemGroup:codmov,code,name',
        ]);

        $precios = DB::connection('tenant')->table('item_price_branch as p')
            ->join('price_lists as l', 'l.codmov', '=', 'p.codlis')
            ->join('branches as b', 'b.codmov', '=', 'p.codsed')
            ->where('p.codref', $id)
            ->where('b.state', 1)
            ->whereNull('b.deleted_at')
            ->where('l.state', 1)
            ->whereNull('l.deleted_at')
            ->when(session('branch_id'), fn ($q, $sede) => $q->where('p.codsed', $sede))
            ->orderBy('l.code')
            ->get(['p.codlis as lista_id', 'l.code as lista_codigo', 'l.name as lista', 'p.codsed as sede_id', 'b.name as sede', 'p.valor'])
            ->map(fn ($r) => [
                'lista_id' => (int) $r->lista_id, 'lista_codigo' => $r->lista_codigo, 'lista' => $r->lista,
                'sede_id' => (int) $r->sede_id, 'sede' => $r->sede, 'valor' => (float) $r->valor,
            ])->values();

        return response()->json(['data' => $this->presentar($item) + ['precios' => $precios]]);
    }
}
