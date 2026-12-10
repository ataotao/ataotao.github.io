/* 语文月考急救包自检：从单文件 HTML 抽取内嵌 JSON，校验题量/答案/重复 id/分组/默写答案来自原文
 * 用法：node 语文/题库工具/check-sos.mjs
 * 退出码 0 = 全过
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const html = readFileSync(join(root, '语文', '月考急救包.html'), 'utf8');

const m = html.match(/<script id="sos-data" type="application\/json">([\s\S]*?)<\/script>/);
if (!m) { console.error('✗ 找不到 <script id="sos-data">'); process.exit(1); }
let D;
try { D = JSON.parse(m[1]); }
catch (e) { console.error('✗ sos-data 不是合法 JSON：' + e.message); process.exit(1); }

const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };

// ---- id 唯一 ----
const ids = [];
const pushQ = q => { if (q && q.id) ids.push(q.id); };
(D.recite?.Groups || []).forEach(g => (g.items || []).forEach(pushQ));
(D.passages || []).forEach(p => (p.qs || []).forEach(pushQ));
(D.poem || []).forEach(p => (p.qs || []).forEach(pushQ));
(D.activity || []).forEach(a => (a.tasks || []).forEach(pushQ));
(D.wenyan || []).forEach(w => (w.qs || []).forEach(pushQ));
(D.bookQuick || []).forEach(b => (b.qs || []).forEach(pushQ));
const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
ok(dup.length === 0, `重复 id：${[...new Set(dup)].join(', ')}`);

// ---- 题量 ----
const nRecite = (D.recite?.Groups || []).reduce((a, g) => a + (g.items || []).length, 0);
const nPassage = (D.passages || []).reduce((a, p) => a + (p.qs || []).length, 0);
const nPoem = (D.poem || []).reduce((a, p) => a + (p.qs || []).length, 0);
const nActivity = (D.activity || []).reduce((a, a2) => a + (a2.tasks || []).length, 0);
const nWenyan = (D.wenyan || []).reduce((a, w) => a + (w.qs || []).length, 0);
const nBook = (D.bookQuick || []).reduce((a, b) => a + (b.qs || []).length, 0);
const total = nRecite + nPassage + nPoem + nActivity + nWenyan + nBook;
const must = nRecite + nPassage + nPoem;
const opt = nActivity + nWenyan + nBook;

ok(nRecite === 10, `默写应 10 题，实为 ${nRecite}`);
ok((D.passages || []).length === 4, `语段应 4 段，实为 ${(D.passages || []).length}`);
ok(nPassage === 16, `语段综合应 16 题，实为 ${nPassage}`);
ok((D.poem || []).length === 2, `诗歌应 2 首，实为 ${(D.poem || []).length}`);
ok(nPoem === 4, `诗歌应 4 题，实为 ${nPoem}`);
ok(nActivity === 4, `综合性学习应 4 题，实为 ${nActivity}`);
ok(nWenyan === 8, `文言文应 8 题，实为 ${nWenyan}`);
ok(nBook === 6, `名著应 6 题，实为 ${nBook}`);
ok(total === 48, `总题量应 48，实为 ${total}`);
ok(must === 30, `必做应 30，实为 ${must}`);
ok(opt === 18, `选做应 18，实为 ${opt}`);

// ---- 每题答案存在 ----
const checkAns = q => {
  if (!q) return;
  if (q.options) {
    ok(Array.isArray(q.options) && q.options.length === 4, `${q.id} 选项应为 4 个`);
    ok(Number.isInteger(q.a) && q.a >= 0 && q.a <= 3, `${q.id} 正确下标 a 非法：${q.a}`);
  } else {
    ok(!!(q.ans || q.ref), `${q.id} 缺 ans/ref`);
  }
  ok(typeof q.q === 'string' && q.q.length > 3, `${q.id} 题干过短或缺失`);
};
(D.passages || []).forEach(p => (p.qs || []).forEach(checkAns));
(D.poem || []).forEach(p => (p.qs || []).forEach(checkAns));
(D.activity || []).forEach(a => (a.tasks || []).forEach(checkAns));
(D.wenyan || []).forEach(w => (w.qs || []).forEach(checkAns));
(D.bookQuick || []).forEach(b => (b.qs || []).forEach(checkAns));

// ---- 语段 4 小题题型顺序 + 加点词与正文一致 ----
const KINDS = ['字音', '字形', '词语', '病句'];
(D.passages || []).forEach(p => {
  const ks = (p.qs || []).map(q => q.kind).join(',');
  ok(ks === KINDS.join(','), `${p.id} 题型顺序应为 字音,字形,词语,病句，实为 ${ks}`);
  ok(!/（加点）/.test(p.text || ''), `${p.id} 正文不应残留「（加点）」文字`);
  ok(Array.isArray(p.dots) && p.dots.length >= 3, `${p.id} 缺 dots 加点词表`);
  (p.dots || []).forEach(w => ok((p.text || '').includes(w), `${p.id} 加点词「${w}」不在正文中`));
});

// ---- 默写答案逐字来自仓库原文 ----
function readJSON(name) {
  try { return JSON.parse(readFileSync(join(root, '语文', '数据', name), 'utf8')); }
  catch { return null; }
}
let corpus = '';
const srcFiles = ['背诵-文言文.json', '背诵-诗词.json', '背诵-现代文.json', '背诵-九上补.json',
  '背诵-七上.json', '背诵-七下八上.json', '背诵-八下.json', '背诵-九下.json'];
for (const f of srcFiles) {
  const arr = readJSON(f) || [];
  for (const p of arr) for (const para of (p.paras || [])) corpus += (para.text || '') + '\n';
}
const bank = ['背诵-考点.json', '背诵-考点-文言文.json', '背诵-考点-诗词1.json', '背诵-考点-诗词2.json',
  '背诵-考点-现代文.json', '背诵-考点-七上七下.json', '背诵-考点-八上.json', '背诵-考点-八下.json', '背诵-考点-九下.json'];
for (const f of bank) {
  const arr = readJSON(f) || [];
  for (const p of arr) for (const it of (p.items || [])) corpus += (it.ans || '') + '\n';
}
const norm = s => String(s || '').replace(/[\s，。！？；：、,.\-—…"'“”‘’（）()]/g, '');
const corpusN = norm(corpus);
(D.recite?.Groups || []).forEach(g => (g.items || []).forEach(it => {
  ok(corpusN.includes(norm(it.ans)), `默写 ${it.id} 答案不在原文中：${it.ans}`);
}));
(D.poem || []).forEach(p => (p.qs || []).forEach(q => {
  if (q.type === 'fill') ok(corpusN.includes(norm(q.ans)), `诗歌 ${q.id} 填句不在原文：${q.ans}`);
}));

// ---- 文言文 text 非空 + 义项题选项句子必须在节选原文内 ----
(D.wenyan || []).forEach(w => {
  ok(typeof w.text === 'string' && w.text.length > 40, `${w.id} 原文过短`);
  (w.qs || []).forEach(q => {
    if (!/加点词的解释/.test(q.q || '')) return;
    (q.options || []).forEach(o => {
      const sent = String(o).split('（')[0].replace(/^[A-D][.．、]\s*/, '');
      ok((w.text || '').includes(sent), `${q.id} 选项句子「${sent}」不在节选原文中`);
    });
  });
});

// ---- 字词清单 ----
const units = (D.wordList || []).map(u => u.unit);
ok(units.includes('第四单元') && units.includes('第五单元') && units.includes('第六单元'),
  `字词清单单元不全：${units.join('/')}`);
const wordTotal = (D.wordList || []).reduce((a, u) => a + (u.items || []).length, 0);
ok(wordTotal >= 90, `字词总量应 ≥90，实为 ${wordTotal}`);

// ---- 打印步骤卡 ----
ok(((D.steps?.noncont) || []).length >= 5, '非连续性文本步骤卡应 ≥5 步');
ok(((D.steps?.literary) || []).length >= 5, '文学类文本步骤卡应 ≥5 步');
ok((D.essayCheck || []).length === 10, `作文自检应 10 条，实为 ${(D.essayCheck || []).length}`);

// ---- 输出 ----
if (fails.length) {
  console.error(`✗ 急救包自检失败（${fails.length} 项）：`);
  fails.forEach(f => console.error('  - ' + f));
  process.exit(1);
}
console.log('✓ 急救包自检通过');
console.log(`  总题量 ${total} / 必做 ${must} / 选做 ${opt}`);
console.log(`  默写 ${nRecite} · 语段 ${nPassage}(${(D.passages || []).length}段) · 诗歌 ${nPoem} · 综合 ${nActivity} · 文言 ${nWenyan} · 名著 ${nBook}`);
console.log(`  字词 ${wordTotal} 条 · 作文自检 ${(D.essayCheck || []).length} 条`);
