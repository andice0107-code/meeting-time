/* 已經開通之後的各個畫面：node linkshots.js 輸出資料夾 */
const { chromium } = require('playwright'), { makeBox, serve } = require('./mock');
const K = 'k'.repeat(28), ID = 'AKfycbTESTaaaabbbbccccddddeeee', PLAN = `http://andice0107.github.io/meeting-time/plan/#${ID}.${K}`, KEY = 'iep-meeting-scheduler-v1';
(async () => {
  const boxes = {}, web = await serve({ boxes }), b = await chromium.launch({ args: web.args }), out = process.argv[2] || '/tmp/fill';
  const see = async (name, kind, act, id = ID + name.replace(/\W/g, '')) => {
    boxes[id] = makeBox(K); const c = await b.newContext({ ...kind, locale: 'zh-TW' }), p = await c.newPage(); p.setDefaultTimeout(5000);
    p.on('pageerror', e => console.log(name, '錯誤', e.message));
    await p.goto(PLAN.replace(ID, id)); await p.waitForFunction(() => /收過回覆/.test(document.querySelector('#net').textContent));
    /* 用示範的名單和課表，但老師、家長都還沒填 */
    await p.evaluate(k => { const S = DEMO(); S.demo = false; for (const x of S.people) if (x.id !== 'me') { x.done = false; x.week = {}; } for (const m of S.meets) { m.parent = {}; m.replied = false; m.note = ''; } const o = JSON.parse(localStorage.getItem(k)); o.S = S; localStorage.setItem(k, JSON.stringify(o)); }, KEY); await p.reload(); await p.waitForTimeout(400);
    if (act) await act(p, id, boxes[id]); await p.waitForTimeout(350); await p.screenshot({ path: `${out}/${name}.png` });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log(name, '超出寬度', over); await c.close();
  };
  const pc = { viewport: { width: 1366, height: 660 } }, phone = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }, big = { viewport: { width: 1920, height: 940 } }, pad = { viewport: { width: 820, height: 1100 } };
  const over = p => p.click('[data-tab=staff]'), one = async p => { await over(p); await p.click('[data-f=p-t1]'); };
  const reply = (p, id, box) => p.evaluate(k => JSON.parse(localStorage.getItem(k)).S, KEY).then(S => { for (const x of S.people.filter(x => /^[ta]\d/.test(x.id)).slice(0, 7)) { const page = JSON.parse(box.data.get(`p_${x.link}`)); const n = {}, y = {}; Object.keys(page.on).forEach((d, i) => { const l = page.on[d].split(' '); y[d] = l.filter((_, j) => (i + j) % 3).join(' '); n[d] = l.filter((_, j) => !((i + j) % 3)).join(' '); if (!y[d]) delete y[d]; if (!n[d]) delete n[d]; }); box.ask({ do: 'send', t: x.link, y, n, note: x.id === 't3' ? '3/3 下午要帶隊比賽，那天都不行，其他時間都可以配合' : '' }); } });
  /* 期限的各種狀態：n 天以後截止；told 是已經傳過連結 */
  const day = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const set = async (p, o, told) => { await p.waitForTimeout(1700); await p.evaluate(([k, o, told]) => { const x = JSON.parse(localStorage.getItem(k)); Object.assign(x.S, o); if (told) for (const y of [...x.S.people, ...x.S.meets]) if (y.id !== 'me') y.told = new Date(Date.now() - 2 * 864e5).toISOString(); localStorage.setItem(k, JSON.stringify(x)); }, [KEY, o, told]); await p.reload(); await p.waitForTimeout(500); };
  const parents = p => p.click('[data-tab=parents]');
  const jobs = [
    ['due-none', pc, async p => { await set(p, { staffBy: '', parentBy: '' }); await over(p); }], ['due-none-one', pc, async p => { await set(p, { staffBy: '', parentBy: '' }); await one(p); }], ['due-set', pc, async p => { await set(p, { staffBy: day(3) }, true); await over(p); }], ['due-set-one', pc, async p => { await set(p, { staffBy: day(3) }, true); await one(p); }],
    ['due-end', pc, async p => { await set(p, { staffBy: day(-1) }, true); await over(p); }], ['due-end-one', pc, async p => { await set(p, { staffBy: day(-1) }, true); await one(p); }], ['due-end-see', pc, async p => { await set(p, { staffBy: day(-1) }, true); await one(p); await p.click('.side [data-do=see]'); await p.waitForTimeout(400); }],
    ['due-late', pc, async (p, id, box) => { await set(p, { staffBy: day(3) }, true); await over(p); await p.waitForTimeout(2200); await reply(p, id, box); await set(p, { staffBy: day(-1) }, true); await over(p); await p.click('[data-do=sync]'); await p.waitForTimeout(900); }],
    ['due-warn', pc, async p => { await set(p, { parentBy: '2027-02-10' }); await parents(p); }], ['due-parents', pc, async p => { await set(p, { parentBy: '' }); await parents(p); await p.click('.over [data-do=copyLink]'); await p.waitForTimeout(400); }], ['due-early', pc, async p => { await parents(p); await p.click('.over [data-do=copyLink]'); await p.waitForTimeout(400); }],
    ['due-end-phone', phone, async p => { await set(p, { staffBy: day(-1) }, true); await over(p); }], ['due-none-phone', phone, async p => { await set(p, { staffBy: '' }); await over(p); }], ['due-set-phone', phone, async p => { await set(p, { staffBy: day(3) }, true); await over(p); }],
    ['net-staff', pc, over], ['net-staff-told', pc, async p => { await over(p); await p.click('[data-do=copyGroup]'); await p.waitForTimeout(500); }], ['net-one', pc, one], ['net-one-remind', pc, async p => { await one(p); await p.click('[data-f=k-remind]'); }],
    ['net-staff-some', pc, async (p, id, box) => { await over(p); await p.waitForTimeout(1700); await reply(p, id, box); await p.click('[data-do=sync]'); await p.waitForTimeout(900); }], ['net-parents', pc, p => p.click('[data-tab=parents]')],
    ['net-files', pc, p => p.click('[data-do=files]')], ['net-off', pc, async (p, id) => { await over(p); web.state.fail[id] = 99; await p.click('[data-do=sync]'); await p.waitForTimeout(4200); }],
    ['net-staff-phone', phone, over], ['net-one-phone', phone, one], ['net-staff-big', big, over], ['net-one-pad', pad, one]
  ].filter(x => !process.argv[3] || x[0].includes(process.argv[3]));
  let i = 0; await Promise.all([1, 2, 3, 4].map(async () => { while (i < jobs.length) { const j = jobs[i++]; await see(...j).catch(e => console.log(j[0], e.message.slice(0, 200))); } }));
  await b.close(); web.server.close(); console.log('完成');
})();
