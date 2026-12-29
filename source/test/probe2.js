// 找出「改完地點，再點會議名稱」時焦點不見的原因
const { chromium } = require('playwright');
const FILE = 'file:///home/user/iep/IEP會議排程小幫手_示範版.html';
(async () => {
  const b = await chromium.launch({ args: ['--lang=zh-TW'] }), c = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' });
  for (const first of [true, false]) {
    const p = await c.newPage(); p.setDefaultTimeout(3000); await p.goto(FILE); await p.click('[data-tab=list]');
    await p.evaluate(() => { window.log = []; for (const t of ['pointerdown', 'mousedown', 'change', 'focusout', 'focusin', 'pointerup', 'mouseup', 'click', 'keydown', 'keyup']) addEventListener(t, e => window.log.push(`${t}:${e.target.dataset ? e.target.dataset.f || e.target.tagName : 'doc'}`), true); new MutationObserver(l => window.log.push('重畫')).observe(document.querySelector('#main'), { childList: true }); });
    if (first) { await p.click('[data-in=place]'); await p.keyboard.type('X'); await p.click('[data-do=meet][data-m=""]'); await p.click('#dlg >> text=取消'); await p.evaluate(() => { window.log = ['--- 關掉對話框']; }); }
    await p.click('[data-in=place]'); await p.keyboard.type('在'); await p.click('[data-in=title]'); await p.keyboard.press('End'); await p.keyboard.type('甲');
    console.log(first, await p.evaluate(() => document.activeElement.dataset.f || document.activeElement.tagName), '\n ', (await p.evaluate(() => window.log)).join(' '));
  }
  await b.close();
})();
