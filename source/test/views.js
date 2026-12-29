// 同時拍多種螢幕大小、多個狀態，只拍看得到的範圍；並檢查有沒有橫向超出、字太小
const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch({ignoreDefaultArgs:['--hide-scrollbars'],args:['--lang=zh-TW'],env:{...process.env,LANG:'C.UTF-8',LC_ALL:'C.UTF-8',LANGUAGE:'zh_TW'}});const sizes=(process.argv[2]||'1366x660,1920x940,820x1100,390x780').split(',').map(x=>x.split('x').map(Number));
 await Promise.all(sizes.map(async([w,h])=>{
  const c=await b.newContext({viewport:{width:w,height:h},locale:'zh-TW',timezoneId:'Asia/Taipei',reducedMotion:'reduce'});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file:///home/user/iep/IEP會議排程小幫手.html');
  const shot=async n=>{await p.evaluate(()=>document.querySelector('#toast').classList.remove('show'));await p.waitForTimeout(60);await p.screenshot({path:`/tmp/v_${w}_${n}.png`});
    const o=await p.evaluate(()=>{const small=new Set();for(const e of document.querySelectorAll('body *')){if(!e.childNodes.length||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;const r=e.getBoundingClientRect();if(!r.width)continue;const f=parseFloat(getComputedStyle(e).fontSize);if(f<14)small.add(e.className+'/'+e.tagName+' '+f.toFixed(1));}
      const clip=[];for(const e of document.querySelectorAll('button,.tag,.cell,th,td')){if(e.scrollWidth>e.clientWidth+1&&e.clientWidth)clip.push((e.className||e.tagName)+':'+e.textContent.trim().slice(0,12)+' '+e.scrollWidth+'>'+e.clientWidth);}
      return {over:document.documentElement.scrollWidth-document.documentElement.clientWidth,small:[...small].slice(0,6),clip:clip.slice(0,6)}});
    if(o.over>0||o.small.length||o.clip.length)errs.push(n+' '+JSON.stringify(o));};
  await shot('start');await p.click('[data-do=run]');await shot('run');await p.click('.tag[data-m=m12]');await shot('pick');await p.click('[data-do=unpick]');
  await p.click('[data-do=fix][data-t=open]');await shot('fixed');
  await p.click('[data-tab=list]');await shot('list');await p.click('[data-do=meet][data-m=m6]');await shot('dlgmeet');await p.keyboard.press('Escape');await p.click('[data-do=periods]');await shot('dlgper');await p.keyboard.press('Escape');
  await p.click('[data-tab=staff]');await shot('staffall');await p.click('[data-f=p-me]');await shot('staffme');await p.click('[data-f=p-t6]');await shot('staffdates');
  await p.click('[data-tab=parents]');await shot('parentsall');await p.click('.over [data-do=see] >> nth=8');await p.waitForSelector('#see .slot');await shot('see');await p.click('[data-eye]');await p.click('[data-f=m-m11]');await shot('parents');await p.click('[data-do=files]');await shot('files');await p.click('[data-file=setup]');await shot('setup');await p.keyboard.press('Escape');
  await p.click('[data-tab=notify]');await shot('notify');
  console.log(w+'x'+h,errs.length?errs:'沒有超出、沒有過小的字');await c.close();
 }));
 await b.close();
})();
