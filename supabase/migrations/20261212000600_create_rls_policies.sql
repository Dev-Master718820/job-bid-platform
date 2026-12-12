-- The private schema is outside the Data API's exposed schemas.
grant usage on schema job_bid_private to authenticated;
grant execute on function job_bid_private.active_role(), job_bid_private.assigned_profile_ids(),
    job_bid_private.normalize_company(text),
    job_bid_private.valid_profile_entries(jsonb, text[], boolean, boolean)
    to authenticated;

grant select on public.roles, public.users, public.profiles, public.user_profiles,
    public.bid_statuses, public.resumes, public.jobs, public.bids, public.blacklist_companies
    to authenticated;

grant insert, delete on public.roles, public.profiles, public.user_profiles,
    public.bid_statuses, public.jobs, public.blacklist_companies to authenticated;
grant delete on public.bids to authenticated;

grant update (name) on public.roles, public.blacklist_companies to authenticated;
grant update (name, role_id, status) on public.users to authenticated;
grant update (name, address, email_address, phone_number, experience, education, certification, main_skills)
    on public.profiles to authenticated;
grant update (type) on public.bid_statuses to authenticated;
grant update (content) on public.resumes to authenticated;
grant update (company, role, url, job_description, work_type, employ_type, location, post_datetime)
    on public.jobs to authenticated;
grant update (status_id, user_id, profile_id, datetime) on public.bids to authenticated;

grant execute on function public.create_bid(uuid, uuid, jsonb, uuid),
    public.is_company_blacklisted(text) to authenticated;

create policy roles_admin on public.roles
for all to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy users_read on public.users
for select to authenticated
using (
    (select job_bid_private.active_role()) = 'admin'
    or ((select job_bid_private.active_role()) = 'bidder' and id = (select auth.uid()))
);

create policy users_update on public.users
for update to authenticated
using (
    (select job_bid_private.active_role()) = 'admin'
    or ((select job_bid_private.active_role()) = 'bidder' and id = (select auth.uid()))
);

create policy profiles_admin on public.profiles
for all to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy profiles_read_assigned on public.profiles
for select to authenticated
using (
    (select job_bid_private.active_role()) in ('manager', 'bidder')
    and id in (select job_bid_private.assigned_profile_ids())
);

create policy user_profiles_admin on public.user_profiles
for all to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy user_profiles_read_own on public.user_profiles
for select to authenticated
using (
    (select job_bid_private.active_role()) in ('manager', 'bidder')
    and user_id = (select auth.uid())
);

create policy bid_statuses_admin on public.bid_statuses
for all to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy bid_statuses_read on public.bid_statuses
for select to authenticated
using ((select job_bid_private.active_role()) in ('manager', 'bidder'));

create policy jobs_admin on public.jobs
for all to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy jobs_read on public.jobs
for select to authenticated
using ((select job_bid_private.active_role()) in ('manager', 'bidder'));

create policy bids_admin on public.bids
for all to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy bids_read_assigned on public.bids
for select to authenticated
using (
    (
        (select job_bid_private.active_role()) = 'manager'
        or ((select job_bid_private.active_role()) = 'bidder' and user_id = (select auth.uid()))
    )
    and profile_id in (select job_bid_private.assigned_profile_ids())
);

create policy bids_bidder_update on public.bids
for update to authenticated
using (
    (select job_bid_private.active_role()) = 'bidder'
    and user_id = (select auth.uid())
    and profile_id in (select job_bid_private.assigned_profile_ids())
);

create policy resumes_read_visible_bids on public.resumes
for select to authenticated
using (exists (select 1 from public.bids where public.bids.resume_id = resumes.id));

create policy resumes_admin_update on public.resumes
for update to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy blacklist_companies_admin on public.blacklist_companies
for all to authenticated
using ((select job_bid_private.active_role()) = 'admin');

create policy blacklist_companies_read on public.blacklist_companies
for select to authenticated
using ((select job_bid_private.active_role()) in ('manager', 'bidder'));
