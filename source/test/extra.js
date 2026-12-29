// 額外截圖：加時段的對話框、貼名單、沒有課表的老師、提醒文字、列印、放在網頁框裡的樣子
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const FILE = '/home/user/iep/IEP會議排程小幫手.html', URL_ = 'file://' + FILE;
(async () => {
  const b = await chromium.launch({ args: ['--lang=zh-TW'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', LANGUAGE: 'zh_TW' } });
  const open = async (w, h) => { const c = await b.newContext({ viewport: { width: w, height: h }, locale: 'zh-TW', timezoneId: 'Asia/Taipei', permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => console.log('錯誤', e.message)); await p.goto(URL_); return p; };
  await Promise.all([
    (async () => { const p = await open(1366, 660); await p.click('[data-tab=list]'); await p.click('[data-do=periods]'); await p.click('#q-more'); await p.screenshot({ path: '/tmp/x_per.png' }); await p.click('#dlg button:has-text("取消")');
      await p.fill('[data-in=minutes]', '60'); await p.fill('[data-in=from]', '2027-08-30'); await p.press('[data-in=from]', 'Tab'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/x_warn.png' }); })(),
    (async () => { const p = await open(1366, 660); await p.click('[data-do=blank]'); await p.screenshot({ path: '/tmp/x_blank.png' }); await p.click('#dlg >> text=開始輸入'); await p.click('[data-do=bulk]'); await p.screenshot({ path: '/tmp/x_bulk.png' });
      await p.fill('#q-bulk', '10205 一年2班 王老師\n10218 一年2班 王老師 教學介入方案會議\n30112 三年1班 林老師'); await p.click('#dlg >> text=加入名單'); await p.waitForTimeout(6000); await p.screenshot({ path: '/tmp/x_own.png' });
      await p.click('[data-tab=parents]'); await p.screenshot({ path: '/tmp/x_first.png' }); await p.click('[data-tab=staff]'); await p.click('[data-w="1|p1"]'); await p.click('.pick >> nth=1'); await p.fill('#reply', '1、4，勉強 6'); await p.screenshot({ path: '/tmp/x_ok.png' }); await p.click('[data-tab=plan]'); await p.screenshot({ path: '/tmp/x_plan0.png' }); })(),
    (async () => { const p = await open(1366, 660); await p.click('[data-do=run]'); await p.click('[data-tab=notify]'); await p.emulateMedia({ media: 'print' }); await p.pdf({ path: '/tmp/x_print.pdf', format: 'A4', landscape: true, margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' } }); })(),
    // 放在不給同源權限的框裡（線上試用頁的情況）
    (async () => {
      const wrap = '/tmp/x_wrap.html'; fs.writeFileSync(wrap, `<!DOCTYPE html><meta charset="utf-8"><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100vh}</style><iframe sandbox="allow-scripts allow-forms allow-popups" src="${encodeURI(URL_)}"></iframe>`);
      const c = await b.newContext({ viewport: { width: 1366, height: 768 }, locale: 'zh-TW' }), p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
      await p.goto('file://' + wrap); const f = p.frames()[1]; await f.waitForSelector('[data-do=run]'); await f.click('[data-do=run]'); await f.click('[data-do=fix][data-t=open]'); await f.click('.card.y [data-do=see]'); await f.waitForSelector('#see .slot'); await f.locator('#see .slot').nth(1).click(); await f.locator('#see .slot').nth(4).click(); await f.click('#see [data-f=send]'); await f.waitForSelector('#see .chosen'); await p.screenshot({ path: '/tmp/x_frame_see.png' }); await f.click('[data-eye]'); await f.click('[data-do=fill]');
      console.log('框裡：', (await f.textContent('.sum')).trim(), '｜錯誤', errs.length, errs[0] || ''); await f.click('[data-do=files]'); console.log((await f.textContent('#dlg')).replace(/\s+/g, ' ').slice(0, 160)); await f.click('#dlg >> text=關閉'); await f.click('[data-tab=notify]'); await f.click('[data-do=copySheet]'); await p.waitForTimeout(300); console.log('複製後訊息：', await f.textContent('#toast'));
      await f.click('[data-tab=plan]'); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/x_frame.png' });
    })()
  ]);
  await b.close();
})();
