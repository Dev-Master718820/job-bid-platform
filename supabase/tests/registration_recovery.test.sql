begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

-- Model identities created before application migrations. This transaction rolls back fixtures.
alter table auth.users disable trigger job_bid_sync_auth_user;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('61000000-0000-4000-8000-000000000001', 'recovery-owner@example.com', now(), '{"name":"Owner"}'),
    ('61000000-0000-4000-8000-000000000002', 'recovery-pending@example.com', null, '{"role":"admin"}'),
    ('61000000-0000-4000-8000-000000000003', 'recovery-other@example.com', now(), '{}');
alter table auth.users enable trigger job_bid_sync_auth_user;

select ok(job_bid_private.repair_application_user('61000000-0000-4000-8000-000000000002'),
    'an existing Auth identity can be backfilled without changing Auth');
select is(
    (select r.name from public.users u join public.roles r on r.id = u.role_id
     where u.id = '61000000-0000-4000-8000-000000000002'),
    'bidder', 'repair ignores role metadata and defaults to bidder'
);
select is(
    (select email_confirmed_at from auth.users where id = '61000000-0000-4000-8000-000000000002'),
    null::timestamptz, 'repair leaves an unconfirmed identity unconfirmed'
);
update public.users set status = 'suspended', name = 'Preserve Me'
where id = '61000000-0000-4000-8000-000000000002';
select ok(not job_bid_private.repair_application_user('61000000-0000-4000-8000-000000000002'),
    'repeating repair is a no-op');
select results_eq(
    $$select name, status from public.users where id = '61000000-0000-4000-8000-000000000002'$$,
    $$values ('Preserve Me'::text, 'suspended'::text)$$,
    'repair preserves existing application names and status'
);
select throws_ok(
    $$select job_bid_private.adopt_existing_first_admin('61000000-0000-4000-8000-000000000002','recovery-pending@example.com')$$,
    '22023', null, 'an unconfirmed identity cannot be adopted as admin'
);
select throws_ok(
    $$select job_bid_private.adopt_existing_first_admin('61000000-0000-4000-8000-000000000001','wrong@example.com')$$,
    '22023', null, 'the confirmed UUID and email must match'
);
select ok(
    not has_function_privilege('authenticated', 'job_bid_private.adopt_existing_first_admin(uuid,text)', 'execute')
    and not has_function_privilege('service_role', 'job_bid_private.adopt_existing_first_admin(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'job_bid_private.repair_application_user(uuid)', 'execute'),
    'the account operations are unavailable to API roles'
);
select public.reserve_first_admin('reserved-recovery@example.com') as reserved_id \gset
select throws_ok(
    $$select job_bid_private.adopt_existing_first_admin('61000000-0000-4000-8000-000000000001','recovery-owner@example.com')$$,
    '23514', null, 'a live reservation blocks account adoption'
);
update job_bid_private.admin_bootstrap set reserved_until = now() - interval '1 second' where singleton;

select is(
    job_bid_private.adopt_existing_first_admin('61000000-0000-4000-8000-000000000001', 'recovery-owner@example.com'),
    '61000000-0000-4000-8000-000000000001'::uuid, 'operator can adopt the verified owner and finish bootstrap atomically'
);
select is(
    (select count(*) from public.users u join public.roles r on r.id = u.role_id where r.name = 'admin'),
    1::bigint, 'adoption created exactly one admin'
);
select throws_ok(
    $$select job_bid_private.adopt_existing_first_admin('61000000-0000-4000-8000-000000000003','recovery-other@example.com')$$,
    '23514', 'Administrator bootstrap is already complete', 'a second existing identity cannot reopen bootstrap'
);

select * from finish();
rollback;
