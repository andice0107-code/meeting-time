/* ============================================================
   填寫頁：家長、導師、行政點開連結以後看到的畫面
   FILL(放在哪裡, { token, call, banner, sent })
     call(要問的事)  去問收件箱，回傳 Promise
     banner          預覽或示範時，最上面多一行說明
     sent            送出成功後要做的事
   ============================================================ */
const FILL = (() => {
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const at = d => { const [y, m, n] = d.split('-').map(Number); return new Date(y, m - 1, n); };
  const md = d => `${at(d).getMonth() + 1}/${at(d).getDate()}（${'日一二三四五六'[at(d).getDay()]}）`;
  const later = (t, n) => { const x = Math.min(1439, +t.slice(0, 2) * 60 + +t.slice(3) + n); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
  const list = map => Object.keys(map || {}).sort().reduce((out, d) => out.concat(map[d].split(' ').map(p => `${d}|${p}`)), []);
  const pack = keys => keys.reduce((out, k) => { const [d, p] = k.split('|'); out[d] = out[d] ? `${out[d]} ${p}` : p; return out; }, {});

  return function (el, { token, call, banner = '', sent }) {
    let page = null, reply = null, slots = [], picks = new Set(), fresh = new Set(), note = '', none = false, view = 'load', tell = '', busy = false, dirty = false;
    const $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)];
    const staff = () => page.k === 's';
    const word = () => staff() ? '時段' : '時間';
    const time = p => (page.ps.find(x => x[0] === p) || ['', '', ''])[2];
    const nameOf = p => (page.ps.find(x => x[0] === p) || ['', ''])[1];
    const till = () => `${md(page.by)}晚上 11:59`, late = () => !!page.end && Date.now() > page.end;      // 填寫期限；示範資料的 end 是 0，不會截止

    async function open() {
      view = 'load'; draw();
      let r; try { r = await call({ do: 'open', t: token }); } catch { view = 'offline'; return draw(); }
      if (!r.ok) { view = r.why === 'none' ? 'gone' : 'offline'; return draw(); }
      page = r.page; reply = r.reply; read(); draw();
    }

    /* 把收件箱給的資料排成一格一格的時段 */
    function read() {
      const days = Object.keys(page.on).sort(), first = days.length ? at(days[0]) : new Date();
      const monday = new Date(first); monday.setDate(first.getDate() - (first.getDay() + 6) % 7);
      slots = [];
      for (const d of days) {
        const has = page.on[d].split(' ');
        page.ps.forEach(([id, name, s], i) => { if (has.includes(id)) slots.push({ k: `${d}|${id}`, d, id, name, s, r: i, c: (at(d).getDay() + 6) % 7, w: Math.floor(Math.round((at(d) - monday) / 864e5) / 7) }); });
      }
      const y = list(reply && reply.y), known = new Set([...y, ...list(reply && reply.n)]);
      picks = new Set(y.filter(k => slots.some(s => s.k === k)));
      note = reply ? reply.note : ''; none = !!reply && !y.length; dirty = false;
      fresh = new Set(reply ? slots.filter(s => !known.has(s.k)).map(s => s.k) : []);
      view = page.fix ? 'fixed' : late() ? 'closed' : reply && !fresh.size ? 'thanks' : 'form';
      tell = '';
    }

    /* ---------- 畫面 ---------- */
    function draw() {
      el.innerHTML = `<div class="fill">${banner ? `<p class="sample">${esc(banner)}</p>` : ''}${({ load, offline, gone, form, thanks, closed, fixed })[view]()}</div>`;
      if (view === 'form') count();
      const h = $('h1'); if (h && view !== 'load') { h.tabIndex = -1; h.focus({ preventScroll: true }); }
      (el.closest('dialog') || window).scrollTo(0, 0);
    }
    const plain = (title, text, button = '') => `<div class="intro only"><h1>${title}</h1>${text}${button}</div>`;
    const load = () => plain('正在打開…', '<p>第一次打開大約要兩三秒。</p>');
    const offline = () => plain('現在連不上', '<p>可能是網路不穩，請再試一次。還是不行的話，請直接告訴老師您可以的時間。</p>', '<p><button type="button" class="btn go" data-f="open">再試一次</button></p>');
    const gone = () => plain('這個連結打不開資料', '<p>可能是網址沒有複製完整，或這次的會議已經結束。請再跟老師拿一次連結。</p>');

    const place = () => page.place ? `，在${esc(page.place)}` : '';
    function intro() {
      const n = page.list ? page.list.length : 1;
      const by = page.by ? `<p class="till"><b>填寫期限：${till()}</b><span>過了就不能再填。</span></p>` : '';
      return staff()
        ? `<h1>${esc(page.who)}，請選您可以開會的時段</h1><p>${esc(page.title)}，您有 ${n} 場：${page.list.map(esc).join('、')}。每場大約 ${esc(page.min)} 分鐘${place()}。</p><p>點一下選起來，再點一下取消。${slots.length > n * 2 ? `選 ${n * 2} 個以上，比較容易排到。` : '選越多，越容易排到。'}</p>${by}`
        : `<h1>家長您好，請選您可以來開會的時間</h1><p>${esc(page.cls)}孩子的「${esc(page.what)}」，大約 ${esc(page.min)} 分鐘${place()}。</p><p>點一下選起來，再點一下取消。${slots.length > 3 ? '選 3 個以上，比較容易排到。' : '選越多，越容易排到。'}</p>${by}`;
    }

    function form() {
      if (!slots.length) return plain('目前沒有可以選的時間', `<p>${esc(page.from)}還在整理時段，請晚一點再打開這個連結，或直接聯絡。</p>`);
      const weeks = []; for (const s of slots) (weeks[s.w] = weeks[s.w] || {})[s.d] = [...((weeks[s.w] || {})[s.d] || []), s];
      const shown = weeks.filter(Boolean), rows = [...new Set(slots.map(s => s.r))].sort((a, b) => a - b);
      return `<div class="intro">${intro()}</div><div class="slots">
        ${fresh.size ? `<p class="tell">${esc(page.from)}多開了 ${fresh.size} 個${word()}，標「新」的請再看一下。</p>` : ''}
        <div class="row tools">${slots.length > 6 ? '<p class="quick">大部分都可以的話，先按「全部選起來」，再點掉不行的。</p>' : ''}<button type="button" class="btn chalk" data-f="all">全部選起來</button><button type="button" class="btn chalk" data-f="clear">全部取消</button>${shown.length > 1 && staff() ? `<button type="button" class="btn chalk" data-f="same">每一週都照第一週</button>` : ''}</div>
        ${shown.map(w => `<section class="week">${Object.keys(w).sort().map(d => `<div class="day"><h2 style="--c:${w[d][0].c + 1}">${md(d)}</h2>${w[d].map(s => `<button type="button" class="slot" data-k="${s.k}" style="--c:${s.c + 1};--r:${rows.indexOf(s.r) + 2}" aria-pressed="${picks.has(s.k)}"><b>${esc(staff() ? s.name : s.s)}</b><small>${staff() ? s.s : `到 ${later(s.s, page.min)}`}</small>${fresh.has(s.k) ? '<em>新</em>' : ''}<i>可以</i></button>`).join('')}</div>`).join('')}</section>`).join('')}
        <div class="more"><button type="button" class="btn chalk" data-f="none" aria-pressed="${none}">這些${word()}我都不行</button>
        <label class="f"><span id="ask">${esc(askText())}</span><textarea rows="3" maxlength="500" data-f="note">${esc(note)}</textarea></label>
        <p>您填的內容只有${esc(page.from)}看得到。</p></div></div>
        <div class="bar"><div><p id="count" role="status"></p>${page.by ? `<p class="end">${till()} 截止</p>` : ''}</div><button type="button" class="btn go" data-f="send">送出</button></div>`;
    }
    const askText = () => none ? `請寫下您平常方便的時間，${page.from}再和大家協調` : `有什麼要先告訴${page.from}的嗎？（可以不填）`;

    function chosen(keys) {
      const by = {}; for (const k of keys) { const [d, p] = k.split('|'); (by[d] = by[d] || []).push(staff() ? nameOf(p) : time(p)); }
      return `<ul class="chosen">${Object.keys(by).sort().map(d => `<li><b>${md(d)}</b>${by[d].map(esc).join('、')}</li>`).join('')}</ul>`;
    }
    function thanks() {
      const y = list(reply.y);
      return `<div class="intro"><h1>收到了，謝謝您！</h1><p>${y.length ? `您選了 ${y.length} 個${word()}。排好以後，${esc(page.from)}會再通知您。` : `${esc(page.from)}會再和您聯絡，一起找時間。`}</p></div>
        <div class="slots">${y.length ? chosen(y) : ''}${reply.note ? `<p class="said">您寫的話：${esc(reply.note)}</p>` : ''}
        <p>${page.by ? `想修改的話，${till()} 以前都可以按下面的按鈕，或再打開同一個連結。` : '想修改的話，按下面的按鈕，或之後再打開同一個連結。'}</p><p><button type="button" class="btn chalk" data-f="edit">修改我選的${word()}</button></p></div>`;
    }
    /* 過了期限：只能看，不能再填 */
    function closed() {
      const y = list(reply && reply.y), lost = dirty ? slots.filter(s => picks.has(s.k)).map(s => s.k) : [];
      if (!reply && lost.length) return `<div class="intro"><h1>填寫時間已經截止</h1><p>這次收到 ${md(page.by)}為止，剛才選的沒有送出去。</p><p>請把下面這幾個${word()}直接告訴${esc(page.from)}。</p></div><div class="slots">${chosen(lost)}</div>`;
      if (!reply) return plain('填寫時間已經截止', `<p>這次收到 ${md(page.by)}為止，現在不能再填了。</p><p>您還沒有填，請直接告訴${esc(page.from)}您可以的${word()}。</p>`);
      return `<div class="intro"><h1>填寫時間已經截止</h1><p>您之前填的已經收到了，排好以後，${esc(page.from)}會再通知您。</p><p>${dirty ? '剛才改的沒有送出去，' : ''}要改${word()}的話，請直接告訴${esc(page.from)}。</p></div>
        <div class="slots">${y.length ? `<h2>您選的${word()}</h2>${chosen(y)}` : ''}${reply.note ? `<p class="said">您寫的話：${esc(reply.note)}</p>` : ''}</div>`;
    }
    const fixed = () => `<div class="intro"><h1>會議時間確定了</h1><p>臨時不能來的話，請直接告訴${esc(page.from)}。</p></div>
      <div class="slots">${page.fix.map(x => `<div class="done"><p class="when">${md(x.d)}<br>${esc(x.s)}–${esc(later(x.s, page.min))}</p><p>${esc(x.t)}${page.place ? `<br>地點：${esc(page.place)}` : ''}${x.w ? `<br>一起開會的有：${esc(x.w)}` : ''}</p></div>`).join('')}</div>`;

    /* 只更新選起來的樣子和下面的數字，畫面不會跳 */
    function count() {
      for (const b of $$('.slot')) b.setAttribute('aria-pressed', picks.has(b.dataset.k));
      const n = picks.size, x = $('#count'), no = $('[data-f=none]');
      no.setAttribute('aria-pressed', none); $('#ask').textContent = askText();
      x.className = tell ? 'bad' : '';
      x.innerHTML = tell ? esc(tell) : none ? '都不行' : n ? `已選 <b>${n}</b> 個${n === 1 && slots.length > 1 ? '，方便的話請再多選幾個' : ''}` : '還沒有選';
      const go = $('[data-f=send]'); go.disabled = busy; go.textContent = busy ? '送出中…' : '送出';
    }

    async function send() {
      if (busy) return;
      if (late()) { view = 'closed'; return draw(); }      // 開著沒關，過了期限才按送出
      note = $('textarea').value.trim();
      if (!picks.size && !none && !note) { tell = `還沒有選${word()}。都不行的話，請按「這些${word()}我都不行」。`; count(); return $('[data-f=none]').scrollIntoView({ block: 'center' }); }
      if (!picks.size && !note) { none = true; tell = '請寫一下您平常什麼時間方便，例如：每週三下午 4 點以後。'; count(); return $('textarea').focus(); }
      busy = true; tell = ''; count();
      const y = slots.filter(s => picks.has(s.k)).map(s => s.k), n = slots.filter(s => !picks.has(s.k)).map(s => s.k);
      let r; try { r = await call({ do: 'send', t: token, y: pack(y), n: pack(n), note }); } catch { r = { why: 'offline' }; }
      busy = false;
      if (r.ok) { reply = r.reply; read(); view = 'thanks'; draw(); if (sent) sent(); return; }
      if (r.why === 'none') { view = 'gone'; return draw(); }
      tell = '沒有送出去，可能是網路不穩，請再按一次「送出」。'; count();
    }

    const DO = {
      open, send,
      all() { slots.forEach(s => picks.add(s.k)); none = false; },
      clear() { picks.clear(); },
      same() { const w = slots[0].w, base = new Set(slots.filter(s => s.w === w && picks.has(s.k)).map(s => `${s.c}|${s.id}`)), asked = new Set(slots.filter(s => s.w === w).map(s => `${s.c}|${s.id}`)); for (const s of slots) if (s.w !== w && asked.has(`${s.c}|${s.id}`)) { if (base.has(`${s.c}|${s.id}`)) picks.add(s.k); else picks.delete(s.k); } if (picks.size) none = false; },
      none() { none = !none; if (none) picks.clear(); },
      edit() { none = !picks.size; view = late() ? 'closed' : 'form'; draw(); }
    };
    el.addEventListener('click', e => {
      const s = e.target.closest('.slot'), b = e.target.closest('button[data-f]');
      if (s && el.contains(s)) { const k = s.dataset.k; if (picks.has(k)) picks.delete(k); else picks.add(k); none = false; tell = ''; dirty = true; count(); }
      else if (b && el.contains(b)) { const f = b.dataset.f; DO[f](); if (['all', 'clear', 'same', 'none'].includes(f)) { tell = ''; dirty = true; count(); if (f === 'none' && none) $('textarea').focus(); } }
    });
    el.addEventListener('input', e => { if (e.target.tagName === 'TEXTAREA') { note = e.target.value; dirty = true; if (tell) { tell = ''; count(); } } });
    open();
    return { unsent: () => view === 'form' && dirty };
  };
})();
