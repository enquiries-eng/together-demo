-- Private circles. Apply once to a dedicated Supabase project.
create schema together_private;
revoke all on schema together_private from public;
create table public.together_circles (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id),
 revision bigint not null default 1, data jsonb not null,
 updated_at timestamptz not null default now()
);
create table public.together_memberships (
 circle_id uuid not null references public.together_circles(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 member_id text not null, primary key(circle_id,user_id), unique(circle_id,member_id)
);
create table public.together_invites (
 id uuid primary key default gen_random_uuid(), circle_id uuid not null references public.together_circles(id) on delete cascade,
 member_id text not null, token_hash text not null unique,
 expires_at timestamptz not null default now()+interval '7 days', used_at timestamptz, revoked_at timestamptz
);
alter table public.together_circles enable row level security;
alter table public.together_memberships enable row level security;
alter table public.together_invites enable row level security;
-- No direct table access. Every RPC checks the authenticated caller server-side.
revoke all on public.together_circles,public.together_memberships,public.together_invites from anon,authenticated;
create index together_memberships_user on public.together_memberships(user_id);
create index together_invites_circle on public.together_invites(circle_id);

create function together_private.actor(cid uuid) returns text language plpgsql stable security definer set search_path='' as $$
declare mid text;
begin
 if auth.uid() is null then raise exception 'Sign in to open your circle.'; end if;
 select member_id into mid from public.together_memberships where circle_id=cid and user_id=auth.uid();
 if mid is null then raise exception 'You do not have access to this circle.'; end if;
 return mid;
end $$;
create function public.together_get(p_circle uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare mid text; c public.together_circles; connected jsonb;
begin
 mid:=together_private.actor(p_circle);
 select * into c from public.together_circles where id=p_circle;
 select coalesce(jsonb_agg(member_id),'[]') into connected from public.together_memberships where circle_id=p_circle;
 return jsonb_build_object('id',c.id,'revision',c.revision,'isOwner',c.owner_id=auth.uid(),'connected',connected,'data',c.data||jsonb_build_object('activeMember',mid));
end $$;
create function public.together_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.data#>>'{person,name}')) from public.together_circles c join public.together_memberships m on m.circle_id=c.id where m.user_id=auth.uid()),'[]');
end $$;
create function public.together_create(p_relative text,p_name text) returns jsonb language plpgsql security definer set search_path='' as $$
declare cid uuid; mid text:=gen_random_uuid()::text; rid text:=gen_random_uuid()::text;
begin
 if auth.uid() is null then raise exception 'Sign in first.'; end if;
 if length(trim(coalesce(p_relative,''))) not between 1 and 40 or length(trim(coalesce(p_name,''))) not between 1 and 40 then raise exception 'Add names of up to 40 characters.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if (select count(*) from public.together_circles where owner_id=auth.uid())>=5 then raise exception 'You can create up to five circles.'; end if;
 insert into public.together_circles(owner_id,data) values(auth.uid(),jsonb_build_object('version',1,'activeMember',mid,'person',jsonb_build_object('name',trim(p_relative),'preferences','','visitNotes',''),'members',jsonb_build_array(jsonb_build_object('id',mid,'name',trim(p_name),'role','Circle organiser','availability','','colour','green'),jsonb_build_object('id',rid,'name',trim(p_relative),'role','At the centre of this circle','availability','','colour','yellow','relative',true)),'tasks','[]'::jsonb,'updates','[]'::jsonb)) returning id into cid;
 insert into public.together_memberships values(cid,auth.uid(),mid);
 return public.together_get(cid);
end $$;
create function together_private.task(input jsonb,members jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare d date; title text:=trim(coalesce(input->>'title','')); assignee text:=coalesce(input->>'assignee','');
begin
 if length(title) not between 1 and 100 then raise exception 'Add a title of up to 100 characters.'; end if;
 if coalesce(input->>'kind','') not in ('visit','appointment','errand','meal','call','other') then raise exception 'Choose a plan type.'; end if;
 if coalesce(input->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid date.'; end if;
 d:=(input->>'date')::date;
 if to_char(d,'YYYY-MM-DD')<>input->>'date' then raise exception 'Choose a valid date.'; end if;
 if coalesce(input->>'time','') !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Choose a valid time.'; end if;
 if assignee<>'' and not exists(select 1 from jsonb_array_elements(members) m where m->>'id'=assignee and coalesce(m->>'inactive','false')<>'true') then raise exception 'Choose an active person from this circle.'; end if;
 if length(coalesce(input->>'notes',''))>1000 then raise exception 'Keep notes under 1,000 characters.'; end if;
 return jsonb_build_object('title',title,'kind',input->>'kind','date',input->>'date','time',input->>'time','assignee',assignee,'notes',trim(coalesce(input->>'notes','')));
end $$;
create function public.together_mutate(p_circle uuid,p_revision bigint,p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor text; c public.together_circles; doc jsonb; arr jsonb:='[]'; x jsonb; target jsonb; clean jsonb;
 target_id text:=p_payload->>'id'; i integer; days integer; dt date; until_date date; repeat_kind text; series text; scope text:=coalesce(p_payload->>'scope','one'); n integer:=0; name text;
begin
 -- Lock first; recheck membership after acquiring the same lock used by revocation.
 select * into c from public.together_circles where id=p_circle for update;
 actor:=together_private.actor(p_circle);
 if p_revision is null or c.revision<>p_revision then raise exception 'The circle changed on another device. Refresh and try again.'; end if;
 if p_payload is null or octet_length(p_payload::text)>16384 then raise exception 'This change is too large.'; end if;
 doc:=c.data;
 if p_action in ('add_task','edit_task') then clean:=together_private.task(p_payload,doc->'members'); end if;
 if p_action in ('edit_task','claim','complete','remove_task') then
  select value into target from jsonb_array_elements(doc->'tasks') where value->>'id'=target_id;
  if target is null then raise exception 'This plan is no longer available.'; end if;
 end if;
 if p_action='add_task' then
  repeat_kind:=coalesce(p_payload->>'repeat','none');
  if repeat_kind not in ('none','daily','weekly') then raise exception 'Choose a valid repeat option.'; end if;
  dt:=(clean->>'date')::date;
  if repeat_kind='none' then until_date:=dt; days:=1; else
   if coalesce(p_payload->>'until','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a repeat end date.'; end if;
   until_date:=(p_payload->>'until')::date;days:=case when repeat_kind='daily' then 1 else 7 end;
   if until_date<dt or (until_date-dt)/days+1>366 then raise exception 'Choose a repeat period of up to 366 occurrences.'; end if;
   series:=gen_random_uuid()::text;
  end if;
  while dt<=until_date loop
   x:=clean||jsonb_build_object('id',gen_random_uuid()::text,'date',to_char(dt,'YYYY-MM-DD'),'status','open');
   if series is not null then x:=x||jsonb_build_object('seriesId',series,'repeat',repeat_kind,'repeatUntil',to_char(until_date,'YYYY-MM-DD'),'occurrenceDate',to_char(dt,'YYYY-MM-DD')); end if;
   arr:=arr||jsonb_build_array(x);dt:=dt+days;
  end loop;
  if jsonb_array_length(doc->'tasks')+jsonb_array_length(arr)>10000 then raise exception 'This circle has reached its plan limit.'; end if;
  doc:=jsonb_set(doc,'{tasks}',doc->'tasks'||arr);
 elsif p_action in ('edit_task','claim','complete','remove_task') then
  if p_action='edit_task' then
   if target->>'status'='done' then raise exception 'Reopen this plan before editing it.'; end if;
   days:=(clean->>'date')::date-(target->>'date')::date;
  end if;
  for x in select value from jsonb_array_elements(doc->'tasks') loop
   if x->>'id'=target_id or (p_action in ('edit_task','remove_task') and scope='future' and target->>'seriesId' is not null and x->>'seriesId'=target->>'seriesId' and coalesce(x->>'occurrenceDate',x->>'date')>=coalesce(target->>'occurrenceDate',target->>'date') and x->>'status'='open') then
    if p_action='remove_task' then continue;
    elsif p_action='edit_task' then
     dt:=(x->>'date')::date+days;x:=x||clean||jsonb_build_object('date',to_char(dt,'YYYY-MM-DD'));
     if scope='future' and x->>'repeatUntil' is not null then x:=x||jsonb_build_object('repeatUntil',to_char((x->>'repeatUntil')::date+days,'YYYY-MM-DD')); end if;
    elsif p_action='claim' then
     if x->>'status'<>'open' or coalesce(x->>'assignee','')<>'' then raise exception 'This plan is already assigned or complete.'; end if;
     x:=x||jsonb_build_object('assignee',actor);
    elsif p_action='complete' then
     if x->>'status'='done' then x:=(x-'doneBy'-'doneAt')||jsonb_build_object('status','open');
     else x:=x||jsonb_build_object('status','done','doneBy',actor,'doneAt',now()); end if;
    end if;
   end if;
   arr:=arr||jsonb_build_array(x);
  end loop;
  doc:=jsonb_set(doc,'{tasks}',arr);
 elsif p_action='add_update' then
  if length(trim(coalesce(p_payload->>'body',''))) not between 1 and 1000 or coalesce(p_payload->>'kind','') not in ('note','visit','heads') then raise exception 'Write a valid update of up to 1,000 characters.'; end if;
  if jsonb_array_length(doc->'updates')>=10000 then raise exception 'This circle has reached its update limit.'; end if;
  x:=jsonb_build_object('id',gen_random_uuid()::text,'body',trim(p_payload->>'body'),'kind',p_payload->>'kind','author',actor,'createdAt',now(),'seen','[]'::jsonb);
  doc:=jsonb_set(doc,'{updates}',jsonb_build_array(x)||(doc->'updates'));
 elsif p_action='seen' then
  for x in select value from jsonb_array_elements(doc->'updates') loop
   if x->>'id'=target_id then
    n:=n+1;
    if (x->'seen')?actor then x:=jsonb_set(x,'{seen}',(x->'seen')-actor);else x:=jsonb_set(x,'{seen}',(x->'seen')||jsonb_build_array(actor));end if;
   end if;arr:=arr||jsonb_build_array(x);
  end loop;
  if n=0 then raise exception 'This update is no longer available.'; end if;
  doc:=jsonb_set(doc,'{updates}',arr);
 elsif p_action='profile' then
  name:=trim(coalesce(p_payload->>'name',''));
  if length(name) not between 1 and 40 or length(coalesce(p_payload->>'preferences',''))>1000 or length(coalesce(p_payload->>'visitNotes',''))>1000 then raise exception 'Check the name and care notes.'; end if;
  doc:=jsonb_set(doc,'{person}',jsonb_build_object('name',name,'preferences',trim(coalesce(p_payload->>'preferences','')),'visitNotes',trim(coalesce(p_payload->>'visitNotes',''))));
  for x in select value from jsonb_array_elements(doc->'members') loop
   if x->>'relative'='true' then x:=x||jsonb_build_object('name',name);end if;arr:=arr||jsonb_build_array(x);
  end loop;doc:=jsonb_set(doc,'{members}',arr);
 elsif p_action in ('add_member','edit_member') then
  if c.owner_id<>auth.uid() and (p_action='add_member' or target_id<>actor) then raise exception 'Only the organiser can add people or edit another person.'; end if;
  name:=trim(coalesce(p_payload->>'name',''));
  if length(name) not between 1 and 40 or length(coalesce(p_payload->>'role',''))>70 or length(coalesce(p_payload->>'availability',''))>160 then raise exception 'Check the person’s details.'; end if;
  clean:=jsonb_build_object('name',name,'role',trim(coalesce(p_payload->>'role','')),'availability',trim(coalesce(p_payload->>'availability','')));
  if p_action='add_member' then
   if jsonb_array_length(doc->'members')>=50 then raise exception 'A circle can have up to 50 people.'; end if;
   arr:=(doc->'members')||jsonb_build_array(clean||jsonb_build_object('id',gen_random_uuid()::text,'colour','purple'));
  else
   for x in select value from jsonb_array_elements(doc->'members') loop
    if x->>'id'=target_id and coalesce(x->>'inactive','false')<>'true' then x:=x||clean;n:=n+1;end if;
    arr:=arr||jsonb_build_array(x);
   end loop;
   if n=0 then raise exception 'This person is no longer active in the circle.'; end if;
  end if;doc:=jsonb_set(doc,'{members}',arr);
 else raise exception 'Unknown action.';
 end if;
 update public.together_circles set data=doc,revision=revision+1,updated_at=now() where id=p_circle;
 return public.together_get(p_circle);
end $$;

create function public.together_invite(p_circle uuid,p_member text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.together_circles; token text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
 select * into c from public.together_circles where id=p_circle for update;
 perform together_private.actor(p_circle);
 if c.owner_id<>auth.uid() then raise exception 'Only the organiser can invite people.';end if;
 if not exists(select 1 from jsonb_array_elements(c.data->'members') m where m->>'id'=p_member and coalesce(m->>'inactive','false')<>'true') then raise exception 'Add this person to the circle first.';end if;
 if exists(select 1 from public.together_memberships where circle_id=p_circle and member_id=p_member) then raise exception 'This person has already joined.';end if;
 update public.together_invites set revoked_at=now() where circle_id=p_circle and member_id=p_member and used_at is null;
 insert into public.together_invites(circle_id,member_id,token_hash) values(p_circle,p_member,encode(sha256(convert_to(token,'UTF8')),'hex'));
 return jsonb_build_object('token',token,'expiresAt',now()+interval '7 days');
end $$;
create function public.together_join(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare inv public.together_invites; cid uuid;
begin
 if auth.uid() is null then raise exception 'Sign in before joining a circle.';end if;
 if length(p_token)>100 then raise exception 'Invitation is invalid or expired.';end if;
 select circle_id into cid from public.together_invites where token_hash=encode(sha256(convert_to(trim(p_token),'UTF8')),'hex');
 -- Lock order matches invitation and revocation: circle, then invitation.
 perform 1 from public.together_circles where id=cid for update;
 select * into inv from public.together_invites where circle_id=cid and token_hash=encode(sha256(convert_to(trim(p_token),'UTF8')),'hex') and used_at is null and revoked_at is null and expires_at>now() for update;
 if inv.id is null then raise exception 'Invitation is invalid or expired.';end if;
 if exists(select 1 from public.together_memberships where circle_id=cid and user_id=auth.uid()) then raise exception 'You have already joined this circle.';end if;
 insert into public.together_memberships values(cid,auth.uid(),inv.member_id);
 update public.together_invites set used_at=now() where id=inv.id;
 update public.together_circles set revision=revision+1,updated_at=now() where id=cid;
 return public.together_get(cid);
end $$;
create function public.together_revoke(p_circle uuid,p_member text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.together_circles; actor text; data jsonb; arr jsonb:='[]';x jsonb;
begin
 select * into c from public.together_circles where id=p_circle for update;
 actor:=together_private.actor(p_circle);
 if c.owner_id<>auth.uid() or actor=p_member then raise exception 'Only the organiser can remove another person’s access.';end if;
 delete from public.together_memberships where circle_id=p_circle and member_id=p_member;
 update public.together_invites set revoked_at=now() where circle_id=p_circle and member_id=p_member and used_at is null;
 update public.together_circles set revision=revision+1,updated_at=now() where id=p_circle;
 -- Keep the person and past records so the audit trail remains readable.
 return public.together_get(p_circle);
end $$;
revoke all on all functions in schema together_private from public,anon,authenticated;
revoke all on function public.together_get(uuid),public.together_list(),public.together_create(text,text),public.together_mutate(uuid,bigint,text,jsonb),public.together_invite(uuid,text),public.together_join(text),public.together_revoke(uuid,text) from public,anon;
grant execute on function public.together_get(uuid),public.together_list(),public.together_create(text,text),public.together_mutate(uuid,bigint,text,jsonb),public.together_invite(uuid,text),public.together_join(text),public.together_revoke(uuid,text) to authenticated;
