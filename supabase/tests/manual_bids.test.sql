begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
set local timezone = 'America/Denver';
select plan(29);

insert into auth.users (id, email)
select public.reserve_first_admin('manual-admin@example.com'), 'manual-admin@example.com';
insert into auth.users (id, email) values
    ('71000000-0000-4000-8000-000000000001', 'manual-manager@example.com'),
    ('71000000-0000-4000-8000-000000000002', 'manual-bidder@example.com');
update public.users set role_id = (select id from public.roles where name = 'manager')
where email = 'manual-manager@example.com';

insert into public.profiles (id, name) values
    ('71000000-0000-4000-8000-000000000011', 'Assigned'),
    ('71000000-0000-4000-8000-000000000012', 'Unassigned');
insert into public.user_profiles (user_id, profile_id)
values ('71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000011'),
       ('71000000-0000-4000-8000-000000000002','71000000-0000-4000-8000-000000000011');
insert into public.jobs (id, company, role, url)
values ('71000000-0000-4000-8000-000000000021', 'Linked Company', 'Engineer', 'https://example.com/linked');
insert into public.blacklist_companies (name) values ('Restricted Co');

select set_config('request.jwt.claims', json_build_object(
    'sub', (select id from public.users where email = 'manual-admin@example.com'))::text, true) as claims \gset
set local role authenticated;
select lives_ok(
    $$select public.create_manual_bid('71000000-0000-4000-8000-000000000012','Admin Co','Engineer','{}')$$,
    'admin can create a manual bid on an unassigned profile'
);
select ok(
    (select user_id = auth.uid() and job_id is null and job_url is null and datetime = now()
     from public.bids where company = 'Admin Co'),
    'admin bid uses the caller, database time and null job fields'
);
select throws_ok($$update public.bids set datetime = '2001-01-01T00:00Z'$$,
    '42501', null, 'even admins cannot change bid timestamps through the table API');
select throws_ok($$update public.bids set user_id = '71000000-0000-4000-8000-000000000001'$$,
    '42501', null, 'even admins cannot change bid ownership through the table API');
select throws_ok(
    $$select public.create_bid_details('71000000-0000-4000-8000-000000000012',
        '71000000-0000-4000-8000-000000000021','{}',bid_datetime=>'2001-01-01T00:00Z')$$,
    '42501', null, 'legacy RPC rejects overrides of the database timestamp'
);

set local request.jwt.claims = '{"sub":"71000000-0000-4000-8000-000000000001"}';
select lives_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000011',
    'Manual Co','  Engineer  ','{"resume":true}', repeat('a', 45000), '  https://example.com/manual  ')$$,
    'assigned manager can save manual job data and a large description');
select ok((select user_id = auth.uid() and job_id is null and role = 'Engineer'
    and length(job_description) = 45000 and job_url = 'https://example.com/manual'
    and datetime = now() and status_id = (select id from public.bid_statuses where type = 'draft')
    from public.bids where company = 'Manual Co'), 'manual bid stores normalized data and default status');
select lives_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000011',
    'Blank URL','Engineer','{}', job_url => E' \t\n')$$, 'whitespace-only URL is accepted');
select is((select job_url from public.bids where company = 'Blank URL'), null::text, 'blank URL is stored as null');
select throws_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000012','Denied','Engineer','{}')$$,
    '23503', null, 'manager cannot create on an unassigned profile');
select throws_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000011','Restricted   co','Engineer','{}')$$,
    '23514','The job company is blacklisted','manual bid creation enforces normalized blacklist');
select throws_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000011','Bad URL','Engineer','{}',
    job_url => 'javascript:alert(1)')$$, '23514', null, 'manual RPC rejects unsafe URLs');
select throws_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000011','Bad resume','Engineer','[]')$$,
    '23514', null, 'resume content must be an object');
select throws_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000011','Bad status','Engineer','{}',
    bid_status_id => 2147483647)$$, '23503', null, 'status must reference a real lookup value');
reset role;
set constraints public.resumes_require_bid immediate;
select is((select count(*) from public.resumes), 3::bigint, 'rejected bids cannot leave orphan resumes');
set constraints public.resumes_require_bid deferred;
select is((select count(*) from public.jobs), 1::bigint, 'manual bids do not insert jobs');
set local role authenticated;

update public.bids set company = 'Renamed Manual Co' where company = 'Manual Co';
select is((select job_url from public.bids where company = 'Renamed Manual Co'),
    'https://example.com/manual', 'editing company preserves an omitted URL');
update public.bids set job_url = '' where company = 'Renamed Manual Co';
select is((select job_url from public.bids where company = 'Renamed Manual Co'),
    null::text, 'explicit empty edit clears the URL');
update public.bids set status_id = (select id from public.bid_statuses where type = 'applied') where company = 'Renamed Manual Co';
select ok((select datetime = now() and user_id = auth.uid() and resume_id is not null
    from public.bids where company = 'Renamed Manual Co'), 'job and status edits preserve timestamp, owner and resume');
select lives_ok($$select public.create_bid('71000000-0000-4000-8000-000000000011',
    '71000000-0000-4000-8000-000000000021','{}')$$, 'linked-job RPC remains available');
update public.bids set role = 'Edited Engineer' where company = 'Linked Company';
select ok((select job_id = '71000000-0000-4000-8000-000000000021'::uuid and role = 'Edited Engineer'
    and datetime = now() from public.bids where company = 'Linked Company'), 'editing a linked bid preserves its link');
update public.bids set job_id = null where company = 'Linked Company';
select is((select job_id from public.bids where company = 'Linked Company'), null::uuid, 'explicit detachment clears the link');
select throws_ok($$update public.bids set job_id = '71000000-0000-4000-8000-000000000021' where company = 'Linked Company'$$,
    '42501', null, 'an editable bid cannot be reattached to a job');

select is((select count(*) from public.bid_company_history(
    '71000000-0000-4000-8000-000000000011', ' RENAMED   manual co '
)), 1::bigint, 'history matches the normalized company on the same profile');
select is((select count(*) from public.bid_company_history(
    '71000000-0000-4000-8000-000000000012', 'Admin Co'
)), 0::bigint, 'a manager cannot load history for an unassigned profile');
select throws_ok($$select public.create_manual_bid_with_history(
    '71000000-0000-4000-8000-000000000011', 'Renamed Manual Co', 'Different Role', '{}', false
)$$, 'PBD01', 'A bid already exists for this company and profile', 'a repeat bid requires confirmation');
select lives_ok($$select public.create_manual_bid_with_history(
    '71000000-0000-4000-8000-000000000011', 'RENAMED Manual Co', 'Different Role', '{}', true
)$$, 'the same company and profile can be saved when explicitly confirmed');
select lives_ok($$select public.create_manual_bid_with_history(
    '71000000-0000-4000-8000-000000000011', 'Admin Co', 'Engineer', '{}', false
)$$, 'the same company on a different profile needs no confirmation');

set local request.jwt.claims = '{"sub":"71000000-0000-4000-8000-000000000002"}';
select throws_ok($$select public.create_manual_bid('71000000-0000-4000-8000-000000000011','Denied','Engineer','{}')$$,
    '42501', null, 'bidder cannot create manual bids');

select * from finish();
rollback;
