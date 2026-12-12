begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(51);

insert into auth.users (id, email, raw_user_meta_data)
select public.reserve_first_admin('bootstrap@example.com'), 'bootstrap@example.com', '{"name":"Admin"}';
insert into auth.users (id, email, raw_user_meta_data) values
    ('30000000-0000-4000-8000-000000000002', 'manager@example.com', '{"name":"Manager"}'),
    ('30000000-0000-4000-8000-000000000003', 'bidder@example.com', '{"name":"Bidder"}'),
    ('30000000-0000-4000-8000-000000000004', 'other@example.com', '{"name":"Other"}');
update public.users set role_id = (select id from public.roles where name = 'manager')
where id = '30000000-0000-4000-8000-000000000002';
select throws_ok(
    $$update public.users set status = 'suspended' where email = 'bootstrap@example.com'$$,
    '23514', 'At least one active administrator must remain', 'database rejects suspension of the last active admin'
);
select throws_ok(
    $$update public.users set role_id = (select id from public.roles where name = 'manager')
      where email = 'bootstrap@example.com'$$,
    '23514', 'At least one active administrator must remain', 'database rejects demotion of the last active admin'
);
select throws_ok(
    $$delete from auth.users where email = 'bootstrap@example.com'$$,
    '23514', 'At least one active administrator must remain', 'Auth hard deletion also protects the last admin'
);
select set_config('request.jwt.claims', json_build_object(
    'sub', (select id from public.users where email = 'bootstrap@example.com'), 'role', 'authenticated')::text, true) as claims \gset
set local role authenticated;
select is((select role from public.current_account()), 'admin', 'a scoped connection identifies the active admin');
select throws_ok(
    $$update public.users set status = 'suspended' where id = auth.uid()$$,
    '42501', null, 'an admin cannot change their own account status'
);
select throws_ok(
    $$insert into public.roles (name) values ('unsupported')$$, '42501', null, 'role catalog is read-only in the API'
);
select lives_ok(
    $$insert into public.profiles (id, name) values
      ('30000000-0000-4000-8000-000000000011', 'Shared'),
      ('30000000-0000-4000-8000-000000000012', 'Private')$$, 'admins can create profiles'
);
select lives_ok(
    $$insert into public.user_profiles (user_id, profile_id) values
        ('30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000011'),
        ('30000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000011'),
        ('30000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000011'),
        ('30000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000012')$$,
    'admins assign profiles'
);
select lives_ok(
    $$insert into public.jobs (id, company, role, url) values
      ('30000000-0000-4000-8000-000000000021','Hiring Co','Engineer','https://example.com')$$, 'admins can create jobs'
);
select lives_ok(
    $$insert into public.blacklist_companies (name) values ('Restricted Co')$$, 'admins can manage the blacklist'
);
select lives_ok(
    $$select public.create_bid('30000000-0000-4000-8000-000000000011',
      '30000000-0000-4000-8000-000000000021','{"name":"Shared bid"}','30000000-0000-4000-8000-000000000004')$$,
    'admins can create a bid for an assigned user'
);
select lives_ok(
    $$select public.create_bid('30000000-0000-4000-8000-000000000012',
      '30000000-0000-4000-8000-000000000021','{"name":"Private bid"}','30000000-0000-4000-8000-000000000004')$$,
    'admins can create a private bid for another assigned profile'
);
select is((select count(*) from public.resumes), 2::bigint, 'admin sees all bid resumes');

set local request.jwt.claims = '{"sub":"30000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select role from public.current_account()), 'manager', 'manager can retrieve their own application context');
select results_eq('select name from public.profiles', $$values ('Shared'::text)$$, 'manager starts with assigned profiles only');
select throws_ok(
    $$insert into public.profiles (name) values ('Unassigned')$$, '42501', null,
    'manager cannot bypass atomic profile creation with a direct table insert'
);
select throws_ok(
    $$insert into public.user_profiles values (auth.uid(),'30000000-0000-4000-8000-000000000012')$$,
    '42501', null, 'manager cannot manually assign a private profile'
);
select lives_ok(
    $$select public.create_profile('{"name":"Manager profile"}')$$, 'manager can atomically create and assign a profile'
);
select is(
    (select count(*) from public.user_profiles where user_id = auth.uid()), 2::bigint,
    'new manager profile assignment is visible to its creator'
);
select results_eq(
    $$with changed as (update public.profiles set name='Changed' where name='Manager profile' returning name)
      select name from changed$$, $$values ('Changed'::text)$$, 'manager can edit an assigned profile'
);
select is_empty(
    $$with changed as (update public.profiles set name='Denied' where id='30000000-0000-4000-8000-000000000012' returning name)
      select name from changed$$, 'manager cannot edit an unassigned profile'
);
select throws_ok(
    $$select public.delete_profile('30000000-0000-4000-8000-000000000011')$$,
    '23503', null, 'manager cannot delete a shared profile'
);
select lives_ok(
    $$select public.delete_profile((select id from public.profiles where name='Changed'))$$,
    'manager can delete an exclusively assigned profile without bids'
);
select is_empty($$select name from public.profiles where name = 'Changed'$$, 'manager profile is gone after deletion');
select is((select count(*) from public.bids), 1::bigint, 'manager sees other owners on an assigned profile');
select results_eq(
    $$select owner_name from public.bid_owner_names(array(select id from public.bids))$$,
    $$values ('Other'::text)$$, 'visible bid can return the owner name'
);
select is_empty($$select email from public.users$$, 'manager cannot read the owner email from the account table');
select lives_ok(
    $$select public.create_bid_details('30000000-0000-4000-8000-000000000011',
      '30000000-0000-4000-8000-000000000021','{"name":"Manager bid"}','2026-12-12T21:00:00Z',
      (select id from public.bid_statuses where type='pending'))$$, 'manager can create a bid using an assigned profile'
);
select throws_ok(
    $$select public.create_bid('30000000-0000-4000-8000-000000000012',
      '30000000-0000-4000-8000-000000000021','{}')$$, '23503', null, 'manager cannot create a bid on an unassigned profile'
);
select throws_ok(
    $$select public.create_bid('30000000-0000-4000-8000-000000000011',
      '30000000-0000-4000-8000-000000000021','{}','30000000-0000-4000-8000-000000000004')$$,
    '42501', null, 'manager cannot create a bid under another owner'
);
select throws_ok(
    $$update public.bids set user_id=auth.uid() where user_id='30000000-0000-4000-8000-000000000004'$$,
    '42501', null, 'manager cannot edit bid ownership'
);
select results_eq(
    $$with changed as (update public.bids set status_id = (select id from public.bid_statuses where type='applied')
      where user_id <> auth.uid() returning status_id)
      select s.type from changed c join public.bid_statuses s on s.id=c.status_id$$,
    $$values ('applied'::text)$$, 'manager can change the status of another owner’s bid on an assigned profile'
);
select lives_ok($$delete from public.bids where user_id=auth.uid()$$, 'manager can delete a bid on an assigned profile');
select is((select count(*) from public.resumes), 1::bigint, 'the associated resume was removed and private content remains hidden');

set local request.jwt.claims = '{"sub":"30000000-0000-4000-8000-000000000003","role":"authenticated"}';
select results_eq('select name from public.profiles', $$values ('Shared'::text)$$, 'bidder can read an assigned profile');
select is((select count(*) from public.bids), 1::bigint, 'bidder reads another owner’s bid on an assigned profile');
select results_eq(
    $$select content from public.resumes$$, $$values ('{"name":"Shared bid"}'::jsonb)$$,
    'bidder can read the resume for a visible bid'
);
select throws_ok($$select public.create_profile('{"name":"Denied"}')$$, '42501', null, 'bidder cannot create a profile');
select is_empty(
    $$with changed as (update public.profiles set name='Denied' returning id) select id from changed$$,
    'bidder cannot update an assigned profile'
);
select throws_ok(
    $$select public.create_bid('30000000-0000-4000-8000-000000000011',
      '30000000-0000-4000-8000-000000000021','{}')$$, '42501', null, 'bidder cannot create bids through the legacy RPC'
);
select is_empty(
    $$with changed as (update public.bids set status_id=status_id returning id) select id from changed$$,
    'bidder cannot change bid status directly'
);
select is_empty(
    $$with changed as (delete from public.bids returning id) select id from changed$$,
    'bidder cannot delete bids directly'
);
select throws_ok(
    $$update public.users set role_id=1 where id=auth.uid()$$, '42501', null, 'bidder cannot change their role'
);
select throws_ok(
    $$update public.users set status='inactive' where id=auth.uid()$$, '42501', null, 'bidder cannot change their account status'
);

reset role;
update public.users set status='suspended' where id='30000000-0000-4000-8000-000000000003';
delete from public.user_profiles where user_id='30000000-0000-4000-8000-000000000002';
set local role authenticated;
select is_empty('select * from public.current_account()', 'suspended bidder cannot retrieve an active account context');
select is_empty('select id from public.profiles', 'suspended bidder cannot read assigned profiles');
select is_empty('select id from public.bids', 'suspended bidder cannot read assigned bids');
set local request.jwt.claims = '{"sub":"30000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is_empty('select id from public.bids', 'assignment revocation removes manager bid access');
reset role;
select is((select count(*) from public.bids), 2::bigint, 'assignment revocation preserves historical bids');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok('select id from public.jobs', '42501', null, 'anonymous clients cannot access application data');
select throws_ok($$select public.reserve_first_admin('spoofed@example.com')$$, '42501', null, 'anonymous clients cannot arm bootstrap');
reset role;

select * from finish();
rollback;
