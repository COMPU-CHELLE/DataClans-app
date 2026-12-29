import React, { useEffect, useMemo, useState } from 'react'
import { useForm, usePage } from '@inertiajs/react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import SearchableSelect from '@/components/ui/SearchableSelect'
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

export default function OrderForm({ order = null, onSubmit }) {
    const {
        quotation: quotationConfig,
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
        retention_types: retentionTypes = [],
        company,
        auth,
    } = usePage().props

    const lookup = useLookup()
    const [priceListLocked, setPriceListLocked] = useState(false)

    const isEdit = Boolean(order)

    const isLocked = isEdit && Number(order?.state ?? 1) === 0
    const prefij = quotationConfig?.prefij ?? 'COT'
    const nextNumber = quotationConfig?.next_number ?? '1'
    const defaultTipcta = quotationConfig?.tipcta ?? ''
    const defaultTipmov = quotationConfig?.tipmov ?? ''
    const defaultCodsed = quotationConfig?.codsed ?? ''
    const prefixOptions = quotationConfig?.prefixes ?? []

    const buildFormData = (sourceOrder = null) => ({
        prefij: prefij,
        number: sourceOrder?.number ?? nextNumber,
        days: sourceOrder?.days ?? 0,
        codter: sourceOrder?.codter ?? '',
        address: sourceOrder?.address ?? '',
        email: sourceOrder?.email ?? '',
        phone: sourceOrder?.phone ?? '',
        detail: sourceOrder?.detail ?? '',
        canite: sourceOrder?.canite ?? 0,
        codcos: isEdit ? (sourceOrder?.codcos || context?.coscen_id || '') : (context?.coscen_id || sourceOrder?.codcos || ''),
        codsed: isEdit ? (sourceOrder?.codsed || context?.branch_id || defaultCodsed || '') : (context?.branch_id || sourceOrder?.codsed || defaultCodsed || ''),
        lispre: sourceOrder?.lispre ?? '',
        tipcta: sourceOrder?.tipcta ?? defaultTipcta ?? '',
        tipmov: sourceOrder?.tipmov ?? defaultTipmov ?? '',
        tippag: sourceOrder?.tippag ?? '',
        forpag: sourceOrder?.forpag ?? '',
        fecope: sourceOrder?.fecope ?? new Date().toISOString().slice(0, 10),
        period: sourceOrder?.period ?? new Date().toISOString().slice(0, 7).replace('-', ''),
        valrte: sourceOrder?.valrte ?? 0,
        valfle: sourceOrder?.valfle ?? 0,
        valseg: sourceOrder?.valseg ?? 0,
        valpag: sourceOrder?.valpag ?? 0,
        details: Array.isArray(sourceOrder?.details) && sourceOrder.details.length > 0
            ? sourceOrder.details
            : [emptyDetail],
    })

    const { data, setData, processing } = useForm({
        ...buildFormData(order),
    })

    const branchId = String(data.codsed || context?.branch_id || '')

    const selectedPrefix = useMemo(
        () => prefixOptions.find(row => String(row.value) === String(data.prefij)),
        [prefixOptions, data.prefij]
    )

    useEffect(() => {
        setData(buildFormData(order))
    }, [order, prefij, nextNumber, defaultTipcta, defaultTipmov, context?.coscen_id, context?.branch_id])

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

    const totals = useMemo(() => {
        const summary = data.details.reduce((acc, item) => {
            const quantity = Number(item.cantid || 0)
            const price = Number(item.valund || 0) // IVA incluido
            const discountRate = Number(item.pordes || 0)
            const taxRate = Number(item.poriva || 0)

            // Total de la línea con IVA incluido
            const lineGross = quantity * price

            // Descuento sobre el precio de venta
            const lineDiscount = lineGross * (discountRate / 100)

            // Total después del descuento, todavía con IVA incluido
            const lineTotal = lineGross - lineDiscount

            // Extraer IVA incluido
            const lineTax = taxRate > 0
                ? lineTotal * (taxRate / (100 + taxRate))
                : 0

            // Subtotal = valor SIN IVA
            const lineSubtotal = lineTotal - lineTax

            acc.items += quantity
            acc.subtotal += lineSubtotal
            acc.discount += lineDiscount
            acc.tax += lineTax

            return acc
        }, {
            items: 0,
            subtotal: 0,
            discount: 0,
            tax: 0,
        })

        // Subtotal + IVA = total después de descuentos
        const taxableBase = summary.subtotal
        const grossTotal = summary.subtotal + summary.tax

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
        retentionTypes
    ])

    const selectedThirdParty = useMemo(
        () => thirdParties.find(row => String(row.value) === String(data.codter)),
        [thirdParties, data.codter]
    )

    const resolveListPrice = (productId, branch, priceListId) => {
        const productKey = String(productId ?? '')
        const branchKey = String(branch ?? '')
        const priceListKey = String(priceListId ?? '')

        if (!productKey || !branchKey || !priceListKey) return null

        const selected = itemPrices.find(row =>
            String(row.codref ?? '') === productKey &&
            String(row.codsed ?? '') === branchKey &&
            String(row.codlis ?? '') === priceListKey
        )

        if (!selected) return null

        return Number(selected.valor ?? 0)
    }

    // Precio de lista = utilidad SIN IVA.
    // valven = precio de venta con utilidad + IVA.
    const resolveProductPrice = (product, branch = branchId, priceListId = data.lispre) => {
        const listPrice = resolveListPrice(product?.value, branch, priceListId)
        if (listPrice !== null) {
            const taxRate = Number(product?.poriva || 0)
            return Math.round(listPrice * (1 + taxRate / 100) * 100) / 100
        }
        return Number(product?.valven || 0)
    }

    // Recalcula TODOS los productos cuando cambia
    // la sede o la lista de precios.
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

        setData('details', next)
    }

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
        setData('details', data.details.filter((_, i) => i !== index))
    }

    const selectProductInRow = (index, productId) => {
        if (isLocked) return

        const product = products.find(
            p => String(p.value) === String(productId)
        )

        if (!product) return

        const priceToUse = resolveProductPrice(product)
        const next = [...data.details]

        next[index] = {
            ...next[index],
            product_id: String(product.value),
            refere: product.code,
            name: product.name,
            undmed: product.undmed?.id || '',
            unit_type: 'UNDMED',
            base_valven: priceToUse,
            conpaq: Number(product.conpaq || 1),
            valund: priceToUse,
            valcos: Number(product.valcos || 0),
            poriva: Number(product.poriva || 0),
            cantid: Number(next[index]?.cantid || 1),
            pordes: Number(next[index]?.pordes || 0),
        }
        setData('details', next)
    }

    const onBranchChange = value => {
        const nextBranch = String(value ?? '')
        if (nextBranch === String(data.codsed ?? '')) return

        setData(prev => ({
            ...prev,
            codsed: nextBranch,
            // En cotizaciones NO se valida stock.
            // Al cambiar de sede solamente se recalculan los precios
            // de acuerdo con la lista seleccionada y la nueva sede.
            details: repriceDetails(prev.details, nextBranch, prev.lispre),
        }))
    }

    const onPriceListChange = value => {
        const priceListId = String(value ?? '')

        setData(prev => ({
            ...prev,
            lispre: priceListId,
            // Usamos la sede que realmente tiene el estado actual.
            // No dependemos de una variable branchId cerrada por el render.
            details: repriceDetails(prev.details, String(prev.codsed ?? ''), priceListId),
        }))
    }

    // Nuevo: Si el cliente tiene codlis, cargarlo y bloquear el input
    const onThirdPartyChange = (value) => {
        setData('codter', value)

        const third = thirdParties.find(row => String(row.value) === String(value))
        if (!third) return

        setData('address', third.address || '')
        setData('email', third.email || '')
        setData('phone', third.phone || '')

        if (third.codlis) {
            const priceListId = String(third.codlis)
            setPriceListLocked(true)
            onPriceListChange(String(third.codlis))
        } else {
            setPriceListLocked(false)

            onPriceListChange('')
        }
    }

    const submit = e => {
        e.preventDefault()
        onSubmit({
            ...data,
            prefij: 'COT',
            tipcta: Number(data.tipcta || 0),
            tipmov: Number(data.tipmov || 0),
            tippag: Number(data.tippag || 0),
            forpag: Number(data.forpag || 0),
            codter: Number(data.codter || 0),
            codcos: Number(data.codcos || 0),
            codsed: Number(data.codsed || 0),
            canite: Number(data.canite || 0),
            valtot: Number(totals.total.toFixed(2)),
            valiva: Number(totals.tax.toFixed(2)),
            valnet: Number(totals.taxable.toFixed(2)),
            valrte: Number(totals.retention.toFixed(2)),
            valpag: Number((totals.total - totals.retention).toFixed(2)),
            details: data.details.map(item => {
                const quantity = Number(item.cantid || 0)
                const price = Number(item.valund || 0)
                const discountRate = Number(item.pordes || 0)
                const lineBase = quantity * price

                return {
                    ...item,
                    undmed: Number(item.undmed || 0),
                    valdes: Number((lineBase * (discountRate / 100)).toFixed(2)),
                }
            }),
            period: data.fecope ? data.fecope.slice(0, 7).replace('-', '') : data.period,
        })
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border rounded-md p-3">
                <div className="space-y-2">
                    <div className="font-semibold text-base">COTIZACIÓN</div>
                    {isLocked && (
                        <div className="rounded-md border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-800 space-y-1">
                            <p className="font-semibold">Cotización cerrada — solo lectura, no se permiten modificaciones.</p>
                            {order?.linked_shipments?.length > 0 && order.linked_shipments.map((s, i) => (
                                <p key={i}>📦 Remisionada en: <strong>{s.document}</strong>{s.date ? ` — ${s.date}` : ''}</p>
                            ))}
                            {order?.linked_invoices?.length > 0 && order.linked_invoices.map((inv, i) => (
                                <p key={i}>🧾 Facturada en: <strong>{inv.document}</strong>{inv.date ? ` — ${inv.date}` : ''}</p>
                            ))}
                            {(!order?.linked_shipments?.length && !order?.linked_invoices?.length) && (
                                <p>Sin documentos relacionados registrados.</p>
                            )}
                        </div>
                    )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-sm">
                        <span>Prefijo</span>
                        <input className="w-full border rounded-md px-2 py-1 bg-muted" value={prefij} disabled />
                    </label>
                    <label className="space-y-1 text-sm">
                        <span>Número</span>
                        <input className="w-full border rounded-md px-2 py-1 bg-muted" value={data.number} disabled />
                    </label>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border rounded-md p-3">
                <label className="space-y-1 text-sm">
                    <span>Fecha</span>
                    <input type="date" className="w-full border rounded-md px-2 py-1" value={data.fecope} onChange={e => setData('fecope', e.target.value)} disabled={isLocked} />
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
                    <input className="w-full border rounded-md px-2 py-1" value={data.email} onChange={e => setData('email', e.target.value)} disabled={isLocked} />
                </label>
                <label className="space-y-1 text-sm md:col-span-2">
                    <span>Dirección</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.address} onChange={e => setData('address', e.target.value)} disabled={isLocked} />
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
                    <span>Sede {context?.bra ? '(Fijo)' : ''}</span>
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

                {/* Header */}
                <div className="grid grid-cols-1 md:grid-cols-11 gap-2 items-center border-b-2 pb-2 font-semibold text-sm">
                    <div className="md:col-span-3">Producto</div>
                    <div>Cantidad</div>
                    <div>Undmed</div>
                    <div>IVA %</div>
                    <div className="md:col-span-2">Precio</div>
                    <div>% Desc</div>
                    <div className="md:col-span-2">Total</div>
                    <div></div>
                </div>

                {data.details.map((item, index) => (
                    <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end border rounded p-2">
                        <div className="md:col-span-3">
                            <SearchableSelect
                                placeholder="Buscar producto"
                                options={products}
                                value={item.product_id || ''}
                                onChange={value => selectProductInRow(index, value)}
                                disabled={isLocked}
                            />
                        </div>
                        <input type="number" className="w-full border rounded-md px-2 py-1" value={item.cantid} onChange={e => updateDetail(index, 'cantid', Number(e.target.value || 0))} disabled={isLocked} />

                        {(() => {
                            const product = products.find(p => String(p.value) === String(item.product_id))
                            const hasUndpaq = product?.undpaq?.id !== null && product?.undpaq?.id !== undefined && product?.undpaq?.id !== ''
                            if (hasUndpaq) {
                                return (
                                    <select
                                        className="w-full border rounded-md px-2 py-1"
                                        value={item.unit_type || 'UNDMED'}
                                        disabled={isLocked}
                                        onChange={e => {
                                            const nextType = e.target.value
                                            const unitId = nextType === 'UNDPAQ'
                                                ? (product.undpaq?.id || product.undmed?.id || '')
                                                : (product.undmed?.id || '')

                                            const unitCode = nextType === 'UNDPAQ'
                                                ? (product.undpaq?.code || product.undmed?.code || '')
                                                : (product.undmed?.code || '')

                                            updateDetail(index, 'undmed', unitId)
                                            updateDetail(index, 'unit_code', unitCode)
                                            updateDetail(index, 'unit_type', nextType)
                                        }}
                                    >
                                        <option value="UNDMED">{product.undmed.code || 'UNDMED'}</option>
                                        <option value="UNDPAQ">{product.undpaq.code || 'UNDPAQ'}</option>
                                    </select>
                                )
                            } else {
                                return (
                                    <input
                                        type="text"
                                        className="w-full border rounded-md px-2 py-1 bg-muted"
                                        value={product?.undmed?.code || 'UNDMED'}
                                        disabled
                                    />
                                )
                            }
                        })()}

                        <input type="number" min="0" max="100" className="w-full border rounded-md px-2 py-1 text-center" value={item.poriva} onChange={e => updateDetail(index, 'poriva', Math.min(100, Math.max(0, Number(e.target.value || 0))))} disabled={isLocked} />

                        <input type="number" className="w-full md:col-span-2 border rounded-md px-2 py-1" value={item.valund} onChange={e => updateDetail(index, 'valund', Number(e.target.value || 0))} disabled={isLocked} />

                        <input type="number" min="0" max="100" className="w-full border rounded-md px-2 py-1 text-center" value={item.pordes || 0} onChange={e => updateDetail(index, 'pordes', Math.min(100, Math.max(0, Number(e.target.value || 0))))} disabled={isLocked} />

                        <input
                            className="w-full md:col-span-2 border rounded-md px-2 py-1 bg-muted"
                            value={(
                                (Number(item.cantid || 0) * Number(item.valund || 0)) -
                                ((Number(item.cantid || 0) * Number(item.valund || 0)) * (Number(item.pordes || 0) / 100))
                            ).toFixed(2)}
                            disabled
                        />

                        {!isLocked ? (
                            <Button type="button" variant="destructive" size="sm" onClick={() => removeDetail(index)} className="h-9 px-3">
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        ) : (
                            <div className="h-9" />
                        )}
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm border rounded-md p-3">
                <div><strong>Ítems:</strong> {data.details.length}</div>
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
                    <Button type="submit" disabled={processing}>
                        {isEdit ? 'Actualizar cotización' : 'Crear cotización'}
                    </Button>
                </div>
            )}
        </form>
    )
}
