#!/usr/bin/env node
// 化学 · 元素周期表（背诵版）静态自检
//   node 化学/题库工具/check-periodic.mjs
//
// 校验：
//   ① 单文件页脚本语法；无外部依赖；不写 localStorage（本页不接错题回炉）
//   ② 118 条元素数据：序号连续、符号唯一、前 20 号冻结、周期/镧锕系计数、级别口径
//   ③ 纯函数：周期表 118 个单元、前 20 卡片、搜索/筛选、详情、抽背
//   ④ DOM 桩跑 init()：四个视图、118 单元、20 卡片、默写表 20 行
//   ⑤ 入口与发布：开始页 SUBJECTS/GROUP_OF、assemble-site.sh 白名单、契约文档
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fail = (m) => { console.error('✗ ' + m); process.exit(1); };
const eq = (a, b, m) => { if (a !== b) fail(m + '：期望 ' + b + '，实际 ' + a); };

const html = read('化学/元素周期表.html');
if (/<script[^>]+src=|<link[^>]+href=/i.test(html)) fail('页面不应依赖外部脚本 / 样式（要能 file:// 离线打开）');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
eq(scripts.length, 1, '页面应恰有一个内联 <script>');
const script = scripts[0][1];
try { new vm.Script(script, { filename: '元素周期表.js' }); } catch (e) { fail('页面脚本语法错误：' + e.message); }
if (/localStorage/.test(script)) fail('本页是纯背诵工具，不应写 localStorage');

/* ---------- 纯函数：不带 document 跑 ---------- */
const ctx = vm.createContext({});
try { vm.runInContext(script, ctx, { filename: '元素周期表.js' }); }
catch (e) { fail('页面脚本运行错误（无 DOM）：' + e.message); }
const PT = ctx.PT;
if (!PT) fail('没有拿到 PT 导出');
eq(PT.VIEWS.join(','), 'core,table,rules,quiz', '视图注册表');

/* ② 数据 */
const EL = PT.ELEMENTS;
eq(EL.length, 118, '元素条数');
const byZ = new Map();
const syms = new Set();
EL.forEach((e, i) => {
  eq(e.z, i + 1, '原子序数应从 1 连续到 118');
  if (!/^[A-Z][a-z]?$/.test(e.sym)) fail('符号格式不对：' + JSON.stringify(e));
  if (!e.name || !e.py) fail('名称/读音缺失：' + JSON.stringify(e));
  if (syms.has(e.sym)) fail('元素符号重复：' + e.sym);
  if (!PT.CATS[e.cat]) fail('未注册类别：' + e.cat);
  if (![0, 1, 2].includes(e.lv)) fail('级别只能是 0/1/2：' + JSON.stringify(e));
  syms.add(e.sym);
  byZ.set(e.z, e);
});
const FIRST20 = [
  ['H', '氢'], ['He', '氦'], ['Li', '锂'], ['Be', '铍'], ['B', '硼'],
  ['C', '碳'], ['N', '氮'], ['O', '氧'], ['F', '氟'], ['Ne', '氖'],
  ['Na', '钠'], ['Mg', '镁'], ['Al', '铝'], ['Si', '硅'], ['P', '磷'],
  ['S', '硫'], ['Cl', '氯'], ['Ar', '氩'], ['K', '钾'], ['Ca', '钙']
];
FIRST20.forEach((pair, i) => {
  const e = byZ.get(i + 1);
  if (e.sym !== pair[0] || e.name !== pair[1]) fail('前 20 号第 ' + (i + 1) + ' 条不对：' + e.sym + e.name);
  eq(e.lv, 1, '前 20 号都应标必背');
});
const level2 = EL.filter((e) => e.lv === 2).map((e) => e.sym).sort().join(',');
eq(level2, 'Ag,Ba,Cu,Fe,Hg,I,Mn,Zn', '常见元素口径');
const periodCount = {};
EL.forEach((e) => { periodCount[e.p] = (periodCount[e.p] || 0) + 1; });
eq(JSON.stringify(periodCount), JSON.stringify({1:2,2:8,3:8,4:18,5:18,6:32,7:32}), '周期元素数');
const mainCount = {};
EL.forEach((e) => { if (e.g > 0) mainCount[e.p] = (mainCount[e.p] || 0) + 1; });
eq(JSON.stringify(mainCount), JSON.stringify({1:2,2:8,3:8,4:18,5:18,6:17,7:17}), '主表（不含镧锕系）每周期格数');
const lan = EL.filter((e) => e.cat === 'lanthanide').map((e) => e.z);
const act = EL.filter((e) => e.cat === 'actinide').map((e) => e.z);
eq(lan.length, 15, '镧系条数'); eq(lan[0], 57, '镧系起止'); eq(lan[14], 71, '镧系起止');
eq(act.length, 15, '锕系条数'); eq(act[0], 89, '锕系起止'); eq(act[14], 103, '锕系起止');

/* ③ 纯函数 */
const table = PT.tableHTML();
const zsInTable = [...table.matchAll(/data-z="(\d+)"/g)].map((m) => Number(m[1]));
eq(zsInTable.length, 118, '周期表单元数');
eq(new Set(zsInTable).size, 118, '周期表单元序号应唯一');
for (const z of [1, 2, 20, 57, 71, 89, 103, 104, 118]) {
  if (zsInTable.indexOf(z) < 0) fail('周期表缺少 ' + z + ' 号');
}
eq((table.match(/class="el [^"]*"[^>]*grid-row:9/g) || []).length, 15, '镧系应排第 9 行 15 个');
eq((table.match(/class="el [^"]*"[^>]*grid-row:10/g) || []).length, 15, '锕系应排第 10 行 15 个');
const core = PT.coreHTML({mask: {}, revealed: {}});
eq((core.match(/class="core-card"/g) || []).length, 20, '前 20 号卡片数');
eq((core.match(/class="core-line"/g) || []).length, 4, '前 20 号应分四句四行');
const zOrder = [...core.matchAll(/data-z="(\d+)"/g)].map((m) => Number(m[1]));
eq(zOrder.join(','), Array.from({length: 20}, (_, i) => i + 1).join(','), '卡片顺序应为 1→20（口诀顺序）');
const masked = PT.coreHTML({mask: {sym: true, name: true, z: true}, revealed: {}});
eq((masked.match(/>\?</g) || []).length, 60, '遮住三类时 20 张卡应有 60 个问号');
eq((PT.coreHTML({mask: {sym: true}, revealed: {3: true}}).match(/>\?</g) || []).length, 19, '单张卡片翻面后其余 19 张仍遮住');
const rhyme = PT.rhymeHTML();
eq((rhyme.match(/<br>/g) || []).length, 3, '口诀应分四行');
if (rhyme.indexOf('氢氦锂铍硼') < 0 || rhyme.indexOf('钙') < 0) fail('口诀内容不对：' + rhyme);
eq(PT.visibleZ({q: 'Fe'}).join(','), '26', '搜索符号');
eq(PT.visibleZ({q: '铁'}).join(','), '26', '搜索名称');
eq(PT.visibleZ({q: '26'}).join(','), '26', '搜索序号');
eq(PT.visibleZ({onlyCore: true}).length, 28, '只亮必背 + 常见（20 + 8）');
eq(PT.visibleZ({cat: 'noble'}).length, 7, '稀有气体 7 个');
eq(PT.visibleZ({cat: 'noble', onlyCore: true}).length, 3, '稀有气体里必背的 3 个（He/Ne/Ar）');
const d26 = PT.detailOf(26);
if (!d26 || d26.name !== '铁' || d26.pos.indexOf('第 4 周期') < 0 || d26.lvName.indexOf('常见') < 0) {
  fail('铁详情不对：' + JSON.stringify(d26));
}
const d104 = PT.detailOf(104);
if (!d104 || d104.name !== '𬬻' || d104.pos.indexOf('第 7 周期') < 0) fail('104 号详情不对：' + JSON.stringify(d104));
eq(PT.quizItem('z2sn', '1', () => 0).z, 1, '抽背（序号→符号名称）第一题');
if (PT.quizItem('z2sn', '1', () => 0).a !== 'H（氢）') fail('抽背答案格式不对');
eq(PT.quizItem('z2sn', '0', () => 0.9995).z, 20, '给序号只考前 20 号（选全部也只到 20）');
if (PT.quizItem('s2n', '1', () => 0).q.indexOf('「H」') < 0) fail('抽背（符号→名称）问法不对');
eq(PT.quizItem('n2s', '1', () => 0).a, 'H', '抽背（名称→符号）答案不对');
eq(PT.quizItem('s2n', '2', () => 0.999).z, 80, '符号/名称题可抽必背+常见（末位 80 号汞）');
eq(typeof PT.quizItem('n2s', '0', () => 0.9995).z, 'number', '名称题可抽全部');

/* ---------- ④ DOM 桩跑 init()：四个视图 + 非法 hash 回退 ---------- */
function mkEl(id) {
  const set = new Set();
  return {
    id, innerHTML: '', textContent: '', value: '', checked: false, style: {}, dataset: {}, children: [],
    classList: {
      add(c) { set.add(c); }, remove(c) { set.delete(c); },
      contains(c) { return set.has(c); },
      toggle(c, force) { const on = force === undefined ? !set.has(c) : !!force; if (on) set.add(c); else set.delete(c); return on; },
      _set: set
    },
    addEventListener() {}, removeEventListener() {},
    setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k] || null; },
    appendChild(c) { this.children.push(c); return c; },
    querySelectorAll() { return []; }, querySelector() { return null; },
    focus() {}, click() {}
  };
}

function runStub(hash) {
  const byId = {};
  const stubDoc = {
    getElementById(id) { return byId[id] || (byId[id] = mkEl(id)); },
    querySelectorAll() { return []; }, querySelector() { return null; },
    createElement(tag) { return mkEl(tag); }, addEventListener() {},
    body: mkEl('body')
  };
  const stubCtx = vm.createContext({
    document: stubDoc,
    location: {hash},
    window: {print() {}, addEventListener() {}},
    console
  });
  try { vm.runInContext(script, stubCtx, { filename: '元素周期表.js' }); }
  catch (e) { fail('页面脚本运行错误（DOM 桩 ' + hash + '）：' + e.message); }
  return byId;
}

const byId = runStub('#view=table');
eq((byId.ptable.innerHTML.match(/data-z="\d+"/g) || []).length, 118, 'DOM 渲染周期表单元数');
eq((byId.coreGrid.innerHTML.match(/class="core-card"/g) || []).length, 20, 'DOM 渲染前 20 卡片数');
eq((byId.legend.innerHTML.match(/class="chip/g) || []).length, 11, '图例（全部 + 10 类）');
eq((byId.writeTable.innerHTML.match(/<tr>/g) || []).length, 21, '默写表 20 行 + 表头');
eq((byId.answerKey.innerHTML.match(/<tr>/g) || []).length, 21, '答案表 20 行 + 表头');
if (!byId['view-table'].classList.contains('active')) fail('深链 #view=table 未落在完整周期表');
if (byId['view-core'] && byId['view-core'].classList.contains('active')) fail('深链 #view=table 时前 20 页不应同时激活');
if (!byId.qpool.disabled) fail('给序号模式应锁住范围选择（只考前 20 号）');
if (!runStub('#view=rules')['view-rules'].classList.contains('active')) fail('深链 #view=rules 未生效');
if (!runStub('#view=quiz')['view-quiz'].classList.contains('active')) fail('深链 #view=quiz 未生效');
/* 关键回归：VIEWS 若是普通对象，#view=constructor 会命中原型链并报错白屏 */
const bad = runStub('#view=constructor');
if (!bad['view-core'].classList.contains('active')) fail('非法 hash #view=constructor 应回 core');
if (bad['view-constructor']) fail('非法 hash 不应创建 view-constructor');

/* 页签 / section / 注册表三处一致 */
const tabViews = [...html.matchAll(/data-v="([a-z]+)"/g)].map((m) => m[1]);
eq(tabViews.join(','), PT.VIEWS.join(','), '页签 data-v 顺序与 PT.VIEWS 一致');
PT.VIEWS.forEach((v) => { if (!html.includes('id="view-' + v + '"')) fail('缺少视图 section #view-' + v); });

/* ---------- ⑤ 入口与发布 ---------- */
const start = read('开始.html');
const cardAt = start.indexOf("{ key: 'chemtable'");
if (cardAt < 0) fail('开始.html 缺少 chemtable 卡片');
const cardEnd = start.indexOf('\n    {', cardAt);
const card = start.slice(cardAt, cardEnd < 0 ? undefined : cardEnd);
if (card.indexOf("href: '化学/元素周期表.html'") < 0) fail('chemtable 卡片 href 不对');
if (card.indexOf("quick: '#view=core'") < 0) fail('chemtable 卡片 quick 深链不对');
if (!/chemtable:\s*'化学'/.test(start)) fail('GROUP_OF 未把 chemtable 归入化学组');
if (!start.includes("'化学/元素周期表.html'")) fail('开始.html 找不到页面路径');
const assemble = read('工具/assemble-site.sh');
if (!/pub 化学\/元素周期表\.html\s+化学\/元素周期表\.html/.test(assemble)) fail('发布白名单缺少元素周期表');
const contract = read('docs/plans/开始页与深链契约.md');
if (!/#view=core\\?\|table\\?\|rules\\?\|quiz/.test(contract)) fail('开始页与深链契约.md 缺少本页 hash 行');
if (!contract.includes('元素周期表')) fail('开始页与深链契约.md 没有提到元素周期表');
const manual = read('化学/使用说明.md');
if (!manual.includes('化学/元素周期表.html')) fail('化学/使用说明.md 没有登记新入口');

console.log('✓ 元素周期表自检通过：118 元素 / 4 视图 / 入口与白名单齐全');
