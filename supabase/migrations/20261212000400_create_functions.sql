create function job_bid_private.active_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select r.name
    from public.users as u
    join public.roles as r on r.id = u.role_id
    where u.id = (select auth.uid()) and u.status = 'active'
$$;

create function job_bid_private.assigned_profile_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
    select assignment.profile_id
    from public.user_profiles as assignment
    where assignment.user_id = (select auth.uid())
      and (select job_bid_private.active_role()) in ('manager', 'bidder')
$$;

create function job_bid_private.company_is_blacklisted(company_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
    select exists (
        select 1 from public.blacklist_companies as company
        where job_bid_private.normalize_company(company.name) =
              job_bid_private.normalize_company(company_name)
    )
$$;

create function public.is_company_blacklisted(company_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if job_bid_private.active_role() is null or
       job_bid_private.active_role() not in ('admin', 'manager', 'bidder') then
        raise exception 'An active application role is required' using errcode = '42501';
    end if;

    return job_bid_private.company_is_blacklisted(company_name);
end;
$$;

create function job_bid_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := statement_timestamp();
    return new;
end;
$$;

create function job_bid_private.sync_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE' then
        if new.email is not distinct from old.email then
            return new;
        end if;
    end if;

    if nullif(btrim(new.email), '') is null then
        raise exception 'Job Bid accounts require an email address' using errcode = '23514';
    end if;

    insert into public.users (id, name, email, role_id)
    values (
        new.id,
        coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
        new.email,
        (select id from public.roles where name = 'bidder')
    )
    on conflict (id) do update set email = excluded.email;

    return new;
end;
$$;

create function job_bid_private.protect_user_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user = 'authenticated'
       and (new.role_id, new.status) is distinct from (old.role_id, old.status)
       and (
           job_bid_private.active_role() is distinct from 'admin'
           or old.id = (select auth.uid())
       ) then
        raise exception 'Only an administrator can change another user''s role or status'
            using errcode = '42501';
    end if;

    return new;
end;
$$;

create function job_bid_private.protect_required_lookup()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'DELETE' then
        raise exception 'This lookup entry is required by the application' using errcode = '23514';
    end if;

    if new is distinct from old then
        raise exception 'This lookup entry is required by the application' using errcode = '23514';
    end if;

    return new;
end;
$$;

create function job_bid_private.lock_blacklist_company()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    -- A bid and a blacklist write for the same normalized name take the same lock.
    perform pg_advisory_xact_lock(hashtextextended(job_bid_private.normalize_company(new.name), 0));
    return new;
end;
$$;

create function job_bid_private.protect_bid_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if (new.id, new.job_id, new.resume_id, new.company, new.role, new.job_description, new.job_url)
       is distinct from
       (old.id, old.job_id, old.resume_id, old.company, old.role, old.job_description, old.job_url) then
        raise exception 'Bid identity, job snapshot and resume association are immutable'
            using errcode = '23514';
    end if;

    if current_user = 'authenticated'
       and (new.user_id, new.profile_id, new.datetime)
           is distinct from (old.user_id, old.profile_id, old.datetime)
       and job_bid_private.active_role() is distinct from 'admin' then
        raise exception 'Only an administrator can change bid ownership or datetime'
            using errcode = '42501';
    end if;

    return new;
end;
$$;

create function job_bid_private.prepare_bid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    original_job public.jobs%rowtype;
begin
    if tg_op = 'UPDATE' then
        if (new.user_id, new.profile_id) is not distinct from (old.user_id, old.profile_id) then
            return new;
        end if;
    end if;

    perform 1 from public.user_profiles as assignment
    where assignment.user_id = new.user_id and assignment.profile_id = new.profile_id
    for key share;
    if not found then
        raise exception 'The profile must be assigned to the bid owner' using errcode = '23503';
    end if;

    if tg_op = 'INSERT' then
        select * into original_job from public.jobs where id = new.job_id for share;
        if not found then
            raise exception 'The referenced job does not exist' using errcode = '23503';
        end if;

        perform pg_advisory_xact_lock(hashtextextended(
            job_bid_private.normalize_company(original_job.company), 0
        ));
        if job_bid_private.company_is_blacklisted(original_job.company) then
            raise exception 'The job company is blacklisted' using errcode = '23514';
        end if;

        new.company := original_job.company;
        new.role := original_job.role;
        new.job_description := original_job.job_description;
        new.job_url := original_job.url;
        if new.status_id is null then
            select id into new.status_id from public.bid_statuses where type = 'draft';
        end if;
    end if;

    return new;
end;
$$;

create function job_bid_private.remove_bid_resume()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    delete from public.resumes where id = old.resume_id;
    return old;
end;
$$;

create function job_bid_private.require_resume_bid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if exists (select 1 from public.resumes where id = new.id)
       and not exists (select 1 from public.bids where resume_id = new.id) then
        raise exception 'A resume must be associated with a bid before commit' using errcode = '23514';
    end if;

    return null;
end;
$$;

create function public.create_bid(
    profile_id uuid,
    job_id uuid,
    resume_content jsonb,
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
       or caller_role not in ('admin', 'bidder')
       or (caller_role = 'bidder' and target_user <> caller_id) then
        raise exception 'Only an active admin or authorized bidder can create a bid'
            using errcode = '42501';
    end if;

    insert into public.resumes (content) values (resume_content)
    returning id into new_resume_id;
    insert into public.bids (user_id, profile_id, job_id, resume_id)
    values (target_user, profile_id, job_id, new_resume_id)
    returning * into new_bid;

    return new_bid;
end;
$$;

revoke all on function public.create_bid(uuid, uuid, jsonb, uuid),
    public.is_company_blacklisted(text) from public, anon, authenticated, service_role;
revoke all on all functions in schema job_bid_private
    from public, anon, authenticated, service_role;
