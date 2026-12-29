import { useMemo } from 'react'
import { router } from '@inertiajs/react'
import AppLayout from '@/Layouts/AppLayout'
import DataTable from '@/components/Data/DataTable'
import FormModal from '@/components/Data/FormModal'
import TopActions from '@/components/navigation/TopActions'
import Breadcrumbs from '@/components/navigation/Breadcrumbs'
import SearchInput from '@/components/navigation/SearchInput'
import ActionButtons from '@/components/security/ActionButton'
import BulkActions from '@/components/security/BulkActions'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import OrderForm from './OrderForm'
import useCrudActions from '@/hooks/useActions'
import useOptimisticRows from '@/hooks/useOptimisticRows'
import { getStoredComputerIdentifier } from '@/services/printClient'

export default function Index({ quotations, filters }) {
    const routingModule = 'cotizaciones'
    const permissionModule = 'ventas.cotizaciones'
    const {
        data,
        open,
        setOpen,
        editing,
        selectedIds,
        handleSearch,
        setSelectedIds,
        handleOpenCreate,
        handleOpenEdit,
        handleSave,
        handleToggle,
        handleDelete,
        handleForceDelete,
        handlePrint,
        handleRestore,
        handleRowSelect,
        handleBulkDelete,
        handleBulkRestore,
        handleBulkToggle,
    } = useCrudActions({
        module: routingModule,
        permissionModule,
        filters,
        documentType: 'sales_order',

        extraRoutes: {
            print: row => {
                const computerIdentifier = getStoredComputerIdentifier()
                const url = route('cotizaciones.print', {
                    id: row.codmov,
                })
                return computerIdentifier
                    ? `${url}?computer_identifier=${encodeURIComponent(computerIdentifier)}`
                    : url
            }
        },
    })

    const tableData = useMemo(() => ({
        rows: quotations?.data ?? [],
        meta: quotations?.meta ?? null,
        links: quotations?.links ?? null,
    }), [quotations])

    const {
        rows,
        optimisticToggle,
        optimisticDelete,
        optimisticRestore,
        optimisticBulkDelete,
    } = useOptimisticRows(tableData.rows)

    const onToggle = row => {
        optimisticToggle(row)
        handleToggle(row)
    }

    const onDelete = row => {
        optimisticDelete(row)
        handleDelete(row)
    }

    const onRestore = row => {
        optimisticRestore(row)
        handleRestore(row)
    }

    const onBulkDelete = ids => {
        optimisticBulkDelete(ids)
        handleBulkDelete(ids)
    }

    const selectedRow = useMemo(() => {
        if (selectedIds.length !== 1) {
            return null
        }

        return rows.find(
            r => r.codmov === selectedIds[0]
        ) || null

    }, [selectedIds, rows])

    const handleSelectAll = () => {
        setSelectedIds(prev =>
            prev.length === rows.length
                ? []
                : rows.map(r => r.codmov)
        )
    }

    const columns = useMemo(() => ([
        {
            key: 'document',
            label: 'Documento',
        },
        {
            key: 'date',
            label: 'Fecha',
        },
        {
            key: 'third_party',
            label: 'Tercero',
        },
        {
            key: 'canite',
            label: 'Ítems',
        },
        {
            key: 'subtotal',
            label: 'Subtotal',
            render: row =>
                Number(row.subtotal || 0).toFixed(2),
        },
        {
            key: 'tax',
            label: 'Impuesto',
            render: row =>
                Number(row.tax || 0).toFixed(2),
        },
        {
            key: 'retention',
            label: 'Retención',
            render: row =>
                Number(row.retention || 0).toFixed(2),
        },
        {
            key: 'total',
            label: 'Total',
            render: row =>
                Number(row.total || 0).toFixed(2),
        },
        {
            key: 'payable',
            label: 'Valor a pagar',
            render: row =>
                Number(row.payable || 0).toFixed(2),
        },
        {
            key: 'state',
            label: 'Estado',
            render: row => {
                if (row.deleted_at) {
                    return (
                        <Badge variant="destructive">
                            Eliminado
                        </Badge>
                    )
                }

                if (row.state === 1) {
                    return (
                        <Badge variant="success">
                            Activa
                        </Badge>
                    )
                }

                if ( row.state === 0 && row.linked_invoices && row.linked_invoices.length > 0){
                    return (
                        <Badge variant="secondary">
                            Facturada
                        </Badge>
                    )
                }

                if ( row.state === 0 && row.linked_shipments && row.linked_shipments.length > 0){
                    return (
                        <Badge variant="warning">
                            Remisionada
                        </Badge>
                    )
                }

                return (
                    <Badge variant="secondary">
                        Pendiente
                    </Badge>
                )
            },
        },
    ]), [])

    return (
        <AppLayout title="Cotizaciones de Venta">
            <Card>
                <CardHeader>
                    <TopActions
                        left={
                            <Breadcrumbs
                                items={[
                                    {
                                        label: 'Ventas',
                                        href: '/ventas',
                                    },
                                    {
                                        label: 'Cotizaciones',
                                    },
                                ]}
                            />
                        }
                        center={
                            <SearchInput
                                value={data.search}
                                onChange={handleSearch}
                                placeholder="Buscar cotizaciones..."
                            />
                        }
                        right={
                            <>
                                {selectedRow && (
                                    <ActionButtons
                                        module={permissionModule}
                                        row={selectedRow}
                                        onEdit={handleOpenEdit}
                                        onToggle={onToggle}
                                        onDelete={onDelete}
                                        onRestore={onRestore}
                                        onForceDelete={handleForceDelete}
                                        onPrint={handlePrint}
                                        iconOnly
                                    />
                                )}

                                {selectedIds.length > 1 && (
                                    <BulkActions
                                        module={permissionModule}
                                        selectedIds={selectedIds}
                                        onDelete={onBulkDelete}
                                        onRestore={handleBulkRestore}
                                        onToggle={handleBulkToggle}
                                    />
                                )}

                                <ActionButtons
                                    module={permissionModule}
                                    onCreate={handleOpenCreate}
                                    iconOnly
                                />
                            </>
                        }
                    />
                </CardHeader>

                <CardContent>
                    <DataTable
                        data={rows}
                        columns={columns}
                        rowKey="codmov"
                        selectedIds={selectedIds}
                        onRowClick={handleRowSelect}
                        onSelectAll={handleSelectAll}
                        selectable
                        pagination={tableData.meta}
                        links={tableData.links}
                        onPageChange={url =>
                            router.visit(url, {
                                preserveScroll: true,
                                preserveState: true,
                            })
                        }
                    />
                </CardContent>
            </Card>

            <FormModal
                open={open}
                onOpenChange={setOpen}
                title={editing ? 'Editar cotización' : 'Nueva cotización'}
                contentClassName="max-w-7xl w-[95vw] max-h-[90vh] overflow-y-auto"
            >
                <OrderForm
                    order={editing}
                    onSubmit={formData =>
                        handleSave(
                            editing,
                            formData,
                            {
                                print: true,
                            }
                        )
                    }
                />
            </FormModal>
        </AppLayout>
    )
}

