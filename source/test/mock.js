/* 測試用：在這台機器上扮演 Google Apps Script 和 GitHub Pages。
   收件程式用的是真正要貼給 Google 的那一份 server.gs，只把 Google 的服務換成假的。
   這台機器的瀏覽器不能把 https 指到自己，所以測試時整組改用 http，
   Google 的網域也換成 mock.test，其他都和正式的一樣。 */
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const HOSTS = ['script.mock.test', 'content.mock.test', 'andice0107.github.io'];

const asTest = html => html.split('https://script.google.com/macros/').join('http://script.mock.test/macros/').split('https://andice0107.github.io').join('http://andice0107.github.io');

function makeBox(key, code = fs.readFileSync(path.join(root, 'src/server.gs'), 'utf8')) {
  const data = new Map(), log = { writes: 0, biggest: 0, locked: 0 };
  const put = (k, v) => {
    v = String(v); const n = Buffer.byteLength(v); log.writes++; log.biggest = Math.max(log.biggest, n);
    if (n > 9 * 1024) throw new Error('Argument too large: value');
    data.set(k, v);
    if ([...data].reduce((s, [a, b]) => s + a.length + Buffer.byteLength(b), 0) > 500 * 1024) throw new Error('You have exceeded the property storage quota.');
  };
  const store = {
    getProperty: k => data.has(k) ? data.get(k) : null, setProperty: put, getProperties: () => Object.fromEntries(data),
    setProperties: o => Object.entries(o).forEach(([k, v]) => put(k, v)), deleteProperty: k => data.delete(k), getKeys: () => [...data.keys()]
  };
  const out = s => ({ s, type: 'text/plain', setMimeType(t) { this.type = t; return this; }, getContent() { return this.s; } });
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => store },
    LockService: { getScriptLock: () => ({ waitLock() { log.locked++; }, releaseLock() { log.locked--; } }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: out }
  });
  vm.runInContext(key ? code.replace(/^var KEY = .*$/m, `var KEY = ${JSON.stringify(key)};`) : code, ctx);      // 沒給密碼＝照貼上去的那一份
  const ask = q => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(q) } }).getContent());
  return { data, log, ctx, ask };
}

function serve({ boxes, site = path.join(root, 'site'), port = 0 }) {
  const state = { fail: {}, dropPost: false, delay: 0, calls: [], priv: new Set() }, echo = new Map(); let n = 0;
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://${req.headers.host}`), host = req.headers.host.split(':')[0]; let body = '';
    req.on('data', x => { body += x; });
    req.on('end', () => setTimeout(() => {
      if (host === 'script.mock.test') {
        const id = (/^\/macros\/s\/([\w-]+)\/exec$/.exec(u.pathname) || [])[1], box = boxes[id];
        if (req.method === 'OPTIONS') { res.writeHead(405); return res.end(); }      // 真的 Apps Script 也不回答預檢
        if (state.priv.has(id)) { res.writeHead(302, { Location: 'http://login.mock.test/ServiceLogin' }); return res.end(); }
        if (!box) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end('<html>找不到</html>'); }
        if (state.fail[id] > 0 || (state.dropPost && req.method === 'POST')) { if (state.fail[id]) state.fail[id]--; return req.socket.destroy(); }
        state.calls.push({ id, method: req.method, type: req.headers['content-type'], cookie: req.headers.cookie, origin: req.headers.origin, body: body || u.searchParams.get('q') });
        const o = req.method === 'POST' ? box.ctx.doPost({ postData: { contents: body } }) : box.ctx.doGet({ parameter: Object.fromEntries(u.searchParams) });
        echo.set(String(++n), o);
        res.writeHead(302, { ...cors, Location: `http://content.mock.test/macros/echo?user_content_key=${n}` }); return res.end();
      }
      if (host === 'content.mock.test') {
        const o = echo.get(u.searchParams.get('user_content_key'));
        if (req.method !== 'GET' || !o) { res.writeHead(405, { Allow: 'HEAD, GET' }); return res.end(); }
        res.writeHead(200, { ...cors, 'Content-Type': `${o.type}; charset=utf-8` }); return res.end(o.getContent());
      }
      let f = path.join(site, decodeURIComponent(u.pathname).replace(/^\/meeting-time/, '')); if (f.endsWith('/')) f += 'index.html';
      if (!u.pathname.startsWith('/meeting-time/') || !fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
      res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(f.endsWith('.html') ? asTest(fs.readFileSync(f, 'utf8')) : fs.readFileSync(f));
    }, state.delay));
  });
  return new Promise(ok => server.listen(port, '127.0.0.1', () => ok({ state, server, port: server.address().port, args: ['--no-proxy-server', '--unsafely-treat-insecure-origin-as-secure=http://andice0107.github.io', `--host-resolver-rules=${HOSTS.map(h => `MAP ${h} 127.0.0.1:${server.address().port}`).join(', ')}`] })));
}
module.exports = { makeBox, serve, asTest };
