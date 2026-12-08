import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {JSDOM,VirtualConsole} from 'jsdom';
const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
const {outputFiles}=await build({entryPoints:['app.js'],bundle:true,format:'iife',platform:'browser',write:false});
async function app(saved){
 const errors=[];const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(html,{url:'https://test.invalid/together/',runScripts:'outside-only',virtualConsole:vc});
 const w=dom.window;w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 if(saved)w.localStorage.setItem('together-family-care-v1',saved);
 w.eval(outputFiles[0].text);
 const q=s=>w.document.querySelector(s);
 const click=async s=>{assert.ok(q(s),`Expected ${s}`);q(s).click();await new Promise(r=>setTimeout(r,0));};
 const set=(name,value)=>{const el=q(`[name="${name}"]`);assert.ok(el);el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
 const submit=async()=>{q('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));};
 return{w,dom,q,click,set,submit,errors,saved:()=>w.localStorage.getItem('together-family-care-v1')};
}
test('dashboard, recurring-plan form, completion, undo and reload preserve user records',async()=>{
 const a=await app();try{
  assert.match(a.q('h1').textContent,/Today with Margaret/);assert.match(a.q('.quiet-progress').textContent,/assigned/);assert.match(a.q('#mode-message').textContent,/Nothing is sent/);
  await a.click('[data-action="add-plan"]');a.set('title','Test daily visit');a.set('time','23:55');a.set('repeat','daily');assert.equal(a.q('#repeat-fields').hidden,false);
  const start=a.q('[name="date"]').value;const d=new Date(start+'T12:00:00');d.setDate(d.getDate()+2);a.set('until',`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`);a.set('assignee','tom');await a.submit();
  assert.equal(a.q('dialog').open,false);let data=JSON.parse(a.saved());let occurrences=data.tasks.filter(t=>t.title==='Test daily visit');assert.equal(occurrences.length,3);
  const id=occurrences[0].id;await a.click(`[data-action="complete"][data-id="${id}"]`);assert.equal(JSON.parse(a.saved()).tasks.find(t=>t.id===id).status,'done');
  await a.click('[data-action="undo"]');assert.equal(JSON.parse(a.saved()).tasks.find(t=>t.id===id).status,'open');
  await a.click(`[data-detail="${id}"]`);await a.click(`[data-edit-plan="${id}"]`);a.set('title','Revised routine');a.set('scope','future');await a.submit();assert.equal(JSON.parse(a.saved()).tasks.filter(t=>t.title==='Revised routine').length,3);
  const restored=await app(a.saved());try{assert.ok(restored.q('#main').textContent.includes('Revised routine'));assert.deepEqual(restored.errors,[]);}finally{restored.dom.window.close();}
  assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});
test('pending sharing is honest and unavailable rather than collecting credentials; calendar controls are reachable',async()=>{
 const a=await app();try{
  await a.click('[data-action="sharing"]');assert.match(a.q('dialog').textContent,/not live yet/);assert.equal(a.q('input[type="password"]'),null);
  await a.click('[data-action="close"]');await a.click('[data-page="plan"]');await a.click('[data-action="calendar"]');assert.match(a.q('dialog').textContent,/do not update or cancel/);assert.equal(a.q('[name="reminder"]').value,'30');assert.equal(a.q('form').id,'calendar-form');assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});

import {seed,dayKey} from './model.js';
test('a one-tap handoff, optional completion note and requests work across demo people and reload',async()=>{
 const a=await app();try{
  assert.equal(a.q('.daily-snapshot'),null);assert.equal(a.q('.progress-summary'),null);assert.ok(a.q('[aria-label="Today\'s plans"]'));
  await a.click('[data-action="claim"][data-id="task-3"]');let s=JSON.parse(a.saved());assert.equal(s.tasks.find(t=>t.id==='task-3').confirmedBy,'sarah');assert.match(a.q('[data-plan-row="task-3"]').textContent,/Confirmed/);
  await a.click('[data-action="cover"][data-id="task-3"]');s=JSON.parse(a.saved());assert.equal(s.tasks.find(t=>t.id==='task-3').assignee,'');assert.match(a.q('#toast').textContent,/nothing sent/);
  await a.click('[data-action="switch-person"]');await a.click('[data-switch-person="tom"]');await a.click('[data-action="claim"][data-id="task-3"]');await a.click('[data-action="start"][data-id="task-3"]');assert.match(a.q('[data-plan-row="task-3"]').textContent,/In progress/);
  await a.click('[data-action="complete"][data-id="task-3"]');assert.equal(a.q('dialog').open,false);await a.click('[data-action="completion-note"]');assert.equal(a.q('[name="kind"]').value,'wellbeing');assert.equal(a.q('[name="planId"]').value,'task-3');a.set('body','She enjoyed the visit.');await a.submit();
  s=JSON.parse(a.saved());assert.equal(s.updates[0].author,'tom');assert.equal(s.updates[0].planId,'task-3');assert.equal(s.updates[0].kind,'wellbeing');
  await a.click('[data-action="requests-note"]');a.set('requests','Bananas next time, please.');await a.submit();assert.match(a.q('.requests-strip').textContent,/Bananas/);
  await a.click('[data-page="updates"]');await a.click('[data-update-filter="wellbeing"]');assert.match(a.q('.feed').textContent,/She enjoyed the visit/);assert.doesNotMatch(a.q('.feed').textContent,/Needs cover/);
  const b=await app(a.saved());try{assert.match(b.q('.requests-strip').textContent,/Bananas/);assert.equal(JSON.parse(b.saved()).tasks.find(t=>t.id==='task-3').doneBy,'tom');}finally{b.dom.window.close();}
  assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});
test('saved usual plans fill a fresh plan without creating repeats or silently confirming it',async()=>{
 const a=await app();try{
  await a.click('[data-action="add-plan"]');a.set('title','Usual Thursday lunch');a.set('date','2026-12-10');a.set('time','12:30');a.set('assignee','tom');a.set('timing','flexible');a.q('[name="saveRoutine"]').checked=true;await a.submit();
  let s=JSON.parse(a.saved());const routine=s.routines[0];assert.ok(routine);const count=s.tasks.length;
  await a.click('[data-page="circle"]');assert.equal(a.q('.workload'),null);await a.click(`[data-use-routine="${routine.id}"]`);assert.equal(a.q('[name="title"]').value,'Usual Thursday lunch');assert.equal(a.q('[name="assignee"]').value,'tom');assert.equal(a.q('[name="timing"]').value,'flexible');assert.equal(a.q('[name="repeat"]').value,'none');await a.submit();
  s=JSON.parse(a.saved());assert.equal(s.tasks.length,count+1);assert.equal(s.tasks.at(-1).confirmedAt,undefined);assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});
test('an empty Today has no zero-count warning cards and legacy care notes remain intact',async()=>{
 const s=seed(dayKey());s.tasks=[];delete s.routines;delete s.person.requests;const a=await app(JSON.stringify(s));try{
  assert.equal(a.q('.attention-line'),null);assert.equal(a.q('.daily-snapshot'),null);assert.match(a.q('.requests-strip').textContent,/popping round/);assert.match(a.q('.quiet-progress').textContent,/0\/0 assigned/);assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});
