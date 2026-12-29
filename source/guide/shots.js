/* 拍使用說明的圖：node source/guide/shots.js [只拍名字裡有這幾個字的]
   用示範資料和假的收件箱，拍出「已經開通」的樣子，存到 ../../guide/img/。
   改了畫面以後重拍一次，再執行 build.py。圖上的橘色號碼對應 guide.html 裡的步驟號碼。 */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { makeBox, serve } = require('../test/mock');
const HOME = JSON.parse(fs.readFileSync(path.join(__dirname, '../site.json'), 'utf8')).home, KEY = 'k'.repeat(28), STORE = 'iep-meeting-scheduler-v1';
const out = path.join(__dirname, '../../guide/img'), only = process.argv[2] || '';
const PC = { viewport: { width: 1240, height: 760 }, deviceScaleFactor: 2 }, PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };

/* 每張圖的時間固定，重拍出來才會一樣 */
const T = { start: '2027-02-09T09:05:00+08:00', wait: '2027-02-11T16:40:00+08:00', over: '2027-02-13T08:10:00+08:00', parents: '2027-02-14T09:05:00+08:00', plan: '2027-02-18T08:10:00+08:00' };

/* 在瀏覽器裡把示範資料改成要拍的樣子。who：all＝還沒有人填、staff＝老師都填好、done＝家長也填好；wait＝只有這幾位老師還沒填 */
function stage([key, { who, set = {}, me = {}, wait = [], told, u }]) {
  const S = DEMO(); let seed = 7; const abc = 'abcdefghjkmnpqrstuvwxyz23456789', code = () => Array.from({ length: 12 }, () => abc[(seed = (seed * 1103515245 + 12345) % 2147483648) % abc.length]).join('');
  S.demo = false; for (const x of [...S.people.slice(1), ...S.meets]) x.link = code();
  for (const x of S.people.slice(1)) { if (who === 'all' || wait.includes(x.id)) { x.done = false; x.week = {}; } if (told) x.told = told; }
  if (who !== 'done') for (const m of S.meets) { m.parent = {}; m.replied = false; m.note = ''; }
  Object.assign(S.people[0].dates, me); Object.assign(S, set);
  const o = JSON.parse(localStorage.getItem(key)); o.S = S; if (u) Object.assign(o.U, u); localStorage.setItem(key, JSON.stringify(o));
}
/* 圖上的橘色框和號碼。l＝[號碼, 選哪裡, { all 全部框在一起, at 號碼放哪一角（L、R 是框的外面）, pad 外框多大 }] */
function mark(l) {
  const box = document.querySelector('dialog[open]') || document.body;
  for (const [n, sel, { all, at = 'tl', pad = 6, nth = 0 } = {}] of l) {
    const els = [...document.querySelectorAll(sel)], r = (all ? els : [els[nth]]).map(e => e.getBoundingClientRect());
    const x = Math.min(...r.map(q => q.left)) - pad, y = Math.min(...r.map(q => q.top)) - pad, w = Math.max(...r.map(q => q.right)) + pad - x, h = Math.max(...r.map(q => q.bottom)) + pad - y;
    const f = document.createElement('div'); f.style.cssText = `position:fixed;z-index:99;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border:5px solid #e8590c;border-radius:12px;pointer-events:none;box-sizing:border-box`;
    if (n) { const b = document.createElement('b'); b.textContent = n; b.style.cssText = `position:absolute;${at.includes('t') ? 'top:-20px' : at.includes('b') ? 'bottom:-20px' : 'top:calc(50% - 21px)'};${at === 'L' ? 'right:calc(100% + 5px)' : at === 'R' ? 'left:calc(100% + 5px)' : at.includes('l') ? 'left:-20px' : 'right:-20px'};width:42px;height:42px;border-radius:50%;background:#e8590c;color:#fff;font:700 25px/42px sans-serif;text-align:center;box-shadow:0 0 0 3px #fff`; f.append(b); }
    box.append(f);
  }
}

(async () => {
  const boxes = {}, web = await serve({ boxes }), b = await chromium.launch({ args: [...web.args, '--lang=zh-TW'], env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', LANGUAGE: 'zh_TW' } });
  fs.mkdirSync(out, { recursive: true });
  const snap = async (p, name, clip) => {
    await p.evaluate(() => { for (const x of document.querySelectorAll('.msg, #q-url')) x.innerHTML = x.innerHTML.replace(/http:\/\//g, 'https://'); for (const x of document.querySelectorAll('#q-url')) x.placeholder = x.placeholder.replace('http://script.mock.test', 'https://script.google.com'); const t = document.querySelector('#toast'); if (t) t.style.display = 'none'; document.activeElement.blur(); });
    const v = p.viewportSize(), at = await p.evaluate(() => [scrollX, scrollY]), c = { x: 0, y: 0, width: v.width, height: v.height, ...clip }, cdp = await p.context().newCDPSession(p);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 84, clip: { ...c, x: c.x + at[0], y: c.y + at[1], scale: 2 } });      // 位置要從整頁的最上面算起
    fs.writeFileSync(path.join(out, `${name}.webp`), Buffer.from(data, 'base64')); console.log(name, `${Math.round(c.width)}x${Math.round(c.height)}`, `${Math.round(data.length * 0.75 / 1024)} KB`);
  };
  /* 排程工具的畫面 */
  const tool = async (name, now, state, act, clip, size = PC) => {
    if (!name.includes(only)) return;
    boxes[HOME] = makeBox(KEY); const c = await b.newContext({ ...size, locale: 'zh-TW', timezoneId: 'Asia/Taipei', reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => console.log(name, '錯誤', e.message));
    await p.clock.setFixedTime(new Date(now)); await p.goto(`http://andice0107.github.io/meeting-time/plan/${state ? `#${HOME}.${KEY}` : ''}`); if (state) await p.waitForFunction(() => /收過回覆/.test(document.querySelector('#net').textContent));      // 沒有 state：第一次打開，還沒開通
    if (state) { await p.evaluate(stage, [STORE, state]); await p.reload(); await p.waitForFunction(() => /收過回覆/.test(document.querySelector('#net').textContent)); }
    await p.addStyleTag({ content: 'html{font-size:17.5px!important}' });
    const marks = await act(p, boxes[HOME]) || []; await p.mouse.move(-20, -20); await p.waitForTimeout(150); if (marks.length) await p.evaluate(mark, marks);
    const at = typeof clip === 'function' ? await clip(p) : clip; await snap(p, name, at); await c.close();
  };
  /* 開著對話框的時候：寬度拍整個畫面，和其他圖一樣大，上下只留對話框附近 */
  const dialog = async p => { const r = await p.locator('dialog[open]').boundingBox(); return { y: Math.max(0, r.y - 26), height: r.height + 52 }; };
  const tab = (p, t) => p.click(`[data-tab=${t}]`);
  const people = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)).S, STORE).then(S => [...S.people.slice(1), ...S.meets]);
  /* 等內容存到收件箱，再替這些人送出回覆（每兩格選一格左右），最後按「收新回覆」 */
  const synced = async (p, box) => { for (let i = 0; i < 60 && ![...box.data.keys()].some(k => /^p_/.test(k)); i++) await p.waitForTimeout(100); await p.waitForTimeout(200); };
  const answer = async (p, box, ids, notes = {}) => {
    for (const x of (await people(p)).filter(q => ids.includes(q.id))) {
      const on = JSON.parse(box.data.get(`p_${x.link}`)).on, y = {}, n = {};
      Object.keys(on).forEach((d, i) => on[d].split(' ').forEach((q, j) => { const m = (i * 3 + j * 2 + x.id.charCodeAt(1)) % 7 < 2 + x.id.charCodeAt(1) % 4 ? y : n; m[d] = m[d] ? `${m[d]} ${q}` : q; }));
      box.ask({ do: 'send', t: x.link, y, n, note: notes[x.id] || '' });
    }
    await p.click('[data-do=sync]'); await p.waitForFunction(() => /收過回覆/.test(document.querySelector('#net').textContent)); await p.waitForTimeout(200);
  };

  await tool('list', T.start, { who: 'all', set: { staffBy: '', parentBy: '' } }, async p => { await tab(p, 'list'); return [[1, '.fields label', { all: true, at: 'tr' }], [2, '.days', { at: 'r' }], [3, '[data-do=bulk]', { at: 'L' }], [4, '[data-do=staff][data-p=""]', { at: 'L' }]]; }, { height: 700 });
  await tool('meet', T.start, { who: 'all' }, async p => { await tab(p, 'list'); await p.click('[data-do=meet][data-m=m6]'); return [[5, '#dlg .row:has([data-other])', { all: true, at: 'tr' }]]; }, dialog);
  await tool('me-week', T.start, { who: 'all' }, async p => { await tab(p, 'staff'); await p.click('[data-f=p-me]'); return [[1, '[data-f=p-me]', { pad: -1, at: 'r' }], [2, '[data-w="2|p2"],[data-w="2|p4"]', { all: true, pad: 0 }], [3, '.board .seg button:nth-child(2)', { at: 'tr' }]]; }, { height: 720 });
  await tool('me-dates', T.start, { who: 'all', me: { '2027-02-24|p3': 'x', '2027-02-24|p4': 'x', '2027-02-26|p1': 'o' } }, async p => { await tab(p, 'staff'); await p.click('[data-f=p-me]'); await p.click('.side [data-do=view]'); return [[3, '.board .seg button:nth-child(2)', { at: 'tr' }], [4, '[data-f="d-2027-02-24|p3"],[data-f="d-2027-02-24|p4"]', { all: true, pad: 0 }], [5, '[data-f="d-2027-02-26|p1"]', { pad: 0, at: 'tr' }]]; }, { height: 720 });
  await tool('staff-send', T.start, { who: 'all', set: { staffBy: '', parentBy: '' } }, async p => { await tab(p, 'staff'); return [[6, '.over .due', { pad: 3 }], [7, '[data-do=copyGroup]', { at: 'R' }]]; }, { height: 760 });
  const some = ['t1', 't2', 't3', 't5', 't6', 't8', 'a2'];
  await tool('staff-each', T.wait, { who: 'all', told: '2027-02-09T01:10:00Z' }, async (p, box) => { await tab(p, 'staff'); await synced(p, box); await answer(p, box, some, { t3: '3/3 下午要帶隊比賽，那天都不行' }); await p.evaluate(() => scrollTo(0, document.querySelector('.roster').getBoundingClientRect().top + scrollY - 95)); await p.waitForTimeout(100); return [[8, 'tr:has(.state.y) [data-do=copyLink]', { at: 'L' }]]; }, { height: 640 });
  await tool('staff-over', T.over, { who: 'all', told: '2027-02-09T01:10:00Z', set: { staffBy: '2027-02-15' } }, async (p, box) => { await tab(p, 'staff'); await synced(p, box); await answer(p, box, some, { t3: '3/3 下午要帶隊比賽，那天都不行' }); await p.fill('[data-in=staffBy]', '2027-02-12'); await p.press('[data-in=staffBy]', 'Tab'); }, { height: 640 });
  await tool('parents', T.parents, { who: 'staff', wait: ['t2'], set: { parentBy: '' } }, async p => { await tab(p, 'parents'); return [[1, '.over .due', { pad: 3 }], [2, '.roster tbody tr:nth-child(-n+3) .state', { all: true, at: 'R' }], [3, '.over [data-do=copyLink]', { at: 'L' }]]; }, { height: 760 });
  await tool('plan-start', T.plan, { who: 'done' }, async p => { await tab(p, 'plan'); return [[1, '[data-do=run]', {}]]; }, { height: 640 });
  await tool('plan-done', T.plan, { who: 'done' }, async p => { await tab(p, 'plan'); await p.click('[data-do=run]'); return [[2, '#side .card.r', { pad: 4, at: 'tr' }]]; }, { height: 720 });
  await tool('notify', T.plan, { who: 'done' }, async p => { await tab(p, 'plan'); await p.click('[data-do=run]'); await tab(p, 'notify'); return [[1, '[data-do=pinall]', { at: 'L' }], [2, '[data-do=show]', { at: 'L' }], [3, '[data-do=copySheet]', { at: 'L' }]]; }, { height: 640 });
  await tool('notify-mail', T.plan, { who: 'done' }, async p => { await tab(p, 'plan'); await p.click('[data-do=run]'); await tab(p, 'notify'); await p.evaluate(() => { const y = document.querySelector('.cards').closest('section').getBoundingClientRect().top + scrollY; scrollTo(0, y - 98); }); await p.waitForTimeout(100); return [[4, '.cards [data-do=copyText]', { at: 'R' }]]; }, { height: 600 });
  await tool('setup', T.start, null, async p => { await p.click('#net [data-do=setup]'); }, dialog);

  /* 大家用手機看到的畫面。先讓排程工具把每個人的內容存進收件箱，再用手機打開那個人的連結 */
  const phones = async (list, now, state, act) => {
    if (!list.some(x => x[0].includes(only))) return;
    const box = boxes[HOME] = makeBox(KEY), c = await b.newContext({ ...PC, locale: 'zh-TW', timezoneId: 'Asia/Taipei' }), p = await c.newPage(); p.setDefaultTimeout(5000);
    await p.clock.setFixedTime(new Date(now)); await p.goto(`http://andice0107.github.io/meeting-time/plan/#${HOME}.${KEY}`); await p.waitForFunction(() => /收過回覆/.test(document.querySelector('#net').textContent));
    await p.evaluate(stage, [STORE, state]); await p.reload(); await tab(p, 'list'); await synced(p, box); if (act) { await act(p); await p.waitForTimeout(2000); }
    const all = await people(p); await c.close();
    for (const [name, id, at, does, size] of list) {
      const c2 = await b.newContext({ ...PHONE, locale: 'zh-TW', timezoneId: 'Asia/Taipei' }), q = await c2.newPage(); q.setDefaultTimeout(5000); q.on('pageerror', e => console.log(name, '錯誤', e.message));
      await q.clock.setFixedTime(new Date(at)); const go = () => q.goto(`http://andice0107.github.io/meeting-time/#${all.find(x => x.id === id).link}`); await go(); await q.waitForSelector('.slot,.chosen,.done,h1:has-text("截止")');
      const marks = await does(q, go) || []; await q.evaluate(() => scrollTo(0, 0)); await q.waitForTimeout(150); if (marks.length) await q.evaluate(mark, marks); if (name.includes(only)) await snap(q, name, size); await c2.close();
    }
  };
  const pick = async (q, l) => { for (const i of l) await q.locator('.slot').nth(i).tap(); }, send = async q => { await q.tap('[data-f=send]'); await q.waitForSelector('.chosen'); };
  await phones([['phone-staff', 't1', T.start, async q => { await pick(q, [0, 1, 3, 4]); return [['', '.till', { pad: 3 }]]; }]], T.start, { who: 'all' });
  await phones([
    ['phone-parent', 'm1', T.parents, async q => { await pick(q, [0, 1, 3]); return [['', '.till', { pad: 3 }]]; }],
    ['phone-thanks', 'm1', T.parents, async q => { await pick(q, [0, 1, 3]); await send(q); }],
    ['phone-closed', 'm1', T.plan, async () => {}]
  ], T.parents, { who: 'staff' });
  await phones([['phone-fixed', 'm1', T.plan, async () => {}, { height: 336 }]], T.plan, { who: 'done' }, async p => { await tab(p, 'plan'); await p.click('[data-do=run]'); await p.click('[data-do=pinall]'); await tab(p, 'notify'); await p.click('[data-do=show]'); });

  await b.close(); web.server.close();
})();
