import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await request.json()

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return NextResponse.json({ error: 'Missing verification fields' }, { status: 400 })
  }

  const admin = createAdminClient()

  const { data: order, error: orderError } = await admin
    .from('orders')
    .select(`
      id, order_number, user_id, payment_status, razorpay_payment_id,
      subtotal, shipping_fee, total_amount, receipt_delivery_address,
      order_items(product_name, variant_details, price, quantity)
    `)
    .eq('razorpay_order_id', razorpay_order_id)
    .single()

  if (orderError && orderError.code !== 'PGRST116') {
    console.error('Could not look up order for payment verification', orderError)
    return NextResponse.json({ error: 'Could not verify payment' }, { status: 500 })
  }

  if (!order || order.user_id !== user.id) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 })
  }

  const expectedSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex')

  // Constant-time compare; lengths must match first or timingSafeEqual throws.
  const given = Buffer.from(String(razorpay_signature))
  const expected = Buffer.from(expectedSignature)
  const isValid = given.length === expected.length && crypto.timingSafeEqual(given, expected)

  if (!isValid) {
    // Only a still-pending order may be marked failed, so a bad signature
    // replayed against an order that is already paid cannot undo the payment.
    await admin
      .from('orders')
      .update({ payment_status: 'failed' })
      .eq('id', order.id)
      .eq('payment_status', 'pending')
    return NextResponse.json({ error: 'Invalid payment signature' }, { status: 400 })
  }

  if (order.payment_status === 'paid') {
    if (order.razorpay_payment_id !== razorpay_payment_id) {
      return NextResponse.json({ error: 'Order already has a different payment' }, { status: 409 })
    }
    return NextResponse.json({ success: true, orderNumber: order.order_number })
  }

  // Only orders placed after receipt support was enabled have a checkout address snapshot.
  const receipt = order.receipt_delivery_address && {
    issuedAt: new Date().toISOString(),
    sellerAddress: process.env.RECEIPT_BUSINESS_ADDRESS?.replaceAll('\\n', '\n').trim() ?? '',
    deliveryAddress: order.receipt_delivery_address,
    items: order.order_items.map(({ product_name, variant_details, price, quantity }) => ({
      product_name, variant_details, price, quantity,
    })),
    subtotal: order.subtotal,
    shippingFee: order.shipping_fee,
    total: order.total_amount,
  }

  // Record payment and issue the receipt in one write. A concurrent retry must
  // never replace the receipt or set a fulfilled order back to confirmed.
  const { data: updated, error: updateError } = await admin
    .from('orders')
    .update({
      payment_status: 'paid',
      order_status: 'confirmed',
      razorpay_payment_id,
      receipt,
      receipt_delivery_address: null,
    })
    .eq('id', order.id)
    .in('payment_status', ['pending', 'failed'])
    .select('id')
    .maybeSingle()

  if (updateError) {
    console.error('Could not record verified payment', updateError)
    return NextResponse.json({ error: 'Could not record payment' }, { status: 500 })
  }

  if (!updated) {
    const { data: existing, error } = await admin
      .from('orders')
      .select('payment_status, razorpay_payment_id')
      .eq('id', order.id)
      .maybeSingle()

    if (error) {
      console.error('Could not confirm existing payment', error)
      return NextResponse.json({ error: 'Could not verify payment' }, { status: 500 })
    }
    if (existing?.payment_status !== 'paid' || existing.razorpay_payment_id !== razorpay_payment_id) {
      return NextResponse.json({ error: 'Order payment changed during verification' }, { status: 409 })
    }
  }

  return NextResponse.json({ success: true, orderNumber: order.order_number })
}
