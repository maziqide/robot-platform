import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:5193}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1560,height:1000}});
 await page.goto(server.resolvedUrls.local[0]);await page.waitForFunction(()=>document.querySelector('#scene')?.dataset.modelState==='ready');
 const read=async()=>Number(await page.locator('#axis-0').textContent());
 const press=async()=>{const box=await page.getByRole('button',{name:'J1 增加',exact:true}).boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();};
 await press();await page.waitForTimeout(800);const a=await read();await page.waitForTimeout(500);assert.ok(await read()>a+1);await page.mouse.up();
 await page.waitForTimeout(150);const stopped=await read();await page.waitForTimeout(400);assert.equal(await read(),stopped);
 await press();await page.waitForTimeout(500);await page.mouse.move(10,10);await page.waitForTimeout(150);const left=await read();await page.waitForTimeout(300);assert.equal(await read(),left);await page.mouse.up();
 await press();await page.waitForTimeout(500);await page.keyboard.press('Escape');await page.waitForTimeout(150);const escaped=await read();await page.waitForTimeout(300);assert.equal(await read(),escaped);await page.mouse.up();
 await press();await page.waitForTimeout(500);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.waitForTimeout(150);const blurred=await read();await page.waitForTimeout(300);assert.equal(await read(),blurred);await page.mouse.up();
 await page.getByRole('button',{name:'J1 增加',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#run-state').textContent==='就绪');assert.ok(Math.abs((await read())-blurred-5)<.03);
 await page.locator('#cart-tab').click();const y=Number(await page.locator('#axis-1').textContent());const box=await page.getByRole('button',{name:'Y 增加',exact:true}).boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.waitForTimeout(900);await page.mouse.up();await page.waitForTimeout(150);const end=await page.locator('#axis-1').textContent();assert.ok(Number(end)>y+1);await page.waitForTimeout(300);assert.equal(await page.locator('#axis-1').textContent(),end);
 console.log('PASS: held joint/Cartesian jog, release, leave, Escape, blur, short step');
}finally{await browser.close();await server.close();}
