-- A signed-in user without a workspace may create one and becomes its owner.
create or replace function public.create_my_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_ws uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 or length(p_name) > 120 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if exists (select 1 from public.workspace_members where user_id = v_uid) then
    raise exception 'already_in_workspace' using errcode = '23505';
  end if;
  insert into public.workspaces (name, owner_id) values (trim(p_name), v_uid) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values (v_ws, v_uid, 'owner', now());
  return v_ws;
end
$$;

revoke execute on function public.create_my_workspace(text) from anon, public;
grant execute on function public.create_my_workspace(text) to authenticated;
