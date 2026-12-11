import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { receiptFields, receiptResponse } from '@/lib/receipt-response'

export const runtime = 'nodejs'

export async function GET(_request, { params }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { orderNumber } = await params
  const result = await supabase
    .from('orders')
    .select(receiptFields)
    .eq('order_number', orderNumber)
    .eq('user_id', user.id)
    .maybeSingle()

  return receiptResponse(result)
}
