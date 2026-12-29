/* 連結打開後：看網址裡的代號，去收件箱拿這個人的內容 */
{
  const app = document.getElementById('app');
  const go = () => {
    const x = BOX.read(location.hash);
    if (!x || !x.id) {
      app.innerHTML = '<div class="fill"><div class="intro only"><h1>這裡是填寫會議時間的網頁</h1><p>請用老師傳給您的完整連結打開。如果連結分成兩行，要整段一起複製。</p></div></div>';
      return;
    }
    const page = FILL(app, { token: x.token, call: BOX.call(x.id) });
    addEventListener('beforeunload', e => { if (page.unsent()) { e.preventDefault(); e.returnValue = ''; } });      // 選了還沒送出就要關掉時提醒
  };
  addEventListener('hashchange', () => location.reload());
  go();
}
