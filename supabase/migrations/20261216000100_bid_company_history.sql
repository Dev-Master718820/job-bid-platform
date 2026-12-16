create index bids_profile_company_history_idx
    on public.bids (profile_id, job_bid_private.normalize_company(company), datetime desc, id);

create function public.bid_company_history(target_profile uuid, target_company text)
returns table (id uuid, datetime timestamptz, role text, status_type text, job_url text)
language sql
stable
security invoker
set search_path = ''
as $$
    select b.id, b.datetime, b.role, s.type, b.job_url
    from public.bids b
    join public.bid_statuses s on s.id = b.status_id
    where b.profile_id = target_profile
      and job_bid_private.normalize_company(b.company) = job_bid_private.normalize_company(target_company)
$$;

-- Keep the existing manual bid entry point for callers that do not request a history check.
create function public.create_manual_bid_with_history(
    profile_id uuid, company text, role text, resume_content jsonb,
    allow_duplicate boolean, job_description text default null, job_url text default null,
    bid_status_id integer default null
)
returns public.bids
language plpgsql
security invoker
set search_path = ''
as $$
declare
    caller_role text := job_bid_private.active_role();
begin
    if caller_role is null or caller_role not in ('admin', 'manager') then
        raise exception 'Only an active administrator or authorized manager can create a bid'
            using errcode = '42501';
    end if;

    -- The bid insert already takes this company lock during its blacklist check.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        job_bid_private.normalize_company(company), 0
    ));

    if allow_duplicate is not true
        and exists (select 1 from public.bid_company_history(profile_id, company))
    then
        raise exception 'A bid already exists for this company and profile' using errcode = 'PBD01';
    end if;

    return public.create_manual_bid(
        profile_id, company, role, resume_content, job_description, job_url, bid_status_id
    );
end;
$$;

revoke all on function public.bid_company_history(uuid, text),
    public.create_manual_bid_with_history(uuid, text, text, jsonb, boolean, text, text, integer)
    from public, anon, authenticated, service_role;
grant execute on function public.bid_company_history(uuid, text),
    public.create_manual_bid_with_history(uuid, text, text, jsonb, boolean, text, text, integer)
    to authenticated;
