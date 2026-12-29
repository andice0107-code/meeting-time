/* ============================================================
   和收件箱（Google Apps Script）說話
   BOX.call(代號)  回傳一個函式：把要問的事送過去，拿回答案
   BOX.id(網址)    從貼上的網址找出收件箱代號
   連結長這樣：網站#個人代號，或 網站#個人代號.收件箱代號
   ============================================================ */
const BOX = (() => {
  const url = id => `https://script.google.com/macros/s/${id}/exec`;
  const wait = ms => new Promise(done => setTimeout(done, ms));

  const call = id => async q => {
    const body = JSON.stringify(q), short = q.do !== 'sync' && body.length < 6000;
    let last;
    for (let i = 0; i < 3; i++) {      // 網路不穩時自己再試兩次；最後一次換一種送法
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 30000);
      const opt = { credentials: 'omit', cache: 'no-store', signal: stop.signal };
      try {
        const r = await (i === 2 && short ? fetch(`${url(id)}?q=${encodeURIComponent(body)}`, opt) : fetch(url(id), { ...opt, method: 'POST', body }));
        const x = await r.json();
        if (x.ok || x.why !== 'error') return x;
        last = new Error(x.text);
      } catch (e) { last = e; } finally { clearTimeout(t); }
      if (i < 2) await wait(700 + i * 1500);
    }
    throw last;
  };

  const idOf = text => (/\/s\/([\w-]{20,})\/exec/.exec(text) || /^\s*(AKfyc[\w-]{20,})\s*$/.exec(text) || [])[1] || '';      // 只貼「部署作業 ID」也可以
  const read = hash => { const m = /^#?([a-z0-9]{12})(?:\.([\w-]{20,}))?$/.exec(hash.trim()); return m ? { token: m[1], id: m[2] || window.MEETING_BOX || '' } : null; };
  const link = (site, token, id) => `${site}#${token}${id === window.MEETING_BOX ? '' : `.${id}`}`;
  const code = n => { const abc = 'abcdefghjkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint32Array(n)); return [...r].map(x => abc[x % abc.length]).join(''); };
  return { call, id: idOf, read, link, code };
})();
