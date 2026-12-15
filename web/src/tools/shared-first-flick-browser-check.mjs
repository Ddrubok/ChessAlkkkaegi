import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

// Run from web/ after a build, with PLAYWRIGHT_MODULE pointing at Playwright's index.mjs.
// Pass dist, dist-itch, dist-poki or dist-crazygames as the first argument.
const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href);
const server = await preview({ configFile: false, build: { outDir: resolve(process.argv[2] ?? 'dist') },
  preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome' });
const overlap = (a,b) => a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height;
const snap = async (page,name) => {
  if (process.env.QA_DIR) await page.screenshot({path:resolve(process.env.QA_DIR,name+'.png')});
};
try {
  for (const [width, height, touch] of [[390,844,true], [740,360,true], [844,390,true], [1280,720,false]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,locale:'ko-KR',
      serviceWorkers:'block',reducedMotion:touch?'reduce':'no-preference'});
    const errors=[];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(9000);
    await page.route('**/*',route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.routeWebSocket('**/*',socket=>socket.close());
    const key=(process.argv[2]??'dist').split('/').at(-1)+'-'+width;
    try {
      await page.goto(base);
      const guide=page.locator('.tutorial-soft-opening');
      await guide.waitFor();
      const privacy=page.locator('.cg-privacy-notice button');
      if (await privacy.isVisible()) await privacy.click();
      await page.waitForTimeout(550);
      await snap(page,key+'-start');
      const shot=async (factor=1) => {
        const {x,y,d} = await guide.evaluate(el=>{
          const c=el.querySelector('circle');
          return {x:c.cx.baseVal.value,y:c.cy.baseVal.value,d:parseFloat(el.style.getPropertyValue('--tutorial-pull'))};
        });
        const end=y+d*factor;
        const client = touch ? await page.context().newCDPSession(page) : null;
        const drag = async (type,cy) => client.send('Input.dispatchTouchEvent', {
          type, touchPoints:type==='touchEnd'?[]:[{x,y:cy}] });
        if(touch){
          await drag('touchStart',y);
          for(let i=1;i<=4;i++) await drag('touchMove',y+(end-y)*i/4);
        }else{
          await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x,end,{steps:6});
        }
        await page.waitForTimeout(220);
        await snap(page,key+'-aim');
        const power=await page.locator('.aim-power[data-max-power]').first().innerText({timeout:2000});
        if(factor===1) {
          assert.match(power,/17%/);
          const meter=await page.locator('.aim-power[data-max-power]').first().boundingBox();
          const cancel=await page.locator('.classic-cancel-control').boundingBox();
          assert.ok(meter && cancel && !overlap(meter,cancel),'cancel must not cover power');
          assert.ok(meter.x > width/2, 'power must stay clear of the board');
        }
        if(touch){await drag('touchEnd',end);await client.detach()}else await page.mouse.up();
        await page.locator('#feedback-start-stage').waitFor();
      };
      if (width===844) {
        await shot(4);
        await snap(page,key+'-retry');
        const retry=page.locator('#feedback-retry-opening');
        assert.ok(await retry.isVisible(),'strong shot should give a retry');
        assert.match(await page.locator('.feedback-practice-modal').innerText(),/→ 17%/);
        await retry.click();
        await guide.waitFor();
        await page.waitForTimeout(400);
      }
      await shot();
      await snap(page,key+'-result');
      assert.equal(await page.locator('#feedback-retry-opening').count(),0);
      await page.locator('#feedback-start-stage').click();
      const hud=page.locator('.mastery-hud-objective:visible');
      await hud.waitFor();await page.waitForTimeout(450);
      await snap(page,key+'-stage');
      const objective=await hud.innerText();
      assert.ok(objective.length > 0);
      assert.match(await page.locator('.match-progress').innerText(),/1/);
      const scores = page.locator('.player-banners .seat-score b:visible');
      assert.deepEqual(await scores.allTextContents(), ['3', '3']);
      assert.equal(await page.locator('.player-banner .pb-layer-background:visible').count(),2);
      assert.equal(await page.locator('.match-strength input, .match-strength [role=slider]').count(),0);
      assert.equal(await page.locator('.match-strength').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
      const bounds=await hud.boundingBox();
      for(const control of await page.locator('.player-banner:visible,.input-mode-toggle:visible,.return-menu-button:visible').all()){
        const rect=await control.boundingBox();
        if(rect) assert.ok(!overlap(bounds,rect),'stage HUD overlaps '+await control.getAttribute('class'));
      }
      assert.equal(await page.locator('.turn-hud-timer-wrap').isVisible(), false, 'untimed stage must hide the timer');
      await page.reload();
      await page.locator('#menu-recommendation-btn').waitFor();
      await page.locator('#menu-tutorial-btn').click();
      await page.locator('[data-first-flick]').click();
      await guide.waitFor();
      console.log('PASS',key,objective);
      assert.deepEqual(errors,[]);
    } catch(e) {
      await snap(page,key+'-error');
      console.log(key,errors,e.message.slice(0,245)); process.exitCode=1;
    } finally {await page.close()}
  }
}finally{await browser.close();await server.close()}
