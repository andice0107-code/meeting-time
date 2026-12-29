/* 看填寫頁在手機、平板、電腦上的樣子 */
const { chromium, devices } = require('playwright'), { makeBox, serve } = require('./mock');
const KEY = 'k'.repeat(24), ID = 'AKfycbTESTTESTTESTTESTTESTTEST', T = n => `aaaaaaaaaa${String(n).padStart(2, '0')}`;
const PS = [['p0', '早自習', '08:00'], ['p1', '第1節', '08:45'], ['p2', '第2節', '09:35'], ['p3', '第3節', '10:30'], ['p4', '第4節', '11:20'], ['pn', '午休', '12:40'], ['p5', '第5節', '13:30'], ['p6', '第6節', '14:20'], ['p7', '第7節', '15:20'], ['p8', '放學後', '16:10']];
const parent = { k: 'p', who: 'S07 家長', from: '資源班老師', title: '期初 IEP 會議', what: 'IEP 擬定會議', cls: '三年3班', min: 40, place: '資源班教室', by: '2027-02-17', ps: PS, on: { '2027-02-22': 'p3 p6', '2027-02-23': 'p0 p1', '2027-02-24': 'p4', '2027-02-25': 'p6 p7 p8', '2027-03-02': 'p0 p5 p8', '2027-03-04': 'p2 p6' } };
const staff = { k: 's', who: '導師甲', from: '資源班老師', title: '期初 IEP 會議', list: ['S01', 'S02'], min: 40, place: '資源班教室', by: '2027-02-17', ps: PS, on: { '2027-02-22': 'p3 pn p6 p7 p8', '2027-02-23': 'p0 p1 pn p5 p8', '2027-02-24': 'p0 p3 p4 pn', '2027-02-25': 'p2 pn p5 p6 p8', '2027-02-26': 'p0 p4 pn p6 p7 p8', '2027-03-02': 'p0 p1 pn p5 p8', '2027-03-03': 'p0 p3 p4 pn', '2027-03-04': 'p2 pn p5 p6 p8', '2027-03-05': 'p0 p4 pn p6 p7 p8' } };
const fixed = { ...parent, fix: [{ d: '2027-02-25', s: '14:20', t: 'IEP 擬定會議', w: '資源班老師、導師丁' }] };
const over = { ...parent, by: '2026-12-01', end: 1764604799999 }, soon = () => ({ ...parent, end: Date.now() + 9000 });      // 已經截止、馬上要截止
(async () => {
  const box = makeBox(KEY), out = process.argv[2] || '/tmp/fill'; require('fs').mkdirSync(out, { recursive: true });
  box.ask({ do: 'sync', key: KEY, rev: 0, plan: '{}', keep: [1, 2, 3, 4, 5, 6, 7].map(T), pages: { [T(1)]: JSON.stringify(parent), [T(2)]: JSON.stringify(staff), [T(3)]: JSON.stringify(fixed), [T(4)]: JSON.stringify(parent), [T(5)]: JSON.stringify(over), [T(6)]: JSON.stringify({ ...over, k: 's', who: '導師甲', list: ['S01', 'S02'] }), [T(7)]: JSON.stringify(soon()) } });
  box.ask({ do: 'send', t: T(6), y: { '2027-02-22': 'p3 p6', '2027-02-25': 'p6' }, n: {}, note: '3/3 下午要帶隊比賽，那天都不行' });
  const s = await serve({ boxes: { [ID]: box } }), b = await chromium.launch({ args: s.args });
  const phone = { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, wide = { viewport: { width: 1366, height: 660 } };
  const see = async (name, ctx, t, act) => {
    const c = await b.newContext({ ...ctx, locale: 'zh-TW' }), p = await c.newPage(), bad = []; p.setDefaultTimeout(6000);
    p.on('pageerror', e => bad.push(e.message)); p.on('console', m => m.type() === 'error' && bad.push(m.text()));
    await p.goto(`http://andice0107.github.io/meeting-time/#${t}.${ID}`); await p.waitForSelector('.slot,.done,.only button,.chosen,h1:has-text("截止")');
    if (act) await act(p); await p.screenshot({ path: `${out}/${name}.png` });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); console.log(name, bad.length ? bad : '沒有錯誤', '超出寬度', over); await c.close();
  };
  await see('parent-phone', phone, T(1), async p => { await p.locator('.slot').nth(1).tap(); await p.locator('.slot').nth(4).tap(); });
  await see('parent-phone-end', phone, T(1), async p => { await p.evaluate(() => scrollTo(0, 99999)); });
  await see('parent-wide', wide, T(1), async p => { await p.locator('.slot').nth(1).click(); await p.locator('.slot').nth(4).click(); });
  await see('staff-wide', wide, T(2), async p => { await p.click('[data-f=all]'); await p.locator('.slot').nth(3).click(); await p.locator('.slot').nth(7).click(); });
  await see('staff-phone', phone, T(2), async p => { await p.locator('.slot').nth(1).tap(); });
  await see('staff-pad', { viewport: { width: 820, height: 1000 } }, T(2)); await see('staff-mid', { viewport: { width: 1000, height: 700 } }, T(2), async p => { await p.click('[data-f=all]'); }); await see('staff-small', { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true }, T(2), async p => { await p.click('[data-f=all]'); });
  await see('fixed-phone', phone, T(3)); await see('fixed-wide', wide, T(3));
  await see('thanks-phone', phone, T(4), async p => { await p.locator('.slot').nth(1).tap(); await p.locator('.slot').nth(4).tap(); await p.locator('.slot').nth(5).tap(); await p.tap('[data-f=send]'); await p.waitForSelector('.chosen'); });
  await see('thanks-wide', wide, T(4));
  await see('closed-phone', phone, T(5)); await see('closed-replied-phone', phone, T(6)); await see('closed-replied-wide', wide, T(6));
  await see('closed-unsent-phone', phone, T(7), async p => { await p.locator('.slot').nth(1).tap(); await p.locator('.slot').nth(4).tap(); await p.waitForTimeout(Math.max(0, JSON.parse(box.data.get(`p_${T(7)}`)).end - Date.now() + 50)); await p.tap('[data-f=send]'); await p.waitForSelector('.chosen'); });
  await b.close(); s.server.close();
})();
