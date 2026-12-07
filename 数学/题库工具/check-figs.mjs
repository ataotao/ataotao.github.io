#!/usr/bin/env node
// 数学闪练卡 · C 档讲题图几何自检
//
// 用法：node 数学/题库工具/check-figs.mjs
// 期望：末尾打印「✓ 讲题图自检通过」，退出码 0。
//
// 对每个声明 teach:'C' 的题型（本期只有 drill.bowarea）扫 200 个 seed，断言：
//   ① probe 自洽：|OA| = |OB| = 画布半径 R，误差 ≤ 1e-6（矢量图坐标由参数算出，没有栅格误差）
//   ② 标注串逐字等于参数：labels.OA === String(r)、labels.AOB === angle + '°'
//   ③ 所有元素（点 + 文字锚点）在 viewBox 内留 4 px
//   ④ layers 结构：layers[0] 是底图（无 ask/opts、不含填色）；layers[1..] 每层
//      opts 2–3 个且恰有 1 个 ok:true；每个错误项都带针对性 why
//   ⑤ 讲题图不受 need 约束：bowarea 不写 need（图只在讲题里出现）
//   ⑥ svgFor({ fig, step }) 逐层可画：step=0 只画底图，step=i+1 画到第 i 层，
//      之前的层 opacity 0.16，且每层输出都是合法 <svg …>
// 不做像素容差 —— probe 只放数，不用解析 SVG path。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '数学', '数学闪练卡.html');
const SCAN = 200;
const EPS = 1e-6;
const PAD = 4;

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
if (!MT || !MT.geo || typeof MT.geo.sectorBow !== 'function') {
  console.error('✗ geo 段跑完没有挂上 MT.geo.sectorBow'); process.exit(1);
}

const fails = [];
const bad = (m) => fails.push(m);
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/* 找出所有声明 teach:'C' 的题型 */
const cKinds = [];
MT.modules.forEach((m) => {
  (m.kinds || []).forEach((k) => { if (k.teach === 'C') cKinds.push({ mod: m.id, id: k.id, name: k.name }); });
});
if (!cKinds.length) { console.error('✗ 没有任何题型声明 teach:C —— 讲题图白做了？'); process.exit(1); }

let checked = 0, layersChecked = 0;
const seenFig = {};   /* 半径 → 第一次见到的 fig JSON，用来断言 fig 是确定性的 */
cKinds.forEach((ck) => {
  for (let s = 1; s <= SCAN; s++) {
    const tag = ck.mod + '.' + ck.id + '#' + s;
    let q;
    try { q = MT.gen(ck.mod, ck.id, s * 7919 + 13); }
    catch (e) { bad(tag + ' 生成异常：' + e.message); continue; }
    if (!q) { bad(tag + ' 没生成题目'); continue; }
    if (!q.fig || !q.fig.layers) { bad(tag + ' 声明了 teach:C 却没有 fig.layers'); continue; }
    if (!q.probe) { bad(tag + ' 题目没有 probe（check-figs 靠它断言几何）'); continue; }
    checked++;

    const f = q.fig, L = f.layers, pr = q.probe;
    const W = f.w, H = f.h;
    if (!(W > 0 && H > 0)) bad(tag + ' fig.w/h 不是正数');

    /* ⑤ 讲题图不写 need：bowarea 题干已把位置关系写全，图只在讲题里出现 */
    if (f.need) bad(tag + ' 讲题图不该写 need（题干已写全，图只在讲题里出现）');

    /* ④ layers 结构 */
    if (L.length < 2) { bad(tag + ' layers 不足 2 层（底图 + 至少一步）'); continue; }
    const base = L[0];
    if (base.ask || (base.opts && base.opts.length)) bad(tag + ' 底图 layers[0] 不该有 ask/opts');
    /* 底图不得含「面积填色」：扇形/三角形/弓形都是 <path … fill="色">，
       画进底图等于提前给答案。圆点标记（<circle r="3.2" fill>）是题设的一部分，不算填色。
       所以只查 path：任何 fill 不是 none 的 path 都算面积填色。 */
    const basePaths = (base.svg || '').match(/<path[^>]*>/g) || [];
    basePaths.forEach((p) => {
      const fm = p.match(/fill="([^"]*)"/);
      if (!fm || fm[1] !== 'none') bad(tag + ' 底图 layers[0] 含面积填色（' + p.slice(0, 60) + '…），等于提前给答案');
    });
    /* 也不许把任何一步的图层整段塞进底图 */
    for (let i = 1; i < L.length; i++) {
      if (L[i].svg && (base.svg || '').indexOf(L[i].svg) >= 0) bad(tag + ' 底图里混进了第 ' + i + ' 层的图层');
    }
    for (let i = 1; i < L.length; i++) {
      const st = L[i];
      layersChecked++;
      if (!st.svg) bad(tag + ' 第 ' + i + ' 层没有 svg');
      if (!st.ask) bad(tag + ' 第 ' + i + ' 层没有 ask');
      if (String(st.ask).length > 30) bad(tag + ' 第 ' + i + ' 层 ask 超 30 字（' + String(st.ask).length + '）');
      const opts = st.opts || [];
      if (opts.length < 2 || opts.length > 3) bad(tag + ' 第 ' + i + ' 层 opts 应 2–3 个，实际 ' + opts.length);
      const oks = opts.filter((o) => o.ok === true);
      if (oks.length !== 1) bad(tag + ' 第 ' + i + ' 层应恰有 1 个 ok:true，实际 ' + oks.length);
      opts.forEach((o) => {
        if (!o.t) bad(tag + ' 第 ' + i + ' 层有选项没有 t');
        if (!o.why) bad(tag + ' 第 ' + i + ' 层选项「' + o.t + '」没有 why');
        else if (String(o.why).length > 40) bad(tag + ' 第 ' + i + ' 层 why 超 40 字（' + String(o.why).length + '）');
      });
    }

    /* ① probe 自洽：点距 = 画布半径 */
    if (!pr.pts) { bad(tag + ' probe.pts 缺失'); continue; }
    const dOA = dist(pr.pts.O, pr.pts.A), dOB = dist(pr.pts.O, pr.pts.B);
    if (Math.abs(dOA - pr.R) > EPS) bad(tag + ' |OA| = ' + dOA + ' ≠ R = ' + pr.R);
    if (Math.abs(dOB - pr.R) > EPS) bad(tag + ' |OB| = ' + dOB + ' ≠ R = ' + pr.R);

    /* ② 标注串逐字等于参数 —— 参数取自**题目**，不是工厂自己回填的 probe。
       只比 probe 自比会漏掉「工厂把 o.r 写错」：那样标注与 probe 仍然自洽。
       半径从题干「半径为 N」取，圆心角从「∠AOB = N°」取，再要求与 probe 一致。 */
    const mR = /半径为\s*(\d+(?:\.\d+)?)/.exec(q.prompt || '');
    const mA = /∠AOB\s*=\s*(\d+(?:\.\d+)?)°/.exec(q.prompt || '');
    if (!mR) bad(tag + ' 题干里找不到「半径为 N」，无法核对标注串');
    if (!mA) bad(tag + ' 题干里找不到「∠AOB = N°」，无法核对标注串');
    if (mR && mA) {
      const qR = Number(mR[1]), qA = Number(mA[1]);
      if (pr.r !== qR) bad(tag + ' probe.r = ' + pr.r + ' ≠ 题干半径 ' + qR);
      if (pr.angle !== qA) bad(tag + ' probe.angle = ' + pr.angle + ' ≠ 题干圆心角 ' + qA);
      if (pr.labels.OA !== String(qR)) bad(tag + ' labels.OA = 「' + pr.labels.OA + '」≠ 题干半径 ' + qR);
      if (pr.labels.AOB !== qA + '°') bad(tag + ' labels.AOB = 「' + pr.labels.AOB + '」≠ 题干圆心角 ' + qA + '°');
      /* 标注串也必须真的画进底图里（probe 说有、图上没有 = 谎报） */
      if ((base.svg || '').indexOf('r = ' + pr.labels.OA) < 0) bad(tag + ' 底图里找不到「r = ' + pr.labels.OA + '」标注');
      if ((base.svg || '').indexOf(pr.labels.AOB) < 0) bad(tag + ' 底图里找不到「' + pr.labels.AOB + '」标注');
    }

    /* ③ 所有元素在 viewBox 内留 4 px —— 不只是 probe 列出的点：
       还要查圆的外接范围（cx±R、cy±R）与 SVG 里实际出现的 circle 半径，
       否则「圆画出去了」测不出来。 */
    const inside = (p, what) => {
      if (!(p[0] >= PAD && p[0] <= W - PAD && p[1] >= PAD && p[1] <= H - PAD)) {
        bad(tag + ' ' + what + ' (' + p[0] + ', ' + p[1] + ') 出了 viewBox ' + W + '×' + H + '（留 ' + PAD + ' px）');
      }
    };
    Object.keys(pr.pts).forEach((k) => inside(pr.pts[k], '点 ' + k));
    (pr.texts || []).forEach((t, i) => inside(t, '文字锚点 #' + i));
    /* 圆的外接范围：圆心 ± 半径，四条边都要在 viewBox 内 */
    const O = pr.pts.O;
    inside([O[0] - pr.R, O[1] - pr.R], '圆外接框左上');
    inside([O[0] + pr.R, O[1] + pr.R], '圆外接框右下');
    /* 底图里实际画的 circle：半径不能超过 probe 声明的 R（画大了就是谎报） */
    (base.svg || '').replace(/<circle[^>]*>/g, (c) => {
      const cx = Number((/cx="([^"]+)"/.exec(c) || [])[1]);
      const cy = Number((/cy="([^"]+)"/.exec(c) || [])[1]);
      const r = Number((/r="([^"]+)"/.exec(c) || [])[1]);
      if (!isFinite(cx) || !isFinite(cy) || !isFinite(r)) { bad(tag + ' 底图 circle 属性解析失败：' + c.slice(0, 60)); return c; }
      inside([cx - r, cy - r], '底图 circle 外接框左上');
      inside([cx + r, cy + r], '底图 circle 外接框右下');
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
      /* 压暗只作用于「之前走过的讲题层」：step=k 时应有 k-1 个压暗组。
         底图（layers[0]）永远满不透明 —— 它是题设，压暗等于让孩子看不见题目。 */
      const dimN = (si.match(/<g opacity="0\.16">/g) || []).length;
      if (dimN !== i - 1) bad(tag + ' svgFor step=' + i + ' 压暗了 ' + dimN + ' 层，应为 ' + (i - 1) + '（底图不参与压暗）');
    }

    /* ⑧ 讲题选项不能与判分答案漂移：geo 里重算了一遍弓形数学（kS/tri），
       core 的 genBowArea 也有自己的一份。两处一旦不一致，讲题会「讲对、判错」。
       这里把每层正确项与题目 fields 的标准答案对上 —— 漂移当场红。 */
    if (q.fields && q.fields.length >= 3) {
      const wantK = String(q.fields[0].ans), wantTri = String(q.fields[1].ans);
      const right = q.fields[2].options[q.fields[2].ans];
      const okOf = (li) => (L[li].opts || []).filter((o) => o.ok === true)[0];
      const o1 = okOf(1), o2 = okOf(2), o3 = okOf(3);
      if (!o1 || !o2 || !o3) bad(tag + ' 讲题层缺正确项');
      else {
        if (o1.t !== wantK) bad(tag + ' 第 1 步正确项「' + o1.t + '」≠ 题目答案 k = ' + wantK + '（两处弓形数学漂移）');
        if (o2.t !== wantTri) bad(tag + ' 第 2 步正确项「' + o2.t + '」≠ 题目答案 ' + wantTri + '（两处弓形数学漂移）');
        if (o3.t !== right) bad(tag + ' 第 3 步正确项「' + o3.t + '」≠ 题目答案「' + right + '」（两处弓形数学漂移）');
      }
    }

    /* ⑦ fig 必须是「参数 → 图」的确定性函数：同一半径两次生成，fig 必须逐字节相同。
       这条是补 pools 的盲区 —— check-training 只抽 core 段、拿不到 MT.geo，
       bowarea 在那里根本不挂 fig，所以「fig 里混进随机」pools 抓不到（验收 2 失明）。
       这里直接比 JSON：只要有 shuffle/随机进了 fig，同一 rad 就会出现两种 fig。 */
    const figJson = JSON.stringify(f);
    if (seenFig[pr.r] == null) seenFig[pr.r] = figJson;
    else if (seenFig[pr.r] !== figJson) bad(tag + ' 同一半径 r=' + pr.r + ' 生成了两种 fig —— 有随机/排列进了 fig（sigOf 会按排列膨胀 POOLS）');
  }
});

console.log('C 档题型：' + cKinds.map((k) => k.mod + '.' + k.id).join(' / '));
console.log('扫描：每类 ' + SCAN + ' 个 seed · 校验 ' + checked + ' 道题 / ' + layersChecked + ' 个讲题步');
if (fails.length) {
  console.error('✗ 讲题图自检失败 ' + fails.length + ' 处：');
  fails.slice(0, 30).forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('✓ 讲题图自检通过（点距 = 半径 ≤1e-6 / 标注串逐字等于题干参数 / 元素与圆外接框都在 viewBox 内留 4 px / 底图无填色且不参与压暗 / 每步恰 1 个正确项 / 逐层可画 / fig 对同一半径确定性）');
