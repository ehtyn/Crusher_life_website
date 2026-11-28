-- Acrium stores the FIRST create_order result under an idempotency key (a 409
-- insufficient_stock included). Key = '<order id>:<acrium_key_attempt>'. Network/timeout
-- retries reuse the same attempt; only a definitive stock rejection bumps it.
alter table public.orders add column acrium_key_attempt integer not null default 1 check (acrium_key_attempt >= 1);
-- 'config' = a configuration problem (e.g. Acrium key lacks Allow writes) shown as such in admin and /api/health.
alter table public.orders add column attention_kind text check (attention_kind in ('freight_quote', 'acrium_retry', 'config', 'refund_failed', 'cancel_failed', 'other'));
