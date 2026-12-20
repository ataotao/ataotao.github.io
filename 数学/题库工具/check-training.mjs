#!/usr/bin/env node
// 数学闪练卡 · 题生成器 + 今日题单自检
//
// 用法：node 数学/题库工具/check-training.mjs [每类题数]
// 期望：末尾打印「✓ 全部通过」，退出码 0。
//
// 它从 数学/数学闪练卡.html 里抽出 <script id="core">（纯逻辑层，不碰 DOM），
// 在 node 里跑：
//   A. MT.selfTest：每个生成器各出 N 题，断言
//      ① 题干里没有 undefined/NaN；② 答案都是有限数、选项下标不越界；
//      ③ 正确解必须判对；④ 把答案 +1 之后必须判错。
//   B. 今日任务规则（planForDay / dailyQueue）：断言
//      ① 同一天两次：seed 相同、题单逐字相同（一天一套、可复现）；
//      ② 7 天 seed 互不相同；③ 题量 6/8/3；④ 同一套题干不重复；
//      ⑤ 题型与 plan 一致；⑥ 覆盖优先：没练过的题型必须先上（2026-12-08 起，
//         取代「8 天轮换」——一周练一次的人轮换等于每次都在同一批题型里打转）；
//      ⑦ 弱项覆盖：有可顶的类时该类 2 题、顶掉练得最多的那一类（仍 8 题 7 类）；
//         除弱项外全是没练过的则保持 8 类各 1，不砍新题型。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '数学', '数学闪练卡.html');
const N = Number(process.argv[2]) || 200;

const html = readFileSync(FILE, 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) {
  console.error('✗ 找不到 <script id="core">，文件结构被改坏了？');
  process.exit(1);
}

const ctx = { console };
vm.createContext(ctx);
try {
  new vm.Script(m[1], { filename: '数学闪练卡.core.js' });
  vm.runInContext(m[1], ctx);
} catch (e) {
  console.error('✗ 核心脚本语法/运行错误：' + e.message);
  process.exit(1);
}

const MT = ctx.MT;
if (!MT || typeof MT.selfTest !== 'function') {
  console.error('✗ 没有拿到 MT.selfTest');
  process.exit(1);
}
if (typeof MT.planForDay !== 'function' || typeof MT.dailyQueue !== 'function') {
  console.error('✗ 没有拿到 MT.planForDay / MT.dailyQueue');
  process.exit(1);
}

/* ---------- pools 模式：重扫题库容量，和 core 里 POOLS 表逐项比对 ---------- */
function runPools() {
  const SCAN = 3000;
  const fails = [];
  let fixedKinds = 0, fixedTotal = 0, skelTotal = 0, openKinds = 0;
  MT.modules.forEach((m) => {
    const kinds = m.kinds
      ? m.kinds.map((k) => ({ id: k.id, name: k.name }))
      : Array.from(new Set(m.items.map((it) => it.kind || it.id))).map((id) => ({ id, name: id }));
    kinds.forEach((k) => {
      const seen = new Set(), seenSkel = new Set();
      for (let s = 1; s <= SCAN; s++) {
        let q;
        try { q = MT.gen(m.id, k.id, s * 7919 + 13); } catch (e) { continue; }
        if (q && q.prompt) { seen.add(MT.sigOf(q)); seenSkel.add(MT.skelOf(q)); }
      }
      const want = MT.kindPool(m.id, k.id), got = seen.size;
      const wantSkel = MT.kindSkel(m.id, k.id);
      if (want === -1) {
        if (got < 100) fails.push(`${m.id}.${k.id} 表里标 ∞，实测只 ${got} 道（应改成固定数）`);
        if (wantSkel !== -1) fails.push(`${m.id}.${k.id} 题干标为不限（-1），SKELS 应是 -1，实际 ${wantSkel}`);
        openKinds++;
        return;
      }
      if (!want) { fails.push(`${m.id}.${k.id} 没有登记容量（实测 ${got}）`); return; }
      if (want !== got) fails.push(`${m.id}.${k.id} POOLS 表里 ${want}，实测 ${got}`);
      /* 页面「练未覆盖」走的是 core 的 enumerateKind，它枚举出的条数必须与 POOLS 相等：
         少了 → 覆盖 a/b 永远到不了 100%，且未覆盖题抽完一遍就提前收尾；多了 → 会出「没登记的题」。 */
      const enumN = MT.enumerateKind(m.id, k.id).length;
      if (enumN !== want) fails.push(`${m.id}.${k.id} 运行时只枚举到 ${enumN} 道，POOLS 是 ${want}`);
      /* 覆盖率分母是情境数：SKELS 错了「情境 a/b」就会说谎 */
      if (wantSkel !== seenSkel.size) fails.push(`${m.id}.${k.id} SKELS 表里 ${wantSkel} 个情境，实测 ${seenSkel.size}`);
      const enumSkel = new Set(MT.enumerateKind(m.id, k.id).map((it) => it.skel)).size;
      if (enumSkel !== wantSkel) fails.push(`${m.id}.${k.id} 运行时只枚举到 ${enumSkel} 个情境，SKELS 是 ${wantSkel}`);
      fixedKinds++; fixedTotal += got; skelTotal += seenSkel.size;
    });
  });
  console.log(`扫描：${MT.modules.length} 模块 · ${fixedKinds + openKinds} 类题型 · 每类 ${SCAN} 个 seed`);
  console.log(`固定池 ${fixedKinds} 类 / ${fixedTotal} 条题干 / ${skelTotal} 个情境；不设上限 ${openKinds} 类`);
  if (fails.length) {
    console.error('✗ 容量表漂移 ' + fails.length + ' 处（按实测数字改 core 里的 POOLS）：');
    fails.slice(0, 40).forEach((f) => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('✓ 容量表与实测一致');
}

if (process.argv.includes('pools')) { runPools(); process.exit(0); }

/* ---------- A. 生成器 / 判分 ---------- */
const t0 = Date.now();
const r = MT.selfTest(N);
const mods = MT.modules.map((x) => x.id + '(' + (x.kinds ? x.kinds.length + ' 类' : x.items.length + ' 题') + ')').join(' / ');

console.log('模块：' + mods);
console.log('题量：' + r.count + ' 题，用时 ' + (Date.now() - t0) + ' ms');
if (r.fails.length) {
  console.error('✗ ' + r.fails.length + ' 处失败：');
  r.fails.slice(0, 20).forEach((f) => console.error('  - ' + f));
  process.exit(1);
}

/* ---------- B. 今日任务规则 ---------- */
function dayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
const days = [];
for (let i = 0; i < 7; i++) {
  const d = new Date(2026, 10, 13 + i); // 2026-11-13 起连续 7 天
  days.push(dayKey(d));
}
const pf = [];
const plans = days.map((k) => MT.planForDay(k, null));

// ① 同一天可复现
const p1 = MT.planForDay(days[0], null);
const p2 = MT.planForDay(days[0], null);
if (p1.seed !== p2.seed) pf.push('同一天 seed 不一致');
['drill', 'write', 'entry'].forEach((mod) => {
  const a = MT.dailyQueue(mod, p1).map((q) => q.prompt).join('|');
  const b = MT.dailyQueue(mod, p2).map((q) => q.prompt).join('|');
  if (a !== b) pf.push('同一天 ' + mod + ' 题单不一致');
});

// ② 7 天 seed 互不相同
if (new Set(plans.map((p) => p.seed)).size !== 7) pf.push('7 天 seed 有重复');

// ③④⑤ 题量 / 去重 / 题型
let qTotal = 0;
for (let i = 0; i < days.length; i++) {
  const k = days[i], p = plans[i];
  const want = { drill: 6, write: 8, entry: 3 };
  Object.keys(want).forEach((mod) => {
    const qs = MT.dailyQueue(mod, p);
    qTotal += qs.length;
    if (qs.length !== want[mod]) pf.push(k + ' ' + mod + ' 题量 ' + qs.length + '≠' + want[mod]);
    if (new Set(qs.map((q) => q.prompt + '|' + JSON.stringify(q.fields))).size !== qs.length) pf.push(k + ' ' + mod + ' 题干重复');
    qs.forEach((q, j) => {
      if (!q.prompt || /undefined|NaN/.test(q.prompt)) pf.push(k + ' ' + mod + '#' + j + ' 题干异常');
      if (mod !== 'entry' && q.kind !== p[mod].kinds[j]) pf.push(k + ' ' + mod + '#' + j + ' 题型不符（' + q.kind + '≠' + p[mod].kinds[j] + '）');
    });
  });
  // 基础快练：热身 2 类（因式分解 / 解方程）各 1 题 + 覆盖最少的 4 类各 1 题 → 6 题必须 6 类
  const dk = p.drill.kinds;
  if (dk[0] !== 'factor' || dk[1] !== 'eq') pf.push(k + ' 基础快练前两题不是因式分解 / 解方程热身：' + dk.join(','));
  if (new Set(dk).size !== 6) pf.push(k + ' 基础快练不是 6 类题型：' + dk.join(','));
  // 写解析式：无弱项时 8 类各 1 题（一天把写解析式整个过一遍），且第一题是顶点式（先易后难）
  if (new Set(p.write.kinds).size !== 8) pf.push(k + ' 写解析式没覆盖全部 8 类：' + p.write.kinds.join(','));
  if (p.write.kinds[0] !== 'vertex') pf.push(k + ' 写解析式第一题不是顶点式（难度序被打乱）');
  // 大题前两步：按覆盖优先选 3 个得分点，且队列顺序与 plan 一致
  const eqs = MT.dailyQueue('entry', p);
  if (p.entry.ids.length !== 3 || new Set(p.entry.ids).size !== 3) pf.push(k + ' 大题前两步不是 3 个不同得分点');
  eqs.forEach((q, j) => { if (q.kind !== p.entry.ids[j]) pf.push(k + ' 大题前两步#' + j + ' 得分点不符'); });
}

// ⑥ 覆盖优先：没练过的题型必须先上（原来这里是「8 天轮换」，一周练一次等于打转，已废弃）
const DRILL_REST = MT.moduleById('drill').kinds.map((k) => k.id).filter((id) => id !== 'factor' && id !== 'eq');
const never = DRILL_REST.slice(0, 4);
const hNever = { done: {}, last: {} };
DRILL_REST.forEach((id) => { if (never.indexOf(id) < 0) hNever.done['drill.' + id] = 5; });
const pNever = MT.planForDay(days[0], null, hNever);
never.forEach((id) => { if (pNever.drill.kinds.indexOf(id) < 0) pf.push('覆盖优先：一次没练的 ' + id + ' 没进今日题单'); });
if (new Set(pNever.drill.kinds).size !== 6) pf.push('覆盖优先：题单里出现重复题型');
// 练得少优先于练得多：1 道 vs 0 道，两个都要进
const hFew = { done: {}, last: {} };
DRILL_REST.forEach((id) => { hFew.done['drill.' + id] = 9; });
hFew.done['drill.' + never[0]] = 0;
hFew.done['drill.' + never[1]] = 1;
const pFew = MT.planForDay(days[0], null, hFew);
[never[0], never[1]].forEach((id) => {
  if (pFew.drill.kinds.indexOf(id) < 0) pf.push('覆盖优先：练得最少的 ' + id + ' 没进今日题单');
});
// 覆盖度一样时，最久没练的优先（last 越小越靠前）
const five = DRILL_REST.slice(0, 5);
const hOld = { done: {}, last: {} };
DRILL_REST.forEach((id) => { hOld.done['drill.' + id] = 3; });
five.forEach((id, i) => { hOld.done['drill.' + id] = 0; hOld.last['drill.' + id] = 1000 + i; });
const pOld = MT.planForDay(days[0], null, hOld);
five.slice(0, 4).forEach((id) => {
  if (pOld.drill.kinds.indexOf(id) < 0) pf.push('覆盖优先：最久没练的 ' + id + ' 没进今日题单');
});
if (pOld.drill.kinds.indexOf(five[4]) >= 0) pf.push('覆盖优先：选了最新练的那一类（最久没练排序没生效）');
// 同一天 + 同一份历史 → 同一套（「一天一套」不能被覆盖度打乱）
if (JSON.stringify(MT.planForDay(days[0], null, hNever)) !== JSON.stringify(pNever)) pf.push('覆盖优先：同一天同一份历史算出两套题单');
// 空历史时不同日期不能天天同一批（种子打散要生效）
const sets = new Set(plans.map((p) => p.drill.kinds.join(',')));
if (sets.size < 5) pf.push('空历史下 7 天基础快练只有 ' + sets.size + ' 种组合，日期种子没打散');

// ⑦ 弱项覆盖：有「真练过的类」可顶时才给弱项加 1 题（8 题 7 类）；
//    除弱项外全是没练过的，就保持 8 类各 1 —— 不为加题砍掉一个全新题型。
const pw = MT.planForDay(days[0], 'profit');   // 无历史：其它类都是 0 覆盖
if (pw.main !== 'profit') pf.push('弱项覆盖：主力没换成 profit');
if (!pw.weak) pf.push('弱项覆盖：weak 标记没置位');
if (pw.write.kinds.length !== 8) pf.push('弱项覆盖：写解析式不是 8 题');
if (new Set(pw.write.kinds).size !== 8) pf.push('弱项覆盖：没有可顶的类时不该砍掉新题型（应仍是 8 类）');
if (pw.write.kinds.filter((x) => x === 'profit').length !== 1) pf.push('弱项覆盖：没有可顶的类时不该给弱项加题');
const hW = { done: {}, last: {} };
hW.done['write.segment'] = 30;
hW.done['write.profit'] = 2;
const pw2 = MT.planForDay(days[0], 'profit', hW);
if (pw2.write.kinds.filter((x) => x === 'profit').length !== 2) pf.push('弱项覆盖：profit 不是 2 题');
if (pw2.write.kinds.length !== 8) pf.push('弱项覆盖：加题后写解析式不是 8 题');
if (new Set(pw2.write.kinds).size !== 7) pf.push('弱项覆盖：加题后应覆盖 7 类');
if (pw2.write.kinds.indexOf('segment') >= 0) pf.push('弱项覆盖：没顶掉练得最多的 segment');
const noWeak = MT.planForDay(days[0], null);
if (noWeak.weak) pf.push('无错题时 weak 标记不该置位');

console.log('今日题单：' + days.length + ' 天 × ' + (qTotal / days.length) + ' 题（基础快练 ' + plans[0].drill.kinds.join(',') +
  ' / 写解析式 ' + plans[0].write.kinds.join(',') + '）');
if (pf.length) {
  console.error('✗ 今日题单 ' + pf.length + ' 处失败：');
  pf.slice(0, 20).forEach((f) => console.error('  - ' + f));
  process.exit(1);
}

/* ---------- C. 系数位只写一个「−」= −1 ----------
   2026-11-26 截图场景：顶点式 y = □(x − □)² + □，孩子按课本写法只敲了一个「−」（y = −(x − 3)²），
   被判错。模板里系数空紧挨着 x / x² / (x，省掉 1 是整个数学习惯，必须按 −1 判；
   反过来 h、k、常数项那些空位省掉数字就没意义，单写「−」仍要判错。 */
const cf = [];
const sample = [];
MT.modules.forEach((m) => {
  if (m.items) { m.items.forEach((it) => { try { sample.push(MT.gen(m.id, it.id, 1)); } catch (e) {} }); return; }
  (m.kinds || []).forEach((k) => {
    for (let s = 1; s <= 40; s++) {
      try { const q = MT.gen(m.id, k.id, s * 31 + 7); if (q) sample.push(q); } catch (e) {}
    }
  });
});
let coefSlots = 0, otherSlots = 0, minusOneCases = 0;
sample.forEach((q) => {
  const tag = (q.id || '') + ' ' + String(q.prompt || '').slice(0, 24);
  (q.fields || []).forEach((f, fi) => {
    if (f.type !== 'expr') return;
    /* 判分前的原始输入一律走 fieldVals：表格里「你填的是 −」就是从这里出去的 */
    f.ans.forEach((w, j) => {
      const isCoef = MT.isCoefSlot(f, j);
      ['-', '−', '－'].forEach((ch) => {
        const v = MT.slotVal(f, j, ch);
        if (isCoef) {
          if (v !== -1) cf.push(tag + ' 第 ' + (j + 1) + ' 空是系数位，「' + ch + '」判成 ' + v + '（应为 −1）');
        } else if (!Number.isNaN(v)) {
          cf.push(tag + ' 第 ' + (j + 1) + ' 空不是系数位，却把「' + ch + '」当成了数 ' + v);
        }
      });
      if (isCoef) coefSlots++; else otherSlots++;
      /* 整题：系数确实是 −1 时，只写「−」其余照答案填，必须全对（截图那道题就是这一种） */
      if (w === -1 && isCoef) {
        minusOneCases++;
        const vals = q.fields.map((ff, vi) => (ff.type === 'choice' ? ff.ans
          : MT.fieldVals(ff, vi === fi ? ff.ans.map((x, xi) => (xi === j ? '−' : String(x))) : ff.ans)));
        if (!MT.judge(q, vals).ok) cf.push(tag + ' 系数 −1 只写「−」被判错');
      }
    });
  });
});
if (!coefSlots || !otherSlots) cf.push('系数位/非系数位的样本都没扫到（模板或生成器被改坏了）');
if (!minusOneCases) cf.push('没抽到 a = −1 的题，截图场景没被覆盖');
if (cf.length) {
  console.error('✗ 系数位判分 ' + cf.length + ' 处失败：');
  cf.slice(0, 20).forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('系数位：' + coefSlots + ' 个空（「−」按 −1 判）· 其它空位 ' + otherSlots + ' 个 · a = −1 整题 ' + minusOneCases + ' 例');

/* ---------- D. 出题语义回归（2026-12-20 审题修复） ----------
   每条断言都对应一个真实出过的缺陷；selfTest 只查「有答案、能判分」，查不出
   双答案、退化图形、题干指向不存在的图、比号写法判错。 */
const sf = [];
const genDrill = (kind, n) => {
  const out = [];
  for (let s = 1; s <= n; s++) {
    try { const q = MT.gen('drill', kind, s * 7919 + 13); if (q) out.push(q); } catch (e) {}
  }
  return out;
};
const drillKinds = MT.moduleById('drill').kinds;
/* D1 圆中相似：不出现 45°（等腰直角 △CAD≌△CBD 双答案）；第 2 空问「一定」 */
genDrill('simcircle', 600).forEach((q) => {
  if (/∠\w+ = 45°/.test(q.prompt)) sf.push('simcircle 仍出 45°（等腰直角会双答案）：' + q.prompt.slice(0, 50));
  if (!/一定/.test(q.fields[1].label || '')) sf.push('simcircle 第 2 空没写「一定」：' + q.fields[1].label);
});
/* D2 认模型：三垂直不出 45°（四个等角选项全真）；旋转型不出 60°（退化）/30°（顺时针干扰为真） */
let sawK = false;
genDrill('simmodel', 600).forEach((q) => {
  if (/∠BAC = 90°/.test(q.prompt)) sawK = true;
  if (/CD ⊥ AB 于 D/.test(q.prompt)) sf.push('simmodel 三垂直仍是斜边上的高（双垂直）图，不是一线三垂直：' + q.prompt.slice(0, 46));
  if (/∠BAC = 90°/.test(q.prompt) && /= 45°/.test(q.prompt)) sf.push('simmodel 三垂直仍出 45°：' + q.prompt.slice(0, 50));
  if (/旋转得到/.test(q.prompt) && /= (30|60)°/.test(q.prompt)) sf.push('simmodel 旋转型仍出 30°/60°：' + q.prompt.slice(0, 50));
  if (/在图里/.test(q.prompt)) sf.push('simmodel 仍喊「在图里」但无 fig：' + q.prompt.slice(0, 40));
  if (q.fields[1].options.indexOf('∠A = ∠A（公共角，X 型没有）') >= 0) sf.push('simmodel X 型仍有恒真干扰项 ∠A = ∠A');
  if (!/一定/.test(q.fields[1].label || '')) sf.push('simmodel 第 2 空没写「一定」：' + q.fields[1].label);
});
if (!sawK) sf.push('simmodel 没扫到一线三垂直模型题');
/* D3 12-19 相似计算题：题干不能再写「如图」（生成器不给 fig） */
['simperim', 'simareaX'].forEach((kind) => {
  genDrill(kind, 200).forEach((q) => {
    if (/如图/.test(q.prompt)) sf.push(kind + ' 仍写「如图」但无 fig：' + q.prompt.slice(0, 40));
  });
});
/* D3b 全量护栏：任何基础快练题提到图，就必须带 fig */
drillKinds.forEach((k) => {
  for (let s = 1; s <= 60; s++) {
    const q = MT.gen('drill', k.id, s * 7919 + 13);
    if (q && /如图|在图里/.test(q.prompt) && !q.fig) { sf.push(k.id + ' 题干提到图但没 fig：' + q.prompt.slice(0, 40)); break; }
  }
});
/* D4 勾股辨析（求 AB）不能再引用未定义的点 D；比例式提示别自相矛盾 */
genDrill('simsolve', 600).forEach((q) => {
  if (/求 AB 的第一步/.test(q.prompt)) {
    const all = q.fields.map((f) => (f.options || []).join('')).join('');
    if (/D/.test(all)) sf.push('simsolve 求 AB 题选项引用了未定义的点 D：' + all);
  }
  if (/别把 EC 和 AE 配到同一个比里/.test(q.tip || '')) sf.push('simsolve 比例式提示仍自相矛盾：' + q.tip);
});
/* D5 比号写法：3:4 / 3：4 / 3∶4 也要判对（simcorr 相似比标签用的就是冒号） */
[['3:4', 0.75], ['3：4', 0.75], ['3∶4', 0.75], ['3/4', 0.75], ['3／4', 0.75], ['0.75', 0.75], ['2:3', 2 / 3]].forEach(([raw, want]) => {
  const got = MT.fieldVals({ type: 'num' }, raw);
  if (!(Math.abs(got - want) < 1e-9)) sf.push('冒号比写法 ' + raw + ' 判成 ' + got + '（应为 ' + want + '）');
});
/* D6 simcorr：不再断言「字母没按顺序写」（恒等排列时字母正好按顺序）；标签提示写分数 */
genDrill('simcorr', 400).forEach((q) => {
  if (/字母没按顺序写/.test(q.prompt)) sf.push('simcorr 仍有假前提「字母没按顺序写」：' + q.prompt.slice(0, 46));
  if (!/分数/.test(q.fields[1].label || '')) sf.push('simcorr 相似比标签没提示写分数：' + q.fields[1].label);
});
/* D7 学习卡/静态题的文字修正 */
const scLearn = drillKinds.find((k) => k.id === 'simcorr').learn || {};
if ((scLearn.steps || []).some((t) => /相似比 = 小:大/.test(t))) sf.push('simcorr 学习卡仍写「相似比 = 小:大」');
const equiv = MT.moduleById('entry').items.find((it) => /simequiv$/.test(it.id));
if (equiv && equiv.fields[0].options.indexOf('△ADE ∽ △ABC') >= 0) sf.push('entry.simequiv 仍把真命题「△ADE ∽ △ABC」当干扰项');
if (sf.length) {
  console.error('✗ 出题语义回归 ' + sf.length + ' 处失败：');
  [...new Set(sf)].slice(0, 20).forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('出题语义回归：圆中相似 / 认模型 / 比例式 / 比号写法 / 恒等排列 / 静态题 全部通过');

console.log('✓ 全部通过');
