import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.BARDEN_CHROME_PATH||undefined,headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await context.addInitScript(()=>{
  localStorage.setItem('reading-cottage-login','yes');localStorage.setItem('barden-guide-seen','yes');
  window.volumeTargets=[];
  const original=AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime=function(value,...args){window.volumeTargets.push(value);return original.call(this,value,...args);};
});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true}),slider=()=>page.getByRole('slider',{name:'音乐音量'});
const room=()=>page.locator('[data-room-3d][data-ready=true]').waitFor();
async function expectVolume(percent){
  assert.equal(await slider().inputValue(),String(percent));assert.equal(await page.locator('[data-music-volume]').innerText(),percent+'%');
  assert.equal(await slider().getAttribute('aria-valuetext'),percent+'%');
}
try{
  await mkdir('qa-v0172',{recursive:true});await page.goto('http://127.0.0.1:4173/?v=0.17.2');await room();await button('音乐').click();
  for(const [width,height] of [[320,568],[390,844],[430,932],[1280,900]]){
    await page.setViewportSize({width,height});await slider().scrollIntoViewIfNeeded();
    const geometry=await page.evaluate(()=>{
      const panel=document.querySelector('.sheet-panel'),label=document.querySelector('label[for="music-volume"]'),input=document.querySelector('#music-volume'),play=document.querySelector('[data-action="toggle-audio"]');
      return {overflow:panel.scrollWidth-panel.clientWidth,viewport:document.documentElement.scrollWidth-innerWidth,label:label.getBoundingClientRect().toJSON(),slider:input.getBoundingClientRect().toJSON(),play:play.getBoundingClientRect().toJSON(),panel:panel.getBoundingClientRect().toJSON()};
    });
    assert.ok(geometry.overflow<=1,JSON.stringify(geometry));assert.ok(geometry.viewport<=1);assert.ok(geometry.label.height<=22,'Volume label must remain one horizontal line');
    assert.ok(geometry.slider.width>=120&&geometry.slider.height>=44);assert.ok(geometry.slider.right<geometry.panel.right-10);assert.ok(geometry.play.right<geometry.slider.x);
    await page.screenshot({path:'qa-v0172/music-'+width+'.png'});
  }
  await page.setViewportSize({width:390,height:844});await button('雨落窗边').click();await button('暂停').waitFor();
  await slider().evaluate(n=>n.dataset.identity='same-input');
  const box=await slider().boundingBox();await page.touchscreen.tap(box.x+10+(box.width-20)*.25,box.y+box.height/2);
  const touched=Number(await slider().inputValue());assert.ok(touched>=15&&touched<=35);await expectVolume(touched);
  await slider().focus();await page.keyboard.press('Home');await expectVolume(0);assert.equal(await page.locator('.music-status').innerText(),'静音播放');
  assert.equal(await page.evaluate(()=>window.volumeTargets.at(-1)),0);
  await slider().fill('75');await expectVolume(75);assert.ok(Math.abs(await page.evaluate(()=>window.volumeTargets.at(-1))-.0825)<1e-9,'Actual audio gain follows the selected volume');
  const drag=await slider().boundingBox();await page.mouse.move(drag.x+10+(drag.width-20)*.75,drag.y+drag.height/2);await page.mouse.down();await page.mouse.move(drag.x+10+(drag.width-20)*.45,drag.y+drag.height/2,{steps:8});await page.mouse.up();
  const dragged=Number(await slider().inputValue());assert.ok(dragged>=35&&dragged<=55);await expectVolume(dragged);assert.equal(await slider().getAttribute('data-identity'),'same-input');
  await slider().fill('75');await button('暂停').click();await expectVolume(75);await button('播放').click();await expectVolume(75);await button('关闭').click();await button('音乐').click();await expectVolume(75);
  await page.reload();await room();await button('音乐').click();await expectVolume(75);await button('播放').waitFor();
  await page.screenshot({path:'qa-v0172/music-final.png'});assert.deepEqual(errors,[]);
  console.log('PASS 320/390/430/1280 layout containment, horizontal label, touch and drag, live percentage/audio gain, mute, pause/resume and reload persistence without autoplay');
}catch(error){await page.screenshot({path:'qa-v0172/failure.png'});throw error;}finally{await browser.close();}
