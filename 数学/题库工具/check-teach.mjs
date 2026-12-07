#!/usr/bin/env node
// 数学闪练卡 · 讲题档位覆盖表（缺口可见，恒 exit 0）
//
// 用法：node 数学/题库工具/check-teach.mjs
// 期望：打印覆盖表，退出码恒为 0 —— 它不拦构建，拦构建会让人为了过检查乱写。
//
// 判据来源：docs/plans/闪练卡交互式讲题-开发规范-2026-12-07.md 第六节第 2 层、3.3 题型归属清单。
//
// 它从 数学/数学闪练卡.html 里抽 <script id="core"> + <script id="geo"> 在 node 里跑，
// 对每个题型生成若干 seed 的题，然后**直接调 MT.teachOf(q)** 判断档位 ——
// 不重新实现一遍判定条件：规范要求「必须与 teachOf 同一句，否则表会说谎」。
// （geo 段必须一起跑：少了它 genBowArea 挂不上 fig，bowarea 会假红成 B1。）
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '数学', '数学闪练卡.html');
const SCAN = 60;          /* 每类扫多少个 seed：只要够碰全变式的文案长度即可 */
const ASK_MAX = 30;       /* 4.2 硬规则：每步 ask ≤ 30 字 */
const WHY_MAX = 40;       /* 4.2 硬规则：why ≤ 40 字 */

/* 规范 3.3「第一批 C」：两期铺完的 7 个注册 id（sector / arclen 是两个 id、6 个题型） */
const PLAN_C = ['bowarea', 'perpchord', 'twoans', 'diam45', 'sector', 'arclen', 'tanchord'];
/* 规范 3.3「C 候选池」：29 个 drill + 3 个 quiz 变式，数据出来再按批扩 */
const POOL_C = [
  'ptcirc', 'circum', 'radiusiso', 'diam90', 'cycquad', 'circangle', 'arcchord', 'linecircle',
  'tanprop', 'tanjudge', 'tanlen', 'incircle', 'regular', 'longchord', 'chordfac', 'cycqext',
  'concentric', 'circnum', 'secperim', 'circumcenter', 'chordradius', 'linepoint', 'hiddenarc',
  'gridcircle', 'shoot', 'eqarc', 'cone', 'rot', 'symshape',
];
const POOL_C_QUIZ = ['apar', 'arel', 'aarch'];

const html = readFileSync(FILE, 'utf8');
const coreM = html.match(/<script id="core">([\s\S]*?)<\/script>/);
const geoM = html.match(/<script id="geo">([\s\S]*?)<\/script>/);
if (!coreM) { console.error('✗ 找不到 <script id="core">，文件结构被改坏了？'); process.exit(1); }
if (!geoM) { console.error('✗ 找不到 <script id="geo">（C 档讲题图靠它；少了会把 bowarea 假报成 B1）'); process.exit(1); }

const ctx = { console };
vm.createContext(ctx);
try {
  vm.runInContext(coreM[1], ctx, { filename: '数学闪练卡.core.js' });
  vm.runInContext(geoM[1], ctx, { filename: '数学闪练卡.geo.js' });
} catch (e) {
  console.error('✗ 核心脚本语法/运行错误：' + e.message);
  process.exit(1);
}
const MT = ctx.MT;
if (!MT || typeof MT.teachOf !== 'function') {
  console.error('✗ 没有拿到 MT.teachOf（第 1 期的 teachOf 没导出？）');
  process.exit(1);
}

/* ---------- 枚举题型：与 check-training 的 pools 模式同一口径 ---------- */
const kinds = [];
MT.modules.forEach((m) => {
  if (m.kinds) {
    m.kinds.forEach((k) => kinds.push({ mod: m.id, id: k.id, name: k.name, reg: k }));
  } else if (m.items) {
    /* items 模块（entry 47 个得分点）没有 kinds，kindOf 返回 null → 只能走 B1 */
    Array.from(new Set(m.items.map((it) => it.kind || it.id))).forEach((id) => {
      kinds.push({ mod: m.id, id: id, name: id, reg: null });
    });
  }
});

/* ---------- 逐题型实测 teachOf ---------- */
const rows = [];
const gaps = [];      /* 缺项：红字，但不 exit 非零 */
const notes = [];     /* 提示：不算缺项 */

kinds.forEach((kk) => {
  const tag = kk.mod + '.' + kk.id;
  const reg = kk.reg;
  const declared = reg ? (reg.teach || '') : '';
  const seenKind = new Set();
  const stepIssues = new Set();
  let genFail = 0, nullN = 0, checked = 0;

  for (let s = 1; s <= SCAN; s++) {
    let q;
    try { q = MT.gen(kk.mod, kk.id, s * 7919 + 13); }
    catch (e) { genFail++; continue; }
    if (!q) { genFail++; continue; }
    checked++;
    const t = MT.teachOf(q);
    if (!t) { nullN++; seenKind.add('null'); continue; }
    seenKind.add(t.kind);

    /* 文案长度与选项结构（4.2 硬规则不能只靠自觉） */
    (t.steps || []).forEach((st, i) => {
      const at = tag + ' 第 ' + (i + 1) + ' 步';
      if (st.ask != null && String(st.ask).length > ASK_MAX) {
        stepIssues.add(at + ' ask 超 ' + ASK_MAX + ' 字（' + String(st.ask).length + '）');
      }
      const opts = st.opts || [];
      if (opts.length) {
        if (opts.length < 2 || opts.length > 3) stepIssues.add(at + ' opts 应 2–3 个，实际 ' + opts.length);
        const oks = opts.filter((o) => o.ok === true);
        if (oks.length !== 1) stepIssues.add(at + ' 应恰有 1 个 ok:true，实际 ' + oks.length);
        opts.forEach((o) => {
          if (!o.t) stepIssues.add(at + ' 有选项没有 t');
          if (!o.why) stepIssues.add(at + ' 选项「' + o.t + '」没有 why（4.2：每个错误项必须带针对性 why）');
          else if (String(o.why).length > WHY_MAX) {
            stepIssues.add(at + ' why 超 ' + WHY_MAX + ' 字（' + String(o.why).length + '）');
          }
        });
      }
    });
  }

  /* C 档：必须有 fig.layers（teachOf 已判，但这里要区分「声明了却没图」和「压根没声明」） */
  if (declared === 'C') {
    if (!seenKind.has('C')) {
      gaps.push(tag + ' 声明了 teach:C，但 teachOf 从未返回 C —— 缺 fig.layers 或 layers 不足 2 层');
    }
  } else if (declared === 'B') {
    if (!seenKind.has('B')) {
      gaps.push(tag + ' 声明了 teach:B，但 teachOf 从未返回 B —— 缺 walk 函数或 walk 返回空');
    } else {
      /* B 档：步数 ≥ 2，且至少一步是判断步（全是阅读步 = 只是 B1 换个壳） */
      let minSteps = Infinity, hasOpts = false;
      for (let s = 1; s <= Math.min(SCAN, 12); s++) {
        let q; try { q = MT.gen(kk.mod, kk.id, s * 7919 + 13); } catch (e) { continue; }
        const t = q && MT.teachOf(q);
        if (!t || t.kind !== 'B') continue;
        minSteps = Math.min(minSteps, (t.steps || []).length);
        if ((t.steps || []).some((st) => (st.opts || []).length)) hasOpts = true;
      }
      if (minSteps < 2) gaps.push(tag + ' 声明了 teach:B，但 walk 只有 ' + minSteps + ' 步（应 ≥ 2）');
      if (!hasOpts) gaps.push(tag + ' 声明了 teach:B，但 walk 全是阅读步（无 opts）—— 那就是 B1，不该声明 B');
    }
  } else {
    /* 未声明：必须与 teachOf 同一句 —— 直接看 teachOf 是否返回 null */
    if (nullN > 0) {
      gaps.push(tag + ' 未声明 teach，且 teachOf 对 ' + nullN + '/' + checked + ' 个 seed 返回 null'
        + ' —— 缺 explain（explain 只有 1 行且没有 learn.steps）');
    }
    if (reg && typeof reg.walk === 'function') {
      notes.push(tag + ' 有 walk 函数却没声明 teach:B（teachOf 仍会走 B，但注册表与实现不一致）');
    }
  }

  stepIssues.forEach((m) => gaps.push(m));
  if (genFail > 0) notes.push(tag + ' 有 ' + genFail + '/' + SCAN + ' 个 seed 生成失败（不计入讲题判定）');

  rows.push({
    tag: tag, mod: kk.mod, id: kk.id, declared: declared || '—',
    kinds: Array.from(seenKind).sort().join('+') || '—',
    nullN: nullN, checked: checked,
  });
});

/* ---------- 覆盖表 ---------- */
const cRows = rows.filter((r) => r.declared === 'C');
const bRows = rows.filter((r) => r.declared === 'B');
const autoRows = rows.filter((r) => r.declared === '—');
const missingExplain = autoRows.filter((r) => r.nullN > 0);

const planCInReg = PLAN_C.filter((id) => rows.some((r) => r.mod === 'drill' && r.id === id));
const b2Total = rows.length - PLAN_C.length - POOL_C.length - POOL_C_QUIZ.length;

console.log('数学闪练卡 · 讲题档位覆盖表');
console.log('（判据：docs/plans/闪练卡交互式讲题-开发规范-2026-12-07.md 第六节第 2 层；恒 exit 0，不拦构建）');
console.log('');
console.log('C 档   ' + cRows.length + ' / ' + PLAN_C.length
  + (cRows.length === PLAN_C.length ? '   ✓' : '   （计划第一批 ' + PLAN_C.length + ' 个注册 id，已铺 ' + cRows.length + '）')
  + (cRows.length ? '  ' + cRows.map((r) => r.tag).join(' / ') : ''));
console.log('B2 档  ' + bRows.length + ' / ' + b2Total
  + '  （其余全部只有 B1 兜底；分母 = 全部 ' + rows.length + ' 类 − 第一批 C ' + PLAN_C.length
  + ' − 候选池 ' + (POOL_C.length + POOL_C_QUIZ.length) + '）');
console.log('缺 explain ' + missingExplain.length + ' 个'
  + (missingExplain.length ? '：' + missingExplain.map((r) => r.tag).join(' / ')
    : '（第 1 期已补那 9 个；再出现就是漏了）'));
console.log('仅自动（B1 兜底）' + autoRows.length + ' 类');
console.log('');

if (gaps.length) {
  console.log('缺项 ' + gaps.length + ' 处（红字提示，不拦构建）：');
  gaps.slice(0, 60).forEach((g) => console.log('  ✗ ' + g));
  if (gaps.length > 60) console.log('  … 另有 ' + (gaps.length - 60) + ' 处');
} else {
  console.log('✓ 无缺项');
}
if (notes.length) {
  console.log('');
  console.log('提示 ' + notes.length + ' 处：');
  notes.slice(0, 20).forEach((n) => console.log('  · ' + n));
  if (notes.length > 20) console.log('  … 另有 ' + (notes.length - 20) + ' 处');
}
console.log('');
console.log('扫描：' + rows.length + ' 类题型 · 每类 ' + SCAN + ' 个 seed · 计划第一批 C 已登记 '
  + planCInReg.length + '/' + PLAN_C.length);
/* 恒 exit 0：缺口可见 + 定期补，比强制更可持续（规范第六节第 2 层） */
process.exit(0);
