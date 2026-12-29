import React, { useEffect, useMemo, useState } from 'react'
import { useForm, usePage } from '@inertiajs/react'
import { alertError } from '@/utils/alert'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import SearchableSelect from '@/components/ui/SearchableSelect'
import LookupModal from '@/components/Lookups/LookupModal'
import useLookup from '@/hooks/useLookup'
import { Checkbox } from '@/components/ui/checkbox'

const emptyDetail = {
    product_id: '',
    refere: '',
    name: '',
    cantid: 1,
    undmed: '',
    unit_code: '',
    unit_type: 'UNDMED',
    valund: 0,
    base_valven: 0,
    conpaq: 1,
    poriva: 0,
    pordes: 0,
    valcos: 0,
    from_shipment: false,
}

const money = value => Number(value).toLocaleString('es-CO', { style: 'currency', currency: 'COP' })

const pendingShipmentColumns = [
    { key: 'document', label: 'Documento' },
    { key: 'canite', label: 'Ítems' },
    { key: 'date', label: 'Fecha' },
    { key: 'valtot', label: 'Total', format: money },
]

const pendingQuotationColumns = [
    { key: 'document', label: 'Documento' },
    { key: 'canite', label: 'Ítems' },
    { key: 'date', label: 'Fecha' },
    { key: 'valtot', label: 'Total', format: money },
]

const isNumeric = value => /^\d+$/.test(String(value ?? ''))

// Único lugar donde se calcula una línea (totales, fila y submit usan lo mismo).
// El precio unitario ya incluye IVA (igual que en remisiones y devoluciones).
const calcLine = item => {
    const qty = Number(item.cantid || 0)
    const price = Number(item.valund || 0)
    const taxRate = Number(item.poriva || 0)

    // Venta de la línea con IVA incluido y descuento sobre ese valor
    const gross = qty * price
    const discount = gross * (Number(item.pordes || 0) / 100)
    const total = gross - discount

    // Se separa el IVA incluido para obtener la base gravable
    const tax = taxRate > 0 ? total * (taxRate / (100 + taxRate)) : 0
    const taxable = total - tax

    return { qty, gross, discount, total, taxable, tax }
}

async function syncFactusRange(prefixCode) {
    const res = await fetch(`/admin/prefijos/${prefixCode}/sync-factus-range`)
    if (!res.ok) throw new Error('Error sincronizando rango')
    return await res.json()
}

export default function InvoiceForm({ invoice = null, onSubmit, tipdoc: tipdocProp }) {
    // Bloqueo por Factus OK
    const isFactusLocked = Boolean(invoice?.datafactus?.status === 'OK')
    const [isConsumidorFinal, setIsConsumidorFinal] = useState(false)
    const [priceListLocked, setPriceListLocked] = useState(false)

    const {
        invoice: invoiceConfig,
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
    const isEdit = Boolean(invoice)
    // Tipo de documento (FV o FT): prop > invoice > config > 'FV'
    const tipdoc = tipdocProp || invoice?.tipdoc || invoiceConfig?.tipdoc || 'FV'

    const prefixOptions = (invoiceConfig?.prefixes ?? []).filter(p => (
        tipdoc === 'FV' ? (p.tipdoc === 'FV' || !p.tipdoc) : (p.tipdoc === 'FT')
    ))
    const isNote = isEdit && Array.isArray(invoice?.note) && invoice.note.length > 0
    const prefij = invoiceConfig?.prefij ?? ''
    const nextNumber = invoiceConfig?.next_number ?? ''
    const defaultTipcta = invoiceConfig?.tipcta ?? ''
    const defaultTipmov = invoiceConfig?.tipmov ?? ''
    const defaultCodsed = invoiceConfig?.codsed ?? ''

    const buildFormData = (source = null) => ({
        source_type: source?.source_type ?? (source?.codshi ? 'shipment' : 'quotation'),
        codord: source?.codord ?? '',
        codshi: source?.codshi ?? '',
        quotation_document: source?.quotation_document ?? '',
        shipment_document: source?.shipment_document ?? '',
        prefij,
        number: source?.number ?? nextNumber,
        days: source?.days ?? 0,
        codter: source?.codter ?? '',
        address: source?.address ?? '',
        email: source?.email ?? '',
        phone: source?.phone ?? '',
        detail: source?.detail ?? '',
        lispre: source?.lispre ?? '',
        codcos: isEdit ? (source?.codcos || context?.coscen_id || '') : (context?.coscen_id || source?.codcos || ''),
        // Sede: la del documento, o la fija del usuario, o la del prefijo.
        // Si no hay ninguna queda vacía y el usuario debe elegirla.
        codsed: isEdit ? (source?.codsed || context?.branch_id || defaultCodsed || '') : (context?.branch_id || source?.codsed || defaultCodsed || ''),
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

    const { data, setData, processing, errors, setError } = useForm({ ...buildFormData(invoice) })

    // Sede efectiva: la elegida en el form o la fija por sesión
    const branchId = String(data.codsed || context?.branch_id || '')
    // Con remisión o cotización cargada, la cabecera (incluida la sede) viene del documento
    const lockedBySource = Boolean(data.codshi || data.codord)

    // Mostrar errores de validación de Factus como SweetAlert2
    useEffect(() => {
        if (errors && errors.factus) {
            alertError('Error de Facturación Electrónica', errors.factus)
            setError('factus', null)
        }
    }, [errors.factus])

    useEffect(() => {
        setData(buildFormData(invoice))
    }, [invoice, prefij, nextNumber, defaultTipcta, defaultTipmov, defaultCodsed, context?.coscen_id, context?.branch_id])

    const selectedPrefix = useMemo(
        () => prefixOptions.find(r => String(r.value) === String(data.prefij)),
        [prefixOptions, data.prefij]
    )

    useEffect(() => {
        // Si es FT o consumidor final, días en 0 y deshabilitado
        if (tipdoc === 'FT' || isConsumidorFinal) {
            setData('days', 0)
        }
    }, [tipdoc, isConsumidorFinal])

    useEffect(() => {
        if (isEdit) return
        if (!selectedPrefix) return
        setData(prev => ({
            ...prev,
            number: String(selectedPrefix.next_number ?? prev.number ?? ''),
            tipcta: String(selectedPrefix.tipcta ?? prev.tipcta ?? ''),
            tipmov: String(selectedPrefix.tipmov ?? prev.tipmov ?? ''),
            // Prioridad: sede fija > sede ya elegida/cargada > sede del prefijo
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

    /* ── Totales ── */
    const totals = useMemo(() => {
        const summary = data.details.reduce((acc, item) => {
            const line = calcLine(item)
            acc.items += line.qty
            acc.subtotal += line.taxable
            acc.discount += line.discount
            acc.tax += line.tax
            return acc
        }, { items: 0, subtotal: 0, discount: 0, tax: 0 })

        // Subtotal = base gravable sin IVA; total = base + IVA
        const taxableBase = summary.subtotal
        const grossTotal = taxableBase + summary.tax
        const thirdParty = thirdParties.find(t => String(t.value) === String(data.codter))
        const appliesRetention = Number(thirdParty?.conret || 0) === 1
        const retentionType = retentionTypes.find(r => String(r.value) === String(thirdParty?.codret_cli || ''))
        let retention = 0
        if (appliesRetention && retentionType) {
            const base = Number(retentionType.basrte || 0)
            const rate = Number(retentionType.porrte || 0)
            if (taxableBase >= base && rate > 0) retention = taxableBase * (rate / 100)
        }
        return { items: summary.items, subtotal: summary.subtotal, discount: summary.discount, taxable: taxableBase, tax: summary.tax, total: grossTotal, retention }
    }, [data.details, data.codter, thirdParties, retentionTypes])

    const selectedThirdParty = useMemo(
        () => thirdParties.find(r => String(r.value) === String(data.codter)),
        [thirdParties, data.codter]
    )

    /* ── Helpers de precio, stock y unidad ── */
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

    // Recalcula precios de las filas cargadas manualmente según sede y lista de precios.
    // Las filas que vienen de una remisión conservan el precio facturado en ella.
    const repriceDetails = (details, branch, priceListId) =>
        details.map(item => {
            if (!item.product_id || item.from_shipment) return item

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

    // undmed viaja como id numérico (el submit lo convierte con Number)
    const unitIdOf = (product, unitType) => (
        unitType === 'UNDPAQ'
            ? (product?.undpaq?.id ?? product?.undmed?.id ?? '')
            : (product?.undmed?.id ?? '')
    )

    /* ── Detalles ── */
    const updateDetail = (index, key, value) => {
        if (isFactusLocked) return
        const next = [...data.details]
        next[index] = { ...next[index], [key]: value }

        // Las filas de una remisión ya descontaron inventario: no se valida stock
        if (key === 'cantid' && !next[index].from_shipment) {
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
        if (isFactusLocked) return
        const next = [...data.details]
        const basePrice = Number(next[index].base_valven || 0)
        const packFactor = Number(next[index].conpaq || 1)

        next[index] = {
            ...next[index],
            unit_type: nextType,
            undmed: String(unitIdOf(product, nextType)),
            unit_code: nextType === 'UNDPAQ'
                ? (product.undpaq?.code || product.undmed?.code || '')
                : (product.undmed?.code || ''),
            valund: nextType === 'UNDPAQ'
                ? (packFactor > 0 ? basePrice / packFactor : basePrice)
                : basePrice,
        }

        setData('details', next)
    }

    const addDetail = () => { if (!isFactusLocked) setData('details', [...data.details, { ...emptyDetail }]) }

    const removeDetail = index => {
        if (isFactusLocked) return
        const next = data.details.filter((_, i) => i !== index)
        setData('details', next.length ? next : [{ ...emptyDetail }])
    }

    const selectProductInRow = (index, productId) => {
        if (isFactusLocked) return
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
            undmed: String(product.undmed?.id ?? ''),
            unit_code: product.undmed?.code || '',
            unit_type: 'UNDMED', // Siempre inicia en UNDMED
            base_valven: priceToUse,
            conpaq: Number(product.conpaq || 1),
            valund: priceToUse,
            valcos: Number(product.valcos || 0),
            poriva: Number(product.poriva || 0),
            cantid: safeQty,
            pordes: Number(next[index]?.pordes || 0),
            from_shipment: false,
            stock_available: available,
        }
        setData('details', next)
    }

    /* ── Sede y lista de precios ── */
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

    /* ── Lookup remisiones / cotizaciones pendientes de facturar ── */
    // Ambos lookups usan la ruta de facturas (el backend ya soporta los dos)
    const openPendingShipments = codter => {
        if (!codter) return
        lookup.show({
            url: route('factura_venta.index'),
            columns: pendingShipmentColumns,
            params: { pending_shipments: 1, codter },
        })
    }

    const openPendingQuotations = codter => {
        if (!codter) return
        lookup.show({
            url: route('factura_venta.index'),
            columns: pendingQuotationColumns,
            params: { pending_quotes: 1, codter },
        })
    }

    const onThirdPartyChange = value => {
        setData('codter', value)
        setData('codshi', '')
        setData('codord', '')
        setData('quotation_document', '')
        setData('shipment_document', '')
        let third = null
        // Si value es '1', buscar por codmov === 1
        if (String(value) === '1') {
            third = thirdParties.find(r => String(r.codmov) === '1')
        } else {
            third = thirdParties.find(r => String(r.value) === String(value))
        }
        if (!third) return
        setData('address', third.address || '')
        setData('email', third.email || '')
        setData('phone', third.phone || '')
        if (!isEdit) {
            if (data.source_type === 'quotation') {
                openPendingQuotations(value)
            } else {
                openPendingShipments(value)
            }
        }
        if (third.codlis) {
            setPriceListLocked(true)
            onPriceListChange(String(third.codlis))
        } else {
            setPriceListLocked(false)
        }
    }

    const handleConsumidorFinal = checked => {
        setIsConsumidorFinal(checked)

        if (checked) {
            const cf = thirdParties.find(t => String(t.value) === '2') // ID 2

            if (cf) {
                setData(prev => ({
                    ...prev,
                    codter: cf.value,
                    address: cf.address || '',
                    email: cf.email || '',
                    phone: cf.phone || '',
                }))
            }
        } else {
            setData(prev => ({
                ...prev,
                codter: '',
                address: '',
                email: '',
                phone: '',
            }))
        }
    }

    // Con sede fija, solo se factura documentos de esa sede
    const isOtherBranch = doc =>
        Boolean(context?.branch_id && doc?.codsed && String(doc.codsed) !== String(context.branch_id))

    const hydrateFromShipment = shipment => {
        if (!shipment) return

        if (isOtherBranch(shipment)) {
            setStockAlert(`La remisión ${shipment.document} pertenece a otra sede y no puede facturarse desde la sede asignada.`)
            return
        }

        // La remisión ya descontó inventario: no se valida stock aquí
        const nextDetails = (shipment.details || []).map(d => {
            const product = products.find(p => String(p.code) === String(d.refere))
            return {
                ...emptyDetail,
                product_id: String(product?.value ?? d.product_id ?? ''),
                refere: d.refere ?? '',
                name: product?.name ?? d.name ?? '',
                cantid: Number(d.cantid ?? 1),
                undmed: isNumeric(d.undmed) ? String(d.undmed) : String(product?.undmed?.id ?? ''),
                unit_code: product?.undmed?.code ?? (isNumeric(d.undmed) ? '' : (d.undmed ?? '')),
                unit_type: 'UNDMED',
                valund: Number(d.valund ?? 0),
                base_valven: Number(product?.valven ?? d.valund ?? 0),
                conpaq: Number(product?.conpaq ?? 1),
                poriva: Number(d.poriva ?? product?.poriva ?? 0),
                pordes: Number(d.pordes ?? 0),
                valcos: Number(d.valcos ?? product?.valcos ?? 0),
                state: Number(d.state ?? 1),
                from_shipment: true,
            }
        })

        setStockAlert('')
        setData(prev => ({
            ...prev,
            source_type: 'shipment',
            codshi: String(shipment.codmov ?? ''),
            codord: String(shipment.codord ?? prev.codord ?? ''),
            quotation_document: shipment.quotation_document ?? prev.quotation_document ?? '',
            shipment_document: shipment.document ?? '',
            lispre: String(shipment.lispre ?? prev.lispre ?? ''),
            days: Number(shipment.days ?? prev.days ?? 0),
            codcos: String(shipment.codcos ?? prev.codcos ?? ''),
            codsed: String(shipment.codsed ?? prev.codsed ?? ''),
            tipcta: String(shipment.tipcta ?? prev.tipcta ?? ''),
            tipmov: String(shipment.tipmov ?? prev.tipmov ?? ''),
            tippag: String(shipment.tippag ?? prev.tippag ?? ''),
            forpag: String(shipment.forpag ?? prev.forpag ?? ''),
            address: shipment.address ?? prev.address,
            email: shipment.email ?? prev.email,
            phone: shipment.phone ?? prev.phone,
            detail: shipment.detail ?? prev.detail,
            valrte: Number(shipment.valrte ?? 0),
            valfle: Number(shipment.valfle ?? 0),
            valseg: Number(shipment.valseg ?? 0),
            valpag: Number(shipment.valpag ?? 0),
            details: nextDetails.length ? nextDetails : prev.details,
        }))
    }

    const hydrateFromQuotation = quotation => {
        if (!quotation) return

        if (isOtherBranch(quotation)) {
            setStockAlert(`La cotización ${quotation.document} pertenece a otra sede y no puede facturarse desde la sede asignada.`)
            return
        }

        // La cotización no mueve inventario: sí se valida stock en la sede destino
        const targetBranch = String(context?.branch_id || quotation.codsed || data.codsed || '')

        const unavailable = []
        const nextDetails = (quotation.details || []).reduce((acc, d) => {
            const product = products.find(p => String(p.code) === String(d.refere))
            const available = product ? resolveStock(product.value, targetBranch) : 0

            if (!product || available <= 0) {
                unavailable.push(d.refere)
                return acc
            }

            acc.push({
                ...emptyDetail,
                product_id: String(product.value),
                refere: d.refere ?? '',
                name: product.name ?? d.name ?? '',
                cantid: Math.min(Number(d.cantid ?? 1), available),
                undmed: isNumeric(d.undmed) ? String(d.undmed) : String(product.undmed?.id ?? ''),
                unit_code: product.undmed?.code ?? '',
                unit_type: 'UNDMED',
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

        if (unavailable.length > 0) {
            setStockAlert(`Los siguientes productos no tienen existencias en la sede y no fueron agregados: ${unavailable.join(', ')}`)
        } else {
            setStockAlert('')
        }

        setData(prev => ({
            ...prev,
            source_type: 'quotation',
            codord: String(quotation.codmov ?? ''),
            codshi: '',
            quotation_document: quotation.document ?? '',
            shipment_document: '',
            lispre: String(quotation.lispre ?? prev.lispre ?? ''),
            days: Number(quotation.days ?? prev.days ?? 0),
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

    const submit = e => {
        e.preventDefault()
        if (isEdit || isFactusLocked) {
            return
        }

        if (!branchId) {
            setStockAlert('Seleccione una sede antes de guardar.')
            return
        }

        const filledDetails = data.details.filter(item => item.product_id || item.refere)
        if (filledDetails.length === 0) {
            setStockAlert('Agregue al menos un producto.')
            return
        }

        onSubmit({
            ...data,
            tipdoc: tipdoc,
            prefij: String(data.prefij || ''),
            codshi: Number(data.codshi || 0),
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
                const line = calcLine(item)

                return {
                    refere: item.refere,
                    name: item.name,
                    undmed: Number(item.undmed || 0),
                    cantid: line.qty,
                    valund: Number(item.valund || 0),
                    valnet: Number(line.taxable.toFixed(2)),
                    valdes: Number(line.discount.toFixed(2)),
                    valcos: Number(item.valcos || 0),
                    valiva: Number(line.tax.toFixed(2)),
                    poriva: Number(item.poriva || 0),
                }
            }),
            period: data.fecope ? data.fecope.slice(0, 7).replace('-', '') : data.period,
        })
    }

    return (
        <div className="relative">
        <form onSubmit={submit} className="space-y-5">
            {isFactusLocked && (
                <div className="rounded-md border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-800 space-y-1">
                    <p>Esta factura ha sido emitida y no puede ser editada. Para realizar cambios, por favor comuníquese con el administrador del sistema.</p>
                    {isNote && (
                        <div>
                            <p className="font-semibold">Nota a Factura:</p>
                            {invoice.note.map((note, i) => (
                                <p key={i}>↩️ Nota: <strong>{note.document}</strong>{note.date ? ` — ${note.date}` : ''}</p>
                            ))}
                        </div>
                    )}
                </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border rounded-md p-3">
                <div className="space-y-2">
                    <div className="font-semibold text-base">FACTURA DE VENTA</div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                    <label className="space-y-1 text-sm">
                        <span>Prefijo</span>
                        <SearchableSelect
                            placeholder="Seleccionar prefijo"
                            options={prefixOptions}
                            value={data.prefij}
                            onChange={async value => {
                                setData('prefij', value)
                                // Siempre consultar numeración al cambiar prefijo (como cotizaciones/remisiones)
                                if (value && !isEdit) {
                                    try {
                                        const result = await syncFactusRange(value)
                                        if (result && result.current) {
                                            setData(prev => ({ ...prev, number: String(result.current) }))
                                        }
                                    } catch (e) {
                                        // Opcional: mostrar error al usuario
                                    }
                                }
                            }}
                            disabled={isEdit}
                        />
                    </label>
                    <label className="space-y-1 text-sm">
                        <span>Número</span>
                        <input className="w-full border rounded-md px-2 py-1 bg-muted" value={data.number} disabled />
                    </label>
                    <label className="flex items-center justify-center h-full gap-1 text-xs select-none">
                        <div className="flex flex-col items-center justify-center w-full h-full">
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    checked={isConsumidorFinal}
                                    onCheckedChange={handleConsumidorFinal}
                                    disabled={isFactusLocked}
                                />
                                <span className="text-xs">Consumidor final</span>
                            </div>
                        </div>
                    </label>
                </div>

                <label className="space-y-1 text-sm md:col-span-1">
                    <span>Origen de documento</span>
                    <select
                        className="w-full border rounded-md px-2 py-1"
                        value={data.source_type || 'shipment'}
                        onChange={e => {
                            const sourceType = e.target.value
                            setData(prev => ({
                                ...prev,
                                source_type: sourceType,
                                codord: '',
                                codshi: '',
                                quotation_document: '',
                                shipment_document: '',
                            }))

                            if (!isEdit && data.codter) {
                                if (sourceType === 'quotation') {
                                    openPendingQuotations(data.codter)
                                } else {
                                    openPendingShipments(data.codter)
                                }
                            }
                        }}
                        disabled={isEdit}
                    >
                        <option value="shipment">Remisión</option>
                        <option value="quotation">Cotización</option>
                    </select>
                </label>

                <label className="space-y-1 text-sm md:col-span-1">
                    <span>{data.source_type === 'quotation' ? 'Cotización vinculada' : 'Remisión vinculada'}</span>
                    <div className="flex gap-2">
                        <input
                            className="w-full border rounded-md px-2 py-1 bg-muted"
                            value={data.source_type === 'quotation' ? (data.quotation_document || '') : (data.shipment_document || '')}
                            placeholder={data.source_type === 'quotation'
                                ? 'Seleccione cliente para cargar cotización pendiente'
                                : 'Seleccione cliente para cargar remisión pendiente'}
                            disabled
                        />
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                                if (data.source_type === 'quotation') {
                                    openPendingQuotations(data.codter)
                                } else {
                                    openPendingShipments(data.codter)
                                }
                            }}
                            disabled={!data.codter}
                        >
                            Buscar
                        </Button>
                    </div>
                </label>
            </div>

            {/* Cabecera */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border rounded-md p-3">
                <label className="space-y-1 text-sm">
                    <span>Fecha</span>
                    <input type="date" className="w-full border rounded-md px-2 py-1" value={data.fecope} onChange={e => setData('fecope', e.target.value)} disabled={isFactusLocked} />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Empresa</span>
                    <input className="w-full border rounded-md px-2 py-1 bg-muted" value={company?.empnom || ''} disabled />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Vendedor</span>
                    <input className="w-full border rounded-md px-2 py-1 bg-muted" value={auth?.user?.name || ''} disabled />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Días</span>
                    <input
                        type="number"
                        className="w-full border rounded-md px-2 py-1"
                        value={data.days}
                        onChange={e => setData('days', Number(e.target.value || 0))}
                        disabled={isFactusLocked || tipdoc === 'FT'}
                    />
                </label>
            </div>

            {/* Tercero */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border rounded-md p-3">
                <label className="space-y-1 text-sm md:col-span-1 flex flex-col">
                    <span>Cliente</span>
                    <div className="flex items-center gap-2">
                        <SearchableSelect
                            placeholder="Seleccionar cliente"
                            options={thirdParties}
                            value={data.codter}
                            onChange={onThirdPartyChange}
                            disabled={isFactusLocked || isConsumidorFinal}
                        />
                    </div>
                </label>
                <label className="space-y-1 text-sm">
                    <span>Teléfono</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.phone} onChange={e => setData('phone', e.target.value)} disabled={isFactusLocked || isConsumidorFinal} />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Ciudad</span>
                    <input className="w-full border rounded-md px-2 py-1 bg-muted" value={selectedThirdParty?.city || ''} disabled />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Correo</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.email} onChange={e => setData('email', e.target.value)} disabled={isFactusLocked || isConsumidorFinal} />
                </label>
                <label className="space-y-1 text-sm md:col-span-2">
                    <span>Dirección</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.address} onChange={e => setData('address', e.target.value)} disabled={isFactusLocked || isConsumidorFinal} />
                </label>
            </div>

            {/* Configuración contable */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 border rounded-md p-3">
                <label className="space-y-1 text-sm">
                    <span>Tipo cuenta</span>
                    <SearchableSelect
                        placeholder="Seleccionar tipo cuenta"
                        options={accountTypes}
                        value={data.tipcta}
                        onChange={value => setData('tipcta', value)}
                        disabled={isFactusLocked}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Tipo movimiento</span>
                    <SearchableSelect
                        placeholder="Seleccionar tipo movimiento"
                        options={movementTypes}
                        value={data.tipmov}
                        onChange={value => setData('tipmov', value)}
                        disabled={isFactusLocked}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Sede {context?.branch_id ? '(Fijo)' : ''}</span>
                    <SearchableSelect
                        placeholder="Seleccionar sede"
                        options={branches}
                        value={data.codsed}
                        onChange={onBranchChange}
                        disabled={isFactusLocked || lockedBySource || Boolean(context?.branch_id)}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Costo {context?.coscen_id ? '(Fijo)' : ''}</span>
                    <SearchableSelect
                        placeholder="Seleccionar costo"
                        options={costCenters}
                        value={data.codcos}
                        onChange={value => setData('codcos', value)}
                        disabled={isFactusLocked || Boolean(context?.coscen_id)}
                    />
                </label>

                <label className="space-y-1 text-sm">
                    <span>Lista de precio</span>
                    <SearchableSelect
                        placeholder="Precio base del producto"
                        options={priceLists}
                        value={data.lispre || ''}
                        onChange={onPriceListChange}
                        disabled={isFactusLocked || priceListLocked}
                    />
                </label>

                <label className="space-y-1 text-sm">
                    <span>Forma de pago</span>
                    <SearchableSelect
                        placeholder="Seleccionar forma de pago"
                        options={paymentForms}
                        value={data.forpag}
                        onChange={value => setData('forpag', value)}
                        disabled={isFactusLocked}
                    />
                </label>
                <label className="space-y-1 text-sm">
                    <span>Tipo de pago</span>
                    <SearchableSelect
                        placeholder="Seleccionar tipo de pago"
                        options={paymentMethod}
                        value={data.tippag}
                        onChange={value => setData('tippag', value)}
                        disabled={isFactusLocked}
                    />
                </label>
                <label className="space-y-1 text-sm md:col-span-3">
                    <span>Observación</span>
                    <input className="w-full border rounded-md px-2 py-1" value={data.detail} onChange={e => setData('detail', e.target.value)} disabled={isFactusLocked} />
                </label>
            </div>

            {/* Detalle ítems */}
            <div className="border rounded-md p-3 space-y-3">
                <div className="flex justify-between items-center">
                    <h4 className="font-medium">Detalle ítems</h4>
                    {!isFactusLocked && (
                        <Button type="button" variant="outline" onClick={addDetail} disabled={isFactusLocked}>Agregar fila</Button>
                    )}
                </div>

                {!branchId && !isFactusLocked && (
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
                    const line = calcLine(item)
                    // El producto de una fila ya cargada (p. ej. de una remisión) siempre se muestra,
                    // aunque hoy no tenga stock en la sede
                    const rowOptions = product && !availableProducts.some(p => String(p.value) === String(product.value))
                        ? [product, ...availableProducts]
                        : availableProducts

                    return (
                        <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end border rounded p-2">
                            <div className="md:col-span-3">
                                <SearchableSelect
                                    placeholder={branchId ? 'Buscar producto' : 'Seleccione una sede primero'}
                                    options={rowOptions}
                                    value={item.product_id || ''}
                                    onChange={value => selectProductInRow(index, value)}
                                    disabled={isFactusLocked || !branchId}
                                />
                            </div>
                            <input type="number" className="w-full border rounded-md px-2 py-1" value={item.cantid} onChange={e => updateDetail(index, 'cantid', Number(e.target.value || 0))} disabled={isFactusLocked} />
                            {hasUndpaq ? (
                                <select
                                    className="w-full border rounded-md px-2 py-1"
                                    value={item.unit_type || 'UNDMED'}
                                    onChange={e => changeUnitType(index, product, e.target.value)}
                                    disabled={isFactusLocked}
                                >
                                    <option value="UNDMED">{product.undmed.code || 'UNDMED'}</option>
                                    <option value="UNDPAQ">{product.undpaq.code || 'UNDPAQ'}</option>
                                </select>
                            ) : (
                                <input type="text" className="w-full border rounded-md px-2 py-1 bg-muted" value={product?.undmed?.code || item.unit_code || 'UNDMED'} disabled />
                            )}
                            <input type="number" min="0" max="100" className="w-full border rounded-md px-2 py-1 text-center" value={item.poriva} onChange={e => updateDetail(index, 'poriva', Math.min(100, Math.max(0, Number(e.target.value || 0))))} disabled={isFactusLocked} />
                            <input type="number" className="w-full md:col-span-2 border rounded-md px-2 py-1" value={item.valund} onChange={e => updateDetail(index, 'valund', Number(e.target.value || 0))} disabled={isFactusLocked} />
                            <input type="number" min="0" max="100" className="w-full border rounded-md px-2 py-1 text-center" value={item.pordes || 0} onChange={e => updateDetail(index, 'pordes', Math.min(100, Math.max(0, Number(e.target.value || 0))))} disabled={isFactusLocked} />
                            <input className="w-full md:col-span-2 border rounded-md px-2 py-1 bg-muted" disabled value={line.total.toFixed(2)} />
                            {!isFactusLocked && (
                                <Button type="button" variant="destructive" size="sm" onClick={() => removeDetail(index)} className="h-9 px-3">
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            )}
                        </div>
                    )
                })}
            </div>

            {/* Totales */}
            <div className="grid grid-cols-2 md:grid-cols-7 gap-3 text-sm border rounded-md p-3">
                <div><strong>Items:</strong> {totals.items.toFixed(2)}</div>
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
                <p className="text-xs text-muted-foreground">Retención aplicada según tipo configurado del tercero.</p>
            )}

            <div className="flex justify-end">
                <Button type="submit" disabled={processing || isEdit || isFactusLocked}>
                    {isEdit ? (isFactusLocked ? 'Factura electrónica emitida' : 'Factura no editable') : 'Crear factura'}
                </Button>
            </div>

            <LookupModal
                open={lookup.open}
                loading={lookup.loading}
                rows={lookup.rows}
                columns={lookup.config?.columns}
                onSearch={q => { lookup.setSearch(q); lookup.fetch(lookup.config, q) }}
                onClose={lookup.close}
                onSelect={row => {
                    if (data.source_type === 'quotation') {
                        hydrateFromQuotation(row)
                    } else {
                        hydrateFromShipment(row)
                    }
                    lookup.close()
                }}
            />
        </form>
        </div>
    )
}
