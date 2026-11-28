-- GST tax bill details for an order (HSN, GST rate per line, buyer GSTIN). Amounts always come from the order.
alter table public.orders add column if not exists gst_details jsonb;
