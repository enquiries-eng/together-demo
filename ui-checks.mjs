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
  assert.match(a.q('h1').textContent,/Today with Margaret/);assert.match(a.q('.progress-summary').textContent,/Assigned today/);assert.match(a.q('#mode-message').textContent,/Nothing is sent/);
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
