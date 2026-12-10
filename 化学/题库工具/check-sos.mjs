#!/usr/bin/env node
// 化学急救包 · 数据 / 判分 / 打印自检
//
// 用法：
//   node 化学/题库工具/check-sos.mjs            普通体检
//   node 化学/题库工具/check-sos.mjs --strict   发布前严格体检
//
// 从 化学/化学急救包.html 抽出 <script id="sos-data">（数据）与 <script id="core">（纯逻辑），
// 在 node vm 里跑，检查五件事：
//   ① 25 条方程式齐全、编号 1–25 不重不漏、每条两边原子守恒（配平）；
//   ② 判分：标准写法判对、漏条件判半对、系数错判错、全角/下标变体判对；
//   ③ 30 道题字段自洽（选项数、答案下标、空是否齐全、计算题数值容差）；
//   ④ 打印清单用到的字段（编号 / 反应名）齐全；
//   ⑤ 归一化边界（全角、下标、条件同义词）。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

function bumpCoef(s) {
  if (/^\d/.test(s)) return s.replace(/^(\d+)/, (m, n) => String(Number(n) + 1));
  return '3' + s;
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '化学', '化学急救包.html');
const STRICT = process.argv.includes('--strict');

const html = readFileSync(FILE, 'utf8');
const dataM = html.match(/<script id="sos-data" type="application\/json">([\s\S]*?)<\/script>/);
const coreM = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!dataM || !coreM) {
  console.error('✗ 找不到 sos-data / core 脚本，文件结构被改坏了？');
  process.exit(1);
}

let DATA;
try {
  DATA = JSON.parse(dataM[1]);
} catch (e) {
  console.error('✗ sos-data 不是合法 JSON：' + e.message);
  process.exit(1);
}

const ctx = { console, JSON, Math, Object, Array, String, Number, parseInt, parseFloat, isNaN, RegExp, Date };
vm.createContext(ctx);
try {
  new vm.Script(coreM[1], { filename: '化学急救包.core.js' });
  vm.runInContext(coreM[1], ctx, { filename: '化学急救包.core.js' });
} catch (e) {
  console.error('✗ core 脚本错误：' + e.message);
  process.exit(1);
}
const SOS = ctx.SOS;
if (!SOS) {
  console.error('✗ core 没有导出 SOS');
  process.exit(1);
}
SOS.init(DATA);

const fails = [];
let checks = 0;
function ok(cond, msg, detail) {
  checks++;
  if (!cond) fails.push(msg + (detail ? '：' + detail : ''));
}
function eqInput(e, over) {
  return Object.assign({ left: e.left, cond: e.cond || '', right: e.right }, over || {});
}

// ---------- ① 方程式 ----------
const eqs = DATA.equations;
ok(eqs.length === 25, '方程式数量应为 25', '实际 ' + eqs.length);

const seenNo = new Set();
eqs.forEach((e) => {
  ok(Number.isInteger(e.no) && e.no >= 1 && e.no <= 25, '编号越界', String(e.no));
  ok(!seenNo.has(e.no), '编号重复', String(e.no));
  seenNo.add(e.no);
  ok(!!e.left && !!e.right, '第 ' + e.no + ' 条缺左式或右式');
  ok(!!e.tag, '第 ' + e.no + ' 条缺反应名（打印清单要用）');
  ok([1, 2, 3, 4, 5, 6].includes(e.g), '第 ' + e.no + ' 条分组非法', String(e.g));
  ok(SOS.eqBalanced(e), '第 ' + e.no + ' 条没有配平（两边原子不守恒）', e.tag);
  if (STRICT) {
    ok(!!e.hint, '第 ' + e.no + ' 条缺提示');
    SOS.condSet(e.cond || '').forEach((c) => {
      ok(['点燃', '加热', '高温', '通电', 'MnO2', '常温'].includes(c), '第 ' + e.no + ' 条条件不在词表', c);
    });
  }
});
for (let i = 1; i <= 25; i++) ok(seenNo.has(i), '缺第 ' + i + ' 号方程式');

const groups = new Set(DATA.groups.map((g) => g.id));
eqs.forEach((e) => ok(groups.has(e.g), '第 ' + e.no + ' 条的分组不在 groups 里'));
DATA.groups.forEach((g) => {
  ok(eqs.some((e) => e.g === g.id), '分组「' + g.name + '」没有题');
});

// 判分
eqs.forEach((e) => {
  const good = SOS.judgeEq(e, eqInput(e));
  ok(good.res === 'ok', '第 ' + e.no + ' 条标准写法被判错', good.msg);

  if ((e.cond || '').trim()) {
    const noCond = SOS.judgeEq(e, eqInput(e, { cond: '' }));
    ok(noCond.res === 'half', '第 ' + e.no + ' 条漏条件应判「半对」', noCond.res + '/' + noCond.msg);
  }

  const swapped = SOS.judgeEq(e, { left: e.right, cond: e.cond, right: e.left });
  ok(swapped.res === 'bad', '第 ' + e.no + ' 条反应物与生成物写反后仍判对');
  const bumped = bumpCoef(e.left);
  if (bumped !== e.left) {
    const r2 = SOS.judgeEq(e, { left: bumped, cond: e.cond, right: e.right });
    ok(r2.res === 'bad', '第 ' + e.no + ' 条系数改错后仍判对', bumped);
  }
});

// 条件同义词
const e2 = eqs.find((e) => e.cond === '△');
if (e2) {
  const r = SOS.judgeEq(e2, eqInput(e2, { cond: '加热' }));
  ok(r.res === 'ok', '「加热」应等价于「△」', r.msg);
}
const e3 = eqs.find((e) => e.cond && e.cond.indexOf('MnO2') === 0);
if (e3) {
  const r = SOS.judgeEq(e3, eqInput(e3, { cond: '催化剂' }));
  ok(r.res === 'ok' || r.res === 'half', '「催化剂」应能识别为 MnO2', r.msg);
}

// ---------- ③ 题目 ----------
const qs = DATA.questions;
ok(qs.length === 32, '题目数量应为 32', '实际 ' + qs.length);
const must = qs.filter((q) => q.must).length;
ok(must === 22, '必做应为 22 题', '实际 ' + must);
ok(qs.length - must === 10, '选做应为 10 题', '实际 ' + (qs.length - must));

const ids = new Set();
qs.forEach((q) => {
  ok(!!q.id && !ids.has(q.id), '题号重复或缺失', q.id);
  ids.add(q.id);
  ok(['choice', 'fill', 'calc'].includes(q.type), '题型非法', q.id + '/' + q.type);
  ok(!!q.stem, q.id + ' 缺题干');
  ok(!!q.tag, q.id + ' 缺考点标签');
  ok(!!q.why, q.id + ' 缺解析');
  if (q.type === 'choice') {
    ok(Array.isArray(q.options) && q.options.length === 4, q.id + ' 选项不是 4 个');
    ok(Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.options.length, q.id + ' 答案下标越界');
    const r = SOS.judgeChoice(q, q.ans);
    ok(r.res === 'ok', q.id + ' 正确选项被判错');
    const wrong = SOS.judgeChoice(q, (q.ans + 1) % 4);
    ok(wrong.res === 'bad', q.id + ' 错误选项被判对');
    const dup = new Set(q.options);
    ok(dup.size === q.options.length, q.id + ' 有重复选项');
  } else {
    ok(Array.isArray(q.blanks) && q.blanks.length > 0, q.id + ' 没有空');
    q.blanks.forEach((b) => {
      ok(['short', 'num', 'eq', 'long'].includes(b.kind), q.id + ' 空类型非法', b.k + '/' + b.kind);
      ok(!!b.k, q.id + ' 有空缺编号');
      ok(!!b.ask, q.id + ' 有空缺问法', b.k);
      if (b.kind === 'long') {
        ok(!!b.ref, q.id + ' ' + b.k + ' 长空缺参考答案');
      } else {
        ok(b.ans !== '' && b.ans != null, q.id + ' ' + b.k + ' 缺答案');
        const r = SOS.judgeBlank(b, b.ans);
        ok(r.res === 'ok', q.id + ' ' + b.k + ' 的标准答案判错', r.msg);
        if (b.kind === 'num') {
          ok(typeof b.tol === 'number' && b.tol > 0, q.id + ' ' + b.k + ' 计算空缺容差');
          const far = String(Number(b.ans) + (b.tol || 0) + 1);
          ok(SOS.judgeBlank(b, far).res === 'bad', q.id + ' ' + b.k + ' 明显错值被判对');
        }
        if (b.kind === 'eq') {
          const parts = SOS.splitEq(b.ans);
          ok(!!parts, q.id + ' ' + b.k + ' 方程式答案无法拆分', b.ans);
          if (parts) ok(SOS.judgeEq(parts, parts).res === 'ok', q.id + ' ' + b.k + ' 方程式答案自身判不过');
        }
      }
    });
  }
});

// ---------- ⑤ 归一化 ----------
ok(SOS.norm('２Ｈ₂Ｏ₂') === SOS.norm('2H2O2'), '全角/下标归一化失败', SOS.norm('２Ｈ₂Ｏ₂'));
ok(SOS.norm('2 H2O2 ') === '2H2O2', '空格归一化失败');
ok(SOS.norm('4P → 2P2O5') === '4P=2P2O5', '箭头归一化失败', SOS.norm('4P → 2P2O5'));
const ca = SOS.countAtoms('Ca(OH)2');
ok(ca.Ca === 1 && ca.O === 2 && ca.H === 2, '括号计数错误', JSON.stringify(ca));
const al = SOS.countAtoms('Al2(SO4)3');
ok(al.Al === 2 && al.S === 3 && al.O === 12, 'Al2(SO4)3 计数错误', JSON.stringify(al));

// ---------- 汇总 ----------
if (fails.length) {
  console.error('✗ ' + fails.length + ' 项不合格（共 ' + checks + ' 项）：');
  fails.slice(0, 30).forEach((f) => console.error('  · ' + f));
  if (fails.length > 30) console.error('  … 还有 ' + (fails.length - 30) + ' 项');
  process.exit(1);
}
console.log('✓ 25 条方程式齐全、编号 1–25、每条两边原子守恒');
console.log('✓ 判分 0 误判（标准写法对 / 漏条件半对 / 系数错判错 / 条件同义词）');
console.log('✓ 32 道题字段自洽（22 必做 + 10 选做；选项、空、答案、容差）');
console.log('✓ 归一化边界通过（全角、下标、空格、箭头、括号计数）');
console.log('— 共 ' + checks + ' 项断言' + (STRICT ? '（strict）' : ''));
