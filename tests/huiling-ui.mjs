import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1560,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.addInitScript(()=>{
 window.heartbeatAt=Date.now();window.heartbeatCount=0;window.calls=[];window.state={connected:false,phase:'disconnected',initialized:false,feedbackValid:false,moving:false,active:false};
 window.syncXY=()=>{const e=window.state.encoder;e.x=160*(Math.cos(e.angle1*Math.PI/180)+Math.cos((e.angle1+e.angle2)*Math.PI/180));e.y=160*(Math.sin(e.angle1*Math.PI/180)+Math.sin((e.angle1+e.angle2)*Math.PI/180));};
 window.desktop={
  saveProject:async text=>{window.exported=JSON.parse(text);return true;},openProject:async()=>null,
  huilingHeartbeat:token=>{window.heartbeatAt=Date.now();window.heartbeatCount++;window.holdToken=token;},
  huilingConnect:async config=>{window.calls.push({op:'connect',...config});Object.assign(window.state,{connected:true,phase:'online'});return {...window.state};},
  huilingState:async()=>({...window.state,receivedAt:Date.now()}),
  huilingDisconnect:async()=>{window.state={connected:false,phase:'disconnected'};return window.state;},
  huilingCommand:async c=>{
   window.calls.push(c);
   if(c.op==='initialize')Object.assign(window.state,{initialized:true,feedbackValid:true,encoder:{angle1:1,angle2:2,z:-80,r:4,x:200,y:10},jointStates:[1,1,1,1]});

   if(c.op==='stop')Object.assign(window.state,{moving:false,active:false});
   if(['jog','jog_start','movej','movel'].includes(c.op)){
    Object.assign(window.state,{moving:true,active:true});
    if(c.op==='jog'||c.op==='jog_start'){const key=c.joint?['angle1','angle2','z','r'][c.axis]:['x','y','z','r'][c.axis];window.state.encoder[key]+=c.distance??5*c.direction;}
    if(c.op!=='jog_start')setTimeout(()=>Object.assign(window.state,{moving:false,active:false}),150);
   }
   if(window.state.encoder)window.syncXY();
   return 1;
  }
 };
});
await mkdir('test-results',{recursive:true});
try{
 await page.goto(server.resolvedUrls.local[0]);await page.waitForFunction(()=>document.querySelector('#scene')?.dataset.modelState==='ready');
 await page.locator('#robot-brand').selectOption('huiling');await page.locator('#robot-model').selectOption('huiling:ZARM1832');
 await page.waitForFunction(()=>document.querySelector('#scene')?.dataset.modelState==='ready'&&document.querySelector('#scene').dataset.modelId==='huiling:ZARM1832');
 assert.equal(await page.locator('#huiling-open').count(),0);assert.equal(await page.locator('#scene').getAttribute('data-mesh-count'),'33');assert.equal(await page.locator('[data-jog]').count(),8);
 assert.equal(await page.locator('#live-init').isDisabled(),true);assert.equal(await page.locator('#run').isDisabled(),true);assert.equal(await page.locator('#axis-0').textContent(),'—');
 await page.locator('#live-connect').click();await page.waitForFunction(()=>!document.querySelector('#live-init').disabled);assert.deepEqual(await page.evaluate(()=>calls.map(c=>c.op)),['connect']);
 assert.equal(await page.locator('#live-arm').count(),0);
 await page.locator('summary').filter({hasText:'连接与初始化参数'}).click();assert.equal(await page.locator('#live-z').inputValue(),'180');
 await page.locator('#live-init').click();await page.waitForTimeout(1300);await page.locator('#live-confirm-cancel').click();assert.equal(await page.evaluate(()=>calls.filter(c=>c.op==='initialize').length),0);
 await page.locator('#live-init').click();await page.locator('#live-confirm-ok').click();await page.waitForFunction(()=>!document.querySelector('#run').disabled);
 assert.equal(await page.locator('#live-init').textContent(),'已初始化');assert.match(await page.locator('#live-init-note').textContent(),/直接点动/);assert.equal(await page.evaluate(()=>calls.find(c=>c.op==='initialize').zTravel),180);
 assert.equal(await page.locator('#speed').inputValue(),'10');await page.locator('#speed').fill('25');await page.locator('#speed').dispatchEvent('input');assert.match(await page.locator('#speed-value').textContent(),/25.0/);
 await page.getByRole('button',{name:'J1 增加',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#axis-0').textContent==='6.00'&&!document.querySelector('#save-point').disabled);
 await page.locator('#point-name').fill('实机点');await page.locator('#save-point').click();await page.locator('[data-action=add]').click();await page.locator('#save-project').click();
 const p=await page.evaluate(()=>exported);assert.equal(p.deviceCard,110);assert.deepEqual(p.points[0].q,[6,2,-80,4]);assert.deepEqual(p.points[0].pose,await page.evaluate(()=>[state.encoder.x,state.encoder.y,-80,4]));assert.equal(p.workspace.blocks.blocks[0].type,'robot_movej');
 await page.waitForFunction(()=>document.querySelector('#scene').dataset.feedbackState==='relative-height');
 const beforeCalls=await page.evaluate(()=>calls.length);
 await page.locator('#model-calibration').click();await page.locator('#measured-height').fill('172');await page.locator('#apply-height').click();
 await page.waitForFunction(()=>document.querySelector('#scene').dataset.feedbackState==='calibrated'&&document.querySelector('#scene').dataset.flangeHeightMm==='172.000');
 assert.equal(await page.evaluate(()=>calls.length),beforeCalls);
 await page.locator('#save-project').click();assert.deepEqual((await page.evaluate(()=>exported)).points,p.points);
 await page.evaluate(()=>{Object.assign(state.encoder,{angle1:30,angle2:-60,z:-100,r:45});syncXY();});
 await page.waitForFunction(()=>document.querySelector('#scene').dataset.jointAngles==='30,-60,45'&&document.querySelector('#scene').dataset.flangeHeightMm==='152.000');
 await page.screenshot({path:'test-results/huiling-articulated.png',fullPage:true});
 await page.evaluate(()=>{Object.assign(state.encoder,{angle1:6,angle2:2,z:-80,r:4});syncXY();});
 await page.waitForFunction(()=>document.querySelector('#scene').dataset.jointAngles==='6,2,4');
 await page.locator('#run').click();await page.waitForTimeout(1300);await page.locator('#live-confirm-ok').click();await page.waitForFunction(()=>calls.some(c=>c.op==='movej')&&!document.querySelector('#run').disabled);
 const waitBlock={type:'robot_wait',fields:{SECONDS:.1}};
 const moveBlock={type:'robot_movel',fields:{POINT:p.points[0].id},next:{block:waitBlock}};
 const conditional={type:'controls_if',inputs:{IF0:{block:{type:'logic_boolean',fields:{BOOL:'TRUE'}}},DO0:{block:moveBlock}}};
 const loop={type:'robot_repeat',fields:{COUNT:2},inputs:{DO:{block:conditional}}};
 const flow={...p,workspace:{blocks:{languageVersion:0,blocks:[loop]}}};
 await page.locator('#file-input').setInputFiles({name:'flow.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(flow))});
 await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready'&&!document.querySelector('#run').disabled);
 await page.locator('#run').click();await page.waitForTimeout(1300);await page.locator('#live-confirm-ok').click();await page.waitForFunction(()=>calls.filter(c=>c.op==='movel').length===2&&!document.querySelector('#run').disabled);
 await page.getByRole('button',{name:'Z 增加',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#axis-2').textContent==='-75.00'&&!document.querySelector('#save-point').disabled);
 await page.locator('#cart-tab').click();await page.getByRole('button',{name:'Z 减少',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#axis-2').textContent==='-80.00'&&!document.querySelector('#save-point').disabled);await page.locator('#joint-tab').click();
 const jog=page.getByRole('button',{name:'J1 增加',exact:true});await jog.hover();await page.mouse.down();await page.waitForTimeout(1300);
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.op==='jog_start').length),4);assert.equal(await page.evaluate(()=>calls.find(c=>c.op==='jog_start').speed),25);
 assert.equal(await page.locator('#speed').isDisabled(),false);await page.evaluate(()=>{const e=document.querySelector('#speed');e.value='15';e.dispatchEvent(new Event('input'));});assert.match(await page.locator('#speed-note').textContent(),/本次 25/);
 await page.mouse.up();await page.waitForFunction(()=>calls.some(c=>c.op==='stop')&&!document.querySelector('#run').disabled);
 await jog.click();await page.waitForFunction(()=>!document.querySelector('#save-point').disabled);assert.equal(await page.evaluate(()=>calls.filter(c=>c.op==='jog_start').at(-1).speed),15);
 assert.equal(await page.evaluate(()=>calls.some(c=>c.op==='arm'||c.op==='jog')),false);
 const operations=await page.evaluate(()=>calls.map(c=>c.op));for(let i=0;i<operations.length;i++)if(operations[i]==='jog_start')assert.equal(operations[i+1],'stop');
 await page.locator('#live-info').click();assert.match(await page.locator('#dialog-content').textContent(),/192.168.0.110/);await page.locator('#close-dialog').click();
 await page.locator('summary').filter({hasText:'连接与初始化参数'}).click();await page.screenshot({path:'test-results/huiling-integrated.png',fullPage:true});
 await page.evaluate(()=>state.stale=true);await page.waitForFunction(()=>document.querySelector('#axis-0').textContent==='—');assert.equal(await page.locator('#save-point').isDisabled(),true);await page.waitForFunction(()=>document.querySelector('#scene').dataset.feedbackState==='unavailable');
 await page.evaluate(()=>state.stale=false);await page.locator('#live-disconnect').click();await page.waitForFunction(()=>!document.querySelector('#live-connect').disabled);
 await page.locator('#new-project').click();await page.locator('#save-project').click();assert.equal((await page.evaluate(()=>exported)).deviceCard,110);
 await page.locator('#robot-brand').selectOption('fairino');await page.locator('#robot-model').selectOption('fairino:FR5');await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
 assert.equal(await page.locator('[data-jog]').count(),12);assert.equal(await page.locator('#run').textContent(),'▶ 运行仿真');assert.deepEqual(errors,[]);
 console.log('PASS integrated HuiLing: direct jog after initialization, fixed 180 mm travel, no arm UI, native held movement, release stop, unscaled speed, Z in both modes, point/program persistence and offline model return. Mock bridge only; no hardware movement.');
}finally{await browser.close();await server.close();}
