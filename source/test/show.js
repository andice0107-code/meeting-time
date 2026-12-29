const fs=require('fs'),vm=require('vm');
vm.runInThisContext(fs.readFileSync('src/engine.js','utf8')+';this.ENGINE=ENGINE');vm.runInThisContext(fs.readFileSync('src/demo.js','utf8')+';this.DEMO=DEMO');
const E=ENGINE,st=DEMO();const A=E.analyse(st);
console.log(E.daysOf(st).map(d=>d.md+d.wd+(d.off?'('+d.off+')':'')).join(' '),'slots',A.slots.length);
const P=Object.fromEntries(st.people.map(p=>[p.id,p.name]));
const free=p=>A.slots.filter(s=>E.isFree(p,s)).length;console.log(st.people.map(p=>p.name+free(p)).join(' '));
for(const m of st.meets){const r=A.rows.get(m.id);console.log(m.code,P[m.teacher],r.open.length,r.open.map(k=>k.slice(5)).join(' '));}
const plan=E.solve(A);st.plan=plan;const B=E.analyse(st);
const dn=Object.fromEntries(E.daysOf(st).map(d=>[d.key,d.md+d.wd]));const pn=Object.fromEntries(st.periods.map(p=>[p.id,p.name]));const lab=k=>dn[k.split('|')[0]]+pn[k.split('|')[1]];
console.log('排好',Object.keys(plan).length);
for(const m of st.meets){const a=plan[m.id];console.log(m.code,P[m.teacher],a?lab(a.k)+' '+B.rows.get(m.id).feas.get(a.k):'—', ' 可選',B.rows.get(m.id).feas.size);}
const D=E.diagnose(B);console.log(JSON.stringify(D.cards.map(c=>({id:c.id,why:c.why,group:c.group,slots:c.slots.map(lab),full:c.fullDays,open:c.open.map(o=>o.m+' '+P[o.p]+' '+lab(o.k)),paper:c.paper,ask:c.ask.map(a=>a.m+': '+a.list.map(x=>lab(x.k)).join('、')),maxDay:c.maxDay})),null,1));
// 依序一位一位敲：先到先選
let used=new Set(),load={},n=0;for(const m of st.meets){for(const [k,a] of B.rows.get(m.id).feas){const d=k.split('|')[0];if(!used.has(k)&&(load[d]||0)<st.maxDay){used.add(k);load[d]=(load[d]||0)+1;n++;break;}}}
console.log('依序敲',n);
