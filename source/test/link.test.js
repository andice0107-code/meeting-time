// 連結版從頭到尾測試：在這台機器上扮演 Google 和網站，用好幾個瀏覽器當老師、家長、另一台電腦
const { chromium } = require('playwright'), assert = require('assert'), fs = require('fs'), path = require('path');
const { makeBox, serve, asTest } = require('./mock');
const KEY = 'iep-meeting-scheduler-v1', SITE = 'http://andice0107.github.io/meeting-time/';
const pc = { viewport: { width: 1366, height: 700 } }, phone = { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true };
(async () => {
  const boxes = {}, web = await serve({ boxes }), b = await chromium.launch({ args: web.args }), T = {}; let bad = 0, serial = 0;
  const newId = () => `AKfycbTEST${String(++serial).padStart(3, '0')}aaaabbbbccccddddeeee-_x`;
  const exec = id => `https://script.google.com/macros/s/${id}/exec`;
  const run = async (name, fn) => {
    const open = [], errs = [];
    /* 開一個新的瀏覽器（等於另一台裝置） */
    const device = async (kind, url) => {
      const c = await b.newContext({ ...kind, locale: 'zh-TW', timezoneId: 'Asia/Taipei', permissions: ['clipboard-read', 'clipboard-write'] }); open.push(c);
      await c.addCookies([{ name: 'SID', value: 'someone', domain: 'script.mock.test', path: '/' }]);
      const p = await c.newPage(); p.setDefaultTimeout(5000);
      p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_EMPTY_RESPONSE|ERR_CONNECTION|ERR_FAILED|CORS policy|ERR_SOCKET/.test(m.text()) && errs.push(m.text()));
      await p.addInitScript(() => {      // 記下複製了什麼。http 的測試網頁沒有新的剪貼簿功能，會走舊的那條路
        const c = navigator.clipboard; if (c) { const w = c.writeText.bind(c); c.writeText = async t => { window.__clip = t; await w(t).catch(() => {}); }; }
        const old = Document.prototype.execCommand; Document.prototype.execCommand = function (x) { if (x === 'copy') { window.__clip = document.activeElement.value; return true; } return old.apply(this, arguments); };
      });
      if (url) await p.goto(url); return p;
    };
    const clip = async p => { await p.waitForFunction(() => window.__clip); return p.evaluate(() => { const t = window.__clip; window.__clip = ''; return t; }); };
    const st = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)).S, KEY);
    const says = (p, re) => p.waitForFunction(r => new RegExp(r).test(document.querySelector('#toast').textContent), re.source);
    const idle = p => p.waitForFunction(() => { const x = document.querySelector('#net'); return x && /收過回覆/.test(x.textContent); });
    const list = '10205\t一年2班\t王老師\n10218\t一年2班\t王老師\n30112\t三年1班\t林老師';
    /* 換成自己的資料、貼名單、點課表、開通 */
    const ready = async (p, { connect = true, rows = list } = {}) => {
      await p.click('[data-do=blank]'); await p.click('#dlg >> text=開始輸入'); await p.click('[data-do=bulk]'); await p.fill('#q-bulk', rows); await p.click('#dlg >> text=加入名單');
      await p.click('[data-tab=staff]'); if (await p.locator('[data-f=p-me]').count()) await p.click('[data-f=p-me]'); for (const w of ['1|p1', '1|p2', '2|p3', '3|p4', '4|p6']) await p.click(`[data-w="${w}"]`);
      if (!connect) return {};
      const id = newId(); await p.click('#net [data-do=setup]'); await p.click('#q-copy'); const code = await clip(p); boxes[id] = makeBox(null, code);
      await p.fill('#q-url', exec(id)); await p.click('#dlg >> text=測試並開通'); await p.waitForSelector('#dlg >> text=開通好了'); await p.click('#dlg [data-do=copyAdmin]'); const admin = await clip(p); await idle(p);
      return { id, box: boxes[id], code, admin: admin.replace('https:', 'http:') };
    };
    const linkIn = text => /https?:\/\/\S+/.exec(text)[0].replace('https:', 'http:');
    /* 拿某個人的連結（按「複製訊息」） */
    const linkFor = async (p, name) => {
      const parent = !/老師|主任/.test(name); await p.click(`[data-tab=${parent ? 'parents' : 'staff'}]`); await p.click(`.list .pick:has(b:text-is("${name}"))`); await p.click('.side [data-do=copyLink]'); const t = await clip(p); await idle(p); return { text: t, url: linkIn(t) };
    };
    /* 用手機填：picks 是第幾格，或 'all'、'none' */
    const fill = async (url, picks, note, kind = phone) => {
      const p = await device(kind, url); await p.waitForSelector('.slot,.chosen,.only button,.done,[data-f=edit]');
      if (await p.locator('[data-f=edit]').count()) await p.click('[data-f=edit]');
      if (picks === 'all' || picks === 'none') await p.click(`[data-f=${picks}]`); else for (const i of picks) await p.locator('.slot').nth(i).click();
      if (note) await p.fill('[data-f=note]', note);
      await p.click('[data-f=send]'); await p.waitForSelector('h1:text("收到了，謝謝您！")'); return p;
    };
    const get = p => p.click('#net [data-do=sync]');
    const saved = async p => { await p.waitForTimeout(1800); await idle(p); };      // 修改後 1.5 秒會自動存上去
    try { await fn({ saved, device, clip, st, says, idle, ready, linkFor, linkIn, fill, get, plan: `${SITE}plan/` }); assert.deepStrictEqual(errs, []); console.log('通過', name); }
    catch (e) { bad++; console.log('失敗', name, '\n   ', (e.stack || e.message).split('\n').slice(0, 9).join('\n    '), errs.length ? `\n    頁面錯誤：${errs.join('｜').slice(0, 300)}` : ''); let i = 0; for (const c of open) for (const p of c.pages()) await p.screenshot({ path: `/tmp/fail_link_${name}_${++i}.png` }).catch(() => {}); }
    for (const c of open) await c.close();
  };

  T['示範：用家長的畫面試填，直接排到 15 場'] = async ({ device, st, says, plan }) => {
    const p = await device(pc, plan); await p.click('[data-do=run]'); await p.click('[data-do=fix][data-t=open]'); await p.click('.card.y [data-do=see]');
    await p.waitForSelector('#see .slot'); assert.match(await p.textContent('#see'), /四年1班孩子的「IEP 擬定會議」/); await p.locator('#see .slot').nth(1).click(); await p.locator('#see .slot').nth(4).click(); await p.click('#see [data-f=send]');
    await p.waitForSelector('#see >> text=收到了，謝謝您！'); await p.click('[data-eye]'); await says(p, /S09 家長填好了，時間已經進到排程工具/); await p.click('[data-do=fill]');
    const s = await st(p); assert.strictEqual(Object.keys(s.plan).length, 15); assert.match(await p.textContent('.sum'), /15 場排好了/); assert(web.state.calls.every(x => boxes[x.id]), '示範不會連到網路');
  };
  T['示範：老師改時間，已經排好的會標出問題'] = async ({ device, st, plan }) => {
    const p = await device(pc, plan); await p.click('[data-do=run]'); const k = (await st(p)).plan.m3.k; await p.click('[data-tab=staff]'); await p.click('tr:has-text("導師乙") [data-do=see]'); await p.waitForSelector('#see .chosen'); await p.click('#see [data-f=edit]');
    await p.click(`#see .slot[data-k="${k}"]`); await p.click('#see [data-f=send]'); await p.waitForSelector('#see .chosen'); await p.click('[data-eye]'); await p.click('[data-tab=plan]'); assert.match(await p.textContent('#side'), /導師乙這個時段沒空/); assert.strictEqual(await p.locator('.tag.bad').count(), 1);
    assert.strictEqual((await st(p)).people.find(x => x.id === 't2').dates[k], 'x');
  };
  T['開通：貼錯網址、沒開放、密碼不一樣都會說明'] = async ({ device, ready, clip, plan }) => {
    const p = await device(pc, plan); await ready(p, { connect: false }); const id = newId(), say = async (text, re) => { await p.fill('#q-url', text); await p.click('#dlg .row.end .go'); await p.waitForFunction(r => new RegExp(r).test((document.querySelector('#oops') || {}).textContent), re.source, { timeout: 15000 }); };
    await p.click('#net [data-do=setup]'); await p.click('#q-copy'); const code = await clip(p); assert.match(code, /^\/\* =/); assert.match(code, /\nvar KEY = '[a-z0-9]{28}';\n/); assert(!/請用排程小幫手的/.test(code)); assert.match(await p.textContent('#q-copy'), /已經複製/);
    await say('', /還沒有貼上網址/); await say(`https://script.google.com/macros/s/${id}/dev`, /測試用的網址/); await say('https://script.google.com/home/projects/1abcdefghijklmnopqrstuvwxyz/edit', /程式頁面的網址/); await say('https://www.google.com', /這個網址不對/);
    await say(`https://script.google.com/a/macros/tp.edu.tw/s/${id}/exec`, /學校或公司帳號/);
    web.state.priv.add(id); await say(exec(id), /誰可以存取.*所有人/); web.state.priv.delete(id);
    boxes[id] = makeBox('x'.repeat(28)); await say(exec(id), /密碼不一樣/);
    await p.click('#dlg >> text=取消'); await p.click('#net [data-do=setup]'); await p.click('#q-copy'); assert.strictEqual(await clip(p), code, '關掉再開，密碼不變');
    boxes[id] = makeBox(null, code); await p.fill('#q-url', `  ${exec(id)}?x=1 `); await p.click('#dlg .row.end .go'); await p.waitForSelector('#dlg >> text=開通好了');
  };
  T['正式的收件箱用短連結，長的連結也還能用'] = async ({ device, clip, idle, plan, ready, linkFor, fill, get, says, st }) => {
    const HOME = JSON.parse(fs.readFileSync(path.join(__dirname, '../site.json'), 'utf-8')).home, p = await device(pc, plan); assert.match(HOME, /^AKfycb/);
    await ready(p, { connect: false }); await p.click('#net [data-do=setup]'); await p.click('#q-copy'); boxes[HOME] = makeBox(null, await clip(p)); await p.fill('#q-url', exec(HOME)); await p.click('#dlg >> text=測試並開通'); await p.waitForSelector('#dlg >> text=開通好了'); await p.click('#dlg .row.end button'); await idle(p);
    const a = await linkFor(p, '王老師'), c = await linkFor(p, '林老師'); assert.match(a.url, /meeting-time\/#[a-z0-9]{12}$/); assert(a.url.length < 60);
    await fill(a.url, [0, 1]); await fill(`${c.url}.${HOME}`, [2]); await get(p); await says(p, /王老師、林老師填好了/); assert.strictEqual((await st(p)).demo, false); delete boxes[HOME];
  };
  T['從示範畫面直接開通，只貼部署作業 ID 也可以'] = async ({ device, st, clip, idle, plan }) => {
    const p = await device(pc, plan), id = newId(); await p.click('#net [data-do=setup]'); await p.click('#q-copy'); boxes[id] = makeBox(null, await clip(p)); await p.fill('#q-url', ` ${id} `); await p.click('#dlg .row.end .go'); await p.waitForSelector('#dlg >> text=開通好了'); await p.click('#dlg [data-do=copyAdmin]'); assert((await clip(p)).includes(`#${id}.`)); await idle(p); const s = await st(p); assert.deepStrictEqual([s.demo, s.meets.length], [false, 0]); assert.match(await p.textContent('#main'), /一次貼上名單/);
  };
  T['從開通到通知：三位老師三位家長都用手機填'] = async ({ device, st, says, idle, ready, clip, linkFor, linkIn, fill, get, plan }) => {
    const p = await device(pc, plan), { id, box, code, admin } = await ready(p); const key = /var KEY = '(.+?)'/.exec(code)[1]; assert.strictEqual(admin, `${SITE}plan/#${id}.${key}`);
    // 輔導主任也要參加第一場
    await p.click('[data-tab=list]'); await p.click('[data-do=staff][data-p=""]'); await p.fill('#q-name', '輔導主任'); await p.selectOption('#q-role', '行政'); await p.click('#dlg >> text=儲存'); await p.click('[data-do=meet] >> nth=1'); await p.selectOption('[data-other]', 'must'); await p.click('#dlg >> text=儲存');
    await p.click('[data-tab=staff]'); assert.match(await p.textContent('.over h2'), /3 位老師，還有 3 位沒填/); await p.click('[data-do=copyGroup]'); const group = await clip(p); await idle(p);
    const links = Object.fromEntries([...group.matchAll(/^(王老師|林老師|輔導主任)\n(https:\S+|http:\S+)$/gm)].map(m => [m[1], m[2].replace('https:', 'http:')])); assert.deepStrictEqual(Object.keys(links), ['王老師', '林老師', '輔導主任']); assert.strictEqual(new Set(Object.values(links)).size, 3);
    for (const u of Object.values(links)) assert.match(u, new RegExp(`^${SITE}#[a-z0-9]{12}\\.${id}$`)); assert.strictEqual(await p.locator('tr:has-text("等他填")').count(), 3);
    // 還沒有老師填，問家長太早
    await p.click('[data-tab=parents]'); assert.strictEqual(await p.locator('.over tr:has-text("先等")').count(), 3); assert.match(await p.textContent('.over p'), /等老師填好再傳給家長/);
    const w = await fill(links['王老師'], 'all'); assert.match(await w.textContent('.chosen'), /早自習/); await fill(links['林老師'], [0, 3, 5, 9, 12]); await get(p); await says(p, /王老師、林老師填好了/);
    // 主任打開時，王老師已經說可以的時段才會列出來
    const boss = await fill(links['輔導主任'], [1, 6, 8, 11, 14], '3/3 要去開會'); assert.match(await boss.textContent('.said'), /3\/3 要去開會/); await get(p); await says(p, /輔導主任（有留言）填好了/); await p.click('[data-tab=staff]'); assert.match(await p.textContent('.over'), /3 位老師都填好了/); assert.match(await p.textContent('.over'), /3\/3 要去開會/);
    let s = await st(p); assert(s.people.slice(1).every(x => x.done)); assert(s.people.find(x => x.name === '林老師').reply.at > 1e12);
    // 家長
    const a = await linkFor(p, '10205'), c = await linkFor(p, '10218'), d = await linkFor(p, '30112'); assert.match(a.text, /^家長您好，我是資源班老師。\n想邀請您來參加孩子的「IEP 擬定會議」，大約 40 分鐘，地點在資源班教室。/); assert(!/10205/.test(a.text), '家長的訊息不放代號');
    const one = await device(phone, a.url); await one.waitForSelector('.slot'); assert.strictEqual(await one.locator('.slot').count(), 5, '只列出主任也可以的時段'); assert(!/10205|王老師|主任/.test(await one.textContent('body')));
    await fill(a.url, [2]); const first = await one.locator('.slot').nth(2).getAttribute('data-k'); const two = await device(phone, c.url); await two.waitForSelector('.slot'); const n = await two.locator('.slot').evaluateAll((l, k) => l.findIndex(x => x.dataset.k === k), first); await fill(c.url, [n]);
    await fill(d.url, 'none', '每週三下午四點以後可以'); await get(p); await says(p, /10205 家長、10218 家長、30112 家長（有留言）填好了/);
    await p.click('[data-tab=plan]'); await p.click('[data-do=run]'); const side = await p.textContent('#side'); assert.match(side, /10205.*都只能選/); assert.match(side, /家長寫：每週三下午四點以後可以/); s = await st(p); assert.strictEqual(Object.keys(s.plan).length, 1);
    // 請兩位家長再多選，訊息會換成「再多選幾個」
    const again = await linkFor(p, '10218'); assert.strictEqual(again.url, c.url); assert.match(again.text, /謝謝您填的時間.*再打開連結，多選幾個/s); const back = await device(phone, c.url); await back.waitForSelector('.chosen'); await back.click('[data-f=edit]'); await back.locator('.slot').nth(n + 1).click(); await back.click('[data-f=send]'); await back.waitForSelector('.chosen');
    await fill(d.url, [1, 2]); await get(p); await p.waitForFunction(k => { const m = JSON.parse(localStorage.getItem(k)).S.meets; return Object.keys(m[1].parent).length === 2 && Object.keys(m[2].parent).length === 2; }, KEY); await p.click('[data-tab=plan]'); await p.click('[data-do=fill] >> nth=0'); s = await st(p); assert.strictEqual(Object.keys(s.plan).length, 3);
    // 固定、在連結裡顯示
    await p.click('[data-tab=notify]'); await p.click('[data-do=pinall]'); await p.click('[data-do=show]'); await idle(p); await p.waitForTimeout(1700); await idle(p);
    const seen = await device(phone, a.url); await seen.waitForSelector('.done'); const k = s.plan[s.meets[0].id].k, [, mm, dd] = k.split('|')[0].split('-').map(Number); const t = await seen.textContent('.done'); assert.match(t, new RegExp(`${mm}/${dd}（`)); assert.match(t, /一起開會的有：資源班老師、王老師、輔導主任/);
    const boss2 = await device(phone, links['王老師']); await boss2.waitForSelector('.done'); assert.strictEqual(await boss2.locator('.done').count(), 2); assert.match(await boss2.textContent('body'), /10205 IEP 擬定會議/); assert(!/30112/.test(await boss2.textContent('body')));
    await p.click('[data-do=copyText] >> nth=0'); assert.match(await clip(p), /這個時間也可以打開原本的連結查看/);
    // 網路上來回的內容：不帶登入資料，家長拿到的只有自己那一份
    const mine = web.state.calls.filter(x => x.id === id); assert(mine.every(x => !x.cookie)); assert(mine.every(x => x.method === 'POST' && /^text\/plain/.test(x.type))); assert.strictEqual(box.log.locked, 0);
  };
  T['第二台電腦用管理連結接著做，兩邊都改會問要用哪一份'] = async ({ device, st, idle, ready, get, plan }) => {
    const p = await device(pc, plan), { admin } = await ready(p); const q = await device(pc, admin); await q.waitForFunction(() => /3 位學生/.test(document.querySelector('#nav').textContent)); assert.strictEqual(q.url(), plan, '網址列不留密碼'); assert.strictEqual(await q.evaluate(() => document.querySelector('#dlg').open), false);
    await q.click('[data-tab=list]'); await q.fill('[data-in=place]', '會議室'); await q.press('[data-in=place]', 'Tab'); await q.waitForTimeout(1800); await idle(q); await get(p); await p.waitForFunction(k => JSON.parse(localStorage.getItem(k)).S.place === '會議室', KEY);
    // 兩邊都改
    const both = async (a, c) => { await p.click('[data-tab=list]'); await q.click('[data-tab=list]'); await q.fill('[data-in=place]', c); await q.press('[data-in=place]', 'Tab'); await q.waitForTimeout(1800); await idle(q); await p.fill('[data-in=place]', a); await p.press('[data-in=place]', 'Tab'); await p.waitForSelector('#dlg >> text=這份資料在別的地方改過'); };
    await both('甲教室', '乙教室'); await p.click('#dlg >> text=用雲端的'); await p.waitForFunction(k => JSON.parse(localStorage.getItem(k)).S.place === '乙教室', KEY); assert.strictEqual(await p.inputValue('[data-in=place]'), '乙教室');
    await both('丙教室', '丁教室'); await p.click('#dlg >> text=用這台電腦的'); await p.waitForTimeout(300); await idle(p); await get(q); await q.waitForFunction(k => JSON.parse(localStorage.getItem(k)).S.place === '丙教室', KEY); assert.strictEqual((await st(p)).place, '丙教室');
  };
  T['關掉再開、換到示範再回來，資料和連線都還在'] = async ({ device, st, says, idle, ready, linkFor, fill, plan }) => {
    const p = await device(pc, plan); await ready(p); const t = await linkFor(p, '王老師'); await p.close(); /* 工具沒開的時候老師填了 */ const c = p.context(); await fill(t.url, [0, 1, 2]);
    const q = await c.newPage(); q.setDefaultTimeout(5000); await q.goto(plan); await says(q, /王老師填好了/); assert.strictEqual(await q.evaluate(() => document.querySelector('#dlg').open), false); let s = await st(q); assert(s.people.find(x => x.name === '王老師').done);
    await q.click('[data-do=files]'); await q.click('[data-file=demo]'); assert.match(await q.textContent('#head'), /示範資料/); await q.click('[data-do=mine]'); await idle(q); s = await st(q); assert.strictEqual(s.meets.length, 3); assert(s.people.find(x => x.name === '王老師').done); assert.strictEqual(await q.evaluate(() => document.querySelector('#dlg').open), false);
  };
  T['斷線：家長會看到再按一次，老師會看到還沒存上去'] = async ({ device, st, says, idle, ready, clip, linkFor, fill, get, plan }) => {
    const p = await device(pc, plan), { id } = await ready(p), t = await linkFor(p, '王老師');
    web.state.fail[id] = 2; const a = await device(phone, t.url); await a.waitForSelector('.slot', { timeout: 9000 }); assert.strictEqual(web.state.fail[id], 0, '前兩次斷線，第三次成功');
    web.state.fail[id] = 99; await a.locator('.slot').nth(0).tap(); await a.tap('[data-f=send]'); assert.match(await a.textContent('[data-f=send]'), /送出中/); await a.waitForSelector('.bar .bad', { timeout: 9000 }); assert.match(await a.textContent('#count'), /沒有送出去.*再按一次/); assert.strictEqual(await a.getAttribute('.slot >> nth=0', 'aria-pressed'), 'true'); web.state.fail[id] = 0; await a.tap('[data-f=send]'); await a.waitForSelector('.chosen');
    web.state.fail[id] = 99; const w = await device(phone, t.url); await w.waitForSelector('text=現在連不上', { timeout: 9000 }); web.state.fail[id] = 99;
    await p.click('[data-tab=staff]'); await p.click('.list .pick:has(b:text-is("林老師"))'); await p.click('.side [data-do=copyLink]'); await clip(p); await p.waitForFunction(() => /請先不要傳/.test(document.querySelector('#toast').textContent), null, { timeout: 12000 }); assert.match(await p.textContent('#net'), /連不上網路，資料先留在這台電腦/);
    web.state.fail[id] = 0; await p.click('#net [data-do=sync]'); await idle(p); await w.click('[data-f=open]'); await w.waitForSelector('.chosen'); assert((await st(p)).people.find(x => x.name === '王老師').done);
  };
  T['只能用 GET 的網路也送得出去'] = async ({ device, ready, linkFor, fill, get, says, plan }) => {
    const p = await device(pc, plan), { id } = await ready(p), t = await linkFor(p, '王老師'); const a = await device(phone, t.url); await a.waitForSelector('.slot'); await a.route('**/macros/s/**', r => r.request().method() === 'POST' ? r.abort() : r.continue());
    await a.locator('.slot').nth(0).tap(); await a.fill('[data-f=note]', '中文留言＆符號?=#'); await a.tap('[data-f=send]'); await a.waitForSelector('.chosen', { timeout: 9000 }); assert.match(await a.textContent('.said'), /中文留言＆符號\?=#/); assert(web.state.calls.some(x => x.id === id && x.method === 'GET')); await get(p); await says(p, /王老師（有留言）填好了/);
  };
  T['復原不會弄丟收到的回覆；清掉後家長重送會整份收進來'] = async ({ device, st, says, idle, ready, linkFor, fill, get, plan }) => {
    const p = await device(pc, plan); await ready(p); const t = await linkFor(p, '王老師'), a = await linkFor(p, '10205'); await fill(t.url, 'all'); await get(p); await says(p, /王老師填好了/);
    await p.click('[data-tab=list]'); await p.fill('[data-in=place]', '會議室'); await p.press('[data-in=place]', 'Tab'); await fill(a.url, [0, 1]); await get(p); await says(p, /10205 家長填好了/); await p.click('[data-do=undo]'); await p.click('[data-do=undo]');
    let s = await st(p); assert.strictEqual(s.place, '資源班教室'); assert(s.people.find(x => x.name === '王老師').done, '老師的回覆還在'); assert.strictEqual(Object.keys(s.meets[0].parent).length, 2, '家長的回覆還在');
    await p.click('[data-tab=parents]'); await p.click('.list .pick:has(b:text-is("10205"))'); await p.click('[data-do=wipe]'); s = await st(p); assert.deepStrictEqual([s.meets[0].parent, s.meets[0].replied], [{}, false]); assert(!/個新的時段還沒問過/.test(await p.textContent('.side'))); await get(p); await p.waitForTimeout(300); assert.strictEqual((await st(p)).meets[0].replied, false, '舊的回覆不會又跑回來');
    const again = await device(phone, a.url); await again.waitForSelector('.chosen'); await again.click('[data-f=edit]'); await again.click('[data-f=send]'); await again.waitForSelector('.chosen'); await get(p); await says(p, /10205 家長填好了/); s = await st(p); assert.strictEqual(Object.keys(s.meets[0].parent).length, 2);
  };
  T['自己在格子上改過的，不會被舊回覆蓋掉'] = async ({ device, st, says, ready, linkFor, fill, get, plan }) => {
    const p = await device(pc, plan); await ready(p); const t = await linkFor(p, '王老師'), a = await linkFor(p, '10205'); await fill(t.url, 'all'); await get(p); await says(p, /王老師填好了/); await fill(a.url, [0, 1]); await get(p); await says(p, /10205/);
    let s = await st(p); const [k0, k1] = Object.keys(s.meets[0].parent).sort(); await p.click('[data-tab=parents]'); await p.click('.list .pick:has(b:text-is("10205"))'); await p.click(`[data-f="s-${k0}"]`); s = await st(p); assert.strictEqual(s.meets[0].parent[k0], 'm');
    const again = await device(phone, a.url); await again.waitForSelector('.chosen'); await again.click('[data-f=edit]'); await again.locator('.slot').nth(4).click(); await again.click('[data-f=send]'); await again.waitForSelector('.chosen'); await get(p); await p.waitForFunction(k => Object.keys(JSON.parse(localStorage.getItem(k)).S.meets[0].parent).length === 3, KEY); s = await st(p); assert.strictEqual(s.meets[0].parent[k0], 'm'); assert.strictEqual(s.meets[0].parent[k1], 'y'); assert.strictEqual(Object.keys(s.meets[0].parent).length, 3);
  };
  T['老師多開時段，家長的連結會標「新」'] = async ({ saved, device, says, ready, linkFor, fill, get, plan }) => {
    const p = await device(pc, plan); await ready(p); const t = await linkFor(p, '王老師'), a = await linkFor(p, '10205'); await fill(t.url, [0, 2, 4]); await get(p); await says(p, /王老師填好了/); await saved(p); await fill(a.url, [0]); await get(p); await says(p, /10205/);
    const back = await device(phone, t.url); await back.waitForSelector('.chosen'); await back.click('[data-f=edit]'); await back.locator('.slot').nth(1).click(); await back.locator('.slot').nth(3).click(); await back.click('[data-f=send]'); await back.waitForSelector('.chosen'); await get(p); await says(p, /王老師填好了/); await p.click('[data-tab=parents]'); await p.click('.list .pick:has(b:text-is("10205"))'); assert.match(await p.textContent('.side'), /有 2 個新的時段還沒問過/); assert.strictEqual(await p.locator('.cell:text-is("沒問過")').count(), 2); assert.strictEqual(await p.locator('.cell:text-is("沒選")').count(), 2); await saved(p);
    const q = await device(phone, a.url); await q.waitForSelector('.slot'); assert.match(await q.textContent('.tell'), /資源班老師多開了 2 個時間/); assert.strictEqual(await q.locator('.slot em').count(), 2); assert.strictEqual(await q.locator('.slot[aria-pressed=true]').count(), 1);
  };
  T['刪掉學生或清空，連結就失效'] = async ({ device, idle, ready, linkFor, plan }) => {
    const p = await device(pc, plan), { box } = await ready(p), a = await linkFor(p, '10205'), c = await linkFor(p, '30112'); await p.click('[data-tab=list]'); await p.click('[data-do=delMeet] >> nth=0'); await p.waitForTimeout(1800); await idle(p);
    const q = await device(phone, a.url); await q.waitForSelector('text=這個連結打不開資料'); const r = await device(phone, c.url); await r.waitForSelector('.slot');
    await p.click('[data-do=files]'); await p.click('[data-file=blank]'); assert.match(await p.textContent('#dlg'), /之前傳出去的連結都會失效/); await p.click('#dlg .row.end .warn'); await p.waitForTimeout(1800); await idle(p); await r.reload(); await r.waitForSelector('text=這個連結打不開資料'); assert.strictEqual([...box.data.keys()].filter(k => /^[pr]_/.test(k)).length, 0);
  };
  T['連結不完整或亂打，都有說明'] = async ({ device }) => {
    for (const [u, re] of [[SITE, /這裡是填寫會議時間的網頁/], [`${SITE}#abc`, /這裡是填寫會議時間的網頁/], [`${SITE}#abcdefghjkmn`, /這裡是填寫會議時間的網頁/]]) { const p = await device(phone, u); await p.waitForSelector('h1'); assert.match(await p.textContent('body'), re, u); }
  };
  T['單一檔案版也能開通和收件'] = async ({ device, st, says, ready, linkFor, fill, get }) => {
    const f = '/tmp/iep_file_test.html'; fs.writeFileSync(f, asTest(fs.readFileSync(require('./where').tool, 'utf8')));
    const p = await device(pc, `file://${f}`), { admin, id } = await ready(p); assert(admin.startsWith(`${SITE}plan/#`)); const t = await linkFor(p, '王老師'); assert(t.url.startsWith(`${SITE}#`)); await fill(t.url, [0, 1]); await get(p); await says(p, /王老師填好了/); assert(web.state.calls.some(x => x.id === id && x.origin === 'null'));
  };
  T['線上試用頁：換成自己的資料也能試填'] = async ({ device, plan }) => {
    const p = await device(pc, SITE); await p.evaluate(u => { document.body.innerHTML = `<iframe src="${u}" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>`; }, plan); const f = await (await p.waitForSelector('iframe')).contentFrame(); await f.waitForSelector('[data-do=blank]');
    await f.click('[data-do=blank]'); await f.click('#dlg >> text=開始輸入'); await f.click('[data-do=bulk]'); await f.fill('#q-bulk', 'A1 一年1班 王老師'); await f.click('#dlg >> text=加入名單'); await f.click('[data-tab=staff]'); await f.click('[data-f=p-me]'); await f.click('[data-w="1|p1"]'); assert.strictEqual(await f.locator('[data-do=setup]').count(), 0);
    await f.click('[data-f=p-all]'); await f.click('tr:has-text("王老師") [data-do=see]'); await f.waitForSelector('#see .slot'); await f.click('#see [data-f=all]'); await f.click('#see [data-f=send]'); await f.waitForSelector('#see .chosen'); await f.click('[data-eye]'); assert.match(await f.textContent('.over'), /1 位老師都填好了/);
    await f.click('[data-tab=parents]'); await f.click('tr:has-text("A1") [data-do=see]'); await f.waitForSelector('#see .slot'); await f.locator('#see .slot').nth(3).click(); await f.click('#see [data-f=send]'); await f.waitForSelector('#see .chosen'); await f.click('[data-eye]'); await f.click('[data-tab=plan]'); await f.click('[data-do=run]'); assert.match(await f.textContent('.sum'), /1 場排好了/);
    await f.click('[data-do=files]'); assert.strictEqual(await f.locator('[data-file=setup],[data-file=save]').count(), 0);
  };
  T['看對方的畫面只是預覽，不會送出'] = async ({ device, st, ready, plan }) => {
    const p = await device(pc, plan), { box } = await ready(p); await p.click('[data-tab=staff]'); await p.click('.list .pick:has(b:text-is("王老師"))'); await p.click('.side [data-do=see]'); await p.waitForSelector('#see .slot'); assert.match(await p.textContent('#see .sample'), /預覽/); await p.click('#see [data-f=all]'); await p.click('#see [data-f=send]'); await p.waitForSelector('#see .chosen'); await p.click('[data-eye]'); await p.waitForTimeout(300);
    assert.strictEqual([...box.data.keys()].filter(k => k.startsWith('r_')).length, 0); assert.strictEqual((await st(p)).people.find(x => x.name === '王老師').done, false);
  };

  T['隔天還沒填，訊息換成提醒；有人填了，群組訊息只列還沒填的'] = async ({ device, idle, ready, clip, linkFor, fill, get, says, plan }) => {
    const p = await device(pc, plan); await ready(p); await p.click('[data-tab=staff]'); await p.click('[data-do=copyGroup]'); assert.match(await clip(p), /想請大家選可以開會的時段/); await idle(p); assert(!/提醒還沒填/.test(await p.textContent('.over')), '同一天再複製還是邀請');
    await p.waitForTimeout(300); await p.evaluate(k => { const o = JSON.parse(localStorage.getItem(k)); for (const x of o.S.people) if (x.told) x.told = new Date(Date.now() - 2 * 864e5).toISOString(); localStorage.setItem(k, JSON.stringify(o)); }, KEY); await p.reload(); await idle(p);
    await p.click('[data-f=p-all]').catch(() => {}); assert.match(await p.textContent('.over'), /提醒還沒填的老師/); const one = await linkFor(p, '王老師'); assert.match(one.text, /^王老師您好，提醒您填一下可以開會的時段/); await fill(one.url, [0, 1]); await get(p); await says(p, /王老師填好了/);
    await p.click('[data-f=p-all]'); await p.click('[data-do=copyGroup]'); const t = await clip(p); assert.match(t, /還沒填的老師，再麻煩點自己名字下面的連結/); assert(/林老師\n/.test(t) && !/王老師\n/.test(t));
  };
  T['換一個收件箱會提醒重傳；同一個分頁貼管理連結也能用'] = async ({ device, st, clip, idle, ready, linkFor, plan }) => {
    const p = await device(pc, plan), { admin, code } = await ready(p), a = await linkFor(p, '王老師'); const id = newId(); boxes[id] = makeBox(null, code);
    await p.click('[data-do=files]'); await p.click('[data-file=setup]'); await p.click('#q-copy'); assert.strictEqual(await clip(p), code, '重新開通沿用同一個密碼'); await p.fill('#q-url', exec(id)); await p.click('#dlg .row.end .go'); await p.waitForSelector('#dlg >> text=要重新傳一次'); await p.click('#dlg >> text=完成'); await idle(p); await p.waitForTimeout(500);
    const b2 = await linkFor(p, '王老師'); assert.notStrictEqual(b2.url, a.url); assert(b2.url.endsWith(id)); const w = await device(phone, b2.url); await w.waitForSelector('.slot');
    const q = await device(pc, plan); await q.evaluate(u => { location.href = u; }, admin.replace(/#[\w-]+\./, `#${id}.`)); await q.waitForFunction(() => /3 位學生/.test(document.querySelector('#nav').textContent)); assert.strictEqual(q.url(), plan); assert.strictEqual((await st(q)).meets.length, 3);
  };
  T['代號、稱呼、留言裡的符號不會變成程式'] = async ({ device, st, says, ready, linkFor, fill, get, plan }) => {
    const x = '<img/src=x/onerror=window.hacked=1>', p = await device(pc, plan); await ready(p, { rows: `${x}\t<b>一年</b>\t王老師` }); const t = await linkFor(p, '王老師'), w = await fill(t.url, [0, 1], `"'><script>window.hacked=1</script>${x}`); assert.strictEqual(await w.evaluate(() => window.hacked), undefined); assert.match(await w.textContent('.said'), /<script>/);
    const v = await device(phone, t.url); await v.waitForSelector('.chosen'); await v.click('[data-f=edit]'); assert((await v.textContent('.intro')).includes(x)); await get(p); await says(p, /王老師（有留言）填好了/); for (const f of ['parents', 'plan', 'list', 'staff']) await p.click(`[data-tab=${f}]`); assert.strictEqual(await p.evaluate(() => window.hacked), undefined); assert.match((await st(p)).people[1].note, /<script>/);
  };
  T['示範：在連結裡顯示確定的時間'] = async ({ device, plan }) => {
    const p = await device(pc, plan); await p.click('[data-do=run]'); await p.click('[data-tab=notify]'); await p.click('[data-do=pinall]'); await p.click('[data-do=show]'); await p.click('[data-tab=parents]'); await p.click('tr:has-text("S01") [data-do=see]'); await p.waitForSelector('#see .done'); assert.match(await p.textContent('#see'), /會議時間確定了/); assert.match(await p.textContent('#see .done'), /一起開會的有：資源班老師、導師甲/); await p.click('[data-eye]');
    await p.click('tr:has-text("S09") [data-do=see]'); await p.waitForSelector('#see .slot'); await p.click('[data-eye]'); await p.click('[data-tab=notify]'); await p.click('[data-do=show]'); await p.click('[data-tab=parents]'); await p.click('tr:has-text("S01") [data-do=see]'); await p.waitForSelector('#see .chosen');
  };

  const only = process.argv[2], names = Object.keys(T).filter(n => !only || n.includes(only)); let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < names.length) { const n = names[i++]; await run(n, T[n]); } }));
  await b.close(); web.server.close(); console.log(bad ? `有 ${bad} 項失敗` : `全部 ${names.length} 項通過`); process.exit(bad ? 1 : 0);
})();
