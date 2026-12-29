/* 快速看一眼：打開檔案、做幾步、截圖。用法：node peek.js 寬x高 名稱 "步驟;步驟" */
const { chromium } = require('playwright');
(async () => {
  const [size, name, steps = ''] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: w, height: h }, locale: 'zh-TW' }), p = await c.newPage(); p.setDefaultTimeout(4000);
  p.on('pageerror', e => console.log('錯誤', e.message)); p.on('console', m => m.type() === 'error' && console.log('訊息', m.text()));
  await p.goto(`file:///home/user/iep/${encodeURIComponent('IEP會議排程小幫手.html')}`);
  for (const s of steps.split(';').filter(Boolean)) { if (s.startsWith('wait')) await p.waitForTimeout(+s.slice(4)); else if (s.startsWith('in:')) { const [, sel, v] = s.split(':'); await p.fill(sel, v); } else await p.click(s); }
  await p.waitForTimeout(350); await p.screenshot({ path: `/tmp/fill/${name}.png` }); await b.close();
})().catch(e => { console.log(e.message.slice(0, 300)); process.exit(1); });
