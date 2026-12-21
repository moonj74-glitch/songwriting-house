'use strict';
const { chromium } = require('playwright');
const {pathToFileURL} = require('node:url');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async()=>{
  const browser=await chromium.launch();
  try {
    for (const mode of ['deleted','future','quota']) {
      const page=await browser.newPage();
      await page.goto(pathToFileURL(require('path').resolve(__dirname,'../dist/songwriting-house.html')).href);
      await page.evaluate(mode=>{
        const a=SWH.App, key=SWH.Store.KEY_SONGS;
        const target=a.newSong('guided').id;
        const s=a.newSong('guided'), map=JSON.parse(localStorage.getItem(key));
        s.title='Unsaved chorus'; a.dirty=true;
        if(mode==='deleted')delete map[s.id];
        if(mode==='future')map[s.id]={...map[s.id],schema:'8',secret:'fiction'};
        localStorage.setItem(key,JSON.stringify(map));
        if(mode==='quota')Storage.prototype.setItem=()=>{throw Error('full')};
        window.before=localStorage.getItem(key);
        window.other=target;
        if(a.openSong(target))throw Error('changed editor');
      },mode);
      await page.click('[data-test=draft-stay]',{timeout:4000});
      assert.equal(await page.evaluate(()=>SWH.App.song.title),'Unsaved chorus');
      assert.equal(await page.evaluate(()=>SWH.App.newSong('free')),false);
      const download = page.waitForEvent('download',{timeout:5000});
      await page.click('[data-test=draft-backup]');
      assert.equal(JSON.parse(fs.readFileSync(await (await download).path(),'utf8')).songs[0].title,'Unsaved chorus');
      assert.ok(await page.evaluate(()=>SWH.App.dirty && localStorage.getItem(SWH.Store.KEY_SONGS)===window.before));
      await page.click('[data-test=draft-discard]');
      assert.ok(await page.evaluate(()=>!SWH.App.dirty && SWH.App.openSong(window.other)));
      console.log('PASS',mode,'open, new, stay, download, discard');
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
