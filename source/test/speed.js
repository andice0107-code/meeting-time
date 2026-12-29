// 量速度：示範規模（15 位、兩週）和偏大的規模（30 位、八週）各要多久
const fs = require('fs'), vm = require('vm');
const src = n => fs.readFileSync(require('path').join(require('./where').src, `${n}.js`), 'utf8');
const box = {}; vm.createContext(box); vm.runInContext(src('engine') + '\n' + src('demo') + '\nthis.E=ENGINE;this.DEMO=DEMO;', box);
const { E, DEMO } = box, ms = f => { const t = process.hrtime.bigint(); const r = f(); return [Number(process.hrtime.bigint() - t) / 1e6, r]; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const report = (name, S) => {
  const [t1, A] = ms(() => E.analyse(S)); const [t2, plan] = ms(() => E.solve(A));
  S.plan = plan; const [t3, B] = ms(() => E.analyse(S)); const [t4, D] = ms(() => E.diagnose(B));
  const [t5] = ms(() => E.solve(E.analyse(S), { keep: Object.fromEntries(Object.entries(plan).map(([i, a]) => [i, a.k])) }));
  console.log(`${name}：學生 ${S.meets.length}、時段 ${A.slots.length}、排進 ${Object.keys(plan).length}、待處理 ${D.cards.length}｜排程 ${t2.toFixed(0)} 毫秒、每次畫面計算 ${(t3 + t4).toFixed(0)} 毫秒、補排 ${t5.toFixed(0)} 毫秒（分析 ${t1.toFixed(0)}）`);
};
report('示範資料', DEMO());
for (const [n, to, pick] of [[30, '2027-03-05', .03], [30, '2027-04-16', .02], [40, '2027-04-16', .006]]) {
  const S = DEMO(); S.to = to; S.meets = Array.from({ length: n }, (_, i) => ({ ...JSON.parse(JSON.stringify(S.meets[i % 15])), id: `x${i}`, code: `T${i}`, parent: {}, replied: true }));
  const A = E.analyse(S); for (const m of S.meets) for (const s of A.slots) if (rnd() < pick) m.parent[s.k] = rnd() < .2 ? 'm' : 'y';
  report('隨機資料', S);
}
