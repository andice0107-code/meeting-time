// 同時開很多頁、重複很多次，抓出偶爾才發生的焦點遺失
const { chromium } = require('playwright');
const FILE = 'file:///home/user/iep/IEP會議排程小幫手_示範版.html';
(async () => {
  const b = await chromium.launch({ args: ['--lang=zh-TW'] }); let n = 0, bad = 0, shown = 0; const end = Date.now() + 20000;
  await Promise.all(Array.from({ length: 8 }, async () => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' });
    const p = await c.newPage(); p.setDefaultTimeout(8000);
    await p.addInitScript(() => { window.log = []; const t0 = performance.now(), put = x => window.log.push(`${Math.round(performance.now() - t0)} ${x}`); for (const t of ['pointerdown', 'mousedown', 'change', 'focusout', 'focusin', 'pointerup', 'mouseup', 'click', 'keydown', 'keyup', 'blur', 'focus']) addEventListener(t, e => put(`${t}:${e.target === window ? '視窗' : e.target.dataset ? e.target.dataset.f || e.target.tagName : 'doc'}${e.target.isConnected === false ? '（已移除）' : ''}`), true); addEventListener('DOMContentLoaded', () => new MutationObserver(() => put(`重畫，焦點 ${document.activeElement.dataset.f || document.activeElement.tagName}`)).observe(document.querySelector('#main'), { childList: true })); });
    while (Date.now() < end) {
      await p.goto(FILE); await p.click('[data-tab=list]');
      await p.click('[data-in=place]'); await p.keyboard.type('X'); await p.click('[data-do=meet][data-m=""]'); await p.click('#dlg >> text=取消');
      await p.click('[data-in=place]'); await p.keyboard.type('在'); await p.click('[data-in=title]'); await p.keyboard.press('End'); await p.keyboard.type('甲');
      const f = await p.evaluate(() => document.activeElement.dataset.f || document.activeElement.tagName); n++;
      if (f !== 'title') { bad++; if (shown++ < 2) console.log(f, '\n', (await p.evaluate(() => window.log)).slice(-34).join('\n ')); }
    }
  }));
  console.log(`跑了 ${n} 次，焦點不見 ${bad} 次`);
  await b.close();
})();
