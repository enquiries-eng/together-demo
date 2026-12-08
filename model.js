export const KINDS = {visit:'Visit',appointment:'Appointment',errand:'Errand',meal:'Meal',call:'Check-in',other:'Other'};
export const UPDATE_KINDS = {practical:'Practical note',wellbeing:'How they are',coordination:'Plan update',note:'Family update',visit:'Visit note',heads:'Heads-up'};
export const dayKey = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const asDate = value => new Date(`${value}T12:00:00`);
export const shiftDay = (date,days) => {const d=asDate(date);d.setDate(d.getDate()+days);return dayKey(d);};
export const monday = date => {const d=asDate(date);return shiftDay(date,-((d.getDay()+6)%7));};
export const uid = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
export const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value||'') && !Number.isNaN(asDate(value).valueOf()) && dayKey(asDate(value))===value;
export function seed(today=dayKey()) {
 const yesterday=shiftDay(today,-1);
 const state={
  version:1, activeMember:'sarah', person:{name:'Margaret',initials:'MJ',preferences:'“I like to know who is popping round. A little company and a chat about the garden make my day.”',visitNotes:'Call before you visit. Margaret likes to choose what to have for lunch, and prefers appointments in the morning.'},
  members:[
   {id:'sarah',name:'Sarah',role:'Daughter',availability:'Most mornings · happy to organise appointments',colour:'green'},
   {id:'tom',name:'Tom',role:'Son',availability:'Lunchtimes and weekends',colour:'peach'},
   {id:'emma',name:'Emma',role:'Granddaughter',availability:'After 5pm · calls and shopping',colour:'purple'},
   {id:'margaret',name:'Margaret',role:'At the centre of this circle',availability:'Please check plans with me first',colour:'yellow',relative:true}
  ],
  tasks:[
   {id:'task-1',title:'A morning hello',kind:'call',date:today,time:'09:00',assignee:'sarah',notes:'A quick call to see how the morning is going.',status:'done',doneBy:'sarah',doneAt:`${today}T09:12:00`},
   {id:'task-2',title:'Lunch and a little company',kind:'visit',date:today,time:'12:30',assignee:'tom',notes:'Margaret would love some company over lunch. Ask what she fancies before bringing anything.',status:'open'},
   {id:'task-3',title:'Pick up a few groceries',kind:'errand',date:today,time:'15:00',assignee:'',notes:'Milk, bread and some fresh fruit. Check with Margaret before shopping.',status:'open'},
   {id:'task-4',title:'Evening catch-up',kind:'call',date:today,time:'18:00',assignee:'emma',notes:'A call after work. Ask how the visit went.',status:'open'},
   {id:'task-5',title:'Appointment and a lift home',kind:'appointment',date:shiftDay(today,1),time:'10:00',assignee:'sarah',notes:'Routine appointment at the local practice. Confirm the time with Margaret and bring her list of questions.',status:'open'},
   {id:'task-6',title:'Bring lunch and stay for a chat',kind:'meal',date:shiftDay(today,2),time:'12:00',assignee:'',notes:'Agree a meal with Margaret beforehand.',status:'open'},
   {id:'task-7',title:'A little time in the garden',kind:'visit',date:shiftDay(today,4),time:'14:00',assignee:'tom',notes:'Weather permitting. Margaret would like to show you the winter pots.',status:'open'},
   {id:'task-8',title:'Sunday family catch-up',kind:'visit',date:shiftDay(today,6),time:'11:00',assignee:'emma',notes:'Check who is joining before the visit.',status:'open'}
  ],
  updates:[
   {id:'update-1',author:'sarah',kind:'visit',body:'Lovely chat with Mum this morning. She’s looking forward to seeing Tom at lunch. Could whoever goes shopping check which fruit she’d like?',createdAt:`${today}T09:20:00`,seen:['emma']},
   {id:'update-2',author:'margaret',kind:'note',body:'The winter pots are looking lovely! I’d love a little help choosing bulbs when someone next visits.',createdAt:`${yesterday}T16:30:00`,seen:['sarah','tom']},
   {id:'update-3',author:'tom',kind:'heads',body:'I can cover Saturday morning this week if anyone needs a break. Just put me on the plan.',createdAt:`${yesterday}T12:10:00`,seen:['sarah']}
  ]
 };
 state.routines=[];
 state.person.requests='Please check which fruit I would like before shopping.';
 for(const t of state.tasks){
  t.timing=t.kind==='errand'?'flexible':'fixed';t.createdAt=`${yesterday}T08:00:00`;t.updatedAt=t.doneAt||t.createdAt;t.updatedBy=t.doneBy||'sarah';
  if(!t.assignee)t.unassignedSince=t.createdAt;
 }
 return state;
}
export function restore(raw,today=dayKey()) {
 const data=JSON.parse(raw);
 if(data?.version!==1 || !Array.isArray(data.members)||!data.members.length||!Array.isArray(data.tasks)||!Array.isArray(data.updates)||!data.person?.name)throw Error('Saved demo data is not recognised.');
 if(!data.members.some(m=>m.id===data.activeMember)) data.activeMember=data.members[0].id;
 if(data.members.some(m=>typeof m.id!=='string'||typeof m.name!=='string') || data.tasks.some(t=>!isDay(t.date)||!['open','done'].includes(t.status)||!KINDS[t.kind]) || data.updates.some(u=>!Array.isArray(u.seen)||!UPDATE_KINDS[u.kind]||typeof u.body!=='string'))throw Error('Saved demo data is incomplete.');
 // Old records keep their history. Unknown creation times are never backdated.
 data.routines=Array.isArray(data.routines)?data.routines:[];
 return data;
}
export function validatedTask(input,members) {
 const t={title:String(input.title||'').trim(),kind:String(input.kind||''),date:String(input.date||''),time:String(input.time||''),assignee:String(input.assignee||''),notes:String(input.notes||'').trim(),timing:input.timing||'fixed'};
 if(!t.title||t.title.length>100)throw Error('Add a short title for the plan (up to 100 characters).');
 if(!KINDS[t.kind])throw Error('Choose a plan type.');
 if(!isDay(t.date))throw Error('Choose a valid date.');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time))throw Error('Choose a valid time.');
 if(t.assignee&&!members.some(m=>m.id===t.assignee&&!m.inactive))throw Error('Choose someone from the circle.');
 if(!['fixed','flexible'].includes(t.timing))throw Error('Choose time-sensitive or flexible.');
 if(t.notes.length>1000)throw Error('Keep notes under 1,000 characters.');
 return t;
}
export function addTask(state,input){
 const clean=validatedTask(input,state.members),repeat=input.repeat||'none';
 if(!['none','daily','weekly'].includes(repeat))throw Error('Choose daily, weekly or does not repeat.');
 const dates=[clean.date];
 if(repeat!=='none'){
  if(!isDay(input.until)||input.until<clean.date)throw Error('Choose a repeat end date on or after the first date.');
  for(let d=shiftDay(clean.date,repeat==='daily'?1:7);d<=input.until;d=shiftDay(d,repeat==='daily'?1:7)){
   dates.push(d);if(dates.length>366)throw Error('Use a shorter repeat period (up to 366 occurrences).');
  }
 }
 const seriesId=repeat==='none'?null:uid('routine'),now=new Date().toISOString();
 if(input.saveRoutine==='yes'&&(state.routines||[]).length>=50)throw Error('Keep up to 50 usual plans. Remove an old one first.');
 const tasks=dates.map(date=>({...clean,date,id:uid('plan'),status:'open',createdAt:now,updatedAt:now,updatedBy:state.activeMember,...(!clean.assignee?{unassignedSince:now}:{}),...(seriesId?{seriesId,repeat,repeatUntil:input.until,occurrenceDate:date}:{})}));
 state.tasks.push(...tasks);
 if(input.saveRoutine==='yes'){
  state.routines??=[];
  state.routines.push({id:uid('usual'),title:clean.title,kind:clean.kind,time:clean.time,assignee:clean.assignee,timing:clean.timing,notes:clean.notes,weekday:asDate(clean.date).getDay()});
 }
 return tasks[0];
}
export function editTask(state,id,input){
 const t=state.tasks.find(t=>t.id===id);if(!t)throw Error('This plan is no longer available.');if(t.status==='done')throw Error('Reopen the plan before changing it.');
 const clean=validatedTask(input,state.members);
 const affected=input.scope==='future'&&t.seriesId?state.tasks.filter(x=>x.seriesId===t.seriesId&&(x.occurrenceDate||x.date)>=(t.occurrenceDate||t.date)&&x.status==='open'):[t];
 // UTC calendar dates avoid 23/25-hour daylight-saving days when rescheduling.
 const delta=Math.round((Date.parse(clean.date+'T12:00:00Z')-Date.parse(t.date+'T12:00:00Z'))/86400000);
 for(const x of affected){
  const date=shiftDay(x.date,delta),changed=['title','kind','time','assignee'].some(k=>x[k]!==clean[k])||x.date!==date||(x.timing||'fixed')!==clean.timing;
  if(input.scope==='future'&&x.repeatUntil)x.repeatUntil=shiftDay(x.repeatUntil,delta);
  if(changed)clearCommitment(x);
  if(!clean.assignee&&x.assignee)x.unassignedSince=new Date().toISOString();
  if(clean.assignee){delete x.unassignedSince;delete x.coverRequestedAt;delete x.coverRequestedBy;}
  Object.assign(x,clean,{date});touch(state,x);
 }
 return t;
}
export function removeTask(state,id,scope='one'){
 const t=state.tasks.find(t=>t.id===id);if(!t)throw Error('This plan is no longer available.');
 state.tasks=state.tasks.filter(x=>x.id!==id&&!(scope==='future'&&t.seriesId&&x.seriesId===t.seriesId&&x.status==='open'&&(x.occurrenceDate||x.date)>=(t.occurrenceDate||t.date)));
}
export const taskDateTime=t=>new Date(`${t.date}T${t.time}:00`);
export const taskDeadline=t=>t.timing==='flexible'?new Date(`${t.date}T23:59:59.999`):taskDateTime(t);
export const isOverdue=(t,now=new Date())=>t.status==='open'&&taskDeadline(t)<now;
export function daySummary(state,date=dayKey(),now=new Date()){
 const tasks=tasksOn(state,date),open=tasks.filter(t=>t.status==='open');
 return {total:tasks.length,assigned:tasks.filter(t=>!!t.assignee).length,confirmed:tasks.filter(t=>t.confirmedBy===t.assignee&&t.confirmedAt).length,completed:tasks.filter(t=>t.status==='done').length,unassigned:open.filter(t=>!t.assignee).length,overdue:state.tasks.filter(t=>isOverdue(t,now)).sort((a,b)=>taskDateTime(a)-taskDateTime(b)),nextVisit:state.tasks.filter(t=>t.status==='open'&&['visit','call'].includes(t.kind)&&taskDateTime(t)>=now).sort((a,b)=>taskDateTime(a)-taskDateTime(b))[0]||null,lastCheckIn:state.tasks.filter(t=>t.status==='done'&&['visit','call'].includes(t.kind)).sort((a,b)=>new Date(b.doneAt||taskDateTime(b))-new Date(a.doneAt||taskDateTime(a)))[0]||null};
}
const icsEscape=value=>String(value||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/[,;]/g,c=>'\\'+c).replace(/\r/g,'');
const utcStamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
export function calendarFile(tasks,reminder=30,now=new Date()){
 if(![0,15,30,60].includes(Number(reminder)))throw Error('Choose a valid reminder time.');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Together//Family plans//EN','CALSCALE:GREGORIAN'];
 for(const t of tasks.filter(t=>t.status==='open')){
  const start=taskDateTime(t),end=new Date(start.valueOf()+30*60000);
  lines.push('BEGIN:VEVENT',`UID:${t.id}@together.local`,`DTSTAMP:${utcStamp(now)}`,`DTSTART:${utcStamp(start)}`,`DTEND:${utcStamp(end)}`,`SUMMARY:${icsEscape(t.title)}`,`DESCRIPTION:${icsEscape('Together plan. Check the app for the current assignment and notes. Imported calendar entries do not update automatically.')}`);
  if(Number(reminder)>0)lines.push('BEGIN:VALARM',`TRIGGER:-PT${Number(reminder)}M`,'ACTION:DISPLAY','DESCRIPTION:Together plan reminder','END:VALARM');
  lines.push('END:VEVENT');
 }
 lines.push('END:VCALENDAR');
 // RFC 5545 folds content lines at 75 octets, without splitting a UTF-8 character.
 return lines.flatMap(line=>{const out=[];let part='',bytes=0;for(const char of line){const n=new TextEncoder().encode(char).length;if(bytes+n>75){out.push(part);part=' ';bytes=1;}part+=char;bytes+=n;}out.push(part);return out;}).join('\r\n')+'\r\n';
}
export function claimTask(state,id){
 const t=state.tasks.find(t=>t.id===id);if(!t||t.status!=='open'||t.assignee)throw Error('This plan already has someone covering it, or is complete.');
 const cover=!!t.coverRequestedAt;t.assignee=state.activeMember;clearCommitment(t);delete t.unassignedSince;delete t.coverRequestedAt;delete t.coverRequestedBy;
 confirmTask(state,id,cover?'Confirmed they can cover this plan.':'Confirmed they will take this plan.');return t;
}
export function completeTask(state,id){
 const t=state.tasks.find(t=>t.id===id);if(!t)throw Error('This plan is no longer available.');
 if(t.status==='done'){t.status='open';delete t.doneAt;delete t.doneBy;delete t.startedAt;delete t.startedBy;recordEvent(state,t,'Reopened the plan.');}
 else{t.status='done';t.doneBy=state.activeMember;t.doneAt=new Date().toISOString();delete t.coverRequestedAt;delete t.coverRequestedBy;recordEvent(state,t,'Marked the plan done.');}
 touch(state,t);return t;
}
export function tasksOn(state,date,filter='all'){return state.tasks.filter(t=>t.date===date&&(filter==='all'||filter==='mine'&&t.assignee===state.activeMember||filter==='help'&&!t.assignee&&t.status==='open'||filter==='done'&&t.status==='done')).sort((a,b)=>a.time.localeCompare(b.time));}
export const needsHelp=(state,from=dayKey())=>state.tasks.filter(t=>t.status==='open'&&!t.assignee&&t.date>=from).sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
export function addUpdate(state,input){
 const body=String(input.body||'').trim();if(!body||body.length>1000)throw Error('Write an update of up to 1,000 characters.');if(!UPDATE_KINDS[input.kind])throw Error('Choose an update type.');
 const t=input.planId?state.tasks.find(t=>t.id===input.planId):null;if(input.planId&&!t)throw Error('This plan is no longer available.');
 const update={id:uid('update'),author:state.activeMember,kind:input.kind,body,createdAt:new Date().toISOString(),seen:[],...(t?{planId:t.id,planTitle:t.title}:{})};state.updates.unshift(update);
 if(t)touch(state,t);return update;
}
export function toggleSeen(state,id){const u=state.updates.find(u=>u.id===id);if(!u)throw Error('This update is no longer available.');const i=u.seen.indexOf(state.activeMember);if(i<0)u.seen.push(state.activeMember);else u.seen.splice(i,1);return u;}

function touch(state,t){t.updatedBy=state.activeMember;t.updatedAt=new Date().toISOString();}
function clearCommitment(t){for(const key of ['confirmedAt','confirmedBy','startedAt','startedBy'])delete t[key];}
function recordEvent(state,t,body){return addUpdate(state,{kind:'coordination',body,planId:t.id});}
function ownedOpenTask(state,id){
 const t=state.tasks.find(t=>t.id===id);
 if(!t||t.status!=='open')throw Error('This plan is no longer open.');
 if(t.assignee!==state.activeMember)throw Error('Only the person assigned can confirm, start or request cover.');
 return t;
}
export function confirmTask(state,id,message='Confirmed they are going.'){
 const t=ownedOpenTask(state,id);if(t.confirmedAt&&t.confirmedBy===state.activeMember)return t;
 t.confirmedBy=state.activeMember;t.confirmedAt=new Date().toISOString();touch(state,t);recordEvent(state,t,message);return t;
}
export function startTask(state,id){
 const t=ownedOpenTask(state,id);if(t.startedAt)return t;
 t.confirmedBy=state.activeMember;t.confirmedAt??=new Date().toISOString();t.startedBy=state.activeMember;t.startedAt=new Date().toISOString();
 touch(state,t);recordEvent(state,t,'Started this plan.');return t;
}
export function requestCover(state,id){
 const t=ownedOpenTask(state,id);clearCommitment(t);
 t.assignee='';t.coverRequestedBy=state.activeMember;t.coverRequestedAt=new Date().toISOString();t.unassignedSince=t.coverRequestedAt;
 touch(state,t);recordEvent(state,t,'Needs cover. Can someone take this plan?');return t;
}
export function taskStage(t){
 if(t.status==='done')return 'Done';
 if(t.coverRequestedAt&&!t.assignee)return 'Cover requested';
 if(!t.assignee)return 'Open to anyone';
 if(t.startedAt&&t.startedBy===t.assignee)return 'In progress';
 if(t.confirmedAt&&t.confirmedBy===t.assignee)return 'Confirmed';
 return 'Assigned · to confirm';
}
export function unassignedHours(t,now=new Date()){
 if(t.status!=='open'||t.assignee)return 0;
 const since=new Date(t.unassignedSince||t.createdAt||'').valueOf();
 return Number.isFinite(since)?Math.max(0,(now.valueOf()-since)/3600000):0;
}
// These are in-app hints only, recalculated while the app is open. No delivery is implied.
export function reminderAudience(t,now=new Date()){
 if(t.status!=='open')return null;
 if(t.coverRequestedAt&&!t.assignee)return 'circle';
 if(!t.assignee)return unassignedHours(t,now)>=24&&t.date<=shiftDay(dayKey(now),7)?'circle':null;
 if(now.valueOf()>=taskDeadline(t).valueOf()+2*3600000)return 'circle';
 if(t.assignee&&now>=new Date(taskDateTime(t).valueOf()-30*60000))return 'assignee';
 return null;
}
export function inAppReminders(state,now=new Date()){
 return state.tasks.filter(t=>reminderAudience(t,now)==='circle'||reminderAudience(t,now)==='assignee'&&t.assignee===state.activeMember)
  .sort((a,b)=>Number(!!b.coverRequestedAt)-Number(!!a.coverRequestedAt)||taskDateTime(a)-taskDateTime(b));
}
export function dayCoverage(state,date){
 const tasks=tasksOn(state,date);
 return {total:tasks.length,covered:tasks.filter(t=>t.status==='done'||t.assignee&&t.confirmedAt&&t.confirmedBy===t.assignee).length,
  tentative:tasks.filter(t=>t.status==='open'&&t.assignee&&!(t.confirmedAt&&t.confirmedBy===t.assignee)).length,
  open:tasks.filter(t=>t.status==='open'&&!t.assignee).length};
}
export function routineInput(routine,from=dayKey()){
 if(!Number.isInteger(routine.weekday)||routine.weekday<0||routine.weekday>6)throw Error('This usual plan needs a valid weekday.');
 return {...routine,date:shiftDay(from,(routine.weekday-asDate(from).getDay()+7)%7),repeat:'none'};
}
export function removeRoutine(state,id){state.routines=(state.routines||[]).filter(r=>r.id!==id);}
export function setRequests(state,text){
 const requests=String(text||'').trim();if(requests.length>1000)throw Error('Keep requests under 1,000 characters.');
 Object.assign(state.person,{requests,requestsUpdatedBy:state.activeMember,requestsUpdatedAt:new Date().toISOString()});
}
