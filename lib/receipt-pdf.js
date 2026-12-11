import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { formatCurrency, formatVariantDetails } from './order-status.js'

// PDFKit exposes its Node build through the CommonJS export condition.
const PDFDocument = createRequire(import.meta.url)('pdfkit')
const receiptFont = readFileSync(join(process.cwd(), 'lib', 'receipt-font', 'NotoSansMalayalam.ttf'))
const ink = '#30251e'
const brown = '#633f26'
const line = '#e8ded3'
const paper = '#f5eee6'
const paidDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
})

export async function generateReceiptPdf({ order_number: orderNumber, razorpay_payment_id: paymentId, receipt }) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 46,
    info: {
      Title: `MacDame receipt ${orderNumber}`,
      Author: 'MacDame',
      CreationDate: new Date(receipt.issuedAt),
    },
  })

  const chunks = []
  const pdf = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  const { deliveryAddress: address } = receipt
  const deliveryLines = [
    address.full_name,
    address.address_line1,
    address.address_line2,
    [address.city, address.state, address.pincode].filter(Boolean).join(', '),
  ].filter(Boolean)

  doc.registerFont('Receipt', receiptFont)
  doc.font('Times-Bold').fontSize(30).fillColor(brown).text('MacDame')
  doc.font('Receipt').fontSize(10).fillColor(ink)
  if (receipt.sellerAddress) doc.text(receipt.sellerAddress)
  doc.moveDown(1.75)

  doc.font('Helvetica-Bold').fontSize(18).fillColor(ink).text('Payment receipt')
  doc.moveDown(0.5).font('Receipt').fontSize(10)
  doc.text(`Order ${orderNumber}`)
  doc.text(`Paid on ${paidDate.format(new Date(receipt.issuedAt))} via Razorpay`)
  if (paymentId) doc.text(`Payment reference ${paymentId}`)
  doc.moveDown()

  doc.font('Helvetica-Bold').fontSize(10).text('Delivery address')
  doc.font('Receipt').text(deliveryLines.join('\n'))
  doc.moveDown(1.5)

  const itemRows = receipt.items.map((item) => {
    const product = [item.product_name, formatVariantDetails(item.variant_details)].filter(Boolean).join('\n')
    return [product, item.quantity, formatCurrency(item.price), formatCurrency(item.price * item.quantity)]
  })

  const tableStyle = { padding: [8, 9], border: [0, 0, 1, 0], borderColor: line, textColor: ink }
  const right = { align: 'right' }
  doc.table({
    defaultStyle: tableStyle,
    columnStyles: ['*', { width: 46, ...right }, { width: 100, ...right }, { width: 100, ...right }],
    rowStyles: (index) => index === 0 ? { backgroundColor: paper } : {},
    data: [['Item', 'Qty', 'Unit price', 'Amount'], ...itemRows],
  })
  doc.moveDown()

  // Keep the three totals together when the item table fills a page.
  if (doc.y + 118 > doc.page.height - doc.page.margins.bottom) doc.addPage()
  doc.table({
    defaultStyle: tableStyle,
    columnStyles: ['*', { width: 100, ...right }],
    rowStyles: (index) => index === 2 ? { backgroundColor: paper } : {},
    data: [
      ['Subtotal', formatCurrency(receipt.subtotal)],
      ['Shipping', formatCurrency(receipt.shippingFee)],
      ['Total paid', formatCurrency(receipt.total)],
    ],
  })
  doc.end()

  return pdf
}
