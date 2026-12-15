alter table public.profiles
    add column linkedin_url text,
    add column github_url text,
    add column website_url text,
    add constraint profiles_linkedin_url_check check (linkedin_url ~* '^https?://[^/?#[:space:]]+' and length(linkedin_url) <= 400),
    add constraint profiles_github_url_check check (github_url ~* '^https?://[^/?#[:space:]]+' and length(github_url) <= 400),
    add constraint profiles_website_url_check check (website_url ~* '^https?://[^/?#[:space:]]+' and length(website_url) <= 400);

grant update (linkedin_url, github_url, website_url) on public.profiles to authenticated;

create or replace function public.create_profile(profile_data jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
    caller_role text := job_bid_private.active_role();
    fields public.profiles;
    created_profile public.profiles;
begin
    if caller_role is null or caller_role not in ('admin', 'manager') then
        raise exception 'Only active administrators and managers can create profiles'
            using errcode = '42501';
    end if;
    fields := jsonb_populate_record(null::public.profiles, profile_data);
    insert into public.profiles (
        name, address, email_address, phone_number, linkedin_url, github_url, website_url,
        experience, education, certification, main_skills
    ) values (
        fields.name, fields.address, fields.email_address, fields.phone_number,
        fields.linkedin_url, fields.github_url, fields.website_url,
        coalesce(fields.experience, '[]'), coalesce(fields.education, '[]'),
        coalesce(fields.certification, '[]'), coalesce(fields.main_skills, '{}')
    ) returning * into created_profile;

    if caller_role = 'manager' then
        insert into public.user_profiles (user_id, profile_id) values (auth.uid(), created_profile.id);
    end if;
    return created_profile;
end;
$$;
