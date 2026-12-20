#!/usr/bin/env node
// 物理闪练卡 · 导航快速练习（nav）回归网
//
// 用法：
//   node 物理/题库工具/check-nav.mjs         每类 40 个 seed（约 880 道）
//   node 物理/题库工具/check-nav.mjs 120     每类 120 个 seed
//
// 为什么单独一个脚本：nav 故意不进 PT.modules（今日任务 / 覆盖面 / check-training 只认 5 个动作模块），
// 所以 check-training 与 selfcheck 都不会碰这 22 道题。2026-12-02 就是这么漏掉了
// 「q16c 抽到 R=U=10 时答案 10 就写在题干里」这种退化。这个脚本只守 nav，不进 MODULES。
//
// 断言（任一红即退出码 1）：
//   ① nav 不进 MODULES、daily=false；
//   ② 每个考点的 ref 能在 NAV_QUIZ.rows 里找到对应题号，且该题确实失分
//      （白名单：第 24 题满分但仍建考点，因为要教「代入带单位」）；
//   ③ 出题：题干非空、无 undefined/NaN，字段齐全，title/explain/kp/tip 都在；
//   ④ 判分：正确解判对，每个字段的错误解判错；
//   ⑤ 详解六件套：why / steps(≥2) / traps(≥1) / model / tryIt / kp；
//   ⑥ 变式不退化：数值答案不得等于题干里已经出现的数（剔除 L₁/R₂/A₁、量程范围这类标识）；
//   ⑦ text 字段：多打空格/全角标点仍判对，无关答案判错；
//   ⑧ 题干说「如图」就必须有题图，且答题前显示（figBefore）；电阻箱 / I-U 图像也是题设图；
//      旧错题快照（缺 fig）由 PT.navFigPatch 按题干补回；
//   ⑨ minSec 档位：五道计算题 10 秒，其余落模块默认；
//   ⑩ 分组口径：计算题→进阶，选择/填空→基础（2026-12-02 收紧后不再按失分主观划分）。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '物理', '物理闪练卡.html');
const N = Number(process.argv[2]) || 40;
const DEGEN_N = Math.max(120, N * 3);
const CIRC = ['q16c', 'q21b', 'q23', 'q24a', 'q24b'];   // 需要列式计算的考点
const FULL_MARK_OK = ['q24a', 'q24b'];                   // 卷面满分、但仍建考点（教单位书写）

const html = readFileSync(FILE, 'utf8');
const coreM = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!coreM) {
  console.error('✗ 找不到 <script id="core">，文件结构被改坏了？');
  process.exit(1);
}

const ctx = { console };
vm.createContext(ctx);
try {
  vm.runInContext(coreM[1], ctx, { filename: '物理闪练卡.core.js' });
} catch (e) {
  console.error('✗ 核心脚本运行错误：' + e.message);
  process.exit(1);
}
const PT = ctx.PT;
if (!PT || typeof PT.gen !== 'function' || !PT.navModule) {
  console.error('✗ 没拿到 PT.gen / PT.navModule');
  process.exit(1);
}

const fails = [];
const failSet = new Set();
let dupFails = 0;
/* 同一类错误会在每个 seed 上重复触发，合并成一条，避免把真正的差异淹掉 */
const fail = (msg) => {
  if (failSet.has(msg)) { dupFails++; return; }
  failSet.add(msg);
  fails.push(msg);
};
const mod = PT.moduleById('nav');
const kinds = (mod && mod.kinds) || [];
const rows = (PT.navQuiz && PT.navQuiz.rows) || [];
const partOf = {};
rows.forEach((r) => { partOf[String(r.no)] = r.part; });
const gotOf = {};
rows.forEach((r) => { gotOf[String(r.no)] = { got: r.got, max: r.max }; });

/* ---------- ① 不进 MODULES ---------- */
if (PT.modules.some((m) => m.id === 'nav')) fail('nav 混进了 PT.modules（会让今日任务/覆盖面把它当正式模块）');
if (PT.navModule.daily !== false) fail('navModule.daily 不是 false');
if (!kinds.length) fail('拿不到 nav 的考点列表');

/* ---------- ② ref 与卷面失分对应 ---------- */
kinds.forEach((k) => {
  const m = /^(\d+)/.exec(String(k.ref || ''));
  if (!m) { fail(k.id + '：ref 不是以题号开头（ref=' + k.ref + '）'); return; }
  const no = m[1];
  const g = gotOf[no];
  if (!g) { fail(k.id + '：ref ' + k.ref + ' 在 NAV_QUIZ.rows 里找不到第 ' + no + ' 题'); return; }
  if (g.got >= g.max && FULL_MARK_OK.indexOf(k.id) < 0) {
    fail(k.id + '：第 ' + no + ' 题是满分（' + g.got + '/' + g.max + '），不该建考点');
  }
});

/* ---------- ③④⑤⑦⑧⑨⑩ 逐类出题 ---------- */
const seenIds = {};
let generated = 0;
const correctVal = (f) => (f.type === 'choice' ? f.ans : f.ans);
const wrongVal = (f) => {
  if (f.type === 'choice') return (Number(f.ans) + 1) % (f.options || []).length;
  if (f.type === 'num') return Number(f.ans) + 12345;
  return '完全不相关的答案';
};

kinds.forEach((k) => {
  if (seenIds[k.id]) fail('考点 id 重复：' + k.id);
  seenIds[k.id] = 1;

  const expectSec = CIRC.indexOf(k.id) >= 0 ? 10 : undefined;
  const seenPrompts = {};

  for (let i = 0; i < N; i++) {
    const seed = (i * 7919 + 13) | 0;
    let q;
    try {
      q = PT.gen('nav', k.id, seed);
    } catch (e) {
      fail(k.id + '（seed ' + seed + '）出题抛错：' + e.message);
      break;
    }
    generated++;
    if (!q || !q.prompt) { fail(k.id + '：题干为空'); break; }
    if (/undefined|NaN/.test(q.prompt)) fail(k.id + '：题干里出现 undefined/NaN');
    if (!q.fields || !q.fields.length) { fail(k.id + '：没有作答字段'); break; }
    if (!q.title) fail(k.id + '：缺 title');
    if (!q.explain || !q.explain.length) fail(k.id + '：缺 explain');
    if (!q.kp || !q.kp.length) fail(k.id + '：缺 kp（练习页题头会显示「新题」）');
    if (!q.tip) fail(k.id + '：缺 tip');
    if (!q.refLabel) fail(k.id + '：缺 refLabel（练习页「卷面：」一行拿不到出处）');
    seenPrompts[q.prompt] = 1;

    /* 判分自洽 */
    const okVals = q.fields.map(correctVal);
    const okRes = PT.judge(q, okVals);
    if (!okRes.ok) fail(k.id + '：标准答案被判错');
    q.fields.forEach((f, fi) => {
      const vals = okVals.slice();
      vals[fi] = wrongVal(f);
      if (PT.judge(q, vals).ok) fail(k.id + '：第 ' + (fi + 1) + ' 空的错误答案被判对');
    });

    /* text 归一化：多打空格 + 全角句号仍算对，无关答案算错 */
    q.fields.forEach((f, fi) => {
      if (f.type !== 'text') return;
      const std = String(f.ans);
      const vals = okVals.slice();
      vals[fi] = '　' + std + '。 ';
      if (!PT.judge(q, vals).ok) fail(k.id + '：text 字段「' + std + '」多打空格/标点后被判错');
    });

    /* 题图：题干说「如图」就必须有图且答前显示 */
    if (/如图|题图|图中|图电路/.test(q.prompt)) {
      var hasOptFig = q.fields.some(function (f) { return f.figs && f.figs.length; });
      if (!q.fig && !hasOptFig) fail(k.id + '：题干说「如图」却没有题图（选项图也算）');
      else if (q.fig && !q.figBefore) fail(k.id + '：题设图没设 figBefore，答题前看不见');
    }
    if (q.fig) {
      const svg = PT.svgFor(q);
      if (!svg || svg.length < 100) fail(k.id + '：题图 SVG 为空');
      else if (/NaN|undefined/.test(svg)) fail(k.id + '：题图 SVG 里出现 NaN/undefined');
    }
    /* 题干已写全条件的补图是答后验证图，不占答题屏（题图显示规范） */
    if (['q07', 'q12b', 'q20', 'q23', 'q24a', 'q24b'].includes(k.id) && q.figBefore) {
      fail(k.id + '：题干已写全条件，图应是答后验证图，不该 figBefore');
    }
    /* 12③ 电阻箱 / 21② I-U 图像是看图作答的题设图，答题前必须显示（2026-12-20 按孩子反馈改） */
    if (['q12c', 'q21b'].includes(k.id)) {
      if (!q.fig || !q.figBefore) fail(k.id + '：电阻箱 / I-U 图像是题设图，答题前就要看见（figBefore）');
      else if (!/rbox|iugraph/.test(String(q.fig.kind || q.fig.type))) fail(k.id + '：题图类型不对（' + (q.fig.kind || q.fig.type) + '）');
    }
    if (k.id === 'q12c') {
      /* 旋钮的读数要能从图上读出来：0–9 十个刻度都在，且不写「= 数字」的答案提示 */
      const svg = PT.svgFor(q);
      for (let dg = 0; dg < 10; dg++) {
        if (svg.indexOf('>' + dg + '</text>') < 0) { fail('q12c：电阻箱图缺刻度 ' + dg); break; }
      }
      if (/×1000 = \d|×100 = \d|×10 = \d|×1 = \d/.test(svg)) fail('q12c：电阻箱图把读数写在图上了');
    }
    /* q23 题干说 A1 干路、A2 测 R2 支路；parallel 图的 A₁/A₂ 正好相反，不能复用 */
    if (k.id === 'q23' && q.fig.kind !== 'nav23') {
      fail('q23：必须用 nav23 图（A₁ 干路、A₂ 在 R₂ 支路），不能用 parallel');
    }
    /* 第 10 题（试卷-02.jpg）：原卷是四张电路图选一张，不能退化成文字选项 */
    if (k.id === 'q10') {
      const f0 = q.fields[0];
      if (!f0.figs || f0.figs.length !== 4) fail('q10：四个选项必须都是电路图');
      else f0.figs.forEach((fg, fi) => {
        const svg = PT.svgFor({ fig: fg });
        if (!svg || svg.length < 100 || /NaN|undefined/.test(svg)) fail('q10：第 ' + (fi + 1) + ' 个选项图无效');
      });
      if (f0.ans !== 0) fail('q10：正确答案应是 A 图（串联测 L₁），实际下标 ' + f0.ans);
    }

    /* minSec 档位 */
    if (expectSec) {
      if (q.minSec !== expectSec) fail(k.id + '：计算题 minSec 应为 ' + expectSec + '，实际 ' + q.minSec);
    } else if (q.minSec !== undefined) {
      fail(k.id + '：不该带 minSec（只有 5 道计算题需要），实际 ' + q.minSec);
    }
  }

  /* ⑤ 详解六件套 */
  const L = PT.navLearn(k.id);
  if (!L) fail(k.id + '：没有 learn（「不会 · 看详解」会打不开）');
  else {
    if (!L.why) fail(k.id + '：learn 缺 why（这次为什么错）');
    if (!L.steps || L.steps.length < 2) fail(k.id + '：learn.steps 少于 2 步');
    if (!L.traps || !L.traps.length) fail(k.id + '：learn 缺 traps（易错步骤）');
    if (!L.model) fail(k.id + '：learn 缺 model（公式/模型）');
    if (!L.tryIt) fail(k.id + '：learn 缺 tryIt（配套练习）');
    if (!L.kp) fail(k.id + '：learn 缺 kp');
  }

  /* ⑩ 分组口径：按卷面题型 */
  const no = /^(\d+)/.exec(String(k.ref || ''))[1];
  const part = partOf[no];
  const wantAdv = part === '计算';
  const isAdv = /进阶/.test(k.group || '');
  if (wantAdv !== isAdv) {
    fail(k.id + '：第 ' + no + ' 题是「' + part + '」，应归' + (wantAdv ? '进阶' : '基础') + '组，实际「' + k.group + '」');
  }
});

/* ---------- ⑥ 变式不退化：答案不能照抄题干已有的数 ---------- */
function numbersIn(prompt) {
  const s = String(prompt)
    .replace(/[A-Za-z][\u2080-\u2089\d]+/g, ' ')   // L₁ / R2 / A1 / V1 这类标识
    .replace(/\d+(\.\d+)?\s*[～~—–-]\s*\d+(\.\d+)?/g, ' ');  // 0～3 A 这类量程范围
  return (s.match(/\d+(\.\d+)?/g) || []).map(Number);
}
let degen = 0;
const degenSample = [];
kinds.forEach((k) => {
  for (let i = 0; i < DEGEN_N; i++) {
    const q = PT.gen('nav', k.id, (i * 104729 + 7) | 0);
    const f = q.fields[0];
    if (f.type !== 'num') continue;      // 文字答案（短路 / b / L₂）不适用
    const ans = Number(f.ans);
    if (!isFinite(ans)) continue;
    const nums = numbersIn(q.prompt);
    if (nums.some((n) => Math.abs(n - ans) < 1e-9)) {
      degen++;
      if (degenSample.length < 3) degenSample.push(k.id + ' 答 ' + ans + '：' + q.prompt.slice(0, 46));
    }
  }
});
if (degen) {
  fail('变式退化 ' + degen + ' 例（答案直接写在题干里，可以照抄）：\n    ' + degenSample.join('\n    '));
}

/* ---------- ⑪ 旧错题快照补题图（2026-12-20） ---------- */
/* 12-06 前存的 nav 错题没有 fig / figBefore：navFigPatch 要按题干找回同参数变式的图 */
['q12c', 'q21b'].forEach((id) => {
  const q = PT.gen('nav', id, 5 * 7919 + 13);
  const p = PT.navFigPatch({ id: q.id, prompt: q.prompt });
  if (!p || !p.fig || JSON.stringify(p.fig) !== JSON.stringify(q.fig) || p.figBefore !== true) {
    fail(id + '：旧错题快照补题图失败（' + JSON.stringify(p) + '）');
  }
  /* 已经带图且一致的条目不该再改 */
  if (PT.navFigPatch(Object.assign({}, q, { fig: q.fig, figBefore: true })) !== null) {
    fail(id + '：已带图的错题快照不该被重复修补');
  }
});
if (PT.navFigPatch({ id: 'calc.qheat', prompt: 'x' }) !== null) fail('navFigPatch 不该改非 nav 错题');
if (PT.navFigPatch({ id: 'nav.q12c', prompt: '不存在的旧题干' }) !== null) fail('navFigPatch 题干对不上时应返回 null');
/* 验证图（答后）的旧条目补图后 figBefore 不能变成 true */
{
  const qv = PT.gen('nav', 'q12b', 5 * 7919 + 13);
  const pv = PT.navFigPatch({ id: qv.id, prompt: qv.prompt });
  if (!qv.fig || !pv || JSON.stringify(pv.fig) !== JSON.stringify(qv.fig) || pv.figBefore) {
    fail('q12b：验证图旧条目补图不对（' + JSON.stringify(pv) + '）');
  }
}
/* 旧错题题干里的数值变式（如 0/4/3/2）必须能找到对应图，扫一遍 q12c 的全部取值 */
{
  const probes = ['电阻箱四个旋钮依次为 ×1000 = 0、×100 = 6、×10 = 5、×1 = 7。接入电路的阻值是（　）Ω'];
  probes.forEach((prompt) => {
    const p = PT.navFigPatch({ id: 'nav.q12c', prompt: prompt });
    if (!p || !p.fig || p.fig.vals.join(',') !== '0,6,5,7') fail('q12c：旧题干变式补图对不上：' + JSON.stringify(p));
  });
}

/* ---------- 输出 ---------- */
const adv = kinds.filter((k) => /进阶/.test(k.group || '')).length;
console.log('考点：' + kinds.length + ' 类（基础 ' + (kinds.length - adv) + ' / 进阶 ' + adv + '），' +
  '出题 ' + generated + ' 道，退化扫描 ' + (kinds.length * DEGEN_N) + ' 次');
if (fails.length) {
  console.error('✗ nav 回归网未通过，共 ' + fails.length + ' 类错误' +
    (dupFails ? '（另有 ' + dupFails + ' 次同类重复已合并）' : '') + '：');
  fails.slice(0, 40).forEach((f) => console.error('  - ' + f));
  if (fails.length > 40) console.error('  … 还有 ' + (fails.length - 40) + ' 条');
  process.exit(1);
}
console.log('✓ 判分自洽 / 六件套齐全 / 题图齐全 / minSec 档位 / 分组与卷面题型一致 / 变式不退化');
