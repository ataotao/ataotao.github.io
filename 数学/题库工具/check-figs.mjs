#!/usr/bin/env node
// 数学闪练卡 · C 档讲题图几何自检
//
// 用法：node 数学/题库工具/check-figs.mjs
// 期望：末尾打印「✓ 讲题图自检通过」，退出码 0。
//
// 判据：docs/plans/闪练卡交互式讲题-开发规范-2026-12-07.md 4.2（fig.layers 硬规则）/ 4.4（probe）。
//
// 对每个声明 teach:'C' 的题型扫 200 个 seed，**只校验挂了 fig 的那些题**，断言：
//   ① probe 自洽：onCircle 里的点到圆心距离 = 画布半径 R，误差 ≤ 1e-6
//      （矢量图坐标由参数算出，没有栅格误差；不用像素容差）
//   ② 标注串逐字出现在题干与底图里 —— probe 说有、图上没有 = 谎报；
//      工厂把参数写错时，标注串在题干里找不到，当场红
//   ③ 所有元素（点 + 文字锚点 + 圆外接框）在 viewBox 内留 4 px
//   ④ layers 结构：layers[0] 是底图（无 ask/opts、不含面积填色、不含后面层的图层）；
//      layers[1..] 每层有 svg/ask，opts 2–3 个且恰有 1 个 ok:true，每个选项都有 t 与针对性 why；
//      ask ≤ 30 字、why ≤ 40 字；同一层的选项不许同文
//   ⑤ need 按《题图显示规范》：题干没写全的（twoans 两解、diam45）写 need:1，其余不写
//   ⑥ svgFor({ fig, step }) 逐层可画：step=0 只画底图且不压暗；step=k 压暗 k-1 层（底图不参与）
//   ⑦ fig 是「参数 → 图」的确定性函数：同一组标注串两次生成，fig 必须逐字节相同
//   ⑧ 讲题选项与判分答案不漂移：core 填的 probe.expect[i] 必须逐字等于第 i+1 层的正确项
//
// **变式可以不挂 fig**：sector 的「反求圆心角」「给弧长求面积」、arclen 的「给弧长反求圆心角」
// 底图必须画出被问的那个角，画了就是提前给答案 —— 这类变式由题型自己决定不挂 fig，
// teachOf 自动退回 B1。这里只要求「每个 C 档题型至少有 1 个 seed 挂了 fig」，并把退回数打出来。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '数学', '数学闪练卡.html');
const SCAN = 200;
const EPS = 1e-6;
const PAD = 4;
const ASK_MAX = 30;
const WHY_MAX = 40;

/* 规范 4.2：题干文字没写全的写 need:1，答题前就见图；题干写全的不写。 */
const NEED_1 = { 'drill.twoans': 1, 'drill.diam45': 1 };

const html = readFileSync(FILE, 'utf8');
const coreM = html.match(/<script id="core">([\s\S]*?)<\/script>/);
const geoM = html.match(/<script id="geo">([\s\S]*?)<\/script>/);
if (!coreM) { console.error('✗ 找不到 core 段'); process.exit(1); }
if (!geoM) { console.error('✗ 找不到 geo 段（C 档讲题图靠它，产物结构被改坏了？）'); process.exit(1); }

const ctx = { console };
vm.createContext(ctx);
vm.runInContext(coreM[1], ctx, { filename: '数学闪练卡.core.js' });
vm.runInContext(geoM[1], ctx, { filename: '数学闪练卡.geo.js' });
const MT = ctx.MT;
if (!MT || !MT.geo) {
  console.error('✗ geo 段跑完没有挂上 MT.geo'); process.exit(1);
}

/* 找出所有声明 teach:'C' 的题型 */
const cKinds = [];
MT.modules.forEach((m) => {
  (m.kinds || []).forEach((k) => { if (k.teach === 'C') cKinds.push({ mod: m.id, id: k.id, name: k.name }); });
});
if (!cKinds.length) { console.error('✗ 没有任何题型声明 teach:C —— 讲题图白做了？'); process.exit(1); }

const fails = [];
const bad = (m) => fails.push(m);
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const stats = [];

cKinds.forEach((ck) => {
  const tag0 = ck.mod + '.' + ck.id;
  let checked = 0, layersChecked = 0, fallback = 0;
  const seenFig = {};   /* 标注串 → 第一次见到的 fig JSON，断言 fig 是确定性的 */

  for (let s = 1; s <= SCAN; s++) {
    const tag = tag0 + '#' + s;
    let q;
    try { q = MT.gen(ck.mod, ck.id, s * 7919 + 13); }
    catch (e) { bad(tag + ' 生成异常：' + e.message); continue; }
    if (!q) { bad(tag + ' 没生成题目'); continue; }

    if (!q.fig || !q.fig.layers) { fallback++; continue; }   /* 变式主动不挂图 → 退回 B1 */
    if (!q.probe) { bad(tag + ' 挂了 fig 却没有 probe（check-figs 靠它断言几何）'); continue; }
    checked++;

    const f = q.fig, L = f.layers, pr = q.probe;
    const W = f.w, H = f.h;
    if (!(W > 0 && H > 0)) bad(tag + ' fig.w/h 不是正数');

    /* ⑤ need */
    const wantNeed = NEED_1[tag0];
    if (wantNeed) { if (f.need !== wantNeed) bad(tag + ' 题干没写全，应写 need:' + wantNeed + '，实际 ' + f.need); }
    else if (f.need) bad(tag + ' 题干已写全，不该写 need（实际 ' + f.need + '）');

    /* ④ layers 结构 */
    if (L.length < 2) { bad(tag + ' layers 不足 2 层（底图 + 至少一步）'); continue; }
    const base = L[0];
    if (base.ask || (base.opts && base.opts.length)) bad(tag + ' 底图 layers[0] 不该有 ask/opts');
    /* 底图不得含「面积填色」：任何 fill 不是 none 的 path 都算面积填色（圆点标记是 <circle>，不算）。 */
    const basePaths = (base.svg || '').match(/<path[^>]*>/g) || [];
    basePaths.forEach((p) => {
      const fm = p.match(/fill="([^"]*)"/);
      if (!fm || fm[1] !== 'none') bad(tag + ' 底图 layers[0] 含面积填色（' + p.slice(0, 60) + '…），等于提前给答案');
    });
    for (let i = 1; i < L.length; i++) {
      if (L[i].svg && (base.svg || '').indexOf(L[i].svg) >= 0) bad(tag + ' 底图里混进了第 ' + i + ' 层的图层');
    }
    for (let i = 1; i < L.length; i++) {
      const st = L[i];
      layersChecked++;
      if (!st.svg) bad(tag + ' 第 ' + i + ' 层没有 svg');
      if (!st.ask) bad(tag + ' 第 ' + i + ' 层没有 ask');
      if (String(st.ask).length > ASK_MAX) bad(tag + ' 第 ' + i + ' 层 ask 超 ' + ASK_MAX + ' 字（' + String(st.ask).length + '）');
      const opts = st.opts || [];
      if (opts.length < 2 || opts.length > 3) bad(tag + ' 第 ' + i + ' 层 opts 应 2–3 个，实际 ' + opts.length);
      const oks = opts.filter((o) => o.ok === true);
      if (oks.length !== 1) bad(tag + ' 第 ' + i + ' 层应恰有 1 个 ok:true，实际 ' + oks.length);
      const texts = {};
      opts.forEach((o) => {
        if (!o.t) bad(tag + ' 第 ' + i + ' 层有选项没有 t');
        else if (texts[o.t]) bad(tag + ' 第 ' + i + ' 层有两个选项同文「' + o.t + '」，孩子看不出区别');
        else texts[o.t] = 1;
        if (!o.why) bad(tag + ' 第 ' + i + ' 层选项「' + o.t + '」没有 why（4.2：每个错误项必须带针对性 why）');
        else if (String(o.why).length > WHY_MAX) bad(tag + ' 第 ' + i + ' 层 why 超 ' + WHY_MAX + ' 字（' + String(o.why).length + '）');
      });
    }

    /* ① probe 自洽：onCircle 里的点到 O 的距离 = R */
    if (!pr.pts || !pr.pts.O) { bad(tag + ' probe.pts / probe.pts.O 缺失'); continue; }
    const O = pr.pts.O;
    const onC = pr.onCircle || Object.keys(pr.pts).filter((k) => k !== 'O');
    onC.forEach((k) => {
      const p = pr.pts[k];
      if (!p) { bad(tag + ' probe.onCircle 里的点 ' + k + ' 不在 pts 里'); return; }
      const d = dist(p, O);
      if (Math.abs(d - pr.R) > EPS) bad(tag + ' |O' + k + '| = ' + d + ' ≠ R = ' + pr.R);
    });

    /* ② 标注串逐字出现在题干与底图里 */
    const labels = pr.labels || {};
    Object.keys(labels).forEach((k) => {
      const v = String(labels[k]);
      if ((q.prompt || '').indexOf(v) < 0) bad(tag + ' 标注 ' + k + ' =「' + v + '」在题干里找不到（工厂参数写错，或标了非题设的量）');
      if ((base.svg || '').indexOf(v) < 0) bad(tag + ' 标注 ' + k + ' =「' + v + '」没画进底图（probe 说有、图上没有 = 谎报）');
    });

    /* ③ 所有元素在 viewBox 内留 4 px */
    const inside = (p, what) => {
      if (!(p[0] >= PAD && p[0] <= W - PAD && p[1] >= PAD && p[1] <= H - PAD)) {
        bad(tag + ' ' + what + ' (' + p[0] + ', ' + p[1] + ') 出了 viewBox ' + W + '×' + H + '（留 ' + PAD + ' px）');
      }
    };
    Object.keys(pr.pts).forEach((k) => inside(pr.pts[k], '点 ' + k));
    (pr.texts || []).forEach((t, i) => inside(t, '文字锚点 #' + i));
    inside([O[0] - pr.R, O[1] - pr.R], '圆外接框左上');
    inside([O[0] + pr.R, O[1] + pr.R], '圆外接框右下');
    (base.svg || '').replace(/<circle[^>]*>/g, (c) => {
      const cx = Number((/cx="([^"]+)"/.exec(c) || [])[1]);
      const cy = Number((/cy="([^"]+)"/.exec(c) || [])[1]);
      const r = Number((/r="([^"]+)"/.exec(c) || [])[1]);
      if (!isFinite(cx) || !isFinite(cy) || !isFinite(r)) { bad(tag + ' 底图 circle 属性解析失败：' + c.slice(0, 60)); return c; }
      if (r > pr.R + EPS) bad(tag + ' 底图 circle r = ' + r + ' 超过 probe.R = ' + pr.R);
      return c;
    });

    /* ⑥ svgFor 逐层可画 */
    const s0 = MT.svgFor({ fig: f });
    if (s0.indexOf('<svg') !== 0) bad(tag + ' svgFor 无 step 时不是合法 <svg>');
    if (s0.indexOf('opacity="0.16"') >= 0) bad(tag + ' svgFor 无 step 时不该压暗任何层');
    if (/NaN|undefined/.test(s0)) bad(tag + ' 底图含 NaN/undefined');
    for (let i = 1; i < L.length; i++) {
      const si = MT.svgFor({ fig: f, step: i });
      if (si.indexOf('<svg') !== 0) { bad(tag + ' svgFor step=' + i + ' 不是合法 <svg>'); continue; }
      if (/NaN|undefined/.test(si)) bad(tag + ' svgFor step=' + i + ' 含 NaN/undefined');
      /* 压暗只作用于「之前走过的讲题层」：step=k 时应有 k-1 个压暗组。底图永远满不透明。 */
      const dimN = (si.match(/<g opacity="0\.16">/g) || []).length;
      if (dimN !== i - 1) bad(tag + ' svgFor step=' + i + ' 压暗了 ' + dimN + ' 层，应为 ' + (i - 1) + '（底图不参与压暗）');
    }

    /* ⑧ 讲题选项与判分答案不漂移 */
    const exp = pr.expect;
    if (!exp || !exp.length) bad(tag + ' probe.expect 缺失（core 必须用自己算的数填每一步的正确项）');
    else {
      if (exp.length !== L.length - 1) {
        bad(tag + ' probe.expect 有 ' + exp.length + ' 项，但讲题有 ' + (L.length - 1) + ' 步');
      } else {
        for (let i = 1; i < L.length; i++) {
          const ok = (L[i].opts || []).filter((o) => o.ok === true)[0];
          if (!ok) { bad(tag + ' 第 ' + i + ' 层缺正确项'); continue; }
          if (ok.t !== exp[i - 1]) {
            bad(tag + ' 第 ' + i + ' 步正确项「' + ok.t + '」≠ core 算的「' + exp[i - 1] + '」（两处算术漂移，讲题会讲对判错）');
          }
        }
      }
    }

    /* ⑦ fig 必须是「参数 → 图」的确定性函数：同一组标注串两次生成，fig 必须逐字节相同。
       这条是补 pools 的盲区 —— check-training 只抽 core 段、拿不到 MT.geo，
       挂了 fig 的题型在那里根本不挂 fig，所以「fig 里混进随机」pools 抓不到。 */
    const key = JSON.stringify(labels);
    const figJson = JSON.stringify(f);
    if (seenFig[key] == null) seenFig[key] = figJson;
    else if (seenFig[key] !== figJson) {
      bad(tag + ' 同一组标注 ' + key + ' 生成了两种 fig —— 有随机/排列进了 fig（sigOf 会按排列膨胀 POOLS）');
    }
  }

  if (checked === 0) bad(tag0 + ' 声明了 teach:C，但 ' + SCAN + ' 个 seed 里没有任何一个挂 fig —— C 档白声明了');
  stats.push({ tag: tag0, checked: checked, fallback: fallback, layers: layersChecked });
});

console.log('C 档题型：' + cKinds.map((k) => k.mod + '.' + k.id).join(' / '));
console.log('扫描：每类 ' + SCAN + ' 个 seed');
stats.forEach((st) => {
  console.log('  ' + st.tag + '：校验 ' + st.checked + ' 道 / ' + st.layers + ' 个讲题步'
    + (st.fallback ? '；另有 ' + st.fallback + ' 个变式主动不挂图，退回 B1' : ''));
});
if (fails.length) {
  console.error('✗ 讲题图自检失败 ' + fails.length + ' 处：');
  fails.slice(0, 40).forEach((f) => console.error('  - ' + f));
  if (fails.length > 40) console.error('  … 另有 ' + (fails.length - 40) + ' 处');
  process.exit(1);
}
console.log('✓ 讲题图自检通过（点距 = 半径 ≤1e-6 / 标注串逐字在题干与底图 / 元素与圆外接框在 viewBox 内留 4 px / 底图无填色且不参与压暗 / 每步恰 1 个正确项且选项不同文 / 逐层可画 / fig 确定性 / 讲题选项与判分答案不漂移）');
