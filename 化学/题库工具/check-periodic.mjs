#!/usr/bin/env node
// 化学 · 化学必背（元素周期表页）静态自检
//   node 化学/题库工具/check-periodic.mjs
//
// 校验：
//   ① 单文件页脚本语法；无外部依赖；不写 localStorage（本页不接错题回炉）
//   ② 118 条元素数据：序号连续、符号唯一、前 20 号冻结、周期/镧锕系计数、级别口径
//   ③ 新增数据：前 20 号原子结构、化合价/原子团、化学式、离子、必背清单、口诀
//   ④ 纯函数：周期表、卡片、搜索、详情、抽背（7 方向）、化合价/化学式/离子/清单渲染
//   ⑤ DOM 桩跑 init()：8 个视图、深链、非法 hash 回退
//   ⑥ 入口与发布：开始页卡片、GROUP_OF、白名单、契约文档、使用说明
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fail = (m) => { console.error('✗ ' + m); process.exit(1); };
const eq = (a, b, m) => { if (a !== b) fail(m + '：期望 ' + b + '，实际 ' + a); };
const count = (s, re) => (s.match(re) || []).length;

const html = read('化学/元素周期表.html');
if (/<script[^>]+src=|<link[^>]+href=/i.test(html)) fail('页面不应依赖外部脚本 / 样式（要能 file:// 离线打开）');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
eq(scripts.length, 1, '页面应恰有一个内联 <script>');
const script = scripts[0][1];
try { new vm.Script(script, { filename: '化学必背.js' }); } catch (e) { fail('页面脚本语法错误：' + e.message); }
if (/localStorage/.test(script)) fail('本页是纯背诵工具，不应写 localStorage');
eq(count(html, /data-bibei-drill="/g), 4, '抽背练习入口数（③④⑤ 各一 + ⑧ 全部）');
if (!/<div class="drill" id="drill" hidden>/.test(html)) fail('缺少抽背练习弹层容器 #drill');

/* ---------- 纯函数：不带 document 跑 ---------- */
const ctx = vm.createContext({});
try { vm.runInContext(script, ctx, { filename: '化学必背.js' }); }
catch (e) { fail('页面脚本运行错误（无 DOM）：' + e.message); }
const PT = ctx.PT;
if (!PT) fail('没有拿到 PT 导出');
const VIEWS = ['core', 'table', 'valence', 'formula', 'atom', 'memo', 'rules', 'quiz'];
eq(PT.VIEWS.join(','), VIEWS.join(','), '视图注册表');

/* ② 元素数据 */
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

/* ③ 新增数据：原子结构（前 20） */
const SHELLS = PT.SHELLS, NEUTRONS = PT.NEUTRONS, RAM20 = PT.RAM20, ION_OF = PT.ION_OF;
eq(Object.keys(SHELLS).length, 20, '前 20 号电子层数据条数');
eq(Object.keys(NEUTRONS).length, 20, '前 20 号中子数条数');
eq(Object.keys(RAM20).length, 20, '前 20 号相对原子质量条数');
for (let z = 1; z <= 20; z += 1) {
  const sh = SHELLS[z];
  if (!Array.isArray(sh) || !sh.length) fail('缺少 ' + z + ' 号电子层数据');
  if (sh.reduce((a, b) => a + b, 0) !== z) fail(z + ' 号电子层电子数之和应等于 ' + z + '：' + sh.join(','));
  if (sh.length > 4) fail(z + ' 号电子层不应超过 4 层');
  if (sh.some((n) => n < 1 || n > 8)) fail(z + ' 号某层电子数超出 1–8：' + sh.join(','));
  if (typeof NEUTRONS[z] !== 'number' || NEUTRONS[z] < 0) fail(z + ' 号中子数不对');
  if (typeof RAM20[z] !== 'number') fail(z + ' 号相对原子质量不对');
}
eq(SHELLS[11].join(','), '2,8,1', '钠的电子层');
eq(SHELLS[20].join(','), '2,8,8,2', '钙的电子层');
eq(SHELLS[18].join(','), '2,8,8', '氩的电子层');
eq(NEUTRONS[1], 0, '氢（氕）中子数为 0');
eq(RAM20[17], 35.5, '氯的相对原子质量取 35.5');
eq(ION_OF[11], 'Na⁺', '钠离子'); eq(ION_OF[12], 'Mg²⁺', '镁离子'); eq(ION_OF[17], 'Cl⁻', '氯离子');
eq(Object.keys(ION_OF).length, 10, '要求会写的简单离子 10 个');
const f11 = PT.atomFacts(11);
eq(f11.shells.join(','), '2,8,1', 'atomFacts 钠电子层');
eq(f11.outer, 1, 'atomFacts 钠最外层'); eq(f11.ion, 'Na⁺', 'atomFacts 钠离子');
eq(f11.neutrons, 12, 'atomFacts 钠中子数'); eq(f11.ram, 23, 'atomFacts 钠相对原子质量');
if (!PT.atomFacts(18).trend.includes('稳定')) fail('氩的得失电子趋势应说明稳定结构');
if (PT.atomFacts(6).outer !== 4 || !PT.atomFacts(6).trend.includes('共用电子对')) fail('碳（最外层 4）的趋势说明不对');
if (!PT.atomFacts(5).trend.includes('共用电子对')) fail('硼（最外层 3、不成简单离子）的趋势说明应说共用电子对');
if (!PT.atomFacts(17).trend.includes('Cl⁻')) fail('氯的趋势应给出 Cl⁻');
if (!PT.atomFacts(19).trend.includes('K⁺')) fail('钾的趋势应给出 K⁺');
for (let z = 1; z <= 20; z += 1) {
  const svg = PT.atomSVG(z);
  eq(count(svg, /class="shell"/g), SHELLS[z].length, z + ' 号结构示意图弧线数');
  const nums = [...svg.matchAll(/class="n-sh"[^>]*>(\d+)</g)].map((m) => Number(m[1]));
  eq(nums.join(','), SHELLS[z].join(','), z + ' 号结构示意图各层电子数');
}
if (!PT.atomSVG(11).includes('+11')) fail('结构示意图圆心应写 +11');

/* ③ 新增数据：化合价 / 原子团 */
const VR = PT.VALENCE_ROWS;
eq(VR.length, 21, '常见化合价表行数');
const byEl = new Map(VR.map((r) => [r.el, r]));
for (const k of ['H', 'Na', 'K', 'Ag', 'Ca', 'Mg', 'Ba', 'Zn', 'Cu', 'Hg', 'Fe', 'Al', 'C', 'Si', 'O', 'S', 'F', 'Cl', 'N', 'P', 'Mn']) {
  if (!byEl.has(k)) fail('化合价表缺少元素 ' + k);
}
if (!byEl.get('Fe').v.includes('+2') || !byEl.get('Fe').v.includes('+3')) fail('铁应写 +2 / +3');
if (!byEl.get('Cu').v.includes('+1') || !byEl.get('Cu').v.includes('+2')) fail('铜应写 +1 / +2');
if (!byEl.get('O').note.includes('H₂O₂')) fail('氧的备注应提醒 H₂O₂ 中为 -1');
if (!byEl.get('Mn').v.includes('+7')) fail('锰应包含 +7（KMnO₄）');
if (!byEl.get('H').ex.includes('HCl') || !byEl.get('H').ex.includes('H₂O')) fail('氢的例子不对');
VR.forEach((r) => { if (!r.name || !r.v || !r.ex) fail('化合价行字段缺失：' + JSON.stringify(r)); });

const RR = PT.RADICAL_ROWS;
eq(RR.length, 9, '常见原子团条数');
const rad = new Map(RR.map((r) => [r.s, r]));
for (const [s, v, ion] of [['OH', '-1', 'OH⁻'], ['NO₃', '-1', 'NO₃⁻'], ['SO₄', '-2', 'SO₄²⁻'], ['CO₃', '-2', 'CO₃²⁻'], ['PO₄', '-3', 'PO₄³⁻'], ['NH₄', '+1', 'NH₄⁺']]) {
  if (!rad.has(s)) fail('原子团缺少 ' + s);
  eq(rad.get(s).v, v, s + ' 的化合价');
  eq(rad.get(s).ion, ion, s + ' 的离子符号');
}
RR.forEach((r) => { if (!r.name || !r.ex) fail('原子团行字段缺失：' + JSON.stringify(r)); });

const VQ = PT.VALENCE_QUIZ;
eq(VQ.length, 14, '化合价抽背题数');
VQ.forEach((it) => {
  if (!/^[+-][1-9]$/.test(it.a)) fail('化合价答案格式不对：' + JSON.stringify(it));
  if (!it.tip || !it.tip.includes('x =')) fail('化合价题应给列式提示：' + it.q);
});

/* ③ 新增数据：化学式 */
const FR = PT.FORMULA_ROWS;
eq(FR.length, 26, '化学式对照表行数');
const byName = new Map(FR.map((r) => [r.n, r.f]));
for (const [n, f] of [
  ['水', 'H₂O'], ['氧化铝', 'Al₂O₃'], ['氢氧化钙', 'Ca(OH)₂'], ['氢氧化亚铁', 'Fe(OH)₂'],
  ['硫酸铁', 'Fe₂(SO₄)₃'], ['硫酸铝', 'Al₂(SO₄)₃'], ['碳酸氢钠', 'NaHCO₃'],
  ['胆矾', 'CuSO₄·5H₂O'], ['尿素', 'CO(NH₂)₂'], ['乙醇', 'C₂H₅OH'], ['氯化亚铁', 'FeCl₂']
]) {
  if (!byName.has(n)) fail('化学式表缺少「' + n + '」');
  eq(byName.get(n), f, '「' + n + '」的化学式');
}
FR.forEach((r) => { if (!r.how) fail('化学式行缺推导：' + r.n); });
const FQ = PT.FORMULA_QUIZ;
eq(FQ.length, 20, '写出化学式题数');
const formulaSet = new Set(FR.map((r) => r.f));
FQ.forEach((it) => {
  if (!formulaSet.has(it.a)) fail('抽背答案不在对照表里：' + it.a + '（' + it.q + '）');
  if (!it.tip) fail('化学式题缺提示：' + it.q);
});
const FR_ = PT.FORMULA_READ;
eq(FR_.length, 10, '化学式读法题数');
FR_.forEach((it) => { if (!it.q.includes('「') || !it.a || !it.tip) fail('读法题字段不全：' + JSON.stringify(it)); });

/* 化学式里的元素符号都必须在 118 个元素里 */
const allSyms = new Set(EL.map((e) => e.sym));
function parseFormula(f) {
  return (f.replace(/[₀₁₂₃₄₅₆₇₈₉0-9·()（）]/g, '').match(/[A-Z][a-z]?/g) || []);
}
[...FR.map((r) => r.f), ...FQ.map((it) => it.a), ...FR_.map((it) => it.q.replace(/[「」读作什么？]/g, ''))].forEach((f) => {
  const tokens = parseFormula(f);
  if (!tokens.length) fail('化学式解析不出元素符号：' + f);
  tokens.forEach((t) => { if (!allSyms.has(t)) fail('化学式「' + f + '」里出现未知元素符号 ' + t); });
});

const FW = PT.formulaWriteHTML();
const FK = PT.formulaKeyHTML();
eq(count(FW, /<tr>/g), FQ.length + 1, '化学式默写表行数（含表头）');
eq(count(FK, /<tr>/g), FQ.length + 1, '化学式答案表行数（含表头）');
if (count(FW, /<tr><td>[^<]+<\/td><td><\/td><\/tr>/g) !== FQ.length) fail('化学式默写表应只留名称、化学式留空');
if (!FK.includes('Al₂O₃')) fail('化学式答案表缺少 Al₂O₃');

/* ③ 新增数据：离子 */
const IR = PT.ION_ROWS;
eq(IR.yang.length, 13, '阳离子条数');
eq(IR.yin.length, 12, '阴离子条数');
const ionSyms = new Set([...IR.yang, ...IR.yin].map((r) => r.s));
eq(ionSyms.size, 25, '离子符号应唯一');
for (const s of ['Na⁺', 'Mg²⁺', 'Al³⁺', 'Fe²⁺', 'Fe³⁺', 'NH₄⁺', 'OH⁻', 'SO₄²⁻', 'CO₃²⁻', 'PO₄³⁻', 'HCO₃⁻']) {
  if (!ionSyms.has(s)) fail('常见离子缺少 ' + s);
}
if (!IR.yang.some((r) => r.n === '亚铁离子' && r.s === 'Fe²⁺')) fail('阳离子应区分亚铁离子 Fe²⁺');
if (!IR.yang.some((r) => r.n === '铁离子' && r.s === 'Fe³⁺')) fail('阳离子应有铁离子 Fe³⁺');
const IQ = PT.ION_QUIZ;
eq(IQ.length, 24, '离子符号题数');
IQ.forEach((it) => {
  if (!ionSyms.has(it.a)) fail('离子题答案不在离子表里：' + it.a + '（' + it.q + '）');
  if (!it.tip) fail('离子题缺提示：' + it.q);
});

/* ③ 新增数据：必背清单 */
const MEMO = PT.MEMO;
eq(MEMO.length, 12, '必背清单节数（11 单元 + 跨单元）');
MEMO.slice(0, 11).forEach((sec, i) => eq(sec.u, '第 ' + (i + 1) + ' 单元', '清单单元顺序'));
eq(MEMO[11].u, '跨单元', '最后一节应是跨单元');
let memoItems = 0;
const memoText = [];
MEMO.forEach((sec) => {
  if (!sec.t) fail('清单节缺标题：' + sec.u);
  if (!sec.items.length) fail('清单节没有条目：' + sec.t);
  sec.items.forEach((it) => {
    if (!it.k || !it.v) fail('清单条目字段缺失：' + JSON.stringify(it));
    memoItems += 1;
    memoText.push(it.k + ' ' + it.v);
  });
});
if (memoItems < 70) fail('必背清单条目应不少于 70 条，实际 ' + memoItems);
const memoAll = memoText.join('\n');
for (const s of [
  '78%', '21%', '0.94%', '2KMnO₄ →(加热)', '催化剂', '一贴', '2H₂O →(通电)',
  'K Ca Na Mg Al Zn Fe Sn Pb (H) Cu Hg Ag Pt Au', 'Fe₂O₃ + 3CO →(高温) 2Fe + 3CO₂',
  'AgCl', 'BaSO₄', 'CaCO₃ + 2HCl', '缺铁—贫血', '缺碘—甲状腺肿大',
  '氧 > 硅 > 铝 > 铁', '酒精灯用外焰加热', '纯碱、苏打 Na₂CO₃', '生石灰 CaO',
  '自来水厂', 'CaSO₄（微溶）', '一定量溶剂', '暗紫色', '空气中：硫是淡蓝色火焰', '碳酸 H₂CO₃'
]) {
  if (!memoAll.includes(s)) fail('必背清单缺少关键条目：' + s);
}
if (VQ.some((it) => it.q.includes('K₂MnO₄'))) fail('K₂MnO₄ 中的锰价超出初中要求，不应作为抽背题');
if (!VQ.some((it) => it.q.includes('NH₄Cl'))) fail('化合价抽背应包含教材内的 NH₄Cl');

/* ③ 必背卡（③④⑤ 共用数据）与屏上抽背练习 */
const BB = PT.BIBEI;
eq(BB.length, 3, '必背卡节数');
eq(BB.map((s) => s.items.length).join(','), '10,4,7', '必背卡各节条数（化合价/写化学式/原子和离子）');
eq(BB.reduce((n, s) => n + s.items.length, 0), 21, '必背卡总条数');
BB.forEach((sec, si) => {
  if (!sec.t || !sec.hint) fail('必背卡节缺标题/提示：' + si);
  sec.items.forEach((it) => {
    if (!it.k || !it.v) fail('必背卡条目字段缺失：' + JSON.stringify(it));
    eq(count(it.q, /_{4}/g), 1, '抽背题面应恰一个挖空：' + it.q);
    if (!it.a) fail('抽背题缺答案：' + JSON.stringify(it));
  });
});
const flat = PT.bibeiFlat();
eq(flat.length, 21, '抽背练习卡池条数');
eq(flat[0].no + '-' + flat[9].no + '-' + flat[10].no + '-' + flat[20].no, '1-10-11-21', '抽背卡编号应连续 1–21');
flat.forEach((it) => {
  if (!it.k || !it.v || !it.q || !it.a) fail('抽背卡字段缺失：' + JSON.stringify(it));
  if (![0, 1, 2].includes(it.si)) fail('抽背卡节索引越界：' + it.si);
});
if (!flat.slice(0, 10).every((it) => it.si === 0) || !flat.slice(10, 14).every((it) => it.si === 1) || !flat.slice(14).every((it) => it.si === 2)) {
  fail('抽背卡分节应为 ③ 10 条 + ④ 4 条 + ⑤ 7 条');
}
const qHidden = PT.drillPromptHTML(flat[0], false);
if (!qHidden.includes('class="drill-blank"') || qHidden.includes('drill-fill')) fail('未看答案时题面只应出空线');
const qShown = PT.drillPromptHTML(flat[0], true);
if (!qShown.includes('class="drill-fill"') || !qShown.includes('>' + flat[0].a + '</b>')) fail('看答案后应在空线处回填答案');
if (qHidden.includes(flat[0].q) || qShown.includes('____')) fail('题面挖空未被替换');
for (const s of ['H、K、Na、Ag', 'Ca(OH)₂、Al₂(SO₄)₃', '核电荷数 = 质子数 = 核外电子数', '右上角']) {
  if (!flat.some((it) => it.q.includes(s) || it.a.includes(s) || it.v.includes(s))) fail('抽背卡缺少关键条目：' + s);
}
const bibeiV = PT.bibeiCardHTML(0);
eq(count(bibeiV, /<li>/g), 10, '必背卡·化合价渲染条数');
if (!bibeiV.includes('必背卡 · 化合价') || !bibeiV.includes('10 条 · 先背这些')) fail('必背卡·化合价标题/条数不对');
const bibeiF = PT.bibeiCardHTML(1);
eq(count(bibeiF, /<li>/g), 4, '必背卡·写化学式渲染条数');
if (!bibeiF.includes('4 条 · 五步法见下卡')) fail('必背卡·写化学式提示不对');
const bibeiA = PT.bibeiCardHTML(2);
eq(count(bibeiA, /<li>/g), 7, '必背卡·原子和离子渲染条数');
if (!bibeiA.includes('7 条 · 先背这些')) fail('必背卡·原子和离子提示不对');

/* ③ 口诀 */
const RULES = PT.RULES;
eq(RULES.length, 9, '口诀条数');
RULES.forEach((r) => { if (!r.t || !r.r || !r.b) fail('口诀条字段缺失：' + JSON.stringify(r)); });
const ruleAll = RULES.map((r) => r.r + r.b).join('\n');
// 化合价口诀把符号用 <ruby>钾<rt>K</rt></ruby> 标在字上方；比纯文本时还原成「钾(K)」再校验
const rulePlain = ruleAll.replace(/<ruby>([\u4e00-\u9fa5])<rt>([A-Za-z]+)<\/rt><\/ruby>/g, '$1($2)');
for (const s of ['氢氦锂铍硼', '钾钙钠镁铝', '一价钾(K)钠(Na)氯(Cl)氢(H)银(Ag)', '正价在左', '金属失电子']) {
  if (!rulePlain.includes(s)) fail('口诀缺少：' + s);
}
if (!ruleAll.includes('②') && !ruleAll.includes('③')) fail('口诀应指路到细节视图');
// ruby 结构：化合价口诀的字必须全带符号标注，不能漏标或写反（rt 在前）
eq(count(ruleAll, /<ruby>[\u4e00-\u9fa5]<rt>[A-Za-z]+<\/rt><\/ruby>/g), 18, '化合价口诀 ruby 标注数（钾钠氯氢银氧钙钡镁锌铝硅磷铁碳硫铜汞）');
if (/<rt>[^<]*<\/rt>(?!<\/ruby>)/.test(ruleAll)) fail('ruby 结构异常：rt 后面应紧跟 </ruby>');
if (count(PT.rulesHTML(), /class="recite ruby-recite"/g) !== 1) fail('含 ruby 的口诀应加 ruby-recite 类以撑开行高');

/* ④ 周期表 / 卡片 / 搜索 / 详情 */
const table = PT.tableHTML();
const zsInTable = [...table.matchAll(/data-z="(\d+)"/g)].map((m) => Number(m[1]));
eq(zsInTable.length, 118, '周期表单元数');
eq(new Set(zsInTable).size, 118, '周期表单元序号应唯一');
for (const z of [1, 2, 20, 57, 71, 89, 103, 104, 118]) {
  if (zsInTable.indexOf(z) < 0) fail('周期表缺少 ' + z + ' 号');
}
eq(count(table, /class="el [^"]*"[^>]*grid-row:9/g), 15, '镧系应排第 9 行 15 个');
eq(count(table, /class="el [^"]*"[^>]*grid-row:10/g), 15, '锕系应排第 10 行 15 个');
const core = PT.coreHTML({mask: {}, revealed: {}});
eq(count(core, /class="core-card"/g), 20, '前 20 号卡片数');
eq(count(core, /class="core-line"/g), 4, '前 20 号应分四句四行');
const zOrder = [...core.matchAll(/data-z="(\d+)"/g)].map((m) => Number(m[1]));
eq(zOrder.join(','), Array.from({length: 20}, (_, i) => i + 1).join(','), '卡片顺序应为 1→20（口诀顺序）');
// 化合价：20 张卡每张都要有值，变价元素的多个价全列（复用 ③ 表 + 补齐稀有气体/Li/Be/B）
eq(count(core, /<span class="cc-val">/g), 20, '前 20 号卡片都应带化合价');
const valOfCard = (z) => (core.match(new RegExp('data-z="' + z + '"[\\s\\S]*?<span class="cc-val">([^<]*)<\\/span>')) || [])[1];
for (const [z, v] of [[1,'+1'],[2,'0'],[3,'+1'],[4,'+2'],[5,'+3'],[6,'+2 / +4'],[7,'-3 / +2 / +4 / +5'],[8,'-2'],[9,'-1'],[10,'0'],[11,'+1'],[12,'+2'],[13,'+3'],[14,'+4'],[15,'+5'],[16,'-2 / +4 / +6'],[17,'-1 / +5'],[18,'0'],[19,'+1'],[20,'+2']]) {
  eq(valOfCard(z), v, z + ' 号卡片化合价');
}
const masked = PT.coreHTML({mask: {sym: true, name: true, z: true}, revealed: {}});
eq(count(masked, />\?</g), 60, '遮住三类时 20 张卡应有 60 个问号');
eq(count(PT.coreHTML({mask: {sym: true}, revealed: {3: true}}), />\?</g), 19, '单张卡片翻面后其余 19 张仍遮住');
const valMasked = PT.coreHTML({mask: {val: true}, revealed: {}});
eq(count(valMasked, /<span class="cc-val masked">\?<\/span>/g), 20, '遮住化合价时 20 张卡的化合价都应打码');
eq(count(PT.coreHTML({mask: {val: true}, revealed: {3: true}}), /<span class="cc-val masked">\?<\/span>/g), 19, '单张卡片翻面后其余 19 张化合价仍遮住');
if (!html.includes('data-mask="val"')) fail('缺少「遮住化合价」按钮');
const rhyme = PT.rhymeHTML();
eq(count(rhyme, /<br>/g), 3, '口诀应分四行');
if (rhyme.indexOf('氢氦锂铍硼') < 0 || rhyme.indexOf('钙') < 0) fail('口诀内容不对');
eq(PT.visibleZ({q: 'Fe'}).join(','), '26', '搜索符号');
eq(PT.visibleZ({q: '铁'}).join(','), '26', '搜索名称');
eq(PT.visibleZ({q: '26'}).join(','), '26', '搜索序号');
eq(PT.visibleZ({onlyCore: true}).length, 28, '只亮必背 + 常见（20 + 8）');
eq(PT.visibleZ({cat: 'noble'}).length, 7, '稀有气体 7 个');
eq(PT.visibleZ({cat: 'noble', onlyCore: true}).length, 3, '稀有气体里必背的 3 个（He/Ne/Ar）');
const d26 = PT.detailOf(26);
if (!d26 || d26.name !== '铁' || !d26.pos.includes('第 4 周期') || !d26.lvName.includes('常见')) {
  fail('铁详情不对：' + JSON.stringify(d26));
}
const d104 = PT.detailOf(104);
if (!d104 || d104.name !== '𬬻' || !d104.pos.includes('第 7 周期')) fail('104 号详情不对：' + JSON.stringify(d104));

/* ④ 抽背：元素三方向保持原口径 */
eq(PT.quizItem('z2sn', '1', () => 0).z, 1, '抽背（序号→符号名称）第一题');
eq(PT.quizItem('z2sn', '1', () => 0).a, 'H（氢）', '抽背答案格式');
eq(PT.quizItem('z2sn', '0', () => 0.9995).z, 20, '给序号只考前 20 号（选全部也只到 20）');
if (!PT.quizItem('s2n', '1', () => 0).q.includes('「H」')) fail('抽背（符号→名称）问法不对');
eq(PT.quizItem('n2s', '1', () => 0).a, 'H', '抽背（名称→符号）答案不对');
eq(PT.quizItem('s2n', '2', () => 0.999).z, 80, '符号/名称题可抽必背+常见（末位 80 号汞）');
eq(typeof PT.quizItem('n2s', '0', () => 0.9995).z, 'number', '名称题可抽全部');

/* ④ 抽背：新增四方向 */
const vqIt = PT.quizItem('vq', '1', () => 0);
if (vqIt.z !== undefined) fail('化合价题不应带元素序号');
if (!vqIt.q.includes('化合价') || !/^[+-][1-9]$/.test(vqIt.a)) fail('化合价题问法/答案不对：' + JSON.stringify(vqIt));
const n2fIt = PT.quizItem('n2f', '1', () => 0);
if (n2fIt.z !== undefined || !n2fIt.q.startsWith('写出')) fail('写化学式题格式不对：' + JSON.stringify(n2fIt));
const f2nIt = PT.quizItem('f2n', '1', () => 0);
if (f2nIt.z !== undefined || !f2nIt.q.includes('「')) fail('化学式读法题格式不对：' + JSON.stringify(f2nIt));
const n2iIt = PT.quizItem('n2i', '1', () => 0);
if (n2iIt.z !== undefined || !n2iIt.q.includes('离子')) fail('离子符号题格式不对：' + JSON.stringify(n2iIt));
eq(PT.quizItem('n2f', '0', () => 0.999).a, PT.quizItem('n2f', '1', () => 0.999).a, '非元素题忽略范围选择');

/* ④ 渲染函数 */
const vHtml = PT.valenceHTML();
eq(count(vHtml, /class="v"/g), 30, '化合价 + 原子团共 30 个可遮格');
for (const s of ['KMnO₄', 'SO₄²⁻', 'NH₄⁺', 'OH⁻', 'FeCl₃']) {
  if (!vHtml.includes(s)) fail('化合价页缺少 ' + s);
}
eq(count(PT.formulaHTML(), /<tr>/g), 27, '化学式对照表行数（含表头）');
if (!PT.formulaHTML().includes('Al₂O₃')) fail('化学式对照表缺少 Al₂O₃');
const at = PT.atomTableHTML();
eq(count(at, /<tr>/g), 21, '原子结构表行数（含表头）');
if (!at.includes('35.5') || !at.includes('Ca²⁺') || !at.includes('2, 8, 8, 2')) fail('原子结构表内容不全');
eq(count(PT.ionHTML(), /class="v"/g), 25, '离子页 25 个可遮格');
if (!PT.ionHTML().includes('阳离子') || !PT.ionHTML().includes('阴离子')) fail('离子页应分阳/阴两组');
const memoH = PT.memoHTML();
eq(count(memoH, /class="card memo"/g), 12, '必背清单渲染节数');
eq(count(memoH, /class="mi-v v" role="button" tabindex="0"/g), memoItems, '必背清单每条答案都应可点击遮挡/显示');
eq(count(memoH, /class="eq-arr"/g), 6, '必背清单方程式条件应渲染在箭头上方（6 处）');
if (!memoH.includes('<span class="eq-cond">MnO₂ 催化、加热</span>')) fail('箭头上方条件内容不对');
if (!html.includes('.mi-v.covered')) fail('必背清单缺少答案遮挡样式');
if (!/function toggleMemoItem\(/.test(script) || !/function memoMaskAll\(/.test(script)) fail('必背清单缺少逐条/一键遮挡逻辑');
eq(count(PT.rulesHTML(), /class="rule"/g), 9, '口诀渲染条数');

/* ---------- ⑤ DOM 桩跑 init()：8 个视图 + 非法 hash 回退 ---------- */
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
  try { vm.runInContext(script, stubCtx, { filename: '化学必背.js' }); }
  catch (e) { fail('页面脚本运行错误（DOM 桩 ' + hash + '）：' + e.message); }
  return byId;
}

const byId = runStub('#view=table');
eq(count(byId.ptable.innerHTML, /data-z="\d+"/g), 118, 'DOM 渲染周期表单元数');
eq(count(byId.coreGrid.innerHTML, /class="core-card"/g), 20, 'DOM 渲染前 20 卡片数');
eq(count(byId.legend.innerHTML, /class="chip/g), 11, '图例（全部 + 10 类）');
eq(count(byId.writeTable.innerHTML, /<tr>/g), 21, '默写表 20 行 + 表头');
eq(count(byId.answerKey.innerHTML, /<tr>/g), 21, '答案表 20 行 + 表头');
eq(count(byId.valenceWrap.innerHTML, /class="v"/g), 30, 'DOM 渲染化合价可遮格');
eq(count(byId.formulaWrap.innerHTML, /<tr>/g), 27, 'DOM 渲染化学式对照表');
eq(count(byId.formulaWrite.innerHTML, /<tr>/g), 21, 'DOM 渲染化学式默写表');
eq(count(byId.formulaKey.innerHTML, /<tr>/g), 21, 'DOM 渲染化学式答案表');
eq(count(byId.atomTable.innerHTML, /<tr>/g), 21, 'DOM 渲染原子结构表');
if (!byId.atomDiagram.innerHTML.includes('class="atom-svg"') || !byId.atomDiagram.innerHTML.includes('质子数')) {
  fail('DOM 未渲染原子结构示意图');
}
if (!byId.atomDiagram.innerHTML.includes('2, 8, 1')) fail('默认应显示 11 号钠（2, 8, 1）');
eq(count(byId.ionWrap.innerHTML, /class="v"/g), 25, 'DOM 渲染离子可遮格');
eq(count(byId.memoWrap.innerHTML, /class="card memo"/g), 12, 'DOM 渲染必填清单节数');
eq(count(byId.bibeiValence.innerHTML, /<li>/g), 10, 'DOM 必背卡·化合价 10 条');
eq(count(byId.bibeiFormula.innerHTML, /<li>/g), 4, 'DOM 必背卡·写化学式 4 条');
eq(count(byId.bibeiAtom.innerHTML, /<li>/g), 7, 'DOM 必背卡·原子和离子 7 条');
eq(count(byId.rules.innerHTML, /class="rule"/g), 9, 'DOM 渲染口诀条数');
if (!byId.qpool.disabled) fail('给序号模式应锁住范围选择（只考前 20 号）');
if (!byId['view-table'].classList.contains('active')) fail('深链 #view=table 未落在完整周期表');
if (byId['view-core'] && byId['view-core'].classList.contains('active')) fail('深链 #view=table 时前 20 页不应同时激活');

/* 每个视图的深链都能落到对应 section */
VIEWS.forEach((v) => {
  const b = runStub('#view=' + v);
  if (!b['view-' + v].classList.contains('active')) fail('深链 #view=' + v + ' 未生效');
  VIEWS.filter((x) => x !== v).forEach((x) => {
    if (b['view-' + x] && b['view-' + x].classList.contains('active')) fail('深链 #view=' + v + ' 时 #view-' + x + ' 不应同时激活');
  });
});

/* 关键回归：VIEWS 若是普通对象，#view=constructor 会命中原型链并报错白屏 */
const bad = runStub('#view=constructor');
if (!bad['view-core'].classList.contains('active')) fail('非法 hash #view=constructor 应回 core');
if (bad['view-constructor']) fail('非法 hash 不应创建 view-constructor');

/* 页签 / section / 注册表三处一致 */
const tabViews = [...html.matchAll(/data-v="([a-z]+)"/g)].map((m) => m[1]);
eq(tabViews.join(','), PT.VIEWS.join(','), '页签 data-v 顺序与 PT.VIEWS 一致');
PT.VIEWS.forEach((v) => { if (!html.includes('id="view-' + v + '"')) fail('缺少视图 section #view-' + v); });

/* ---------- ⑥ 入口与发布 ---------- */
const start = read('开始.html');
const cardAt = start.indexOf("{ key: 'chemtable'");
if (cardAt < 0) fail('开始.html 缺少 chemtable 卡片');
const cardEnd = start.indexOf('\n    {', cardAt);
const card = start.slice(cardAt, cardEnd < 0 ? undefined : cardEnd);
if (!card.includes("href: '化学/元素周期表.html'")) fail('chemtable 卡片 href 不对');
if (!card.includes("quick: '#view=core'")) fail('chemtable 卡片 quick 深链不对');
if (!card.includes("name: '化学必背'")) fail('chemtable 卡片名应改为「化学必背」');
if (!card.includes('化合价')) fail('chemtable 卡片描述应提到化合价');
if (!/chemtable:\s*'化学'/.test(start)) fail('GROUP_OF 未把 chemtable 归入化学组');
if (!start.includes("'化学/元素周期表.html'")) fail('开始.html 找不到页面路径');
const assemble = read('工具/assemble-site.sh');
if (!/pub 化学\/元素周期表\.html\s+化学\/元素周期表\.html/.test(assemble)) fail('发布白名单缺少本页');
const contract = read('docs/plans/开始页与深链契约.md');
if (!/#view=core\\?\|table\\?\|valence\\?\|formula\\?\|atom\\?\|memo\\?\|rules\\?\|quiz/.test(contract)) fail('开始页与深链契约.md 缺少本页 hash 行');
if (!contract.includes('化学必背')) fail('开始页与深链契约.md 没有提到化学必背');
const manual = read('化学/使用说明.md');
for (const s of ['化学/元素周期表.html', '化学必背', 'valence', 'memo']) {
  if (!manual.includes(s)) fail('化学/使用说明.md 缺少：' + s);
}

console.log('✓ 化学必背自检通过：118 元素 / 8 视图 / 数据结构与渲染 / 入口与白名单齐全');
