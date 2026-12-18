begin;
alter table public.wedding_members
 drop constraint wedding_members_role_check, drop constraint member_slot_valid,
 add column family_name text,
 add constraint member_slot_valid check (
  (role in ('owner','partner') and member_slot in ('one','two') and family_name is null)
  or (role='family' and member_slot='family:'||user_id::text and family_name is not null and length(trim(family_name)) between 1 and 60));
alter table private.invites add column family_name text;
create unique index family_names on public.wedding_members(wedding_id,lower(family_name)) where role='family';

create function private.is_couple(w uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.wedding_members where wedding_id=w and user_id=auth.uid() and role in ('owner','partner'));
$$;
revoke all on function private.is_couple(uuid) from public,anon,authenticated;

-- Family assignments must resolve to a current member of the same wedding.
alter table public.tasks drop constraint tasks_owner_check;
alter table public.meetings drop constraint meetings_owner_check;
create function private.validate_assignment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.owner not in ('both','one','two') then
  perform 1 from public.wedding_members where wedding_id=new.wedding_id and member_slot=new.owner and role='family' for key share;
  if not found then raise exception 'Invalid assignment'; end if;
 end if;
 return new;
end; $$;
revoke all on function private.validate_assignment() from public,anon,authenticated;
create trigger task_assignment before insert or update of owner,wedding_id on public.tasks for each row execute function private.validate_assignment();
create trigger meeting_assignment before insert or update of owner,wedding_id on public.meetings for each row execute function private.validate_assignment();

create function private.release_assignments() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.role='family' then
  update public.tasks set owner='both' where wedding_id=old.wedding_id and owner=old.member_slot;
  update public.meetings set owner='both' where wedding_id=old.wedding_id and owner=old.member_slot;
 end if;
 return old;
end; $$;
revoke all on function private.release_assignments() from public,anon,authenticated;
create trigger release_assignments after delete on public.wedding_members for each row execute function private.release_assignments();

create function public.create_family_invite(p_wedding_id uuid,p_name text) returns text language plpgsql security definer set search_path='' as $$
declare token text;
begin
 perform 1 from public.weddings where id=p_wedding_id for update;
 if not private.is_couple(p_wedding_id) then raise exception 'Forbidden'; end if;
 if p_name is null or length(trim(p_name)) not between 1 and 60 or exists(
  select from public.wedding_members where wedding_id=p_wedding_id and lower(family_name)=lower(trim(p_name))
 ) then raise exception 'Invalid or duplicate name'; end if;
 token:=encode(extensions.gen_random_bytes(24),'hex');
 delete from private.invites where wedding_id=p_wedding_id and lower(family_name)=lower(trim(p_name));
 insert into private.invites(token_hash,wedding_id,family_name) values(encode(extensions.digest(token,'sha256'),'hex'),p_wedding_id,trim(p_name));
 return token;
end; $$;
create function public.remove_family_member(p_wedding_id uuid,p_slot text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.weddings where id=p_wedding_id for update;
 if not private.is_couple(p_wedding_id) then raise exception 'Forbidden'; end if;
 delete from public.wedding_members where wedding_id=p_wedding_id and role='family' and member_slot=p_slot;
 if not found then raise exception 'Family member not found'; end if;
end; $$;
revoke all on function public.create_family_invite(uuid,text), public.remove_family_member(uuid,text) from public,anon;
grant execute on function public.create_family_invite(uuid,text), public.remove_family_member(uuid,text) to authenticated;
create or replace function public.set_wedding_budget(p_wedding_id uuid,p_expected_version integer,p_budget numeric) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.is_couple(p_wedding_id) then raise exception 'לא קיימת גישה לחתונה.'; end if;
  if p_budget is not null and (p_budget<0 or p_budget>1000000000 or p_budget<>round(p_budget,2)) then raise exception 'סכום תקציב לא תקין.'; end if;
  update public.weddings set budget=p_budget,budget_version=budget_version+1 where id=p_wedding_id and budget_version=p_expected_version;
  if not found then raise exception 'התקציב השתנה ממכשיר אחר.' using errcode='40001'; end if;
end;
$$;
create or replace function public.save_wedding_details(p_wedding_id uuid,p_version integer,p_one text,p_two text,p_date date)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.is_couple(p_wedding_id) then raise exception 'Forbidden'; end if;
 update public.weddings set partner_one=trim(coalesce(p_one,'')),partner_two=trim(coalesce(p_two,'')),wedding_date=p_date,details_version=details_version+1
 where id=p_wedding_id and details_version=p_version;
 if not found then raise exception 'Conflict' using errcode='40001'; end if;
end; $$;
create or replace function public.create_invite(p_wedding_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare token text;
begin
  perform 1 from public.weddings where id=p_wedding_id for update;
  if not exists(select 1 from public.wedding_members where wedding_id=p_wedding_id and user_id=auth.uid() and role='owner') then raise exception 'Owner required'; end if;
  if (select count(*) from public.wedding_members where wedding_id=p_wedding_id and role<>'family') >= 2 then raise exception 'Wedding full'; end if;
  token := encode(extensions.gen_random_bytes(24),'hex');
  delete from private.invites where wedding_id=p_wedding_id and family_name is null;
  insert into private.invites(token_hash,wedding_id) values(encode(extensions.digest(token,'sha256'),'hex'),p_wedding_id);
  return token;
end;
$$;
create or replace function public.accept_invite(p_token text) returns uuid language plpgsql security definer set search_path='' as $$
declare w uuid; u uuid:=auth.uid(); h text; slot text; label text;
begin
 if u is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if exists(select 1 from public.wedding_members where user_id=u) then raise exception 'Already a member'; end if;
 h:=encode(extensions.digest(trim(p_token),'sha256'),'hex');
 select wedding_id into w from private.invites where token_hash=h and expires_at>now();
 if w is null then raise exception 'Invalid invitation'; end if;
 perform 1 from public.weddings where id=w for update;
 delete from private.invites where token_hash=h and wedding_id=w and expires_at>now() returning family_name into label;
 if not found then raise exception 'Invitation consumed'; end if;
 if label is not null then
  insert into public.wedding_members(wedding_id,user_id,role,member_slot,family_name) values(w,u,'family','family:'||u::text,label);
  return w;
 end if;
 if (select count(*) from public.wedding_members where wedding_id=w and role<>'family')>=2 then raise exception 'Wedding full'; end if;
 slot:=case when exists(select 1 from public.wedding_members where wedding_id=w and member_slot='one') then 'two' else 'one' end;
 insert into public.wedding_members(wedding_id,user_id,role,member_slot) values(w,u,'partner',slot);

 return w;
end; $$;
create or replace function private.depart_wedding(u uuid) returns void language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 select wedding_id into w from public.wedding_members where user_id=u;
 if w is null then return; end if;
 perform 1 from public.weddings where id=w for update;
 if not exists(select from public.wedding_members where wedding_id=w and user_id=u) then return; end if;
 if exists(select from public.wedding_members where wedding_id=w and user_id=u and role='family') then
   delete from public.wedding_members where wedding_id=w and user_id=u;
   return;
 end if;
 if (select count(*) from public.wedding_members where wedding_id=w and role<>'family')=1 then
   if exists(select from public.wedding_members where wedding_id=w and role='family') then raise exception 'Remove family first'; end if;
   -- Storage bytes must be removed via the Storage API before cascading metadata.
   if exists(select 1 from public.documents where wedding_id=w) then raise exception 'Remove documents first'; end if;
   delete from public.weddings where id=w;
 else
   delete from public.wedding_members where wedding_id=w and user_id=u;
   update public.wedding_members set role='owner' where wedding_id=w and role='partner';
   delete from private.invites where wedding_id=w;
 end if;
end; $$;
commit;
