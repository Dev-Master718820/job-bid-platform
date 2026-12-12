create table job_bid_private.admin_bootstrap (
    singleton boolean primary key default true check (singleton),
    completed boolean not null
);
revoke all on job_bid_private.admin_bootstrap from public, anon, authenticated, service_role;

insert into job_bid_private.admin_bootstrap (completed)
select exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where r.name = 'admin'
);

create or replace function job_bid_private.sync_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    bootstrap_completed boolean;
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
        select completed into strict bootstrap_completed
        from job_bid_private.admin_bootstrap where singleton for update;

        if not bootstrap_completed then
            if new.raw_app_meta_data -> 'job_bid_bootstrap' is distinct from 'true'::jsonb
               or new.email_confirmed_at is null then
                raise exception 'Registration is closed pending trusted administrator setup'
                    using errcode = '42501';
            end if;

            assigned_role := 'admin';
            update job_bid_private.admin_bootstrap set completed = true where singleton;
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

create function job_bid_private.protect_last_active_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    administrator_role integer;
begin
    select id into strict administrator_role from public.roles where name = 'admin';
    if old.role_id = administrator_role and old.status = 'active' then
        if tg_op = 'UPDATE' then
            if new.role_id = administrator_role and new.status = 'active' then
                return new;
            end if;
        end if;

        -- Updating the singleton serializes competing removals, including higher isolation levels.
        update job_bid_private.admin_bootstrap set completed = completed where singleton;
        if not exists (
            select 1 from public.users
            where role_id = administrator_role and status = 'active' and id <> old.id
        ) then
            raise exception 'At least one active administrator must remain' using errcode = '23514';
        end if;
    end if;

    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

create trigger users_protect_last_admin
before update of role_id, status or delete on public.users
for each row execute function job_bid_private.protect_last_active_admin();

create function public.current_account()
returns table (id uuid, name text, email text, role text, status text)
language sql
stable
security definer
set search_path = ''
as $$
    select u.id, u.name, u.email, r.name, u.status
    from public.users u join public.roles r on r.id = u.role_id
    where u.id = (select auth.uid()) and u.status = 'active'
      and r.name in ('admin', 'manager', 'bidder')
$$;

create function public.create_profile(profile_data jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
    caller_role text := job_bid_private.active_role();
    fields public.profiles;
    created_profile public.profiles;
begin
    if caller_role is null or caller_role not in ('admin', 'manager') then
        raise exception 'Only active administrators and managers can create profiles'
            using errcode = '42501';
    end if;
    fields := jsonb_populate_record(null::public.profiles, profile_data);
    insert into public.profiles (
        name, address, email_address, phone_number, experience, education, certification, main_skills
    ) values (
        fields.name, fields.address, fields.email_address, fields.phone_number,
        coalesce(fields.experience, '[]'), coalesce(fields.education, '[]'),
        coalesce(fields.certification, '[]'), coalesce(fields.main_skills, '{}')
    ) returning * into created_profile;

    if caller_role = 'manager' then
        insert into public.user_profiles (user_id, profile_id) values (auth.uid(), created_profile.id);
    end if;
    return created_profile;
end;
$$;

create function public.delete_profile(profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    caller_id uuid := auth.uid();
    caller_role text := job_bid_private.active_role();
    target_profile uuid := profile_id;
begin
    if caller_role is null or caller_role not in ('admin', 'manager') then
        raise exception 'Only active administrators and managers can delete profiles'
            using errcode = '42501';
    end if;
    if caller_role = 'manager' and not exists (
        select 1 from public.user_profiles a where a.user_id = caller_id and a.profile_id = target_profile
    ) then
        raise exception 'Profile not found' using errcode = 'P0002';
    end if;

    -- New references must wait on this row lock while deletion checks run.
    perform 1 from public.profiles p where p.id = target_profile for update;
    if not found then
        raise exception 'Profile not found' using errcode = 'P0002';
    end if;

    if caller_role = 'manager' then
        perform 1 from public.user_profiles a
        where a.user_id = caller_id and a.profile_id = target_profile for update;
        if not found then
            raise exception 'Profile not found' using errcode = 'P0002';
        end if;
        if exists (
            select 1 from public.user_profiles a where a.profile_id = target_profile and a.user_id <> caller_id
        ) then
            raise exception 'A shared profile can only be deleted by an administrator after assignments are removed'
                using errcode = '23503';
        end if;

        delete from public.user_profiles a where a.user_id = caller_id and a.profile_id = target_profile;
    end if;
    if exists (select 1 from public.bids b where b.profile_id = target_profile) then
        raise exception 'The profile is referenced by historical bids' using errcode = '23503';
    end if;
    if exists (select 1 from public.user_profiles a where a.profile_id = target_profile) then
        raise exception 'Remove the profile assignments before deleting it' using errcode = '23503';
    end if;
    delete from public.profiles p where p.id = target_profile;
end;
$$;

create function public.create_bid_details(
    profile_id uuid, job_id uuid, resume_content jsonb,
    bid_datetime timestamptz default null, bid_status_id integer default null,
    for_user_id uuid default null
)
returns public.bids
language plpgsql
security definer
set search_path = ''
as $$
declare
    caller_id uuid := auth.uid();
    caller_role text := job_bid_private.active_role();
    target_user uuid := coalesce(for_user_id, caller_id);
    new_resume_id uuid;
    new_bid public.bids;
begin
    if caller_id is null or caller_role is null
       or caller_role not in ('admin', 'manager')
       or (caller_role = 'manager' and target_user <> caller_id) then
        raise exception 'Only an active administrator or authorized manager can create a bid'
            using errcode = '42501';
    end if;

    insert into public.resumes (content) values (resume_content) returning id into new_resume_id;
    insert into public.bids (user_id, profile_id, job_id, resume_id, datetime, status_id)
    values (target_user, profile_id, job_id, new_resume_id, coalesce(bid_datetime, now()), bid_status_id)
    returning * into new_bid;
    return new_bid;
end;
$$;

create or replace function public.create_bid(
    profile_id uuid, job_id uuid, resume_content jsonb, for_user_id uuid default null
)
returns public.bids
language sql
set search_path = ''
as $$
    select public.create_bid_details(profile_id, job_id, resume_content, for_user_id => for_user_id)
$$;

create or replace function job_bid_private.protect_bid_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    caller_role text;
begin
    if (new.id, new.job_id, new.resume_id, new.company, new.role, new.job_description, new.job_url)
       is distinct from
       (old.id, old.job_id, old.resume_id, old.company, old.role, old.job_description, old.job_url) then
        raise exception 'Bid identity, job snapshot and resume association are immutable'
            using errcode = '23514';
    end if;

    if current_user = 'authenticated' then
        caller_role := job_bid_private.active_role();
        if new.user_id is distinct from old.user_id and caller_role is distinct from 'admin' then
            raise exception 'Only an administrator can change bid ownership' using errcode = '42501';
        end if;
    end if;

    return new;
end;
$$;

create function public.bid_owner_names(bid_ids uuid[])
returns table (bid_id uuid, owner_name text)
language sql
stable
security definer
set search_path = ''
as $$
    select b.id, u.name
    from public.bids b join public.users u on u.id = b.user_id
    where cardinality(bid_ids) <= 100 and b.id = any(bid_ids)
      and (
          (select job_bid_private.active_role()) = 'admin'
          or b.profile_id in (select job_bid_private.assigned_profile_ids())
      )
$$;

drop policy bids_read_assigned on public.bids;
drop policy bids_bidder_update on public.bids;

create policy bids_read_assigned on public.bids
for select to authenticated
using (profile_id in (select job_bid_private.assigned_profile_ids()));

create policy bids_manager_update on public.bids
for update to authenticated
using (
    (select job_bid_private.active_role()) = 'manager'
    and profile_id in (select job_bid_private.assigned_profile_ids())
);

create policy bids_manager_delete on public.bids
for delete to authenticated
using (
    (select job_bid_private.active_role()) = 'manager'
    and profile_id in (select job_bid_private.assigned_profile_ids())
);

create policy profiles_manager_update on public.profiles
for update to authenticated
using (
    (select job_bid_private.active_role()) = 'manager'
    and id in (select job_bid_private.assigned_profile_ids())
);

revoke all on function job_bid_private.protect_last_active_admin()
    from public, anon, authenticated, service_role;
revoke all on function public.current_account(), public.create_profile(jsonb), public.delete_profile(uuid),
    public.create_bid_details(uuid, uuid, jsonb, timestamptz, integer, uuid), public.bid_owner_names(uuid[])
    from public, anon, authenticated, service_role;
grant execute on function public.current_account(), public.create_profile(jsonb), public.delete_profile(uuid),
    public.create_bid_details(uuid, uuid, jsonb, timestamptz, integer, uuid), public.bid_owner_names(uuid[])
    to authenticated;
