# API móvil de Chellnova

Base: `/api/v1` · Solo rol **USER** · Autenticación con token (Laravel Sanctum, cabecera `Authorization: Bearer <token>`).
Todas las respuestas son JSON (también los errores 401/403/422).

## Cómo funciona el contexto
1. `POST /auth/login` valida usuario y contraseña y entrega un token **ligado a una empresa**.
2. En cada petición `api.context` lee la empresa del token y deja en una sesión en memoria los mismos valores del web
   (`company_id`, `branch_id`, `role_name`, `profile_id`...), abre la base de la empresa y carga los permisos del perfil.
   Por eso los servicios existentes (`session()`) se reutilizan sin cambios.
3. `api.can:/ruta-del-modulo-web` aplica los permisos del perfil con las mismas reglas del web (view/store/update/delete).

## Endpoints
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/ping` | Comprobación de servicio (sin autenticación) |
| POST | `/auth/login` | `login` (correo o código), `password`, `device_name?`, `company_id?` |
| GET | `/me` | Usuario, empresa, perfil, sede y permisos por módulo |
| POST | `/auth/logout` | Revoca el token de este dispositivo |

### Login
Respuesta 200: `{ "data": { "token", "expira", "usuario", "empresa" } }`.
Si el usuario tiene varias empresas y no envía `company_id`: **409** `{ "code": "company_required", "empresas": [{id, codigo, nombre}] }`;
la app muestra el selector y repite el login con `company_id`.
Errores: 422 credenciales incorrectas · 403 usuario inactivo / rol distinto de USER / empresa no asignada.

### /me
```json
{ "data": {
  "usuario": {"id":1,"codigo":"001","nombre":"...","email":"..."},
  "empresa": {"id":1,"codigo":"...","nombre":"..."},
  "rol": "USER", "perfil": {"id":2,"nombre":"..."},
  "sede": {"id":1,"codigo":"001","nombre":"PRINCIPAL"},      // null = no limitado a una sede
  "permisos": {"cotizaciones":{"ver":true,"crear":true}, "facturas":{...}, "productos":{...}, "clientes":{...}}
}}
```

## Fase 2 — clientes, terceros y productos
Respuestas de lista: `{ "data": [...], "meta": {current_page, last_page, per_page, total} }` · parámetros `search`, `page`, `per_page` (máx. 50).

| Método | Ruta | Permiso requerido |
|---|---|---|
| GET | `/clientes` · `/clientes/{id}` | ver clientes **o** crear cotizaciones/facturas (para seleccionarlos en ventas) |
| POST | `/clientes` | crear clientes |
| PUT | `/clientes/{id}` | editar clientes | Actualiza con `ClientSupplierService`; requiere el formulario completo |
| GET | `/productos` · `/productos/{id}` | ver productos **o** crear cotizaciones/facturas. Filtros `clase`, `grupo`. Devuelve nombres de unidad, clase y grupo; incluye nombre de unidad de paquete y su factor. El detalle trae `precios` por lista y sede disponibles para el usuario |
| GET | `/productos/{id}/existencias` | mismo permiso de consulta de productos | Cantidad actual desde `item_stock_branch.cantid`; sede asignada o todas las sedes activas si no hay sede asignada |

### Crear cliente / tercero (campos)
`cladoc` (id de `document_class`), `nitnum`, `nitdig?`, `orgtip` (1 jurídica, 2 natural; por defecto 2),
`razsoc` (si jurídica) o `nomuno` + `apeuno` (si natural), `nomdos?`, `apedos?`, `email`, `phone?`, `address?`, `code?` (por defecto el número de documento), `acteco?` (id de `economic_activities`), `codret_cli?` (id de `retention_types`), `codlis?` (id de `price_lists`), `quota?`, `coniva?`, `conret?`, `conica?`, `concre?`, `gracon?`, `especi?`. El `store` recibe los IDs elegidos y los valida directamente contra las tablas tenant.
Respuestas: **201** con el tercero · **422** con `errors` (incluye la validación del ID fiscal del país) ·
**422** `code: "duplicado"` con `existente` cuando el documento ya está registrado (la app puede seleccionarlo) · **403** sin permiso.

```
curl -s "http://localhost:8000/api/v1/clientes?search=juan" -H "Accept: application/json" -H "Authorization: Bearer $TOKEN"
curl -s -X POST http://localhost:8000/api/v1/clientes -H "Accept: application/json" -H "Authorization: Bearer $TOKEN" \
     -d "cladoc=1" -d "nitnum=1020304050" -d "nomuno=Juan" -d "apeuno=Perez" -d "email=juan@correo.com"
curl -s "http://localhost:8000/api/v1/productos?search=camiseta" -H "Accept: application/json" -H "Authorization: Bearer $TOKEN"
```

## Ventas móviles disponibles

| Método | Ruta | Permiso requerido | Estado |
|---|---|---|---|
| GET | `/cotizaciones` | consultar cotizaciones | Consulta y cantidades pendientes estimadas |
| GET | `/cotizaciones/{id}` | consultar cotización | Detalle para cargarla antes de actualizar |
| POST | `/cotizaciones` | crear cotizaciones | Crea mediante `SalesOrderService`; calcula valores en el servidor |
| PUT | `/cotizaciones/{id}` | editar cotizaciones | Recalcula mediante `SalesOrderService`; bloquea cotizaciones cerradas o con remisiones/facturas activas |
| GET | `/facturas?tipdoc=FV` o `FT` | consultar facturas | Consulta paginada |
| GET | `/facturas/prefijos?tipdoc=FV` o `FT` | consultar facturas | Solo prefijos activos permitidos al usuario |
| POST | `/facturas/directa` | crear facturas | Crea una factura directa mediante `SalesInvoiceService`; emite electrónicamente si el prefijo lo requiere |
| POST | `/facturas/cotizacion` | crear facturas | Factura referencias y cantidades parciales hasta el saldo pendiente de una cotización activa, si no tiene remisiones activas |
| GET | `/notas/facturas-pendientes?codter={id}` | consultar notas de venta | Facturas activas sin nota crédito, filtradas por sede asignada |
| POST | `/notas` | crear notas de venta | Crea una nota crédito ligada a factura con `SalesNoteService` y emite electrónicamente si el prefijo lo requiere |

El cuerpo de `POST /facturas/directa` acepta `tipdoc` (`FV` o `FT`), `prefij`, `codter`, datos opcionales de cabecera (`fecope`, `address`, `email`, `phone`, `detail`, `lispre`, `codcos`, `codsed`, `tippag`, `forpag`, `days`, `period`, `valfle`, `valseg`) y `details`:

```json
{
  "tipdoc": "FV",
  "prefij": "FV",
  "codter": 12,
  "details": [
    {"refere": "PROD-001", "undmed": 3, "cantid": 2, "valund": 15000, "pordes": 0}
  ]
}
```

`undmed` es opcional; si se omite, se usa la unidad base. Si se envía, debe ser la unidad base o la unidad de paquete del producto. La lista de precios determina el precio base cuando existe un precio para la sede; ese precio se redondea a dos decimales después de sumar el IVA. Al escoger unidad de paquete, el ERP divide el precio base por `conpaq` sin redondear otra vez; si el factor está vacío o es cero, toma 1, igual que el formulario web. `valund` permite enviar un precio ajustado manualmente. El servidor resuelve nombre y costo desde el ERP; los campos de costo enviados por el cliente se descartan. La ruta directa no acepta relaciones con cotizaciones ni remisiones.

La creación directa y desde cotización usa `SalesInvoiceService`; la emisión se dispara con el proveedor configurado cuando el prefijo es electrónico. Las respuestas de creación incluyen `emision_electronica` con estado y, si está disponible, CUFE, número electrónico y URL pública. Si falla el proveedor, el servicio conserva el comportamiento actual del ERP y registra el error; la factura no se revierte. La edición móvil de facturas no está disponible porque `SalesInvoiceService::update()` la prohíbe; el ERP usa notas para correcciones. `POST /facturas/cotizacion` recibe `codord`, `tipdoc`, `prefij` y `details` como lista de `{refere, cantid}`. Permite facturar cantidades parciales hasta el saldo pendiente, crear varias facturas por cotización y omitir referencias por ahora; rechaza cantidades superiores al pendiente y referencias ajenas a la cotización. Los importes, descuentos, unidad y costo se toman de las líneas de la cotización. Dentro de una transacción bloquea la cotización y compara las cantidades acumuladas de facturas activas asociadas por `sales_invoices.codord`, agrupadas por referencia del producto (`refere`). El ERP mantiene abierta la cotización mientras tenga saldo pendiente y la cierra al facturarla completa. La cotización puede cerrarse manualmente desde los controles web existentes antes de facturarla. Si tiene una remisión activa, la API rechaza la factura directa; esa remisión se factura desde el flujo web existente. La app móvil no factura remisiones.

No hay endpoint móvil para facturar remisiones. No se agrega `coddet`, tabla ni migración.

`GET /cotizaciones/{id}` devuelve el detalle para editar; `PUT /cotizaciones/{id}` actualiza mediante `SalesOrderService` solo si está abierta y no tiene remisiones ni facturas activas. `POST /cotizaciones` recibe `codter`, `days`, `fecope`, `details` y opcionalmente `codsed`, `codcos`, `lispre`, datos de contacto, observación y pagos. Cada detalle incluye `product_id`, `cantid`, `undmed` (ID de unidad del producto) y `pordes`. La sede y el centro asignados al usuario siempre prevalecen sobre los enviados. La lista asignada al cliente prevalece sobre `lispre`. El servidor valida selecciones contra catálogos activos, resuelve precio según sede/lista con el mismo criterio del ERP, y toma el costo desde el producto; `valcos`, impuestos, totales y consecutivo no son aceptados desde la app. Respuesta **201** con los totales y número generado por el ERP.

`GET /cotizaciones/create` y `/cotizaciones/{id}/edit` devuelven `catalogos.next_number`, una vista previa de nueve dígitos del siguiente número COT. `GET /facturas/create` incluye `next_number` en cada opción de prefijo. La API asigna el número definitivo al guardar; el valor mostrado en la app es informativo y puede cambiar si otro usuario crea un documento al mismo tiempo.

## Configuración (`.env`)
- `MOBILE_TOKEN_DAYS=30` — vigencia del token.
- `MOBILE_SINGLE_SESSION=false` — `true` cierra los demás dispositivos del usuario al iniciar sesión (como el web).

## Probar con curl
```
curl -s https://TU-HOST/api/v1/ping
curl -s -X POST https://TU-HOST/api/v1/auth/login -H "Accept: application/json" \
     -d "login=usuario@correo.com" -d "password=***" -d "device_name=pruebas"
curl -s https://TU-HOST/api/v1/me -H "Accept: application/json" -H "Authorization: Bearer TOKEN"
```

## Pendientes
Integración con la app Expo sigue pendiente.

### Notas crédito móviles

`GET /notas/facturas-pendientes?codter={id}` devuelve facturas activas que todavía no tienen una nota asociada, con sus líneas y cantidades máximas acreditables. Nunca expone costos. `POST /notas` recibe `codivo`, `prefij` (prefijo activo `NC`), `tipcop` (1 mal estado, 2 anulación, 3 devolución por cambio, 4 error en pedido, 5 error en producto, 6 no físico), `fecope?`, `detail?` y `details` como `{invoice_detail_id, cantid}`. El cliente, sede, centro de costo, precios, descuentos, impuestos, cantidades originales y costos se toman de la factura; cada cantidad se valida contra su línea. Se permite una nota por factura, igual que el selector web. Si la nota cubre todas las cantidades, `SalesNoteService` anula la factura según su regla actual; una nota parcial mantiene la factura activa. La respuesta incluye `electronic_emission` (estado y datos fiscales si existen).
