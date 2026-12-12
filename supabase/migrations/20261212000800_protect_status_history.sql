create function job_bid_private.protect_referenced_status_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.type is distinct from old.type and exists (
        select 1 from public.bids where status_id = old.id
    ) then
        raise exception 'This bid status is referenced by existing bids' using errcode = '23503';
    end if;
    return new;
end;
$$;

create trigger bid_statuses_protect_history
before update of type on public.bid_statuses
for each row execute function job_bid_private.protect_referenced_status_name();

revoke all on function job_bid_private.protect_referenced_status_name()
    from public, anon, authenticated, service_role;
revoke insert, update (name), delete on public.roles from authenticated;
