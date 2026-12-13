begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(32);

insert into auth.users (id, email)
select public.reserve_first_admin('bootstrap@example.com'), 'bootstrap@example.com';

insert into auth.users (id, email) values
    ('20000000-0000-4000-8000-000000000001', 'owner@example.com'),
    ('20000000-0000-4000-8000-000000000002', 'collaborator@example.com');
update public.users set role_id = (select id from public.roles where name = 'manager')
where id = '20000000-0000-4000-8000-000000000001';
insert into public.profiles (id, name) values
    ('20000000-0000-4000-8000-000000000011', 'Profile A'),
    ('20000000-0000-4000-8000-000000000012', 'Profile B');
insert into public.user_profiles (user_id, profile_id) values
    ('20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000011'),
    ('20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000012'),
    ('20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000011');

select is((select count(*) from public.user_profiles group by user_id order by count(*) desc limit 1),
    2::bigint, 'a user can hold multiple profile assignments');
select is((select count(*) from public.user_profiles group by profile_id order by count(*) desc limit 1),
    2::bigint, 'a profile can have multiple users');
select throws_ok(
    $$insert into public.user_profiles select * from public.user_profiles limit 1$$,
    '23505', null, 'duplicate assignments are rejected'
);
select lives_ok(
    $$insert into public.profiles (name, experience, education, certification) values ('Valid',
        '[{"company":"Test","position":"Developer","location":"Remote","work_type":"remote",
           "employment_type":"full_time","from":"2024-01","to":null}]',
        '[{"school":"Test","degree":"BS","field":"CS","location":"Remote","from":"2020-01","to":"2024-01"}]',
        '[{"certification_name":"Test","issued_date":"2024-02-29"}]')$$,
    'valid profile structures and ongoing experience are accepted'
);
select throws_ok(
    $$insert into public.profiles (name, experience) values ('Invalid', '{}')$$,
    '23514', null, 'profile JSON must be arrays'
);
select throws_ok(
    $$insert into public.profiles (name, education) values ('Invalid', '[{"school":5}]')$$,
    '23514', null, 'array entries require typed fields'
);
select throws_ok(
    $$insert into public.profiles (name, education) values ('Invalid',
      '[{"school":"Test","degree":"BS","field":"CS","location":"Remote","from":"2024-01","to":"2023-01"}]')$$,
    '23514', null, 'profile month ranges cannot run backwards'
);
select throws_ok(
    $$insert into public.profiles (name, certification) values ('Invalid',
      '[{"certification_name":"Test","issued_date":"2023-02-29"}]')$$,
    '23514', null, 'certification dates must be valid calendar dates'
);
select throws_ok(
    $$insert into public.resumes (content) values ('[]')$$,
    '23514', null, 'resume content must be a JSON object'
);
set constraints public.resumes_require_bid immediate;
select throws_ok(
    $$insert into public.resumes (content) values ('{}')$$,
    '23514', 'A resume must be associated with a bid before commit', 'orphaned resumes are rejected'
);
set constraints public.resumes_require_bid deferred;

select throws_ok(
    $$insert into public.jobs (company, role, url, work_type) values ('Test', 'Role', 'test', 'invalid')$$,
    '23514', null, 'job work type is constrained'
);
select throws_ok(
    $$insert into public.jobs (company, role, url, employ_type) values ('Test', 'Role', 'test', 'invalid')$$,
    '23514', null, 'job employment type is constrained'
);

insert into public.jobs (id, company, role, url, job_description) values
    ('20000000-0000-4000-8000-000000000021', 'Original Co', 'Engineer', 'https://example.com/original', 'Original description'),
    ('20000000-0000-4000-8000-000000000022', '  Blocked   Co  ', 'Engineer', 'https://example.com/blocked', null);
insert into public.blacklist_companies (name) values (E'blocked\tco');
select throws_ok(
    $$insert into public.blacklist_companies (name) values (' BLOCKED Co ')$$,
    '23505', null, 'blacklist uniqueness ignores case and normalizes whitespace'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated"}';
select ok(public.is_company_blacklisted(' BLOCKED Co '), 'authorized blacklist RPC matches the normalized name');
select lives_ok(
    $$select public.create_bid('20000000-0000-4000-8000-000000000011',
                               '20000000-0000-4000-8000-000000000021', '{"summary":"first"}')$$,
    'assigned manager can create a bid and resume atomically'
);
select lives_ok(
    $$select public.create_bid('20000000-0000-4000-8000-000000000011',
                               '20000000-0000-4000-8000-000000000021', '{"summary":"second"}')$$,
    'the same user, profile and job can have multiple bids'
);
select throws_ok(
    $$select public.create_bid('20000000-0000-4000-8000-000000000011',
                               '20000000-0000-4000-8000-000000000022', '{}')$$,
    '23514', 'The job company is blacklisted', 'database blocks new bids for blacklisted companies'
);
select throws_ok(
    $$select public.create_bid('20000000-0000-4000-8000-000000000011',
                               '20000000-0000-4000-8000-000000000029', '{}')$$,
    '23503', 'The referenced job does not exist', 'bid creation requires an existing job'
);
reset role;
set constraints public.resumes_require_bid immediate;
select is((select count(*) from public.resumes), 2::bigint, 'failed bids leave no resume behind');
select is((select count(distinct resume_id) from public.bids), 2::bigint, 'successful bids have distinct resumes');
select results_eq(
    'select distinct s.type from public.bids b join public.bid_statuses s on b.status_id = s.id',
    $$values ('draft'::text)$$, 'new bids default to draft'
);
select throws_ok(
    $$insert into public.bids (user_id, profile_id, job_id, resume_id)
      select user_id, profile_id, job_id, resume_id from public.bids limit 1$$,
    '23505', null, 'a resume cannot be shared by two bids'
);
select throws_ok(
    $$update public.bids set user_id = '20000000-0000-4000-8000-000000000002',
      profile_id = '20000000-0000-4000-8000-000000000012'$$,
    '42501', 'Bid owner, original timestamp and resume relationship are immutable', 'bid ownership is immutable'
);

update public.jobs set company = 'Renamed', role = 'Renamed', url = 'new', job_description = null
where id = '20000000-0000-4000-8000-000000000021';
select results_eq(
    'select distinct company, role, job_url, job_description from public.bids',
    $$values ('Original Co'::text, 'Engineer'::text, 'https://example.com/original'::text, 'Original description'::text)$$,
    'editing a job preserves all bid snapshots'
);
insert into public.blacklist_companies (name) values ('original co');
delete from public.user_profiles where user_id = '20000000-0000-4000-8000-000000000001';
select is((select count(*) from public.bids), 2::bigint, 'blacklisting and unassigning do not delete historical bids');
select throws_ok(
    $$delete from public.jobs where id = '20000000-0000-4000-8000-000000000021'$$,
    '23503', null, 'referenced jobs cannot be deleted'
);
select throws_ok(
    $$delete from public.profiles where id = '20000000-0000-4000-8000-000000000011'$$,
    '23503', null, 'referenced profiles cannot be deleted'
);
select throws_ok(
    $$delete from public.resumes$$,
    '23503', null, 'referenced resumes cannot be deleted'
);
select throws_ok(
    $$delete from auth.users where id = '20000000-0000-4000-8000-000000000001'$$,
    '23503', null, 'Auth cannot delete a user with historical bids'
);
update public.bids set status_id = (select id from public.bid_statuses where type = 'applied');
select throws_ok(
    $$delete from public.bid_statuses where type = 'applied'$$,
    '23503', null, 'referenced statuses cannot be deleted'
);
insert into public.roles (name) values ('unmapped');
update public.users set role_id = (select id from public.roles where name = 'unmapped')
where id = '20000000-0000-4000-8000-000000000002';
select throws_ok(
    $$delete from public.roles where name = 'unmapped'$$,
    '23503', null, 'assigned roles cannot be deleted'
);

delete from public.bids;
select is_empty('select id from public.resumes', 'deleting bids cleans up their exclusively owned resumes');

select * from finish();
rollback;
