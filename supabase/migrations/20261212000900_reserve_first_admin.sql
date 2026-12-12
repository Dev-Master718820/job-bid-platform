alter table job_bid_private.admin_bootstrap
add column reserved_id uuid,
add column reserved_email text,
add column reserved_until timestamptz,
add constraint admin_bootstrap_reservation_complete check (
    (reserved_id is null and reserved_email is null and reserved_until is null)
    or (not completed and reserved_id is not null and reserved_email is not null and reserved_until is not null)
);

create function public.reserve_first_admin(email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    reservation job_bid_private.admin_bootstrap;
    target_email text := lower(btrim(email));
    target_id uuid;
begin
    if nullif(target_email, '') is null or length(target_email) > 254 then
        raise exception 'A valid bootstrap email is required' using errcode = '22023';
    end if;

    select * into strict reservation
    from job_bid_private.admin_bootstrap where singleton for update;

    if reservation.completed then
        raise exception 'Administrator bootstrap is already complete' using errcode = '23514';
    end if;
    if reservation.reserved_until > now() then
        if reservation.reserved_email = target_email then
            return reservation.reserved_id;
        end if;
        raise exception 'Administrator bootstrap is already reserved' using errcode = '23514';
    end if;

    target_id := gen_random_uuid();
    update job_bid_private.admin_bootstrap
    set reserved_id = target_id, reserved_email = target_email, reserved_until = now() + interval '10 minutes'
    where singleton;
    return target_id;
end;
$$;

revoke all on function public.reserve_first_admin(text) from public, anon, authenticated, service_role;
grant execute on function public.reserve_first_admin(text) to service_role;

create or replace function job_bid_private.sync_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    reservation job_bid_private.admin_bootstrap;
    assigned_role text := 'bidder';
begin
    if tg_op = 'UPDATE' then
        if new.email is not distinct from old.email then
            return new;
        end if;
    end if;

    if nullif(btrim(new.email), '') is null then
        raise exception 'Job Bid accounts require an email address' using errcode = '23514';
    end if;

    if not exists (select 1 from public.users where id = new.id) then
        select * into reservation
        from job_bid_private.admin_bootstrap where singleton and not completed for update;

        if found then
            -- GoTrue's Auth Admin API accepts a preselected UUID. Public signup generates its own UUID.
            if tg_op <> 'INSERT' or reservation.reserved_id is distinct from new.id
               or reservation.reserved_email is distinct from lower(btrim(new.email))
               or reservation.reserved_until <= now() then
                raise exception 'Registration is closed pending trusted administrator setup'
                    using errcode = '42501';
            end if;

            assigned_role := 'admin';
            update job_bid_private.admin_bootstrap
            set completed = true, reserved_id = null, reserved_email = null, reserved_until = null
            where singleton;
        end if;
    end if;

    insert into public.users (id, name, email, role_id)
    values (
        new.id,
        coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
        new.email,
        (select id from public.roles where name = assigned_role)
    )
    on conflict (id) do update set email = excluded.email;

    return new;
end;
$$;
