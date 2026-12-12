create index users_role_id_idx on public.users (role_id);
create index users_status_idx on public.users (status);
create index user_profiles_profile_id_idx on public.user_profiles (profile_id);

create index bids_user_datetime_idx on public.bids (user_id, datetime desc);
create index bids_profile_datetime_idx on public.bids (profile_id, datetime desc);
create index bids_user_status_idx on public.bids (user_id, status_id);
create index bids_job_id_idx on public.bids (job_id);
create index bids_status_id_idx on public.bids (status_id);
create index bids_datetime_idx on public.bids (datetime desc);

create index jobs_company_idx on public.jobs (company);
create index jobs_role_idx on public.jobs (role);
create index jobs_work_type_post_datetime_idx on public.jobs (work_type, post_datetime desc);
create index jobs_employ_type_idx on public.jobs (employ_type);
create index jobs_location_idx on public.jobs (location);
create index jobs_post_datetime_idx on public.jobs (post_datetime desc);

create unique index blacklist_companies_normalized_name_idx
    on public.blacklist_companies (job_bid_private.normalize_company(name));
