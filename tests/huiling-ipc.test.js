import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import {EventEmitter} from 'node:events';
const source=fs.readFileSync('electron/huiling.cjs','utf8');
function harness(){
 const handlers=new Map(),events=new Map(),calls=[];const app=new EventEmitter();let state={connected:true,initialized:true,feedbackValid:true,moving:false,active:false,armed:false};
 const child=new EventEmitter();child.exitCode=null;child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.stdin=new EventEmitter();child.stdin.writable=true;child.stdin.end=()=>{child.ended=true;child.exitCode=0;};child.kill=()=>{child.killed=true;};
 const emit=state=>child.stdout.emit('data',Buffer.from(JSON.stringify({state})+'\n'));
 child.stdin.write=text=>{const c=JSON.parse(text);calls.push(c);if(c.id){if(c.op==='arm')state.armed=true;if(c.op==='stop'){state.armed=false;state.moving=false;state.active=false;}queueMicrotask(()=>{child.stdout.emit('data',Buffer.from(JSON.stringify({id:c.id,result:1})+'\n'));if(!child.suppressFeedback)setTimeout(()=>emit(state),20);});}};
 const sender={},e={sender};const context={module:{exports:{}},require:name=>name==='node:child_process'?{spawn:()=>child}:name==='node:fs'?{existsSync:()=>true}:name==='node:path'?path:undefined,__dirname:path.resolve('electron'),process:{resourcesPath:path.resolve('test-resources')},setTimeout,clearTimeout,Date,Promise,Error,JSON,Buffer};vm.runInNewContext(source,context);
 context.module.exports.registerHuiling({handle:(n,f)=>handlers.set(n,f),on:(n,f)=>events.set(n,f)},()=>({webContents:sender}),app);
 const invoke=(name,arg)=>handlers.get('huiling:'+name)(e,arg);return {invoke,emit,child,calls,events,state,app,e};
}
const config={card:110,sdk:path.resolve('test-sdk'),python:path.resolve('python.exe')};
test('desktop bridge validates sender and card before starting SDK',async()=>{const h=harness();await assert.rejects(()=>h.invoke('connect',{...config,card:1}),/110/);assert.equal(h.calls.length,0);});
test('read-only connection can disconnect even when robot never comes online',async()=>{const h=harness();await h.invoke('connect',config);const s=await h.invoke('disconnect');assert.equal(s.phase,'disconnected');assert.equal(h.child.ended,true);assert.equal(h.calls.length,0);});
test('disconnect clears failed-process state so explicit reconnect is possible',async()=>{const h=harness();await h.invoke('connect',config);h.child.exitCode=1;h.child.emit('exit',1);assert.equal(h.invoke('state').phase,'error');await h.invoke('disconnect');assert.equal(h.invoke('state').phase,'disconnected');});
test('disconnect after arm requests stop and waits for new stationary feedback',async()=>{const h=harness();await h.invoke('connect',config);h.emit(h.state);await h.invoke('command',{op:'jog'});const s=await h.invoke('disconnect');assert.deepEqual(h.calls.map(c=>c.op),['jog','stop']);assert.equal(s.connected,false);assert.equal(h.child.ended,true);});
test('disconnect with missing feedback leaves bridge open and reports unconfirmed stop',async()=>{const h=harness();await h.invoke('connect',config);h.emit(h.state);h.child.suppressFeedback=true;await h.invoke('command',{op:'jog'});await assert.rejects(()=>h.invoke('disconnect'),/未获得新的静止反馈/);assert.equal(h.child.ended,undefined);assert.equal(h.invoke('state').stale,true);h.app.emit('before-quit');});
