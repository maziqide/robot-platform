import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:5173}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1560,height:1000},acceptDownloads:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await mkdir('test-results',{recursive:true});
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('.blocklySvg');
  await page.waitForFunction(()=>document.querySelector('#point-count').textContent==='2');
  await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
  assert.equal(await page.locator('#robot-brand option').count(),5);
  assert.equal(await page.locator('[data-model]').count(),6);
  assert.equal(await page.locator('#scene canvas').count(),1);
  assert.equal(await page.locator('[data-model]:not(:disabled)').count(),6);
  assert.equal(await page.locator('#scene').getAttribute('data-mesh-count'),'7');
  await page.waitForTimeout(700);
  await page.screenshot({path:'test-results/workbench.png',fullPage:true});
  await page.getByRole('button',{name:'J1 增加',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#run-state').textContent==='就绪');
  assert.equal(Number(await page.locator('#axis-0').textContent()),5);
  await page.locator('#cart-tab').click();
  const before=Number(await page.locator('#axis-1').textContent());
  await page.getByRole('button',{name:'Y 增加',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#run-state').textContent==='就绪');
  await page.waitForTimeout(150);
  assert.ok(Math.abs(Number(await page.locator('#axis-1').textContent())-before-5)<.2);
  await page.locator('#point-name').fill('测试点');await page.locator('#save-point').click();
  assert.equal(await page.locator('#point-count').textContent(),'3');
  const downloadPromise=page.waitForEvent('download');await page.locator('#save-project').click();const download=await downloadPromise;await download.saveAs('test-results/roundtrip.json');
  const exported=JSON.parse(await readFile('test-results/roundtrip.json','utf8'));assert.equal(exported.points.length,3);
  await page.locator('#run').click();await page.waitForTimeout(500);await page.locator('#pause').click();
  assert.equal(await page.locator('#run-state').textContent(),'已暂停');
  const paused=await page.locator('#pose-0').textContent();await page.waitForTimeout(300);assert.equal(await page.locator('#pose-0').textContent(),paused);
  await page.locator('#stop').click();assert.equal(await page.locator('#run-state').textContent(),'就绪');
  await page.locator('#speed').fill('100');await page.locator('#speed').dispatchEvent('input');
  await page.locator('#run').click();
  await page.waitForFunction(()=>document.querySelector('#run-state').textContent==='就绪',{},{timeout:20000});
  assert.ok(await page.locator('[data-type="DO"][data-channel="0"]').evaluate(e=>e.classList.contains('on')));
  await page.locator('#robot-brand').selectOption('dobot');await page.locator('#robot-model').selectOption('dobot:NOVA2');
  await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
  await page.waitForTimeout(600);await page.reload();await page.waitForSelector('.blocklySvg');
  await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
  assert.match(await page.locator('#model-title').textContent(),/NOVA2.*SimBOX/);assert.equal(await page.locator('#point-count').textContent(),'0');
  await page.locator('#file-input').setInputFiles('test-results/roundtrip.json');
  await page.waitForFunction(()=>document.querySelector('#model-title').textContent.includes('FR5'));
  await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
  assert.equal(await page.locator('#point-count').textContent(),'3');
  // Validate real Blockly compilation of conditional I/O and a straight-line instruction.
  const {jogCartesian}=await import('../src/kinematics.js');const {HOME}=await import('../src/catalog.js');
  exported.points.push({id:'linear-end',name:'直线点',q:jogCartesian(HOME,1,20)});
  exported.workspace={blocks:{languageVersion:0,blocks:[{type:'controls_if',x:40,y:40,inputs:{IF0:{block:{type:'robot_di',fields:{CHANNEL:'1'}}},DO0:{block:{type:'robot_setdo',fields:{CHANNEL:'3',VALUE:'1'}}}},next:{block:{type:'robot_movel',fields:{POINT:'linear-end'}}}}]}};
  await writeFile('test-results/conditional.json',JSON.stringify(exported));await page.locator('#file-input').setInputFiles('test-results/conditional.json');
  await page.waitForFunction(()=>document.querySelector('#point-count').textContent==='4');
  await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
  await page.locator('[data-type="DI"][data-channel="1"]').click();await page.locator('#run').click();
  await page.waitForFunction(()=>document.querySelector('#run-state').textContent==='就绪',{},{timeout:15000});
  assert.ok(await page.locator('[data-type="DO"][data-channel="3"]').evaluate(e=>e.classList.contains('on')));
  const {pose}=await import('../src/kinematics.js');
  await page.waitForFunction(expected=>Math.abs(Number(document.querySelector('#pose-1').textContent)-expected)<.3,pose(HOME)[1]+20);
  for(const id of ['fairino:FR3','fairino:FR5','fairino:FR10','fairino:FR16','fairino:FR20','fairino:FR30','dobot:NOVA2','dobot:NOVA5']){
    await page.locator('#robot-brand').selectOption(id.split(':')[0]);await page.locator('#robot-model').selectOption(id);
    await page.waitForFunction(id=>document.querySelector('#scene').dataset.modelId===id&&document.querySelector('#scene').dataset.modelState==='ready',id);
    assert.equal(await page.locator('#scene').getAttribute('data-mesh-count'),'7');
    assert.equal(await page.locator('#point-count').textContent(),'0');
    if(id.startsWith('fairino:')){
      await page.locator('#speed').fill('100');await page.locator('#speed').dispatchEvent('input');
      await page.locator('#cad-pose').click();
      await page.waitForFunction(()=>document.querySelector('#run-state').textContent==='就绪');
      await page.waitForFunction(expected=>Math.abs(Number(document.querySelector('#pose-2').textContent)-expected)<.2,id==='fairino:FR3'?38:id==='fairino:FR5'?50:['fairino:FR10','fairino:FR16'].includes(id)?66:77);
      await page.waitForTimeout(250);
      await page.screenshot({path:`test-results/${id.replace(':','-')}-step-assembly.png`,fullPage:true});
    }
    if(['fairino:FR5','dobot:NOVA2','dobot:NOVA5'].includes(id)){
      await page.waitForTimeout(250);await page.screenshot({path:`test-results/${id.replace(':','-')}-real.png`,fullPage:true});
    }
    if(id==='dobot:NOVA2'||id==='dobot:NOVA5'){
      await page.locator('#speed').fill('100');await page.locator('#speed').dispatchEvent('input');
      await page.locator('#zero').click();await page.waitForFunction(()=>document.querySelector('#run-state').textContent==='就绪');
      await page.locator('#reset-view').click();await page.waitForTimeout(250);
      await page.screenshot({path:`test-results/${id.replace(':','-')}-zero.png`,fullPage:true});
    }
  }
  await page.locator('#robot-brand').selectOption('igus');assert.ok(await page.locator('[data-model="igus:REBEL"]').isDisabled());
  await writeFile('test-results/legacy.json',JSON.stringify({...exported,schemaVersion:1,geometry:'generic-demo-v1'}));
  await page.locator('#file-input').setInputFiles('test-results/legacy.json');
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('通用演示'));
  assert.match(await page.locator('#model-title').textContent(),/NOVA5/);
  assert.deepEqual(errors,[]);
  console.log('UI PASS: eight actual seven-link models, legacy rejection, model isolation, joint/Cartesian jog, points, program execution, MoveL, native project format.');
} catch(error){await page.screenshot({path:'test-results/failure.png',fullPage:true});console.error('Browser errors:',errors);throw error;}
finally{await browser.close();await server.close();}
