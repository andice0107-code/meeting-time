const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch();const file='file:///home/user/iep/IEP會議排程小幫手_示範版.html';
 const sizes=(process.argv[2]||'1366x768,1920x1080').split(',').map(x=>x.split('x').map(Number));
 for(const [w,h] of sizes){
  const c=await b.newContext({viewport:{width:w,height:h},locale:'zh-TW',timezoneId:'Asia/Taipei'});const p=await c.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto(file);await p.waitForTimeout(200);
  await p.screenshot({path:`/tmp/s_${w}_1start.png`});
  await p.click('[data-do=run]');await p.waitForTimeout(1300);
  await p.screenshot({path:`/tmp/s_${w}_2run.png`,fullPage:true});
  await p.click('.tag[data-m=m3]');await p.waitForTimeout(200);
  await p.screenshot({path:`/tmp/s_${w}_3pick.png`,fullPage:true});
  for(const t of ['list','staff','parents','notify']){await p.click(`[data-tab=${t}]`);await p.waitForTimeout(150);await p.screenshot({path:`/tmp/s_${w}_4${t}.png`,fullPage:true});
   const o=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth}));if(o.sw>o.cw)errs.push(t+' 橫向超出 '+o.sw+'>'+o.cw);}
  console.log(w,h,errs.length?errs:'無錯誤');await c.close();
 }
 await b.close();
})();
