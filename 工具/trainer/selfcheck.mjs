#!/usr/bin/env node
/* 训练器内核自检：在轻量 DOM 桩里真正执行产物，覆盖 check-flash 不测的 UI 运行层。
 * 用法：node 工具/trainer/selfcheck.mjs [科目名]
 * 验收点（段二）：① 启动无异常 ② 各视图渲染 ③ 单套统计 DOM
 *                ④ 导入幂等 ⑤ chemflash_v1 旧记录可读 ⑥ 产物是单文件双脚本
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const name = process.argv[2] || '化学';
const { default: SUB } = await import('file://' + path.join(ROOT, '工具/trainer/subjects', name + '.mjs').replace(/\\/g, '/'));
const html = fs.readFileSync(path.join(ROOT, SUB.outFile), 'utf8');

const fail = (m) => { console.error('✗ ' + m); process.exit(1); };

/** 段三修复：在给定 sandbox 里跑 sync 段，验证产物内 syncPlan 真按科过滤（防串科回退）。 */
function verifySyncIsolation(syncCode, label) {
  if (label !== '物理' && label !== '数学') return;   // 化学暂无历史种子，跳过
  const sb = { console, Set, Math, JSON, Date, Object, Array, String, Number, isFinite, parseInt, parseFloat,
    localStorage: { getItem() { return null; }, setItem() {} }, fetch() {}, btoa() {}, unescape, encodeURIComponent };
  sb.window = sb; vm.createContext(sb);
  try {
    // syncPlan 依赖 merge.mjs 的全局 mergeRecords，先跑 merge 段再跑 sync 段
    vm.runInContext(mergeM[1], sb, { filename: label + '.merge.js' });
    vm.runInContext(syncCode, sb, { filename: label + '.sync.js' });
  }
  catch (e) { fail(label + ' sync 段无法执行：' + e.message); }
  if (!sb.__ltSync || typeof sb.__ltSync.syncPlan !== 'function') fail(label + ' sync 段未挂出 __ltSync.syncPlan');
  const r = (ts, prompt) => ({ ts, mod: 'm', kind: 'k', prompt });
  const carriers = {
    '物理|legacy': { v: 1, deviceId: '物理|legacy', subject: '物理', recs: [r(1, '仅物理')], wrong: { pw: { key: 'pw', due: 9 } }, meta: {} },
    '数学|legacy': { v: 1, deviceId: '数学|legacy', subject: '数学', recs: [r(2, '仅数学')], wrong: { mw: { key: 'mw', due: 9 } }, meta: {} }
  };
  const mine = sb.__ltSync.syncPlan({ v: 1, recs: [], wrong: {}, meta: {} }, carriers, label + '|dev-x', label);
  if (mine.db.recs.length !== 1 || mine.db.recs[0].prompt !== '仅' + label) {
    fail(label + ' 产物内 syncPlan 未按科过滤：' + JSON.stringify(mine.db.recs.map((x) => x.prompt)));
  }
  const wantWrong = label === '物理' ? 'pw' : 'mw';
  if (Object.keys(mine.db.wrong).join(',') !== wantWrong) {
    fail(label + ' 产物内 syncPlan 串科错题：' + Object.keys(mine.db.wrong).join(','));
  }
}
const coreM = html.match(/<script id="core">([\s\S]*?)<\/script>/);
const dataM = html.match(/<script id="data">([\s\S]*?)<\/script>/);
const reviewM = html.match(/<script id="review">([\s\S]*?)<\/script>/);
const mergeM = html.match(/<script id="merge">([\s\S]*?)<\/script>/);
const syncM = html.match(/<script id="sync">([\s\S]*?)<\/script>/);
const uiM = html.match(/<script id="ui">([\s\S]*?)<\/script>/);
const geoM = html.match(/<script id="geo">([\s\S]*?)<\/script>/);
if (!coreM || !uiM) fail('产物缺少 core / ui 脚本节点');
if (!reviewM) fail('产物缺少 review 脚本节点（段四：共享错题回炉内核 ADR-0010）');
if (!mergeM) fail('产物缺少 merge 脚本节点（段三：两族共用的事件并集合并函数）');
if (!syncM) fail('产物缺少 sync 脚本节点（段三：云同步编排 + 网络适配）');
if ((html.match(/<script id="core">/g) || []).length !== 1) fail('core 脚本节点不唯一');
if ((html.match(/<script id="merge">/g) || []).length !== 1) fail('merge 脚本节点不唯一');
if ((html.match(/<script id="sync">/g) || []).length !== 1) fail('sync 脚本节点不唯一');
// 段三修复：每科产物必须注入自己的科目常量，否则同步会串科
if (syncM[1].indexOf('var LT_SUBJECT = ' + JSON.stringify(name)) < 0) {
  fail('sync 段注入的 LT_SUBJECT 不是本科（' + name + '），按科隔离失效');
}
/* 化学两页：条件上/下箭头的富排版必须在产物里（题干 prompt 仍保持稳定键） */
if (name === '化学' || name === '化学专项') {
  if (uiM[1].indexOf('function rich(') < 0 || uiM[1].indexOf('⟦') < 0) fail('产物缺少化学方程式富排版 rich()');
  if (html.indexOf('.cheq{') < 0) fail('产物缺少箭头上下条件样式 .cheq');
  if (coreM[1].indexOf('display') < 0) fail('core 未生成 display 字段（题干稳定键可能被改坏）');
}

/* ===== 脚手架族（物理 / 数学）：三源逐字节内联，只校验「产物=源」契约 =====
   渲染引擎用 h() + canvas，DOM 桩覆盖不了；运行时另由 check-training.mjs --ui 守。 */
if (SUB.family === 'scaffold') {
  const n = (s) => String(s).replace(/\r\n/g, '\n').trim();
  const seg = [
    ['css', html.match(/<style>([\s\S]*?)<\/style>/)?.[1], SUB.cssFile],
    ['core', coreM[1], SUB.coreFile],
    ['ui', uiM[1], SUB.uiFile]
  ];
  /* 数据段：dataFiles（多份按顺序拼）或 dataFile（单份）。数学同时内联两周的裁切图。 */
  const dataFiles = SUB.dataFiles || (SUB.dataFile ? [SUB.dataFile] : []);
  if (dataFiles.length) {
    if (SUB.dataOutFile) {
      // ADR-0009：数据外置成同目录 JS，HTML 只留 <script src>；产物与真源逐字节一致
      const ref = SUB.dataRef || path.basename(SUB.dataOutFile);
      const tag = '<script src="' + ref + '"></script>';
      if (html.indexOf(tag) < 0) fail(`科目配置了 dataOutFile，但产物缺少 ${tag}`);
      if (dataM) fail('数据已外置，产物不应再内联 <script id="data">');
      const outPath = path.join(ROOT, SUB.dataOutFile);
      if (!fs.existsSync(outPath)) fail(`外置词库产物不存在：${SUB.dataOutFile}`);
      // 数学有两份裁切图源，外置文件是它们按顺序拼接的结果；与内联分支同口径比对
      const joinedData = dataFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').trimEnd()).join('\n');
      seg.push(['data(外置)', fs.readFileSync(outPath, 'utf8'), dataFiles, joinedData]);
    } else if (dataM) {
      // 多份数据源在产物里是一段拼接后的 <script id="data">，按同样的顺序与分隔符比对
      seg.push(['data', dataM[1], dataFiles, dataFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').trimEnd()).join('\n')]);
    } else {
      fail(`科目配置了 dataFiles=${dataFiles.join(', ')}，但产物缺少 <script id="data"> 段`);
    }
  } else if (dataM) {
    fail('产物有 data 段但科目配置没有 dataFile/dataFiles');
  }
  for (const [label, inHtml, srcFile, joined] of seg) {
    if (inHtml == null) fail(`产物缺少 ${label} 段`);
    const src = joined != null ? joined : fs.readFileSync(path.join(ROOT, srcFile), 'utf8');
    if (n(inHtml) !== n(src)) fail(`${label} 段与真源 ${Array.isArray(srcFile) ? srcFile.join(' + ') : srcFile} 不一致（改了源忘重建？）`);
  }
  /* geo 段（可选）：逐字节比对 + 在 vm 里跟着 core 一起执行。
     core 里 genBowArea 安全取 MT.geo —— 拿不到就不挂 fig；这里必须真跑到，
     否则「geo 段语法错 / 挂不上 MT.geo」要等到浏览器里才暴露。 */
  if (SUB.geoFile) {
    if (!geoM) fail(`科目配置了 geoFile=${SUB.geoFile}，但产物缺少 <script id="geo"> 段`);
    const geoSrc = fs.readFileSync(path.join(ROOT, SUB.geoFile), 'utf8');
    if (n(geoM[1]) !== n(geoSrc)) fail(`geo 段与真源 ${SUB.geoFile} 不一致（改了源忘重建？）`);
    if ((html.match(/<script id="geo">/g) || []).length !== 1) fail('geo 脚本节点不唯一');
    const gsb = { console };
    vm.createContext(gsb);
    try {
      vm.runInContext(coreM[1], gsb, { filename: name + '.core.js' });
      vm.runInContext(geoM[1], gsb, { filename: name + '.geo.js' });
    } catch (e) { fail('core + geo 一起执行出错：' + e.message); }
    const GM = gsb[SUB.coreGlobal];
    if (!GM || !GM.geo || typeof GM.geo.sectorBow !== 'function') fail('geo 段跑完没有挂上 ' + SUB.coreGlobal + '.geo.sectorBow');
  } else if (geoM) {
    fail('产物有 geo 段但科目配置没有 geoFile');
  }
  // core 暴露的全局名与配置一致
  if (!new RegExp('var\\s+' + SUB.coreGlobal + '\\s*=\\s*\\(function').test(coreM[1])) {
    fail(`core 没有暴露 ${SUB.coreGlobal}`);
  }
  // merge 段与真源一致（去 export 后比对），且导入调用共用函数
  const mergeSrc = fs.readFileSync(path.join(ROOT, '工具/trainer/merge.mjs'), 'utf8').replace(/^export\s+/gm, '').trim();
  if (n(mergeM[1].replace(/window\.__ltMerge[^\n]*\n?/, '')) !== n(mergeSrc)) {
    fail('merge 段与真源 工具/trainer/merge.mjs 不一致（改了源忘重建？）');
  }
  if (uiM[1].indexOf('__ltMerge.mergeRecords') < 0) fail('UI 导入未调用共用合并函数');
  // 段三：sync 段存在、UI 有云同步按钮、注入了宿主接口
  if (!/id="sync"/.test(html)) fail('产物缺少 sync 脚本节点');
  if (uiM[1].indexOf('__ltSyncUI') < 0 || uiM[1].indexOf('云同步') < 0) fail('UI 未接云同步');
  verifySyncIsolation(syncM[1], name);   // 产物内真实 syncPlan 按科过滤验证
  // 记录键在 UI 里
  if (uiM[1].indexOf("'" + SUB.key + "'") < 0) fail(`UI 里找不到记录键 ${SUB.key}`);
  // 单文件（或「HTML + 同目录词库」）：无外部脚本/样式引用。
  // ADR-0009：外置词库的那一个 <script src> 是允许的，其它外链一律拒绝。
  const dataRef = SUB.dataOutFile ? (SUB.dataRef || path.basename(SUB.dataOutFile)) : null;
  const refs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g), ...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map((m) => m[1]);
  if (refs.some((x) => x !== dataRef)) fail('产物有非词库的外部依赖：' + refs.filter((x) => x !== dataRef).join(', '));
  if (dataRef && refs.filter((x) => x === dataRef).length !== 1) fail('外置词库 <script src> 应恰好一次');
  // 首屏遮罩：配了 loading 的科目必须有标记 + 收尾脚本；没配的物理必须没有，避免误伤
  const hasLoading = html.indexOf('id="ltLoading"') >= 0;
  if (hasLoading !== !!SUB.loading) fail(`${name} loading 遮罩与配置不一致（有标记=${hasLoading}）`);
  if (SUB.loading && html.indexOf('e.classList.add("done")') < 0) fail('loading 遮罩缺少淡出收尾脚本');
  console.log(`✓ ${name} 脚手架族内核自检通过`);
  const srcCount = SUB.geoFile ? 'css/core/ui/geo 四源' : 'css/core/ui 三源';
  console.log('  ' + srcCount + '逐字节一致 · merge 段同源 · core 暴露 ' + SUB.coreGlobal + ' · 记录键 ' + SUB.key + (SUB.geoFile ? ' · geo 段已执行' : '') + (dataRef ? ` · 外置数据 ${dataRef}` : ' · 单文件'));
  process.exit(0);
}

/* ---------- 轻量 DOM 桩 ---------- */
function El() {
  return {
    _html: '', get innerHTML() { return this._html; }, set innerHTML(v) { this._html = String(v); },
    onclick: null, onchange: null, files: null, value: '',
    classList: { add() {}, remove() {} },
    getAttribute() { return null; },
    querySelectorAll() { return []; }, querySelector() { return null; },
    click() {}, addEventListener() {}
  };
}
const store = Object.create(null);
const app = El(), tabs = El();
const byId = { app, tabs };
const sandbox = {
  console, Set, Math, JSON, Date, Object, Array, String, Number, isFinite, parseInt, parseFloat,
  setTimeout, clearTimeout, alert() {}, confirm() { return true; },
  location: { hash: '' },
  history: { replaceState() {} },
  localStorage: {
    getItem(k) { return k in store ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  },
  document: {
    getElementById(id) { return byId[id] || (byId[id] = El()); },
    querySelector() { return null; }, querySelectorAll() { return []; },
    addEventListener() {}, createElement() { return El(); }
  },
  Blob: function () {}, FileReader: function () {},
  URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} }
};
sandbox.window = sandbox;
sandbox.window.scrollTo = function () {};
sandbox.window.addEventListener = function () {};
vm.createContext(sandbox);

try {
  vm.runInContext(coreM[1], sandbox, { filename: name + '.core.js' });
  vm.runInContext(reviewM[1], sandbox, { filename: name + '.review.js' });
  if (!sandbox.__ltReview || typeof sandbox.__ltReview.onPass !== 'function') fail('review 段未挂出 __ltReview');
  vm.runInContext(mergeM[1], sandbox, { filename: name + '.merge.js' });
  if (!sandbox.__ltMerge || typeof sandbox.__ltMerge.mergeRecords !== 'function') fail('merge 脚本未挂出 __ltMerge');
  vm.runInContext(syncM[1], sandbox, { filename: name + '.sync.js' });
  if (!sandbox.__ltSync || typeof sandbox.__ltSync.syncPlan !== 'function') fail('sync 脚本未挂出 __ltSync');
  vm.runInContext(uiM[1], sandbox, { filename: name + '.ui.js' });
} catch (e) {
  fail('产物运行时异常：' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n'));
}

/* 段三修复：产物内真实 syncPlan 按科过滤验证（物理/数学；化学无历史种子跳过） */
verifySyncIsolation(syncM[1], name);

const T = sandbox[SUB.global];
if (!T || !T.CH || typeof T.mergeRecords !== 'function') fail('没有拿到训练器测试钩子 / mergeRecords');
/* 段三：云同步静态契约（sync 段存在、UI 接了按钮；网络运行层本机不测） */
if (!/id="sync"/.test(html)) fail('产物缺少 sync 脚本节点');
if (uiM[1].indexOf('__ltSyncUI') < 0 || uiM[1].indexOf('云同步') < 0) fail('UI 未接云同步');

/* ① 启动渲染：今日视图有单元卡片、有统计区 */
if (app.innerHTML.indexOf('modcard') < 0) fail('今日视图没有单元卡片');
if (app.innerHTML.indexOf('statgrid') < 0) fail('今日视图没有统计区');
if ((app.innerHTML.match(/statgrid/g) || []).length !== (app.innerHTML.match(/class="statgrid"/g) || []).length) {
  fail('统计区出现嵌套 statgrid');
}
/* tabs 数据驱动 */
if (!/data-go="today"/.test(tabs.innerHTML) || !/data-go="report"/.test(tabs.innerHTML)) fail('tabs 未从 VIEWS 生成');
/* 首个导航名：化学叫「首页」；化学专项沿用「今日」（共用内核随 views[0].n 取，不写死） */
if (name === '化学' && tabs.innerHTML.indexOf('>首页</button>') < 0) fail('化学首个导航名不是「首页」');
if (name === '化学专项' && tabs.innerHTML.indexOf('>今日</button>') < 0) fail('化学专项首个导航名被改名（共用内核隔离失效）');

/* 化学方程式富排版：display 标记必须在真实渲染层变成「上条件 / 箭头 / 下条件」 */
if (name === '化学' || name === '化学专项') {
  const keep = { q: T.S.q, view: T.S.view, sess: T.S.sess, answered: T.S.answered, res: T.S.res };
  T.S.view = 'quiz'; T.S.sess = { mode: 'normal', done: 0, total: 1 }; T.S.answered = false; T.S.res = null;
  T.S.q = {
    mod: 'eq', kind: 'balance', title: '排版冒烟', prompt: '配平：2KClO₃ —MnO₂/Δ→ 2KCl ＋ ___O₂↑',
    display: '配平：2KClO₃ ⟦MnO₂|Δ⟧ 2KCl ＋ ___O₂↑',
    fields: [{ type: 'num', ans: 3, label: '系数', tol: 0.01 }], tip: '', explain: [], kp: []
  };
  T.render();
  if (!/class="cheq-svg"/.test(app.innerHTML)) fail('化学方程式未渲染成内联 SVG');
  if (!/class="cond top"[^>]*>MnO/.test(app.innerHTML) ||
      !/class="cond bottom"[^>]*>△/.test(app.innerHTML)) fail('SVG 箭头上下条件未在 UI 中渲染');
  if (!/baseline-shift="sub"/.test(app.innerHTML)) fail('SVG 下标未生效');
  /* 化学式只能进一次 SVG：修复前 chemRuns() 先把 2KClO₃ 作为纯文本输出，
     又把它扫进 SVG 左侧再画一遍，造成「2KClO₃ 2KClO₃」重复。 */
  const kclo3Count = (app.innerHTML.match(/2KClO₃/g) || []).length;
  if (kclo3Count > 1) fail('化学方程式重复渲染：2KClO₃ 出现 ' + kclo3Count + ' 次');
  if (/配平：2KClO₃/.test(app.innerHTML)) fail('化学式未被 SVG 完整吸收，前方残留重复的纯文本');
  if (app.innerHTML.indexOf('⟦') >= 0 || app.innerHTML.indexOf('Δ') >= 0) fail('页面残留 ⟦⟧ 标记或希腊字母 Δ');

  /* 老错题回炉：HEAD 时代的错题只有裸串 prompt、无 display 字段。
     rich() 会把 —条件→ 兜底转成 SVG，且化学式不得重复。 */
  T.S.q = {
    mod: 'eq', kind: 'balance', title: '老错题冒烟',
    prompt: '配平：2KClO₃ MnO₂/Δ 2KCl ＋ ___O₂，O₂ 前的系数是（填数字）',
    fields: [{ type: 'num', ans: 3, label: '系数', tol: 0.01 }], tip: '', explain: [], kp: []
  };
  T.render();
  if (!/class="cheq-svg"/.test(app.innerHTML)) fail('老错题回炉未兜底渲染 SVG');
  if ((app.innerHTML.match(/2KClO₃/g) || []).length > 1) fail('老错题回炉化学式重复');
  if (app.innerHTML.indexOf('⟦') >= 0 || app.innerHTML.indexOf('Δ') >= 0) fail('老错题回炉残留标记或 Δ');
  Object.assign(T.S, keep); T.render();

  /* 特殊符号键盘：文本题（离子/元素符号书写）应渲染键盘，且含上标/下标/常用离子；
     数字题（配平系数）不应挂键盘——否则插入上标会破坏数值判分。 */
  T.S.view = 'quiz'; T.S.sess = { mode: 'normal', done: 0, total: 1 }; T.S.answered = false; T.S.res = null;
  T.S.q = {
    mod: 'struct', kind: 'ion', title: '符号键盘冒烟', prompt: '写出「硫离子」的离子符号：',
    fields: [{ type: 'text', ans: 'S²⁻', label: '离子符号', alts: ['S2-'] }], tip: '', explain: [], kp: []
  };
  T.render();
  if (/data-symkeys/.test(app.innerHTML) === false) fail('文本题未渲染特殊符号键盘');
  ['data-sym="²"', 'data-sym="⁻"', 'data-sym="₄"', 'data-sym="S²⁻"', 'data-sym="SO₄²⁻"'].forEach(function (needle) {
    if (app.innerHTML.indexOf(needle) < 0) fail('符号键盘缺少：' + needle);
  });
  T.S.q = {
    mod: 'eq', kind: 'balance', title: '无键盘冒烟', prompt: '配平：___H₂ ＋ O₂ 点燃 2H₂O',
    fields: [{ type: 'num', ans: 2, label: '系数', tol: 0.01 }], tip: '', explain: [], kp: []
  };
  T.render();
  if (/data-symkeys/.test(app.innerHTML)) fail('数字题不应挂特殊符号键盘（插入上标会破坏数值判分）');

  /* 真·插入行为：模拟聚焦输入框，点「⁻」「²」，验证光标处插入且判分仍走 normChem */
  const fakeInput = { value: 'S', readOnly: false, selectionStart: 1, selectionEnd: 1, tagName: 'INPUT',
    focus() {}, setSelectionRange(a, b) { this.selectionStart = this.selectionEnd = b; } };
  sandbox.document.activeElement = fakeInput;
  const mkSymBtn = (s) => ({ getAttribute(k) { return k === 'data-sym' ? s : 'chemIn0'; } });
  T.insertSym(mkSymBtn('²')); T.insertSym(mkSymBtn('⁻'));
  if (fakeInput.value !== 'S²⁻') fail('符号键盘插入异常：期望 S²⁻，实际 ' + fakeInput.value);
  if (!T.CH.judge({ fields: [{ type: 'text', ans: 'S²⁻' }] }, [fakeInput.value]).ok) fail('键盘插入的符号无法被判分识别');
  sandbox.document.activeElement = null;
  Object.assign(T.S, keep); T.render();

  /* 配平四法细则卡：仅专项页有 guide。balance 模块页四种方法各渲染一张可展开卡，
     卡内含操作细则与例题，例题的化学方程式走同一套富排版。 */
  if (name === '化学专项') {
    var m = T.CH.moduleById('balance');
    var guided = m.kinds.filter(function (k) { return k.guide; });
    if (guided.length !== 4) fail('配平四法方法细则数据缺失：期望 4，实际 ' + guided.length);
    T.go('mod', 'balance');
    var gcCount = (app.innerHTML.match(/class="guide-card"/g) || []).length;
    if (gcCount !== 4) fail('配平四法模块页方法细则卡数异常：期望 4，实际 ' + gcCount);
    if (app.innerHTML.indexOf('操作细则') < 0 || app.innerHTML.indexOf('例题：') < 0) fail('方法细则卡缺操作细则或例题');
    if (app.innerHTML.indexOf('⟦') >= 0) fail('方法细则卡例题残留 ⟦⟧ 标记');
    /* 引导式例题：最小公倍数法的 5 步须「问题在 summary、思路在折叠区」，
       另有 1 张即时练手卡；完整步骤默认折叠，不直接泄题。 */
    var walkHtml = (app.innerHTML.match(/class="gc-walk"/g) || []).length;
    if (walkHtml !== 5) fail('引导式例题步数渲染异常：期望 5，实际 ' + walkHtml);
    if (app.innerHTML.indexOf('先自己想一想每步该怎么做') < 0) fail('引导例题缺「先想再看」提示');
    if (app.innerHTML.indexOf('class="gc-re"') < 0 || app.innerHTML.indexOf('<b>思路：</b>') < 0) fail('引导例题的思路区未渲染');
    if (app.innerHTML.indexOf('class="gc-try"') < 0 || app.innerHTML.indexOf('自己试一道') < 0) fail('即时练手卡未渲染');
    if (app.innerHTML.indexOf('看完整步骤与结果') < 0) fail('完整答案未折叠（会直接泄题）');

    /* 入口可达性：孩子进入配平题（任何途径）都应在答题页看到内联方法卡，
       否则像用户那样只看到题干+输入框，会以为功能不存在。 */
    var recsBeforeGuide = T.DB.recs.length;
    T.go('mod', 'balance');
    T.action('modexample');
    if (T.S.view !== 'mod') fail('「先看一道例题」应打开模块页方法卡，而不是进入假答题（mode=example 会判分/进错题库）');
    if (app.innerHTML.indexOf('guide-card') < 0) fail('「先看一道例题」未展示方法卡内容');
    /* 答题页内联：直接进入 lcm 题型，页内应含引导例题的 5 个问题、练手卡与折叠答案 */
    T.startRound('balance', 'lcm', 1);
    var qh = app.innerHTML;
    if (qh.indexOf('看方法与引导例题') < 0) fail('配平答题页缺内联方法卡入口');
    if ((qh.match(/class="gc-walk"/g) || []).length !== 5) fail('答题页内联引导例题步数异常');
    if (qh.indexOf('class="gc-try"') < 0 || qh.indexOf('看完整步骤与结果') < 0) fail('答题页内联练手卡/折叠答案缺失');
    /* 内联卡只展示不计分：进入答题不应产生任何作答记录 */
    if (T.DB.recs.length !== recsBeforeGuide) fail('仅查看引导例题不应写入作答记录');
    Object.assign(T.S, keep); T.render();
  }
}

/* ①b 知识覆盖面 + 专练未覆盖（2026-11-23；当晚改为按「情境」算）
   覆盖率分母 = 情境数（题干抹平数字后去重），不是题干数。核心行为：
   同一句话换个数字再做一遍，百分比不该上涨 —— 否则分母被数值变体灌水，
   孩子做 30 道还显示「覆盖 3%」，既失真也挫败。 */
{
  const mk = name === '化学' ? { mod: 'air', kind: 'comp' } : { mod: 'base', kind: 'period' };
  const pool = T.CH.kindPool(mk.mod, mk.kind);
  const nSkel = T.CH.kindSkel(mk.mod, mk.kind);
  if (!(pool > 1) || !(nSkel > 0)) fail(`${mk.mod}.${mk.kind} 的池量/情境数异常：${pool}/${nSkel}`);
  const recOf = (q) => ({ ts: Date.now(), mod: mk.mod, kind: mk.kind, kindName: q.kindName, ok: true,
    got: 1, total: 1, prompt: q.prompt, kp: q.kp, mode: 'normal',
    qid: mk.mod + '.' + mk.kind + '.' + String(q.prompt).slice(0, 40), skel: T.skelOf(q) });

  const q0 = T.CH.gen(mk.mod, mk.kind, 1);
  T.importText(JSON.stringify({ v: 1, recs: [recOf(q0)], wrong: {}, meta: {} }));
  T.go('mod', mk.mod);
  if (app.innerHTML.indexOf('情境 1/' + nSkel) < 0) fail(`模块页未显示情境覆盖（期望「情境 1/${nSkel}」）`);
  if (app.innerHTML.indexOf('练未覆盖 ' + (nSkel - 1)) < 0) fail('模块页缺「练未覆盖」入口或剩余情境数不对');

  T.startRound(mk.mod, mk.kind, 10, 'nocover');
  if (T.S.view !== 'quiz' || !T.S.q) fail('未覆盖专练没有进入答题页');
  if (T.skelOf(T.S.q) === T.skelOf(q0)) fail('未覆盖专练又抽了刚做过的情境');

  /* 同一情境的第二个数值版本 → 覆盖率必须还是 1 */
  let q1 = null;
  for (let i = 2; i <= 3000; i++) {
    const q = T.CH.gen(mk.mod, mk.kind, i);
    if (T.skelOf(q) === T.skelOf(q0) && q.prompt !== q0.prompt) { q1 = q; break; }
  }
  if (q1) {
    T.importText(JSON.stringify({ v: 1, recs: [recOf(q0), recOf(q1)], wrong: {}, meta: {} }));
    T.go('mod', mk.mod);
    if (app.innerHTML.indexOf('情境 2/' + nSkel) >= 0) fail('同一情境的第二个数值版本被算成了新覆盖');
    if (app.innerHTML.indexOf('情境 1/' + nSkel) < 0) fail('同情境两题后情境数不是 1');
  }

  T.action('reset');
  /* 全覆盖：灌满全部情境（每个情境一条），入口要消失 */
  const seenSkel = new Set(), all = [];
  for (let i = 1; i <= 3000 && seenSkel.size < nSkel; i++) {
    const q = T.CH.gen(mk.mod, mk.kind, i);
    const sk = T.skelOf(q);
    if (seenSkel.has(sk)) continue;
    seenSkel.add(sk);
    all.push(recOf(q));
  }
  if (seenSkel.size !== nSkel) fail(`枚举 ${mk.mod}.${mk.kind} 只拿到 ${seenSkel.size}/${nSkel} 个情境，与容量表不一致`);
  T.importText(JSON.stringify({ v: 1, recs: all, wrong: {}, meta: {} }));
  T.go('mod', mk.mod);
  const chipRe = new RegExp('data-kind="' + mk.kind + '"[\\s\\S]{0,260}?已全覆盖');
  if (!chipRe.test(app.innerHTML)) fail(`题型 ${mk.kind} 全覆盖后未显示「✓ 已全覆盖」`);
  if (app.innerHTML.indexOf('情境 ' + nSkel + '/' + nSkel) < 0) fail('全覆盖后未显示满额情境数');
  T.go('report');
  if (app.innerHTML.indexOf('知识覆盖面') < 0) fail('报告页缺「知识覆盖面」区块');
  T.action('reset');
}

/* ⑤ 回炉「跳过本题」顺补（2026-11-26）：难题不硬扛——跳过这道（due 推到明天、
   连对进度保留），顺补一道本轮还没排过的错题，做题量不缩水；补位题答对不清连对。 */
{
  T.action('reset');
  const now = Date.now();
  const entry = (key, due, n) => ({
    key, due, n, lvl: 1, okStreak: n === 2 ? 1 : 0, lastOkAt: 0, lastAt: now, ts: now,
    mod: 'air', kind: 'comp', kindName: '空气', modName: '空气', title: key, prompt: key,
    fields: [{ type: 'num', ans: 1, label: '答案' }]
  });
  const dueKeys = ['w-due-1', 'w-due-2', 'w-due-3'];
  const laterKey = 'w-later-1';       /* 还没到期 → 跳过时的补位来源 */
  const wrong = {};
  dueKeys.forEach((k, i) => { wrong[k] = entry(k, now - (i + 1) * 3600e3, 1); });
  wrong[laterKey] = entry(laterKey, now + 3 * 86400e3, 2);
  T.importText(JSON.stringify({ v: 1, recs: [], wrong, meta: {} }));
  /* importText 会把 DB 换成合并后的新对象，T.DB 是旧引用 —— 一律走 T.db() 取当前库 */
  const dbNow = () => T.db();

  T.startRound(null, null, 20, 'wrong');
  const s = T.S.sess;
  if (s.queue.length !== 3 || s.total !== 3) fail('回炉轮应只取 3 道到期题，实际 ' + s.queue.length);

  const skippedKey = s.queue[0].key;
  const skippedEntry = dbNow().wrong[skippedKey];
  if (!skippedEntry) fail('导入的错题不见了：' + skippedKey);
  T.action('skip');   /* 跳过第一道 */
  if (!dbNow().wrong[skippedKey]) fail('跳过本次把错题删了（只能推迟，不能删除）');
  if (dbNow().wrong[skippedKey].due <= now) fail('跳过本次没把 due 推到明天');
  if (T.S.sess.queue.length !== 4 || T.S.sess.total !== 4) {
    fail('跳过后没有顺补：queue ' + T.S.sess.queue.length + ' / total ' + T.S.sess.total + '（应各 +1）');
  }
  const filler = T.S.sess.queue[3];
  if (filler.key !== laterKey || !filler.fill) fail('顺补的不是那道还没回炉的错题：' + filler.key);
  if (T.S.sess.skipped !== 1) fail('跳过计数不对：' + T.S.sess.skipped);

  /* 抽到补位题时 earlyQ 必须置位（reviewAnswer 靠它走 practice） */
  T.S.sess.done = T.S.sess.queue.length - 2;
  T.action('next');   /* 走到最后一道（补位题） */
  if (!T.S.q || T.S.q._wrongKey !== laterKey) fail('最后一道不是补位题：' + (T.S.q && T.S.q._wrongKey));
  if (!T.S.sess.earlyQ) fail('补位题没标 earlyQ（答对会误把连对清零）');

  /* 答对补位题：连对/档位/due 都不能动 */
  const before = Object.assign({}, dbNow().wrong[laterKey]);
  sandbox.document.getElementById(SUB.inputPrefix + '0').value = '1';
  T.submit();
  const after = dbNow().wrong[laterKey];
  if (!after) fail('答对补位题把错题删了（未到期不能算有效确认）');
  if (after.okStreak !== before.okStreak || after.lvl !== before.lvl || after.due !== before.due) {
    fail('答对补位题动了连对/档位/due：' + JSON.stringify({ was: before.okStreak, now: after.okStreak }));
  }
  if (!dbNow().recs.length) fail('补位题作答没有写作答流水（recs 必须留档）');

  /* 补位题答错仍按答错处理：n+1、回退一档 */
  T.startRound(null, null, 20, 'wrong');
  T.action('skip');
  T.S.sess.done = T.S.sess.queue.length - 2;
  T.action('next');
  const fillKey2 = T.S.q && T.S.q._wrongKey;
  if (!fillKey2 || !T.S.sess.earlyQ) fail('第二轮没抽到补位题');
  const before2 = Object.assign({}, dbNow().wrong[fillKey2]);
  sandbox.document.getElementById(SUB.inputPrefix + '0').value = '999';
  T.submit();
  const after2 = dbNow().wrong[fillKey2];
  if (!after2 || after2.n !== before2.n + 1) fail('补位题答错没有记错次：' + before2.n + ' → ' + (after2 && after2.n));
  T.action('reset');
}

/* ⑥ 今日任务题单（2026-12-08；v2 评审后）：日期确定 / 2 新 + 2 旧 / 三槽 / 跳过降权递补 / 续做 / #view=task 别名。
   化学专属：flash 族共用内核，未配 daily 的科目不得出现这些行为（由其自身 selfcheck 守门）。 */
if (name === '化学') {
  T.action('reset');
  const D = T.daily;
  if (!D || typeof D.planForDay !== 'function' || typeof D.startDaily !== 'function') {
    fail('内核未暴露今日任务接口 T.daily（planForDay / startDaily）');
  }
  const day = '2026-12-08', hist = { done: {}, last: {} };
  const cnt = (plan, slot) => plan.queue.filter(function (x) { return x.slot === slot; }).length;
  const kindIds = (plan, slot) => plan.queue.filter(function (x) { return x.slot === slot; })
    .map(function (x) { return x.mod + '/' + x.kind; });

  /* 无到期错题：wrong 槽用旧题型补足，总量 8 */
  const pEmpty = D.planForDay(day, hist, 1);
  if (pEmpty.queue.length !== 8) fail('今日题单不是 8 题：' + pEmpty.queue.length);
  if (cnt(pEmpty, 'wrong') !== 2 || new Set(kindIds(pEmpty, 'wrong')).size < 1) {
    fail('无到期题时 wrong 槽没用题型候补补满：' + cnt(pEmpty, 'wrong'));
  }

  /* 有到期错题：4 / 2 / 2，set 固定 basic 1 + advanced 1 */
  const nowD = Date.now(), wDue = {};
  ['daily-w-1', 'daily-w-2'].forEach(function (k) {
    wDue[k] = { key: k, due: nowD - 1000, n: 1, lvl: 1, okStreak: 0, lastAt: nowD, ts: nowD,
      mod: 'air', kind: 'comp', kindName: '空气', modName: '空气', title: k, prompt: k,
      fields: [{ type: 'num', ans: 1, label: '答案' }] };
  });
  T.importText(JSON.stringify({ v: 1, recs: [], wrong: wDue, meta: {} }));

  const p1 = D.planForDay(day, hist, 1), p2 = D.planForDay(day, hist, 1);
  if (JSON.stringify(p1) !== JSON.stringify(p2)) fail('同一天两次生成今日题单不同（日期种子未生效）');
  if (JSON.stringify(p1.queue) === JSON.stringify(D.planForDay('2026-12-09', hist, 1).queue)) fail('换天今日题单没换');
  if (cnt(p1, 'base') !== 4 || cnt(p1, 'set') !== 2 || cnt(p1, 'wrong') !== 2) fail('三槽配比错：' + JSON.stringify({ base: cnt(p1, 'base'), set: cnt(p1, 'set'), wrong: cnt(p1, 'wrong') }));
  /* 2 新 + 2 旧：灌入历史后 base 槽至少 2 个没练过 + 至少 2 个练过最久没练 */
  const all = T.CH.allKinds.slice(0, 20).map(function (k) { var id = k.kind || k.id; return { id: k.mod + '/' + id, dot: k.mod + '.' + id }; });
  const histDone = { done: {}, last: {} };
  all.slice(0, 10).forEach(function (x, i) { histDone.done[x.dot] = 5; histDone.last[x.dot] = nowD - i * 1000; });
  const pCov = D.planForDay(day, histDone, 1);
  const baseIds = kindIds(pCov, 'base');
  const nNew = baseIds.filter(function (id) { return histDone.done[id.replace('/', '.')] == null; }).length;
  const nOld = baseIds.length - nNew;
  if (nNew < 2 || nOld < 2) fail('base 槽不是 2 新 + 2 旧：新 ' + nNew + ' / 旧 ' + nOld);

  /* set 槽轮换（2026-12-22）：跨 40 天应能抽到全部 quickSets 的题型，不再只取前两套 */
  const setSeen = new Set();
  for (let d = 1; d <= 40; d++) {
    const dayS = '2027-01-' + (d < 10 ? '0' + d : d);
    kindIds(D.planForDay(dayS, hist, 1), 'set').forEach(function (id) { setSeen.add(id); });
  }
  const setMiss = (SUB.quickSets || []).filter(function (s) { return !(s.kinds || []).some(function (k) { return setSeen.has(k); }); });
  if (setMiss.length) fail('今日任务 set 槽 40 天内没覆盖全部复盘卡：缺 ' + setMiss.map(function (s) { return s.id; }).join('/'));
  if ((SUB.quickSets || []).length < 4) fail('化学 quickSets 应含 4 套（basic/advanced/exam12/compre），实际 ' + (SUB.quickSets || []).length);

  /* 跳过递补：不写 recs、不进分母、total+1、题量不缩水；skipMarks 3 天降权 */
  T.action('reset');
  D.startDaily();
  if (T.S.sess.mode !== 'daily' || T.S.sess.queue[0].type == null) fail('startDaily 未进入 daily 模式或队列条目未对象化');
  const totalBefore = T.S.sess.total, recsBefore = T.db().recs.length;
  const skippedMod = T.S.q.mod, skippedKind = T.S.q.kind;
  T.action('skip');
  if (T.S.sess.total !== totalBefore + 1) fail('今日任务跳过没有递补：total ' + totalBefore + ' → ' + T.S.sess.total);
  if (T.S.sess.skipped !== 1) fail('今日任务 skipped 计数不对：' + T.S.sess.skipped);
  if (T.db().recs.length !== recsBefore) fail('跳过写了作答流水（正确率分母会被污染）');
  const nextPlan = D.planForDay(day, histDone, 1);
  const front = kindIds(nextPlan, 'base').slice(0, 2);
  if (front.indexOf(skippedMod + '/' + skippedKind) >= 0) fail('跳过的题型 3 天内仍排在题单前两位');

  /* 情境全见过时题单不空：pickUncovered 返回 null 有兜底 */
  T.action('reset');
  D.startDaily();
  if (!T.S.q || !T.S.q.prompt) fail('今日任务首题为空（pickUncovered 无兜底）');

  /* #view=task 是今日别名：停「今日」页、题单卡可见、不自动开题；非法值回今日 */
  T.action('reset');
  T.S.sess = null;
  sandbox.location.hash = '#view=task';
  T.boot();
  if (T.S.view !== 'today' || app.innerHTML.indexOf('今日任务 · 第') < 0) fail('#view=task 没停今日页或题单卡不可见');
  if (T.S.sess) fail('#view=task 自动开题了（应只停今日页）');
  sandbox.location.hash = '#view=bogus';
  T.boot();
  if (T.S.view !== 'today') fail('非法 view 没回今日');
  sandbox.location.hash = '';

  /* 深链 #view=mod&m=..&k=.. 直接按题型开练 10 题；eq 字段渲染符号键盘（2026-12-22） */
  T.action('reset');
  T.S.sess = null;
  sandbox.location.hash = '#view=mod&m=eq&k=eqwrite';
  T.boot();
  if (T.S.view !== 'quiz' || !T.S.q || T.S.q.kind !== 'eqwrite' || T.S.sess.total !== 10) fail('深链 mod+kind 没直接开练：' + T.S.view);
  if (app.innerHTML.indexOf('data-symkeys') < 0) fail('方程式输入题没渲染符号键盘');
  sandbox.location.hash = '';
  T.action('reset');

  /* 续做走会话快照：做 3/8 退出 → 题单卡显示「继续 3/8」→ 点继续只做剩 5 题 */
  T.action('reset');
  D.startDaily();
  const realQuery = sandbox.document.querySelector;
  sandbox.document.querySelector = function () { return { getAttribute(k) { return k === 'data-choice-val' ? '0' : null; } }; };
  for (let i = 0; i < 3; i++) {
    sandbox.document.getElementById(SUB.inputPrefix + '0').value = String(T.S.q.fields[0].ans);
    T.submit();
    T.action('next');
  }
  sandbox.document.querySelector = realQuery;
  T.action('exit');
  if (T.S.view !== 'today') fail('退出今日任务没回今日页');
  if (app.innerHTML.indexOf('继续今日任务（3/8）') < 0) fail('题单卡没显示「继续 3/8」：' + app.innerHTML.slice(0, 400));
  T.action('resume');
  if (T.S.sess.mode !== 'daily' || T.S.sess.total - T.S.sess.done !== 5) {
    fail('续做没只出剩余 5 题：total ' + T.S.sess.total + ' / done ' + T.S.sess.done);
  }

  /* 退出后再点页签：leaveSess 二次触发不得用空 q 覆盖好快照；即便被旧快照覆盖，resume 也要靠冻结 seed 复原题。
     复现用户报障：题单卡显示「继续今日任务（0/8）」却点不进去。 */
  T.action('reset');
  D.startDaily();
  const firstSig = T.S.q ? T.sigOf(T.S.q) : '';
  T.action('exit');
  T.action('exit');   /* 已在今日页再退出一次 → 旧实现在此把快照 q 清成 null */
  T.action('resume');
  if (T.S.view !== 'quiz' || !T.S.q) fail('退出后再点页签，点继续进不了练习（空 q 快照没兜底）');
  if (firstSig && T.sigOf(T.S.q) !== firstSig) fail('兜底恢复没按冻结 seed 复原题');

  /* 计划即定题（2026-12-08 修）：实际出的题 == 题单冻结的那道；同一天重开还是同一道 */
  T.action('reset');
  D.startDaily();
  const rec0 = T.db().meta.dayPlan.rounds['1|'].queue[0];
  if (rec0.type === 'kind' && T.sigOf(T.S.q) !== rec0.sig) fail('实际出的题与题单冻结的题不一致（计划即定题失效）');
  T.action('exit');
  sandbox.localStorage.removeItem(SUB.key + SUB.sessionSuffix);   /* 模拟点了别的页签把会话清掉 */
  T.action('daily');
  if (rec0.type === 'kind' && T.sigOf(T.S.q) !== rec0.sig) fail('同一天重开换了题（冻结没生效）');

  /* 会话丢了也不从头来：已做的题靠 rec.answered 过滤掉（错题槽的 sig 是错题键，也要对得上） */
  T.action('reset');
  D.startDaily();
  const realQuery2 = sandbox.document.querySelector;
  sandbox.document.querySelector = function () { return { getAttribute(k) { return k === 'data-choice-val' ? '0' : null; } }; };
  for (let i = 0; i < 2; i++) {
    sandbox.document.getElementById(SUB.inputPrefix + '0').value = String(T.S.q.fields[0].ans);
    T.submit();
    T.action('next');
  }
  sandbox.document.querySelector = realQuery2;
  T.action('exit');
  sandbox.localStorage.removeItem(SUB.key + SUB.sessionSuffix);
  T.action('daily');
  if (T.S.sess.total !== 6) fail('会话丢了重开没跳过已做的 2 题：total ' + T.S.sess.total);

  /* 跨天：题单卡轮次与实际开练轮次必须一致（原来卡片第 1 轮、开练第 2 轮） */
  T.action('reset');
  D.startDaily();
  const metaD = T.db().meta.dayPlan, recD = metaD.rounds['1|'];
  recD.day = '2026-12-07';
  recD.answered = recD.queue.map(function (x) { return x.sig; });
  metaD.round = 1; metaD.day = '2026-12-07';
  T.go('today');
  if (app.innerHTML.indexOf('第 1 轮') < 0) fail('跨天后题单卡轮次不是第 1 轮');
  D.startDaily();
  if (T.S.sess.round !== 1) fail('跨天后开练轮次与卡片不一致：' + T.S.sess.round);

  /* 错题槽跳过：按统一回炉推到期（原来既不推 due 也不记连对），递补回写冻结题单 */
  T.action('reset');
  const nowK = Date.now();
  T.importText(JSON.stringify({ v: 1, recs: [], meta: {}, wrong: { 'dk-1': {
    key: 'dk-1', due: nowK - 1000, n: 1, lvl: 1, okStreak: 0, lastAt: nowK, ts: nowK,
    mod: 'air', kind: 'comp', kindName: '空气', modName: '空气', title: 'dk', prompt: 'dk',
    fields: [{ type: 'num', ans: 1, label: '答案' }] } } }));
  D.startDaily();
  const dueBefore = T.db().wrong['dk-1'].due;
  const qLen = T.db().meta.dayPlan.rounds['1|'].queue.length;
  T.S.q = { _wrongKey: 'dk-1', mod: 'air', kind: 'comp' };
  T.action('skip');
  if (!(T.db().wrong['dk-1'].due > dueBefore)) fail('今日任务跳过到期错题没推 due（没走统一回炉）');
  if (T.db().meta.dayPlan.rounds['1|'].queue.length !== qLen + 1) fail('跳过递补没回写冻结题单');

  /* 低分优先（PLAN_V=4）：今日题单 wrong 槽按题型得分率选，不按 due 升序 */
  T.action('reset');
  const nowW = Date.now();
  const wRecs = [];
  for (let i = 0; i < 2; i++) {
    wRecs.push({ ts: nowW, mod: 'air', kind: 'comp', ok: false, got: 0, total: 1, mode: 'normal', kp: [] });
    wRecs.push({ ts: nowW, mod: 'air', kind: 'o2', ok: true, got: 1, total: 1, mode: 'normal', kp: [] });
  }
  const wEnt = (k, kind, dueOff) => ({
    key: k, due: nowW + dueOff, n: 1, lvl: 1, okStreak: 0, lastAt: nowW, ts: nowW,
    mod: 'air', kind: kind, kindName: kind, modName: 'air', title: k, prompt: k,
    fields: [{ type: 'num', ans: 1, label: '答案' }]
  });
  T.importText(JSON.stringify({ v: 1, recs: wRecs, meta: {},
    wrong: { 'wl': wEnt('wl', 'comp', -3600e3), 'wh': wEnt('wh', 'o2', -7200e3) } }));
  const pW = D.planForDay('2026-12-22', { done: {}, last: {} }, 1);
  if (pW.v !== 4) fail('今日题单版本号不是 4（wrong 槽改低分优先后应重算）');
  const wKeys = pW.queue.filter((x) => x.type === 'wrong').map((x) => x.key);
  if (wKeys[0] !== 'wl') fail('今日题单 wrong 槽没让低分题型先上：' + wKeys.join(','));
  T.action('reset');

  /* 答题页直接加练：今日任务最后一题反馈区有「加练一轮」，点它进下一轮（跳过 summary）；
     非最后一题 / 普通轮不出现此按钮。 */
  T.action('reset');
  D.startDaily();
  const roundBefore = T.S.sess.round;
  T.S.sess.done = T.S.sess.total - 1;   /* 跳到最后一题（反馈区待显示） */
  T.S.answered = true;
  T.S.res = { ok: true, got: 0, total: 0, res: T.S.q.fields.map(function () { return { ok: true }; }) };
  T.render();
  if (app.innerHTML.indexOf('data-act="daily-next"') < 0) fail('今日任务最后一题没有「加练一轮」按钮');
  T.action('daily-next');
  if (T.S.view !== 'quiz' || !T.S.q || T.S.sess.mode !== 'daily') fail('点加练没进下一轮答题页');
  if (T.S.sess.round <= roundBefore) fail('加练后轮次没递增：' + roundBefore + ' → ' + T.S.sess.round);
  /* 普通轮最后一题不应出现加练按钮 */
  T.action('reset');
  T.startRound(null, null, 10);
  T.S.sess.done = T.S.sess.total - 1;
  T.S.answered = true;
  T.S.res = { ok: true, got: 0, total: 0, res: T.S.q.fields.map(function () { return { ok: true }; }) };
  T.render();
  if (app.innerHTML.indexOf('data-act="daily-next"') >= 0) fail('普通轮错误地出现了「加练一轮」按钮');

  T.action('reset');
}

/* 回炉闭环（2026-12-22，与数学同口径）：低分题型排队首 / 题型级只回炉本型 /
   低分无到期开同型新题 / 错题页按题型汇总与红灯清单。 */
{
  T.action('reset');
  const nowR = Date.now();
  const lowMod = name === '化学' ? 'air' : 'base';
  const lowKind = name === '化学' ? 'comp' : 'period';
  const highKind = name === '化学' ? 'o2' : 'eq';
  const recs = [];
  for (let i = 0; i < 2; i++) {
    recs.push({ ts: nowR, mod: lowMod, kind: lowKind, ok: false, got: 0, total: 1, mode: 'normal', kp: [] });
    recs.push({ ts: nowR, mod: lowMod, kind: highKind, ok: true, got: 1, total: 1, mode: 'normal', kp: [] });
  }
  const ent = (k, kind, dueOff) => ({
    key: k, due: nowR + dueOff, n: 1, lvl: 1, okStreak: 0, lastOkAt: 0, lastAt: nowR, ts: nowR,
    mod: lowMod, kind: kind, kindName: kind, modName: lowMod, title: k, prompt: k,
    fields: [{ type: 'num', ans: 1, label: '答案' }]
  });
  T.importText(JSON.stringify({ v: 1, recs: recs, meta: {},
    wrong: { 'r-low': ent('r-low', lowKind, -3600e3 * 5), 'r-high': ent('r-high', highKind, -3600e3 * 10) } }));
  T.startRound(null, null, 20, 'wrong');
  if (T.S.sess.queue[0].key !== 'r-low') fail('回炉队首不是低分题型 r-low，实际 ' + T.S.sess.queue[0].key);
  T.go('wrong');
  if (app.innerHTML.indexOf('按题型汇总') < 0 || app.innerHTML.indexOf('低分且从未回炉') < 0) {
    fail('错题页缺少按题型汇总或红灯清单');
  }
  if (app.innerHTML.indexOf('data-act="wrongkind:' + lowMod + '.' + lowKind + '"') < 0) {
    fail('错题页缺少一键回炉本型按钮');
  }
  T.action('wrongkind:' + lowMod + '.' + highKind);
  if (T.S.sess.mode !== 'wrong' || T.S.sess.queue.length !== 1 || T.S.sess.queue[0].key !== 'r-high') {
    fail('题型级回炉没有只抽 ' + highKind);
  }
  T.db().wrong = {};   /* 模拟低分题型连对清零后仍 <60% */
  T.action('wrongkind:' + lowMod + '.' + lowKind);
  if (T.S.sess.mode !== 'normal' || T.S.sess.kind !== lowKind || T.S.sess.total !== 6) {
    fail('低分题型无到期时未开同型新题专练（不伪造回炉连对）');
  }
  /* 存量弹性容量：52 条到期每轮最多 26 道（不低于日常 20 道） */
  const bulk = {};
  for (let i = 0; i < 52; i++) bulk['bulk-' + i] = ent('bulk-' + i, lowKind, -3600e3 * (i + 1));
  T.importText(JSON.stringify({ v: 1, recs: recs, meta: {}, wrong: bulk }));
  T.action('wrongdue');
  if (T.S.sess.total !== 26) fail('52 条到期每轮应为 26 道，实际 ' + T.S.sess.total);
  T.action('reset');
}

/* ② 各视图渲染 */
for (const [view, needle] of [['wrong', '错题回炉'], ['report', '导入记录 JSON']]) {
  T.go(view);
  if (app.innerHTML.indexOf(needle) < 0) fail(view + ' 视图渲染异常（缺 ' + needle + '）');
}
T.go('today');

/* ③ 旧记录可读：写一个没有 deviceId / qid 的旧版 DB，重新 load */
const legacy = {
  v: 1,
  recs: [{ ts: 1794732887984, mod: 'air', kind: 'o2', ok: true, got: 1, total: 1, prompt: '氧气的性质', kp: ['氧气'], mode: 'normal' }],
  wrong: { 'air.o2|氧气的性质': { key: 'air.o2|氧气的性质', mod: 'air', kind: 'o2', prompt: '氧气的性质', due: Date.now() + 86400000, n: 1 } },
  meta: { round: 3, lastKind: { air: 'o2' } }
};
store[SUB.key] = JSON.stringify(legacy);
const reloaded = T.load();
if (reloaded.recs.length !== 1 || Object.keys(reloaded.wrong).length !== 1) fail('旧格式记录读不出（缺 deviceId / qid 的兼容路径）');

/* ④ 合并幂等：同一份记录导入两次，条数不变 */
const m1 = T.mergeRecords(legacy, legacy);
const m2 = T.mergeRecords(m1, legacy);
if (m1.recs.length !== m2.recs.length || Object.keys(m1.wrong).length !== Object.keys(m2.wrong).length) {
  fail('合并非幂等：二次导入后条数变化');
}
if (m1.recs.length !== 1 || Object.keys(m1.wrong).length !== 1) fail('合并不去重：重复记录翻倍');
/* 两个不同设备各 3 条 → 并集 6 条 */
const mk = (n) => ({ v: 1, recs: [0, 1, 2].map((i) => ({ ts: 1000 + i, mod: 'air', kind: 'k', prompt: '题' + (n + i) })), wrong: {}, meta: {} });
const union = T.mergeRecords(mk(0), mk(10));
if (union.recs.length !== 6) fail('事件并集错误：期望 6 得到 ' + union.recs.length);

console.log(`✓ ${name} 训练器内核自检通过`);
console.log('  启动/各视图渲染 · 单套统计 DOM · tabs 数据驱动 · 导入幂等 · 旧记录可读 · 事件并集 · 覆盖面/未覆盖专练 · 回炉跳过顺补（补位题答对不清连对）' +
  (name === '化学' ? ' · 今日任务题单（日期确定/2新2旧/三槽/跳过降权递补/SKEY续做/#view=task别名）' : ''));


