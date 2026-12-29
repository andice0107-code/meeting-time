/* ============================================================
   會議時間收件箱（Google Apps Script）
   幫「會議排程小幫手」保管兩樣東西：
     1. 每個人的連結打開以後要看到什麼（可以選的時段、地點…）
     2. 大家填回來的時間
   不會讀取您的雲端硬碟、信箱、試算表，也不會寄信。
   有管理密碼的人（只有您的排程小幫手）才看得到全部資料；
   拿到連結的人只看得到自己那一份。
   ============================================================ */
var KEY = '請用排程小幫手的「複製收件程式」';
var VERSION = 1;

function doGet(e) {
  var q = e && e.parameter && e.parameter.q;
  return q ? reply_(q) : ContentService.createTextOutput('會議時間收件箱正在運作。請把這一頁的網址貼回排程小幫手。');
}

function doPost(e) {
  return reply_(e && e.postData ? e.postData.contents : '');
}

function reply_(text) {
  var out;
  try { out = work_(JSON.parse(text)); }
  catch (x) { out = { ok: false, why: 'error', text: String(x && x.message || x) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function work_(q) {
  var box = PropertiesService.getScriptProperties();
  if (q.do === 'open') return open_(box, q);
  if (q.do === 'send') return locked_(function () { return send_(box, q); });
  if (q.do === 'sync') return /^[\w-]{20,}$/.test(KEY) && q.key === KEY ? locked_(function () { return sync_(box, q); }) : { ok: false, why: 'key' };
  return { ok: false, why: 'what' };
}

/* 同一時間只讓一個人寫入，才不會互相蓋掉 */
function locked_(f) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return f(); } finally { lock.releaseLock(); }
}

/* ---------- 拿到連結的人：打開、送出 ---------- */
function open_(box, q) {
  var page = isToken_(q.t) && box.getProperty('p_' + q.t);
  if (!page) return { ok: false, why: 'none' };
  return { ok: true, page: JSON.parse(page), reply: JSON.parse(box.getProperty('r_' + q.t) || 'null') };
}

function send_(box, q) {
  if (!isToken_(q.t) || !box.getProperty('p_' + q.t)) return { ok: false, why: 'none' };
  var r = { y: days_(q.y), n: days_(q.n), note: String(q.note || '').slice(0, 500), at: Date.now() };
  box.setProperty('r_' + q.t, JSON.stringify(r));
  return { ok: true, reply: r };
}

function isToken_(t) { return typeof t === 'string' && /^[a-z0-9]{12}$/.test(t); }

/* 時段的寫法是 { '2027-02-22': 'p1 p3' }，其他東西一律不收 */
function days_(x) {
  var out = {};
  Object.keys(x || {}).slice(0, 70).forEach(function (d) {
    if (/^\d{4}-\d\d-\d\d$/.test(d) && typeof x[d] === 'string' && /^[a-z0-9]{1,4}( [a-z0-9]{1,4}){0,39}$/.test(x[d])) out[d] = x[d];
  });
  return out;
}

/* ---------- 排程小幫手：把名單存上來、把回覆拿回去 ---------- */
function sync_(box, q) {
  var all = box.getProperties(), rev = Number(all.rev || 0);
  var out = { ok: true, v: VERSION, rev: rev, at: Number(all.at || 0), replies: {} };
  Object.keys(all).forEach(function (k) { if (k.indexOf('r_') === 0) out.replies[k.slice(2)] = JSON.parse(all[k]); });
  if (q.plan === undefined || (q.rev !== rev && !q.force)) {
    // 只是來拿回覆，或另一台電腦存過更新的內容：把最新的給他，不寫入
    if (q.plan !== undefined) { out.ok = false; out.why = 'old'; }
    if (q.rev !== rev) out.plan = join_(all);
    return out;
  }
  var put = { rev: String(rev + 1), at: String(Date.now()) }, parts = cut_(q.plan), keep = {};
  put.parts = String(parts.length);
  parts.forEach(function (x, i) { put['plan_' + i] = x; });
  Object.keys(q.pages || {}).forEach(function (t) { if (isToken_(t)) put['p_' + t] = q.pages[t]; });
  box.setProperties(put);
  (q.keep || []).forEach(function (t) { keep[t] = true; });
  Object.keys(all).forEach(function (k) {      // 名單上已經沒有的人，連結和回覆一起刪掉
    var i = /^plan_(\d+)$/.exec(k);
    if (i ? Number(i[1]) >= parts.length : /^[pr]_/.test(k) && !keep[k.slice(2)]) { box.deleteProperty(k); delete out.replies[k.slice(2)]; }
  });
  out.rev = rev + 1; out.at = Number(put.at);
  return out;
}

/* 每一格最多放 9 KB，所以長的內容切開放 */
function cut_(s) {
  var out = [], i = 0;
  while (i < s.length) { var j = i + 2800; if (/[\uD800-\uDBFF]/.test(s.charAt(j - 1))) j--; out.push(s.slice(i, j)); i = j; }
  return out;
}
function join_(all) { var s = ''; for (var i = 0; i < Number(all.parts || 0); i++) s += all['plan_' + i]; return s; }
