#!/usr/bin/env node
// 物理闪练卡 · 出题 / 判分 / DOM 桩自检
//
// 用法：
//   node 物理/题库工具/check-training.mjs           每类 200 题，跑 PT.selfTest
//   node 物理/题库工具/check-training.mjs 500       每类 500 题
//   node 物理/题库工具/check-training.mjs --ui      最小 DOM 桩驱动 window.__pt（35 项冒烟）
//
// 默认模式从 HTML 里抽出 <script id="core">（纯逻辑层，不碰 DOM），在 node vm 里跑
// PT.selfTest：每个生成器各出 N 题，断言
//   ① 题干里没有 undefined/NaN；② 数值答案是有限数、选项下标不越界、SVG 非空无 NaN；
//   ③ 正确解必须判对；④ 明显错误解必须判错；
// 另加科学计数法 / 百分比 / 绝对·相对容差的边界用例。
// 所以它同时守两件事：生成器不产生坏题、判分器不把对判错。
//
// --ui 模式另抽 <script id="ui">，用最小 DOM 桩跑：今日渲染 / 一轮练习 / 答错订正 /
// 错题本 / 报告 / 导出 JSON。浏览器交互（点击、真 localStorage）不在这里测。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '物理', '物理闪练卡.html');
const args = process.argv.slice(2);
const UI_MODE = args.includes('--ui');
const N = Number(args.find((a) => /^\d+$/.test(a))) || 200;

const html = readFileSync(FILE, 'utf8');
const coreM = html.match(/<script id="core">([\s\S]*?)<\/script>/);
const uiM = html.match(/<script id="ui">([\s\S]*?)<\/script>/);
if (!coreM) {
  console.error('✗ 找不到 <script id="core">，文件结构被改坏了？');
  process.exit(1);
}
if (!uiM) {
  console.error('✗ 找不到 <script id="ui">，文件结构被改坏了？');
  process.exit(1);
}

/* ---------- 语法检查：vm.Script 编译等价于 node --check（不执行） ---------- */
try {
  new vm.Script(coreM[1], { filename: '物理闪练卡.core.js' });
  new vm.Script(uiM[1], { filename: '物理闪练卡.ui.js' });
} catch (e) {
  console.error('✗ core / ui 脚本语法错误：' + e.message);
  process.exit(1);
}

/* ============================================================
   默认模式：core 自检
   ============================================================ */
function runCore() {
  const ctx = { console };
  vm.createContext(ctx);
  try {
    vm.runInContext(coreM[1], ctx, { filename: '物理闪练卡.core.js' });
  } catch (e) {
    console.error('✗ 核心脚本运行错误：' + e.message);
    process.exit(1);
  }
  const PT = ctx.PT;
  if (!PT || typeof PT.selfTest !== 'function') {
    console.error('✗ 没有拿到 PT.selfTest');
    process.exit(1);
  }

  /* 模块注册表：顺序 = model/amount/calc/draw/read，类数 25/13/18/4/8（2026-12-05 第14周 A/B 卷补题后：
     2026-12-02 11.27 小测补了 model rubbing/resistprop/estimate、read resistancebox/iugraph；
     2026-12-05 第14周补了 model fixedpulley/ctrlvar、amount heatcapacity、
     calc meterratio/singleammeter/sensordivider、read sensorpoint） */
  /* 2026-12-12 欧姆定律卷补题：model +3（tempres/meterrole/dynmeter）、calc +2
     （sensoralarm/replaceRx）、draw +1（lampcircuit）。nav 模块已于 2026-12-21 删除。 */
  /* 2026-12-21 月考补漏：model +2(atom/photo2circuit)、amount +1(effratio)、
     calc +2(csolve/inforead)、read +2(datatable/average) */
  /* 2026-12-26 第17周 A/B 卷补题：model +4(gear/rotary/switchdesign/thermistor)、
     calc +3(motorpower/gear/kwh) */
  const want = [['model', 35], ['amount', 14], ['calc', 26], ['draw', 5], ['read', 10]];
  const got = PT.modules.map((m) => [m.id, (m.kinds || []).length]);
  const bad = want.filter((w, i) => !got[i] || got[i][0] !== w[0] || got[i][1] !== w[1]);
  if (got.length !== want.length || bad.length) {
    console.error('✗ 模块注册表不对：期望 ' + want.map((w) => w[0] + '(' + w[1] + ' 类)').join(' / ') +
      '，实际 ' + got.map((g) => g[0] + '(' + g[1] + ' 类)').join(' / '));
    process.exit(1);
  }
  const mods = PT.modules.map((m) => m.id + '(' + (m.kinds || []).length + ' 类)').join(' / ');
  console.log('模块：' + mods);

  const t0 = Date.now();
  const r = PT.selfTest(N);
  console.log('题量：' + r.count + ' 题（每类 ' + N + '），边界用例 ' + r.cases + ' 项，用时 ' + (Date.now() - t0) + ' ms');
  if (r.fails.length) {
    console.error('✗ ' + r.fails.length + ' 处失败：');
    r.fails.slice(0, 25).forEach((f) => console.error('  - ' + f));
    process.exit(1);
  }
  if (r.count < 4200) {
    console.error('✗ 题量太少：' + r.count + '（应 ≥ 4200）');
    process.exit(1);
  }
  const reg = runRegression(PT);
  console.log('回归用例：' + reg.n + ' 项' + (reg.fails.length ? '，' + reg.fails.length + ' 处失败' : '，全部通过'));
  if (reg.fails.length) {
    console.error('✗ 回归失败：');
    reg.fails.slice(0, 20).forEach((f) => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('✓ 全部通过');
}

/* ---------- 图形 / 题干回归用例：把验收发现的 P1/P2 固化成闸门 ---------- */
function runRegression(PT) {
  const fails = [];
  let n = 0;
  const ok = (desc, cond) => { n++; if (!cond) fails.push(desc); };
  const gen = (mod, kind, seed) => PT.gen(mod, kind, seed);

  /* 1) 温度计两端刻度必须有标签：否则「量程上限」无法从图读出 */
  for (let s = 1; s <= 5; s++) {
    const svg = PT.svgFor(gen('read', 'thermometer', s * 7919));
    ok('温度计最高刻度 110 有标签', /<text[^>]*>110<\/text>/.test(svg));
    ok('温度计最低刻度 -10 有标签', /<text[^>]*>-10<\/text>/.test(svg));
  }
  /* 2) 滑轮组 n=3：动滑轮绳弧从底部绕过（sweep=1），并有「系」绳标记 */
  let n3 = 0;
  for (let s = 1; s <= 200 && n3 < 3; s++) {
    const q = gen('model', 'pulley', s * 7919);
    if (!/n 段/.test(q.prompt)) continue;
    if (q.fields[0].options[q.fields[0].ans] !== '3') continue;
    n3++;
    const svg = PT.svgFor(q);
    ok('n=3 动滑轮绳弧从底部绕过', svg.indexOf('A22 22 0 0 1 118 190') >= 0);
    ok('n=3 没有顶部绕绳弧', svg.indexOf('A22 22 0 0 0 118 190') < 0);
    ok('n=3 有「系」绳标记', svg.indexOf('>系</text>') >= 0);
  }
  ok('能抽到 n=3 滑轮题', n3 >= 1);

  /* 3) 杠杆 F₁ 最多 2 位小数，且有绝对容差 0.05（学生四舍五入到 1~2 位不判错） */
  for (let s = 1; s <= 60; s++) {
    const q = gen('calc', 'lever', s * 7919);
    const fld = q.fields[3];
    const a = fld.ans;
    ok('杠杆 F₁ 最多 2 位小数', Math.abs(a * 100 - Math.round(a * 100)) < 1e-9);
    ok('杠杆 F₁ 有绝对容差 0.05', fld.tol === 0.05);
    ok('杠杆 F₁ 四舍五入到 2 位判对', PT.judge({ fields: [fld] }, [Math.round(a * 100) / 100]).ok);
  }

  /* 4) 热值题燃料只用固体（木炭/焦炭），不再出现「酒精 + 吹去灰烬」 */
  for (let s = 1; s <= 20; s++) {
    const q = gen('amount', 'fuelmass', s * 7919);
    ok('热值题燃料为固体', /木炭|焦炭/.test(q.prompt) && !/酒精/.test(q.prompt));
  }

  /* 5) 烧水题题干写清「不计水壶吸热，求水吸收的热量」 */
  for (let s = 1; s <= 10; s++) {
    const q = gen('amount', 'heatmass', s * 7919);
    ok('烧水题题干完整', /不计水壶吸热/.test(q.prompt) && /求水吸收的热量/.test(q.prompt));
  }

  /* 6) model.led 极性题：图只画 LED 符号、不画电池极性（不剧透） */
  let ledSym = 0;
  for (let s = 1; s <= 40; s++) {
    const q = gen('model', 'led', s * 7919);
    if (!/正极应接/.test(q.prompt)) continue;
    ledSym++;
    ok('LED 极性题图不画电池正极', !!(q.fig && q.fig.kind === 'led-symbol'));
  }
  ok('能抽到 LED 极性题', ledSym >= 1);

  /* 7) model.circuit：不再用「A₁ 与 L₁ 串联」同义反复提示 */
  for (let s = 1; s <= 20; s++) {
    const q = gen('model', 'circuit', s * 7919);
    ok('电路题不同义反复', !/A₁ 与 L₁ 串联/.test(q.prompt));
  }

  /* 8) draw.wire.2 不再要求「+ 接线柱流入」（图上没有 +/− 标记） */
  const wire2 = PT.drawItems.filter((x) => x.id === 'draw.wire.2')[0];
  ok('draw.wire.2 不要求 + 接线柱', !!wire2 && wire2.prompt.indexOf('+') < 0);

  /* 9) 定滑轮测力计图：绳无水平折角（物体侧绳竖直切于滑轮） */
  for (let s = 1; s <= 20; s++) {
    const q = gen('model', 'tension', s * 7919);
    if (!/定滑轮/.test(q.prompt)) continue;
    const svg = PT.svgFor(q);
    const horiz = [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="#1b2333" stroke-width="2\.2"/g)]
      .some((m) => m[2] === m[4]);
    ok('定滑轮绳无水平折角', !horiz);
  }
  /* 10) draw 固定题按 kind 过滤（「按题型练」不再随机抽到别的题型） */
  for (const k of ['lever', 'armdraw', 'rope', 'wire']) {
    for (let s = 0; s < 5; s++) {
      const q = PT.gen('draw', k, 1000 + s * 7919);
      ok('draw 按 kind 过滤（' + k + '）', q.kind === k);
    }
  }
  /* 11) 手绘力臂：几何与判定——垂足线判对，连到作用点/偏离起点/不垂直判错 */
  for (let s = 0; s < 8; s++) {
    const q = PT.gen('draw', 'armdraw', 1000 + s * 7919);
    const f = q.fields[0];
    const g = PT.armProbe.geom(f.rodDeg, f.fDeg);
    const good = PT.judge({ fields: [f] }, [f.ans]);
    ok('手绘力臂 垂足线判对', good.ok);
    const toB = PT.judge({ fields: [f] }, [{ x1: g.O.x, y1: g.O.y, x2: g.B.x, y2: g.B.y }]);
    ok('手绘力臂 连到作用点判错', !toB.ok);
    const offOrigin = PT.judge({ fields: [f] }, [{ x1: g.O.x + 60, y1: g.O.y, x2: f.ans.x2, y2: f.ans.y2 }]);
    ok('手绘力臂 起点偏离 O 判错', !offOrigin.ok);
    const notPerp = PT.armProbe.rot(f.ans, g.O, 0.35);
    ok('手绘力臂 不垂直判错', !PT.judge({ fields: [f] }, [notPerp]).ok);
  }
  /* 12) 画清力臂专项队列：认概念 → 判断 ×2 → 手绘 ×2，全部正确解判对 */
  const focus = PT.armFocusQueue();
  ok('专项队列共 5 题', focus.length === 5);
  ok('专项首题为认概念', /力臂是/.test(focus[0].prompt) && focus[0].fields[0].type === 'choice');
  ok('专项第 2、3 题为四选一判断', focus[1].fields[0].type === 'choice' && focus[2].fields[0].type === 'choice');
  ok('专项第 4、5 题为手绘', focus[3].fields[0].type === 'drawline' && focus[4].fields[0].type === 'drawline');
  focus.forEach((q, idx) => {
    const vals = q.fields.map((f) => f.ans);
    ok('专项第 ' + (idx + 1) + ' 题正确解判对', PT.judge(q, vals).ok);
  });
  /* 13) 认量扩池（2026-11-17）：反用/陷阱题型的答案必须与题干自洽 */
  for (let s = 1; s <= 30; s++) {
    const q = gen('amount', 'heatrise', s * 7919);
    const m = Number((q.prompt.match(/([\d.]+) kg/) || [])[1]);
    const t0 = Number((q.prompt.match(/([\d.]+)℃ 的水/) || [])[1]);
    const dt = q.fields[1].ans;
    ok('「升高了/升高到」Q = cmΔt 自洽', Math.abs(q.fields[2].ans - 4200 * m * dt) < 1e-6);
    const rise = q.prompt.match(/升高了 ([\d.]+)℃/);
    if (rise) ok('「升高了」Δt 直接取给定值', Math.abs(dt - Number(rise[1])) < 1e-9);
    else ok('「升高到」Δt = 末温 − 初温', Math.abs(dt - (Number(q.prompt.match(/加热到 ([\d.]+)℃/)[1]) - t0)) < 1e-9);
    const fq = gen('amount', 'fuelq', s * 7919);
    ok('反求热值 q = Q放/m', Math.abs(fq.fields[3].ans - fq.fields[1].ans / fq.fields[2].ans) < 1e-6);
    const ph = gen('amount', 'pulleyh', s * 7919);
    ok('反求高度 h = s/n', Math.abs(ph.fields[3].ans - ph.fields[1].ans / ph.fields[2].ans) < 1e-9);
    const hm = gen('amount', 'heatm', s * 7919);
    ok('反求质量 m = Q吸/(cΔt)', Math.abs(hm.fields[3].ans - hm.fields[1].ans / (4200 * hm.fields[2].ans)) < 1e-9);
  }
  /* 14) 算到底扩池（2026-11-18）：反用/电学题型答案自洽 */
  for (let s = 1; s <= 30; s++) {
    const hd = gen('calc', 'heatdt', s * 7919);
    const cHeat = hd.fields[1].ans / (hd.fields[2].ans * hd.fields[3].ans);
    ok('反求 Δt：Q = cmΔt 自洽', [4200, 2100, 880].some((c) => Math.abs(cHeat - c) < 1e-6));
    const ef = gen('calc', 'effforce', s * 7919);
    const eta = Number((ef.prompt.match(/η = (\d+)%/) || [])[1]) / 100;
    const sRope = Number((ef.prompt.match(/绳端移动 ([\d.]+) m/) || [])[1]);
    ok('η 反求 F：W总 = W有/η', Math.abs(ef.fields[2].ans - ef.fields[1].ans / eta) < 1e-6);
    ok('η 反求 F：F = W总/s', Math.abs(ef.fields[3].ans - ef.fields[2].ans / sRope) < 1e-6);
    const ls = gen('calc', 'leversolve', s * 7919);
    const F1p = Number((ls.prompt.match(/动力 F₁ = ([\d.]+) N/) || [])[1]);
    ok('反求 l₁：l₁ = F₂l₂/F₁', Math.abs(ls.fields[3].ans - ls.fields[1].ans * ls.fields[2].ans / F1p) < 1e-9);
    const oh = gen('calc', 'ohm', s * 7919);
    if (/并联两步/.test(oh.title)) {
      ok('并联两步：U 与 I₂ 都是三位小数以内的值', [oh.fields[1].ans, oh.fields[2].ans].every((x) => Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-9));
    } else if (/^欧姆定律/.test(oh.title)) {
      const fv = (re) => (oh.fields.find((f) => f.type === 'num' && re.test(f.label)) || {}).ans;
      ok('欧姆定律三式自洽', Math.abs(fv(/U =/) - fv(/I =/) * fv(/R =/)) < 1e-9);
    } else {
      ok('calc.ohm 出现未登记变式（回归断言没覆盖）：' + oh.title, false);
    }
  }
  /* 15) 电学单元补全（2026-11-18）：电压表读数/接法 + 串并联规律 */
  for (let s = 1; s <= 20; s++) {
    const vm = gen('read', 'voltmeter', s * 7919);
    const vRange = vm.fields[0].ans, vDiv = vm.fields[1].ans, vRead = vm.fields[2].ans;
    ok('电压表分度值 = 量程/30', Math.abs(vDiv - vRange / 30) < 1e-9);
    ok('电压表读数 = 小格数 × 分度值', Math.abs(vRead / vDiv - Math.round(vRead / vDiv)) < 1e-9);
    ok('电压表表盘可画', PT.svgFor(vm).indexOf('<svg') === 0);
    const si = gen('amount', 'seriesI', s * 7919);
    ok('串联电流处处相等', si.fields[1].ans === si.fields[2].ans);
    const pu = gen('amount', 'parallelU', s * 7919);
    ok('并联电压相等', pu.fields[1].ans === pu.fields[2].ans);
    const su = gen('calc', 'seriesU', s * 7919);
    ok('串联分压 U₂ = U总 − U₁', Math.abs(su.fields[3].ans - (su.fields[1].ans - su.fields[2].ans)) < 1e-9);
    const pi = gen('calc', 'parallelI', s * 7919);
    if (/示数差/.test(pi.title)) {
      ok('并联分流（开关控一条支路）I₁ = I总 − I₂', Math.abs(pi.fields[3].ans - (pi.fields[2].ans - pi.fields[1].ans)) < 1e-9);
    } else if (/^并联：I总/.test(pi.title)) {
      ok('并联分流 I总 = I₁ + I₂', Math.abs(pi.fields[3].ans - (pi.fields[1].ans + pi.fields[2].ans)) < 1e-9);
    } else {
      ok('calc.parallelI 出现未登记变式（回归断言没覆盖）：' + pi.title, false);
    }
    const lv = gen('calc', 'leversolve', s * 7919);
    ok('反求 l₁ 是两位小数以内的整值', Math.abs(lv.fields[3].ans * 100 - Math.round(lv.fields[3].ans * 100)) < 1e-9);
    const oh2 = gen('calc', 'ohm', s * 7919);
    if (/并联两步/.test(oh2.title)) {
      ok('并联两步：U 与 I₂ 都是三位小数以内的值 ②', [oh2.fields[1].ans, oh2.fields[2].ans].every((x) => Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-9));
    } else if (/^欧姆定律/.test(oh2.title)) {
      ok('欧姆定律三量都是两位小数以内的整值', [oh2.fields[1].ans, oh2.fields[2].ans, oh2.fields[3].ans].every((x) => Math.abs(x * 100 - Math.round(x * 100)) < 1e-9));
    } else {
      ok('calc.ohm 出现未登记变式（回归断言没覆盖）②：' + oh2.title, false);
    }
    const mt = gen('model', 'meter', s * 7919);
    ok('电压表题图可画', !mt.fig || PT.svgFor(mt).indexOf('<svg') === 0);
  }
  const wire3Item = PT.drawItems.filter((x) => x.id === 'draw.wire.3')[0];
  ok('电压表接法题：4 张图、答案甲', !!wire3Item && wire3Item.fields[0].figs.length === 4 && wire3Item.fields[0].ans === 0);
  ok('电压表接法题图非空', !!wire3Item && wire3Item.fields[0].figs.every((fg) => PT.svgFor({ fig: fg }).indexOf('<svg') === 0));
  /* 14) 第12周补题（2026-11-22 审查修正）：读数落分度、熔化热量级合理、图不泄答 */
  for (let s = 1; s <= 40; s++) {
    const q = gen('read', 'dualrange', s * 7919);
    const volt = /电压表/.test(q.prompt);
    const mRead = /量程读数是 ([\d.]+)/.exec(q.prompt);
    const small = mRead ? Number(mRead[1]) : NaN;
    const big = q.fields[0].ans;
    ok('双量程：大量程 = 5 倍小量程', Math.abs(big - small * 5) < 1e-9);
    ok('双量程：小量程落在分度上', volt
      ? Math.abs(small * 10 - Math.round(small * 10)) < 1e-9
      : Math.abs(small * 50 - Math.round(small * 50)) < 1e-9);
    ok('双量程：大量程落在分度上', volt
      ? Math.abs(big * 2 - Math.round(big * 2)) < 1e-9
      : Math.abs(big * 10 - Math.round(big * 10)) < 1e-9);
    ok('双量程：表盘可画', PT.svgFor(q).indexOf('<svg') === 0);
  }
  for (let s = 1; s <= 40; s++) {
    const q = gen('calc', 'fusionheat', s * 7919);
    const lam = q.fields[1].ans;
    const mMass = /质量 ([\d.]+) kg/.exec(q.prompt);
    ok('熔化热 λ 在 2×10⁴~5×10⁵ J/kg', lam >= 2e4 && lam <= 5e5);
    ok('熔化热 Q = λm 自洽', !!mMass && Math.abs(q.fields[0].ans - lam * Number(mMass[1])) < 1e-6);
  }
  let hotCups = 0;
  for (let s = 1; s <= 40; s++) {
    const q = gen('model', 'diffusion', s * 7919);
    if (!/热水/.test(q.prompt)) continue;
    hotCups++;
    const svg = PT.svgFor(q);
    ok('扩散热水分支画两杯', svg.indexOf('>冷水</text>') >= 0 && svg.indexOf('>热水</text>') >= 0);
  }
  ok('能抽到热水扩散题', hotCups >= 1);
  for (let s = 1; s <= 20; s++) {
    const svg = PT.svgFor(gen('model', 'phasegraph', s * 7919));
    ok('熔化曲线图不写「吸热、温度不变」', svg.indexOf('吸热、温度不变') < 0);
  }
  const wfSvg = PT.svgFor(gen('amount', 'resfold', 1));
  ok('导线对折图不写 L/2、2S', wfSvg.indexOf('2S') < 0 && wfSvg.indexOf('L/2') < 0);

  /* 12) 传感器曲线读点（2026-12-20）：标签写「读图取点」就必须真给曲线，且是题设图、不泄答案 */
  const sensorSeen = {};
  for (let s = 1; s <= 60; s++) {
    const q = gen('read', 'sensorpoint', s * 7919);
    if (sensorSeen[q.prompt]) continue;
    sensorSeen[q.prompt] = true;
    ok('读点题题干保留原文案（旧错题才能按题干补图）', q.prompt.indexOf('某传感器阻值随二氧化碳浓度线性变化') === 0);
    ok('读点题挂 sensorpoint 题设图', !!q.fig && q.fig.type === 'sensorpoint' && q.figBefore === true);
    const svg = PT.svgFor(q);
    const f = q.fig;
    ok('传感器图可画且无 NaN', svg.indexOf('<svg') === 0 && !/NaN|undefined/.test(svg));
    ok('传感器图有双轴标签', svg.indexOf('浓度 / %') >= 0 && svg.indexOf('R / Ω') >= 0);
    ok('传感器图标出两个已知点', svg.indexOf(String(f.c1) + '% → ' + f.v1 + ' Ω') >= 0 &&
       svg.indexOf(String(f.c2) + '% → ' + f.v2 + ' Ω') >= 0);
    ok('传感器图给目标浓度刻度', svg.indexOf('>' + String(f.cx) + '</text>') >= 0);
    ok('传感器图不写目标阻值', svg.indexOf('>' + q.fields[0].ans + ' Ω') < 0);
    const patched = PT.sensorFigPatch({ id: 'read.sensorpoint', prompt: q.prompt });
    ok('旧错题按题干补回同参数图', !!patched && JSON.stringify(patched.fig) === JSON.stringify(q.fig) && patched.figBefore === true);
    ok('已补图的错题不再重复修', PT.sensorFigPatch({ id: 'read.sensorpoint', prompt: q.prompt, fig: q.fig, figBefore: true }) === null);
  }
  ok('传感器读点 3 个案例都在', Object.keys(sensorSeen).length === 3);
  ok('非本题型不给传感器补图', PT.sensorFigPatch({ id: 'model.atom', prompt: 'x' }) === null);
  ok('题干对不上不给传感器补图', PT.sensorFigPatch({ id: 'read.sensorpoint', prompt: '别的题干' }) === null);

  return { n, fails };
}

/* ============================================================
   --ui 模式：最小 DOM 桩
   ============================================================ */
function makeDom(hash = '#view=today') {
  const byId = {};
  const created = [];

  class TextNode {
    constructor(t) { this.nodeType = 3; this.text = String(t); this.parentNode = null; }
  }
  class El {
    constructor(tag) {
      this.nodeType = 1;
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.attrs = {};
      this.style = {};
      this._cls = '';
      this._html = '';
      this.value = '';
      this.listeners = {};
      this.parentNode = null;
      this.firstChild = null;
      this.id = '';
      created.push(this);
    }
    set className(v) { this._cls = String(v); }
    get className() { return this._cls; }
    set innerHTML(v) { this._html = String(v); }
    get innerHTML() { return this._html; }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') { this.id = String(v); byId[this.id] = this; }
      if (k === 'class') this._cls = String(v);
      if (k === 'style') this.style.cssText = String(v);
    }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    appendChild(c) {
      if (!c) throw new Error('appendChild(null)');
      c.parentNode = this;
      this.children.push(c);
      this.firstChild = this.children[0];
      return c;
    }
    removeChild(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      this.firstChild = this.children[0] || null;
      return c;
    }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    click() { (this.listeners.click || []).forEach((fn) => fn({ preventDefault() { } })); }
    focus() { }
    getContext() { return null; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 900, height: 420 }; }
    get classList() {
      const self = this;
      return {
        toggle(n, on) {
          const set = new Set(self._cls.split(/\s+/).filter(Boolean));
          const want = (on === undefined) ? !set.has(n) : !!on;
          if (want) set.add(n); else set.delete(n);
          self._cls = Array.from(set).join(' ');
        },
        add(n) { this.toggle(n, true); },
        remove(n) { this.toggle(n, false); },
        contains(n) { return self._cls.split(/\s+/).includes(n); }
      };
    }
  }

  const doc = {
    getElementById(id) { return byId[id] || null; },
    createElement(tag) { return new El(tag); },
    createTextNode(t) { return new TextNode(t); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(ev, fn) { (this._listeners = this._listeners || {})[ev] = fn; },
    body: null
  };
  doc.body = new El('body');
  const app = new El('main');
  app.setAttribute('id', 'app');
  const tabs = new El('nav');
  tabs.setAttribute('id', 'tabs');
  ['today', 'model', 'amount', 'calc', 'draw', 'read', 'wrong', 'report'].forEach((v) => {
    const b = new El('button');
    b.setAttribute('data-go', v);
    tabs.appendChild(b);
  });

  const store = {};
  const alerts = [];
  const blobs = [];

  const ctx = {
    console,
    document: doc,
    location: { hash },
    scrollTo() { },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    alert(msg) { alerts.push(String(msg)); },
    confirm() { return true; },
    setTimeout() { return 0; },
    clearTimeout() { },
    Blob: class Blob {
      constructor(parts, opts) { this.parts = parts; this.type = opts && opts.type; }
    },
    URL: {
      createObjectURL(b) { blobs.push(b); return 'blob:mock-' + blobs.length; },
      revokeObjectURL() { }
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  return { ctx, doc, app, tabs, store, alerts, blobs, created };
}

function textOf(n) {
  if (!n) return '';
  if (n.nodeType === 3) return n.text;
  let s = '';
  if (n._html) s += ' ' + String(n._html).replace(/<[^>]*>/g, ' ');
  for (const c of n.children) s += ' ' + textOf(c);
  if (n.value) s += ' ' + n.value;
  return s;
}

function fillCorrect(pt, doc, q) {
  q.fields.forEach((f, i) => {
    if (f.type === 'choice') { pt.S.choice[i] = f.ans; return; }
    if (f.type === 'drawline') { pt.S.draw[i] = f.ans; return; }
    const el = doc.getElementById('in' + i + '_n');
    if (!el) throw new Error('找不到输入框 in' + i + '_n');
    el.value = String(f.ans);
  });
}

/* 跑完一整轮（每题都填正确答案），返回本轮每题的 kind 与题面签名 */
function runRound(pt, dom, mod, n) {
  pt.startSession(mod, null, n);
  const kinds = [], sigs = [];
  let guard = 0;
  while (pt.S.view === 'practice' && guard++ < n + 6) {
    const q = pt.S.q;
    kinds.push(q.kind);
    sigs.push(q.id + '|' + q.prompt);
    fillCorrect(pt, dom.doc, q);
    pt.submit();
    if (!pt.S.res || !pt.S.res.ok) throw new Error('正确解被判错：' + (q.id || '?'));
    pt.next();
  }
  if (pt.S.view !== 'summary') throw new Error('一轮没有走到总结（view=' + pt.S.view + '）');
  return { kinds, sigs };
}

function runUI() {
  const dom = makeDom();
  vm.createContext(dom.ctx);
  try {
    vm.runInContext(coreM[1], dom.ctx, { filename: '物理闪练卡.core.js' });
    const reviewM = html.match(/<script id="review">([\s\S]*?)<\/script>/);
    if (!reviewM) throw new Error('产物缺少 <script id="review">（共享错题回炉内核）');
    vm.runInContext(reviewM[1], dom.ctx, { filename: '物理闪练卡.review.js' });
    vm.runInContext(uiM[1], dom.ctx, { filename: '物理闪练卡.ui.js' });
  } catch (e) {
    console.error('✗ UI 脚本在 DOM 桩里运行失败：' + e.message + '\n' + (e.stack || ''));
    process.exit(1);
  }
  const pt = dom.ctx.__pt;
  if (!pt) { console.error('✗ 没有拿到 window.__pt 测试钩子'); process.exit(1); }

  const steps = [];
  function step(name, fn) {
    try { fn(); console.log('ok  ' + name); steps.push(true); }
    catch (e) { console.error('✗   ' + name + '：' + e.message + '\n' + (e.stack || '')); steps.push(false); }
  }

  /* ① 今日渲染 */
  step('今日渲染', () => {
    pt.go('today');
    const txt = textOf(dom.app);
    if (!dom.app.children.length) throw new Error('app 没有内容');
    if (!/今日任务/.test(txt)) throw new Error('没渲染出「今日任务」');
    if (!/认模型/.test(txt) || !/算到底/.test(txt)) throw new Error('没渲染出模块卡');
  });

  /* ② 一轮练习：正确解全部判对，直到本轮总结 */
  step('一轮练习', () => {
    pt.startSession('calc', null, 2);
    let guard = 0;
    while (pt.S.view === 'practice' && guard++ < 12) {
      const q = pt.S.q;
      fillCorrect(pt, dom.doc, q);
      pt.submit();
      if (!pt.S.res || !pt.S.res.ok) throw new Error('正确解被判错：' + (q.id || '?'));
      pt.next();
    }
    if (pt.S.view !== 'summary') throw new Error('一轮练习没走到本轮总结（view=' + pt.S.view + '）');
    if (pt.db().recs.length < 2) throw new Error('记录没写进 recs');
  });

  /* ③ 答错订正：错解判错 → 进订正 → 订正对了才能下一题 */
  step('答错订正', () => {
    pt.startSession('calc', 'qheat', 1);
    const q = pt.S.q;
    q.fields.forEach((f, i) => {
      if (f.type === 'choice') { pt.S.choice[i] = (f.ans + 1) % f.options.length; return; }
      const el = dom.doc.getElementById('in' + i + '_n');
      if (!el) throw new Error('找不到输入框 in' + i + '_n');
      el.value = String(f.ans * 2 + 1);
    });
    pt.submit();
    if (pt.S.res.ok) throw new Error('错解被判对');
    if (!pt.S.fix || !pt.S.fix.fields.length) throw new Error('答错后没有进入订正');
    pt.S.fix.fields.forEach((i) => {
      const el = dom.doc.getElementById('fx' + i);
      if (!el) throw new Error('找不到订正输入框 fx' + i);
      el.value = String(q.fields[i].ans);
    });
    pt.submitFix();
    if (!pt.S.fix.ok) throw new Error('订正正确答案后仍未通过');
    const rec = pt.db().recs[pt.db().recs.length - 1];
    if (!rec.fixed) throw new Error('订正记录未标 fixed');
    if (!Object.keys(pt.db().wrong).length) throw new Error('答错没有进错题本');
  });

  /* ④ 错题本 */
  step('错题本', () => {
    pt.go('wrong');
    const txt = textOf(dom.app);
    if (!/错题本/.test(txt)) throw new Error('没渲染出错题本');
    const n = Object.keys(pt.db().wrong).length;
    if (!n) throw new Error('错题本是空的（上一步应写入 1 条）');
    if (!txt.includes('错过')) throw new Error('错题条目没显示错误次数');
  });

  /* ⑤ 报告：5 类断点命中率 + 导出按钮 */
  step('报告', () => {
    pt.go('report');
    const txt = textOf(dom.app);
    if (!/断点命中率/.test(txt)) throw new Error('报告没有「5 类断点命中率」');
    if (!/按题型/.test(txt)) throw new Error('报告没有按题型表');
    if (!/导出 JSON/.test(txt)) throw new Error('报告没有导出按钮');
  });

  /* ⑥ 导出 JSON：文件名 + 内容结构 */
  step('导出 JSON', () => {
    pt.exportJSON();
    const anchors = dom.created.filter((e) => e.tagName === 'A' && e.download);
    if (!anchors.length) throw new Error('没有生成导出链接');
    const a = anchors[anchors.length - 1];
    if (!/^物理训练记录-\d{4}-\d{2}-\d{2}\.json$/.test(a.download)) throw new Error('导出文件名不对：' + a.download);
    const blob = dom.blobs[dom.blobs.length - 1];
    if (!blob) throw new Error('没有生成 Blob');
    const obj = JSON.parse(String(blob.parts.join('')));
    if (obj.v !== 1) throw new Error('导出数据 v 不是 1');
    if (!Array.isArray(obj.recs) || !obj.wrong || !obj.meta) throw new Error('导出数据结构不对');
  });

  /* ⑦ 出题去重 + 题型轮换（家长反馈：下次练习要是上次没做过的题） */
  let calcR1 = null, calcR2 = null, modelR1 = null, modelR2 = null;
  step('出题去重（calc 两轮题面不重复）', () => {
    calcR1 = runRound(pt, dom, 'calc', 6);
    calcR2 = runRound(pt, dom, 'calc', 6);
    const dup = calcR2.sigs.filter((s) => calcR1.sigs.indexOf(s) >= 0);
    if (dup.length) throw new Error('两轮有 ' + dup.length + ' 道重复题面');
  });
  step('题型轮换（calc 单轮 kind 不重复）', () => {
    for (const [i, r] of [calcR1, calcR2].entries()) {
      if (!r) throw new Error('上一项未完成');
      if (new Set(r.kinds).size !== r.kinds.length) throw new Error('第 ' + (i + 1) + ' 轮 kind 重复：' + r.kinds.join(','));
    }
  });
  step('题型轮换（model 两轮 kind 集合不同）', () => {
    modelR1 = runRound(pt, dom, 'model', 3);
    modelR2 = runRound(pt, dom, 'model', 3);
    if (new Set(modelR2.kinds).size !== modelR2.kinds.length) throw new Error('model 单轮 kind 重复');
    const same = modelR2.kinds.filter((k) => modelR1.kinds.indexOf(k) >= 0);
    if (same.length) throw new Error('两轮 kind 有交集：' + same.join(','));
  });
  step('题型轮换（amount 两轮 kind 集合不同）', () => {
    const a1 = runRound(pt, dom, 'amount', 4);
    const a2 = runRound(pt, dom, 'amount', 4);
    if (new Set(a2.kinds).size !== a2.kinds.length) throw new Error('amount 单轮 kind 重复');
    const same = a2.kinds.filter((k) => a1.kinds.indexOf(k) >= 0);
    if (same.length) throw new Error('amount 两轮 kind 有交集：' + same.join(','));
  });
  step('题型轮换（calc 两轮 kind 集合不同）', () => {
    const c1 = runRound(pt, dom, 'calc', 4);
    const c2 = runRound(pt, dom, 'calc', 4);
    if (new Set(c2.kinds).size !== c2.kinds.length) throw new Error('calc 单轮 kind 重复');
    const same = c2.kinds.filter((k) => c1.kinds.indexOf(k) >= 0);
    if (same.length) throw new Error('calc 两轮 kind 有交集：' + same.join(','));
  });
  step('题型轮换（read 两轮 kind 集合不同）', () => {
    const r1 = runRound(pt, dom, 'read', 2);
    const r2 = runRound(pt, dom, 'read', 2);
    if (new Set(r2.kinds).size !== r2.kinds.length) throw new Error('read 单轮 kind 重复');
    const same = r2.kinds.filter((k) => r1.kinds.indexOf(k) >= 0);
    if (same.length) throw new Error('read 两轮 kind 有交集：' + same.join(','));
  });
  step('lastRound 持久化', () => {
    const raw = dom.store['physTrain_v1'];
    if (!raw) throw new Error('localStorage 里没有 physTrain_v1');
    const db = JSON.parse(raw);
    const lr = db.meta && db.meta.lastRound;
    if (!lr) throw new Error('meta.lastRound 缺失');
    for (const mod of ['calc', 'model']) {
      const r = lr[mod];
      if (!r || !Array.isArray(r.sigs) || !r.sigs.length) throw new Error(mod + ' 的 lastRound 没有 sigs');
      if (!Array.isArray(r.kinds) || !r.kinds.length) throw new Error(mod + ' 的 lastRound 没有 kinds');
      if (!(r.at > 0)) throw new Error(mod + ' 的 lastRound 没有 at');
    }
  });
  step('draw 按 kind 过滤', () => {
    for (const k of ['lever', 'armdraw', 'rope', 'wire']) {
      for (let i = 0; i < 5; i++) {
        const q = pt.PT.gen('draw', k, 1000 + i * 7919);
        if (q.kind !== k) throw new Error('gen(draw,' + k + ') 返回了 ' + q.kind);
      }
    }
    pt.startSession('draw', 'rope', 2);
    for (let i = 0; i < 2; i++) {
      if (pt.S.q.kind !== 'rope') throw new Error('startSession(draw,rope) 抽到 ' + pt.S.q.kind);
      if (i === 0) pt.next();
    }
    pt.go('today');
  });

  /* 手绘力臂：专项出题 / 画线提交 / 判对 / 走到总结（画线用测试钩子模拟，pointer 事件不在桩内测） */
  step('手绘力臂出题与判分', () => {
    pt.startSession('draw', 'armdraw', 2);
    let guard = 0;
    while (pt.S.view === 'practice' && guard++ < 8) {
      const q = pt.S.q;
      if (q.kind !== 'armdraw') throw new Error('专项抽到了 ' + q.kind);
      if (!q.fields[0] || q.fields[0].type !== 'drawline') throw new Error('不是手绘题');
      fillCorrect(pt, dom.doc, q);
      pt.submit();
      if (!pt.S.res || !pt.S.res.ok) throw new Error('手绘正确解被判错：' + q.id);
      pt.next();
    }
    if (pt.S.view !== 'summary') throw new Error('手绘一轮没走到总结（view=' + pt.S.view + '）');
    pt.go('today');
  });

  /* 画清力臂专项：5 题混合队列，认概念→判断→手绘，正确解全判对并走到总结 */
  step('画清力臂专项队列', () => {
    pt.startArmFocus();
    const kinds = [];
    let guard = 0;
    while (pt.S.view === 'practice' && guard++ < 10) {
      const q = pt.S.q;
      kinds.push(q.fields[0].type);
      fillCorrect(pt, dom.doc, q);
      pt.submit();
      if (!pt.S.res || !pt.S.res.ok) throw new Error('专项题正确解被判错：' + q.id);
      pt.next();
    }
    if (pt.S.view !== 'summary') throw new Error('专项没走到总结');
    if (kinds.join(',') !== 'choice,choice,choice,drawline,drawline') throw new Error('专项题型顺序不对：' + kinds.join(','));
    pt.go('today');
  });

  /* 知识覆盖面（2026-11-23）：记录带题目指纹，题量分母来自 core 的 POOLS */
  step('覆盖率：记录带题目指纹', () => {
    pt.clearAll();
    pt.startSession('draw', 'lever', 2);   /* draw.lever 固定 2 道 */
    let guard = 0;
    while (pt.S.view === 'practice' && guard++ < 6) {
      fillCorrect(pt, dom.doc, pt.S.q);
      pt.submit();
      if (!pt.S.res || !pt.S.res.ok) throw new Error('正确解被判错');
      pt.next();
    }
    const rs = pt.db().recs;
    if (!rs.length || !rs[0].sig) throw new Error('记录里没有 sig 字段');
    if (new Set(rs.map((r) => r.sig)).size !== rs.length) throw new Error('两道不同的作图题指纹撞了');
    const c = pt.cover('draw', 'lever');
    if (c.pool !== 2) throw new Error('draw.lever 容量应为 2，实际 ' + c.pool);
    if (c.done !== 2 || c.pct !== 100) throw new Error('做完 2 道应 2/2 100%，实际 ' + c.done + '/' + c.pool + ' ' + c.pct + '%');
  });

  step('题型卡显示情境覆盖比例', () => {
    pt.go('draw');
    const txt = textOf(dom.app);
    if (!/情境 \d+\/\d+/.test(txt)) throw new Error('题型卡没有「情境 a/b」');
    /* 2026-12-12 补 lampcircuit 2 情境后，draw 五类共 2+2+2+3+2=11 个情境 */
    if (!/情境覆盖 2\/11/.test(txt)) throw new Error('模块头没有「情境覆盖 2/11」（draw 五类各 2/2/2/3/2，共 11 个情境）');
  });

  step('练未覆盖：只出没做过的题', () => {
    pt.clearAll();
    pt.startSession('draw', 'lever', 1);
    const first = pt.PT.sigOf(pt.S.q);
    fillCorrect(pt, dom.doc, pt.S.q);
    pt.submit();
    pt.next();
    const c = pt.cover('draw', 'lever');
    if (c.done !== 1 || c.open !== 1) throw new Error('做完 1 道后应 1 道待覆盖，实际 ' + c.done + '/' + c.pool);
    pt.startNocover('draw', 'lever');
    if (pt.S.view !== 'practice') throw new Error('专练未覆盖没进入练习');
    if (pt.PT.sigOf(pt.S.q) === first) throw new Error('专练未覆盖又出了刚做过的那道');
    fillCorrect(pt, dom.doc, pt.S.q);
    pt.submit();
    pt.next();
    const before = dom.alerts.length;
    pt.startNocover('draw', 'lever');
    if (dom.alerts.length === before) throw new Error('题型全覆盖后没有给出「都做过了」的提示');
  });

  /* 回归：只剩最后 1 个「情境」时，「练未覆盖」必须每次都能抽到它。
     旧实现按题干随机试 400 个 seed 去撞，calc.qheat（270 条题干 / 3 个情境）
     剩 1 个情境时约 1/4 会撞空，于是被判成「做完了」。
     改成按情境算之后，这条同时守住两件事：分母真的是情境数、且 270 条题干
     不能把「只剩 1 个情境」遮住。 */
  step('只剩 1 个情境时未覆盖不漏判', () => {
    pt.clearAll();
    const all = pt.PT.enumerateKind('calc', 'qheat');
    if (all.length < 100) throw new Error('calc.qheat 只枚举到 ' + all.length + ' 道，测试前提不成立');
    const bySkel = new Map();
    all.forEach((it) => { if (!bySkel.has(it.skel)) bySkel.set(it.skel, it); });
    const groups = Array.from(bySkel.values());
    if (groups.length < 2) throw new Error('calc.qheat 只有 ' + groups.length + ' 个情境，测试前提不成立');
    const last = groups[groups.length - 1];
    const db = pt.db();
    groups.slice(0, groups.length - 1).forEach((it) => {
      db.recs.push({ ts: Date.now(), mod: 'calc', kind: 'qheat', kn: '热量计算', ok: true, got: 1, total: 1,
        sec: 20, hint: false, mode: 'new', steps: 1, qid: 'calc.qheat', sig: it.key, skel: it.skel });
    });
    const c = pt.cover('calc', 'qheat');
    if (c.done !== groups.length - 1 || c.open !== 1) {
      throw new Error('预置 ' + (groups.length - 1) + ' 个情境后应只剩 1 个，实际 ' + c.done + '/' + c.pool);
    }
    if (c.pool !== groups.length) throw new Error('覆盖率分母 ' + c.pool + ' ≠ 实际情境数 ' + groups.length);
    for (let i = 0; i < 30; i++) {
      pt.startNocover('calc', 'qheat');
      if (pt.S.view !== 'practice') throw new Error('第 ' + (i + 1) + ' 次「练未覆盖」被判成做完了（其实还剩 1 个情境）');
      if (pt.PT.skelOf(pt.S.q) !== last.skel) throw new Error('只剩 1 个情境却抽到了别的');
    }
  });

  step('报告页知识覆盖面', () => {
    pt.go('report');
    const txt = textOf(dom.app);
    if (!/知识覆盖面/.test(txt)) throw new Error('报告页没有「知识覆盖面」');
    if (!/全科 \d+ \/ \d+/.test(txt)) throw new Error('没有全科合计');
  });

  /* 审查后回归（2026-11-13）：例题/回炉/空提交/题池 */
  step('审查后回归', () => {
    // 例题页 submit 不能写记录
    pt.startExample('calc', 'qheat');
    const n0 = pt.db().recs.length;
    pt.submit();
    if (pt.db().recs.length !== n0) throw new Error('例题页提交写入了记录');
    if (pt.S.example !== true) throw new Error('例题标记被清掉');

    // 回炉里用错模块开例题不抛错、不留脏状态
    pt.db().wrong['test|1'] = {
      id: 'test', mod: 'calc', kind: 'qheat', title: '测试', prompt: '测试题',
      fields: [{ type: 'num', ans: 1, label: 'x' }], ts: Date.now(), due: Date.now() - 1000, n: 1,
    };
    pt.startWrong();
    if (pt.S.mode !== 'wrong') throw new Error('回炉没进入 wrong 模式');
    pt.startExample('wrong', null); // 兜底应直接 return
    if (pt.S.example !== false) throw new Error('未知模块开例题留下了脏 example 标记');

    // 空提交不写记录、不进错题本
    pt.startSession('calc', null, 1);
    const n1 = pt.db().recs.length, w1 = Object.keys(pt.db().wrong).length;
    pt.submit();
    if (pt.db().recs.length !== n1) throw new Error('空提交写入了记录');
    if (Object.keys(pt.db().wrong).length !== w1) throw new Error('空提交进了错题本');

    // draw 按题型练题量受题池限制（每 kind 只有 2 道固定题）
    pt.startSession('draw', 'lever', 4);
    if (pt.S.sess.total !== 2) throw new Error('draw 按题型练题量应为 2，实际 ' + pt.S.sess.total);
    pt.go('today');
  });

  /* 回炉「跳过本题」顺补（2026-11-26）：难题跳过 → due 推到明天、连对保留，
     顺补一道本轮还没排过的错题，做题量不缩水；补位题答对不清连对。 */
  step('回炉跳过顺补', () => {
    const DB = pt.db();
    DB.wrong = {};
    pt.clearAll && 0;   /* 不清库：只清错题本，保留 recs */
    /* 先真答错 4 道，拿到内核自己认的错题键（wrongKey 含题图指纹，手搓条目会对不上） */
    for (let i = 0; i < 4; i++) {
      pt.startSession('calc', null, 1);
      const q = pt.S.q;
      q.fields.forEach((f, j) => {
        if (f.type === 'choice') { pt.S.choice[j] = (f.ans + 1) % f.options.length; return; }
        if (f.type === 'drawline') { pt.S.draw[j] = f.ans; return; }
        dom.doc.getElementById('in' + j + '_n').value = String(f.ans * 3 + 1);
      });
      pt.submit();
    }
    const keys = Object.keys(DB.wrong);
    if (keys.length !== 4) throw new Error('答错 4 道后错题本应有 4 条，实际 ' + keys.length);
    const now = Date.now();
    keys.slice(0, 3).forEach((k) => { DB.wrong[k].due = now - 1000; });   /* 3 道到期 */
    const laterKey = keys[3];                                            /* 1 道还没到期 → 补位来源 */
    const laterBefore = Object.assign({}, DB.wrong[laterKey]);

    pt.startWrong();
    if (pt.S.sess.total !== 3 || pt.S.sess.queue.length !== 3) {
      throw new Error('回炉轮应只取 3 道到期题，实际 ' + pt.S.sess.queue.length);
    }
    const curKey = Object.keys(DB.wrong).find((k) => DB.wrong[k] === pt.S.q);
    if (!curKey) throw new Error('当前回炉题在错题本里找不到对应键');
    pt.skipWrong();
    if (!DB.wrong[curKey]) throw new Error('跳过本题把错题删了（只能推 due）');
    if (!(DB.wrong[curKey].due > now)) throw new Error('跳过本题没把 due 推到明天');
    if (pt.S.sess.total !== 4 || pt.S.sess.queue.length !== 4) {
      throw new Error('跳过后没有顺补（total/queue 应各 +1，实际 ' + pt.S.sess.total + '/' + pt.S.sess.queue.length + '）');
    }
    if (pt.S.sess.skipped !== 1 || pt.S.sess.supplemented !== 1) throw new Error('跳过/顺补计数不对');
    const filler = pt.S.sess.queue[3];
    const fillerKey = Object.keys(DB.wrong).find((k) => DB.wrong[k] === filler);
    if (fillerKey !== laterKey) throw new Error('顺补的不是那道还没到期的错题：' + fillerKey);
    if (DB.wrong[laterKey].due !== laterBefore.due || DB.wrong[laterKey].okStreak !== laterBefore.okStreak) {
      throw new Error('顺补改动了补位题本身');
    }

    /* 走到补位题：答对 → 只记流水，连对/档位/due 都不动 */
    pt.S.sess.done = 3;
    pt.next();
    if (!pt.S.q || pt.S.early !== true) throw new Error('补位题没标 early（答对会把连对清零）');
    const n0 = DB.recs.length;
    fillCorrect(pt, dom.doc, pt.S.q);
    pt.submit();
    if (DB.recs.length !== n0 + 1) throw new Error('补位题作答没写作答流水');
    const laterAfter = DB.wrong[laterKey];
    if (!laterAfter) throw new Error('答对补位题把错题删了（没到期不能算掌握）');
    if (laterAfter.okStreak !== laterBefore.okStreak || laterAfter.lvl !== laterBefore.lvl || laterAfter.due !== laterBefore.due) {
      throw new Error('答对补位题动了连对/档位/due');
    }
    DB.wrong = {};
    pt.go('today');
  });

  /* 回炉闭环（2026-12-22，与数学同口径）：到期清零才打勾 / 低分题型排队首 /
     题型级只回炉本型 / 报告页按题型汇总与红灯清单。 */
  step('回炉闭环：清零打勾+低分优先+题型级', () => {
    const DB = pt.db();
    DB.wrong = {}; DB.recs = [];
    const now = Date.now();
    const mk = (k, kind, dueOff) => ({
      key: k, id: 'calc.' + kind, qid: 'calc.' + kind + '.x', mod: 'calc', kind: kind, title: k,
      prompt: '测试错题 ' + k, fields: [{ type: 'num', ans: 1, label: '答案' }],
      due: now + dueOff, n: 1, lvl: 1, okStreak: 0, lastAt: now, ts: now,
      explain: '解析', tip: '提示'
    });
    /* low 得分率 0%、high 得分率 100%；low 的 due 更晚，仍应排队首 */
    for (let i = 0; i < 2; i++) {
      DB.recs.push({ ts: now, mod: 'calc', kind: 'low', ok: false, got: 0, total: 1, mode: 'new' });
      DB.recs.push({ ts: now, mod: 'calc', kind: 'high', ok: true, got: 1, total: 1, mode: 'new' });
    }
    DB.wrong['k-low'] = mk('k-low', 'low', -3600e3 * 5);
    DB.wrong['k-high'] = mk('k-high', 'high', -3600e3 * 10);
    pt.go('today');
    const taskRows = () => (dom.app.children[0] && dom.app.children[0].children || [])
      .filter((c) => /(^|\s)task(\s|$)/.test(c._cls || ''));
    let rows = taskRows();
    const wrongRow = () => rows[rows.length - 1];
    if (!/到期 2 题 · 清零才打勾/.test(textOf(wrongRow()))) {
      throw new Error('今日任务没提示「到期 2 题 · 清零才打勾」，实际：' + textOf(wrongRow()) +
        ' | due=' + Object.keys(DB.wrong).map((k) => k + ':' + DB.wrong[k].due).join(','));
    }
    if (/(^|\s)done(\s|$)/.test(wrongRow()._cls || '')) throw new Error('到期未清零时错题回炉却打了勾');
    pt.startWrong();
    if (pt.S.sess.queue[0].kind !== 'low') throw new Error('低分题型没排到队首，实际 ' + pt.S.sess.queue[0].kind);
    pt.skipWrong();
    pt.go('today');
    rows = taskRows();
    if (/(^|\s)done(\s|$)/.test(wrongRow()._cls || '')) throw new Error('做了 1 道回炉就打勾了（应到期清零才打勾）');
    pt.startWrong('calc.high');
    if (pt.S.sess.queue.length !== 1 || pt.S.sess.queue[0].kind !== 'high') {
      throw new Error('题型级回炉没只抽 calc.high，实际 ' + JSON.stringify(pt.S.sess.queue.map((x) => x.kind)));
    }
    pt.go('report');
    const rep = dom.app.children.map(textOf).join(' ');
    if (!/错题本 · 按题型汇总/.test(rep) || !/低分且从未回炉/.test(rep)) {
      throw new Error('报告页缺少按题型汇总或红灯清单');
    }
    /* 存量弹性容量：52 条到期每轮最多 15 道，配「再来」追平积压 */
    for (let i = 0; i < 52; i++) DB.wrong['bulk-' + i] = mk('bulk-' + i, 'low', -3600e3 * (i + 1));
    pt.startWrong();
    if (pt.S.sess.total !== 15) throw new Error('52 条存量每轮应为 15 道，实际 ' + pt.S.sess.total);
    DB.wrong = {}; DB.recs = [];
    pt.go('today');
  });

  /* 今日任务统一数学逻辑（2026-12-08）：
     题单冻结 / 覆盖优先 / 整卷换未覆盖情境 / 读数每天有 / 错题回炉最后 / 部分完成续做。
     旧实现每次点「开始」现场随机，这几条全都测不出来 —— 所以先钉住「同一天一套」。 */
  function clearPlan() {
    const DB = pt.db();
    DB.recs.length = 0;
    if (DB.meta) { delete DB.meta.dayPlan; delete DB.meta.firstSeen; }
  }
  function queueSigs() { return (pt.S.sess.queue || []).map((q) => pt.PT.sigOf(q)); }

  step('今日任务：顺序与配比', () => {
    const PT = pt.PT;
    clearPlan();
    pt.go('today');
    const card = dom.app.children[0];
    if (!card) throw new Error('今日任务卡没渲染');
    const rows = card.children.filter((c) => /(^|\s)task(\s|$)/.test(c._cls || ''));
    const labels = rows.map((r) => textOf(r));
    if (rows.length < 4) throw new Error('任务行只有 ' + rows.length + ' 条');
    if (!/算到底/.test(labels[0])) throw new Error('第 1 步不是算到底：' + labels[0]);
    if (!/错题回炉/.test(labels[labels.length - 1])) throw new Error('最后一步不是错题回炉：' + labels[labels.length - 1]);
    const hasRead = labels.some((t) => /读数/.test(t));
    if (!hasRead) throw new Error('今天没有读数步骤（读数应当每天都练）');
    const plan = pt.planPeek(0, 'calc');
    const hasDraw = labels.some((t) => /作图判断/.test(t));
    if (hasDraw !== !!plan.drawDay) throw new Error('作图判断的出现与否和单双日不符（drawDay=' + plan.drawDay + '）');
    /* 副标题必须列题型名，不能只有「热身/覆盖最少」这类空话 */
    const readRow = labels.filter((t) => /读数/.test(t))[0];
    if (!/量程|分度值|读数|电流表|电压表|温度计|弹簧|变阻箱|U-I|传感器/.test(readRow)) {
      throw new Error('读数卡副标题没列题型名：' + readRow);
    }
    if (plan.calc.n !== 4 || plan.amount.n !== 4 || plan.model.n !== 3 || plan.read.n !== 2) {
      throw new Error('配比不对：' + JSON.stringify({ calc: plan.calc.n, amount: plan.amount.n, model: plan.model.n, read: plan.read.n }));
    }
    if (plan.read.kinds.length !== 2) throw new Error('读数不是 2 类各 1 题');
    /* 题单完整性：每道题都必须带 mod/kind，且 kind 落在本轮计划里。
       数学那边就是漏了这一步 —— 今日任务的大题前两步作答记录 kind 为空，
       该模块覆盖率永远是 0，覆盖优先就永远挑同样 3 个得分点（数学侧已修，这里钉住物理不再犯）。 */
    PT.DAILY_ORDER.forEach((modId) => {
      const p = plan[modId];
      if (!p || !p.n) return;
      const qs = PT.dailyQueue(plan, modId);
      if (qs.length !== p.n) throw new Error(modId + ' 题单题数 ' + qs.length + '≠' + p.n);
      const ids = PT.kindsOf(modId);
      qs.forEach((q) => {
        if (q.mod !== modId) throw new Error(modId + ' 题单里混进了 ' + q.mod);
        if (!q.kind) throw new Error(modId + ' 题单有题没带 kind（该模块覆盖率会永远是 0）');
        if (ids.indexOf(q.kind) < 0) throw new Error(modId + ' 题单的 kind=' + q.kind + ' 不在题型表里');
        if (p.kinds.indexOf(q.kind) < 0) throw new Error(modId + ' 题单的 kind=' + q.kind + ' 不在本轮计划里');
      });
    });
  });

  step('今日任务：单双日（读数每天有、作图单日加）', () => {
    const PT = pt.PT;
    const hist = { done: {}, last: {} };
    const odd = PT.planForDay('2026-12-7', hist);      /* 单日 */
    const even = PT.planForDay('2026-12-8', hist);     /* 双日 */
    if (!odd.drawDay || even.drawDay) throw new Error('单双日判断错了');
    if (odd.read.n !== 2 || even.read.n !== 2) throw new Error('读数不是每天都 2 题');
    if (odd.draw.n !== 2) throw new Error('单日作图不是 2 题：' + odd.draw.n);
    if (even.draw.n !== 0) throw new Error('双日不该有作图题：' + even.draw.n);
    const qs = PT.dailyQueue(odd, 'draw');
    if (qs.length !== 2) throw new Error('单日作图题单不是 2 题：' + qs.length);
    qs.forEach((q) => { if (q.mod !== 'draw') throw new Error('作图题单混进了别的模块：' + q.mod); });
    if (new Set(qs.map((q) => PT.sigOf(q))).size !== 2) throw new Error('作图题单出现重复题');
    /* 单双日只影响作图；其余模块题量不许跟着变 */
    ['calc', 'amount', 'model', 'read'].forEach((m) => {
      if (odd[m].n !== even[m].n) throw new Error(m + ' 的题量被单双日影响了');
    });
  });

  step('今日任务：同一天一套（冻结）', () => {
    const DB = pt.db();
    clearPlan();
    pt.startDaily('calc');
    const a = queueSigs();
    if (a.length !== 4) throw new Error('算到底题单不是 4 题：' + a.length);
    if (new Set(a).size !== a.length) throw new Error('同一套内出现重复题面');
    /* 把这一套用到的题型刷成「已经练过很多」：覆盖度明显变了，
       冻结着的题单必须还是原来那套（否则就成了「每次开始都现场重算」）。 */
    pt.planRound(0, 'calc').calc.kinds.forEach((id) => {
      for (let i = 0; i < 5; i++) {
        DB.recs.push({ mod: 'calc', kind: id, ok: true, ts: Date.now() - 1e6, skel: 'fake|' + id + '|' + i, sig: 'fake|' + id + '|' + i });
      }
    });
    pt.startDaily('calc');
    const b = queueSigs();
    if (a.join() !== b.join()) throw new Error('覆盖度变了以后同一天的题单跟着变了（没冻结）');
  });

  step('今日任务：覆盖优先', () => {
    const PT = pt.PT, DB = pt.db();
    clearPlan();
    const kinds = PT.moduleById('calc').kinds.map((k) => k.id);
    const cold = kinds[kinds.length - 1];
    kinds.slice(0, -1).forEach((id) => {
      DB.recs.push({ mod: 'calc', kind: id, ok: true, ts: Date.now(), skel: 'fake|' + id, sig: 'fake|' + id });
    });
    const plan = pt.planRound(0, 'calc');
    if (plan.calc.kinds.indexOf(cold) < 0) throw new Error('没练过的题型「' + cold + '」没进今日题单：' + plan.calc.kinds.join(','));
    if (new Set(plan.calc.kinds).size !== 4) throw new Error('算到底不是 4 类各 1 题');
  });

  step('今日任务：整卷换未覆盖情境', () => {
    const PT = pt.PT, DB = pt.db();
    clearPlan();
    /* calc.qheat 有 3 个情境 / 270 道变体：盖住 2 个，只留 1 个没见过的。
       同时把其它 17 类刷到 done=3（假 skel，不影响真实情境覆盖），
       让 qheat 的 done=2 严格最小 —— 否则覆盖优先会把 qheat 排到后面，测不到这一条。 */
    const list = PT.enumerateKind('calc', 'qheat');
    const skels = Array.from(new Map(list.map((it) => [it.skel, it])).values());
    if (skels.length !== 3) throw new Error('calc.qheat 情境数变了（' + skels.length + '），测试前提不成立');
    const keep = skels[skels.length - 1];
    skels.slice(0, -1).forEach((it) => {
      DB.recs.push({ mod: 'calc', kind: 'qheat', ok: true, ts: Date.now(), skel: it.skel, sig: it.key });
    });
    PT.moduleById('calc').kinds.forEach((k) => {
      if (k.id === 'qheat') return;
      for (let i = 0; i < 3; i++) {
        DB.recs.push({ mod: 'calc', kind: k.id, ok: true, ts: Date.now() - 1e6, skel: 'fake|' + k.id + '|' + i, sig: 'fake|' + k.id + '|' + i });
      }
    });
    pt.startDaily('calc');
    const qs = pt.S.sess.queue;
    if (qs.length !== 4) throw new Error('题单不是 4 题：' + qs.length);
    const qheatQs = qs.filter((q) => q.kind === 'qheat');
    if (!qheatQs.length) throw new Error('qheat 没进题单（覆盖优先没按 done 最小挑）');
    if (PT.skelOf(qheatQs[0]) !== keep.skel) throw new Error('qheat 没用上剩下的那个未覆盖情境');
    const sks = qs.map((q) => PT.skelOf(q));
    if (new Set(sks).size !== sks.length) throw new Error('同一套里两道题撞了同一个情境');
  });

  step('今日任务：部分完成续做 + 换轮', () => {
    const PT = pt.PT;
    clearPlan();
    pt.startDaily('calc');
    const full = queueSigs();
    const answered = [];
    for (let i = 0; i < 2; i++) {
      const q = pt.S.q;
      answered.push(PT.sigOf(q));
      fillCorrect(pt, dom.doc, q);
      pt.submit();
      if (!pt.S.res || !pt.S.res.ok) throw new Error('正确解被判错：' + (q.id || '?'));
      pt.next();
    }
    if (pt.S.sess.done !== 2) throw new Error('只做了 ' + pt.S.sess.done + ' 题');
    /* 中途退出再进：只出没做过的那 2 题，不把做过的再放一遍 */
    pt.go('today');
    const rows = dom.app.children[0].children.filter((c) => /(^|\s)task(\s|$)/.test(c._cls || ''));
    const calcRow = rows.map((r) => textOf(r)).filter((t) => /算到底/.test(t))[0] || '';
    if (!/已做 2\/4/.test(calcRow)) throw new Error('卡片没显示「已做 2/4」：' + calcRow);
    pt.startDaily('calc');
    const rest = queueSigs();
    if (rest.length !== 2) throw new Error('续做应只剩 2 题，实际 ' + rest.length);
    rest.forEach((s) => { if (answered.indexOf(s) >= 0) throw new Error('做过的题又出了一遍'); });
    if (rest.join() !== full.slice(2).join()) throw new Error('续做的不是原题单剩下的那两题');
    /* 做完这一轮 → 轮次 +1，下一轮换一批没练过的题型 */
    for (let i = 0; i < 2; i++) {
      fillCorrect(pt, dom.doc, pt.S.q);
      pt.submit();
      pt.next();
    }
    if (pt.roundOf('calc') !== 1) throw new Error('做完一轮后轮次不是 1：' + pt.roundOf('calc'));
    pt.startDaily('calc');
    const r2 = queueSigs();
    if (r2.length !== 4) throw new Error('第 2 轮题单不是 4 题：' + r2.length);
    if (r2.filter((s) => full.indexOf(s) >= 0).length) throw new Error('第 2 轮还在出第 1 轮的题（没按最新覆盖度重选）');
    pt.go('today');
  });

  /* 每个模块都要能「做一半退出 → 下次只出剩下的」。原来只测了 calc，
     但各模块题量不同（算到底 4 / 认量 4 / 认模型 3 / 读数 2 / 作图 2），
     分母写错（比如拿 DAILY_N 当分母）只会在某些模块上翻车，必须逐个走一遍。 */
  step('今日任务：每个模块都能部分完成续做', () => {
    const PT = pt.PT;
    const log = [];
    PT.DAILY_ORDER.forEach((modId) => {
      const n = pt.planPeek(0, modId)[modId].n;
      if (!n) return;                                  /* 双日没有作图 */
      clearPlan();
      pt.startDaily(modId);
      const full = queueSigs();
      if (full.length !== n) throw new Error(modId + ' 首轮题单不是 ' + n + ' 题：' + full.length);
      const k = Math.max(1, Math.floor(n / 2));        /* 做一半就退出 */
      for (let i = 0; i < k; i++) {
        fillCorrect(pt, dom.doc, pt.S.q);
        pt.submit();
        pt.next();
      }
      pt.go('today');
      pt.startDaily(modId);
      const rest = queueSigs();
      if (rest.length !== n - k) throw new Error(modId + ' 续做应剩 ' + (n - k) + ' 题，实际 ' + rest.length);
      rest.forEach((s) => { if (full.slice(0, k).indexOf(s) >= 0) throw new Error(modId + ' 续做又把做过的题出了一遍'); });
      if (rest.join() !== full.slice(k).join()) throw new Error(modId + ' 续做的不是原题单剩下的那几题');
      /* 把剩下的做完 → 这一轮凑满 → 轮次 +1，下次进来就是新一轮 */
      for (let i = 0; i < rest.length; i++) { fillCorrect(pt, dom.doc, pt.S.q); pt.submit(); pt.next(); }
      if (pt.roundOf(modId) !== 1) throw new Error(modId + ' 做完一轮后轮次不是 1：' + pt.roundOf(modId));
      log.push(modId + ' ' + k + '/' + n + '→剩' + rest.length);
    });
    if (log.length < 3) throw new Error('可测模块太少：' + log.join(' '));
    pt.go('today');
  });

  /* 今日任务答题页直接加练：最后一题反馈区有「加练一轮」，点击进下一轮（跳过 summary）；
     普通轮不出现此按钮。 */
  step('今日任务：最后一题可直接加练下一轮', () => {
    const findBtnEl = (n, frag) => {
      if (!n) return null;
      if (n.tagName === 'BUTTON' && textOf(n).indexOf(frag) >= 0) return n;
      for (const c of n.children || []) { const r = findBtnEl(c, frag); if (r) return r; }
      return null;
    };
    clearPlan();
    pt.startDaily('calc');
    const before = pt.roundOf('calc');
    const total = pt.S.sess.total;
    for (let i = 0; i < total; i++) {
      fillCorrect(pt, dom.doc, pt.S.q);
      pt.submit();
      if (!pt.S.res || !pt.S.res.ok) throw new Error('物理加练断言：答对却被判错 ' + (pt.S.q.kind || '?'));
      if (i < total - 1) pt.next();
    }
    const btn = findBtnEl(dom.app, '加练一轮');
    if (!btn) throw new Error('物理今日任务最后一题没有「加练一轮」按钮');
    btn.click();
    if (pt.S.view !== 'practice' || !pt.S.sess.daily) throw new Error('物理加练没进下一轮今日题单');
    if (pt.roundOf('calc') <= before) throw new Error('物理加练后轮次没递增：' + before + ' → ' + pt.roundOf('calc'));
    pt.startSession('calc', null, 2);
    fillCorrect(pt, dom.doc, pt.S.q); pt.submit();
    if (findBtnEl(dom.app, '加练一轮')) throw new Error('物理普通轮错误出现「加练一轮」');
    pt.go('today');
  });

  /* 旧错题快照补题图（2026-12-20）：补图前的 read.sensorpoint 快照没有 fig / figBefore，
     回炉时看不到图。repairWrongBook 按题干补图并重排 key，回炉答题前就能看到题图。
     2026-12-21 nav 模块删除：nav 旧快照走 shim（返回 null），不再在这里造 nav 题。 */
  step('旧错题快照补题图（传感器曲线答题前可见）', () => {
    const DB = pt.db();
    DB.wrong = {};
    const sources = [ { cur: pt.PT.gen('read', 'sensorpoint', 5 * 7919 + 13), mod: 'read' } ];
    sources.forEach(({ cur, mod }) => {
      const oldKey = cur.id + '|' + cur.prompt.slice(0, 60) + '|';   /* 旧 key：figSig 为空 */
      DB.wrong[oldKey] = {
        id: cur.id, qid: cur.id,
        mod: mod, kind: cur.kind, title: cur.title,
        prompt: cur.prompt, fields: cur.fields, explain: cur.explain, tip: cur.tip, kp: cur.kp,
        ts: Date.now() - 86400e3, due: Date.now() - 1000, n: 1
      };
    });
    const fixed = pt.repairWrongBook(DB.wrong);
    if (fixed !== sources.length) throw new Error('repairWrongBook 应修 ' + sources.length + ' 条，实际 ' + fixed);
    const ws = Object.values(DB.wrong);
    if (ws.length !== sources.length) throw new Error('补图重排 key 后条目数变了：' + ws.length);
    ws.forEach((w) => {
      if (!w.fig || w.figBefore !== true) throw new Error(w.id + ' 补图后仍缺 fig / figBefore');
      if (!/rbox|iugraph|sensorpoint/.test(JSON.stringify(w.fig))) throw new Error(w.id + ' 补回的图类型不对');
      const k = Object.keys(DB.wrong).find((x) => DB.wrong[x] === w);
      if (!/\|.+\|.+\}$/.test(k)) throw new Error('补图后 key 没带上图指纹：' + k);
      pt.startOneWrong(w);
      if (!pt.S.q || pt.S.q.kind !== w.kind) throw new Error('startOneWrong 没切到 ' + w.kind);
      if (textOf(dom.app).indexOf('看图作答') < 0) throw new Error(w.kind + ' 回炉答题前没有「看图作答」题图块');
      let hasSvg = false;
      (function walk(n) {
        if (!n) return;
        if (n._html && String(n._html).indexOf('<svg') === 0) hasSvg = true;
        (n.children || []).forEach(walk);
      })(dom.app);
      if (!hasSvg) throw new Error(w.kind + ' 回炉答题前没渲染出 SVG 题图');
      /* 答对后 reviewAnswer 要按重排后的 key 找回同一条错题并重排 due */
      fillCorrect(pt, dom.doc, pt.S.q);
      pt.submit();
      if (!pt.S.res || !pt.S.res.ok) throw new Error(w.kind + ' 正确解被判错');
      const k2 = Object.keys(DB.wrong).find((x) => DB.wrong[x] === w);
      if (!k2) throw new Error(w.kind + ' 答对后错题条目丢了（重排后的 key 没对上）');
      if (!(DB.wrong[k2].due > Date.now())) throw new Error(w.kind + ' 答对后没重排 due（reviewAnswer 没找回旧条目）');
    });
    DB.wrong = {};
    pt.go('today');
  });

  /* 快捷导航深链：另起一个 DOM 桩，验证 #view=模块&kind=题型 会直接开练 */
  function bootWith(hash) {
    const d = makeDom(hash);
    vm.createContext(d.ctx);
    vm.runInContext(coreM[1], d.ctx, { filename: '物理闪练卡.core.js' });
    const review = html.match(/<script id="review">([\s\S]*?)<\/script>/);
    vm.runInContext(review[1], d.ctx, { filename: '物理闪练卡.review.js' });
    vm.runInContext(uiM[1], d.ctx, { filename: '物理闪练卡.ui.js' });
    return d.ctx.__pt;
  }
  step('深链直接开练指定题型', function () {
    const p = bootWith('#view=calc&kind=csolve&n=4');
    if (p.S.view !== 'practice' || !p.S.sess || p.S.sess.mod !== 'calc' || p.S.sess.kind !== 'csolve') {
      throw new Error('深链没有进入 calc.csolve：view=' + p.S.view);
    }
    if (p.S.sess.total !== 4) throw new Error('深链 n=4 没生效：total=' + p.S.sess.total);
  });
  step('深链 act=example 先看例题', function () {
    const p = bootWith('#view=model&kind=atom&act=example');
    /* 例题用随机种子出 atom 变体，有的变体题干是「带电小球靠近两根棒」，不含原子/质子字样，
       因此只校验确实进了例题态且题目有效，不依赖某次随机题干的关键词。 */
    if (p.S.view !== 'practice' || !p.S.example || !p.S.q || !p.S.q.prompt || !(p.S.q.fields || []).length) {
      throw new Error('深链没有打开原子结构例题');
    }
  });
  step('深链非法题型静默落回模块页', function () {
    const p = bootWith('#view=read&kind=nosuchkind');
    if (p.S.view !== 'read' || p.S.sess) throw new Error('非法 kind 污染了做题状态：view=' + p.S.view);
  });

  const okN = steps.filter(Boolean).length;
  if (okN !== steps.length || steps.length !== 36) {
    console.error('✗ --ui ' + okN + '/' + steps.length + ' 项通过');
    process.exit(1);
  }
  console.log("✓ --ui " + steps.length + " 项全部通过");
}

/* ============================================================
   pools 模式：重扫题库容量，和 core 里 POOLS 表逐项比对
   ============================================================ */
function runPools() {
  const P = { console };
  vm.createContext(P);
  vm.runInContext(coreM[1], P, { filename: '物理闪练卡.core.js' });
  const PT = P.PT;
  const SCAN = 3000;
  const fails = [];
  let fixedKinds = 0, fixedTotal = 0, skelTotal = 0, openKinds = 0;
  PT.modules.forEach((m) => {
    (m.kinds || []).forEach((k) => {
      const seen = new Set(), seenSkel = new Set();
      for (let s = 1; s <= SCAN; s++) {
        let q;
        try { q = PT.gen(m.id, k.id, s * 7919 + 13); } catch (e) { continue; }
        if (q && q.prompt) { seen.add(PT.sigOf(q)); seenSkel.add(PT.skelOf(q)); }
      }
      const want = PT.kindPool(m.id, k.id), got = seen.size;
      const wantSkel = PT.kindSkel(m.id, k.id);
      if (want === -1) {
        if (got < 200) fails.push(`${m.id}.${k.id} 表里标 ∞，实测只 ${got} 道（应改成固定数）`);
        if (wantSkel !== -1) fails.push(`${m.id}.${k.id} 题干标为不限（-1），SKELS 应是 -1，实际 ${wantSkel}`);
        openKinds++;
        return;
      }
      if (!want) { fails.push(`${m.id}.${k.id} 没有登记容量（实测 ${got}）`); return; }
      if (want !== got) fails.push(`${m.id}.${k.id} POOLS 表里 ${want}，实测 ${got}`);
      /* 页面「练未覆盖」走的是 core 的 enumerateKind，它枚举出的条数必须与 POOLS 相等：
         少了 → 覆盖 a/b 永远到不了 100%，且未覆盖题抽完一遍就提前收尾；多了 → 会出「没登记的题」。 */
      const enumN = PT.enumerateKind(m.id, k.id).length;
      if (enumN !== want) fails.push(`${m.id}.${k.id} 运行时只枚举到 ${enumN} 道，POOLS 是 ${want}`);
      /* 覆盖率的分母是情境数：SKELS 错了，「情境 a/b」就会说谎（百分比涨不动或虚高） */
      if (wantSkel !== seenSkel.size) fails.push(`${m.id}.${k.id} SKELS 表里 ${wantSkel} 个情境，实测 ${seenSkel.size}`);
      const enumSkel = new Set(PT.enumerateKind(m.id, k.id).map((it) => it.skel)).size;
      if (enumSkel !== wantSkel) fails.push(`${m.id}.${k.id} 运行时只枚举到 ${enumSkel} 个情境，SKELS 是 ${wantSkel}`);
      fixedKinds++; fixedTotal += got; skelTotal += seenSkel.size;
    });
  });
  console.log(`扫描：${PT.modules.length} 模块 · ${fixedKinds + openKinds} 类题型 · 每类 ${SCAN} 个 seed`);
  console.log(`固定池 ${fixedKinds} 类 / ${fixedTotal} 条题干 / ${skelTotal} 个情境；不设上限 ${openKinds} 类`);
  if (fails.length) {
    console.error('✗ 容量表漂移 ' + fails.length + ' 处（按实测数字改 core 里的 POOLS）：');
    fails.slice(0, 40).forEach((f) => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('✓ 容量表与实测一致');
}

if (UI_MODE) runUI();
else if (args.includes('pools')) runPools();
else runCore();

