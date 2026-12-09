import test from 'node:test';
import assert from 'node:assert/strict';
import {validateProject,parseProject} from '../src/project.js';
import {getModel} from '../src/catalog.js';
import {forward} from '../src/kinematics.js';
import {HuilingSession} from '../src/huiling-session.js';
const valid=()=>({connected:true,phase:'online',initialized:true,feedbackValid:true,moving:false,active:false,receivedAt:Date.now(),encoder:{angle1:1,angle2:2,z:-80,r:4,x:200,y:10}});
test('four-axis project keeps encoder targets and card identity',()=>{
 const p={schemaVersion:2,deviceCard:110,modelId:'huiling:ZARM1832',geometry:getModel('huiling:ZARM1832').revision,name:'实机',points:[{id:'p',name:'P1',q:[1,2,-80,4],pose:[200,10,-80,4]}],workspace:{}};
 assert.deepEqual(parseProject(JSON.stringify(p)),p);assert.throws(()=>validateProject({...p,deviceCard:1}));assert.throws(()=>validateProject({...p,points:[{...p.points[0],pose:undefined}]}));assert.throws(()=>forward(p.points[0].q,getModel(p.modelId)));
});
test('stale feedback clears coordinates and disables motion',async()=>{
 globalThis.window={desktop:{huilingState:async()=>({...valid(),stale:true})}};const s=new HuilingSession(()=>{});await s.poll();assert.equal(s.ready,false);assert.ok(s.q.every(Number.isNaN));assert.ok(s.pose.every(Number.isNaN));assert.throws(()=>s.assertReady());
});
test('program waits for a post-command sample and preserves MoveJ/MoveL targets',async()=>{
 const sent=[];let state=valid();globalThis.window={desktop:{huilingState:async()=>({...state,receivedAt:Date.now()}),huilingCommand:async c=>{sent.push(c);return 1;}}};
 const s=new HuilingSession(()=>{});await s.poll();await s.start([{kind:'movej',q:[1,2,-80,4]},{kind:'wait',seconds:.05},{kind:'movel',pose:[200,10,-80,4]}]);assert.equal(s.status,'idle');assert.deepEqual(sent.map(c=>c.op),['movej','movel']);assert.deepEqual(sent[1].pose,[200,10,-80,4]);assert.equal(sent[0].speed,10);
});
test('stop cancels subsequent program commands and needs fresh stationary feedback',async()=>{
 let state=valid();const sent=[];globalThis.window={desktop:{huilingState:async()=>({...state,receivedAt:Date.now()}),huilingCommand:async c=>{sent.push(c.op);return 1;}}};
 const s=new HuilingSession(()=>{});await s.poll();const run=s.start([{kind:'wait',seconds:1},{kind:'movej',q:[1,2,3,4]}]);await new Promise(r=>setTimeout(r,30));await s.stop();await run;assert.deepEqual(sent,['stop']);assert.equal(s.ready,true);assert.equal(s.status,'idle');
});
test('initialized connection is directly ready without an arm command',async()=>{
 const sent=[];globalThis.window={desktop:{huilingConnect:async()=>valid(),huilingState:async()=>valid(),huilingCommand:async c=>sent.push(c)}};
 const s=new HuilingSession(()=>{});await s.connect({card:110});assert.equal(s.ready,true);assert.deepEqual(sent,[]);
});
test('long hold sends exactly one motion, keeps a hold token, and stops on release',async()=>{
 const sent=[],beats=[];let active=false;globalThis.window={desktop:{huilingHeartbeat:t=>beats.push(t),huilingState:async()=>({...valid(),active}),huilingCommand:async c=>{sent.push(c);active=c.op!=='stop';return 1;}}};
 const s=new HuilingSession(()=>{});await s.poll();const running=s.startJog(2,-1,true);await new Promise(r=>setTimeout(r,120));s.heartbeat();s.speed=25;await new Promise(r=>setTimeout(r,120));await s.stop();await running;
 assert.deepEqual(sent.map(c=>c.op),['jog_start','stop']);assert.equal(sent[0].speed,10);assert.equal(s.speed,25);assert.ok(beats.every(t=>t===sent[0].holdToken));assert.equal(s.ready,true);
});
test('background window cannot send a motion command',async()=>{
 const sent=[];globalThis.document={hidden:false,hasFocus:()=>false};globalThis.window={desktop:{huilingHeartbeat:()=>sent.push('heartbeat'),huilingState:async()=>valid(),huilingCommand:async c=>sent.push(c.op)}};
 try{const s=new HuilingSession(()=>{});await s.poll();await s.jogStep(0,1,true);assert.deepEqual(sent,['stop']);}finally{delete globalThis.document;}
});
