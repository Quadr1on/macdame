import { requireAdminApi } from '@/lib/admin-auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { receiptFields, receiptResponse } from '@/lib/receipt-response'

export const runtime = 'nodejs'

export async function GET(_request, { params }) {
  const guard = await requireAdminApi('orders.view')
  if (guard.response) return guard.response

  const { id } = await params
  const result = await createAdminClient()
    .from('orders')
    .select(receiptFields)
    .eq('id', id)
    .maybeSingle()

  return receiptResponse(result)
}
