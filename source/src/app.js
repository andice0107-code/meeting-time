/* ============================================================
   畫面與操作
   S：要保存的資料（名單、課表、家長回覆、排好的結果）
   U：目前看到哪一頁、選了誰（不影響排程）
   ============================================================ */
{
  const E = ENGINE, KEY = 'iep-meeting-scheduler-v1';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const main = $('#main'), dlg = $('#dlg'), bar = $('#toast'), eye = $('#see');
  const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();   // 在網頁預覽框裡不能下載、列印

  let S, U, A, D, two = true, fresh = [], undo = [], timer = 0, dlgDone = null;

  /* ---------- 共用小工具 ---------- */
  const P = id => S.people.find(p => p.id === id);
  const M = id => S.meets.find(m => m.id === id);
  const nm = id => (P(id) || { name: '（沒有指定）' }).name;
  const outName = id => id === 'me' ? S.myTitle : nm(id);
  const per = k => S.periods.find(p => p.id === k.split('|')[1]) || { name: '', s: '' };
  const md = key => { const d = E.toDate(key); return `${d.getMonth() + 1}/${d.getDate()}（${E.WD[d.getDay()]}）`; };
  const lab = k => md(k.split('|')[0]) + per(k).name;
  const later = (t, n) => { if (!t) return ''; const x = Math.min(1439, +t.slice(0, 2) * 60 + +t.slice(3) + n); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
  const clock = k => `${per(k).s}–${later(per(k).s, S.minutes)}`;
  const team = m => [...new Set([m.teacher, ...m.must].filter(Boolean))];
  const feas = id => A.rows.get(id).feas;
  const placed = () => S.meets.filter(m => S.plan[m.id]);
  const holder = (k, not) => (Object.entries(S.plan).find(([id, a]) => a.k === k && id !== not && M(id)) || [])[0];
  const today = () => { const d = new Date(); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const busyWord = k => /^第/.test(per(k).name) ? '有課' : '有事';
  const uid = p => { let i = 1; while (S.people.some(x => x.id === p + i) || S.meets.some(x => x.id === p + i)) i++; return p + i; };
  const btn = (text, act, data = {}, cls = '') => `<button type="button" class="btn ${cls}" data-do="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${esc(text)}</button>`;

  const disk = {      // 這台電腦的瀏覽器；不能存就只留在畫面上
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* 沒關係 */ } }
  };
  const store = { get: () => disk.get(KEY), set() { disk.set(KEY, { S, U: { ...U, pick: '' } }); soon(); } };
  function toast(text, ms = 5200) {
    bar.textContent = text; bar.classList.add('show'); clearTimeout(timer);
    timer = setTimeout(() => bar.classList.remove('show'), ms);
  }

  /* 所有會改資料的動作都走這裡，才能「復原」 */
  function change(fn, msg, same) {
    const before = JSON.stringify(S), old = { ...S.plan };
    const said = fn();
    if (JSON.stringify(S) === before) { render(); if (same) toast(same); return; }
    undo.push(before); if (undo.length > 80) undo.shift();
    fresh = Object.keys(S.plan).filter(id => !old[id] || old[id].k !== S.plan[id].k);
    ensure(); store.set(); render(); fresh = [];
    const text = typeof said === 'string' ? said : msg;
    if (text) toast(text);
  }

  /* 補排：排好的盡量不動，只處理還沒排到或有問題的 */
  function refill(want) {
    const old = {}; for (const [id, a] of Object.entries(S.plan)) if (M(id)) old[id] = a.k;
    S.plan = E.solve(E.analyse(S), { keep: old, want }); S.ran = true;
    const add = [], moved = [];
    for (const [id, a] of Object.entries(S.plan)) {
      if (!old[id]) add.push(`${M(id).code} 排進 ${lab(a.k)}`);
      else if (old[id] !== a.k) moved.push(`${M(id).code} 改到 ${lab(a.k)}`);
    }
    return [...add, ...moved].join('，') || '沒有場次需要移動';
  }

  /* ============================================================
     連結：把每個人要看到的內容送到收件箱，再把大家填的時間收回來
     示範資料用的是藏在網頁裡的假收件箱，跑的是同一份收件程式
     net   真的收件箱 { id 代號, key 管理密碼, rev 第幾版, hash 上次存的內容, pages 每個人上次送出的內容 }
     ============================================================ */
  const NET = `${KEY}-box`, MINE = `${KEY}-mine`;
  const SITE = /^http/.test(location.protocol) && !framed ? new URL('../', location.href).href.split('#')[0] : 'https://andice0107.github.io/meeting-time/';
  let net = framed ? null : disk.get(NET), job = null, again = false, soonAt = 0, lastAt = 0, lastSay = '', trouble = '', said = {}, held = false, took = 0;

  const demoBox = (() => {
    const data = new Map(), text = s => ({ getContent: () => s, setMimeType() { return this; } });
    window.KEY = 'demo-demo-demo-demo-demo';
    window.PropertiesService = { getScriptProperties: () => ({ getProperty: k => data.has(k) ? data.get(k) : null, setProperty: (k, v) => data.set(k, v), setProperties: o => Object.entries(o).forEach(([k, v]) => data.set(k, v)), getProperties: () => Object.fromEntries(data), deleteProperty: k => data.delete(k) }) };
    window.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
    window.ContentService = { MimeType: {}, createTextOutput: text };
    const call = async q => JSON.parse(doPost({ postData: { contents: JSON.stringify(q) } }).getContent());
    return { key: window.KEY, rev: 0, hash: '', pages: {}, call, data };
  })();
  const trial = () => !!S.demo || framed;                // 示範資料、線上試用頁：沒有真的連結
  const linked = () => trial() || !!net;                 // 現在是不是用連結請大家填
  const box = () => trial() ? demoBox : net;
  const ask1 = q => trial() ? demoBox.call(q) : BOX.call(net.id)(q);
  const others = () => [...S.people.filter(p => p.id !== 'me' && meetsOf(p.id).length), ...S.meets];
  const ensure = () => {
    if (S.staffBy === undefined) { const by = S.meets.length && S.replyBy || ''; delete S.replyBy; Object.assign(S, { staffBy: by, parentBy: by, staffShut: 0, parentShut: 0 }); }      // 以前存的資料，老師和家長共用一個日期
    for (const x of [...S.people, ...S.meets]) if (x.id !== 'me' && !x.link) x.link = BOX.code(12);
  };
  const who = x => x.role ? x.name : `${x.code} 家長`;
  const gapped = name => `${/^\w/.test(name) ? ' ' : ''}${name}`;                        // 英文、數字前面空一格
  const listOf = map => Object.keys(map || {}).sort().reduce((out, d) => out.concat(map[d].split(' ').map(p => `${d}|${p}`)), []);
  const pack = keys => keys.reduce((out, k) => { const [d, p] = k.split('|'); out[d] = out[d] ? `${out[d]} ${p}` : p; return out; }, {});
  const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

  /* 填寫期限：老師和家長各一個，填到那天晚上 11:59。按「現在就截止」會記下當時的時間，提早關掉。
     過了期限，填寫頁不讓人送出；萬一還是送進收件箱，這裡也不會放進名單 */
  const DUE = { s: { id: 's', by: 'staffBy', shut: 'staffShut', name: '老師' }, p: { id: 'p', by: 'parentBy', shut: 'parentShut', name: '家長' } };
  const due = x => DUE[x.role ? 's' : 'p'];
  const lastDay = g => S[g.shut] ? E.toKey(new Date(S[g.shut])) : S[g.by];
  const endOf = g => { if (S.demo || !S[g.by]) return 0; if (S[g.shut]) return S[g.shut]; const d = E.toDate(S[g.by]); d.setHours(23, 59, 59, 999); return +d; };      // 示範資料的日期是固定的，不會截止
  const closed = g => endOf(g) > 0 && Date.now() > endOf(g);
  const tardy = x => { const r = said[x.link], end = endOf(due(x)); return !!r && end > 0 && r.at > end + 6e5 && !(x.reply && x.reply.at >= r.at); };      // 多等十分鐘，留給最後一刻才按送出的人
  const till = (g, bye) => S[g.by] ? `麻煩在 ${md(S[g.by])}晚上 11:59 前填好，過了就不能再填，${bye}` : bye;

  /* 可以給這個人選的時段：老師們都有空，而且沒有被已經固定的場次用掉 */
  function offer(x) {
    const free = m => { const used = new Set(), n = {}; for (const [id, a] of Object.entries(S.plan)) if (a.pin && id !== m.id) { const d = a.k.split('|')[0]; used.add(a.k); n[d] = (n[d] || 0) + 1; } return k => !used.has(k) && (n[k.split('|')[0]] || 0) < S.maxDay; };
    if (!x.role) return A.rows.get(x.id).open.filter(free(x));
    const ms = meetsOf(x.id), loose = ms.filter(m => !(S.plan[m.id] && S.plan[m.id].pin)), fs = (loose.length ? loose : ms).map(free);
    return askKeys(x).filter(k => fs.some(f => f(k)));
  }
  const asked = x => new Set(x.reply ? [...listOf(x.reply.y), ...listOf(x.reply.n)] : []);
  const filled = x => x.role ? x.done : x.replied;
  const unasked = x => { if (!x.reply || !filled(x)) return []; const had = asked(x), told = x.role ? x.dates : x.parent; return offer(x).filter(k => !had.has(k) && !told[k]); };      // 直接跟老師說過的也算問過

  /* 這個人打開連結會看到的內容。只放代號、時段和地點 */
  function pageOf(x) {
    const ms = x.role ? meetsOf(x.id) : [x], at = m => S.plan[m.id] && A.byKey.get(S.plan[m.id].k);
    const page = { k: x.role ? 's' : 'p', who: who(x), from: S.myTitle, title: S.title, min: S.minutes, place: S.place, by: lastDay(due(x)), end: endOf(due(x)), ps: S.periods.filter(p => p.use).map(p => [p.id, p.name, p.s]), on: pack(offer(x)) };
    if (x.role) page.list = ms.map(m => m.code); else { page.what = x.kind; page.cls = x.cls; }
    if (S.show && ms.every(at)) page.fix = ms.map(m => ({ m, s: at(m) })).sort((a, b) => a.s.di - b.s.di || a.s.pi - b.s.pi).map(({ m, s }) => ({
      d: s.day, s: per(s.k).s, t: `${x.role ? `${m.code} ` : ''}${m.kind}${m.opt.includes(x.id) && missing(m).includes(x.id) ? '（您這節沒空，請改交書面意見）' : ''}`,
      w: ['me', ...team(m)].filter(id => id !== x.id).map(outName).concat(x.role && !m.away ? '家長' : []).join('、')
    }));
    return page;
  }
  const pagesNow = () => new Map(others().map(x => [x.link, JSON.stringify(pageOf(x))]));

  /* 有沒有東西還沒送上去 */
  function unsaved() {
    const b = box(), now = pagesNow(), pages = {};
    for (const [t, text] of now) if (b.pages[t] !== hash(text)) pages[t] = text;
    const dirty = hash(JSON.stringify(S)) !== b.hash;
    return { now, pages, dirty, any: dirty || Object.keys(pages).length > 0 || Object.keys(b.pages).some(t => !now.has(t)) };
  }
  function soon(ms = 1500) { clearTimeout(soonAt); if (S && linked()) soonAt = setTimeout(() => { if (linked() && unsaved().any) sync(); }, trial() ? 0 : ms); }

  /* 送上去、收回來，一次做完。正在做的時候又有新的修改，做完再做一次 */
  function sync() {
    if (!linked()) return Promise.resolve();
    if (job) { again = true; return job; }
    job = round().catch(() => { trouble = 'offline'; }).then(() => { job = null; lastAt = Date.now(); drawNet(); if (again) { again = false; return sync(); } });
    drawNet();
    return job;
  }
  async function round() {
    const b = box(), demo = !!S.demo, plan = JSON.stringify(S), x = unsaved();
    const q = { do: 'sync', key: b.key, rev: b.rev };
    if (x.any && !b.wait) Object.assign(q, { plan, pages: x.pages, keep: [...x.now.keys()] });
    const r = await ask1(q);
    if (demo !== !!S.demo || b !== box()) return;                 // 等的時候已經換成別份資料
    if (r.why === 'key') { trouble = 'key'; return; }
    trouble = '';
    if (r.plan) return newer(r, b.wait ? S.meets.length > 0 : x.dirty);      // 別台電腦存過更新的內容
    if (!r.ok) throw new Error(r.text || r.why);
    if (b.wait) { b.wait = false; again = true; }                 // 雲端還是空的，接著把這台的存上去
    b.rev = r.rev;
    if (b === demoBox) for (const o of others()) if (o.reply && !demoBox.data.has(`r_${o.link}`)) demoBox.data.set(`r_${o.link}`, JSON.stringify(o.reply));
    if (q.plan) { b.hash = hash(plan); b.pages = Object.fromEntries([...x.now].map(([t, text]) => [t, hash(text)])); }
    keepNet();
    if (JSON.stringify(S) !== plan) again = true;
    const tooLate = () => others().filter(tardy).map(y => y.id).join(), was = tooLate();
    lastSay = clockNow(); said = r.replies; take(true);
    if (tooLate() !== was) render();                              // 有人截止以後才送出：沒有放進來，但要標出來
  }
  const keepNet = () => { if (net) disk.set(NET, net); };
  const clockNow = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  /* 雲端有比較新的一份：這台沒有改過就直接換；兩邊都改過就請老師選 */
  function newer(r, dirty) {
    const use = () => {
      let x; try { x = JSON.parse(r.plan); } catch { x = null; } if (!looksRight(x)) return;
      const old = x.staffBy === undefined;
      S = x; U = { ...U, pick: '' }; undo = []; net.rev = r.rev; net.hash = hash(r.plan); net.wait = false; ensure();
      A = E.analyse(S); net.pages = old ? {} : Object.fromEntries([...pagesNow()].map(([t, text]) => [t, hash(text)]));      // 那台存的時候，每個人的內容也一起送過了
      keepNet(); disk.set(KEY, { S, U }); disk.set(MINE, null);
      said = r.replies; lastSay = clockNow(); render(); take(false); soon();
    };
    if (dlg.open) { held = true; return; }                        // 正在填表單，關掉以後再處理
    if (!dirty) return use();
    const d = new Date(r.at), when = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    ask('這份資料在別的地方改過', `<p>雲端那一份是 ${when} 存的，和這台電腦上的不一樣。要用哪一份？</p><p class="note">沒有選到的那一份，修改的內容會不見。大家填的時間不會受影響。</p>`,
      [{ t: '用這台電腦的', f() { net.rev = r.rev; net.pages = {}; net.wait = false; setTimeout(sync); } }, { t: '用雲端的', go: 1, f() { setTimeout(use); } }]);
  }

  /* 把收到的回覆填進名單。只處理和上次不一樣的格子，您自己改過的不會被蓋掉 */
  function take(tell) {
    if (!linked()) return;
    const b = box(), clean = hash(JSON.stringify(S)) === b.hash, got = [];
    for (const x of others()) {
      const r = said[x.link]; if (!r || (x.reply && x.reply.at >= r.at) || tardy(x)) continue;
      const mark = y => new Map([...listOf(y && y.y).map(k => [k, 'y']), ...listOf(y && y.n).map(k => [k, 'n'])]), was = mark(x.reply);
      for (const [k, v] of mark(r)) {
        if (was.get(k) === v) continue;
        if (!x.role) { if (v === 'y') x.parent[k] = 'y'; else delete x.parent[k]; continue; }
        const [d, p] = k.split('|'), busy = x.week[`${E.toDate(d).getDay()}|${p}`];
        if (v === 'y' && busy) x.dates[k] = 'o'; else if (v === 'n' && !busy) x.dates[k] = 'x'; else delete x.dates[k];
      }
      x.reply = r; x.note = r.note; if (x.role) x.done = true; else x.replied = true;
      got.push(`${who(x)}${x.reply.note ? '（有留言）' : ''}`);
    }
    if (!got.length) return;
    took++;
    if (clean) b.hash = hash(JSON.stringify(S));
    keepNet(); store.set(); render();
    if (tell) toast(`${got.length > 4 ? `${got.slice(0, 4).join('、')}等 ${got.length} 位` : got.join('、')}填好了`, 8000);
  }

  /* 右上角：收件狀況 */
  function netBar() {
    if (S.demo) return net || disk.get(MINE) ? btn('回到我的資料', 'mine', {}, 'go') : framed ? '' : btn('開通連結', 'setup');
    if (!net) return framed ? '' : btn('開通連結', 'setup', {}, 'go');
    const [t, b] = job ? ['收回覆中…', ''] : trouble === 'key' ? ['收件箱的密碼不對', btn('重新開通', 'setup', {}, 'warn')] : trouble ? ['連不上網路，資料先留在這台電腦', btn('再試一次', 'sync', {}, 'warn')] : [lastSay ? `${lastSay} 收過回覆` : '', btn('收新回覆', 'sync', {}, 'quiet')];
    return `<span class="note" role="status">${t}</span>${b}`;
  }
  const drawNet = () => { const x = $('#net'); if (x) x.innerHTML = netBar(); };

  /* ---------- 畫面骨架 ---------- */
  /* 按著滑鼠或 Tab 的那一瞬間先不換畫面：不然改完欄位直接去按按鈕，按鈕在放開前就被換掉，那一下會沒有作用 */
  let pressed = 0, late = 0, tabbed = false, drawing = false;
  const hold = () => { pressed = Date.now(); }, letGo = () => { pressed = 0; if (late) render(); };
  const clean = (k, v) => k === 'minutes' ? Math.min(180, Math.max(10, +(/\d+/.exec(v.normalize('NFKC')) || [40])[0])) : v.trim();
  const nameOf = x => !x || !x.dataset ? '' : x.dataset.f || (x.dataset.do ? JSON.stringify(x.dataset) : '');
  function render() {
    const was = document.activeElement, key = was && was.type === 'text' && was.dataset.in;
    if (key && S[key] !== clean(key, was.value)) { S[key] = clean(key, was.value); store.set(); }      // 打到一半的欄位先收下來
    A = E.analyse(S); D = E.diagnose(A);
    if (pressed && Date.now() - pressed < 1500) { late = late || setTimeout(letGo, 1500); return; }
    clearTimeout(late); late = pressed = 0;
    if (U.pick && !M(U.pick)) U.pick = '';
    const f = nameOf(was), caret = was && was.type === 'text' ? [was.selectionStart, was.selectionEnd] : null;
    const box = $('#reply'), draft = box && box.value ? [box.dataset.who, box.value] : null;      // 還沒填入的回覆先留著
    const top = $('.list') ? [$('.list').scrollLeft, $('.list').scrollTop] : null;
    $('#head').innerHTML = head(); $('#nav').innerHTML = navs();
    drawing = true; main.innerHTML = ({ list: viewList, staff: viewStaff, parents: viewParents, plan: viewPlan, notify: viewNotify }[U.tab] || viewPlan)(); drawing = false;
    if (top && $('.list')) { $('.list').scrollLeft = top[0]; $('.list').scrollTop = top[1]; }
    const now = $('#reply'); if (draft && now && now.dataset.who === draft[0]) { now.value = draft[1]; readBox(); }
    if (f) { const x = $$('[data-f],[data-do]').find(y => nameOf(y) === f); if (x) { const tab = tabbed; tabbed = false; x.focus({ preventScroll: true }); if (x.type === 'text') { if (tab) x.select(); else if (caret) x.setSelectionRange(...caret); } } }
    if (U.tab === 'plan') mark();
    fit();
  }
  /* 黑板夠寬就兩週並排，不夠寬就一週一塊 */
  function fit() {
    const b = $('.board'); if (!b) return;
    const n = b.clientWidth >= 780;
    if (n !== two) { two = n; render(); }
  }

  const head = () => `<div><h1>IEP 會議排程小幫手</h1><p>${S.demo ? '目前是示範資料，學生、老師和時間都是編的' : `${esc(S.title)}　${md(S.from)}到 ${md(S.to)}`}</p></div>
    <div class="row"><span class="row" id="net">${netBar()}</span>${S.demo ? btn('換成自己的資料', 'blank') : ''}<a class="btn quiet" href="${SITE}guide/" target="_blank" rel="noopener">使用說明</a><button type="button" class="btn quiet" data-do="undo" ${undo.length ? '' : 'disabled'}>復原</button>${btn('存檔與讀檔', 'files', {}, 'quiet')}</div>`;

  function navs() {
    const wait = S.people.filter(p => p.id !== 'me' && !p.done).length, rep = S.meets.filter(m => m.replied || m.away).length, can = canAsk().length;
    const ok = placed().length, left = S.meets.length - ok, bad = D.bad.size;
    const items = [
      ['list', '1 學生名單', `${S.meets.length} 位學生`],
      ['staff', '2 老師時間', S.meets.length && meBlank() ? '先點您自己的課表' : S.people.length < 2 ? '還沒有老師' : wait ? `${wait} 位還沒${linked() ? '填' : '確認'}` : linked() ? '都填好了' : '都確認了'],
      ['parents', '3 家長時間', linked() && can && (wait || !rep) ? `${can} 位可以${wait ? '先' : ''}傳了` : S.meets.length && linked() && wait && !S.meets.some(m => m.told || m.replied) ? '等老師填好再傳' : S.meets.length ? `${rep} 位${linked() ? '填好' : '已回覆'}${S.meets.length - rep ? `，${S.meets.length - rep} 位還沒` : ''}` : '還沒有學生'],
      ['plan', '4 排會議', !S.ran ? '還沒排' : `${ok} 場排好${left + bad ? `，${left + bad} 場待處理` : ''}`],
      ['notify', '5 通知', ok ? `可以通知 ${ok} 場` : '排好後才有']
    ];
    return items.map(([id, a, b]) => `<button type="button" data-do="tab" data-tab="${id}" data-f="nav-${id}" ${U.tab === id ? 'aria-current="page"' : ''}><b><i>${a.slice(0, 2)}</i>${a.slice(2)}</b><span>${b}</span></button>`).join('');
  }

  /* 時間表：欄是日期、列是節次；放假日縮成一條 */
  function grid(cell, cls = '') {
    const weeks = []; for (const d of E.daysOf(S)) (weeks[d.week] = weeks[d.week] || []).push(d);
    const list = weeks.filter(Boolean), out = [], n = two ? 2 : 1;
    for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n).flat());
    const most = Math.max(0, ...out.map(b => b.length)), ps = S.periods.filter(p => p.use);
    if (!out.length || !ps.length) return '<p class="lead">還沒有可以排的日期或節次，請到「學生名單」設定。</p>';
    return out.map(ds => `<table class="tt ${cls}" ${ds.length < most ? `style="width:calc(var(--pw) + (100% - var(--pw)) * ${ds.length / most})"` : ''}>
      <thead><tr><td class="per"></td>${ds.map(d => d.off ? `<th class="off">${d.md}</th>` : `<th scope="col">${d.md}<small>週${d.wd}</small></th>`).join('')}</tr></thead>
      <tbody>${ps.map((p, i) => `<tr><th class="per" scope="row">${esc(p.name)}<small>${p.s}</small></th>${ds.map(d => d.off ? (i ? '' : `<td class="off" rowspan="${ps.length}"><span>${esc(d.off)}</span></td>`) : cell(`${d.key}|${p.id}`, `${d.w}|${p.id}`)).join('')}</tr>`).join('')}</tbody></table>`).join('');
  }

  /* 自己的課表空白時，列出來的時段一定不對，先擋下來 */
  const meBlank = () => !Object.keys(P('me').week).length && !Object.keys(P('me').dates).length;
  const meFirst = () => meBlank() ? `<div class="card r"><h3>您自己的課表還沒點</h3><p>每場會議您都要到，先點好課表，才知道哪些時段可以拿去問老師和家長。</p>${btn('去點我的課表', 'person', { p: 'me' }, 'go')}</div>` : '';

  const empty = (text, label, tab) => `<div class="page"><h2>${text}</h2><div>${btn(label, 'tab', { tab }, 'go')}</div></div>`;

  /* ============================================================
     4 排會議
     ============================================================ */
  function viewPlan() {
    if (!S.meets.length) return empty('還沒有學生，先建立名單。', '去建立學生名單', 'list');
    return `<div class="split"><aside class="side" id="side">${sidePlan()}</aside>
      <section class="board" aria-label="會議時間表"><div class="top"><h2>${esc(S.title)}</h2><p class="lead" id="lead"></p></div><div id="bd">${grid(cellPlan)}</div></section></div>`;
  }

  function cellPlan(k, w) {
    const here = Object.entries(S.plan).filter(([id, a]) => a.k === k && M(id)), me = P('me');
    const free = E.isFree(me, A.byKey.get(k));
    if (here.length) return `<td data-k="${k}">${here.map(([id, a]) => tag(id, a)).join('')}</td>`;
    if (!free) return `<td data-k="${k}" class="busy">${me.dates[k] === 'x' ? '不方便' : busyWord(k)}</td>`;
    const n = S.ran ? 0 : S.meets.filter(m => feas(m.id).has(k)).length;
    return `<td data-k="${k}">${n ? `<span class="cnt"><b>${n}</b> 位</span>` : ''}</td>`;
  }

  function tag(id, a) {
    const m = M(id), bad = D.bad.has(id), may = E.parentSays(m, a.k) === 'm', i = fresh.indexOf(id);
    return `<button type="button" draggable="true" class="tag ${bad ? 'bad' : may ? 'maybe' : ''} ${a.pin ? 'pin' : ''} ${i >= 0 ? 'new' : ''}" ${i > 0 ? `style="animation-delay:${i * 45}ms"` : ''} data-do="pick" data-m="${id}" data-f="tag-${id}"
      title="${esc(`${m.code} ${m.cls} ${nm(m.teacher)} ${m.kind}｜${lab(a.k)} ${clock(a.k)}${a.pin ? '｜已固定' : ''}`)}"><b>${esc(m.code)}${bad ? '<small> 有問題</small>' : may ? '<small> 勉強</small>' : ''}</b><small>${esc(nm(m.teacher))}</small></button>`;
  }

  function sidePlan() {
    const n = placed().length, left = S.meets.length - n;
    if (!S.ran) return `${meFirst()}<h2>${S.meets.length} 位學生，一次排完</h2>
      <p class="note">黑板上的數字，是老師和家長都可以的學生有幾位。</p>
      ${btn('開始自動排程', 'run', {}, 'go big')}
      ${prefs()}<h3>時段最少的學生</h3>${hard()}`;
    const soft = placed().filter(m => !D.bad.has(m.id) && (E.parentSays(m, S.plan[m.id].k) === 'm' || missing(m).length || unsure(m).length));
    return `${U.pick ? pickCard(U.pick) : ''}
      <p class="sum"><b>${n}</b> 場排好了<br>${left ? `還有 ${left} 位學生要處理` : D.bad.size ? `有 ${D.bad.size} 場的時間有問題` : `${S.meets.length} 位學生都排到了`}</p>
      <div class="row">${left || D.bad.size ? '' : btn('去通知大家', 'tab', { tab: 'notify' }, 'go')}${btn('重新排程', 'run')}${btn('全部固定', 'pinall', {}, 'quiet')}</div>
      ${[...D.bad].filter(([id]) => S.plan[id]).map(([id, list]) => badCard(id, list)).join('')}
      ${D.cards.map(stuckCard).join('')}
      ${soft.length ? `<div class="card y"><h3>要再確認的場次</h3><ul>${soft.map(m => `<li><span><b>${esc(m.code)}</b>　${lab(S.plan[m.id].k)}<br>${[E.parentSays(m, S.plan[m.id].k) === 'm' ? '家長說勉強可以' : '', ...missing(m).map(p => `${nm(p)}沒空，改交書面意見`), ...unsure(m).map(p => `${p.name}還沒${p.done ? '回答過這個時段' : linked() ? '填時間' : '確認時間'}`)].filter(Boolean).map(esc).join('；')}</span></li>`).join('')}</ul></div>` : ''}
      <p class="note">固定的場次，重新排程時不會動。</p>${prefs()}<div>${btn('全部取出，從頭再排', 'clear', {}, 'quiet')}</div>`;
  }

  /* 這個時段，哪些要到場的老師還沒有親口說可以 */
  const unsure = m => team(m).map(P).filter(p => p && (!p.done || (p.reply && !asked(p).has(S.plan[m.id].k) && p.dates[S.plan[m.id].k] !== 'o' && !p.week[S.plan[m.id].k.replace(/^[^|]+/, d => E.toDate(d).getDay())])));
  const missing = m => S.plan[m.id] && A.byKey.has(S.plan[m.id].k) ? A.rows.get(m.id).miss.get(S.plan[m.id].k) : [];

  const prefs = () => `<div class="pref"><div class="row"><span class="grow">我一天最多開幾場</span><span class="step"><button type="button" data-do="cap" data-v="-1" data-f="cap-" aria-label="減少一場">−</button><b>${S.maxDay} 場</b><button type="button" data-do="cap" data-v="1" data-f="cap+" aria-label="增加一場">＋</button></span></div>
    <label class="check"><input type="checkbox" data-in="group" data-f="group" ${S.group ? 'checked' : ''}>同一位導師的會議盡量排同一天</label></div>`;

  function hard() {
    const list = S.meets.map(m => ({ m, n: feas(m.id).size, wait: !m.replied && !m.away })).sort((a, b) => a.wait - b.wait || a.n - b.n).slice(0, 8);
    const most = Math.max(1, ...list.map(x => x.n));
    return `<div class="bars">${list.map(x => `<div class="${x.wait ? '' : x.n < 2 ? 'r' : x.n < 3 ? 'y' : ''}"><b>${esc(x.m.code)}</b><i style="width:${x.wait ? 0 : Math.max(4, x.n / most * 100)}%"></i><span>${x.wait ? '等家長回' : `${x.n} 個時段`}</span></div>`).join('')}</div>`;
  }

  function pickCard(id) {
    const m = M(id), a = S.plan[id], others = [...feas(id)].filter(([k]) => !a || k !== a.k);
    return `<div class="card on"><div class="row"><h2 class="grow">${esc(m.code)}</h2>${btn('關閉', 'unpick', {}, 'quiet')}</div>
      <p>${esc(m.cls)}　${esc(nm(m.teacher))}　${esc(m.kind)}<br>${a ? `現在排在 <b>${lab(a.k)}</b> ${clock(a.k)}${a.pin ? '（已固定）' : ''}` : '還沒排到時段'}<br>要到場：我、${team(m).map(nm).map(esc).join('、')}${m.away ? '' : '、家長'}</p>
      ${a ? `<div class="row">${btn(a.pin ? '取消固定' : '固定這個時段', 'pin', { m: id })}${btn('取出', 'out', { m: id }, 'quiet')}</div>` : ''}
      <p><b>${others.length ? '也可以改到：' : '沒有其他老師和家長都可以的時段。'}</b></p>
      ${others.length ? `<div class="row">${others.map(([k, v]) => { const h = holder(k, id); return btn(`${lab(k)}${v === 'm' ? '（勉強）' : ''}${h ? `，現在是 ${M(h).code}` : ''}`, 'put', { m: id, k }, 'quiet'); }).join('')}</div>` : ''}
      <div>${btn('看這位家長的時間', 'goto', { m: id }, 'quiet')}</div></div>`;
  }

  const badText = (id, x) => x.t === 'busy' ? `${nm(x.p)}這個時段沒空` : x.t === 'parent' ? '家長沒有選這個時段' : x.t === 'off' ? '這天或這節現在不排會議' : `和 ${(M(x.m) || {}).code} 排在同一個時段`;
  const badCard = (id, list) => `<div class="card r"><h3>${esc(M(id).code)}　${A.byKey.has(S.plan[id].k) ? lab(S.plan[id].k) : md(S.plan[id].k.split('|')[0])}有問題</h3><p>${list.map(x => esc(badText(id, x))).join('；')}。</p><div class="row">${btn('換一個時段', 'rehome', { m: id }, 'go')}${btn('取出', 'out', { m: id }, 'quiet')}</div></div>`;

  /* 排不進去的學生：說明卡在哪裡，並列出真的有效的解法 */
  function stuckCard(c, ci) {
    const m = M(c.id), codes = c.group.map(id => M(id).code), li = [];
    const fix = (t, i, text, label) => li.push(`<li><span>${text}</span>${btn(label, 'fix', { c: ci, t, i }, li.length ? '' : 'go')}</li>`);
    let why = '';
    if (c.why === 'wait') return `<div class="card y"><h3>${esc(m.code)}　${esc(m.cls)}　${esc(nm(m.teacher))}</h3><p>${linked() ? (m.told && closed(DUE.p) ? '家長到截止都沒有填。' : '家長還沒填時間。') : m.sent ? '家長還沒回覆。' : '還沒收到這位家長的時間。'}</p><div class="row">${trial() ? btn('用家長的畫面試填', 'see', { x: c.id }, 'go') : ''}${btn(linked() ? '看這位家長' : '填家長的時間', 'goto', { m: c.id }, trial() ? 'quiet' : 'go')}</div></div>`;
    if (c.why === 'fits') return `<div class="card y"><h3>${esc(m.code)}　${esc(m.cls)}　${esc(nm(m.teacher))}</h3><p>有時段可以排，還沒放進去。</p>${btn('排進去', 'fill', {}, 'go')}</div>`;
    if (c.why === 'nostaff') {
      why = '要到場的老師在這段期間沒有共同空堂。';
      for (const x of (c.near || []).slice(0, 2)) li.push(`<li><span>請${esc(nm(x.p))}調開一節，例如 ${x.list.slice(0, 3).map(lab).join('、')}，就有時段可以問家長。</span>${btn(`看${nm(x.p)}的時間`, 'person', { p: x.p })}</li>`);
    } else if (c.why === 'noslot') why = Object.values(m.parent).some(v => v === 'y' || v === 'm') ? '家長可以的時間，都剛好有老師沒空。' : '家長在列出來的時段都不方便，還不知道他什麼時間可以。';
    else if (c.fullDays.length) why = `${c.fullDays.map(md).join('、')}已經排滿一天 ${S.maxDay} 場，${esc(m.code)} 家長可以的時段都在這${c.fullDays.length > 1 ? '幾' : ''}天。`;
    else if (!c.slots.length) why = '家長可以的時段，都被已經固定的場次用掉了。';
    else if (c.slots.length === 1) why = `${codes.map(esc).join(' 和 ')} 的家長都只能選 <b>${lab(c.slots[0])}</b>，只排得下一場。`;
    else why = `${codes.map(esc).join('、')} 這 ${codes.length} 位能選的時段，加起來只有 ${c.slots.length} 個${c.slots.length < 5 ? `：${c.slots.map(lab).join('、')}` : ''}。`;
    c.open.slice(0, 3).forEach((o, i) => fix('open', i, `請<b>${esc(nm(o.p))}</b>把 <b>${lab(o.k)}</b> 調開。${esc(M(o.m).code)} 的家長說那時候可以${o.m === c.id ? '' : `，${esc(M(o.m).code)} 換過去，${esc(m.code)} 就排得進去`}。`, '已經調開了，補排'));
    const seen = new Set();
    c.paper.forEach((o, i) => { const key = o.m + o.p; if (seen.size > 1 || seen.has(key)) return; seen.add(key); fix('paper', i, `${esc(M(o.m).code)} 的會議，讓<b>${esc(nm(o.p))}</b>改交書面意見，就能排在 ${lab(o.k)}。`, '改成書面，補排'); });
    if (c.maxDay) fix('cap', 0, `一天的上限從 ${S.maxDay} 場改成 ${c.maxDay} 場。`, `改成 ${c.maxDay} 場，補排`);
    c.unpin.slice(0, 2).forEach((id, i) => fix('unpin', i, `${esc(M(id).code)} 固定在 ${lab(S.plan[id].k)}。如果能換時間，${esc(m.code)} 就排得進去。`, `取消固定 ${M(id).code}，補排`));
    const q = c.ask.slice(0, 3).map(x => ({ id: x.m, code: esc(M(x.m).code), n: x.list.length }));
    if (q.length) li.push(`<li><span>再問 <b>${q.map(x => x.code).join('、')}</b> 的家長還有沒有別的時間。老師都有空的時段，${q.map(x => `${x.code} 還有 ${x.n} 個`).join('，')}。</span><div class="row">${q.map(x => btn(`看 ${M(x.id).code}`, 'goto', { m: x.id })).join('')}</div></li>`);
    return `<div class="card r"><h3>${esc(m.code)}　${esc(m.cls)}　${esc(nm(m.teacher))}</h3><p>${why}</p>${m.note ? `<p>家長寫：${esc(m.note)}</p>` : ''}${li.length ? `<p><b>${li.length > 1 ? '下面做到一項，就排得進去：' : '可以這樣處理：'}</b></p><ul>${li.join('')}</ul>` : ''}</div>`;
  }

  /* 選了一張名牌之後，在黑板上標出可以去的格子 */
  function mark() {
    const bd = $('#bd'); if (!bd) return;
    $$('.hint', bd).forEach(x => x.remove());
    $$('td[data-k]', bd).forEach(td => td.classList.remove('can', 'maybe', 'dimmed', 'over'));
    $$('.tag.on', bd).forEach(x => x.classList.remove('on'));
    bd.classList.toggle('picking', !!U.pick);
    $('#lead').textContent = U.pick ? `正在移動 ${M(U.pick).code}：點「可以」或「勉強」的格子就會換過去。` : S.ran ? '點名牌可以換時段，也可以直接拖曳。紅點是已經固定的場次。' : `${md(S.from)}到 ${md(S.to)}　${S.place}`;
    if (!U.pick) return;
    const r = A.rows.get(U.pick), cur = S.plan[U.pick] && S.plan[U.pick].k;
    const self = $(`.tag[data-m="${U.pick}"]`, bd); if (self) self.classList.add('on');
    for (const td of $$('td[data-k]', bd)) {
      const k = td.dataset.k; if (k === cur) continue;
      const v = r.feas.get(k), busy = !!td.querySelector('.tag');
      if (v) { td.classList.add('can'); if (v === 'm') td.classList.add('maybe'); if (!busy) td.insertAdjacentHTML('beforeend', `<span class="hint">${v === 'm' ? '勉強' : '可以'}</span>`); }
      else { td.classList.add('dimmed'); if (!busy && !r.block.get(k).length) td.insertAdjacentHTML('beforeend', '<span class="hint">老師<wbr>有空</span>'); }
    }
  }
  function pick(id) { U.pick = id; $('#side').innerHTML = sidePlan(); mark(); }

  /* 把一場會議放到某個時段；有疑問先問清楚，並把答案記回資料 */
  function place(id, k) {
    const m = M(id), r = A.rows.get(id), cur = S.plan[id] && S.plan[id].k; if (k === cur) return;
    const h = holder(k, id), b = r.block.get(k), says = E.parentSays(m, k), day = k.split('|')[0];
    const load = Object.entries(S.plan).filter(([i, a]) => i !== id && i !== h && a.k.startsWith(day)).length + 1;
    const facts = [...b.map(p => p === 'me' ? '您自己這個時段有課或有事' : `${nm(p)}這個時段沒空`), ...(says === 'n' ? ['家長說這個時段不行'] : !says ? ['家長沒有選這個時段'] : [])];
    const notes = load > S.maxDay ? [`這一天會有 ${load} 場，超過一天 ${S.maxDay} 場`] : [];
    const put = swap => change(() => {
      for (const p of b) P(p).dates[k] = 'o';
      if (says !== 'y' && says !== 'm') m.parent[k] = 'y';
      if (h) { if (swap) S.plan[h] = { k: cur, pin: S.plan[h].pin }; else delete S.plan[h]; }
      S.plan[id] = { k, pin: true }; S.ran = true; U.pick = '';
      return `${m.code} 排在 ${lab(k)}，已經固定${h ? (swap ? `；${M(h).code} 換到 ${lab(cur)}` : `；${M(h).code} 退回待處理`) : ''}`;
    });
    if (!facts.length && !notes.length && !h) return put();
    const canSwap = h && cur && feas(h).has(cur);
    ask(`把 ${m.code} 排到 ${lab(k)}？`, `${[...facts, ...notes].map(x => `<p>${esc(x)}。</p>`).join('')}${h ? `<p>這個時段現在是 ${esc(M(h).code)}（${esc(nm(M(h).teacher))}）。</p>` : ''}${facts.length ? `<p class="note">確認過可以才按下去，這裡會一起記成${[b.length ? '老師已經調開' : '', says ? '' : '家長可以', says === 'n' ? '家長可以' : ''].filter(Boolean).join('、')}。</p>` : ''}`,
      [canSwap ? { t: `和 ${M(h).code} 對調`, go: 1, f: () => put(true) } : null, { t: h ? `排這裡，${M(h).code} 先取出` : facts.length ? '確認過了，排這裡' : '排這裡', go: !canSwap, f: () => put(false) }, { t: '不要動' }].filter(Boolean));
  }

  /* ============================================================
     2 老師時間
     ============================================================ */
  const meetsOf = id => S.meets.filter(m => m.teacher === id || m.must.includes(id) || m.opt.includes(id));
  const askKeys = p => { const set = new Set(); for (const m of meetsOf(p.id)) for (const s of A.slots) if (A.rows.get(m.id).block.get(s.k).every(x => x === p.id && p.dates[s.k] === 'x')) set.add(s.k); return A.slots.map(s => s.k).filter(k => set.has(k)); };
  const keysOf = p => p.sent ? p.sent.keys : askKeys(p);

  /* 訊息裡的時段清單：同一天排一行 */
  function slotLines(keys, show) {
    const by = {}; keys.forEach((k, i) => { const d = k.split('|')[0]; (by[d] = by[d] || []).push(`${i + 1}) ${show(k)}`); });
    return Object.entries(by).map(([d, l]) => `${md(d)}\n${l.join('　')}`).join('\n');
  }
  const known = p => p.sent ? p.sent.known : Object.keys(p.week).length > 0;      // 有沒有點過這位老師的課表
  function staffMsg(p) {
    const ms = meetsOf(p.id), k1 = known(p);
    return `${p.name}您好，我是${S.myTitle}。\n這次有 ${ms.length} 場會議想請您參加：${ms.map(m => m.code).join('、')}，每場大約 ${S.minutes} 分鐘。\n\n${k1 ? '下面是我們都有空的時段，請回覆「不方便」的號碼：' : '下面是我有空的時段，請回覆您「可以」的號碼，麻煩盡量多選幾個：'}\n\n${slotLines(keysOf(p), k => per(k).name)}\n\n都可以的話，回「都可以」就好。${S.staffBy ? `\n麻煩在 ${md(S.staffBy)}前回覆，謝謝您！` : '\n謝謝您！'}`;
  }

  function viewStaff() {
    const link = linked(), all = link && U.p === 'all' && S.people.length > 1, p = P(U.p) || P('me'); if (!all) U.p = p.id;
    const me = p.id === 'me', ms = meetsOf(p.id), keys = me || link ? [] : keysOf(p);
    const list = (link && S.people.length > 1 ? `<button type="button" class="pick" data-do="person" data-p="all" data-f="p-all" ${all ? 'aria-current="true"' : ''}><b>全部老師</b><small>看誰還沒填</small></button>` : '') + S.people.map(x => {
      const st = x.id === 'me' ? '' : link ? (meetsOf(x.id).length ? chip(stateOf(x)) : '') : x.done ? '<em>已確認</em>' : x.sent ? '<em class="y">等回覆</em>' : '<em class="r">還沒問</em>';
      return `<button type="button" class="pick" data-do="person" data-p="${x.id}" data-f="p-${x.id}" ${!all && x.id === p.id ? 'aria-current="true"' : ''}><b>${esc(x.name)}</b><small>${esc(x.role)}${x.id === 'me' ? '' : `，${meetsOf(x.id).length} 場`}</small>${st}</button>`;
    }).join('');
    if (all) return `<div class="split three"><div class="list">${list}</div>${overStaff()}</div>`;
    const askBox = me ? `<h2>先點出您自己的時間</h2><p>每場會議您都要到，所以只有您的空堂會拿去問老師和家長。</p>
        <ol class="steps"><li><h3>每週固定的課</h3><p>有課的格子點一下，變成「有課」。按住滑鼠拖曳，可以一次改一整塊。</p></li>
        <li><h3>私人行程、臨時有事</h3><p>切換到「這段期間」，點那一天那一節，變成「不方便」。可以調開的課，點一下變成「已調開」。</p>${U.view === 'dates' ? '' : btn('切換到這段期間', 'view', { v: 'dates' })}</li></ol>
        ${meBlank() ? '' : `<div class="card on"><p><b>都點好了，下一步：</b></p>${S.people.length < 2 ? btn('去建立學生名單', 'tab', { tab: 'list' }, 'go') : btn(linked() ? '把連結傳給老師' : '去問老師', 'person', { p: linked() ? 'all' : S.people[1].id }, 'go')}</div>`}`
      : meBlank() ? meFirst() : !ms.length ? '<h2>這位老師目前沒有會議</h2><p>到「學生名單」把他加進某位學生的會議，就會產生訊息。</p>'
      : link ? linkBox(p)
      : `${linkAd()}<h3>傳給${esc(p.name)}的訊息</h3>${dayBox(DUE.s)}${stale(p, askKeys(p))}<div class="msg tall">${esc(keys.length ? staffMsg(p) : '目前沒有共同空堂，請先看右邊的課表。')}</div>
         <div>${keys.length ? btn('複製訊息', 'copyStaff', { p: p.id }, 'go') : ''}</div>
         ${known(p) || !keys.length ? '' : '<p class="note">還沒點這位老師的課表，所以列出您所有的空堂，請老師回「可以」的號碼。先在右邊點好課表，清單會短很多。</p>'}
         <label class="f">${known(p) ? '老師回覆不方便的號碼' : '老師回覆可以的號碼'}<input type="text" id="reply" data-f="reply" data-who="${p.id}" data-max="${keys.length}" data-mode="${known(p) ? 'no' : 'ok'}" data-rest="1" autocomplete="off" placeholder="${known(p) ? '例如：2、5，或「都可以」' : '例如：1、4、6'}"></label>
         <div class="read" id="read" hidden></div>
         <div class="row">${btn('填入並確認', 'fillStaff', { p: p.id }, 'go')}${btn(p.done ? '改成還沒確認' : '直接標成已確認', 'doneStaff', { p: p.id }, 'quiet')}</div>`;
    const wk = U.view !== 'dates';
    return `<div class="split three"><div class="list">${list}</div><aside class="side">${askBox}</aside>
      <section class="board" aria-label="${esc(p.name)}的時間"><div class="top"><h2>${esc(p.name)}</h2>
      <div class="seg"><button type="button" data-do="view" data-v="week" data-f="v-week" aria-pressed="${wk}">每週課表</button><button type="button" data-do="view" data-v="dates" data-f="v-dates" aria-pressed="${!wk}">這段期間</button></div><p class="lead">${wk ? '點格子切換有課和空堂' : `${link && !me ? '點一下可以改成「不方便」' : '空堂點一下變成「不方便」'}，有課點一下變成「已調開」`}</p></div>
      <div id="bd">${wk ? weekGrid(p) : `${grid((k, w) => dateCell(p, k, w, keys.indexOf(k) + 1, link && !me ? new Set(offer(p)) : null))}`}</div></section></div>`;
  }
  const weekGrid = p => `<table class="tt wk"><thead><tr><td class="per"></td>${[1, 2, 3, 4, 5].map(w => `<th scope="col">週${E.WD[w]}</th>`).join('')}</tr></thead><tbody>${S.periods.filter(q => q.use).map(q => `<tr><th class="per" scope="row">${esc(q.name)}<small>${q.s}</small></th>${[1, 2, 3, 4, 5].map(w => { const id = `${w}|${q.id}`, on = p.week[id]; return `<td><button type="button" class="cell ${on ? 'busy' : 'free'}" data-w="${id}" data-f="w-${id}">${on ? busyWord(id) : '空堂'}</button></td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
  function dateCell(p, k, w, n, open) {
    const o = p.dates[k], on = p.week[w], said = open && p.reply && open.has(k) ? asked(p).has(k) : null;
    const [c, t] = o === 'x' ? ['n', '不方便'] : o === 'o' ? ['o', '已調開'] : on ? ['busy', busyWord(k)] : said ? ['y', '可以'] : !open ? ['free', '空堂'] : !open.has(k) ? ['busy', E.isFree(P('me'), A.byKey.get(k)) ? '不用問' : '我沒空'] : p.done ? ['free', said === false ? '還沒問' : '空堂'] : ['free', '還沒填'];
    return `<td><button type="button" class="cell ${c}" data-do="date" data-k="${k}" data-w2="${w}" data-f="d-${k}">${n && c !== 'busy' ? `<b>${n}</b>` : ''}${t}</button></td>`;
  }
  /* 訊息傳出去以後號碼就固定；老師時間又變動時提醒重傳 */
  function stale(x, now) {
    if (!x.sent) return '';
    const gone = x.sent.keys.map((k, i) => now.includes(k) ? 0 : i + 1).filter(Boolean), more = now.filter(k => !x.sent.keys.includes(k)).length;
    const base = `<p class="note">${esc(x.sent.at)} 複製過，號碼已經固定。</p>`;
    if (!gone.length && !more) return base;
    return `<div class="read r">複製訊息之後，時間有變動：${gone.length ? `${gone.join('、')} 號現在不能用` : ''}${gone.length && more ? '，' : ''}${more ? `多了 ${more} 個新時段` : ''}。</div><div>${btn('用現在的時段重做訊息', 'renew', { x: x.id }, 'warn')}</div>`;
  }

  /* ============================================================
     3 家長時間
     ============================================================ */
  const parentKeys = m => m.sent ? m.sent.keys : A.rows.get(m.id).open;
  function parentMsg(m) {
    return `家長您好，我是${S.myTitle}。\n想邀請您來參加孩子的「${m.kind}」，大約 ${S.minutes} 分鐘${S.place ? `，地點在${S.place}` : ''}。\n\n下面的時間老師們都有空，請回覆您可以的號碼，盡量選 3 個以上，比較容易排到：\n\n${slotLines(parentKeys(m), k => per(k).s)}\n\n回覆範例：1、3、5，勉強 7\n都不方便的話，請告訴我您平常什麼時間可以，我再和老師們協調。${S.parentBy ? `\n麻煩在 ${md(S.parentBy)}前回覆，謝謝您！` : '\n謝謝您！'}`;
  }
  function viewParents() {
    if (!S.meets.length) return empty('還沒有學生，先建立名單。', '去建立學生名單', 'list');
    const link = linked(), all = link && (U.m === 'all' || !M(U.m)), m = M(U.m) || S.meets[0]; U.m = all ? 'all' : m.id;
    const r = A.rows.get(m.id), keys = link ? [] : parentKeys(m), notYet = team(m).filter(id => P(id) && !P(id).done);
    const list = (link ? `<button type="button" class="pick" data-do="parent" data-m="all" data-f="m-all" ${all ? 'aria-current="true"' : ''}><b>全部家長</b><small>看誰還沒填</small></button>` : '') + S.meets.map(x => {
      const n = feas(x.id).size;
      const st = link ? chip(stateOf(x)) : x.away ? '<em>不到場</em>' : !x.replied ? (x.sent ? '<em class="y">等回覆</em>' : '<em class="r">還沒問</em>') : n > 1 ? `<em>${n} 個時段</em>` : `<em class="${n ? 'y' : 'r'}">${n ? '只有 1 個' : '沒有時段'}</em>`;
      return `<button type="button" class="pick" data-do="parent" data-m="${x.id}" data-f="m-${x.id}" ${!all && x.id === m.id ? 'aria-current="true"' : ''}><b>${esc(x.code)}</b><small>${esc(x.cls)} ${esc(nm(x.teacher))}</small>${st}</button>`;
    }).join('');
    if (all) return `<div class="split three"><div class="list">${list}</div>${overParents()}</div>`;
    const had = link && m.reply ? asked(m) : null;      // 用連結填的家長，看過哪些時段
    const cell = (k, w) => {
      const b = r.block.get(k), v = m.parent[k] || '', n = keys.indexOf(k) + 1;
      if (b.length) return `<td><button type="button" class="cell ${v === 'y' || v === 'm' ? 'half' : 'busy'}" data-do="say" data-k="${k}" data-f="s-${k}">${v === 'y' || v === 'm' ? '<b>家長行</b>' : ''}<span>${b.length > 1 ? `${b.length} 人` : esc(nm(b[0]))}</span><span>沒空</span></button></td>`;
      const [c, t] = m.away ? ['y', '可以'] : v === 'y' ? ['y', '可以'] : v === 'm' ? ['m', '勉強'] : v === 'n' ? ['n', '不行'] : ['free', !m.replied ? '未回' : had && !had.has(k) ? '沒問過' : '沒選'];
      return `<td><button type="button" class="cell ${c}" data-do="say" data-k="${k}" data-f="s-${k}">${link ? '' : `<b>${n || '新'}</b>`}${t}</button></td>`;
    };
    return `<div class="split three"><div class="list">${list}</div><aside class="side">
      ${meBlank() ? meFirst() : link ? `${linkBox(m)}${awayBox(m)}` : `${linkAd()}<h3>傳給 ${esc(m.code)} 家長的訊息</h3>
      ${notYet.length ? `<div class="read r">${notYet.map(nm).map(esc).join('、')}還沒確認時間，建議確認後再問家長。</div>` : ''}
      ${dayBox(DUE.p)}${stale(m, r.open)}<div class="msg tall">${esc(keys.length ? parentMsg(m) : '要到場的老師目前沒有共同空堂，請先到「老師時間」調整。')}</div>
      <div>${keys.length ? btn('複製訊息', 'copyParent', { m: m.id }, m.replied ? '' : 'go') : ''}</div>
      <label class="f">家長的回覆<input type="text" id="reply" data-f="reply" data-who="${m.id}" data-max="${keys.length}" data-mode="ok" autocomplete="off" placeholder="例如：1、3、5，勉強 7"></label>
      <div class="read" id="read" hidden></div>
      <div class="row">${btn('填入回覆', 'fillParent', { m: m.id }, m.replied ? '' : 'go')}${m.replied ? btn('清掉回覆', 'wipe', { m: m.id }, 'quiet') : ''}</div>
      ${m.note ? `<div class="read"><b>家長原話</b><br>${esc(m.note)}</div>` : ''}
      ${awayBox(m)}`}</aside>
      <section class="board" aria-label="${esc(m.code)} 家長的時間"><div class="top"><h2>${esc(m.code)}　${esc(m.cls)}　${esc(nm(m.teacher))}</h2>
      <p class="lead">要到場：我、${team(m).map(nm).map(esc).join('、')}${m.away ? '' : '、家長'}。${link ? '家長填好會自動出現在這裡，' : '格子裡的號碼和訊息裡的一樣，'}點格子可以切換可以、勉強、不行。</p></div><div id="bd">${grid(cell)}</div></section></div>`;
  }

  const awayBox = m => `<label class="check"><input type="checkbox" data-in="away" data-m="${m.id}" data-f="away" ${m.away ? 'checked' : ''}>家長不到場，改用電話或書面</label>`;

  /* ============================================================
     用連結請大家填：狀態、訊息、總覽
     ============================================================ */
  const day = iso => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const notYet = m => team(m).filter(id => P(id) && !P(id).done);
  const canAsk = () => meBlank() ? [] : S.meets.filter(m => !m.away && !m.told && !filled(m) && !notYet(m).length);      // 要出席的老師都填好了，還沒傳給家長
  const count = x => x.role ? listOf(x.reply && x.reply.y).length : feas(x.id).size;
  function stateOf(x) {      // [顏色, 短的, 完整的]
    if (!x.role && x.away) return ['', '不到場', '不到場，改用電話或書面'];
    if (filled(x)) {
      if (x.role) return x.reply ? [count(x) ? '' : 'r', count(x) ? `${count(x)} 個時段` : '都不行', count(x) ? `填好了，選了 ${count(x)} 個時段` : '填好了，這些時段都不行'] : ['', '已確認', '已確認'];
      const n = count(x);
      return n > 1 ? ['', `${n} 個時段`, `填好了，有 ${n} 個時段可以排`] : n ? ['y', '只有 1 個', '填好了，只有 1 個時段可以排'] : ['r', '沒有時段', '填好了，但是沒有可以排的時段'];
    }
    if (tardy(x)) return ['y', '太晚填', '截止以後才填，沒有放進來'];
    if (x.told && closed(due(x))) return ['r', '沒有填', '到截止都沒有填'];
    if (x.told) return ['y', '等他填', `${day(x.told)} 複製過訊息，等他填`];
    if (!x.role && notYet(x).length) return ['', '等老師', `先等${notYet(x).map(nm).join('、')}填好`];
    return x.role ? ['r', '還沒傳', '還沒傳連結'] : ['b', '可以傳了', '可以傳給家長了'];
  }
  const chip = ([c, t]) => `<em class="${c}">${esc(t)}</em>`;
  const linkOf = x => trial() ? `【這裡會是${gapped(who(x))}的專屬連結】` : BOX.link(SITE, x.link, net.id);
  const kindOf = x => filled(x) && (x.reply || !x.role) ? 'again' : U.kind || (before(x.told) ? 'remind' : 'first');
  function linkMsg(x, kind) {
    const url = linkOf(x), by = till(due(x), '謝謝您！'), hi = x.role ? x.name : '家長', thing = x.role ? '時段' : '時間';
    if (kind === 'remind') return `${hi}您好，提醒您填一下可以開會的${thing}，點連結就能選，不用登入：\n${url}\n\n${by}`;
    if (kind === 'again') return `${hi}您好，謝謝您填的${thing}。目前還湊不到大家都有空的時候，想麻煩您再打開連結，多選幾個可以的${thing}：\n${url}\n\n${by}`;
    if (x.role) { const ms = meetsOf(x.id); return `${x.name}您好，我是${S.myTitle}。\n${S.title}有 ${ms.length} 場想請您參加（${ms.map(m => m.code).join('、')}），每場大約 ${S.minutes} 分鐘。\n\n請點下面的連結，選您可以的時段，不用登入。選越多越容易排到：\n${url}\n\n${by}`; }
    return `家長您好，我是${S.myTitle}。\n想邀請您來參加孩子的「${x.kind}」，大約 ${S.minutes} 分鐘${S.place ? `，地點在${S.place}` : ''}。\n\n請點下面的連結，選您可以來的時間，不用登入。選 3 個以上，比較容易排到：\n${url}\n\n${by}`;
  }
  const waiting = () => others().filter(x => x.role && !x.done);
  const before = iso => iso && E.toKey(new Date(iso)) !== E.toKey(new Date());      // 前幾天傳過
  const chase = () => waiting().length > 0 && (others().some(x => x.role && filled(x)) || waiting().every(x => before(x.told)));
  const groupMsg = () => { const l = waiting().length ? waiting() : others().filter(x => x.role); return `各位老師好，我是${S.myTitle}。\n${chase() ? `${S.title}的時段還沒填的老師，再麻煩點自己名字下面的連結選一下，不用登入，選越多越容易排到：` : `${S.title}想請大家選可以開會的時段，每場大約 ${S.minutes} 分鐘。請點自己名字下面的連結，不用登入，選越多越容易排到：`}\n\n${l.map(p => `${p.name}\n${linkOf(p)}`).join('\n\n')}\n\n${till(DUE.s, '謝謝大家！')}`; };

  /* 填寫期限：傳連結的地方就能改 */
  const dateIn = g => `<input type="date" min="2026-01-01" max="2099-12-31" data-in="${g.by}" data-f="${g.by}" value="${S[g.by]}" aria-label="${g.name}填到哪一天">`;
  const dayBox = g => `<label class="f">請${g.name}在哪天前回覆${dateIn(g)}</label>`;
  function dueBox(g, one) {      // one：在某一個人的頁面，只要一行
    const by = S[g.by], end = closed(g), told = others().some(x => due(x) === g && x.told), left = by ? gap(E.toKey(new Date()), by) : 0;
    const quick = [3, 7].map(n => { const d = new Date(); d.setDate(d.getDate() + n); const k = E.toKey(d); return btn(`${n === 7 ? '一週後' : `${n} 天後`} ${md(k)}`, 'due', { g: g.id, k }, 'quiet'); }).join('');
    const warn = !by || end ? '' : by >= S.from ? `第一天開會是 ${md(S.from)}，填寫的日期要再早一點，才來得及排。` : S.staffBy && S.parentBy && S.staffBy > S.parentBy ? `老師填到 ${md(S.staffBy)}，家長填到 ${md(S.parentBy)}。家長要等老師都填好才傳，日期要排在老師後面。` : '';
    const note = warn ? `<div class="read r">${warn}</div>` : '';
    if (!by) return `<div class="card on due"><h3>先選${g.name}要填到哪一天</h3><p>到那天晚上 11:59 截止，之後打開連結只能看，不能再填。訊息和填寫頁都會寫上這個期限。</p><div class="row">${dateIn(g)}${quick}</div></div>`;
    if (end && !told) return `<div class="card r due"><h3>${g.name}的期限 ${md(by)}已經過了</h3><p>先選新的日期，再複製訊息。</p><div class="row">${dateIn(g)}${quick}</div></div>`;
    if (end) return `<div class="card r due"><h3>${g.name}的填寫已經截止</h3><p>現在打開連結只能看，不能再填。只剩一兩位沒填的話，直接問他，再${one ? '點右邊的格子' : '到他的時間表'}幫他填就好。要再開放給大家填，就把日期往後改，原本的連結可以繼續用。</p><div class="row">${dateIn(g)}${S[g.shut] && left >= 0 ? btn(`重新開放到 ${md(by)}`, 'due', { g: g.id, k: by }, 'quiet') : quick}</div></div>`;
    if (one) return `<div class="row"><p>填寫期限：<b>${md(by)}</b></p>${btn('更改', g.id === 's' ? 'person' : 'parent', { p: 'all', m: 'all' }, 'quiet')}</div>${note}`;
    return `<div class="card due"><div class="row"><h3>${g.name}填到</h3>${dateIn(g)}<p class="grow">晚上 11:59 截止${S.demo ? '' : left ? `，還有 ${left} 天` : '，就是今天'}。之後連結只能看，不能再填。</p>${told && !S.demo ? btn('現在就截止', 'shut', { g: g.id }, 'quiet') : ''}</div>${note}</div>`;
  }
  /* 沒有期限、或期限已經過了，先不要複製 */
  function dueFirst(g) {
    if (S[g.by] && !closed(g)) return false;
    toast(S[g.by] ? `${g.name}的期限已經過了，先選新的日期再複製` : `先選${g.name}要填到哪一天，再複製`);
    const x = $(`[data-in=${g.by}]`); if (x) { x.scrollIntoView({ block: 'center' }); x.focus({ preventScroll: true }); }
    return true;
  }

  function linkBox(x) {
    const kind = kindOf(x), more = unasked(x), st = stateOf(x), none = !offer(x).length, done = filled(x), name = who(x);
    const early = !x.role && !done && notYet(x).length;
    return `<h3>給${esc(gapped(name))}的連結</h3><p class="state ${st[0]}">${esc(st[2])}${done && x.reply && x.reply.at > 1e12 ? `（${day(x.reply.at)} ${new Date(x.reply.at).toTimeString().slice(0, 5)}）` : ''}</p>
      ${x.note ? `<div class="read"><b>${x.role ? '老師' : '家長'}寫的話</b><br>${esc(x.note)}</div>` : ''}
      ${more.length ? `<div class="read r">有 ${more.length} 個新的時段還沒問過，請他再打開連結看一下。</div>` : ''}
      ${none ? `<div class="read r">目前沒有共同空堂可以選，${x.role ? '請先看右邊的課表。' : '請先到「老師時間」調整。'}</div>` : ''}
      ${done && tardy(x) ? '<div class="read r">他在截止以後又改過，沒有放進來。想採用的話，把期限往後改。</div>' : ''}
      ${dueBox(due(x), true)}
      ${closed(due(x)) ? `<div>${btn('看對方的畫面', 'see', { x: x.id }, 'quiet')}</div>` : `${done ? '' : `<div class="seg light"><button type="button" data-do="kind" data-v="first" data-f="k-first" aria-pressed="${kind === 'first'}">邀請</button><button type="button" data-do="kind" data-v="remind" data-f="k-remind" aria-pressed="${kind === 'remind'}">提醒</button></div>`}
      ${early ? '<p class="note">等老師填好再傳，家長就只會看到老師也有空的時間。</p>' : ''}${done ? '<p><b>想請他再多選幾個時段的話：</b></p>' : ''}
      <div class="row">${trial() ? btn('試填看看', 'see', { x: x.id }, done || early ? '' : 'go') : btn('複製訊息', 'copyLink', { x: x.id }, done || early || none ? '' : 'go')}${trial() ? btn('複製訊息', 'copyLink', { x: x.id }, 'quiet') : btn('看對方的畫面', 'see', { x: x.id }, 'quiet')}</div>
      <div class="msg tall">${esc(linkMsg(x, kind))}</div>`}
      <p class="note">${x.role ? '老師' : '家長'}沒有用連結、直接跟您說的話，點時間表的格子也可以改。</p>
      ${x.role ? `<div>${btn(x.done ? '改成還沒填' : '不用填了，直接標成已確認', 'doneStaff', { p: x.id }, 'quiet')}</div>` : done ? `<div>${btn('清掉這位家長的時間', 'wipe', { m: x.id }, 'quiet')}</div>` : ''}`;
  }

  /* 總覽：一眼看到誰還沒填，照著一個一個複製 */
  const overRow = (x, cells, label) => { const st = stateOf(x), done = filled(x) || x.away; return `<tr>${cells}<td class="st"><span class="state ${st[0]}">${esc(st[2])}</span></td><td class="say">${esc(x.note || '')}</td><td class="act">${trial() ? btn('試填看看', 'see', { x: x.id }, 'quiet') : btn('複製訊息', 'copyLink', { x: x.id }, done || closed(due(x)) || (!x.role && !x.told && notYet(x).length) ? 'quiet' : 'go')} ${btn('看時間', x.role ? 'person' : 'parent', x.role ? { p: x.id } : { m: x.id }, 'quiet')}</td></tr>`; };
  function overStaff() {
    if (meBlank()) return `<section class="over">${meFirst()}</section>`;
    const l = others().filter(x => x.role), wait = waiting(), can = canAsk().length;
    const group = `<div class="card on"><h3>${chase() ? '提醒還沒填的老師' : '傳給老師群組的訊息'}</h3><p>${chase() ? '複製這一則貼到老師群組，裡面只有還沒填的老師。' : '老師們有共同群組的話，複製這一則就好，裡面有每位老師的名字和自己的連結。'}</p><div class="row">${btn('複製給老師群組的訊息', 'copyGroup', {}, 'go')}</div><div class="msg tall">${esc(groupMsg())}</div></div>`;
    return `<section class="over"><div class="row"><h2>${wait.length ? `${l.length} 位老師，還有 ${wait.length} 位沒填` : `${l.length} 位老師都填好了`}</h2>${!wait.length ? btn('下一步，傳連結給家長', 'tab', { tab: 'parents' }, 'go') : can ? btn(`先傳給 ${can} 位家長`, 'tab', { tab: 'parents' }) : ''}</div>
      ${dueBox(DUE.s)}${wait.length && !closed(DUE.s) ? group : ''}
      <table class="data roster"><thead><tr><th>老師</th><th>要參加的會議</th><th>狀態</th><th class="wide">寫的話</th><th></th></tr></thead><tbody>${l.map(x => overRow(x, `<td><b>${esc(x.name)}</b></td><td>${meetsOf(x.id).map(m => esc(m.code)).join('、')}</td>`)).join('')}</tbody></table>${!wait.length && trial() ? group : ''}</section>`;
  }
  function overParents() {
    if (meBlank()) return `<section class="over">${meFirst()}</section>`;
    const left = S.meets.filter(m => !m.replied && !m.away).length;
    return `<section class="over"><div class="row"><h2>${left ? `${S.meets.length} 位家長，還有 ${left} 位沒填` : `${S.meets.length} 位家長都填好了`}</h2>${left ? '' : btn('下一步，排會議', 'tab', { tab: 'plan' }, 'go')}</div>
      ${dueBox(DUE.p)}
      <p>${S.meets.some(m => !m.replied && !m.away && notYet(m).length) ? '不用等全部的老師。那位學生的老師都填好，就會寫「可以傳給家長了」。' : ''}每位家長的連結都不一樣，請一位一位複製，貼到他的 LINE。</p>
      <table class="data roster"><thead><tr><th>學生</th><th>班級</th><th>導師</th><th>狀態</th><th class="wide">寫的話</th><th></th></tr></thead><tbody>${S.meets.map(m => overRow(m, `<td><b>${esc(m.code)}</b></td><td>${esc(m.cls)}</td><td>${esc(nm(m.teacher))}</td>`)).join('')}</tbody></table></section>`;
  }
  const linkAd = () => framed ? '' : `<div class="card on"><h3>想讓對方點連結自己填？</h3><p>先開通一次，以後每學期都能用。</p>${btn('開通連結', 'setup', {}, 'go')}</div>`;

  /* 看對方的畫面。示範時按送出，時間會真的填進來 */
  async function look(x) {
    if (trial()) await sync();
    let mine = x.reply || null;
    eye.innerHTML = `<div class="eyebar"><b class="grow">${esc(who(x))}打開連結看到的畫面</b><button type="button" class="btn quiet" data-eye>關閉</button></div><div class="eyebody"></div>`;
    eye.showModal();
    FILL($('.eyebody', eye), {
      token: x.link, banner: trial() ? '示範：選好按「送出」，時間會直接填進排程工具。' : '這是預覽，按「送出」不會真的送出。',
      call: trial() ? demoBox.call : async q => { if (q.do === 'send') mine = { y: q.y, n: q.n, note: q.note, at: Date.now() }; return { ok: true, page: pageOf(x), reply: mine }; },
      sent: trial() ? () => { eye.dataset.sent = who(x); sync(); } : null
    });
  }

  /* 邊打邊看判讀結果，按下「填入」才會存 */
  function readBox() {
    const i = $('#reply'), o = $('#read'); if (!i || !o) return null;
    const r = E.readReply(i.value, +i.dataset.max, { base: i.dataset.mode, codes: S.meets.map(m => m.code) });
    o.hidden = !i.value.trim(); o.classList.toggle('r', !!r.warn);
    const part = [r.ok.length ? `可以：${r.ok.join('、')}` : '', r.maybe.length ? `勉強：${r.maybe.join('、')}` : '', r.no.length ? `不方便：${r.no.join('、')}` : ''].filter(Boolean);
    const rest = i.dataset.rest && part.length && r.ok.length + r.maybe.length + r.no.length < +i.dataset.max ? (r.no.length && i.dataset.mode === 'no' ? '，其他當成可以' : r.ok.length + r.maybe.length ? '，其他當成不方便' : '，其他當成可以') : '';
    o.textContent = `${part.length ? `看到的是　${part.join('　')}${rest}` : ''}${part.length && r.warn ? '。' : ''}${r.warn}`;
    return r;
  }

  /* ============================================================
     1 學生名單
     ============================================================ */
  function viewList() {
    const role = (m, l) => l.map(id => esc(nm(id))).join('、');
    // 會議比一節長：一場只算一節，要提醒
    const long = S.periods.filter(p => p.use && S.periods.some(q => q.s > p.s && q.s < later(p.s, S.minutes))).map(p => esc(p.name));
    const years = [...new Set(E.daysOf(S).map(d => d.key.slice(0, 4)))].filter(y => !Object.keys(E.HOLIDAYS).some(k => k.startsWith(y)));
    return `<div class="page"><section><div class="fields">
        <label class="f">會議名稱<input type="text" data-in="title" data-f="title" value="${esc(S.title)}"></label>
        <label class="f">從哪一天<input type="date" min="2026-01-01" max="2099-12-31" data-in="from" data-f="from" value="${S.from}"></label>
        <label class="f">到哪一天<input type="date" min="2026-01-01" max="2099-12-31" data-in="to" data-f="to" value="${S.to}"></label>
        <label class="f">地點<input type="text" data-in="place" data-f="place" value="${esc(S.place)}"></label>
        <label class="f">每場幾分鐘<input type="text" inputmode="numeric" data-in="minutes" data-f="minutes" value="${S.minutes}"></label>
        <label class="f">訊息裡怎麼稱呼您<input type="text" data-in="myTitle" data-f="myTitle" value="${esc(S.myTitle)}"></label></div>${long.length ? `<div class="read r" style="margin-top:.9rem">每場 ${S.minutes} 分鐘，${long.join('、')}會開到下一節。這裡一場只算一節，下一節有沒有空請您另外確認。</div>` : ''}</section>
      <section><div class="row" style="margin-bottom:.7rem"><h2 class="grow">哪幾天可以排</h2>${btn('設定節次時間', 'periods', {}, 'quiet')}</div>
        <div class="days">${E.daysOf(S).map(d => `<button type="button" data-do="day" data-d="${d.key}" data-f="day-${d.key}" aria-pressed="${!d.off}">${d.md}（${d.wd}）<small>${d.off ? esc(d.off) : '可以排'}</small></button>`).join('')}</div>${years.length ? `<p class="note" style="margin-top:.6rem">${years.join('、')} 年的放假日沒有內建，遇到放假請點那一天，改成不排。</p>` : ''}</section>
      <div class="two"><section><div class="row" style="margin-bottom:.7rem"><h2 class="grow">${S.meets.length} 位學生</h2>${btn('一次貼上名單', 'bulk', {}, 'quiet')}${btn('新增學生', 'meet', { m: '' }, 'go')}</div>
        ${S.meets.length ? `<table class="data stack"><thead><tr><th>代號</th><th>班級</th><th>導師</th><th>會議</th><th>其他要到場</th><th>可改書面</th><th></th></tr></thead><tbody>
        ${S.meets.map(m => `<tr><td data-l="代號"><b>${esc(m.code)}</b></td><td data-l="班級">${esc(m.cls)}</td><td data-l="導師">${esc(nm(m.teacher))}</td><td data-l="會議">${esc(m.kind)}</td><td data-l="其他要到場">${role(m, m.must)}</td><td data-l="可改書面">${role(m, m.opt)}</td><td class="act">${btn('修改', 'meet', { m: m.id }, 'quiet')} ${btn('刪除', 'delMeet', { m: m.id }, 'warn')}</td></tr>`).join('')}</tbody></table>`
        : `<p>還沒有學生。按「一次貼上名單」最快，可以從 Excel 或試算表複製代號、班級、導師三欄。</p><p style="margin-top:.6rem">第一次用的話，可以先看<a href="${SITE}guide/" target="_blank" rel="noopener">使用說明</a>，每一步都有圖。</p>`}</section>
      <section><div class="row" style="margin-bottom:.7rem"><h2 class="grow">老師與行政</h2>${btn('新增', 'staff', { p: '' }, 'go')}</div>
        <table class="data"><thead><tr><th>名稱</th><th>身分</th><th></th></tr></thead><tbody>${S.people.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.role)}</td><td class="act">${p.id === 'me' ? '' : `${btn('修改', 'staff', { p: p.id }, 'quiet')} ${btn('刪除', 'delStaff', { p: p.id }, 'warn')}`}</td></tr>`).join('')}</tbody></table></section></div>
      ${S.meets.length && meBlank() ? `<div class="card on"><div class="row"><p class="grow"><b>名單好了，下一步先點出您自己的課表和私人行程。</b>之後才能把連結傳給老師和家長。</p>${btn('去點我的課表', 'person', { p: 'me' }, 'go')}</div></div>` : ''}</div>`;
  }

  /* ============================================================
     5 通知
     ============================================================ */
  const inOrder = () => { const at = m => A.byKey.get(S.plan[m.id].k); return placed().filter(at).sort((a, b) => at(a).di - at(b).di || at(a).pi - at(b).pi); };
  const tellParent = m => { const k = S.plan[m.id].k; return `家長您好，孩子的「${m.kind}」時間確定了：\n\n${md(k.split('|')[0])}${clock(k)}\n${S.place ? `地點：${S.place}\n` : ''}一起開會的有：${['me', ...team(m)].map(outName).join('、')}\n\n${S.show && !S.demo && net ? '這個時間也可以打開原本的連結查看。\n' : ''}如果臨時不能來，請提早告訴我，謝謝您！`; };
  function tellStaff(p) {
    const l = inOrder().filter(m => meetsOf(p.id).includes(m));
    return `${p.name}您好，會議時間確定了：\n\n${l.map(m => { const k = S.plan[m.id].k; return `${md(k.split('|')[0])}${per(k).name} ${per(k).s}\n${m.code} ${m.kind}${m.opt.includes(p.id) && missing(m).includes(p.id) ? '（您這節沒空，麻煩改交書面意見）' : ''}`; }).join('\n')}\n\n${S.place ? `地點：${S.place}\n` : ''}需要調整請告訴我，謝謝您！`;
  }
  const noteOf = m => [D.bad.has(m.id) ? D.bad.get(m.id).map(x => badText(m.id, x)).join('、') : '', E.parentSays(m, S.plan[m.id].k) === 'm' ? '家長勉強可以' : '', m.away ? '家長不到場' : '', ...missing(m).map(p => `${nm(p)}交書面`)].filter(Boolean).join('、');
  const sheet = () => [['日期', '星期', '節次', '時間', '學生', '班級', '會議', '導師', '其他到場', '備註'], ...inOrder().map(m => { const k = S.plan[m.id].k, d = E.toDate(k.split('|')[0]); return [`${d.getMonth() + 1}/${d.getDate()}`, E.WD[d.getDay()], per(k).name, clock(k), m.code, m.cls, m.kind, nm(m.teacher), m.must.map(nm).join('、'), noteOf(m)]; })];
  function viewNotify() {
    const l = inOrder(); if (!l.length) return empty('還沒有排好的會議。', '去排會議', 'plan');
    const rows = sheet(), left = S.meets.filter(m => !S.plan[m.id]);
    const staff = S.people.filter(p => p.id !== 'me' && l.some(m => meetsOf(p.id).includes(m)));
    const mail = (title, text, key) => `<div class="mail"><h3>${esc(title)}</h3><div class="msg">${esc(text)}</div><div>${btn('複製', 'copyText', { key }, 'go')}</div></div>`;
    const loose = l.some(m => !S.plan[m.id].pin);
    const show = !linked() ? '' : `<div class="card ${S.show ? '' : 'on'} noprint"><div class="row"><p class="grow">${S.show ? '大家打開原本的連結，會看到確定的時間。之後改時間，連結裡也會跟著改。' : '時間都確定以後，可以讓大家原本的連結直接顯示開會時間。'}</p>${btn(S.show ? '先不要顯示' : '在連結裡顯示確定的時間', 'show', {}, S.show ? 'quiet' : loose ? '' : 'go')}</div></div>`;
    return `<div class="page">${loose ? `<div class="card y noprint"><div class="row"><p class="grow">通知大家之前，先把場次固定，之後補排就不會動到已經通知的時間。</p>${btn('全部固定', 'pinall', {}, 'go')}</div></div>` : ''}${show}<section><div class="row" style="margin-bottom:.7rem"><h2 class="grow">${esc(S.title)}總表</h2><span class="row noprint">${btn('複製總表，貼到試算表', 'copySheet', {}, 'go')}${framed ? '' : btn('列印', 'print', {}, 'quiet')}</span></div>
      <table class="data stack"><thead><tr>${rows[0].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map((r, i) => `<tr class="${D.bad.has(l[i].id) ? 'late' : ''}">${r.map((x, j) => `<td data-l="${rows[0][j]}">${j === 4 ? `<b>${esc(x)}</b>` : esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${left.length ? `<p class="note" style="margin-top:.8rem">還沒排到：${left.map(m => esc(m.code)).join('、')}。排好以後會自動出現在這裡。</p>` : ''}</section>
      <section class="noprint"><h2 style="margin-bottom:.7rem">給家長的通知</h2><div class="cards">${l.map(m => mail(`${m.code} 家長`, tellParent(m), `m:${m.id}`)).join('')}</div></section>
      <section class="noprint"><h2 style="margin-bottom:.7rem">給老師和行政的通知</h2><div class="cards">${staff.map(p => mail(p.name, tellStaff(p), `p:${p.id}`)).join('')}</div></section></div>`;
  }

  /* ---------- 對話框 ---------- */
  function ask(title, html, buttons) {
    dlg.innerHTML = `<div class="body"><h2>${esc(title)}</h2>${html}<div class="row end">${buttons.map((b, i) => `<button type="button" class="btn ${b.go ? 'go' : b.warn ? 'warn' : 'quiet'}" data-dlg="${i}">${esc(b.t)}</button>`).join('')}</div></div>`;
    dlgDone = i => { const b = buttons[i]; if (b.f && b.f() === false) return; dlg.close(); };
    if (!dlg.open) dlg.showModal();
  }
  const val = id => $(`#${id}`, dlg).value.trim();
  const oops = text => { let e = $('#oops', dlg); if (!e) { $('.row.end', dlg).insertAdjacentHTML('beforebegin', '<div class="read r" id="oops" role="alert"></div>'); e = $('#oops', dlg); } e.textContent = text; return false; };

  function editMeet(id) {
    const m = M(id) || { code: nextCode(), cls: '', teacher: '', kind: S.meets.length ? S.meets[S.meets.length - 1].kind : 'IEP 擬定會議', must: [], opt: [] };
    const heads = S.people.filter(p => p.role === '導師' || p.id === m.teacher), others = S.people.filter(p => p.id !== 'me' && !heads.includes(p));
    ask(id ? `修改 ${m.code}` : '新增學生', `<div class="fields"><label class="f">學生代號<input type="text" id="q-code" value="${esc(m.code)}"><span>導師也看得懂的就好，例如班級座號 30212</span></label><label class="f">班級<input type="text" id="q-cls" value="${esc(m.cls)}" placeholder="例如：三年2班"></label></div>
      <div class="fields"><label class="f">導師<select id="q-teacher"><option value="">請選擇</option>${heads.map(p => `<option value="${p.id}" ${p.id === m.teacher ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="+">新增一位導師</option></select></label>
      <label class="f" id="q-newbox" hidden>新導師怎麼稱呼<input type="text" id="q-new" placeholder="例如：王老師"></label>
      <label class="f">會議種類<input type="text" id="q-kind" list="kinds" value="${esc(m.kind)}"><datalist id="kinds"><option>IEP 擬定會議</option><option>IEP 檢討會議</option><option>教學介入方案會議</option></datalist></label></div>
      ${others.length ? `<div><h3>還有誰要參加</h3>${others.map(p => `<label class="row" style="margin-top:.5rem"><span class="grow">${esc(p.name)}（${esc(p.role)}）</span><select data-other="${p.id}" style="width:13rem"><option value="">不參加</option><option value="must" ${m.must.includes(p.id) ? 'selected' : ''}>一定要到場</option><option value="opt" ${m.opt.includes(p.id) ? 'selected' : ''}>沒空可改書面</option></select></label>`).join('')}</div>` : '<p class="note">行政、專輔、科任老師也要參加時，先在「老師與行政」新增，再回來勾選。</p>'}`,
      [{ t: '取消' }, { t: '儲存', go: 1, f() {
        const code = val('q-code'), t = val('q-teacher'), name = t === '+' ? val('q-new') : '';
        if (!code) return oops('請填學生代號。');
        if (S.meets.some(x => x.code === code && x.id !== id)) return oops(`已經有 ${code} 了，請換一個代號。`);
        if (!t || (t === '+' && !name)) return oops('請選擇導師。');
        const pickd = v => $$('[data-other]', dlg).filter(s => s.value === v).map(s => s.dataset.other), must = pickd('must'), opt = pickd('opt');
        const data = { code, cls: val('q-cls'), kind: val('q-kind') || 'IEP 擬定會議', must, opt };
        change(() => { data.teacher = t === '+' ? addPerson(name, '導師') : t; if (id) Object.assign(M(id), data); else S.meets.push(newMeet(data)); }, id ? `${code} 已經修改` : `已經新增 ${code}`);
      } }]);
    const sel = $('#q-teacher', dlg), box = $('#q-newbox', dlg);
    if (!heads.length) sel.value = '+';
    const sync = () => { box.hidden = sel.value !== '+'; }; sync(); sel.addEventListener('change', sync);
  }
  const nextCode = () => { const n = S.meets.map(m => +(/^S(\d+)$/.exec(m.code) || [])[1] || 0); return `S${String(Math.max(0, ...n) + 1).padStart(2, '0')}`; };
  const newMeet = d => ({ id: uid('m'), code: '', cls: '', teacher: '', kind: '', must: [], opt: [], parent: {}, replied: false, away: false, note: '', sent: null, ...d });
  function addPerson(name, role) { const had = S.people.find(p => p.name === name && p.id !== 'me'); if (had) return had.id; const id = uid('t'); S.people.push({ id, name, role, week: {}, dates: {}, done: false, sent: null }); return id; }

  function editStaff(id) {
    const p = P(id) || { name: '', role: '行政' };
    ask(id ? `修改${p.name}` : '新增老師或行政', `<div class="fields"><label class="f">怎麼稱呼<input type="text" id="q-name" value="${esc(p.name)}" placeholder="例如：王老師、輔導主任"></label><label class="f">身分<select id="q-role">${['導師', '科任', '行政', '專輔', '特教', '其他'].map(r => `<option ${r === p.role ? 'selected' : ''}>${r}</option>`).join('')}</select></label></div>`,
      [{ t: '取消' }, { t: '儲存', go: 1, f() {
        const name = val('q-name'), role = val('q-role');
        if (!name) return oops('請填稱呼。');
        if (S.people.some(x => x.name === name && x.id !== id)) return oops(`已經有「${name}」了。`);
        if (id && role !== '導師' && S.meets.some(m => m.teacher === id)) return oops(`${name}是 ${S.meets.filter(m => m.teacher === id).map(m => m.code).join('、')} 的導師，身分要保留「導師」。`);
        change(() => { if (id) Object.assign(P(id), { name, role }); else addPerson(name, role); }, id ? '已經修改' : `已經新增${name}`);
      } }]);
  }

  function bulk() {
    ask('一次貼上名單', `<p>一行一位學生，依序是代號、班級、導師，可以直接從 Excel 或試算表複製過來。第四欄可以寫會議種類，沒寫就用最下面那一種。</p><p>代號會出現在給導師的訊息裡，用導師也看得懂的就好，例如班級座號 30212，不必寫姓名。</p><label class="f">名單<textarea id="q-bulk" rows="7" placeholder="10205　一年2班　王老師&#10;10218　一年2班　王老師　教學介入方案會議&#10;30112　三年1班　林老師"></textarea></label><label class="f">會議種類<input type="text" id="q-kind" value="IEP 擬定會議"></label>`,
      [{ t: '取消' }, { t: '加入名單', go: 1, f() {
        const rows = $('#q-bulk', dlg).value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(x => (x.includes('\t') ? x.split('\t') : x.split(/[,，、\s]+/)).map(y => y.trim()));
        if (!rows.length) return oops('還沒有貼上名單。');
        const bad = rows.findIndex(r => r.length < 3 || r.slice(0, 3).some(x => !x)); if (bad >= 0) return oops(`第 ${bad + 1} 行「${rows[bad].join(' ')}」少了代號、班級或導師。`);
        const codes = rows.map(r => r[0]), dup = codes.find((c, i) => codes.indexOf(c) !== i || S.meets.some(m => m.code === c)); if (dup) return oops(`代號 ${dup} 重複了。`);
        const kind = val('q-kind') || 'IEP 擬定會議';
        change(() => { for (const [code, cls, t, ...k] of rows) S.meets.push(newMeet({ code, cls, teacher: addPerson(t, '導師'), kind: k.join(' ').trim() || kind })); }, `加入 ${rows.length} 位學生`);
      } }]);
  }

  function periods() {
    const next = S.periods.map(p => ({ ...p }));
    const row = (p, i) => `<input type="text" aria-label="節次名稱" data-q="${i}|name" value="${esc(p.name)}"><input type="time" aria-label="${esc(p.name)}開始時間" data-q="${i}|s" value="${p.s}"><label class="check" style="justify-content:center"><input type="checkbox" aria-label="${esc(p.name)}可以排會議" data-q="${i}|use" ${p.use ? 'checked' : ''}></label>`;
    const read = () => { for (const x of $$('[data-q]', dlg)) { const [i, k] = x.dataset.q.split('|'); next[i][k] = x.type === 'checkbox' ? x.checked : x.value.trim(); } };
    ask('設定節次時間', `<p>不想排會議的節次，把「可以排」取消勾選。放學後想開第二場，就加一個時段。</p><div class="ptable" id="q-per"><b>節次</b><b>開始時間</b><b>可以排</b>${next.map(row).join('')}</div><div><button type="button" class="btn" id="q-more">加一個時段</button></div>`,
      [{ t: '取消' }, { t: '儲存', go: 1, f() {
        read();
        const bad = next.find(p => !p.name || !p.s); if (bad) return oops(bad.name ? `「${bad.name}」還沒有開始時間。` : '有一個節次沒有名稱。');
        const twin = next.find((p, i) => next.some((q, j) => j < i && (q.name === p.name || q.s === p.s))); if (twin) return oops(`「${twin.name}」和別的節次名稱或時間一樣。`);
        if (!next.some(p => p.use)) return oops('至少要留一個可以排的節次。');
        change(() => { S.periods = next.sort((p, q) => p.s < q.s ? -1 : 1); }, '節次時間已經儲存');
      } }]);
    $('#q-more', dlg).addEventListener('click', () => {
      read();
      const last = next.reduce((p, q) => q.s > p.s ? q : p), [, name, no] = /^(.*?)(\d*)$/.exec(last.name);
      let n = 9; while (next.some(p => p.id === `p${n}`)) n++;
      next.push({ id: `p${n}`, name: `${name}${(+no || 1) + 1}`, s: later(last.s, S.minutes), use: true });
      $('#q-per', dlg).insertAdjacentHTML('beforeend', row(next[next.length - 1], next.length - 1));
      const x = $(`[data-q="${next.length - 1}|name"]`, dlg); x.focus(); x.scrollIntoView({ block: 'center' });
    });
  }

  function files() {
    const text = framed ? '這是線上試用頁，關掉以後資料可能不會留著，也不能存成檔案。' : net && !S.demo ? '資料會自動存在這台電腦，也會存一份在您自己的 Google 收件箱。換電腦時，用下面的管理連結打開就能接著做。' : '資料會自動留在這台電腦的瀏覽器裡，不會傳到網路上。要換電腦、或想留一份備份，請存成檔案。';
    ask('存檔與讀檔', `<p>${text}</p>
      ${net && !framed ? `<div class="card on"><h3>您自己用的管理連結</h3><p>用它打開，就看得到所有人填的時間。請自己存好，不要傳給別人。</p><div>${btn('複製管理連結', 'copyAdmin', {}, 'go')}</div></div>` : ''}
      <div class="row">${framed ? '' : `<button type="button" class="btn ${net ? '' : 'go'}" data-file="save">存成檔案</button><button type="button" class="btn" data-file="open">讀取檔案</button>`}
      <button type="button" class="btn quiet" data-file="blank">清空，${S.demo ? '換成自己的資料' : '重新開始'}</button><button type="button" class="btn quiet" data-file="demo">${S.demo ? '還原成示範資料' : '看示範資料'}</button>${framed ? '' : `<button type="button" class="btn quiet" data-file="setup">${net ? '重新開通連結' : '開通連結'}</button>`}</div><input type="file" id="q-file" accept=".json,application/json" hidden>`, [{ t: '關閉' }]);
  }

  /* 開通：把收件程式放到老師自己的 Google 帳號。密碼在這台電腦產生，不會出現在網站上 */
  const DRAFT = `${KEY}-key`;
  function setup() {
    let key = net ? net.key : disk.get(DRAFT); if (!key) { key = BOX.code(28); disk.set(DRAFT, key); }      // 重新開通時沿用原本的密碼，管理連結才不會變
    ask('開通連結，做一次就好', `<p>大家填的時間會存在您自己的 Google 帳號裡。請用<b>您私人的 Google 帳號</b>，學校帳號可能會擋住家長。</p>
      <ol class="steps"><li><button type="button" class="btn go" id="q-copy">複製收件程式</button></li>
      <li><a class="btn" href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">打開 Google 的程式頁面</a><p>先看右上角的頭像，要是您私人的帳號。把裡面原本的字全部刪掉，貼上剛才複製的，再按磁碟片圖示存檔。</p></li>
      <li><p>按右上角的<b>「部署」</b>，選<b>「新增部署作業」</b>。按齒輪，選<b>「網頁應用程式」</b>。把<b>「誰可以存取」</b>改成<b>「所有人」</b>，再按「部署」。如果跳出「授權存取」，按下去選自己的帳號就好。</p></li>
      <li><label class="f">把出現的「網頁應用程式」網址複製過來，貼在這裡<input type="text" id="q-url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></label></li></ol>`,
      [{ t: '取消' }, { t: '測試並開通', go: 1, f() { connect(val('q-url'), key); return false; } }]);
    $('#q-copy', dlg).addEventListener('click', async e => {
      const b = e.currentTarget, code = $('#box').textContent.trim().replace(/^var KEY = .*$/m, `var KEY = '${key}';`);
      if (await copy(`${code}\n`)) { b.textContent = '已經複製，可以貼上了'; b.classList.remove('go'); }
    });
  }
  async function connect(text, key) {
    const id = BOX.id(text), b = $('.row.end .go', dlg);
    if (!id) return oops(!text ? '還沒有貼上網址。' : /\/dev/.test(text) ? '這是測試用的網址。請複製結尾是 /exec 的那一個。' : /\/(edit|projects)/.test(text) ? '這是程式頁面的網址。請按「部署」之後，複製結尾是 /exec 的那一個。' : '這個網址不對，應該是 https://script.google.com 開頭、/exec 結尾。');
    if (/\/a\/(macros\/)?[\w-]+\.[\w.-]+\//.test(text)) return oops('這是學校或公司帳號的網址，家長可能會打不開。請換成您私人的 Google 帳號再做一次。');
    b.disabled = true; b.textContent = '測試中，大約要幾秒…';
    let r; try { r = await BOX.call(id)({ do: 'sync', key, rev: -1 }); } catch { r = { why: 'offline' }; }
    if (!dlg.open || !$('#q-url', dlg)) return;
    b.disabled = false; b.textContent = '測試並開通';
    if (r.why === 'key') return oops('連到了，但程式裡的密碼不一樣。請回到第 1 步重新複製、貼上、存檔，再按「部署」、「管理部署作業」、鉛筆圖示，版本選「新版本」，按「部署」。');
    if (!r.ok) return oops('連不到。最常見的原因是「誰可以存取」沒有選「所有人」。請按「部署」、「管理部署作業」、鉛筆圖示，改好以後再按「部署」。');
    const moved = net && net.id !== id && !S.demo && others().some(x => x.told);
    if (moved) for (const x of others()) x.told = '';
    net = { id, key, rev: -1, hash: '', pages: {}, wait: true }; keepNet(); disk.set(DRAFT, null);
    ask('開通好了', `<p>現在每個人都有自己的連結了。</p>${moved ? '<div class="read r">收件的地方換了，之前傳出去的連結要重新傳一次。</div>' : ''}<div class="card on"><h3>您自己用的管理連結</h3><p>換電腦時用它打開，就能接著做。請存在自己的地方，例如傳給自己的 LINE Keep，不要傳給別人。</p><div>${btn('複製管理連結', 'copyAdmin', {}, 'go')}</div></div>`,
      [{ t: S.demo ? '開始輸入自己的資料' : '完成', go: 1, f() { setTimeout(() => S.demo ? goMine() : sync()); } }]);
    render();
  }
  const adminLink = () => `${SITE}plan/#${net.id}.${net.key}`;

  /* 從示範回到自己的資料：先找這台電腦，沒有再去雲端拿 */
  async function goMine() {
    const kept = disk.get(MINE), ok = looksRight(kept);
    S = ok ? kept : blank(); ensure(); undo = []; said = {}; lastSay = '';
    U = { ...U, tab: ok && S.ran ? 'plan' : 'list', m: 'all', p: 'me', view: 'week', pick: '', kind: '' };
    if (net && !ok) { net.wait = true; net.rev = -1; }
    disk.set(MINE, null); store.set(); render(); scrollTo(0, 0);
    if (net) await sync();
  }
  const blank = () => { const d = DEMO(); return { ...d, demo: false, show: false, staffBy: '', parentBy: '', title: '期初 IEP 會議', people: [{ ...d.people[0], week: {}, dates: {} }], meets: [], plan: {}, ran: false }; };
  function goBlank() {
    const real = net && !S.demo, had = !S.demo && S.meets.length;
    ask(S.demo ? '換成自己的資料？' : '清空，重新開始？', `<p>${S.demo ? '示範的學生、老師和課表會清空，節次時間和日期先留著給您改。' : '目前的名單、大家填的時間和排好的場次都會清空。'}</p>${real ? '<div class="read r">之前傳出去的連結都會失效，雲端的資料也會一起清掉。想留底的話，請先存成檔案。</div>' : ''}<p class="note">${had ? '清空後馬上按「復原」可以拿回來。' : '想再看示範，可以到「存檔與讀檔」。'}${framed ? '線上試用頁不會保存資料。' : ''}</p>`,
      [{ t: '取消' }, { t: S.demo ? '開始輸入' : '清空', go: S.demo, warn: !S.demo, f() {
        if (S.demo && (net || disk.get(MINE))) { setTimeout(goMine); return; }
        change(() => { S = blank(); U = { ...U, tab: 'list', m: 'all', p: 'me', view: 'week', pick: '', kind: '' }; }, '已經清空，先貼上學生名單'); scrollTo(0, 0);
      } }]);
  }
  function goDemo() {
    dlg.close();
    if (!S.demo) disk.set(MINE, S);
    change(() => { S = DEMO(); demoReady(); U = { ...U, tab: 'plan', m: 'all', p: 'me', view: 'week', pick: '', kind: '' }; }, S.demo ? '已經還原成示範資料' : '這是示範資料。按右上角「回到我的資料」就能回去');
    scrollTo(0, 0);
  }
  /* 示範資料：老師和已經回覆的家長，當成都用連結填過了 */
  function demoReady() {
    ensure(); A = E.analyse(S); demoBox.data.clear(); Object.assign(demoBox, { rev: 0, hash: '', pages: {} }); said = {};
    for (const x of others()) {
      if (x.reply) continue;
      const can = offer(x), y = x.role ? can : can.filter(k => 'ym'.includes(x.parent[k] || '-'));
      if (x.role || x.replied) x.reply = { y: pack(y), n: pack(can.filter(k => !y.includes(k))), note: x.note || '', at: 1 };
    }
  }
  function saveFile() {
    const d = new Date(), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }));
    a.download = `IEP會議排程_${E.toKey(d)}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    dlg.close(); toast('已經存到「下載」資料夾');
  }
  const looksRight = x => x && x.v === 1 && ['people', 'meets', 'periods'].every(k => Array.isArray(x[k])) && x.people.some(p => p.id === 'me') && x.plan && x.skip;
  async function openFile(f) {
    try { const x = JSON.parse(await f.text()); if (!looksRight(x)) throw 0; dlg.close(); change(() => { S = x; U = { ...U, m: '', p: 'me', pick: '' }; }, '檔案已經讀進來了'); }
    catch { oops('這個檔案不是排程小幫手存的，讀不進來。'); }
  }

  /* 連結剛複製，內容要馬上送上去；送不上去要講，不然對方會打不開 */
  function ready() { if (!trial()) sync().then(() => { if (trouble) toast('連結還沒準備好，現在連不上網路。請先不要傳，等右上角恢復正常', 9000); }); }

  async function copy(text) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; (dlg.open ? dlg : document.body).append(t); t.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); }
    if (!ok) toast('這個瀏覽器不讓網頁複製，請自己選取文字再按 Ctrl＋C');
    return ok;
  }

  /* 左邊名單捲到看得見目前選的那一位 */
  function inView() {
    const l = $('.list'), x = l && $('[aria-current]', l); if (!x) return;
    const a = l.getBoundingClientRect(), b = x.getBoundingClientRect(), low = Math.min(a.bottom, innerHeight);
    if (b.top < a.top || b.bottom > low) l.scrollTop += b.top - a.top - Math.max(0, (low - a.top - b.height) / 2);
    if (b.left < a.left || b.right > a.right) l.scrollLeft += b.left - a.left - Math.max(0, (a.width - b.width) / 2);
  }

  /* ---------- 所有按鈕的動作 ---------- */
  const DO = {
    tab: d => {
      if (d.tab === 'staff' && linked() && U.p === 'me' && !meBlank()) U.p = 'all';
      U.tab = d.tab; U.pick = U.kind = ''; bar.classList.remove('show'); store.set(); render(); scrollTo(0, 0);
    },
    undo: () => {
      if (!undo.length) return;
      const was = S.demo; S = JSON.parse(undo.pop()); U.pick = '';
      if (S.demo && !was) demoReady();
      store.set(); render(); take(false); toast('已經復原上一步');      // 這段期間收到的回覆要補回來
    },
    files, blank: goBlank, bulk, periods,
    run: () => change(() => { U.pick = ''; S.plan = E.solve(E.analyse(S)); S.ran = true; const n = Object.keys(S.plan).length, left = S.meets.length - n; return left ? `${n} 場排好了，還有 ${left} 位要處理，看左邊的說明` : `${n} 場全部排好了`; }, '', '重新排過了，結果和剛才一樣'),
    fill: () => change(() => refill()),
    clear: () => change(() => { S.plan = {}; S.ran = false; U.pick = ''; }, '全部取出了，按「復原」可以拿回來'),
    pinall: () => change(() => { for (const a of Object.values(S.plan)) a.pin = true; }, '排好的場次都固定了', '這些場次本來就固定了'),
    cap: d => change(() => { S.maxDay = Math.min(10, Math.max(1, S.maxDay + +d.v)); }),
    pick: d => pick(U.pick === d.m ? '' : d.m), unpick: () => pick(''),
    put: d => place(d.m, d.k),
    pin: d => change(() => { const a = S.plan[d.m]; a.pin = !a.pin; }),
    out: d => change(() => { delete S.plan[d.m]; U.pick = ''; }, `${M(d.m).code} 已經取出`),
    rehome: d => change(() => { delete S.plan[d.m]; const t = refill(d.m); return S.plan[d.m] ? t : `${M(d.m).code} 找不到其他時段，看左邊的說明`; }),
    fix: d => {
      const c = D.cards[d.c];
      change(() => {
        if (d.t === 'open') { const o = c.open[d.i]; P(o.p).dates[o.k] = 'o'; }
        if (d.t === 'paper') { const o = c.paper[d.i], m = M(o.m); m.must = m.must.filter(x => x !== o.p); m.opt = [...new Set([...m.opt, o.p])]; }
        if (d.t === 'cap') S.maxDay = c.maxDay;
        if (d.t === 'unpin') S.plan[c.unpin[d.i]].pin = false;
        return refill(c.id);
      });
    },
    goto: d => { U.tab = 'parents'; U.m = d.m; U.pick = U.kind = ''; store.set(); render(); scrollTo(0, 0); inView(); },
    parent: d => { const far = U.m === 'all' || d.m === 'all'; U.m = d.m; U.kind = ''; store.set(); render(); if (far) scrollTo(0, 0); inView(); },
    person: d => { const far = U.tab !== 'staff' || U.p === 'all' || d.p === 'all'; if (d.p === 'me') U.view = 'week'; else if (linked() && (U.p === 'me' || U.p === 'all')) U.view = 'dates'; U.p = d.p; U.tab = 'staff'; U.pick = U.kind = ''; store.set(); render(); if (far) scrollTo(0, 0); inView(); },
    view: d => { U.view = d.v; store.set(); render(); },
    date: d => change(() => { const p = P(U.p), o = p.dates[d.k]; if (o) delete p.dates[d.k]; else p.dates[d.k] = p.week[d.w2] ? 'o' : 'x'; }),
    say: d => change(() => {
      const m = M(U.m), v = m.parent[d.k] || '', blocked = A.rows.get(m.id).block.get(d.k).length;
      if (m.away) return '這位家長不到場，所以每個時段都算可以';
      const next = blocked ? (v ? '' : 'y') : { '': 'y', y: 'm', m: 'n', n: '' }[v];
      if (next) m.parent[d.k] = next; else delete m.parent[d.k];
      m.replied = Object.keys(m.parent).length > 0 || !!m.reply || !!m.note;
    }),
    wipe: d => change(() => { const m = M(d.m); m.parent = {}; m.replied = false; m.note = ''; if (m.reply) m.reply = { y: {}, n: {}, note: '', at: m.reply.at }; }, '回覆已經清掉'),
    renew: d => change(() => { (P(d.x) || M(d.x)).sent = null; }, '訊息已經換成現在的時段，請重新傳一次'),
    /* 連結 */
    kind: d => { U.kind = d.v; render(); },
    see: d => look(P(d.x) || M(d.x)),
    copyLink: async d => {
      const x = P(d.x) || M(d.x), early = !x.role && !filled(x) && !d.sure ? notYet(x) : []; if (dueFirst(due(x))) return;
      if (early.length) return ask('老師還沒填好，現在就傳給家長？', `<p>${early.map(nm).map(esc).join('、')}還沒填時間。現在傳的話，家長可能會選到老師沒空的時間，您就要再問一次。</p>`, [{ t: '還是要複製', f() { setTimeout(() => DO.copyLink({ ...d, sure: 1 })); } }, { t: '等老師填好再傳', go: 1 }]);
      const text = linkMsg(x, kindOf(x)); if (!await copy(text)) return;
      change(() => { (P(d.x) || M(d.x)).told = new Date().toISOString(); });
      toast(trial() ? '已經複製。試用時沒有真的連結，開通以後才會有' : x.role ? '已經複製，可以傳給老師' : '已經複製，可以貼給這位家長'); ready();
    },
    copyGroup: async () => {
      const l = waiting(); if (dueFirst(DUE.s) || !await copy(groupMsg())) return;
      change(() => { for (const p of l) P(p.id).told = new Date().toISOString(); });
      toast(trial() ? '已經複製。試用時沒有真的連結，開通以後才會有' : '已經複製，可以貼到老師群組'); ready();
    },
    due: d => change(() => { const g = DUE[d.g]; S[g.by] = d.k; S[g.shut] = 0; return `${g.name}可以填到 ${md(d.k)}晚上 11:59`; }),
    shut: d => change(() => { const g = DUE[d.g]; S[g.shut] = Date.now(); return `已經截止，${g.name}打開連結只能看，不能再填`; }),
    copyAdmin: async () => { if (await copy(adminLink())) { dlg.close(); toast('管理連結已經複製，請存在只有您看得到的地方'); if (net.wait) S.demo ? goMine() : sync(); } },
    show: () => change(() => { S.show = !S.show; }, S.show ? '連結先不顯示時間' : trial() ? '開通以後，大家打開連結就會看到確定的時間' : '大家打開原本的連結，就會看到確定的時間'),
    setup, sync: () => { const n = took; return sync().then(() => { if (!trouble && took === n) { const l = others().filter(tardy); toast(l.length ? `${lastSay} 收過了。${l.length > 3 ? `有 ${l.length} 位` : l.map(who).join('、')}在截止以後才送出，沒有放進來` : `${lastSay} 收過了，目前沒有新的回覆`, l.length ? 6000 : 3000); } }); }, mine: () => goMine(),
    copyParent: async d => { const m = M(d.m); if (await copy(parentMsg(m))) change(() => { if (!m.sent) M(d.m).sent = { keys: [...A.rows.get(m.id).open], at: today() }; }), toast('已經複製，可以貼到 LINE 或聯絡簿'); },
    copyStaff: async d => { const p = P(d.p); if (await copy(staffMsg(p))) change(() => { if (!p.sent) P(d.p).sent = { keys: askKeys(p), at: today(), known: known(p) }; }), toast('已經複製，可以傳給老師'); },
    fillParent: d => {
      const r = readBox(), text = $('#reply').value.trim(), m = M(d.m), keys = parentKeys(m);
      if (!text) return toast('先貼上或輸入家長的回覆');
      $('#reply').value = '';
      change(() => {
        const x = M(d.m); x.note = text;
        if (!(r.ok.length + r.maybe.length + r.no.length)) return `${r.warn}家長的原話先留著`;   // 只有文字沒有號碼，還不算回覆
        x.replied = true;
        for (const k of keys) delete x.parent[k];
        for (const [list, v] of [[r.ok, 'y'], [r.maybe, 'm'], [r.no, 'n']]) for (const n of list) x.parent[keys[n - 1]] = v;
        return r.warn || (r.ok.length + r.maybe.length ? `${x.code} 家長的時間填好了` : `${x.code} 家長都不方便，請點黑板上他可以的時間`);
      });
    },
    fillStaff: d => {
      const r = readBox(), text = $('#reply').value.trim(), mode = $('#reply').dataset.mode, keys = keysOf(P(d.p));
      if (!text) return toast('先輸入老師的回覆');
      if (r.warn && !(r.ok.length + r.no.length + r.maybe.length)) return toast(r.warn);
      $('#reply').value = '';
      change(() => {
        // 只寫了「可以」的號碼時，沒寫到的都當成不方便
        const p = P(d.p), yes = [...r.ok, ...r.maybe], bad = new Set(r.no.map(n => keys[n - 1]));
        if (yes.length && (mode === 'ok' || !r.no.length)) keys.forEach((k, i) => { if (!yes.includes(i + 1)) bad.add(k); });
        for (const k of keys) { if (p.dates[k] === 'x') delete p.dates[k]; if (bad.has(k)) p.dates[k] = 'x'; }
        p.done = true; U.view = 'dates';
        return bad.size ? `${p.name}有 ${bad.size} 個時段不方便，已經刪掉` : `${p.name}都可以，已經確認`;
      });
    },
    doneStaff: d => change(() => { const p = P(d.p); p.done = !p.done; }),
    day: d => change(() => { const now = E.daysOf(S).find(x => x.key === d.d); S.skip[d.d] = now.off ? '' : '這天不排'; }),
    meet: d => editMeet(d.m), staff: d => editStaff(d.p),
    delMeet: d => change(() => { const m = M(d.m); S.meets = S.meets.filter(x => x !== m); delete S.plan[d.m]; return `${m.code} 已經刪除，按「復原」可以拿回來`; }),
    delStaff: d => { const p = P(d.p), own = S.meets.filter(m => m.teacher === d.p); if (own.length) return toast(`${p.name}是 ${own.map(m => m.code).join('、')} 的導師，先換導師才能刪除`); change(() => { S.people = S.people.filter(x => x.id !== d.p); for (const m of S.meets) { m.must = m.must.filter(x => x !== d.p); m.opt = m.opt.filter(x => x !== d.p); } return `${p.name}已經刪除，按「復原」可以拿回來`; }); },
    copyText: async (d, b) => { const [t, id] = d.key.split(':'); if (await copy(t === 'm' ? tellParent(M(id)) : tellStaff(P(id)))) { b.textContent = '已複製'; b.classList.remove('go'); b.closest('.mail').classList.add('done'); toast('已經複製，可以貼出去了'); } },
    copySheet: async () => { if (await copy(sheet().map(r => r.join('\t')).join('\n'))) toast('已經複製，到試算表按 Ctrl＋V 貼上'); },
    print: () => window.print()
  };

  document.addEventListener('click', e => {
    const g = e.target.closest('[data-dlg]'); if (g) return dlgDone(+g.dataset.dlg);
    const f = e.target.closest('[data-file]');
    if (f) return ({ save: saveFile, open: () => $('#q-file').click(), blank: goBlank, demo: goDemo, setup })[f.dataset.file]();
    if (e.target.closest('[data-eye]')) return eye.close();
    if (U.pick && U.tab === 'plan') {      // 移動中：點格子就是放下
      const td = e.target.closest('#bd td[data-k]'), t = e.target.closest('.tag');
      if (td && !(t && (t.dataset.m === U.pick || !td.classList.contains('can')))) return place(U.pick, td.dataset.k);
    }
    const b = e.target.closest('[data-do]'); if (b && !b.disabled) DO[b.dataset.do](b.dataset, b);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && U.pick && !dlg.open) pick('');
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && e.target.tagName === 'INPUT') {      // 注音選字時的 Enter 不算
      const b = e.target.id === 'reply' ? $('[data-do=fillParent],[data-do=fillStaff]') : dlg.contains(e.target) ? $('.row.end .go', dlg) : null;
      if (b) { e.preventDefault(); b.click(); }
    }
    if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !dlg.open && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); DO.undo(); }
  });
  document.addEventListener('input', e => { if (e.target.id === 'reply') readBox(); });
  document.addEventListener('change', e => {
    const x = e.target, k = x.dataset.in; if (drawing) return;
    if (x.id === 'q-file' && x.files[0]) return openFile(x.files[0]);
    if (!k) return;
    if (k === 'group') return change(() => { S.group = x.checked; });
    if (k === 'away') return change(() => { M(x.dataset.m).away = x.checked; });
    if (x === keyed) return;
    const free = !pressed; if (free) hold();      // 等焦點移到下一格再重畫
    field(x);
    if (free) setTimeout(letGo);
  });

  /* 設定欄位。用鍵盤打日期時，每按一個數字瀏覽器都會通知一次，所以等離開欄位或按 Enter 才存 */
  let keyed = null;
  const doneTyping = () => { const x = keyed; keyed = null; if (x) field(x); };
  document.addEventListener('keydown', e => {
    if (e.target.type !== 'date' || !e.target.dataset.in || e.key === 'Tab') return;
    if (e.key === 'Enter') doneTyping(); else keyed = e.target;
  });
  document.addEventListener('focusout', e => { if (e.target === keyed) doneTyping(); });
  document.addEventListener('pointerdown', e => { if (e.target === keyed) doneTyping(); });
  const gap = (a, b) => Math.round((E.toDate(b) - E.toDate(a)) / 864e5);      // 相差幾天
  function field(x) {
    const k = x.dataset.in;
    if (x.type === 'date' && x.value && !/^20[2-9]/.test(x.value)) { toast('年份好像沒有打完，請再看一次'); return render(); }
    const g = Object.values(DUE).find(q => q.by === k);
    if (!g && k !== 'from' && k !== 'to') return change(() => { S[k] = clean(k, x.value); });
    if (!x.value) return render();
    if (g) return change(() => { S[k] = x.value; S[g.shut] = 0; return closed(g) ? '' : `${g.name}可以填到 ${md(x.value)}晚上 11:59`; });
    // 前後顛倒或超過八週時，另一頭跟著移，長度不變
    const next = { from: S.from, to: S.to, [k]: x.value }, n = gap(next.from, next.to), o = k === 'from' ? 'to' : 'from';
    let said = '';
    if (n < 0 || n > 55) {
      const d = E.toDate(x.value); d.setDate(d.getDate() + gap(S.from, S.to) * (o === 'to' ? 1 : -1)); next[o] = E.toKey(d);
      said = `${n > 55 ? '期間最長八週，' : ''}${o === 'to' ? '結束' : '開始'}日期一起移到 ${md(next[o])}`;
    }
    change(() => { Object.assign(S, next); return said; });
  }

  for (const t of ['pointerdown', 'mousedown']) addEventListener(t, hold, true);
  for (const t of ['pointerup', 'pointercancel', 'mouseup']) addEventListener(t, () => { const at = pressed; setTimeout(() => { if (pressed === at) letGo(); }); }, true);
  addEventListener('click', () => { pressed = 0; }, true);
  addEventListener('click', () => { if (late) render(); });      // 點擊處理完，馬上補畫
  addEventListener('keydown', e => { if (e.key === 'Tab') { hold(); tabbed = true; } }, true);
  addEventListener('focusin', () => { if (tabbed) { letGo(); tabbed = false; } });
  addEventListener('keyup', () => { if (tabbed) { letGo(); tabbed = false; } });

  /* 每週課表：按住滑鼠拖曳，像在試算表選一塊格子；拖過頭再拖回來會還原 */
  let paint = null, painted = 0;
  const spot = c => ({ x: +c.dataset.w.split('|')[0], y: c.closest('tr').rowIndex });
  function block(c) {
    const to = spot(c), within = k => q => q[k] >= Math.min(paint[k], to[k]) && q[k] <= Math.max(paint[k], to[k]), inX = within('x'), inY = within('y');
    paint.set = {};
    for (const q of paint.cells) {
      const on = inX(q) && inY(q) ? paint.on : q.was; if (on !== q.was) paint.set[q.c.dataset.w] = on;
      if (on !== q.on) { q.on = on; q.c.className = `cell ${on ? 'busy' : 'free'}`; q.c.textContent = on ? busyWord(q.c.dataset.w) : '空堂'; }
    }
  }
  document.addEventListener('pointerdown', e => {
    const c = e.target.closest('[data-w]'); if (!c || e.pointerType !== 'mouse' || e.button) return;
    e.preventDefault(); const w = P(U.p).week;
    paint = { on: !w[c.dataset.w], ...spot(c), cells: [...$$('[data-w]')].map(q => ({ c: q, was: !!w[q.dataset.w], on: !!w[q.dataset.w], ...spot(q) })) }; block(c);
  });
  document.addEventListener('pointerover', e => { const c = paint && e.target.closest('[data-w]'); if (c) block(c); });
  document.addEventListener('pointerup', () => { if (!paint) return; const x = paint.set; paint = null; painted = Date.now(); saveWeek(x); });
  document.addEventListener('click', e => { const c = e.target.closest('[data-w]'); if (c && (e.detail === 0 || Date.now() - painted > 400)) saveWeek({ [c.dataset.w]: !P(U.p).week[c.dataset.w] }); });
  const saveWeek = set => change(() => { const w = P(U.p).week; for (const [k, on] of Object.entries(set)) if (on) w[k] = 1; else delete w[k]; });

  /* 拖曳名牌 */
  document.addEventListener('dragstart', e => { const t = e.target.closest && e.target.closest('.tag'); if (!t) return; U.pick = t.dataset.m; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.dataset.m); setTimeout(mark); });
  document.addEventListener('dragover', e => { const td = U.pick && e.target.closest && e.target.closest('#bd td[data-k]'); if (!td) return; e.preventDefault(); $$('td.over').forEach(x => x !== td && x.classList.remove('over')); td.classList.add('over'); });
  document.addEventListener('drop', e => { const td = U.pick && e.target.closest && e.target.closest('#bd td[data-k]'); if (!td) return; e.preventDefault(); const id = U.pick; td.classList.remove('over'); place(id, td.dataset.k); if (dlg.open) U.pick = ''; });
  document.addEventListener('dragend', () => { if (U.tab === 'plan' && U.pick && !dlg.open) pick(''); });
  dlg.addEventListener('close', () => { if (U.tab === 'plan' && $('#side')) pick(U.pick); if (held) { held = false; sync(); } });
  eye.addEventListener('close', () => { eye.innerHTML = ''; if (eye.dataset.sent) toast(`${eye.dataset.sent}填好了，時間已經進到排程工具`); delete eye.dataset.sent; });

  /* 開著的時候每分鐘收一次，切回來也收一次 */
  const peek = ms => { if (!document.hidden && net && !S.demo && Date.now() - lastAt > ms) sync(); };
  setInterval(() => peek(55000), 15000);
  addEventListener('focus', () => peek(8000));
  addEventListener('hashchange', () => { if (!framed && /^#[\w-]{20,}\.[\w-]{20,}$/.test(location.hash)) location.reload(); });      // 在同一個分頁貼上管理連結
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (!S.demo) soon(0); } else peek(8000); });      // 切到別的視窗前，先把修改存上去

  addEventListener('resize', () => { if (!dlg.open) fit(); });

  /* ---------- 開始 ---------- */
  const start = data => {
    const saved = data && data.S ? data : store.get(), admin = framed ? null : /^#([\w-]{20,})\.([\w-]{20,})$/.exec(location.hash);
    S = saved && looksRight(saved.S) ? saved.S : DEMO();
    U = { tab: 'plan', m: 'all', p: 'me', view: 'week', kind: '', ...(saved && saved.U || {}), pick: '' };
    if (admin) {      // 從管理連結打開：記住收件箱，網址列不留密碼
      history.replaceState(null, '', location.pathname);
      if (!net || net.id !== admin[1] || net.key !== admin[2]) net = { id: admin[1], key: admin[2], rev: -1, hash: '', pages: {}, wait: true };
      keepNet();
    }
    if (S.demo) demoReady(); else ensure();
    render();
    if (admin && S.demo) goMine(); else if (net && !S.demo) sync(); else soon();
  };
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ S, U: { ...U, pick: '' } }));
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
