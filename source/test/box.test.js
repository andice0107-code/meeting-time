/* 收件程式本身的測試 */
const { makeBox } = require('./mock'), assert = require('assert');
const KEY = 'k'.repeat(24), T = n => `aaaaaaaaaa${String(n).padStart(2, '0')}`;
let n = 0; const ok = (name, f) => { f(); n++; console.log('通過', name); };
const page = { k: 'p', who: 'x', on: { '2027-02-22': 'p1 p3' }, ps: [['p1', '第1節', '08:45']] };

ok('沒有密碼、密碼錯、沒換過密碼，都拿不到資料', () => {
  const b = makeBox(KEY);
  for (const key of [undefined, '', 'k'.repeat(23), KEY + 'k']) assert.deepEqual(b.ask({ do: 'sync', key, rev: 0 }), { ok: false, why: 'key' });
  const raw = makeBox('請用排程小幫手的「複製收件程式」');
  assert.equal(raw.ask({ do: 'sync', key: '請用排程小幫手的「複製收件程式」', rev: 0 }).why, 'key');
});
ok('存名單、打開、送出、收回覆', () => {
  const b = makeBox(KEY);
  let r = b.ask({ do: 'sync', key: KEY, rev: 0, plan: '{"a":1}', pages: { [T(1)]: JSON.stringify(page) }, keep: [T(1)] });
  assert.equal(r.ok, true); assert.equal(r.rev, 1);
  assert.deepEqual(b.ask({ do: 'open', t: T(1) }), { ok: true, page, reply: null });
  r = b.ask({ do: 'send', t: T(1), y: { '2027-02-22': 'p1' }, n: { '2027-02-22': 'p3' }, note: '謝謝' });
  assert.deepEqual(r.reply.y, { '2027-02-22': 'p1' }); assert.equal(r.reply.note, '謝謝');
  r = b.ask({ do: 'sync', key: KEY, rev: 1 });
  assert.equal(r.plan, undefined); assert.equal(r.replies[T(1)].note, '謝謝');
  assert.equal(b.ask({ do: 'open', t: T(1) }).reply.note, '謝謝');
});
ok('連結代號不對就打不開，也不能亂塞東西', () => {
  const b = makeBox(KEY); b.ask({ do: 'sync', key: KEY, rev: 0, plan: '{}', pages: { [T(1)]: JSON.stringify(page), '../x': 'z' }, keep: [T(1)] });
  for (const t of [T(2), '', null, 'rev', 'plan_0', T(1).toUpperCase(), { a: 1 }]) { assert.equal(b.ask({ do: 'open', t }).why, 'none'); assert.equal(b.ask({ do: 'send', t, y: {} }).why, 'none'); }
  const r = b.ask({ do: 'send', t: T(1), y: { '2027-02-22': 'p1; <b>', 'x': 'p1', '2027-02-23': 5, '2027-02-24': 'p2' }, n: 'zzz', note: '長'.repeat(9000) });
  assert.deepEqual(r.reply.y, { '2027-02-24': 'p2' }); assert.deepEqual(r.reply.n, {}); assert.equal(r.reply.note.length, 500);
  assert.equal(b.data.has('p_../x'), false);
});
ok('很長的內容切開存，拿回來一模一樣', () => {
  const b = makeBox(KEY), plan = JSON.stringify({ x: '長字串😀'.repeat(9000) });
  let r = b.ask({ do: 'sync', key: KEY, rev: 0, plan, keep: [] }); assert.equal(r.ok, true);
  assert.equal(b.ask({ do: 'sync', key: KEY, rev: -1 }).plan, plan); assert.ok(b.log.biggest <= 9216);
  r = b.ask({ do: 'sync', key: KEY, rev: 1, plan: '{"short":1}', keep: [] });
  assert.equal(b.ask({ do: 'sync', key: KEY, rev: -1 }).plan, '{"short":1}'); assert.equal([...b.data.keys()].filter(k => /^plan_/.test(k)).length, 1);
});
ok('兩台電腦：舊的不會蓋掉新的', () => {
  const b = makeBox(KEY); b.ask({ do: 'sync', key: KEY, rev: 0, plan: 'A', keep: [] }); b.ask({ do: 'sync', key: KEY, rev: 1, plan: 'B', keep: [] });
  const r = b.ask({ do: 'sync', key: KEY, rev: 1, plan: 'C', keep: [] });
  assert.equal(r.ok, false); assert.equal(r.why, 'old'); assert.equal(r.plan, 'B'); assert.equal(r.rev, 2);
  assert.equal(b.ask({ do: 'sync', key: KEY, rev: 1, plan: 'C', keep: [], force: true }).rev, 3);
  assert.equal(b.ask({ do: 'sync', key: KEY, rev: -1 }).plan, 'C');
});
ok('名單刪掉的人，連結和回覆一起刪', () => {
  const b = makeBox(KEY); b.ask({ do: 'sync', key: KEY, rev: 0, plan: 'A', pages: { [T(1)]: JSON.stringify(page), [T(2)]: JSON.stringify(page) }, keep: [T(1), T(2)] });
  b.ask({ do: 'send', t: T(1), y: {} }); b.ask({ do: 'send', t: T(2), y: {} });
  const r = b.ask({ do: 'sync', key: KEY, rev: 1, plan: 'A', keep: [T(2)] });
  assert.deepEqual(Object.keys(r.replies), [T(2)]); assert.equal(b.ask({ do: 'open', t: T(1) }).why, 'none'); assert.equal(b.data.has(`r_${T(1)}`), false);
});
ok('60 個人、八週，每一格都放得下', () => {
  const b = makeBox(KEY), days = {}; for (let i = 0; i < 40; i++) days[`2027-0${2 + (i / 20 | 0)}-${String(1 + i % 20).padStart(2, '0')}`] = 'p0 p1 p2 p3 p4 pn p5 p6 p7 p8 p9 p10';
  const big = JSON.stringify({ ...page, on: days, ps: Array.from({ length: 12 }, (_, i) => [`p${i}`, '第十二節課後', '08:45']), place: '資'.repeat(40), title: '會'.repeat(60) }), pages = {}, keep = [];
  for (let i = 10; i < 70; i++) { pages[T(i)] = big; keep.push(T(i)); }
  assert.equal(b.ask({ do: 'sync', key: KEY, rev: 0, plan: 'x'.repeat(60000), pages, keep }).ok, true);
  const half = Object.fromEntries(Object.keys(days).map(d => [d, 'p0 p1 p2 p3 p4 pn'])), rest = Object.fromEntries(Object.keys(days).map(d => [d, 'p5 p6 p7 p8 p9 p10']));
  for (const t of keep) assert.equal(b.ask({ do: 'send', t, y: half, n: rest, note: '話'.repeat(500) }).ok, true);
  assert.equal(b.ask({ do: 'sync', key: KEY, rev: 1 }).ok, true); console.log('     最大一格', b.log.biggest, '位元組');
});
ok('亂七八糟的內容不會讓程式停掉', () => {
  const b = makeBox(KEY);
  for (const c of ['', 'x', 'null', '[]', '{"do":"nope"}', undefined]) { const r = JSON.parse(b.ctx.doPost(c === undefined ? undefined : { postData: { contents: c } }).getContent()); assert.equal(r.ok, false); }
  assert.match(b.ctx.doGet().getContent(), /正在運作/); assert.equal(b.log.locked, 0);
});
console.log(`收件程式 ${n} 項都通過`);
