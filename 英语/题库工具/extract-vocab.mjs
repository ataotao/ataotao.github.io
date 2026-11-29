#!/usr/bin/env node
/* 英语单词闪练卡 · 词库 + 例句提取
 * 从 apps/english/src/data/{沪教版,沪教牛津小学}/*.ts 提取词库，
 * 并从粤学词 full-data.js / primary-data.js 注入真实语料库例句，
 * → 英语/源/train.data.js
 *
 * apps/english 是词库的单一真相源；例句来自粤学词（同教材词表体系的词典例句，
 * 非课文原文——仓库无课文原文数据）。词条紧凑数组：
 *   [english, ipa, pos, chinese, example, exampleZh]，无例句时后两位为空串。
 * 用法：node 英语/题库工具/extract-vocab.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const DATA_DIR = path.join(ROOT, 'apps', 'english', 'src', 'data');
const OUT = path.join(ROOT, '英语', '源', 'train.data.js');
const LEXICONS = [
  ['英语/yuexueci-web/full-data.js', 'FULL_LEXICON'],
  ['英语/yuexueci-web/primary-data.js', 'PRIMARY_LEXICON']
];

/* 词形归一化：小写 + 去首尾 + 折叠内部空格 */
function norm(s) { return String(s || '').trim().toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' '); }

/* 不规则变形（与 英语/源/train.core.js 的 IRREG 同源；改一处要同步另一处） */
const IRREG = {
  run: ['ran', 'runs', 'running'], sink: ['sank', 'sunk', 'sinking'], spring: ['sprang'],
  tear: ['tore', 'torn', 'tearing'], lie: ['lay', 'lain', 'lying'], hit: ['hit', 'hitting'],
  bet: ['bet', 'betting'], fight: ['fought', 'fighting'], catch: ['caught'], find: ['found'],
  hold: ['held'], teach: ['taught'], think: ['thought'], buy: ['bought'], bring: ['brought'],
  sit: ['sat'], stand: ['stood'], get: ['got', 'gotten'], go: ['went', 'gone'], do: ['did', 'done'],
  make: ['made'], take: ['took', 'taken'], see: ['saw', 'seen'], eat: ['ate', 'eaten'],
  fall: ['fell', 'fallen'], feel: ['felt'], keep: ['kept'], lose: ['lost'], meet: ['met'],
  pay: ['paid'], say: ['said'], sell: ['sold'], send: ['sent'], spend: ['spent'], tell: ['told'],
  win: ['won'], write: ['wrote', 'written'], leave: ['left'], sleep: ['slept'],
  freeze: ['froze', 'frozen'], wear: ['wore', 'worn'], swim: ['swam', 'swum'],
  blow: ['blew', 'blown'], grow: ['grew', 'grown'], know: ['knew', 'known'],
  throw: ['threw', 'thrown'], fly: ['flew', 'flown'], begin: ['began', 'begun'],
  break: ['broke', 'broken'], choose: ['chose', 'chosen'], drive: ['drove', 'driven'],
  rise: ['rose', 'risen'], shake: ['shook', 'shaken'], forget: ['forgot', 'forgotten'],
  light: ['lit'], learn: ['learnt', 'learned'], burn: ['burnt', 'burned'], smell: ['smelt', 'smelled'],
  spell: ['spelt', 'spelled'], spoil: ['spoilt', 'spoiled'], deal: ['dealt'], mean: ['meant'],
  lead: ['led'], feed: ['fed'], build: ['built'], lend: ['lent'], bend: ['bent'],
  hide: ['hid', 'hidden'], bite: ['bit', 'bitten'], steal: ['stole', 'stolen'],
  stick: ['stuck'], strike: ['struck'], hang: ['hung'], dig: ['dug'], draw: ['drew', 'drawn'],
  beat: ['beat', 'beaten'], seek: ['sought'], understand: ['understood'], prove: ['proved', 'proven'],
  show: ['showed', 'shown'], shut: ['shut'], hurt: ['hurt'], quit: ['quit'], cost: ['cost']
};

/* 目标词的可能形态（用于判断例句是否真的包含该词、能否高亮） */
function wordForms(w) {
  var s = norm(w);
  if (!s) return [];
  var f = [s];
  var add = function (x) { if (x && f.indexOf(x) < 0) f.push(x); };
  (IRREG[s] || []).forEach(add);
  if (/[^aeiou]y$/.test(s)) { add(s.slice(0, -1) + 'ies'); add(s.slice(0, -1) + 'ied'); add(s.slice(0, -1) + 'ying'); }
  else if (/ie$/.test(s)) { add(s.slice(0, -2) + 'ying'); }               // lie→lying
  else if (/(fe|f)$/.test(s)) { add(s.replace(/(fe|f)$/, 'ves')); }       // leaf→leaves
  else {
    add(s + 's'); add(s + 'es');
    if (/e$/.test(s)) { add(s + 'd'); add(s.slice(0, -1) + 'ing'); }      // drive→driving
    else { add(s + 'ed'); add(s + 'ing'); }
    if (/([^aeiou])([aeiou])([^aeiou])$/.test(s)) { add(s + s.slice(-1) + 'ed'); add(s + s.slice(-1) + 'ing'); }
  }
  return f;
}
/* 短语里不参与匹配的虚词/占位词 */
const FUNC = /^(a|an|the|be|is|are|was|were|sb|sth|somebody|someone|something|one|one's|ones|it|this|that|them|him|her|us|me|you)$/i;
function contentTokens(word) {
  var parts = norm(word).replace(/\.\.\.|…/g, ' ').replace(/\s+/g, ' ').split(/\s+/).filter(Boolean);
  var out = parts.filter(function (t) { return t && !FUNC.test(t); });
  return out.length ? out : parts;
}
/* 课文原句校验：短语要求每个实词都真的出现（比例句那套宽松判定更严，
   防止「with something in mind」被只含 with 的句子蒙混过关） */
function textbookHasWord(sent, word) {
  const text = norm(sent);
  const toks = contentTokens(word);
  if (!toks.length) return false;
  return toks.every(function (t) {
    const forms = wordForms(t).map(function (f) { return f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    try { return new RegExp('\\b(?:' + forms.join('|') + ')\\b', 'i').test(text); } catch (e) { return false; }
  });
}
/* 例句是否包含目标词（按词边界，取短语的首个实词兜底） */
function exampleHasWord(ex, word) {
  var text = norm(ex);
  var candidates = [norm(word)];
  var firstContent = norm(word).split(/\s+/).filter(function (x) { return x && !/^(a|an|the|of|to|in|on|for|and|or)$/.test(x); })[0];
  if (firstContent && candidates.indexOf(firstContent) < 0) candidates.push(firstContent);
  for (var i = 0; i < candidates.length; i++) {
    var forms = wordForms(candidates[i]).map(function (f) { return f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    try {
      var re = new RegExp('\\b(?:' + forms.join('|') + ')\\b', 'i');
      if (re.test(text)) return true;
    } catch (e) { /* 含特殊字符的词形跳过 */ }
  }
  return false;
}

/* 例句表：词形 → [example, exampleZh]。full 在前优先（语料质量更高） */
function loadExamples() {
  const map = new Map();
  for (const [rel, globalName] of LEXICONS) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) { console.warn('⚠ 例句源缺失：' + rel); continue; }
    const sb = { window: {} };
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(file, 'utf8'), sb, { filename: path.basename(file) });
    const obj = sb.window[globalName];
    if (!obj || !Array.isArray(obj.entries)) continue;
    for (const e of obj.entries) {
      const w = norm(e.word || e.text);
      const ex = String(e.example || '').trim();
      if (!w || !ex || map.has(w)) continue;
      map.set(w, [ex, String(e.exampleZh || '').trim()]);
    }
  }
  return map;
}
const EXAMPLES = loadExamples();

/* 课文原句：英语/源/textbook.js 是唯一真源（按「年级册.单元」→ 词条 → [原句, 出处]）。
   只认教材原文；没有映射的词条留空，卡片回退到「用法例句」。 */
function loadTextbook() {
  const file = path.join(ROOT, '英语', '源', 'textbook.js');
  if (!fs.existsSync(file)) { console.warn('⚠ 课文原句源缺失：英语/源/textbook.js'); return { units: {} }; }
  const sb = {};
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sb, { filename: 'textbook.js' });
  return sb.EW_TEXTBOOK || { units: {} };
}
const TEXTBOOK = loadTextbook();

/* 只取用户确认的两个来源，顺序即闪练卡里的年级顺序（低→高） */
const SOURCES = [
  { id: 'primary', name: '沪教牛津小学', dir: '沪教牛津小学',
    grades: [['三上', '三上'], ['三下', '三下'], ['四上', '四上'], ['四下', '四下'],
             ['五上', '五上'], ['五下', '五下'], ['六上', '六上'], ['六下', '六下']] },
  { id: 'hb', name: '沪教版', dir: '沪教版',
    grades: [['七上', '七上'], ['七下', '七下'], ['八上', '八上'], ['八下', '八下'],
             ['九上', '九上'], ['九下', '九下']] }
];

function parseCategory(file) {
  let src = fs.readFileSync(file, 'utf8');
  // .ts 字面量是合法 JS，只需去掉 import 行与 export/类型标注
  src = src.replace(/^\s*import[^\n]*\n/gm, '');
  src = src.replace(/export\s+const\s+[^\s:]+(?:\s*:\s*Category)?\s*=/, 'var __CAT__ =');
  const sb = {};
  vm.createContext(sb);
  vm.runInContext(src, sb, { filename: file });
  const cat = vm.runInContext('__CAT__', sb);
  if (!cat || !Array.isArray(cat.units)) throw new Error('解析不出 units：' + file);
  return cat;
}

const sources = [];
let gradeCount = 0, unitCount = 0, wordCount = 0, ipaCount = 0, skipped = 0, exCount = 0, tsCount = 0;
const tsWarn = [];
const seenEn = new Set();
for (const s of SOURCES) {
  const grades = [];
  for (const [fileBase, name] of s.grades) {
    const file = path.join(DATA_DIR, s.dir, fileBase + '.ts');
    if (!fs.existsSync(file)) throw new Error('缺词库文件：' + file);
    const cat = parseCategory(file);
    if (cat.source && cat.source !== s.name) {
      throw new Error('来源不符：' + file + ' 写的是 ' + cat.source);
    }
    const units = [];
    for (const u of cat.units) {
      const words = [];
      for (const w of u.words) {
        const en = String(w.english || '').trim();
        const zh = String(w.chinese || '').trim();
        if (!en || !zh) { skipped++; console.warn('⚠ 跳过脏词条：' + file + ' / ' + JSON.stringify(w)); continue; }
        const ipa = String(w.phonetic || '').trim();
        if (ipa) ipaCount++;
        const ex = EXAMPLES.get(norm(en));
        // 例句必须真的含有目标词（或可高亮的词形）才保留，避免给孩子看标不出词的例句
        const usable = ex && exampleHasWord(ex[0], en);
        if (usable) exCount++;
        // 课文原句同样要求确实含目标词；对不上就丢弃并告警（防止数据漂移后静默错配）
        const tbUnit = TEXTBOOK.units[cat.id + '.' + u.id];
        const tb = tbUnit && tbUnit.words && (tbUnit.words[en] || tbUnit.words[en.toLowerCase()]);
        let ts = '', tsSrc = '';
        if (tb && tb[0]) {
          if (textbookHasWord(tb[0], en)) {
            ts = String(tb[0]).trim();
            const unitNo = (String(u.title || '').match(/^Unit\s+(\d+)/i) || [])[1];
            tsSrc = (unitNo ? 'Unit ' + unitNo + ' · ' : '') + String(tb[1] || '').trim();
            tsCount++;
          }
          else tsWarn.push(cat.id + '.' + u.id + ' / ' + en + ' :: ' + tb[0].slice(0, 60));
        }
        words.push([en, ipa, String(w.pos || '').trim(), zh, usable ? ex[0] : '', usable ? ex[1] : '', ts, tsSrc]);
        wordCount++;
        seenEn.add(en.toLowerCase());
      }
      if (!words.length) throw new Error('空单元：' + file + ' / ' + u.id);
      units.push({ id: String(u.id || ''), name: String(u.title || ''), words });
      unitCount++;
    }
    grades.push({ id: String(cat.id || fileBase), name, units });
    gradeCount++;
  }
  sources.push({ id: s.id, name: s.name, grades });
}

const payload = { v: 1, sources };
const banner = '/* 由 英语/题库工具/extract-vocab.mjs 从 apps/english 生成词库、粤学词注入例句、英语/源/textbook.js 注入课文原句；勿手改 */\n';
fs.writeFileSync(OUT, banner + 'var EW_VOCAB = ' + JSON.stringify(payload) + ';\n', 'utf8');
const kb = (fs.statSync(OUT).size / 1024).toFixed(1);
console.log('✓ 词库 + 例句 + 课文原句提取完成');
console.log(`  来源 ${sources.length} · 年级册 ${gradeCount} · 单元 ${unitCount} · 词 ${wordCount} · 有音标 ${ipaCount} · 有例句 ${exCount} (${(exCount / wordCount * 100).toFixed(1)}%) · 有课文原句 ${tsCount} · 不同词 ${seenEn.size}${skipped ? ' · 跳过脏词 ' + skipped : ''}`);
if (tsWarn.length) {
  console.warn('⚠ 课文原句与词条对不上（已丢弃）：' + tsWarn.length);
  tsWarn.slice(0, 10).forEach((x) => console.warn('   ' + x));
}
console.log(`  → 英语/源/train.data.js (${kb} KB)`);



