import InvoiceForm from '../SalesInvoice/InvoiceForm'

export default function CajaInvoiceForm(props) {
  const isFactusLocked = Boolean(props.invoice?.datafactus?.status === 'OK');
  return <InvoiceForm {...props} tipdoc="FT" isFactusLocked={isFactusLocked} />
}

