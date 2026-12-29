const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(require('./where').src+'/engine.js','utf8');
const code=/<script id="engine">([\s\S]*?)<\/script>/.exec(src)?.[1]||src;
const E=vm.runInThisContext(code+';ENGINE');
let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;const ri=n=>Math.floor(rnd()*n);
function randomState(nm,np,nd,maxDay){
  const periods=Array.from({length:np},(_,i)=>({id:'p'+i,name:'n'+i,s:'08:00',e:'08:40',use:true}));
  const people=[{id:'me',name:'我',role:'個管教師',week:{},dates:{}}];
  const nt=1+ri(3);for(let i=0;i<nt;i++)people.push({id:'t'+i,name:'T'+i,role:'導師',week:{},dates:{}});
  people.push({id:'a',name:'A',role:'行政',week:{},dates:{}});
  const st={title:'',from:'2027-02-22',to:'2027-02-'+(21+nd),skip:{},maxDay,group:true,periods,people,meets:[],plan:{}};
  for(const p of people)for(let w=1;w<=5;w++)for(const q of periods){if(rnd()<.35)p.week[w+'|'+q.id]=1;}
  const slots=E.slotsOf(st);
  for(const p of people)for(const s of slots){if(rnd()<.05)p.dates[s.k]=rnd()<.5?'x':'o';}
  for(let i=0;i<nm;i++){const par={};for(const s of slots){const r=rnd();if(r<.18)par[s.k]='y';else if(r<.26)par[s.k]='m';else if(r<.4)par[s.k]='n';}
    st.meets.push({id:'m'+i,code:'S'+i,teacher:'t'+ri(nt),must:rnd()<.25?['a']:[],opt:[],parent:par,replied:rnd()<.95,away:rnd()<.05});}
  return st;
}
// 窮舉：最多幾場、最低代價（不含同導師排同天，因為那部分是微調）
function brute(A){
  const st=A.st,ms=st.meets;let best=[0,0];
  const cost=(m,k)=>(A.rows.get(m.id).feas.get(k)==='m'?1000:0)+A.byKey.get(k).di;
  const used=new Set(),load={};
  (function go(i,n,c){
    if(n+ms.length-i<best[0])return;
    if(i===ms.length){if(n>best[0]||(n===best[0]&&c<best[1]))best=[n,c];return;}
    for(const k of A.rows.get(ms[i].id).feas.keys()){const d=k.split('|')[0];if(used.has(k)||(load[d]||0)>=st.maxDay)continue;
      used.add(k);load[d]=(load[d]||0)+1;const l=4*(load[d]-1)**2;go(i+1,n+1,c+cost(ms[i],k)+l);used.delete(k);load[d]--;}
    go(i+1,n,c);
  })(0,0,0);
  return best;
}
const clone=o=>JSON.parse(JSON.stringify(o));
let stats={runs:0,stuck:0,open:0,ask:0,paper:0,fits:0,maxday:0};
for(let t=0;t<900;t++){
  const st=randomState(2+ri(5),2+ri(3),2+ri(4),1+ri(3));
  st.group=false;
  let A=E.analyse(st);const b=brute(A);
  const plan=E.solve(A);const n=Object.keys(plan).length;
  assert.strictEqual(n,b[0],'場數不是最多 #'+t);
  assert.strictEqual(E.maxCount(A),b[0]);
  const c=E.planCost(A,Object.fromEntries(Object.entries(plan).map(([i,a])=>[i,a.k])),{});
  assert.strictEqual(c,b[1],'代價不是最低 #'+t+' '+c+' vs '+b[1]);
  // 每一場都合法
  st.plan=plan;A=E.analyse(st);assert.strictEqual(E.problems(A).size,0);
  const load={};for(const a of Object.values(plan)){const d=a.k.split('|')[0];load[d]=(load[d]||0)+1;assert(load[d]<=st.maxDay);}
  // 建議是否正確：逐一套用看是否真的多一場，也檢查沒有漏掉
  const D=E.diagnose(A);assert.strictEqual(D.more,0);stats.runs++;
  assert.strictEqual(D.cards.length,st.meets.length-n);
  const gains=(fn)=>{const s2=clone(st);s2.plan={};fn(s2);return E.maxCount(E.analyse(s2))>n;};
  for(const card of D.cards){stats.stuck++;
    if(card.why==='wait')continue;
    for(const o of card.open){stats.open++;assert(gains(s=>{s.people.find(p=>p.id===o.p).dates[o.k]='o'}),'調開建議無效');}
    for(const o of card.paper){stats.paper++;assert(gains(s=>{const m=s.meets.find(m=>m.id===o.m);m.must=m.must.filter(p=>p!==o.p)}),'書面建議無效');}
    for(const a of card.ask)for(const x of a.list){stats.ask++;assert(gains(s=>{s.meets.find(m=>m.id===a.m).parent[x.k]='y'}),'再問家長建議無效');}
    if(card.maxDay){stats.maxday++;const s2=clone(st);s2.plan={};s2.maxDay++;assert(E.maxCount(E.analyse(s2))>n);}
  }
  const helps=(card,fn)=>{const z=clone(st);z.meets=z.meets.filter(m=>plan[m.id]||m.id===card.id);z.plan={};fn(z);return E.maxCount(E.analyse(z))===n+1;};
  const refill=(card,fn)=>{const z=clone(st);fn(z);const keep=Object.fromEntries(Object.entries(st.plan).map(([i,a])=>[i,a.k]));const q=E.solve(E.analyse(z),{keep,want:card.id});return q[card.id]&&Object.keys(plan).every(i=>q[i]);};
  for(const card of D.cards){if(card.why==='wait')continue;
    for(const o of card.open){const f=s=>{s.people.find(p=>p.id===o.p).dates[o.k]='o'};assert(helps(card,f),'對這位學生無效');assert(refill(card,f),'補排沒有排到這位，或擠掉別人');}
    for(const o of card.paper){const f=s=>{const m=s.meets.find(m=>m.id===o.m);m.must=m.must.filter(p=>p!==o.p)};assert(helps(card,f));assert(refill(card,f));}
    if(card.maxDay){const f=s=>{s.maxDay=card.maxDay};if(helps(card,f)){stats.capfor=(stats.capfor||0)+1;assert(refill(card,f));}else stats.capother=(stats.capother||0)+1;}
  }
  // 反向：任何「只差一位老師、家長說可以」且真的能多排的，都要有出現在某張卡片
  if(D.cards.length){
    const listed=new Set(D.cards.flatMap(c=>c.open.map(o=>o.m+o.p+o.k)));
    const asked=new Set(D.cards.flatMap(c=>c.ask.flatMap(a=>a.list.map(x=>a.m+x.k))));
    const waiting=new Set(D.cards.filter(c=>c.why==='wait').map(c=>c.id));
    for(const m of st.meets){const r=A.rows.get(m.id);for(const s of A.slots){const bl=r.block.get(s.k),says=E.parentSays(m,s.k);
      if(bl.length===1&&(says==='y'||says==='m')){const g=gains(z=>{z.people.find(p=>p.id===bl[0]).dates[s.k]='o'});
        // 同一格調開可能同時幫到別的學生，只檢查這位學生本身有列到
        const only=(()=>{const z=clone(st);z.plan={};const zm=z.meets.find(x=>x.id===m.id);z.people.push({...clone(z.people.find(p=>p.id===bl[0])),id:'zz'});const q=z.people.find(p=>p.id==='zz');q.dates[s.k]='o';if(bl[0]==='me')return null;zm.teacher=zm.teacher===bl[0]?'zz':zm.teacher;zm.must=zm.must.map(x=>x===bl[0]?'zz':x);return E.maxCount(E.analyse(z))>n;})();
        if(only&&!waiting.has(m.id))assert(listed.has(m.id+bl[0]+s.k),'漏掉調開建議');}
      if(!bl.length&&!r.feas.has(s.k)&&!waiting.has(m.id)){const g=gains(z=>{z.meets.find(x=>x.id===m.id).parent[s.k]='y'});if(g)assert(asked.has(m.id+s.k),'漏掉再問家長');}
    }}
  }
  // 固定幾場後重排：固定的不會動
  const ids=Object.keys(plan);if(ids.length>1){const s3=clone(st);s3.plan[ids[0]].pin=true;const k0=s3.plan[ids[0]].k;const p3=E.solve(E.analyse(s3));assert.strictEqual(p3[ids[0]].k,k0);assert(p3[ids[0]].pin);assert.strictEqual(Object.keys(p3).length,n);}
  // 先把幾場固定在不理想的時段再排：「取消固定」的建議要有效，且沒有漏掉
  {const s5=clone(st);s5.plan={};const B0=E.analyse(s5);const taken=new Set(),ld={};for(const m of s5.meets){if(rnd()<.5)continue;const f=[...B0.rows.get(m.id).feas.keys()].filter(k=>!taken.has(k)&&(ld[k.split('|')[0]]||0)<s5.maxDay);if(!f.length)continue;const k=f[ri(f.length)];taken.add(k);ld[k.split('|')[0]]=(ld[k.split('|')[0]]||0)+1;s5.plan[m.id]={k,pin:true};}
   const fx=o=>Object.fromEntries(Object.entries(o).filter(([,a])=>a.pin).map(([i,a])=>[i,a.k]));
   s5.plan=E.solve(B0);const now=E.maxCount(B0,{fixed:fx(s5.plan)});assert.strictEqual(Object.keys(s5.plan).length,now);
   const D5=E.diagnose(E.analyse(s5));const listed=new Set(D5.cards.flatMap(c=>c.unpin));
   for(const c of D5.cards)for(const u of c.unpin){stats.unpin=(stats.unpin||0)+1;const z=clone(s5);z.plan[u].pin=false;assert(E.maxCount(E.analyse(z),{fixed:fx(z.plan)})>now);const keep=Object.fromEntries(Object.entries(z.plan).map(([i,a])=>[i,a.k]));const q=E.solve(E.analyse(z),{keep,want:c.id});if(!(q[c.id]&&Object.keys(s5.plan).every(i=>q[i])))stats.unpinOther=(stats.unpinOther||0)+1;}
   for(const id of Object.keys(fx(s5.plan))){const z=clone(s5);z.plan[id].pin=false;if(E.maxCount(E.analyse(z),{fixed:fx(z.plan)})>now&&!listed.has(id))stats.unpinMissed=(stats.unpinMissed||0)+1;}}
  // 拿掉一場後要能判斷「排得進去」
  if(ids.length){const s4=clone(st);delete s4.plan[ids[0]];const D4=E.diagnose(E.analyse(s4));assert.strictEqual(D4.more,1);assert.strictEqual(D4.cards.filter(c=>c.why==='fits').length,1);stats.fits++;
    const p4=E.solve(E.analyse(s4),{keep:Object.fromEntries(Object.entries(s4.plan).map(([i,a])=>[i,a.k]))});assert.strictEqual(Object.keys(p4).length,n);}
}
console.log('隨機測試通過',stats);
// 含「同一位導師排同天」：不能讓場數變少，也不能超過上限
for(let t=0;t<300;t++){const st=randomState(6+ri(10),4+ri(4),5,1+ri(4));const A=E.analyse(st);const p=E.solve(A);assert.strictEqual(Object.keys(p).length,E.maxCount(A));st.plan=p;const B=E.analyse(st);assert.strictEqual(E.problems(B).size,0);const load={};for(const a of Object.values(p)){const d=a.k.split('|')[0];load[d]=(load[d]||0)+1;assert(load[d]<=st.maxDay);}}
console.log('同導師排同天測試通過');
// 回覆判讀
const R=(t,max,o)=>{const r=E.readReply(t,max,o);return [r.ok.join(),r.maybe.join(),r.no.join(),r.warn?1:0].join('|')};
const cases=[
 ['1、3、5',9,'1,3,5|||0'],['1 3 5',9,'1,3,5|||0'],['１，３，５',9,'1,3,5|||0'],['1.3.5',9,'1,3,5|||0'],['①③⑤',9,'1,3,5|||0'],
 ['1、3、5，勉強 7',9,'1,3,5|7||0'],['1、3、5，勉強7、8',9,'1,3,5|7,8||0'],['可以：1、3、5\n勉強可以：7、8',9,'1,3,5|7,8||0'],
 ['1、3可以，7勉強',9,'1,3|7||0'],['1 3 5 勉強 7',9,'1,3,5|7||0'],['1 3 5 (勉強7)',9,'1,3,5|7||0'],['1、3、5。勉強：2',9,'1,3,5|2||0'],
 ['謝謝老師，我 1、4 可以，6 應該勉強可以',12,'1,4|6||0'],['可以的是1和4，勉強的是6',12,'1,4|6||0'],
 ['1可以 3勉強 5',9,'1,5|3||1'],['都可以',4,'1,2,3,4|||0'],['都OK',3,'1,2,3|||0'],['都不方便',3,'||1,2,3|0'],['全部都不行，我週三下午才有空',3,'||1,2,3|0'],
 ['1-3',9,'1,2,3|||0'],['1到3、8',9,'1,2,3,8|||0'],['135',8,'1,3,5|||0'],['135',12,'|||1'],['1、15',12,'1|||1'],
 ['S12：2、4',9,'2,4|||0'],['除了2、5都可以',6,'1,3,4,6||2,5|0'],['其他都可以，2不行',5,'1,3,4,5||2|0'],['2不行，其他都可以',5,'1,3,4,5||2|0'],['1、3可以，其他不行',5,'1,3||2,4,5|0'],
 ['1/3/5',9,'1,3,5|||0'],['2/25 可以',9,'|||1'],['2/25早上10:30可以',9,'|||1'],['第6節可以',9,'|||1'],['週三早上可以',9,'|||1'],['好的謝謝',9,'|||1'],['',9,'|||0'],
 ['1,2,3不行',9,'||1,2,3|0'],['1 2 可以 3 不行',9,'1,2||3|0'],['2和4，謝謝',9,'2,4|||0'],['10、11',12,'10,11|||0'],['我可以的時段是 2、6、9，謝謝老師',12,'2,6,9|||0'],['勉強可以2',9,'|2||0'],
];
for(const [t,m,w] of cases)assert.strictEqual(R(t,m,{codes:['S12']}),w,JSON.stringify(t)+' → '+R(t,m,{codes:['S12']})+' 應為 '+w);
const T=[['都可以',5,'1,2,3,4,5|||0'],['2、5',6,'||2,5|0'],['不方便：2、5',6,'||2,5|0'],['2、5不行',6,'||2,5|0'],['2、5可以',6,'2,5|||0'],['都可以喔',5,'1,2,3,4,5|||0'],['3 那天要研習',6,'||3|0']];
for(const [t,m,w] of T)assert.strictEqual(R(t,m,{base:'no'}),w,'老師 '+JSON.stringify(t)+' → '+R(t,m,{base:'no'})+' 應為 '+w);
console.log('回覆判讀測試通過',cases.length+T.length);
