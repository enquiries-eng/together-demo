import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const users=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'];
await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated,anon;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
for(const id of users)await db.query('insert into auth.users values($1)',[id]);
for(const file of ['202612070001_together.sql','202612080001_coordination.sql'])await db.exec(await readFile(new URL('./supabase/migrations/'+file,import.meta.url),'utf8'));
async function asUser(i){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[users[i]||'']);await db.exec('set role authenticated');}
async function rpc(name,params=[]){const placeholders=params.map((_,i)=>`$${i+1}`).join(',');return (await db.query(`select public.${name}(${placeholders}) as result`,params)).rows[0].result;}
const input={title:'Weekly visit',date:'2026-12-07',time:'12:30',assignee:'',kind:'visit',notes:'Fictional test',repeat:'weekly',until:'2026-12-21'};
let circle,invite,guestMember;
test('private-circle authorisation, atomic updates, invitations and revocation',async t=>{
 await t.test('new circles contain only supplied names, and anonymous access is denied',async()=>{
  await asUser(0);circle=await rpc('together_create',['Relative','Organiser']);assert.equal(circle.data.tasks.length,0);assert.equal(circle.isOwner,true);assert.equal(circle.data.members.length,2);
  await db.exec('set role anon');await assert.rejects(rpc('together_get',[circle.id]),/permission denied/);
 });
 await t.test('another signed-in user cannot read the circle or its underlying rows',async()=>{
  await asUser(2);await assert.rejects(rpc('together_get',[circle.id]),/access/);assert.deepEqual(await rpc('together_list'),[]);await assert.rejects(db.query('select * from public.together_circles'),/permission denied/);
 });
 await t.test('server validates repeat dates before mutation and generates separate occurrences',async()=>{
  await asUser(0);await assert.rejects(rpc('together_mutate',[circle.id,circle.revision,'add_task',{...input,until:'2026-02-31'}]));let unchanged=await rpc('together_get',[circle.id]);assert.equal(unchanged.revision,circle.revision);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'add_task',input]);assert.deepEqual(circle.data.tasks.map(t=>t.date),['2026-12-07','2026-12-14','2026-12-21']);
 });
 await t.test('stale changes are rejected and completion records use the authenticated actor',async()=>{
  await asUser(0);const stale=circle.revision;const id=circle.data.tasks[0].id;circle=await rpc('together_mutate',[circle.id,stale,'claim',{id,assignee:'spoofed'}]);assert.equal(circle.data.tasks[0].assignee,circle.data.activeMember);
  await assert.rejects(rpc('together_mutate',[circle.id,stale,'complete',{id}]),/changed/);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'complete',{id,doneBy:'spoofed'}]);assert.equal(circle.data.tasks[0].doneBy,circle.data.activeMember);
 });
 await t.test('editing remaining repeats keeps completed history unchanged',async()=>{
  const done=structuredClone(circle.data.tasks[0]);const id=circle.data.tasks[1].id;
  circle=await rpc('together_mutate',[circle.id,circle.revision,'edit_task',{...input,id,date:'2026-12-15',time:'13:00',scope:'future'}]);assert.deepEqual(circle.data.tasks[0],done);assert.deepEqual(circle.data.tasks.slice(1).map(t=>t.date),['2026-12-15','2026-12-22']);
 });
 await t.test('invites are hashed, private, single-use and bound to a member',async()=>{
  circle=await rpc('together_mutate',[circle.id,circle.revision,'add_member',{name:'Helper',role:'Family',availability:''}]);guestMember=circle.data.members.at(-1).id;invite=await rpc('together_invite',[circle.id,guestMember]);
  await db.exec('reset role');const stored=(await db.query('select token_hash from public.together_invites')).rows[0].token_hash;assert.notEqual(stored,invite.token);assert.equal(stored.length,64);
  await asUser(1);const guest=await rpc('together_join',[invite.token]);assert.equal(guest.data.activeMember,guestMember);assert.equal(guest.isOwner,false);
  await asUser(2);await assert.rejects(rpc('together_join',[invite.token]),/invalid or expired/);
 });
 await t.test('members cannot invite others or forge update authors and acknowledgements',async()=>{
  await asUser(1);circle=await rpc('together_get',[circle.id]);await assert.rejects(rpc('together_invite',[circle.id,circle.data.members[1].id]),/organiser/);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'add_update',{body:'Fictional visit note',kind:'visit',author:'spoofed'}]);assert.equal(circle.data.updates[0].author,guestMember);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'seen',{id:circle.data.updates[0].id,member:'spoofed'}]);assert.deepEqual(circle.data.updates[0].seen,[guestMember]);
  await assert.rejects(rpc('together_mutate',[circle.id,circle.revision,'add_member',{name:'Uninvited'}]),/organiser/);
 });
 await t.test('confirmations, cover and plan-linked notes are authorised and survive sharing',async()=>{
  await asUser(0);circle=await rpc('together_get',[circle.id]);const owner=circle.data.activeMember;
  circle=await rpc('together_mutate',[circle.id,circle.revision,'add_task',{...input,repeat:'none',assignee:owner,timing:'flexible',saveRoutine:'yes'}]);let plan=circle.data.tasks.at(-1),id=plan.id;assert.equal(plan.confirmedAt,undefined);assert.equal(circle.data.routines.length,1);assert.equal(plan.updatedBy,owner);
  await asUser(1);await assert.rejects(rpc('together_mutate',[circle.id,circle.revision,'confirm',{id,confirmedBy:owner}]),/person assigned/);
  await asUser(0);circle=await rpc('together_mutate',[circle.id,circle.revision,'confirm',{id,confirmedBy:'spoofed',confirmedAt:'1999-01-01'}]);plan=circle.data.tasks.at(-1);assert.equal(plan.confirmedBy,owner);assert.notEqual(plan.confirmedAt,'1999-01-01');const confirmed=plan.confirmedAt;
  circle=await rpc('together_mutate',[circle.id,circle.revision,'edit_task',{...plan,id,notes:'Bring bananas'}]);assert.equal(circle.data.tasks.at(-1).confirmedAt,confirmed);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'edit_task',{...plan,id,time:'13:00'}]);assert.equal(circle.data.tasks.at(-1).confirmedAt,undefined);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'cover',{id,coverRequestedBy:'spoofed'}]);plan=circle.data.tasks.at(-1);assert.equal(plan.assignee,'');assert.equal(plan.coverRequestedBy,owner);assert.equal(plan.confirmedAt,undefined);assert.equal(circle.data.updates[0].kind,'coordination');assert.equal(circle.data.updates[0].planId,id);
  const stale=circle.revision;await asUser(1);circle=await rpc('together_mutate',[circle.id,circle.revision,'claim',{id}]);plan=circle.data.tasks.at(-1);assert.equal(plan.confirmedBy,guestMember);assert.equal(plan.coverRequestedAt,undefined);assert.equal(plan.updatedBy,guestMember);
  await asUser(0);await assert.rejects(rpc('together_mutate',[circle.id,stale,'claim',{id}]),/changed/);await assert.rejects(rpc('together_mutate',[circle.id,circle.revision,'start',{id}]),/person assigned/);
  await asUser(1);circle=await rpc('together_mutate',[circle.id,circle.revision,'start',{id,startedBy:'spoofed'}]);assert.equal(circle.data.tasks.at(-1).startedBy,guestMember);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'add_update',{kind:'wellbeing',body:'Enjoyed the chat.',planId:id,author:'spoofed'}]);assert.equal(circle.data.updates[0].author,guestMember);assert.equal(circle.data.updates[0].planTitle,plan.title);assert.equal(circle.data.tasks.at(-1).updatedBy,guestMember);
  await assert.rejects(rpc('together_mutate',[circle.id,circle.revision,'add_update',{kind:'practical',body:'Note',planId:'outside-this-circle'}]),/no longer available/);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'requests',{requests:'Please call first.'}]);assert.equal(circle.data.person.requestsUpdatedBy,guestMember);
  circle=await rpc('together_mutate',[circle.id,circle.revision,'profile',{...circle.data.person,name:'Relative'}]);assert.equal(circle.data.person.requests,'Please call first.');
 });
 await t.test('revoked members lose read and write access immediately; other circles stay separate',async()=>{
  await asUser(0);circle=await rpc('together_revoke',[circle.id,guestMember]);await asUser(1);await assert.rejects(rpc('together_get',[circle.id]),/access/);await assert.rejects(rpc('together_mutate',[circle.id,circle.revision,'add_update',{body:'x',kind:'note'}]),/access/);
  const other=await rpc('together_create',['Other relative','Other organiser']);assert.equal(other.data.tasks.length,0);await asUser(0);await assert.rejects(rpc('together_get',[other.id]),/access/);
 });
 await t.test('replacement and expired invitation codes cannot be reused',async()=>{
  await asUser(0);const first=await rpc('together_invite',[circle.id,guestMember]);const second=await rpc('together_invite',[circle.id,guestMember]);await asUser(1);await assert.rejects(rpc('together_join',[first.token]),/invalid or expired/);
  await db.exec('reset role');await db.exec("update public.together_invites set expires_at=now()-interval '1 day' where used_at is null");await asUser(1);await assert.rejects(rpc('together_join',[second.token]),/invalid or expired/);
 });
});
test.after(()=>db.close());
