-- Existing orders have no checkout snapshot and are ineligible for receipts.
-- These fields follow the existing orders RLS policies.
alter table public.orders
  add column receipt_delivery_address jsonb,
  add column receipt jsonb;
