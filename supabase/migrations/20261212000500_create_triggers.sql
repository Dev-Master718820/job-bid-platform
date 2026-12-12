create trigger job_bid_sync_auth_user
after insert or update of email on auth.users
for each row execute function job_bid_private.sync_auth_user();

-- Provision existing email-backed Auth accounts when installing into an initialized project.
insert into public.users (id, name, email, role_id)
select u.id,
       coalesce(nullif(btrim(u.raw_user_meta_data ->> 'name'), ''), split_part(u.email, '@', 1)),
       u.email,
       (select id from public.roles where name = 'bidder')
from auth.users as u
where nullif(btrim(u.email), '') is not null;

create trigger users_protect_access
before update of role_id, status on public.users
for each row execute function job_bid_private.protect_user_access();

create trigger roles_protect_required
before update or delete on public.roles
for each row when (old.name in ('admin', 'manager', 'bidder'))
execute function job_bid_private.protect_required_lookup();

create trigger bid_statuses_protect_draft
before update or delete on public.bid_statuses
for each row when (old.type = 'draft')
execute function job_bid_private.protect_required_lookup();

create trigger blacklist_companies_lock_name
before insert or update of name on public.blacklist_companies
for each row execute function job_bid_private.lock_blacklist_company();

create trigger bids_guard_update
before update on public.bids
for each row execute function job_bid_private.protect_bid_update();

create trigger bids_prepare
before insert or update of user_id, profile_id on public.bids
for each row execute function job_bid_private.prepare_bid();

create trigger bids_remove_resume
after delete on public.bids
for each row execute function job_bid_private.remove_bid_resume();

create constraint trigger resumes_require_bid
after insert or update of id on public.resumes
deferrable initially deferred
for each row execute function job_bid_private.require_resume_bid();

create trigger users_set_updated_at
before update on public.users
for each row execute function job_bid_private.set_updated_at();

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function job_bid_private.set_updated_at();

create trigger resumes_set_updated_at
before update on public.resumes
for each row execute function job_bid_private.set_updated_at();

create trigger jobs_set_updated_at
before update on public.jobs
for each row execute function job_bid_private.set_updated_at();

create trigger bids_set_updated_at
before update on public.bids
for each row execute function job_bid_private.set_updated_at();

create trigger blacklist_companies_set_updated_at
before update on public.blacklist_companies
for each row execute function job_bid_private.set_updated_at();
