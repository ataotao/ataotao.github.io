#!/usr/bin/env node
// 数学周末急救包 · 数据 / 页面接线自检
//
// 用法：
//   node 数学/题库工具/check-sos.mjs          普通体检
//   node 数学/题库工具/check-sos.mjs --strict 发布前严格体检（额外跑数值现算）
//
// 检查：
//   ① 69 题：总数 / 必做 57 / 选做 12 / 六个池的题数与方案一致；
//   ② 每题 id 唯一，题干 / 解析 / 口诀 / 考点非空，选项 ≥ 3，ans 在范围内；
//   ③ 题干含「如图」但没有 qf / optFigs 的题 → 失败（守住"不靠图也能读"）；
//   ④ 8 道得分点：steps 的 pt 之和 = total，前两步合计 ≥ 5 分；
//   ⑤ 公式卡 ≥ 10 张；打印清单 P1 ≥ 15 条、易错 ≥ 20 条、模板 4 个；
//   ⑥ 页面接线：记录键 / 打印视图 / 易错容器 / 按钮 / 旧标题残留；
//   ⑦ 数值抽检（--strict）：9 道关键题的答案与脚本里现算的结果一致。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '数学', '周末急救包.html');
const STRICT = process.argv.includes('--strict');

const html = readFileSync(FILE, 'utf8');

let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('  ✗ ' + msg); } };

/* ---------- 抽数据段（SOS-DATA 标记之间），在 vm 里求出 ---------- */
const START = '/* SOS-DATA-START';
const END = '/* SOS-DATA-END */';
const start = html.indexOf(START);
const end = html.indexOf(END);
if (start < 0 || end < 0 || end < start) {
  console.error('✗ 找不到 SOS-DATA-START / SOS-DATA-END 标记，页面结构被改坏了？');
  process.exit(1);
}
const chunk = html.slice(html.indexOf('\n', start), end);
let D;
try {
  D = vm.runInNewContext('(function(){' + chunk + '\nreturn {POOL, QS, PLOT, FC, CS, PRINT};})()', { Math, Object, Array, String, Number });
} catch (e) {
  console.error('✗ 数据段执行失败：' + e.message);
  process.exit(1);
}
const { POOL, QS, FC, CS, PRINT } = D;

console.log('数学周末急救包 · 自检');
console.log('─'.repeat(52));

/* ---------- ① 题量与池 ---------- */
console.log('① 题量与分池');
ok(QS.length === 69, '总题量应为 69，实际 ' + QS.length);
const must = QS.filter(q => q.must).length;
ok(must === 57, '必做应为 57，实际 ' + must);
ok(QS.length - must === 12, '选做应为 12，实际 ' + (QS.length - must));
const want = { P1: 13, P2: 14, P3: 10, P4: 8, P5: 21, P6: 3 };
for (const [p, n] of Object.entries(want)) {
  const got = QS.filter(q => q.p === p).length;
  ok(got === n, `池 ${p} 应为 ${n} 题，实际 ${got}`);
  ok(POOL[p], `池 ${p} 没有名字`);
}

/* ---------- ② 每题字段 ---------- */
console.log('② 每题字段');
const ids = new Set();
for (const q of QS) {
  ok(!ids.has(q.id), `id 重复：${q.id}`); ids.add(q.id);
  ok(q.ask && q.ask.trim().length > 6, `${q.id} 题干为空或过短`);
  ok(q.why && q.why.trim(), `${q.id} 缺 why`);
  ok(q.tip && q.tip.trim(), `${q.id} 缺 tip`);
  ok(q.kp && q.kp.trim(), `${q.id} 缺 kp（考点）`);
  ok(Array.isArray(q.opts) && q.opts.length >= 3, `${q.id} 选项少于 3 个`);
  ok(Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.opts.length, `${q.id} ans 越界`);
  if (q.optFigs) ok(q.optFigs.length === q.opts.length, `${q.id} optFigs 数与选项数不一致`);
  ok(q.why.indexOf('<') < 0 && q.tip.indexOf('<') < 0, `${q.id} 的 why/tip 里有裸 <（会当 HTML 标签解析）`);
}

/* ---------- ③ 不靠图也能读 ---------- */
console.log('③ 题图与题干');
for (const q of QS) {
  if (/如图|下图|图中/.test(q.ask) && !q.qf && !q.optFigs) {
    ok(false, `${q.id} 题干说"如图"但没有配图（qf / optFigs）`);
  }
}
const withFig = QS.filter(q => q.qf || q.optFigs).length;
ok(withFig >= 3, '带图的题只有 ' + withFig + ' 道（至少 3 道）');

/* ---------- ④ 得分点 ---------- */
console.log('④ 得分点（8 道）');
ok(CS.length === 8, '得分点应为 8 道，实际 ' + CS.length);
const cids = new Set();
for (const c of CS) {
  ok(!cids.has(c.id), `得分点 id 重复：${c.id}`); cids.add(c.id);
  ok(c.ask && c.ask.trim(), `${c.id} 缺题干`);
  ok(/^[1-8]$/.test(String(c.no)), `${c.id} 的 no 应为 1–8，实际 ${c.no}`);
  const sum = c.steps.reduce((s, x) => s + (Number(x.pt) || 0), 0);
  ok(sum === c.total, `${c.id} 分值不符：steps 合计 ${sum}，total ${c.total}`);
  ok(c.steps[0].pt + c.steps[1].pt >= 5, `${c.id} 前两步合计只有 ${c.steps[0].pt + c.steps[1].pt} 分（应 ≥ 5）`);
  ok(c.steps.every(s => s.label && s.text), `${c.id} 有步骤缺 label/text`);
  ok(c.note && c.note.trim(), `${c.id} 缺 note`);
}
const csTotal = CS.reduce((s, c) => s + c.total, 0);
ok(csTotal === 76, '得分点总分应为 76，实际 ' + csTotal);

/* ---------- ⑤ 公式卡与打印 ---------- */
console.log('⑤ 公式卡与打印清单');
ok(FC.length >= 10, '公式卡应 ≥ 10 张，实际 ' + FC.length);
ok(FC.every(f => f.t && f.q && f.a), '有公式卡缺 t/q/a');
ok(PRINT.p1.length >= 15, '打印 P1 条目应 ≥ 15，实际 ' + PRINT.p1.length);
ok(PRINT.mistakes.length >= 20, '打印 P2 易错应 ≥ 20 条，实际 ' + PRINT.mistakes.length);
ok(PRINT.templates.length === 4, '打印 P2 模板应为 4 个，实际 ' + PRINT.templates.length);
ok(PRINT.time.length === 4, '打印 P2 时间表应为 4 行，实际 ' + PRINT.time.length);
ok(PRINT.p1.every(x => x.t && x.v), '打印 P1 有条目缺 t/v');

/* ---------- ⑥ 页面接线 ---------- */
console.log('⑥ 页面接线');
ok(/const KEY = 'mathSOS\.v1'/.test(html), '记录键不是 mathSOS.v1');
ok(/id="printView"/.test(html), '缺打印视图 #printView');
ok(/id="mistakes"/.test(html), '缺易错容器 #mistakes');
ok(/id="csScore"/.test(html), '缺得分点计分 #csScore');
ok(/function printSOS\(/.test(html), '缺 printSOS()');
ok(/onclick="printSOS\(\)"/.test(html), '打印按钮没有接 printSOS()');
ok(/只认"第一次就答对"/.test(html), '过关计数口径被改了');
ok(/st\.filter === 'MUST'/.test(html), '缺「必做」筛选');
ok(!/今晚急救包|抢分|jjb-jiuzhong/.test(html), '还残留旧版文案或旧记录键');
ok(!/CFIG/.test(html), '还残留 CFIG（本次不配原卷截图）');
ok(/120\*60/.test(html) && !/60\*60/.test(html), '倒计时不是 120 分钟');

/* ---------- ⑦ 数值抽检（--strict 才跑：脚本现算，不信数据里的答案） ---------- */
const pick = id => QS.find(q => q.id === id);
const optOf = id => pick(id).opts[pick(id).ans];
const toNum = text => {
  const t = String(text).replace(/\s/g, '').replace(/−/g, '-');
  const m = t.match(/-?\d+(?:\.\d+)?/);
  if (!m) return NaN;
  const n = Number(m[0]);
  return t.indexOf('π') >= 0 ? n * Math.PI : n;
};
const calc = [
  ['c5',  (() => { const a = -1, b = 4; const h = -b / (2 * a); return a * h * h + b * h; })(), '−x²+4x 的顶点纵坐标'],
  ['r3',  Math.sqrt(4 * 4 + 3 * 3), '半弦 4、弦心距 3 ⟹ r'],
  ['r4',  2 * Math.sqrt(13 * 13 - 5 * 5), '半弦 √(169−25) ⟹ 弦长'],
  ['r5',  (4 * 4 + 2 * 2) / (2 * 2), 'R² = 16 + (R−2)² ⟹ R'],
  ['r10', 60 * Math.PI * 6 / 180, '弧长 60πr/180'],
  ['r12', Math.PI * 3 * 5, '圆锥侧面积 πrl'],
  ['d8',  2 * 1 + 2024, 'm²−3m = 1 ⟹ 2·1 + 2024'],
  ['b8',  -6, 'S = |k|/2 = 3 且二四象限 ⟹ k = −6'],
  ['r19', Math.sqrt(3 * 3 + 4 * 4), '切线 ⊥ 半径 ⟹ OP = √(3²+4²)'],
  /* 2026-12-12 期末卷补题的数值抽检（只放能 toNum 的） */
  ['d12', -2025 + 1, '韦达 mn+m+n'],
  ['r21', 90 - 58, '直径圆周角 90° − 58°'],
  ['r22', 15 * 180 / 20, 'nπ·20/180 = 15π'],
  ['r20', 2, 'd=4＜r=5 ⟹ 2 个公共点']
];
if (STRICT) {
  console.log('⑦ 数值抽检（现算）');
  for (const [id, want, note] of calc) {
    const got = toNum(optOf(id));
    ok(Math.abs(got - want) < 1e-6, `${id} 现算 ${want.toFixed(4)}，答案对不上（${note}）`);
  }
  /* 文字解集 / 多结论题：选项内容按整串断言（toNum 解析不了） */
  ok(optOf('d13') === 'x₁ = 0，x₂ = 2', 'd13 丢根陷阱的选项不对');
  ok(optOf('c14') === '②③④', 'c14 多结论判断的选项不对');
  ok(optOf('b9') === 'k ＜ 1', 'b9 含参象限的选项不对');
  ok(optOf('b10') === '−2 ≤ x ＜ 0 或 x ≥ 4', 'b10 图象解不等式的选项不对');
  ok(optOf('r21') === '32°', 'r21 直径圆周角的选项不对');
  ok(optOf('c13') === '2', 'c13 等高两点求系数的选项不对');
  ok(optOf('b10').indexOf('或') > 0, 'b10 解集必须分两段写，中间用「或」');
} else {
  console.log('⑦ 数值抽检：跳过（发布前用 --strict 跑一遍）');
}

/* ---------- 汇总 ---------- */
console.log('─'.repeat(52));
console.log(`总 ${QS.length} 题 / 必做 ${must} / 选做 ${QS.length - must} / 带图 ${withFig}`);
const byPool = Object.keys(POOL).map(p => POOL[p] + ' ' + QS.filter(q => q.p === p).length).join(' · ');
console.log('分池：' + byPool);
console.log(`得分点 ${CS.length} 道 / 共 ${csTotal} 分 · 公式卡 ${FC.length} 张 · 打印 P1 ${PRINT.p1.length} 条 / 易错 ${PRINT.mistakes.length} 条`);
console.log(fail ? `✗ ${fail} 项失败` : '✓ 全部通过');
process.exit(fail ? 1 : 0);
