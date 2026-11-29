import { _electron as electron } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdtemp,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const userData=await mkdtemp(path.join(tmpdir(),'robot-studio-test-'));
const executablePath=process.argv[2]||path.resolve('node_modules/electron/dist/electron.exe');
const args=process.argv[2]?[`--user-data-dir=${userData}`]:['.',`--user-data-dir=${userData}`];
args.push('--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream');
const environment={...process.env,ROBOT_STUDIO_TEST:'1'};delete environment.ELECTRON_RUN_AS_NODE;
const app=await electron.launch({executablePath,args,env:environment});
try {
  const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForSelector('.blocklySvg');
  await page.waitForFunction(()=>document.querySelector('#point-count').textContent==='2');
  await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
  assert.equal(await page.evaluate(()=>typeof window.desktop.saveProject),'function');
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
  assert.equal(await page.locator('#scene canvas').count(),1);
  const projectPath=path.join(userData,'native-roundtrip.json');
  await app.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath});dialog.showOpenDialog=async()=>({canceled:false,filePaths:[filePath]});},projectPath);
  await page.waitForFunction(()=>localStorage.getItem('robot-studio-project-v2')!==null);
  const data=await page.evaluate(()=>localStorage.getItem('robot-studio-project-v2'));
  assert.ok(data);
  assert.equal(await page.evaluate(content=>window.desktop.saveProject(content),data),true);
  assert.equal(await readFile(projectPath,'utf8'),data);
  assert.equal(await page.evaluate(()=>window.desktop.openProject()),data);
  const requests=[];page.on('request',r=>requests.push(r.url()));await page.reload();await page.waitForSelector('.blocklySvg');
  await page.waitForFunction(()=>document.querySelector('#scene').dataset.modelState==='ready');
  assert.ok(requests.every(url=>url.startsWith('file:')||url.startsWith('data:')));
  page.on('dialog',d=>d.accept());
  for(const id of ['dobot:NOVA2','dobot:NOVA5']){
    await page.locator(`[data-model="${id}"]`).click();
    await page.waitForFunction(id=>document.querySelector('#scene').dataset.modelId===id&&document.querySelector('#scene').dataset.modelState==='ready',id);
    assert.equal(await page.locator('#scene').getAttribute('data-mesh-count'),'7');
  }
  assert.ok(requests.every(url=>url.startsWith('file:')||url.startsWith('data:')));
  await page.locator('#vision-open').click();await page.locator('#v-demo').click();await page.locator('#v-calibrate').click();
  await page.waitForFunction(()=>document.querySelector('#v-result').textContent.includes('离线残差通过'));
  await page.locator('#vision-export').click();
  await page.waitForFunction(()=>document.querySelector('#v-message').textContent.includes('视觉配置已导出'));
  const vision=JSON.parse(await readFile(projectPath,'utf8'));assert.equal(vision.samples.length,14);assert.equal(vision.synthetic,true);
  await page.locator('#v-start-camera').click();await page.waitForFunction(()=>!document.querySelector('#v-capture-image').disabled);
  await page.locator('#v-capture-image').click();assert.match(await page.locator('#v-image-note').textContent(),/实拍/);
  await page.locator('#vision-back').click();assert.ok(await page.locator('#v-video').evaluate(e=>e.srcObject===null));
  assert.deepEqual(errors,[]);
  console.log('DESKTOP PASS: local production assets, native file bridge, isolated renderer, offline load.');
}finally{await app.close();await rm(userData,{recursive:true,force:true,maxRetries:3});}
