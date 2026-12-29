// 查證：改完欄位直接按別的按鈕、按 Tab、用鍵盤打日期時，畫面會不會漏掉動作
const { chromium } = require('playwright');
const FILE = 'file:///home/user/iep/IEP會議排程小幫手_示範版.html', KEY = 'iep-meeting-scheduler-v1';
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 }, locale: 'zh-TW' });
  const st = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)).S, KEY);
  const at = p => p.evaluate(() => document.activeElement.dataset.f || document.activeElement.tagName);
  const open = async () => { const p = await c.newPage(); p.setDefaultTimeout(3000); await p.goto(FILE); await p.click('[data-tab=list]'); return p; };
  let p = await open();
  await p.click('[data-in=place]'); await p.keyboard.type('二樓'); await p.click('[data-do=meet][data-m=""]');
  console.log('改地點後直接按新增學生，對話框有開？', await p.evaluate(() => document.querySelector('#dlg').open));
  p = await open();
  await p.click('[data-in=place]'); await p.keyboard.type('二樓'); await p.click('[data-tab=staff]');
  console.log('改地點後直接按老師時間，有換頁？', await p.getAttribute('[data-tab=staff]', 'aria-current'));
  p = await open();
  await p.click('[data-in=place]'); await p.keyboard.type('二樓'); await p.click('[data-in=title]'); await p.keyboard.type('甲');
  console.log('改地點後直接點會議名稱打字，焦點在', await at(p), '欄位內容', await p.inputValue('[data-in=title]'));
  p = await open();
  await p.click('[data-in=title]'); await p.keyboard.type('乙'); await p.keyboard.press('Tab');
  console.log('改會議名稱後按 Tab，焦點在', await at(p));
  p = await open();
  await p.focus('[data-in=replyBy]'); await p.keyboard.type('20270218');
  console.log('鍵盤打 2027/02/18，欄位是', await p.inputValue('[data-in=replyBy]'), '焦點', await at(p));
  await p.keyboard.press('Tab'); console.log('存下來的是', (await st(p)).replyBy);
  p = await open();
  await p.click('[data-tab=parents]'); await p.click('[data-f=m-m9]'); await p.click('#reply'); await p.keyboard.type('1、3'); await p.click('[data-f="s-2027-02-22|p6"]');
  console.log('打了回覆還沒填入就點格子，回覆欄剩下', JSON.stringify(await p.inputValue('#reply')));
  await b.close();
})();
