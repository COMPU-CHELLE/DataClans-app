import React, { useEffect, useMemo, useState } from 'react'
import { useForm, usePage } from '@inertiajs/react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import SearchableSelect from '@/components/ui/SearchableSelect'
import LookupModal from '@/components/Lookups/LookupModal'
import useLookup from '@/hooks/useLookup'

const emptyDetail = {
    product_id: '',
    refere: '',
    name: '',
    cantid: 1,
    undmed: '',
    unit_type: 'UNDMED',
    valund: 0,
    base_valven: 0,
    conpaq: 1,
    poriva: 0,
    pordes: 0,
    valcos: 0,
}

const pendingQuotationColumns = [
    { key: 'document', label: 'Documento' },
    { key: 'canite', label: 'Ítems' },
    { key: 'date', label: 'Fecha' },
    { key: 'valtot', label: 'Total', format: value => Number(value).toLocaleString('es-CO', { style: 'currency', currency: 'COP' }) },
]

export default function ShipmentForm({ shipment = null, onSubmit }) {
    const {
        shipment: shipmentConfig,
        context,
        third_parties: thirdParties = [],
        cost_centers: costCenters = [],
        branches = [],
        account_types: accountTypes = [],
        forpay: paymentForms = [],
        payment_method: paymentMethod = [],
        movement_types: movementTypes = [],
        products = [],
        price_lists: priceLists = [],
        item_prices: itemPrices = [],
        stock_by_branch: stockByBranch = [],
        retention_types: retentionTypes = [],
        company,
        auth,
    } = usePage().props

    const lookup = useLookup()
    const [stockAlert, setStockAlert] = useState('')
    const [priceListLocked, setPriceListLocked] = useState(false)

    const isEdit = Boolean(shipment)
    // Lógica de bloqueo avanzada
    const isBlocked = isEdit && Number(shipment?.state ?? 1) === 0
    const isInvoiced = isEdit && Array.isArray(shipment?.invoices) && shipment.invoices.length > 0
    const isReturned = isEdit && Array.isArray(shipment?.returns) && shipment.returns.length > 0
    // No se pueden mezclar devolución y facturación
    const isLocked = isBlocked || isInvoiced || isReturned
    const prefixOptions = shipmentConfig?.prefixes ?? []
    const prefij = shipmentConfig?.prefij ?? ''
    const nextNumber = shipmentConfig?.next_number ?? ''
    const defaultTipcta = shipmentConfig?.tipcta ?? ''
    const defaultTipmov = shipmentConfig?.tipmov ?? ''
    const defaultCodsed = shipmentConfig?.codsed ?? ''

    const buildFormData = (source = null) => ({
        codord: source?.codord ?? '',
        quotation_document: source?.quotation_document ?? '',
        prefij: prefij,
        number: source?.number ?? nextNumber,
        days: source?.days ?? 0,
        codter: source?.codter ?? '',
        address: source?.address ?? '',
        email: source?.email ?? '',
        phone: source?.phone ?? '',
        detail: source?.detail ?? '',
        canite: source?.canite ?? 0,
        codcos: isEdit ? (source?.codcos || context?.coscen_id || '') : (context?.coscen_id || source?.codcos || ''),
        codsed: isEdit ? (source?.codsed || context?.branch_id || defaultCodsed || '') : (context?.branch_id || source?.codsed || defaultCodsed || ''),
        lispre: source?.lispre ?? '',
        tipcta: source?.tipcta ?? defaultTipcta ?? '',
        tipmov: source?.tipmov ?? defaultTipmov ?? '',
        tippag: source?.tippag ?? '',
        forpag: source?.forpag ?? '',
        fecope: source?.fecope ?? new Date().toISOString().slice(0, 10),
        period: source?.period ?? new Date().toISOString().slice(0, 7).replace('-', ''),
        valrte: source?.valrte ?? 0,
        valfle: source?.valfle ?? 0,
        valseg: source?.valseg ?? 0,
        valpag: source?.valpag ?? 0,
        details: Array.isArray(source?.details) && source.details.length > 0
            ? source.details
            : [{ ...emptyDetail }],
    })

    const { data, setData, processing } = useForm({
        ...buildFormData(shipment),
    })

    // Sede efectiva: la elegida en el form o la fija por sesión
    const branchId = String(data.codsed || context?.branch_id || '')

    // 'products' se quitó de las dependencias: un reload parcial de Inertia borraba lo digitado
    useEffect(() => {
        setData(buildFormData(shipment))
    }, [shipment, prefij, nextNumber, defaultTipcta, defaultTipmov, defaultCodsed, context?.coscen_id, context?.branch_id])

    const selectedPrefix = useMemo(
        () => prefixOptions.find(row => String(row.value) === String(data.prefij)),
        [prefixOptions, data.prefij]
    )

    useEffect(() => {
        if (isEdit) return
        if (!selectedPrefix) return

        setData(prev => ({
            ...prev,
            number: String(selectedPrefix.next_number ?? prev.number ?? ''),
            tipcta: String(selectedPrefix.tipcta ?? prev.tipcta ?? ''),
            tipmov: String(selectedPrefix.tipmov ?? prev.tipmov ?? ''),
            // Prioridad: sede fija del usuario > sede ya elegida > sede del prefijo
            codsed: context?.branch_id
                ? String(context.branch_id)
                : String(prev.codsed || selectedPrefix.codsed || ''),
        }))
    }, [selectedPrefix, isEdit, context?.branch_id, setData])

    // Productos con stock en la sede seleccionada (sin sede no se puede elegir producto)
    const availableProducts = useMemo(() => {
        if (!branchId) return []

        const inStock = new Set(
            stockByBranch
                .filter(row => String(row.codsed) === branchId && Number(row.cantid) > 0)
                .map(row => String(row.codref))
        )

        return products.filter(p => inStock.has(String(p.value)))
    }, [products, stockByBranch, branchId])

    const totals = useMemo(() => {
        const summary = data.details.reduce((acc, item) => {
            const quantity = Number(item.cantid || 0)
            const price = Number(item.valund || 0) // Precio unitario CON IVA
            const discountRate = Number(item.pordes || 0)
            const taxRate = Number(item.poriva || 0)

            // Total de venta de la línea, IVA incluido
            const lineGross = quantity * price

            // Descuento sobre el precio de venta
            const lineDiscount = lineGross * (discountRate / 100)

            // Total después del descuento, todavía con IVA incluido
            const lineTotal = lineGross - lineDiscount

            // Separar IVA incluido
            const lineTax = taxRate > 0
                ? lineTotal * (taxRate / (100 + taxRate))
                : 0

            // Base gravable SIN IVA
            const lineTaxable = lineTotal - lineTax

            acc.items += quantity
            acc.subtotal += lineTaxable
            acc.discount += lineDiscount
            acc.tax += lineTax

            return acc
        }, {
            items: 0,
            subtotal: 0,
            discount: 0,
            tax: 0,
        })

        const taxableBase = summary.subtotal
        const grossTotal = taxableBase + summary.tax

        const thirdParty = thirdParties.find(
            t => String(t.value) === String(data.codter)
        )

        const appliesRetention = Number(thirdParty?.conret || 0) === 1

        const retentionType = retentionTypes.find(
            r => String(r.value) === String(thirdParty?.codret_cli || '')
        )

        let retention = 0

        if (appliesRetention && retentionType) {
            const base = Number(retentionType.basrte || 0)
            const rate = Number(retentionType.porrte || 0)

            if (taxableBase >= base && rate > 0) {
                retention = taxableBase * (rate / 100)
            }
        }

        return {
            items: summary.items,
            subtotal: summary.subtotal,
            discount: summary.discount,
            taxable: taxableBase,
            tax: summary.tax,
            total: grossTotal,
            retention,
        }
    }, [
        data.details,
        data.codter,
        thirdParties,
        retentionTypes,
    ])

    const selectedThirdParty = useMemo(
        () => thirdParties.find(row => String(row.value) === String(data.codter)),
        [thirdParties, data.codter]
    )

    // ---------- Helpers de precio y stock ----------

    const resolveListPrice = (productId, branch, priceListId) => {
        if (!priceListId) return null

        const selected = itemPrices.find(row =>
            String(row.codref) === String(productId) &&
            String(row.codsed) === String(branch || '') &&
            String(row.codlis) === String(priceListId)
        )

        if (!selected) return null
        return Number(selected.valor || 0)
    }

    // El precio de lista viene SIN IVA (solo la rentabilidad de la lista): se le suma el IVA del producto.
    // valven del ítem ya trae la rentabilidad (30%) y el IVA incluidos.
    const resolveProductPrice = (product, branch = branchId, priceListId = data.lispre) => {
        const listPrice = resolveListPrice(product?.value, branch, priceListId)
        if (listPrice !== null) {
            const taxRate = Number(product?.poriva || 0)
            return Math.round(listPrice * (1 + taxRate / 100) * 100) / 100
        }
        return Number(product?.valven || 0)
    }

    const resolveStock = (productId, branch = branchId) => {
        const stockRow = stockByBranch.find(row =>
            String(row.codref) === String(productId) &&
            String(row.codsed) === String(branch)
        )

        return Number(stockRow?.cantid || 0)
    }

    // Recalcula precios de las filas con producto según sede y lista de precios
    const repriceDetails = (details, branch, priceListId) =>
        details.map(item => {
            if (!item.product_id) return item

            const product = products.find(p => String(p.value) === String(item.product_id))
            if (!product) return item

            const recalculated = resolveProductPrice(product, branch, priceListId)
            const packFactor = Number(item.conpaq || 1)

            return {
                ...item,
                base_valven: recalculated,
                valund: item.unit_type === 'UNDPAQ'
                    ? (packFactor > 0 ? recalculated / packFactor : recalculated)
                    : recalculated,
            }
        })

    // ---------- Handlers de detalle ----------

    const updateDetail = (index, key, value) => {
        if (isLocked) return
        const next = [...data.details]
        next[index] = {
            ...next[index],
            [key]: value,
        }

        if (key === 'cantid') {
            const product = products.find(p => String(p.value) === String(next[index].product_id))

            if (product && branchId) {
                const available = resolveStock(product.value)

                if (Number(value || 0) > available) {
                    next[index].cantid = available
                    setStockAlert(`Cantidad excede stock para ${product.code}. Disponible en sede: ${available}`)
                } else {
                    setStockAlert('')
                }
            }
        }

        setData('details', next)
    }

    // Cambia unidad y precio en una sola actualización (dos updateDetail seguidos perdían el primero)
    const changeUnitType = (index, product, nextType) => {
        if (isLocked) return
        const next = [...data.details]
        const basePrice = Number(next[index].base_valven || 0)
        const packFactor = Number(next[index].conpaq || 1)

        next[index] = {
            ...next[index],
            unit_type: nextType,
            undmed: nextType === 'UNDPAQ'
                ? (product.undpaq?.code || product.undmed?.code || '')
                : (product.undmed?.code || ''),
            valund: nextType === 'UNDPAQ'
                ? (packFactor > 0 ? basePrice / packFactor : basePrice)
                : basePrice,
        }

        setData('details', next)
    }

    const addDetail = () => {
        setData('details', [...data.details, { ...emptyDetail }])
    }

    const removeDetail = index => {
        const next = data.details.filter((_, i) => i !== index)
        setData('details', next.length ? next : [{ ...emptyDetail }])
    }

    const selectProductInRow = (index, productId) => {
        if (isLocked) return
        if (!branchId) {
            setStockAlert('Seleccione una sede antes de agregar productos.')
            return
        }

        const product = products.find(p => String(p.value) === String(productId))
        if (!product) return

        const priceToUse = resolveProductPrice(product)
        const available = resolveStock(product.value)
        const next = [...data.details]
        const currentQty = Number(next[index]?.cantid || 1)
        const safeQty = currentQty > available ? available : currentQty

        if (currentQty > available) {
            setStockAlert(`Cantidad excede stock para ${product.code}. Disponible en sede: ${available}`)
        } else {
            setStockAlert('')
        }

        next[index] = {
            ...next[index],
            product_id: String(product.value),
            refere: product.code,
            name: product.name,
            undmed: product.undmed?.code || '',
            unit_type: 'UNDMED',
            base_valven: priceToUse,
            conpaq: Number(product.conpaq || 1),
            valund: priceToUse,
            valcos: Number(product.valcos || 0),
            poriva: Number(product.poriva || 0),
            cantid: safeQty,
            pordes: Number(next[index]?.pordes || 0),
            stock_available: available,
        }
        setData('details', next)
    }

    // ---------- Sede y lista de precios ----------

    const onBranchChange = value => {
        if (String(value) === String(data.codsed)) return

        const hasItems = data.details.some(d => d.product_id)
        if (hasItems && !window.confirm('Al cambiar de sede se limpiarán los ítems. ¿Continuar?')) return

        setStockAlert('')
        setData(prev => ({
            ...prev,
            codsed: value,
            details: [{ ...emptyDetail }],
        }))
    }

    const onPriceListChange = value => {
        setData(prev => ({
            ...prev,
            lispre: value,
            details: repriceDetails(prev.details, branchId, value),
        }))
    }

    // ---------- Cliente y cotización ----------

    const openPendingQuotations = codter => {
        if (!codter) return

        lookup.show({
            url: route('remision.index'),
            columns: pendingQuotationColumns,
            params: {
                pending_quotes: 1,
                codter,
            },
        })
    }

    const onThirdPartyChange = value => {
        setData('codter', value)
        setData('codord', '')
        setData('quotation_document', '')

        const third = thirdParties.find(row => String(row.value) === String(value))
        if (!third) return

        setData('address', third.address || '')
        setData('email', third.email || '')
        setData('phone', third.phone || '')

        if (!isEdit) {
            openPendingQuotations(value)
        }

        if (third.codlis) {
            setPriceListLocked(true)
            onPriceListChange(String(third.codlis))
        } else {
            setPriceListLocked(false)
        }
    }

    const hydrateFromQuotation = quotation => {
        if (!quotation) return

        // Sede destino: la fija del usuario > la de la cotización > la ya elegida
        const targetBranch = String(context?.branch_id || quotation.codsed || data.codsed || '')

        const outOfStock = []
        const nextDetails = (quotation.details || []).reduce((acc, d) => {
            const product = products.find(p => String(p.code) === String(d.refere))
            if (!product) return acc

            const available = resolveStock(product.value, targetBranch)
            if (available <= 0) {
                outOfStock.push(product.code)
                return acc
            }

            acc.push({
                ...emptyDetail,
                product_id: String(product.value ?? d.product_id ?? ''),
                refere: d.refere ?? '',
                name: product.name ?? d.name ?? '',
                cantid: Math.min(Number(d.cantid ?? 1), available),
                undmed: d.undmed ?? product.undmed?.code ?? '',
                unit_type: d.unit_type ?? 'UNDMED',
                valund: Number(d.valund ?? 0),
                base_valven: Number(product.valven ?? d.valund ?? 0),
                conpaq: Number(product.conpaq ?? 1),
                poriva: Number(d.poriva ?? product.poriva ?? 0),
                pordes: Number(d.pordes ?? 0),
                valcos: Number(d.valcos ?? product.valcos ?? 0),
                state: Number(d.state ?? 1),
                stock_available: available,
            })
            return acc
        }, [])

        if (outOfStock.length > 0) {
            setStockAlert(`Los siguientes productos no tienen existencias en la sede y no fueron agregados: ${outOfStock.join(', ')}`)
        } else {
            setStockAlert('')
        }

        setData(prev => ({
            ...prev,
            codord: String(quotation.codmov ?? ''),
            quotation_document: quotation.document ?? '',
            days: Number(quotation.days ?? prev.days ?? 0),
            lispre: String(quotation.lispre ?? prev.lispre ?? ''),
            codcos: String(quotation.codcos ?? prev.codcos ?? ''),
            codsed: targetBranch,
            tipcta: String(quotation.tipcta ?? prev.tipcta ?? ''),
            tipmov: String(quotation.tipmov ?? prev.tipmov ?? ''),
            tippag: String(quotation.tippag ?? prev.tippag ?? ''),
            forpag: String(quotation.forpag ?? prev.forpag ?? ''),
            address: quotation.address ?? prev.address,
            email: quotation.email ?? prev.email,
            phone: quotation.phone ?? prev.phone,
            detail: quotation.detail ?? prev.detail,
            valrte: Number(quotation.valrte ?? 0),
            valfle: Number(quotation.valfle ?? 0),
            valseg: Number(quotation.valseg ?? 0),
            valpag: Number(quotation.valpag ?? 0),
            details: nextDetails.length ? nextDetails : prev.details,
        }))
    }

    // ---------- Submit ----------

    const submit = e => {
        e.preventDefault()

        if (!branchId) {
            setStockAlert('Seleccione una sede antes de guardar.')
            return
        }

        const filledDetails = data.details.filter(item => item.product_id)
        if (filledDetails.length === 0) {
            setStockAlert('Agregue al menos un producto.')
            return
        }

        onSubmit({
            ...data,
            prefij: String(data.prefij || ''),
            codord: Number(data.codord || 0),
            tipcta: Number(data.tipcta || 0),
            tipmov: Number(data.tipmov || 0),
            tippag: data.tippag ? Number(data.tippag) : null,
            forpag: data.forpag ? Number(data.forpag) : null,
            codter: Number(data.codter || 0),
            codcos: Number(data.codcos || 0),
            codsed: Number(branchId || 0),
            canite: Number(totals.items.toFixed(2)),
            valtot: Number(totals.total.toFixed(2)),
            valiva: Number(totals.tax.toFixed(2)),
            valdes: Number(totals.discount.toFixed(2)),
            valnet: Number(totals.taxable.toFixed(2)),
            valrte: Number(totals.retention.toFixed(2)),
            valpag: Number((totals.total - totals.retention).toFixed(2)),
            details: filledDetails.map(item => {
                const quantity = Number(item.cantid || 0)
                const price = Number(item.valund || 0)
                const discountRate = Number(item.pordes || 0)
                const lineBase = quantity * price
                const lineDiscount = lineBase * (discountRate / 100)

                return {
                    ...item,
                    undmed: item.undmed || '',
                    valdes: Number(lineDiscount.toFixed(2)),
                }
            }),
            period: data.fecope ? data.fecope.slice(0, 7).replace('-', '') : data.period,
        })
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            {isLocked && (
                <div className="rounded-md border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-800 space-y-1">
                    {isBlocked && !isInvoiced && !isReturned && (
                        <p className="font-semibold">Remisión anulada — solo lectura, no se permiten modificaciones.</p>
                    )}
                    {isInvoiced && (
                        <>
                            <p className="font-semibold">Remisión facturada — no puede ser anulada ni modificada.</p>
                            {shipment.invoices.map((inv, i) => (
                                <p key={i}>🧾 Facturada en: <strong>{inv.document}</strong>{inv.date ? ` — ${inv.date}` : ''}</p>
                            ))}
                        </>
                    )}
                    {isReturned && (
                        <>
                            <p className="font-semibold">Remisión devuelta — no puede ser modificada ni facturada.</p>
                            {shipment.returns.map((ret, i) => (
                                <p key={i}>↩️ Devuelta en: <strong>{ret.document}</strong>{ret.date ? ` — ${ret.date}` : ''}</p>
                            ))}
                        </>
                    )}
                    {!isInvoiced && !isReturned && (!shipment?.invoices?.length && !shipment?.returns?.length) && !isBlocked && (
                        <p>Sin documentos relacionados registrados.</p>
                    )}
                </div>
            )}

            <fieldset disabled={isLocked} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border rounded-md p-3">
                <div className="font-semibold text-base">REMISIÓN</div>
                <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-sm">
                        <span>Prefijo</span>
                        <SearchableSelect
                            placeholder="Seleccionar prefijo"
                            options={prefixOptions}
                            value={data.prefij}
                            onChange={value => setData('prefij', value)}
                            disabled={isLocked}
                        />
                    </label>
                    <label className="space-y-1 text-sm">
                        <span>Número</span>
                        <input className="w-full border rounded-md px-2 py-1 bg-muted" value={data.number} disabled />
                    </label>
                </div>

                <label className="space-y-1 text-sm md:col-span-2">
                    <span>Cotización vinculada</span>
                    <div className="flex gap-2">
                        <input
                            className="w-full border rounded-md px-2 py-1 bg-muted"
                            value={data.quotation_document || ''}
                            placeholder="Seleccione cliente para cargar cotización pendiente"
                            disabled
                        />
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => openPendingQuotations(data.codter)}
                            disabled={!data.codter}
                        >
                            Buscar
                        </Button>
                    </div>
                </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border rounded-md p-3">
                <label className="space-y-1 text-sm">
                    <span>Fecha</span>
                    <input type="date" className="w-full border rounded-md px-2 py-1" value={data.fecope} onChange={e => setData('fecope', e.target.value)} />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Nombre empresa</span>
                    <input className="w-full border rounded-md px-2 py-1 bg-muted" value={company?.empnom || ''} disabled />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Nombre vendedor</span>
                    <input className="w-full border rounded-md px-2 py-1 bg-muted" value={auth?.user?.name || ''} disabled />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Días</span>
                    <input type="number" className="w-full border rounded-md px-2 py-1" value={data.days} onChange={e => setData('days', Number(e.target.value || 0))} disabled={isLocked} />
                </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border rounded-md p-3">
                <label className="space-y-1 text-sm">
                    <span>Cliente</span>
                    <SearchableSelect
                        placeholder="Seleccionar cliente"
                        options={thirdParties}
                        value={data.codter}
                        onChange={onThirdPartyChange}
                        disabled={isLocked}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Teléfono</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.phone} onChange={e => setData('phone', e.target.value)} disabled={isLocked} />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Ciudad</span>
                    <input className="w-full border rounded-md px-2 py-1" value={selectedThirdParty?.city || ''} readOnly />
                </label>

                <label className="space-y-1 text-sm">
                    <span>Correo</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.email} onChange={e => setData('email', e.target.value)} />
                </label>
                <label className="space-y-1 text-sm md:col-span-2">
                    <span>Dirección</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.address} onChange={e => setData('address', e.target.value)} />
                </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 border rounded-md p-3">
                <label className="space-y-1 text-sm">
                    <span>Tipo cuenta</span>
                    <SearchableSelect
                        placeholder="Seleccionar tipo cuenta"
                        options={accountTypes}
                        value={data.tipcta}
                        onChange={value => setData('tipcta', value)}
                        disabled={isLocked}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Tipo movimiento</span>
                    <SearchableSelect
                        placeholder="Seleccionar tipo movimiento"
                        options={movementTypes}
                        value={data.tipmov}
                        onChange={value => setData('tipmov', value)}
                        disabled={isLocked}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Sede {context?.branch_id ? '(Fijo)' : ''}</span>
                    <SearchableSelect
                        placeholder="Seleccionar sede"
                        options={branches}
                        value={data.codsed}
                        onChange={onBranchChange}
                        disabled={isLocked || Boolean(context?.branch_id)}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Costo {context?.coscen_id ? '(Fijo)' : ''}</span>
                    <SearchableSelect
                        placeholder="Seleccionar costo"
                        options={costCenters}
                        value={data.codcos}
                        onChange={value => setData('codcos', value)}
                        disabled={isLocked || Boolean(context?.coscen_id)}
                    />
                </label>

                <label className="space-y-1 text-sm">
                    <span>Lista de precio</span>
                    <SearchableSelect
                        placeholder="Precio base del producto"
                        options={priceLists}
                        value={data.lispre || ''}
                        onChange={onPriceListChange}
                        disabled={isLocked || priceListLocked}
                    />
                </label>

                <label className="space-y-1 text-sm">
                    <span>Forma de pago</span>
                    <SearchableSelect
                        placeholder="Seleccionar forma de pago"
                        options={paymentForms}
                        value={data.forpag}
                        onChange={value => setData('forpag', value)}
                        disabled={isLocked}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Tipo de pago</span>
                    <SearchableSelect
                        placeholder="Seleccionar tipo de pago"
                        options={paymentMethod}
                        value={data.tippag}
                        onChange={value => setData('tippag', value)}
                        disabled={isLocked}
                    />
                </label>

                <label className="space-y-1 text-sm md:col-span-3">
                    <span>Observación</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.detail} onChange={e => setData('detail', e.target.value)} disabled={isLocked} />
                </label>
            </div>

            <div className="border rounded-md p-3 space-y-3">
                <div className="flex justify-between items-center">
                    <h4 className="font-medium">Detalle ítems</h4>
                    {!isLocked && (
                        <Button type="button" variant="outline" onClick={addDetail}>Agregar fila</Button>
                    )}
                </div>

                {!branchId && !isLocked && (
                    <div className="rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-sm text-blue-800">
                        Seleccione una sede para poder buscar productos con existencias.
                    </div>
                )}

                {stockAlert && (
                    <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        {stockAlert}
                    </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center border-b-2 pb-2 font-semibold text-sm">
                    <div className="md:col-span-3">Producto</div>
                    <div>Cantidad</div>
                    <div>Undmed</div>
                    <div>IVA %</div>
                    <div className="md:col-span-2">Precio</div>
                    <div>% Desc</div>
                    <div className="md:col-span-2">Total</div>
                    <div></div>
                </div>

                {data.details.map((item, index) => {
                    const product = products.find(p => String(p.value) === String(item.product_id))
                    const hasUndpaq = product?.undpaq?.id !== null && product?.undpaq?.id !== undefined && product?.undpaq?.id !== ''
                    const lineGross = Number(item.cantid || 0) * Number(item.valund || 0)
                    const lineTotal = lineGross - (lineGross * (Number(item.pordes || 0) / 100))

                    return (
                        <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end border rounded p-2">
                            <div className="md:col-span-3">
                                <SearchableSelect
                                    placeholder={branchId ? 'Buscar producto' : 'Seleccione una sede primero'}
                                    // En edición, si el producto ya no tiene stock, se incluye para no dejar el campo vacío
                                    options={
                                        product && !availableProducts.some(p => String(p.value) === String(product.value))
                                            ? [product, ...availableProducts]
                                            : availableProducts
                                    }
                                    value={item.product_id || ''}
                                    onChange={value => selectProductInRow(index, value)}
                                    disabled={isLocked || !branchId}
                                />
                            </div>
                            <input
                                type="number"
                                className="w-full border rounded-md px-2 py-1"
                                value={item.cantid}
                                onChange={e => updateDetail(index, 'cantid', Number(e.target.value || 0))}
                                disabled={isLocked || !item.product_id}
                            />
                            {hasUndpaq ? (
                                <select
                                    className="w-full border rounded-md px-2 py-1"
                                    value={item.unit_type || 'UNDMED'}
                                    disabled={isLocked}
                                    onChange={e => changeUnitType(index, product, e.target.value)}
                                >
                                    <option value="UNDMED">{product.undmed.code || 'UNDMED'}</option>
                                    <option value="UNDPAQ">{product.undpaq.code || 'UNDPAQ'}</option>
                                </select>
                            ) : (
                                <input
                                    type="text"
                                    className="w-full border rounded-md px-2 py-1 bg-muted"
                                    value={product?.undmed?.code || item.undmed || 'UNDMED'}
                                    disabled
                                />
                            )}
                            <input type="number" min="0" max="100" className="w-full border rounded-md px-2 py-1 text-center" value={item.poriva} onChange={e => updateDetail(index, 'poriva', Math.min(100, Math.max(0, Number(e.target.value || 0))))} disabled={isLocked} />
                            <input type="number" className="w-full md:col-span-2 border rounded-md px-2 py-1" value={item.valund} onChange={e => updateDetail(index, 'valund', Number(e.target.value || 0))} disabled={isLocked} />
                            <input type="number" min="0" max="100" className="w-full border rounded-md px-2 py-1 text-center" value={item.pordes || 0} onChange={e => updateDetail(index, 'pordes', Math.min(100, Math.max(0, Number(e.target.value || 0))))} disabled={isLocked} />
                            <input
                                className="w-full md:col-span-2 border rounded-md px-2 py-1 bg-muted"
                                value={lineTotal.toFixed(2)}
                                disabled
                            />

                            {!isLocked && (
                                <Button type="button" variant="destructive" size="sm" onClick={() => removeDetail(index)} className="h-9 px-3">
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            )}
                        </div>
                    )
                })}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-7 gap-3 text-sm border rounded-md p-3">
                <div><strong>Item:</strong> {totals.items.toFixed(2)}</div>
                <div>
                    <strong>Existencia:</strong> {
                        data.details
                            .filter(item => item.product_id)
                            .map(item => resolveStock(item.product_id))
                            .reduce((acc, val) => acc + (isNaN(val) ? 0 : val), 0)
                    }
                </div>
                <div><strong>Subtotal:</strong> {totals.subtotal.toFixed(2)}</div>
                <div><strong>Descuento:</strong> {totals.discount.toFixed(2)}</div>
                <div><strong>Retenciones:</strong> {totals.retention.toFixed(2)}</div>
                <div><strong>Impuesto:</strong> {totals.tax.toFixed(2)}</div>
                <div><strong>Total:</strong> {totals.total.toFixed(2)}</div>
            </div>

            {selectedThirdParty && Number(selectedThirdParty.conret || 0) === 1 && (
                <p className="text-xs text-muted-foreground">
                    Retención aplicada según tipo configurado del tercero.
                </p>
            )}
            {!isLocked && (
                <div className="flex justify-end">
                    <Button type="submit" disabled={processing || isLocked}>
                        {isEdit ? 'Actualizar' : 'Guardar'}
                    </Button>
                </div>
            )}
            </fieldset>

            <LookupModal
                open={lookup.open}
                loading={lookup.loading}
                rows={lookup.rows}
                columns={lookup.config?.columns}
                onSearch={q => {
                    lookup.setSearch(q)
                    lookup.fetch(lookup.config, q)
                }}
                onClose={lookup.close}
                onSelect={row => {
                    hydrateFromQuotation(row)
                    lookup.close()
                }}
            />
        </form>
    )
}
