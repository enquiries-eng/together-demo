import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,addTask,editTask,claimTask,completeTask,tasksOn,needsHelp,addUpdate,toggleSeen,restore,shiftDay,monday,removeTask,isOverdue,daySummary,calendarFile} from './model.js';
const day='2026-12-07';
test('a volunteer can claim and finish an uncovered plan without changing other plans',()=>{const state=seed(day);const before=structuredClone(state.tasks.find(t=>t.id==='task-2'));claimTask(state,'task-3');assert.equal(state.tasks.find(t=>t.id==='task-3').assignee,'sarah');state.activeMember='tom';assert.throws(()=>claimTask(state,'task-3'));assert.deepEqual(state.tasks.find(t=>t.id==='task-2'),before);completeTask(state,'task-3');const t=state.tasks.find(t=>t.id==='task-3');assert.equal(t.doneBy,'tom');assert.equal(t.assignee,'sarah');assert.ok(!needsHelp(state,day).some(x=>x.id===t.id));completeTask(state,t.id);assert.equal(t.status,'open');assert.equal(t.doneBy,undefined);});
test('planning validates dates and people before mutating the circle',()=>{const state=seed(day),count=state.tasks.length;const input={title:'A visit',date:day,time:'16:00',assignee:'sarah',kind:'visit',notes:'Confirm first'};for(const patch of [{date:'2026-02-31'},{assignee:'unknown'},{time:'25:00'},{title:'   '}])assert.throws(()=>addTask(state,{...input,...patch}));assert.equal(state.tasks.length,count);const t=addTask(state,input);assert.equal(tasksOn(state,day,'mine').filter(x=>x.id===t.id).length,1);editTask(state,t.id,{...input,assignee:'emma',date:shiftDay(day,1)});assert.ok(!tasksOn(state,day).some(x=>x.id===t.id));assert.equal(tasksOn(state,shiftDay(day,1)).find(x=>x.id===t.id).assignee,'emma');completeTask(state,t.id);assert.throws(()=>editTask(state,t.id,input));});
test('visit updates and seen acknowledgements survive storage without duplicate reactions',()=>{const state=seed(day);const u=addUpdate(state,{kind:'visit',body:'  A lovely visit.  '});assert.equal(u.body,'A lovely visit.');assert.equal(u.author,'sarah');state.activeMember='emma';toggleSeen(state,u.id);assert.deepEqual(u.seen,['emma']);toggleSeen(state,u.id);assert.deepEqual(u.seen,[]);toggleSeen(state,u.id);const restored=restore(JSON.stringify(state));assert.deepEqual(restored.updates[0].seen,['emma']);assert.throws(()=>restore('{"version":9}'));assert.throws(()=>addUpdate(state,{kind:'unknown',body:'x'}));});
test('weekly navigation handles month and year changes',()=>{assert.equal(shiftDay('2026-12-31',1),'2027-01-01');assert.equal(shiftDay('2027-01-01',-1),'2026-12-31');assert.equal(monday('2027-01-03'),'2026-12-28');assert.equal(monday(day),day);});
test('assignment and completion are independent and overdue excludes completed tasks',()=>{
 const state=seed(day),now=new Date(`${day}T14:00:00`),s=daySummary(state,day,now);
 assert.deepEqual([s.total,s.assigned,s.completed,s.unassigned],[4,3,1,1]);
 assert.deepEqual(s.overdue.map(t=>t.id),['task-2']);assert.equal(s.nextVisit.id,'task-4');assert.equal(s.lastCheckIn.id,'task-1');
 completeTask(state,'task-3');const after=daySummary(state,day,now);assert.equal(after.assigned,3);assert.equal(after.completed,2);assert.equal(after.unassigned,0);
 assert.equal(isOverdue({...state.tasks[1],date:'2026-12-06'},now),true);assert.equal(isOverdue({...state.tasks[1],time:'14:00'},now),false);
});
test('daily repeats cross year boundaries, survive storage and reject oversized or invalid ranges atomically',()=>{
 const state=seed(day),input={title:'Daily check-in',kind:'call',date:'2026-12-30',time:'10:00',assignee:'tom',repeat:'daily',until:'2027-01-02'};
 const t=addTask(state,input);const dates=state.tasks.filter(x=>x.seriesId===t.seriesId).map(x=>x.date);assert.deepEqual(dates,['2026-12-30','2026-12-31','2027-01-01','2027-01-02']);
 assert.equal(restore(JSON.stringify(state)).tasks.at(-1).seriesId,t.seriesId);const before=JSON.stringify(state);
 for(const change of [{until:'2026-12-29'},{until:'2027-02-31'},{until:'2030-01-01'},{repeat:'monthly'}])assert.throws(()=>addTask(state,{...input,...change}));assert.equal(JSON.stringify(state),before);
});
test('editing one repeat leaves the routine intact; future edits and removals preserve completed history',()=>{
 const state=seed(day),input={title:'Weekly lunch',kind:'meal',date:day,time:'12:00',assignee:'tom',repeat:'weekly',until:'2026-12-28'};
 const first=addTask(state,input);const series=state.tasks.filter(t=>t.seriesId===first.seriesId);const done=series[0];completeTask(state,done.id);const history=structuredClone(done);
 editTask(state,series[1].id,{...input,date:'2026-12-15',scope:'one'});assert.equal(series[2].date,'2026-12-21');
 editTask(state,series[2].id,{...input,date:'2026-12-22',scope:'future',assignee:'emma'});assert.equal(series[3].date,'2026-12-29');assert.equal(series[3].repeatUntil,'2026-12-29');assert.deepEqual(done,history);
 completeTask(state,series[3].id);removeTask(state,series[1].id,'future');const remaining=state.tasks.filter(t=>t.seriesId===first.seriesId);assert.equal(remaining.length,2);assert.ok(remaining.every(t=>t.status==='done'));
});
test('calendar export contains alarms and stable IDs but no care notes, with valid UTF-8 folding',()=>{
 const state=seed(day);state.tasks[1].title='A visit, with family; '+ '🌿'.repeat(60);state.tasks[1].notes='PRIVATE NOTES NEVER EXPORTED';
 const ics=calendarFile(state.tasks,30,new Date('2026-12-07T10:00:00Z'));
 assert.match(ics,/BEGIN:VCALENDAR\r\n/);assert.match(ics,/TRIGGER:-PT30M/);assert.match(ics,/UID:task-2@together.local/);assert.ok(!ics.includes('UID:task-1@'));assert.ok(!ics.includes('PRIVATE NOTES'));
 assert.match(ics,/SUMMARY:A visit\\, with family\\;/);for(const line of ics.split('\r\n'))assert.ok(new TextEncoder().encode(line).length<=75);
 assert.ok(!calendarFile(state.tasks,0).includes('VALARM'));assert.throws(()=>calendarFile(state.tasks,7));
});
