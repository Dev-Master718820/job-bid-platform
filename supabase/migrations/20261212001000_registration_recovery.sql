-- Operations for a trusted database operator. Application roles have no execution grants.
create function job_bid_private.repair_application_user(target_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
    identity auth.users%rowtype;
begin
    select * into identity from auth.users as u
    where u.id = target_id and u.deleted_at is null and not u.is_anonymous
    for share;

    if not found or nullif(btrim(identity.email), '') is null then
        raise exception 'Select an existing email-backed Auth user' using errcode = '22023';
    end if;

    if exists (select 1 from public.users as u where u.id = target_id) then
        return false;
    end if;

    if exists (
        select 1 from public.users as u
        where lower(btrim(u.email)) = lower(btrim(identity.email))
          and u.id <> target_id
    ) then
        raise exception 'Application email belongs to a different Auth UUID' using errcode = '23505';
    end if;

    insert into public.users (id, name, email, role_id)
    values (
        identity.id,
        coalesce(nullif(btrim(identity.raw_user_meta_data ->> 'name'), ''), split_part(identity.email, '@', 1)),
        identity.email,
        (select id from public.roles where name = 'bidder')
    )
    on conflict (id) do nothing;

    return found;
end;
$$;

create function job_bid_private.adopt_existing_first_admin(target_id uuid, expected_email text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    identity auth.users%rowtype;
    reservation job_bid_private.admin_bootstrap%rowtype;
    administrator_role integer;
begin
    -- Use the same lock order as the Auth trigger: identity first, bootstrap row second.
    select * into identity from auth.users as u
    where u.id = target_id and u.deleted_at is null and not u.is_anonymous
    for share;

    if not found or nullif(btrim(expected_email), '') is null
       or lower(btrim(identity.email)) is distinct from lower(btrim(expected_email))
       or identity.email_confirmed_at is null then
        raise exception 'Select the confirmed Auth UUID and its matching email' using errcode = '22023';
    end if;

    select * into strict reservation
    from job_bid_private.admin_bootstrap where singleton for update;
    select id into strict administrator_role from public.roles where name = 'admin';

    if reservation.completed or exists (
        select 1 from public.users as u where u.role_id = administrator_role
    ) then
        raise exception 'Administrator bootstrap is already complete' using errcode = '23514';
    end if;
    if reservation.reserved_until > now() then
        raise exception 'Administrator bootstrap already has a live reservation' using errcode = '23514';
    end if;

    perform job_bid_private.repair_application_user(target_id);

    update public.users as u set role_id = administrator_role
    where u.id = target_id and u.email = identity.email and u.status = 'active';

    if not found then
        raise exception 'The application account must be active with the matching Auth email' using errcode = '23514';
    end if;

    update job_bid_private.admin_bootstrap
    set completed = true, reserved_id = null, reserved_email = null, reserved_until = null
    where singleton;

    return target_id;
end;
$$;

revoke all on function job_bid_private.repair_application_user(uuid),
    job_bid_private.adopt_existing_first_admin(uuid, text)
    from public, anon, authenticated, service_role;
