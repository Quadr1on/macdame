import { NextResponse } from 'next/server'
import { generateReceiptPdf } from './receipt-pdf.js'

export const receiptFields = 'order_number, razorpay_payment_id, receipt'

export async function receiptResponse({ data: order, error }) {
  if (error && error.code !== '22P02') {
    console.error('Could not load payment receipt', error)
    return NextResponse.json({ error: 'Could not load receipt' }, { status: 500 })
  }
  if (!order?.receipt) {
    return NextResponse.json({ error: 'Receipt not found' }, { status: 404 })
  }

  const pdf = await generateReceiptPdf(order)
  const orderNumber = order.order_number.replace(/[^a-zA-Z0-9_-]/g, '_')

  return new Response(pdf, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="MacDame-Receipt-${orderNumber}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
