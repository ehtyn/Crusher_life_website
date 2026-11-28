-- Supabase Storage buckets. Skipped on plain Postgres (local tests), where the
-- `storage` schema does not exist.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    -- Product photos: public read (they are product shots), writes via the service key only.
    insert into storage.buckets (id, name, public)
      values ('product-photos', 'product-photos', true)
      on conflict (id) do nothing;
    -- Engineering intake files: private, written and read via the service key only.
    insert into storage.buckets (id, name, public)
      values ('inquiry-files', 'inquiry-files', false)
      on conflict (id) do nothing;
  end if;
end
$$;
