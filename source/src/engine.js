/* ============================================================
   排程計算（不碰畫面，只吃資料、回傳結果）
   名詞：
     slot   時段，代號是「日期|節次」，例如 2027-02-22|p3
     meet   一場會議（一位學生一場）
     blockers 這個時段沒空的老師
   個管教師每場都要到，所以同一個時段只排一場。
   ============================================================ */
const ENGINE = (() => {
  const WD = ['日', '一', '二', '三', '四', '五', '六'];

  /* 2027 年國定假日與補假（只列平日會放假的日子） */
  const HOLIDAYS = {
    '2027-01-01': '元旦', '2027-02-04': '春節', '2027-02-05': '除夕', '2027-02-08': '春節',
    '2027-02-09': '春節補假', '2027-02-10': '春節補假', '2027-03-01': '和平紀念日補假',
    '2027-04-05': '清明節', '2027-04-06': '兒童節補假', '2027-04-30': '勞動節補假',
    '2027-06-09': '端午節', '2027-09-15': '中秋節', '2027-09-28': '教師節',
    '2027-10-11': '國慶日補假', '2027-10-25': '光復節', '2027-12-24': '行憲紀念日補假',
    '2027-12-31': '元旦補假'
  };

  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const toKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  /* 會議期間的上課日（含放假日，放假日會帶 off 說明） */
  function daysOf(st) {
    const out = [];
    if (!st.from || !st.to) return out;
    const end = toDate(st.to);
    const first = toDate(st.from);
    const monday = new Date(first); monday.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    for (const d = new Date(first); d <= end && out.length < 60; d.setDate(d.getDate() + 1)) {
      const w = d.getDay();
      if (w === 0 || w === 6) continue;
      const key = toKey(d);
      const off = st.skip[key] !== undefined ? st.skip[key] : (HOLIDAYS[key] || '');
      out.push({ key, w, wd: WD[w], md: `${d.getMonth() + 1}/${d.getDate()}`, off, week: Math.floor(Math.round((d - monday) / 864e5) / 7), i: out.length });
    }
    return out;
  }

  /* 可以排會議的時段，依時間先後 */
  function slotsOf(st) {
    const out = [];
    for (const d of daysOf(st)) {
      if (d.off) continue;
      st.periods.forEach((p, pi) => { if (p.use) out.push({ k: `${d.key}|${p.id}`, day: d.key, di: d.i, w: d.w, p: p.id, pi }); });
    }
    return out;
  }

  const isFree = (person, slot) => {
    const o = person.dates[slot.k];
    if (o === 'x') return false;
    if (o === 'o') return true;
    return !person.week[`${slot.w}|${slot.p}`];
  };

  const staffIds = m => [...new Set(['me', m.teacher, ...m.must].filter(Boolean))];

  /* 把每場會議 × 每個時段的狀況整理成表 */
  function analyse(st) {
    const slots = slotsOf(st);
    const byKey = new Map(slots.map(s => [s.k, s]));
    const people = new Map(st.people.map(p => [p.id, p]));
    const rows = new Map();
    for (const m of st.meets) {
      const must = staffIds(m).map(id => people.get(id)).filter(Boolean);
      const opt = m.opt.map(id => people.get(id)).filter(Boolean);
      const block = new Map(), miss = new Map(), open = [], feas = new Map();
      for (const s of slots) {
        const b = must.filter(p => !isFree(p, s)).map(p => p.id);
        block.set(s.k, b);
        miss.set(s.k, opt.filter(p => !isFree(p, s)).map(p => p.id));
        if (!b.length) {
          open.push(s.k);
          const a = parentSays(m, s.k);
          if (a === 'y' || a === 'm') feas.set(s.k, a);
        }
      }
      rows.set(m.id, { m, block, miss, open, feas });
    }
    return { st, slots, byKey, people, rows };
  }

  const parentSays = (m, k) => m.away ? 'y' : (m.parent[k] || '');

  /* 目前排好的場次有沒有問題（老師有課、家長沒選、撞在一起、那天不開會） */
  function problems(A) {
    const out = new Map(), seen = new Map();
    for (const [id, a] of Object.entries(A.st.plan)) {
      const r = A.rows.get(id); if (!r) continue;
      const list = [];
      if (!A.byKey.has(a.k)) list.push({ t: 'off' });
      else {
        for (const p of r.block.get(a.k)) list.push({ t: 'busy', p });
        if (!r.feas.has(a.k) && !['y', 'm'].includes(parentSays(r.m, a.k))) list.push({ t: 'parent' });
      }
      if (seen.has(a.k)) { list.push({ t: 'dup', m: seen.get(a.k) }); }
      seen.set(a.k, id);
      if (list.length) out.set(id, list);
    }
    return out;
  }

  /* ---------- 最小成本最大流：先求排進最多場，再求整體最順 ---------- */
  function makeNet(n) {
    const head = Array(n).fill(-1), next = [], to = [], cap = [], cost = [];
    const add = (u, v, c, w) => {
      to.push(v); cap.push(c); cost.push(w); next.push(head[u]); head[u] = to.length - 1;
      to.push(u); cap.push(0); cost.push(-w); next.push(head[v]); head[v] = to.length - 1;
      return to.length - 2;
    };
    const augment = (s, t) => {
      const dist = Array(n).fill(Infinity), via = Array(n).fill(-1), inq = Array(n).fill(false), q = [s];
      dist[s] = 0;
      for (let h = 0; h < q.length; h++) {
        const u = q[h]; inq[u] = false;
        for (let e = head[u]; e >= 0; e = next[e]) {
          if (cap[e] > 0 && dist[u] + cost[e] < dist[to[e]]) {
            dist[to[e]] = dist[u] + cost[e]; via[to[e]] = e;
            if (!inq[to[e]]) { inq[to[e]] = true; q.push(to[e]); }
          }
        }
      }
      if (dist[t] === Infinity) return false;
      for (let v = t; v !== s;) { const e = via[v]; cap[e]--; cap[e ^ 1]++; v = to[e ^ 1]; }
      return true;
    };
    const reach = (s, back) => {          // back=true：反過來找「走得到 s 的點」；一律不繞回起點 0
      const seen = Array(n).fill(false), q = [s]; seen[s] = true;
      for (let h = 0; h < q.length; h++) for (let e = head[q[h]]; e >= 0; e = next[e]) {
        if ((back ? cap[e ^ 1] : cap[e]) > 0 && to[e] !== 0 && !seen[to[e]]) { seen[to[e]] = true; q.push(to[e]); }
      }
      return seen;
    };
    return { add, augment, reach, cap };
  }

  const W = { other: 50000, maybe: 1000, miss: 300, move: 5000, apart: 30, gap: 3 };
  const dayLoad = k => 4 * (k - 1) * (k - 1);      // 同一天第 k 場的代價，越多越不划算

  /* 建立網路：學生 → 時段 → 日期（每天上限）→ 終點。flat：只算場數、不計代價 */
  function build(A, opt = {}) {
    const { st } = A, capDay = opt.maxDay || st.maxDay;
    const fixed = opt.fixed || {};
    const usedSlot = new Set(Object.values(fixed)), dayFixed = {};
    for (const k of usedSlot) { const d = k.split('|')[0]; dayFixed[d] = (dayFixed[d] || 0) + 1; }
    const meets = st.meets.filter(m => !fixed[m.id]);
    const slots = A.slots.filter(s => !usedSlot.has(s.k));
    const days = [...new Set(A.slots.map(s => s.day))];
    const mi = new Map(meets.map((m, i) => [m.id, 1 + i]));
    const si = new Map(slots.map((s, i) => [s.k, 1 + meets.length + i]));
    const di = new Map(days.map((d, i) => [d, 1 + meets.length + slots.length + i]));
    const end = 1 + meets.length + slots.length + days.length;
    const net = makeNet(end + 1), arcs = [];
    const src = new Map(), out = new Map();
    // 補排時：已經排好的和指定要排的優先，不會為了別人被擠掉
    for (const m of meets) src.set(m.id, net.add(0, mi.get(m.id), 1, !opt.flat && opt.keep && !opt.keep[m.id] && opt.want !== m.id ? W.other : 0));
    for (const m of meets) {
      const r = A.rows.get(m.id);
      for (const [k, a] of r.feas) if (si.has(k)) arcs.push({ m: m.id, k, e: net.add(mi.get(m.id), si.get(k), 1, opt.flat ? 0 : arcCost(A, m.id, k, a, opt)) });
    }
    for (const s of slots) out.set(s.k, net.add(si.get(s.k), di.get(s.day), 1, 0));
    const dayArcs = new Map();
    for (const d of days) {
      const list = [];
      for (let k = (dayFixed[d] || 0) + 1; k <= capDay; k++) list.push(net.add(di.get(d), end, 1, opt.flat ? 0 : dayLoad(k)));
      dayArcs.set(d, list);
    }
    return { net, arcs, mi, si, di, end, src, out, dayArcs, meets, slots, days };
  }

  function arcCost(A, id, k, a, opt) {
    const r = A.rows.get(id), s = A.byKey.get(k), now = opt.keep && opt.keep[id];
    return (a === 'm' ? W.maybe : 0) + r.miss.get(k).length * W.miss + s.di + (now && now !== k ? W.move : 0);
  }

  /* 整份排法的總代價（含「同一位導師排同一天」），微調時用 */
  function planCost(A, at, opt) {
    let c = 0; const load = {}, team = {};
    for (const [id, k] of Object.entries(at)) {
      const r = A.rows.get(id), s = A.byKey.get(k); if (!r || !s) continue;
      if (r.feas.has(k)) c += arcCost(A, id, k, r.feas.get(k), opt);
      load[s.day] = (load[s.day] || 0) + 1; c += dayLoad(load[s.day]);
      if (A.st.group && r.m.teacher) (team[r.m.teacher] = team[r.m.teacher] || []).push(s);
    }
    for (const list of Object.values(team)) {
      if (list.length < 2) continue;
      c += W.apart * (new Set(list.map(s => s.day)).size - 1);
      list.sort((a, b) => a.di - b.di || a.pi - b.pi);
      for (let i = 1; i < list.length; i++) if (list[i].day === list[i - 1].day) c += W.gap * Math.min(list[i].pi - list[i - 1].pi - 1, 4);
    }
    return c;
  }

  /* 自動排程。固定的不動；keep：盡量不要動的；want：補排時先排這一位 */
  function solve(A, opt = {}) {
    const st = A.st, fixed = {};
    for (const [id, a] of Object.entries(st.plan)) if (a.pin && A.rows.has(id) && A.byKey.has(a.k)) fixed[id] = a.k;
    const o = { ...opt, fixed }, g = build(A, o);
    while (g.net.augment(0, g.end));
    const at = { ...fixed };
    for (const x of g.arcs) if (!g.net.cap[x.e]) at[x.m] = x.k;
    improve(A, at, fixed, o);
    const plan = {};
    for (const [id, k] of Object.entries(at)) plan[id] = { k, pin: !!fixed[id] };
    return plan;
  }

  /* 微調：換時段、兩場對調、連動移動，只要總代價變小就採用 */
  function improve(A, at, fixed, opt) {
    const cap = opt.maxDay || A.st.maxDay;
    const pinned = new Set(Object.values(fixed));
    const ok = x => {
      const n = {}, loose = {};
      for (const k of Object.values(x)) { const d = k.split('|')[0]; n[d] = (n[d] || 0) + 1; if (!pinned.has(k)) loose[d] = 1; }
      return Object.keys(loose).every(d => n[d] <= cap);
    };
    let best = planCost(A, at, opt);
    for (let round = 0; round < 60; round++) {
      let better = null;
      const owner = new Map(Object.entries(at).map(([id, k]) => [k, id]));
      const tryIt = patch => {
        const x = { ...at, ...patch };
        const c = planCost(A, x, opt);
        if (c < best && ok(x)) { best = c; better = x; }
      };
      for (const id of Object.keys(at)) {
        if (fixed[id]) continue;
        for (const k of A.rows.get(id).feas.keys()) {
          if (k === at[id]) continue;
          const o = owner.get(k);
          if (!o) tryIt({ [id]: k });
          else if (!fixed[o]) for (const k2 of A.rows.get(o).feas.keys()) {
            if (k2 === k) continue;
            if (k2 === at[id] || !owner.has(k2)) tryIt({ [id]: k, [o]: k2 });
          }
        }
      }
      if (!better) break;
      Object.assign(at, better);
    }
  }

  /* ---------- 排不進去時，找出卡在哪裡、動哪裡就排得進去 ---------- */
  function diagnose(A) {
    const st = A.st, bad = problems(A), fixed = {}, start = {};
    for (const [id, a] of Object.entries(st.plan)) {
      if (!A.rows.has(id) || !A.byKey.has(a.k)) continue;
      if (a.pin) fixed[id] = a.k; else if (!bad.has(id)) start[id] = a.k;
    }
    const g = build(A, { fixed, flat: true });
    // 先把目前的排法放進網路，再看還能不能多排
    const dayUse = {};
    for (const [id, k] of Object.entries(start)) {
      const x = g.arcs.find(y => y.m === id && y.k === k); if (!x) continue;
      const d = k.split('|')[0], list = g.dayArcs.get(d), n = dayUse[d] || 0;
      if (n >= list.length) continue;
      dayUse[d] = n + 1;
      for (const e of [g.src.get(id), x.e, g.out.get(k), list[n]]) { g.net.cap[e]--; g.net.cap[e ^ 1]++; }
    }
    let more = 0;
    while (g.net.augment(0, g.end)) more++;
    const toEnd = g.net.reach(g.end, true);      // 還有出路的時段
    const holder = new Map(); for (const x of g.arcs) if (!g.net.cap[x.e]) holder.set(x.k, x.m);
    const canFit = new Set(holder.values());
    const left = g.meets.filter(m => !st.plan[m.id]);
    const cards = [];
    for (const m of left) {
      const r = A.rows.get(m.id), i = g.mi.get(m.id);
      const c = { id: m.id, why: '', group: [], slots: [], fullDays: [], open: [], paper: [], ask: [], unpin: [], maxDay: 0 };
      if (!m.replied && !m.away && !r.feas.size) c.why = r.open.length ? 'wait' : 'nostaff';
      else if (!r.open.length) c.why = 'nostaff';
      else if (!r.feas.size) c.why = 'noslot';
      else c.why = 'clash';
      if (c.why === 'wait') { cards.push(c); continue; }
      if (canFit.has(m.id)) { c.why = 'fits'; cards.push(c); continue; }
      const seen = g.net.reach(i, false);
      const team = g.meets.filter(x => seen[g.mi.get(x.id)]);
      c.group = team.map(x => x.id);
      c.slots = g.slots.filter(s => seen[g.si.get(s.k)]).map(s => s.k);
      c.fullDays = g.days.filter(d => seen[g.di.get(d)]);
      for (const x of team) {
        const rx = A.rows.get(x.id), ask = [];
        for (const s of g.slots) {
          if (!toEnd[g.si.get(s.k)]) continue;
          const b = rx.block.get(s.k), says = parentSays(x, s.k);
          if (!b.length && !rx.feas.has(s.k)) ask.push({ k: s.k, no: says === 'n' });
          if (b.length === 1 && (says === 'y' || says === 'm')) {
            c.open.push({ m: x.id, p: b[0], k: s.k });
            if (x.must.includes(b[0])) c.paper.push({ m: x.id, p: b[0], k: s.k });
          }
        }
        if (ask.length) c.ask.push({ m: x.id, list: ask });
      }
      // 導師以外的人調開最後才提；自己班的學生先提
      const rank = o => (o.m === m.id ? 0 : 2) + (o.p === 'me' ? 1 : 0);
      c.open.sort((a, b) => rank(a) - rank(b)); c.paper.sort((a, b) => rank(a) - rank(b));
      c.ask.sort((a, b) => (a.m === m.id ? 0 : 1) - (b.m === m.id ? 0 : 1));
      if (c.why === 'nostaff') c.near = nearest(A, r);
      if (r.feas.size) {
        const now = maxCount(A, { fixed });
        if (c.fullDays.length && maxCount(A, { fixed, maxDay: st.maxDay + 1 }) > now) c.maxDay = st.maxDay + 1;
        for (const id of Object.keys(fixed)) {
          const near = c.group.some(x => A.rows.get(x).feas.has(fixed[id])) || c.fullDays.includes(fixed[id].split('|')[0]);
          if (!near) continue;
          const f = { ...fixed }; delete f[id];
          if (maxCount(A, { fixed: f }) > now) c.unpin.push(id);
        }
      }
      cards.push(c);
    }
    return { more, cards, bad };
  }

  /* 沒有任何共同空堂時：只差一個人的時段，依人整理 */
  function nearest(A, r) {
    const by = {};
    for (const s of A.slots) { const b = r.block.get(s.k); if (b.length === 1) (by[b[0]] = by[b[0]] || []).push(s.k); }
    return Object.entries(by).map(([p, list]) => ({ p, list })).sort((a, b) => b.list.length - a.list.length);
  }

  /* 目前條件下最多能排幾場 */
  function maxCount(A, opt = {}) {
    const g = build(A, { fixed: {}, flat: true, ...opt }); let n = Object.keys(opt.fixed || {}).length;
    while (g.net.augment(0, g.end)) n++;
    return n;
  }

  /* ---------- 讀懂「1、3、5，勉強 7」這種回覆 ---------- */
  function readReply(text, max, opt = {}) {
    const res = { ok: [], maybe: [], no: [], bad: [], warn: '' };
    let t = String(text || '').normalize('NFKC');
    for (const c of opt.codes || []) if (c) t = t.split(c.normalize('NFKC')).join(' ');
    const say = w => { if (!res.warn) res.warn = w; };
    // 日期、時間、第幾節不是號碼
    t = t.replace(/\d+\s*\/\s*\d+(?!\s*[\/\d])/g, (x, i, all) => /[\/\d]\s*$/.test(all.slice(0, i)) ? x : (say('回覆裡有日期或時間，請對照原文點選下面的格子。'), ' # '));
    t = t.replace(/\d+\s*:\s*\d{2}|第\s*\d+\s*節|\d+\s*點半?|\d+\s*月\s*\d+\s*[日號]?|(週|周|星期|禮拜)\s*\d/g, () => (say('回覆裡有日期或時間，請對照原文點選下面的格子。'), ' # '));
    t = t.replace(/(\d+)\s*(?:-|~|到|至)\s*(\d+)/g, (x, a, b) => { a = +a; b = +b; if (a < b && b <= max) { const l = []; for (let i = a; i <= b; i++) l.push(i); return l.join('、'); } return x; });
    const kind = w => /^勉/.test(w) ? 'maybe' : /^(不|沒空|沒辦)/.test(w) ? 'no' : 'ok';
    let rest = '';
    t = t.replace(/(其他|其餘|剩下)[^\d,，、。;；\n]*?(勉強(?:可以)?|不可以|不行|不方便|沒空|可以|方便|ok|行)/i, (x, a, w) => { rest = kind(w); return ' '; });
    const re = /(\d+)|(勉強(?:可以)?|不可以|不太行|不行|不方便|不能|沒空|沒辦法|可以|方便|沒問題|ok|行)/gi, tok = [];
    for (let x; (x = re.exec(t));) tok.push({ n: x[1] ? +x[1] : 0, raw: x[1], w: x[2] ? kind(x[2]) : '', a: x.index, b: re.lastIndex });
    const nums = tok.filter(x => x.raw);
    const all = Array.from({ length: max }, (_, i) => i + 1);
    if (!nums.length) {
      if (/(都|全部|皆|全)\s*(可以|行|ok|方便|沒問題)/i.test(t)) { res.ok = all; return res; }
      if (/(都|全部|皆|全)\s*(不|沒)/.test(t)) { res.no = all; return res; }
      say(t.trim() ? '沒有看到號碼，請對照原文點選下面的格子。' : '');
      return res;
    }
    const base = opt.base || 'ok';
    const put = (kind, x) => {
      let list = [x.n];
      if (x.n > max && max <= 9 && /^[1-9]+$/.test(x.raw) && [...x.raw].every(d => +d <= max) && new Set(x.raw).size === x.raw.length) list = [...x.raw].map(Number);
      for (const n of list) {
        if (n < 1 || n > max) { if (!res.bad.includes(n)) res.bad.push(n); continue; }
        for (const key of ['ok', 'maybe', 'no']) res[key] = res[key].filter(y => y !== n);
        res[kind].push(n);
      }
    };
    if (/除了?/.test(t) && /(以外|之外|都|皆)/.test(t)) {
      nums.forEach(x => put('no', x)); res.ok = all.filter(n => !res.no.includes(n)); return tidy(res);
    }
    const keys = tok.filter(x => x.w);
    if (!keys.length) nums.forEach(x => put(base, x));
    else {
      const groups = keys.map(() => []), lead = []; let g = lead;
      for (const x of tok) { if (x.w) g = groups[keys.indexOf(x)]; else g.push(x); }
      const tail = groups[groups.length - 1];
      let prefix = !lead.length;
      if (lead.length && tail.length) {
        const k = keys[0], before = t.slice(lead[lead.length - 1].b, k.a), first = groups[0][0];
        const after = first ? t.slice(k.b, first.a) : null;
        prefix = /[、,，;；。.\n(:]/.test(before) || (before !== '' && after !== null && /^[\s:]*$/.test(after));
        if (!prefix) say('號碼和「可以／勉強」的順序有點亂，請再核對一次。');
      }
      if (prefix) { lead.forEach(x => put(base, x)); groups.forEach((list, i) => list.forEach(x => put(keys[i].w, x))); }
      else { lead.forEach(x => put(keys[0].w, x)); groups.forEach((list, i) => list.forEach(x => put(keys[i + 1] ? keys[i + 1].w : base, x))); }
    }
    if (rest) for (const n of all) if (![...res.ok, ...res.maybe, ...res.no].includes(n)) res[rest].push(n);
    if (res.bad.length) say(`沒有 ${res.bad.join('、')} 號，請再核對一次。`);
    return tidy(res);
  }
  const tidy = r => { for (const k of ['ok', 'maybe', 'no', 'bad']) r[k].sort((a, b) => a - b); return r; };

  return { WD, HOLIDAYS, toDate, toKey, daysOf, slotsOf, isFree, staffIds, parentSays, analyse, problems, solve, diagnose, maxCount, planCost, readReply };
})();
