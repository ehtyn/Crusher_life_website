-- Security review fixes.
-- 1. Workspace owners may rename their workspace and set its default region, but only
--    admins change tax_exempt or owner_id.
create or replace function public.guard_workspace_update() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and (new.tax_exempt is distinct from old.tax_exempt or new.owner_id is distinct from old.owner_id) then
    raise exception 'only admins can change tax exemption or ownership' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger workspaces_guard before update on public.workspaces
  for each row execute function public.guard_workspace_update();

-- 2. Users may change their name, not their email (email is the invite check and the
--    receipt address). Admin flag was already guarded.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.is_admin is distinct from old.is_admin then
      raise exception 'only admins can change is_admin' using errcode = '42501';
    end if;
    if new.email is distinct from old.email or new.id is distinct from old.id then
      raise exception 'email cannot be changed here' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

-- 3. accept_invite checks the identity provider's email, not the editable profile copy.
create or replace function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_member public.workspace_members;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  select email into v_email from auth.users where id = v_uid;
  select * into v_member from public.workspace_members
    where invite_token = p_token and accepted_at is null for update;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  if v_email is null or lower(v_member.invited_email) <> lower(v_email) then
    raise exception 'invite_email_mismatch' using errcode = '42501';
  end if;
  if exists (select 1 from public.workspace_members where user_id = v_uid) then
    raise exception 'already_in_workspace' using errcode = '23505';
  end if;
  update public.workspace_members
    set user_id = v_uid, accepted_at = now(), invite_token = null
    where id = v_member.id;
  return v_member.workspace_id;
end
$$;

-- 4. Pin search_path (with pg_temp last) on every security definer function.
alter function public.is_admin() set search_path = public, pg_temp;
alter function public.my_workspace_id() set search_path = public, pg_temp;
alter function public.is_workspace_member(uuid) set search_path = public, pg_temp;
alter function public.is_workspace_owner(uuid) set search_path = public, pg_temp;
alter function public.my_discount_rules() set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.create_my_workspace(text) set search_path = public, pg_temp;
