begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

select tables_are('public', array[
    'bid_statuses', 'bids', 'blacklist_companies', 'jobs', 'profiles',
    'resumes', 'roles', 'user_profiles', 'users'
], 'public has exactly nine application tables');

select is(
    (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity),
    9::bigint, 'RLS is enabled on all nine tables'
);
select results_eq(
    'select name from public.roles order by name',
    $$values ('admin'::text), ('bidder'), ('manager')$$, 'roles are seeded'
);
select results_eq(
    'select type from public.bid_statuses order by type',
    $$values ('accepted'::text), ('applied'), ('draft'), ('interviewing'),
             ('offered'), ('pending'), ('rejected'), ('withdrawn')$$, 'statuses are seeded'
);

select throws_ok(
    $$insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
      values (gen_random_uuid(), 'untrusted@example.com', '{"role":"admin"}', '{"job_bid_bootstrap":true}')$$,
    '42501', 'Registration is closed pending trusted administrator setup',
    'ordinary registration and spoofed metadata cannot bootstrap a new database'
);

select lives_ok(
    $$insert into auth.users (id, email, email_confirmed_at)
      select public.reserve_first_admin('bootstrap@example.com'), 'bootstrap@example.com', now()$$,
    'the reserved Auth identity provisions successfully'
);
select is(
    (select r.name from public.users u join public.roles r on r.id = u.role_id where u.email = 'bootstrap@example.com'),
    'admin', 'the first trusted identity is an administrator'
);
select throws_ok(
    $$select public.reserve_first_admin('second-admin@example.com')$$,
    '23514', 'Administrator bootstrap is already complete', 'successful bootstrap cannot be reopened'
);
select ok(
    has_function_privilege('service_role', 'public.reserve_first_admin(text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.reserve_first_admin(text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.reserve_first_admin(text)', 'EXECUTE'),
    'only the privileged API role can reserve the first administrator'
);

insert into auth.users (id, email, raw_user_meta_data)
values ('10000000-0000-4000-8000-000000000001', 'signup@example.com',
        '{"name":"Sam","role":"admin","status":"suspended"}');

select results_eq(
    $$select u.name, u.email, r.name, u.status from public.users u
      join public.roles r on r.id = u.role_id where u.id = '10000000-0000-4000-8000-000000000001'$$,
    $$values ('Sam'::text, 'signup@example.com'::text, 'bidder'::text, 'active'::text)$$,
    'subsequent registration provisions an active bidder and ignores client role metadata'
);

update auth.users set email = 'changed@example.com' where id = '10000000-0000-4000-8000-000000000001';
select is(
    (select email from public.users where id = '10000000-0000-4000-8000-000000000001'),
    'changed@example.com', 'confirmed Auth email is synchronized'
);

insert into public.jobs (id, company, role, url, updated_at)
values ('10000000-0000-4000-8000-000000000002', 'Company', 'Developer', 'https://example.com', '2000-01-01Z');
update public.jobs set role = 'Engineer' where id = '10000000-0000-4000-8000-000000000002';
select ok(
    (select updated_at > created_at from public.jobs where id = '10000000-0000-4000-8000-000000000002'),
    'updating a job refreshes its update timestamp'
);

select lives_ok(
    $$delete from auth.users where id = '10000000-0000-4000-8000-000000000001'$$,
    'Auth can delete a user without bids'
);
select is_empty(
    $$select id from public.users where id = '10000000-0000-4000-8000-000000000001'$$,
    'Auth deletion removes the application account'
);
select ok(
    not has_function_privilege('service_role', 'public.create_bid(uuid,uuid,jsonb,uuid)', 'EXECUTE')
    and not has_table_privilege('service_role', 'public.resumes', 'SELECT'),
    'service-role access to the bid RPC and resume table is not inherited from defaults'
);

select * from finish();
rollback;
