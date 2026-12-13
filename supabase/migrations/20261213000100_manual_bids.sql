-- Refuse to reinterpret timestamps or invent historical dates on a drifted database.
do $$
declare
    datetime_type oid;
    missing_datetimes bigint;
begin
    select atttypid into datetime_type from pg_catalog.pg_attribute
    where attrelid = 'public.bids'::regclass and attname = 'datetime' and not attisdropped;
    if datetime_type is distinct from 'pg_catalog.timestamptz'::regtype::oid then
        raise exception 'Expected bids.datetime to use TIMESTAMPTZ; review the original timezone before migration';
    end if;
    select count(*) into missing_datetimes from public.bids where datetime is null;
    if missing_datetimes > 0 then
        raise exception 'Found % bids with no datetime; agree on a historical backfill before migration', missing_datetimes;
    end if;
end;
$$;
alter table public.bids
    alter column job_id drop not null,
    alter column job_url drop not null,
    alter column datetime set default now(),
    alter column datetime set not null;

create function job_bid_private.validate_bid_url(url text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
    url := nullif(regexp_replace(url, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    if url is not null and (
        length(url) > 2048
        or url ~ '[[:space:]]' or position(chr(92) in url) > 0
        or url !~* '^https?://(\[[0-9a-f:.]+\]|[^/?#@:]+)(:[0-9]{1,5})?([/?#].*)?$'
    ) then
        raise exception 'Job URL must be an HTTP or HTTPS URL without credentials' using errcode = '23514';
    end if;
    return url;
end;
$$;

create function job_bid_private.check_bid_company(company text)
returns void
language plpgsql
set search_path = ''
as $$
declare
    normalized text := job_bid_private.normalize_company(company);
begin
    if nullif(normalized, '') is null then
        raise exception 'Company is required' using errcode = '23514';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(normalized, 0));
    if job_bid_private.company_is_blacklisted(company) then
        raise exception 'The job company is blacklisted' using errcode = '23514';
    end if;
end;
$$;

create or replace function job_bid_private.prepare_bid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    caller_id uuid := auth.uid();
    original_job public.jobs%rowtype;
begin
    if tg_op = 'UPDATE' then
        if new.profile_id is not distinct from old.profile_id then
            return new;
        end if;
    elsif caller_id is not null then
        if new.user_id is distinct from caller_id then
            raise exception 'A bid must belong to its creator' using errcode = '42501';
        end if;
        new.datetime := now();
    end if;

    if job_bid_private.active_role() is distinct from 'admin' then
        perform 1 from public.user_profiles as assignment
        where assignment.user_id = new.user_id and assignment.profile_id = new.profile_id
        for key share;
        if not found then
            raise exception 'The profile must be assigned to the bid owner' using errcode = '23503';
        end if;
    end if;

    if tg_op = 'INSERT' then
        if new.job_id is not null then
            select * into original_job from public.jobs where id = new.job_id for share;
            if not found then
                raise exception 'The referenced job does not exist' using errcode = '23503';
            end if;
            new.company := original_job.company;
            new.role := original_job.role;
            new.job_description := original_job.job_description;
            new.job_url := original_job.url;
        else
            new.company := regexp_replace(new.company, '^[[:space:]]+|[[:space:]]+$', '', 'g');
            new.role := regexp_replace(new.role, '^[[:space:]]+|[[:space:]]+$', '', 'g');
            if nullif(new.role, '') is null then
                raise exception 'Role is required' using errcode = '23514';
            end if;
            new.job_url := job_bid_private.validate_bid_url(new.job_url);
        end if;

        perform job_bid_private.check_bid_company(new.company);
        if new.status_id is null then
            select id into new.status_id from public.bid_statuses where type = 'draft';
        end if;
    end if;

    return new;
end;
$$;

create or replace function job_bid_private.protect_bid_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if (new.id, new.user_id, new.datetime, new.resume_id) is distinct from
       (old.id, old.user_id, old.datetime, old.resume_id) then
        raise exception 'Bid owner, original timestamp and resume relationship are immutable'
            using errcode = '42501';
    end if;
    if new.job_id is distinct from old.job_id and new.job_id is not null then
        raise exception 'A linked job may only be explicitly detached' using errcode = '42501';
    end if;
    return new;
end;
$$;

create function job_bid_private.validate_bid_job_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.company is distinct from old.company then
        new.company := regexp_replace(new.company, '^[[:space:]]+|[[:space:]]+$', '', 'g');
        if job_bid_private.normalize_company(new.company)
           is distinct from job_bid_private.normalize_company(old.company) then
            perform job_bid_private.check_bid_company(new.company);
        end if;
    end if;
    if new.role is distinct from old.role then
        new.role := regexp_replace(new.role, '^[[:space:]]+|[[:space:]]+$', '', 'g');
        if nullif(new.role, '') is null then
            raise exception 'Role is required' using errcode = '23514';
        end if;
    end if;
    if new.job_url is distinct from old.job_url then
        new.job_url := job_bid_private.validate_bid_url(new.job_url);
    end if;
    return new;
end;
$$;

create trigger bids_validate_job_edit
before update of company, role, job_url on public.bids
for each row execute function job_bid_private.validate_bid_job_edit();

create function public.create_manual_bid(
    profile_id uuid, company text, role text, resume_content jsonb,
    job_description text default null, job_url text default null, bid_status_id integer default null
)
returns public.bids
language plpgsql
security definer
set search_path = ''
as $$
declare
    caller_id uuid := auth.uid();
    caller_role text := job_bid_private.active_role();
    new_resume_id uuid;
    new_bid public.bids;
begin
    if caller_id is null or caller_role is null or caller_role not in ('admin', 'manager') then
        raise exception 'Only an active administrator or authorized manager can create a bid'
            using errcode = '42501';
    end if;

    insert into public.resumes (content) values (resume_content) returning id into new_resume_id;
    insert into public.bids (user_id, profile_id, company, role, job_description, job_url, resume_id, status_id)
    values (caller_id, profile_id, company, role, job_description, job_url, new_resume_id, bid_status_id)
    returning * into new_bid;
    return new_bid;
end;
$$;

-- Keep the linked-job RPC for existing callers, with the same ownership and clock rules.
create or replace function public.create_bid_details(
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
    new_resume_id uuid;
    new_bid public.bids;
begin
    if caller_id is null or caller_role is null or caller_role not in ('admin', 'manager')
       or (for_user_id is not null and for_user_id <> caller_id)
       or bid_datetime is not null then
        raise exception 'A bid must belong to its creator and use the database timestamp'
            using errcode = '42501';
    end if;
    if job_id is null then
        raise exception 'Use create_manual_bid for a bid without a linked job' using errcode = '22023';
    end if;

    insert into public.resumes (content) values (resume_content) returning id into new_resume_id;
    insert into public.bids (user_id, profile_id, job_id, resume_id, status_id)
    values (caller_id, profile_id, job_id, new_resume_id, bid_status_id)
    returning * into new_bid;
    return new_bid;
end;
$$;

revoke update (user_id, datetime) on public.bids from authenticated;
grant update (company, role, job_description, job_url, job_id) on public.bids to authenticated;

revoke all on function job_bid_private.validate_bid_url(text),
    job_bid_private.check_bid_company(text), job_bid_private.validate_bid_job_edit(),
    public.create_manual_bid(uuid, text, text, jsonb, text, text, integer)
    from public, anon, authenticated, service_role;
grant execute on function public.create_manual_bid(uuid, text, text, jsonb, text, text, integer)
    to authenticated;
