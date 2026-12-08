-- Apply after 202612070001_together.sql. Clear handoffs and structured notes.
-- All actors and timestamps are bound on the server; existing circle data is retained.
create or replace function together_private.task(input jsonb,members jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare d date; title text:=trim(coalesce(input->>'title','')); assignee text:=coalesce(input->>'assignee','');
begin
 if length(title) not between 1 and 100 then raise exception 'Add a title of up to 100 characters.'; end if;
 if coalesce(input->>'kind','') not in ('visit','appointment','errand','meal','call','other') then raise exception 'Choose a plan type.'; end if;
 if coalesce(input->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid date.'; end if;
 d:=(input->>'date')::date;
 if to_char(d,'YYYY-MM-DD')<>input->>'date' then raise exception 'Choose a valid date.'; end if;
 if coalesce(input->>'time','') !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Choose a valid time.'; end if;
 if assignee<>'' and not exists(select 1 from jsonb_array_elements(members) m where m->>'id'=assignee and coalesce(m->>'inactive','false')<>'true') then raise exception 'Choose an active person from this circle.'; end if;
 if coalesce(input->>'timing','fixed') not in ('fixed','flexible') then raise exception 'Choose time-sensitive or flexible.'; end if;
 if length(coalesce(input->>'notes',''))>1000 then raise exception 'Keep notes under 1,000 characters.'; end if;
 return jsonb_build_object('title',title,'kind',input->>'kind','date',input->>'date','time',input->>'time','assignee',assignee,'timing',coalesce(input->>'timing','fixed'),'notes',trim(coalesce(input->>'notes','')));
end $$;
create or replace function public.together_mutate(p_circle uuid,p_revision bigint,p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor text; c public.together_circles; doc jsonb; arr jsonb:='[]'; x jsonb; target jsonb; clean jsonb;
 target_id text:=p_payload->>'id'; i integer; days integer; dt date; until_date date; repeat_kind text; series text; scope text:=coalesce(p_payload->>'scope','one'); n integer:=0; name text; note_text text; note_plan jsonb; old_x jsonb;
begin
 -- Lock first; recheck membership after acquiring the same lock used by revocation.
 select * into c from public.together_circles where id=p_circle for update;
 actor:=together_private.actor(p_circle);
 if p_revision is null or c.revision<>p_revision then raise exception 'The circle changed on another device. Refresh and try again.'; end if;
 if p_payload is null or octet_length(p_payload::text)>16384 then raise exception 'This change is too large.'; end if;
 doc:=c.data;
 if p_action in ('add_task','edit_task') then clean:=together_private.task(p_payload,doc->'members'); end if;
 if p_action in ('edit_task','claim','complete','remove_task','confirm','start','cover') then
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
   x:=clean||jsonb_build_object('id',gen_random_uuid()::text,'date',to_char(dt,'YYYY-MM-DD'),'status','open','createdAt',now(),'updatedAt',now(),'updatedBy',actor);
   if clean->>'assignee'='' then x:=x||jsonb_build_object('unassignedSince',now());end if;
   if series is not null then x:=x||jsonb_build_object('seriesId',series,'repeat',repeat_kind,'repeatUntil',to_char(until_date,'YYYY-MM-DD'),'occurrenceDate',to_char(dt,'YYYY-MM-DD')); end if;
   arr:=arr||jsonb_build_array(x);dt:=dt+days;
  end loop;
  if jsonb_array_length(doc->'tasks')+jsonb_array_length(arr)>10000 then raise exception 'This circle has reached its plan limit.'; end if;
  doc:=jsonb_set(doc,'{tasks}',doc->'tasks'||arr);
  if p_payload->>'saveRoutine'='yes' then
   if jsonb_array_length(coalesce(doc->'routines','[]'))>=50 then raise exception 'Keep up to 50 usual plans.';end if;
   x:=(clean-'date')||jsonb_build_object('id',gen_random_uuid()::text,'weekday',extract(dow from (clean->>'date')::date)::integer);
   doc:=jsonb_set(doc,'{routines}',coalesce(doc->'routines','[]')||jsonb_build_array(x));
  end if;
 elsif p_action in ('edit_task','claim','complete','remove_task','confirm','start','cover') then
  if p_action in ('confirm','start','cover') then
   if target->>'status'<>'open' then raise exception 'This plan is no longer open.';end if;
   if target->>'assignee'<>actor then raise exception 'Only the person assigned can confirm, start or request cover.';end if;
   if (p_action='confirm' and target->>'confirmedBy'=actor and target->>'confirmedAt' is not null) or (p_action='start' and target->>'startedBy'=actor and target->>'startedAt' is not null) then return public.together_get(p_circle);end if;
  end if;
  if p_action='edit_task' then
   if target->>'status'='done' then raise exception 'Reopen this plan before editing it.'; end if;
   days:=(clean->>'date')::date-(target->>'date')::date;
  end if;
  for x in select value from jsonb_array_elements(doc->'tasks') loop
   if x->>'id'=target_id or (p_action in ('edit_task','remove_task') and scope='future' and target->>'seriesId' is not null and x->>'seriesId'=target->>'seriesId' and coalesce(x->>'occurrenceDate',x->>'date')>=coalesce(target->>'occurrenceDate',target->>'date') and x->>'status'='open') then
    if p_action='remove_task' then continue;
    elsif p_action='edit_task' then
     old_x:=x;dt:=(x->>'date')::date+days;
     if x->>'title'<>clean->>'title' or x->>'kind'<>clean->>'kind' or x->>'time'<>clean->>'time' or x->>'assignee'<>clean->>'assignee' or coalesce(x->>'timing','fixed')<>clean->>'timing' or days<>0 then
      x:=x-array['confirmedAt','confirmedBy','startedAt','startedBy'];
     end if;
     if clean->>'assignee'<>'' then x:=x-array['unassignedSince','coverRequestedAt','coverRequestedBy'];
     elsif coalesce(old_x->>'assignee','')<>'' then x:=x||jsonb_build_object('unassignedSince',now());end if;
     x:=x||clean||jsonb_build_object('date',to_char(dt,'YYYY-MM-DD'));
     if scope='future' and x->>'repeatUntil' is not null then x:=x||jsonb_build_object('repeatUntil',to_char((x->>'repeatUntil')::date+days,'YYYY-MM-DD')); end if;
    elsif p_action='claim' then
     if x->>'status'<>'open' or coalesce(x->>'assignee','')<>'' then raise exception 'This plan is already assigned or complete.'; end if;
     note_text:=case when x->>'coverRequestedAt' is not null then 'Confirmed they can cover this plan.' else 'Confirmed they will take this plan.' end;
     x:=(x-array['unassignedSince','coverRequestedAt','coverRequestedBy','startedAt','startedBy'])||jsonb_build_object('assignee',actor,'confirmedBy',actor,'confirmedAt',now());
    elsif p_action='complete' then
     if x->>'status'='done' then x:=(x-array['doneBy','doneAt','startedAt','startedBy'])||jsonb_build_object('status','open');note_text:='Reopened the plan.';
     else x:=(x-array['coverRequestedAt','coverRequestedBy'])||jsonb_build_object('status','done','doneBy',actor,'doneAt',now());note_text:='Marked the plan done.'; end if;
    elsif p_action='confirm' then
     x:=x||jsonb_build_object('confirmedBy',actor,'confirmedAt',now());note_text:='Confirmed they are going.';
    elsif p_action='start' then
     x:=x||jsonb_build_object('confirmedBy',actor,'confirmedAt',coalesce(x->>'confirmedAt',now()::text),'startedBy',actor,'startedAt',now());note_text:='Started this plan.';
    elsif p_action='cover' then
     x:=(x-array['confirmedAt','confirmedBy','startedAt','startedBy'])||jsonb_build_object('assignee','','coverRequestedAt',now(),'coverRequestedBy',actor,'unassignedSince',now());note_text:='Needs cover. Can someone take this plan?';
    end if;
    x:=x||jsonb_build_object('updatedAt',now(),'updatedBy',actor);
   end if;
   arr:=arr||jsonb_build_array(x);
  end loop;
  doc:=jsonb_set(doc,'{tasks}',arr);
  if note_text is not null then
   x:=jsonb_build_object('id',gen_random_uuid()::text,'kind','coordination','body',note_text,'planId',target_id,'planTitle',target->>'title','author',actor,'createdAt',now(),'seen','[]'::jsonb);
   doc:=jsonb_set(doc,'{updates}',jsonb_build_array(x)||(doc->'updates'));
  end if;
 elsif p_action='add_update' then
  if length(trim(coalesce(p_payload->>'body',''))) not between 1 and 1000 or coalesce(p_payload->>'kind','') not in ('note','visit','heads','practical','wellbeing') then raise exception 'Write a valid update of up to 1,000 characters.'; end if;
  if jsonb_array_length(doc->'updates')>=10000 then raise exception 'This circle has reached its update limit.'; end if;
  x:=jsonb_build_object('id',gen_random_uuid()::text,'body',trim(p_payload->>'body'),'kind',p_payload->>'kind','author',actor,'createdAt',now(),'seen','[]'::jsonb);
  if coalesce(p_payload->>'planId','')<>'' then
   select value into note_plan from jsonb_array_elements(doc->'tasks') where value->>'id'=p_payload->>'planId';
   if note_plan is null then raise exception 'This plan is no longer available.';end if;
   x:=x||jsonb_build_object('planId',note_plan->>'id','planTitle',note_plan->>'title');
   select jsonb_agg(case when value->>'id'=note_plan->>'id' then value||jsonb_build_object('updatedAt',now(),'updatedBy',actor) else value end) into arr from jsonb_array_elements(doc->'tasks');
   doc:=jsonb_set(doc,'{tasks}',arr);
  end if;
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
 elsif p_action='requests' then
  if length(coalesce(p_payload->>'requests',''))>1000 then raise exception 'Keep requests under 1,000 characters.';end if;
  doc:=jsonb_set(doc,'{person}',(doc->'person')||jsonb_build_object('requests',trim(coalesce(p_payload->>'requests','')),'requestsUpdatedBy',actor,'requestsUpdatedAt',now()));
 elsif p_action='remove_routine' then
  select coalesce(jsonb_agg(value),'[]') into arr from jsonb_array_elements(coalesce(doc->'routines','[]')) where value->>'id'<>target_id;
  doc:=jsonb_set(doc,'{routines}',arr);
 elsif p_action='profile' then
  name:=trim(coalesce(p_payload->>'name',''));
  if length(name) not between 1 and 40 or length(coalesce(p_payload->>'preferences',''))>1000 or length(coalesce(p_payload->>'visitNotes',''))>1000 then raise exception 'Check the name and care notes.'; end if;
  doc:=jsonb_set(doc,'{person}',(doc->'person')||jsonb_build_object('name',name,'preferences',trim(coalesce(p_payload->>'preferences','')),'visitNotes',trim(coalesce(p_payload->>'visitNotes',''))));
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

revoke all on function together_private.task(jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.together_mutate(uuid,bigint,text,jsonb) from public,anon;
grant execute on function public.together_mutate(uuid,bigint,text,jsonb) to authenticated;
