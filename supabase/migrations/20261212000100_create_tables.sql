create schema job_bid_private;
revoke all on schema job_bid_private from public, anon, authenticated, service_role;

create function job_bid_private.valid_profile_entries(
    entries jsonb,
    text_fields text[],
    month_range boolean,
    issued_date boolean
)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select case when jsonb_typeof(entries) = 'array' then not exists (
        select 1
        from jsonb_array_elements(entries) as item(entry)
        where jsonb_typeof(entry) <> 'object'
           or exists (
               select 1
               from unnest(text_fields) as required(field)
               where jsonb_typeof(entry -> field) is distinct from 'string'
           )
           or (month_range and (
               jsonb_typeof(entry -> 'from') is distinct from 'string'
               or (entry ->> 'from') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
               or left(entry ->> 'from', 4) = '0000'
               or coalesce(jsonb_typeof(entry -> 'to'), '') not in ('string', 'null')
               or (jsonb_typeof(entry -> 'to') = 'string' and (
                   (entry ->> 'to') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
                   or left(entry ->> 'to', 4) = '0000'
                   or (entry ->> 'to') collate pg_catalog."C" < (entry ->> 'from') collate pg_catalog."C"
               ))
           ))
           or (issued_date and (
               jsonb_typeof(entry -> 'issued_date') is distinct from 'string'
               or (entry ->> 'issued_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
               or not pg_input_is_valid(entry ->> 'issued_date', 'pg_catalog.date')
           ))
    ) else false end
$$;

create function job_bid_private.normalize_company(company_name text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
    select lower(btrim(regexp_replace(company_name, '[[:space:]]+', ' ', 'g')))
$$;

create table public.roles (
    id integer generated always as identity primary key,
    name text not null unique
);

create table public.users (
    id uuid primary key references auth.users(id) on delete cascade,
    name text not null,
    email text not null unique,
    role_id integer not null references public.roles(id) on delete restrict,
    status text not null default 'active' check (status in ('active', 'inactive', 'suspended')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.profiles (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    address text,
    email_address text,
    phone_number text,
    experience jsonb not null default '[]',
    education jsonb not null default '[]',
    certification jsonb not null default '[]',
    main_skills text[] not null default '{}',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint profiles_experience_valid check (job_bid_private.valid_profile_entries(
        experience, array['company', 'position', 'location', 'work_type', 'employment_type'], true, false
    )),
    constraint profiles_education_valid check (job_bid_private.valid_profile_entries(
        education, array['school', 'degree', 'field', 'location'], true, false
    )),
    constraint profiles_certification_valid check (job_bid_private.valid_profile_entries(
        certification, array['certification_name'], false, true
    ))
);

create table public.user_profiles (
    user_id uuid references public.users(id) on delete cascade,
    profile_id uuid references public.profiles(id) on delete restrict,
    created_at timestamptz not null default now(),
    primary key (user_id, profile_id)
);

create table public.bid_statuses (
    id integer generated always as identity primary key,
    type text not null unique
);

create table public.resumes (
    id uuid primary key default gen_random_uuid(),
    content jsonb not null check (jsonb_typeof(content) = 'object'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.jobs (
    id uuid primary key default gen_random_uuid(),
    company text not null check (job_bid_private.normalize_company(company) <> ''),
    role text not null,
    url text not null,
    job_description text,
    work_type text check (work_type in ('remote', 'hybrid', 'onsite')),
    employ_type text check (employ_type in ('full_time', 'part_time', 'contract', 'internship', 'temporary')),
    location text,
    post_datetime timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.bids (
    id uuid primary key default gen_random_uuid(),
    datetime timestamptz not null default now(),
    user_id uuid not null references public.users(id) on delete restrict,
    profile_id uuid not null references public.profiles(id) on delete restrict,
    job_id uuid not null references public.jobs(id) on delete restrict,
    company text not null,
    role text not null,
    job_description text,
    job_url text not null,
    resume_id uuid not null unique references public.resumes(id) on delete restrict,
    status_id integer not null references public.bid_statuses(id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.blacklist_companies (
    id uuid primary key default gen_random_uuid(),
    name text not null check (job_bid_private.normalize_company(name) <> ''),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.roles enable row level security;
alter table public.users enable row level security;
alter table public.profiles enable row level security;
alter table public.user_profiles enable row level security;
alter table public.bid_statuses enable row level security;
alter table public.resumes enable row level security;
alter table public.jobs enable row level security;
alter table public.bids enable row level security;
alter table public.blacklist_companies enable row level security;

revoke all on public.roles, public.users, public.profiles, public.user_profiles,
    public.bid_statuses, public.resumes, public.jobs, public.bids, public.blacklist_companies
    from public, anon, authenticated, service_role;
revoke all on sequence public.roles_id_seq, public.bid_statuses_id_seq
    from public, anon, authenticated, service_role;
