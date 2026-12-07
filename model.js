export const KINDS = {visit:'Visit',appointment:'Appointment',errand:'Errand',meal:'Meal',call:'Check-in',other:'Other'};
export const UPDATE_KINDS = {note:'Family update',visit:'Visit note',heads:'Heads-up'};
export const dayKey = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const asDate = value => new Date(`${value}T12:00:00`);
export const shiftDay = (date,days) => {const d=asDate(date);d.setDate(d.getDate()+days);return dayKey(d);};
export const monday = date => {const d=asDate(date);return shiftDay(date,-((d.getDay()+6)%7));};
export const uid = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
export const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value||'') && !Number.isNaN(asDate(value).valueOf()) && dayKey(asDate(value))===value;
export function seed(today=dayKey()) {
 const yesterday=shiftDay(today,-1);
 return {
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
}
export function restore(raw,today=dayKey()) {
 const data=JSON.parse(raw);
 if(data?.version!==1 || !Array.isArray(data.members)||!data.members.length||!Array.isArray(data.tasks)||!Array.isArray(data.updates)||!data.person?.name)throw Error('Saved demo data is not recognised.');
 if(!data.members.some(m=>m.id===data.activeMember)) data.activeMember=data.members[0].id;
 if(data.members.some(m=>typeof m.id!=='string'||typeof m.name!=='string') || data.tasks.some(t=>!isDay(t.date)||!['open','done'].includes(t.status)||!KINDS[t.kind]) || data.updates.some(u=>!Array.isArray(u.seen)||!UPDATE_KINDS[u.kind]||typeof u.body!=='string'))throw Error('Saved demo data is incomplete.');
 return data;
}
export function validatedTask(input,members) {
 const t={title:String(input.title||'').trim(),kind:String(input.kind||''),date:String(input.date||''),time:String(input.time||''),assignee:String(input.assignee||''),notes:String(input.notes||'').trim()};
 if(!t.title||t.title.length>100)throw Error('Add a short title for the plan (up to 100 characters).');
 if(!KINDS[t.kind])throw Error('Choose a plan type.');
 if(!isDay(t.date))throw Error('Choose a valid date.');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time))throw Error('Choose a valid time.');
 if(t.assignee&&!members.some(m=>m.id===t.assignee))throw Error('Choose someone from the circle.');
 if(t.notes.length>1000)throw Error('Keep notes under 1,000 characters.');
 return t;
}
export function addTask(state,input){const t={...validatedTask(input,state.members),id:uid('plan'),status:'open'};state.tasks.push(t);return t;}
export function editTask(state,id,input){const t=state.tasks.find(t=>t.id===id);if(!t)throw Error('This plan is no longer available.');if(t.status==='done')throw Error('Reopen the plan before changing it.');Object.assign(t,validatedTask(input,state.members));return t;}
export function claimTask(state,id){const t=state.tasks.find(t=>t.id===id);if(!t||t.status!=='open'||t.assignee)throw Error('This plan already has someone covering it, or is complete.');t.assignee=state.activeMember;return t;}
export function completeTask(state,id){const t=state.tasks.find(t=>t.id===id);if(!t)throw Error('This plan is no longer available.');if(t.status==='done'){t.status='open';delete t.doneAt;delete t.doneBy;}else{t.status='done';t.doneBy=state.activeMember;t.doneAt=new Date().toISOString();}return t;}
export function tasksOn(state,date,filter='all'){return state.tasks.filter(t=>t.date===date&&(filter==='all'||filter==='mine'&&t.assignee===state.activeMember||filter==='help'&&!t.assignee&&t.status==='open'||filter==='done'&&t.status==='done')).sort((a,b)=>a.time.localeCompare(b.time));}
export const needsHelp=(state,from=dayKey())=>state.tasks.filter(t=>t.status==='open'&&!t.assignee&&t.date>=from).sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
export function addUpdate(state,input){const body=String(input.body||'').trim();if(!body||body.length>1000)throw Error('Write an update of up to 1,000 characters.');if(!UPDATE_KINDS[input.kind])throw Error('Choose an update type.');const update={id:uid('update'),author:state.activeMember,kind:input.kind,body,createdAt:new Date().toISOString(),seen:[]};state.updates.unshift(update);return update;}
export function toggleSeen(state,id){const u=state.updates.find(u=>u.id===id);if(!u)throw Error('This update is no longer available.');const i=u.seen.indexOf(state.activeMember);if(i<0)u.seen.push(state.activeMember);else u.seen.splice(i,1);return u;}
