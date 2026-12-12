#!/usr/bin/env node
// 物理周末急救包体检：题量 / 必做选做 / 答案 / 打印页
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FILE = path.join(ROOT, '物理/周末急救包.html');
const EXPECT = {
  heat: [10, 7], elec: [12, 9], ohm: [10, 8], power: [7, 5],
  life: [4, 3], mech: [7, 5], exp: [6, 5],
};

const fails = [];
const html = fs.readFileSync(FILE, 'utf8');
const m = html.match(/<script id="sos-data" type="application\/json">([\s\S]*?)<\/script>/);
if (!m) {
  console.error('✗ 找不到 <script id="sos-data">');
  process.exit(1);
}
let DATA;
try { DATA = JSON.parse(m[1]); } catch (e) {
  console.error('✗ 数据 JSON 解析失败：' + e.message);
  process.exit(1);
}

// 渲染回归：CSS 里有 .badge.must/.opt，但每题必须真的渲染出「必做/选做」标签
const badgeCls = /q\.m\s*\?\s*['"]must['"]\s*:\s*['"]opt['"]/.test(html);
const badgeTxt = /q\.m\s*\?\s*['"]必做['"]\s*:\s*['"]选做['"]/.test(html);
const badgeCss = /\.badge\.must\{/.test(html) && /\.badge\.opt\{/.test(html);
if (!badgeCls || !badgeTxt || !badgeCss) fails.push('题目未渲染或未配色「必做/选做」标签');

// 内联题图（2026-12-12）：带 fig 字段的题必须在 FIGS 里有对应 SVG，且渲染钩子/样式在场；
// 图是内联字符串，不读外部文件，守住「单文件零图片依赖」。
const figsDefined = new Set([...html.matchAll(/^\s{4}([a-zA-Z][a-zA-Z0-9]*):\s*'<svg /gm)].map(m => m[1]));
const figHook = /figHTML\(q\.fig\)/.test(html) && /\.qfig\{/.test(html);
if (!figHook) fails.push('题图渲染钩子 figHTML 或 .qfig 样式缺失');
const wantFigs = ['gasalarm', 'windforce', 'dualrange', 'rheostat', 'lampwire', 'heatglass', 'meter3pos', 'iugraph'];
for (const f of wantFigs) if (!figsDefined.has(f)) fails.push(`内联 SVG 未定义：${f}`);
const figRefs = [];
for (const sec of DATA.sections || []) for (const q of sec.items || []) if (q.fig) figRefs.push(q.fig);
if (figRefs.length !== wantFigs.length || figRefs.some(f => !wantFigs.includes(f)))
  fails.push(`fig 字段与期望不符：${figRefs.join(',')}`);

const ids = new Set();
let total = 0, must = 0, opt = 0, blanks = 0;
const rows = [];
for (const sec of DATA.sections || []) {
  const exp = EXPECT[sec.id];
  const n = (sec.items || []).length;
  const mm = (sec.items || []).filter(q => q.m).length;
  if (exp) {
    if (n !== exp[0]) fails.push(`${sec.name} 题数 ${n}，应为 ${exp[0]}`);
    if (mm !== exp[1]) fails.push(`${sec.name} 必做 ${mm}，应为 ${exp[1]}`);
  } else {
    fails.push(`未知模块 ${sec.id}`);
  }
  let blanksInSec = 0;
  for (const q of sec.items || []) {
    total++;
    if (q.m) must++; else opt++;
    if (!q.id || ids.has(q.id)) fails.push(`id 重复/为空：${q.id}`);
    ids.add(q.id);
    if (!q.q || !q.q.trim()) fails.push(`${q.id} 题干为空`);
    if (!q.exp || !q.exp.trim()) fails.push(`${q.id} 缺解析`);
    if (q.kind === 'choice') {
      if (!Array.isArray(q.options) || q.options.length < 3) fails.push(`${q.id} 选项少于 3 个`);
      if (!Number.isInteger(q.a) || q.a < 0 || q.a >= (q.options || []).length) fails.push(`${q.id} 正确答案下标越界`);
    } else if (q.kind === 'judge') {
      if (q.a !== 0 && q.a !== 1) fails.push(`${q.id} 判断题答案必须是 0/1`);
    } else if (q.kind === 'num') {
      if (!Array.isArray(q.parts) || !q.parts.length) fails.push(`${q.id} 数值题没有 parts`);
      for (const p of q.parts || []) {
        if (!p.label) fails.push(`${q.id} 空没有 label`);
        if (!Number.isFinite(p.ans)) fails.push(`${q.id} 空 ${p.label} 的 ans 不是有限数`);
        if (!(p.tol > 0)) fails.push(`${q.id} 空 ${p.label} 的 tol 必须 > 0`);
        if (p.unit == null) fails.push(`${q.id} 空 ${p.label} 缺 unit`);
        blanks++; blanksInSec++;
      }
      if (!q.formula) fails.push(`${q.id} 数值题缺 formula`);
    } else {
      fails.push(`${q.id} 未知题型 ${q.kind}`);
    }
    if (/如图/.test(q.q) && !q.img) fails.push(`${q.id} 题干有「如图」但没有 img`);
  }
  rows.push({ name: sec.name, n, mm, oo: n - mm, blanks: blanksInSec });
}

if (total !== 56) fails.push(`总题量 ${total}，应为 56`);
if (must !== 42) fails.push(`必做 ${must}，应为 42`);
if (opt !== 14) fails.push(`选做 ${opt}，应为 14`);

function printStats(p, name) {
  if (!p || !Array.isArray(p.sections) || !p.sections.length) { fails.push(`打印 ${name} 页没有内容`); return { sec: 0, rows: 0, eq: 0 }; }
  let r = 0, eq = 0;
  for (const s of p.sections) {
    const list = s.rows || [];
    if (!list.length) fails.push(`打印 ${name} 页「${s.h}」没有行`);
    r += list.length;
    eq += list.filter(x => x.includes('=')).length;
  }
  return { sec: p.sections.length, rows: r, eq };
}
const p1 = printStats(DATA.print && DATA.print.p1, 'P1');
const p2 = printStats(DATA.print && DATA.print.p2, 'P2');
if (p1.eq < 10) fails.push(`打印 P1 公式行只有 ${p1.eq} 条，应 ≥ 10`);

const pad = (s, n) => String(s).padEnd(n, ' ');
console.log('物理周末急救包 · 题目体检');
console.log(pad('模块', 8) + pad('题数', 6) + pad('必做', 6) + pad('选做', 6) + '空');
for (const r of rows) console.log(pad(r.name, 8) + pad(r.n, 6) + pad(r.mm, 6) + pad(r.oo, 6) + r.blanks);
console.log(`总 ${total} / 必做 ${must} / 选做 ${opt} / 空 ${blanks}`);
console.log(`打印：P1 ${p1.sec} 段 ${p1.rows} 行（公式 ${p1.eq} 条）；P2 ${p2.sec} 段 ${p2.rows} 行`);
if (fails.length) {
  console.error(`\n✗ ${fails.length} 项失败：`);
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log('\n✓ 0 失败');
