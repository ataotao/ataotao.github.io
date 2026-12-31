#!/usr/bin/env node
// 数学闪练卡 · UI 层冒烟（node + DOM 桩，不开浏览器）
//
// 用法：node 数学/题库工具/smoke-ui.mjs
// 期望：末尾打印「✓ UI 冒烟通过」，退出码 0。
//
// DSH 沙箱里 Chrome headless 起不来，所以用最小 DOM 桩把 <script id="ui"> 跑起来，
// 断言这几条真实路径：
//   ① 「今日」渲染出任务卡 + 规则卡 + 今日配比；
//   ② 今日题单同一天两次一致、写解析式 8 题、第一题是顶点式；
//   ②b 覆盖优先：没练过的题型进今日题单；改规则后当天旧题单按 v 版本号作废；
//   ③ 顶点式第一空是 expr（y = a(x−h)²+k 三个空）+ 一个求值空，填对判对；
//   ④ 报告视图能渲染；
//   ⑤ 模块页有「专项 3 题」、板块随机按钮与混抽说明；板块随机的题量/覆盖/重来。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(ROOT, '数学', '数学闪练卡.html');
const html = readFileSync(FILE, 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
/* geo 段（C 档讲题图）：core 之后、ui 之前跑；不跑它 bowarea 就拿不到 fig，会退回 B1 */
const geo = (html.match(/<script id="geo">([\s\S]*?)<\/script>/) || [])[1];
/* 数据段（两周原题裁切图）：core 启动时读 W12_IMG/W13_IMG；2026-12-08 起外置成 题库图片.js，
   冒烟按「内联优先、外置兜底」取同一份源码，不先跑就拿不到裁切图 */
const dataSeg = (html.match(/<script id="data">([\s\S]*?)<\/script>/) || [])[1]
  || readFileSync(join(ROOT, '数学', '题库图片.js'), 'utf8');
const ui = html.match(/<script id="ui">([\s\S]*?)<\/script>/)[1];
/* 段四–段三：review / merge / sync 段也在 <script> 里，UI 启动就调 __ltReview.dueList，
   不先跑这三段会直接 TypeError（2026-11-19 修：本冒烟停在四科回炉内核合入之前）。 */
const review = html.match(/<script id="review">([\s\S]*?)<\/script>/)[1];
const merge = html.match(/<script id="merge">([\s\S]*?)<\/script>/)[1];
const sync = html.match(/<script id="sync">([\s\S]*?)<\/script>/)[1];

/* ---------- 最小 DOM 桩 ---------- */
const byId = {};
function El(tag) {
  const e = {
    tagName: tag, children: [], style: {}, _cls: '', value: '', textContent: '', innerHTML: '', id: '',
    appendChild(c) { this.children.push(c); if (c && c.id) byId[c.id] = c; return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; },
    setAttribute(k, v) { if (k === 'style') { this.styleText = v; } else { this[k] = v; if (k === 'id') byId[v] = this; } },
    getAttribute(k) { return this[k]; },
    _ls: {},
    addEventListener(t, fn) { (this._ls[t] || (this._ls[t] = [])).push(fn); }, focus() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  };
  Object.defineProperty(e, 'firstChild', { get() { return this.children[0] || null; } });
  Object.defineProperty(e, 'className', { get() { return this._cls; }, set(v) { this._cls = v; } });
  return e;
}
const app = El('main'), tabs = El('nav');
byId.app = app; byId.tabs = tabs;
const docListeners = {};
const doc = {
  createElement: (t) => El(t),
  createTextNode: (t) => ({ nodeValue: String(t) }),
  getElementById: (id) => byId[id] || null,
  querySelector: () => null, querySelectorAll: () => [],
  addEventListener: (t, fn) => { (docListeners[t] || (docListeners[t] = [])).push(fn); },
};
const store = {};
const localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const ctx = {
  console, document: doc, localStorage, location: { hash: '' },
  setTimeout: () => 0, alert: () => {}, scrollTo: () => {},
  /* sync 段定义时就要用到这几个宿主接口；冒烟不测网络，只求能加载 */
  fetch: () => Promise.reject(new Error('offline smoke')),
  btoa: (s) => Buffer.from(String(s), 'binary').toString('base64'),
  unescape, encodeURIComponent,
};
vm.createContext(ctx);
ctx.window = ctx;
if (dataSeg) vm.runInContext(dataSeg, ctx);
vm.runInContext(core, ctx);
if (geo) vm.runInContext(geo, ctx);
vm.runInContext(review, ctx);
vm.runInContext(merge, ctx);
vm.runInContext(sync, ctx);
vm.runInContext(ui, ctx);

/* ---------- 断言 ---------- */
function textOf(e) {
  if (!e) return '';
  if (e.nodeValue != null) return String(e.nodeValue);
  return (e.children || []).map(textOf).join(' ');
}
const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };
/* 按文字找按钮：DOM 桩没有选择器，自己递归（「不会，看详解」这类按钮要用） */
function findBtn(frag) {
  const walk = (e) => {
    if (!e) return null;
    if (e.tagName === 'button' && textOf(e).indexOf(frag) >= 0) return e;
    for (const c of e.children || []) { const r = walk(c); if (r) return r; }
    return null;
  };
  return walk(app);
}
/* 断言用：DOM 桩的 textOf 只拼 children，取不到 innerHTML 里的文字
  （「正确答案：…」是 html: 属性写进去的），所以两样都拼上。 */
function allText(e) {
  if (!e) return '';
  if (e.nodeValue != null) return String(e.nodeValue);
  return String(e.innerHTML || '') + ' ' + (e.children || []).map(allText).join(' ');
}
/* 讲题里点「跳过讲题，直接订正」：走完/跳过都要回写 walk 字段并回到订正区 */
function skipWalk() {
  const b = findBtn('跳过讲题');
  if (!b) return false;
  (b._ls.click || []).forEach((fn) => fn.call(b));
  return true;
}
/* 讲题里点主按钮（「下一步」/「懂了，下一段」/「看完整解法」）；判断步要先选一个 */
function walkNext() {
  const b = findBtn('下一步') || findBtn('懂了，下一段') || findBtn('看完整解法');
  if (!b) return false;
  (b._ls.click || []).forEach((fn) => fn.call(b));
  return true;
}
/* 讲题里选第 n 个选项（按渲染后的顺序，0 起） */
function walkPick(n) {
  const opts = [];
  const walk = (e) => {
    if (!e) return;
    if (e.tagName === 'button' && /^([A-D])\. /.test(textOf(e))) opts.push(e);
    for (const c of e.children || []) walk(c);
  };
  walk(app);
  const b = opts[n];
  if (!b) return false;
  (b._ls.click || []).forEach((fn) => fn.call(b));
  return true;
}

const M = ctx.__mt;
ok(!!M, '没拿到 window.__mt 调试钩子');

const all = textOf(app);
ok(all.includes('今日任务'), '今日任务卡没渲染');
ok(all.includes('今日任务的规则'), '规则卡没渲染');
ok(all.includes('今天的配比'), '今日配比没渲染');
ok(all.includes('因式分解'), '卡片副标题里没有具体题型（只剩「热身 / 覆盖最少」这类空话）');
/* 副标题要直接列出这一轮的题型名（2026-12-08 用户要求）：基础快练 6 类、写解析式 8 类、大题前两步 3 个得分点 */
{
  const p0 = M.plan();
  /* 用 kindName 反查而不是按「 · 」切分：得分点标题本身就带「 · 」（如「15 尺规作圆 · 切线判定」） */
  p0.drill.kinds.forEach((id) => {
    const n = ctx.MT.kindName('drill', id);
    ok(p0.drill.brief.includes(n), '基础快练副标题里缺题型「' + n + '」：' + p0.drill.brief);
    ok(all.includes(n), '卡片上没有显示题型「' + n + '」');
  });
  p0.write.kinds.forEach((id) => {
    const n = ctx.MT.kindName('write', id);
    ok(p0.write.brief.includes(n), '写解析式副标题里缺题型「' + n + '」：' + p0.write.brief);
  });
  ok(p0.entry.ids.length === 3, '大题前两步不是 3 个得分点：' + p0.entry.ids.join(','));
  const eItems = ctx.MT.moduleById('entry').items;
  p0.entry.ids.forEach((id) => {
    const t = (eItems.filter((x) => x.id === id)[0] || {}).title;
    ok(t && p0.entry.brief.includes(t), '大题前两步副标题里缺得分点「' + t + '」：' + p0.entry.brief);
    ok(t && all.includes(t), '卡片上没有显示得分点「' + t + '」');
  });
  ok(!/覆盖最少|热身/.test(p0.drill.brief + p0.write.brief), '副标题里还在用「覆盖最少 / 热身」这类空话');
}
ok(all.includes('弱项覆盖') || all.includes('今天这一套'), '今天这一套标记没渲染');

const plan = M.plan();
const q1 = ctx.MT.dailyQueue('write', plan).map((q) => q.prompt);
const q2 = ctx.MT.dailyQueue('write', M.plan()).map((q) => q.prompt);
ok(q1.join('|') === q2.join('|'), '同一天两次题单不一致');

M.startDaily('write');
ok(M.S.sess.queue.length === 8, '今日写解析式不是 8 题，是 ' + M.S.sess.queue.length);
ok(M.S.q.kind === 'vertex', '第一题不是顶点式，是 ' + M.S.q.kind);

const q = M.S.q;
ok(q.fields[0].type === 'expr', '顶点式第一空不是 expr');
ok(q.fields[0].ans.length === 3, 'expr 不是三个空');
ok(q.fields.length === 2 && q.fields[1].type === 'num', '顶点式没有求值空');

const a = q.fields[0].ans, y1 = q.fields[1].ans;
const fill = (id, v) => { const el = byId[id]; if (!el) throw new Error('找不到输入框 ' + id); el.value = String(v); };
fill('in0_0_n', a[0]); fill('in0_1_n', a[1]); fill('in0_2_n', a[2]); fill('in1_n', y1);
M.submit();
ok(M.S.res && M.S.res.ok === true, 'expr 正确答案被判错');

/* 4b. 系数位只写一个「−」= −1（2026-11-26 截图：y = −(x − 3)² + 0 被判错）
   —— 走真实提交路径，防止 core 判对了、UI 还在别处解析（漏改 submit 就会红） */
{
  let vq = null;
  for (let s = 1; s <= 600 && !vq; s++) {
    const t = ctx.MT.gen('write', 'vertex', s);
    if (t && t.fields[0].type === 'expr' && t.fields[0].ans[0] === -1) vq = t;
  }
  ok(!!vq, '600 个 seed 里没有 a = −1 的顶点式题');
  M.startSession('write', 'vertex', 1);
  M.S.q = vq; M.S.answered = false; M.S.res = null; M.S.fix = null;
  M.S.draft = null; M.S.choice = {}; M.S.lastVals = null; M.S.hint = false; M.S.t0 = Date.now();
  M.render();
  const va = vq.fields[0].ans;
  fill('in0_0_n', '−'); fill('in0_1_n', va[1]); fill('in0_2_n', va[2]); fill('in1_n', vq.fields[1].ans);
  M.submit();
  ok(M.S.res && M.S.res.ok === true, '系数位只填一个「−」被判错（应等于 −1）');

  /* 订正那一排输入框走的是另一段代码（submitFix），同一把尺子：订正时写「−」也要算对，
     否则孩子照着解析订正反而被卡住、出不了「下一题」 */
  M.startSession('write', 'vertex', 1);
  M.S.q = vq; M.S.answered = false; M.S.res = null; M.S.fix = null;
  M.S.draft = null; M.S.choice = {}; M.S.lastVals = null; M.S.hint = false; M.S.t0 = Date.now();
  M.S.walk = null;
  M.render();
  fill('in0_0_n', '2'); fill('in0_1_n', va[1]); fill('in0_2_n', va[2]); fill('in1_n', vq.fields[1].ans);
  M.submit();
  ok(M.S.res.ok === false && M.S.fix && M.S.fix.fields.join(',') === '0', '系数填错后没进订正流程');
  /* 答错先进讲题（B1 底线）：点「跳过讲题，直接订正」才出订正区 */
  skipWalk();
  fill('fx0_0', '−'); fill('fx0_1', va[1]); fill('fx0_2', va[2]);
  M.submitFix();
  ok(M.S.fix.ok === true, '订正时系数位只写「−」被判错');
}

/* 5. 当日题单快照：做完一题就落进 DB.days */
const db = M.db();
const dk = Object.keys(db.days || {}).sort().reverse()[0];
ok(!!dk, '当日题单快照没写入 DB.days');
ok(dk && (db.days[dk].qs || []).length >= 1, '快照里没有题');
ok(dk && /抛物线/.test(db.days[dk].qs[0].p), '快照题干不对');
ok(dk && typeof db.days[dk].qs[0].a === 'string' && db.days[dk].qs[0].a.length > 0, '快照没存答案');

/* 6. 交点式：先选形式（选错要判错），再写全式 */
M.startSession('write', 'intercept', 1);
const iq1 = M.S.q;
ok(iq1.kind === 'intercept', '专项交点式没出交点式');
ok(iq1.fields[0].type === 'choice', '交点式第一空不是形式选择');
ok(iq1.fields[1].type === 'expr' && iq1.fields[1].ans.length === 3, '交点式 expr 不是三个空');
M.S.choice[0] = (iq1.fields[0].ans + 1) % iq1.fields[0].options.length; // 故意选错形式
const e2 = iq1.fields[1].ans;
fill('in1_0_n', e2[0]); fill('in1_1_n', e2[1]); fill('in1_2_n', e2[2]);
M.submit();
ok(M.S.res.ok === false, '选错形式竟然判对');

M.startSession('write', 'intercept', 1);
const iq2 = M.S.q;
M.S.choice[0] = iq2.fields[0].ans; // 交点式（选项已打乱，不能写死 1）
const e3 = iq2.fields[1].ans;
fill('in1_0_n', e3[0]); fill('in1_1_n', e3[1]); fill('in1_2_n', e3[2]);
M.submit();
ok(M.S.res.ok === true, '交点式选对形式 + 写对式子被判错');

M.go('report');
ok(textOf(app).length > 0, '报告视图渲染为空');
ok(textOf(app).includes('题单快照'), '报告里没有题单快照卡');

M.go('write');
ok(textOf(app).includes('专项 3 题'), '模块页没有「专项 3 题」');
ok(textOf(app).includes('当前板块随机题练习'), '写解析式页没有板块随机按钮');
ok(textOf(app).includes('按题型混抽'), '模块页没有混抽说明');
M.go('drill');
ok((textOf(app).match(/当前板块随机题练习/g) || []).length >= 7, '基础快练不是每个分组都有随机按钮');
/* 讲题档位覆盖量（2026-12-07）：模块页头部报 C 档数，题型卡标「图解讲题」 */
ok(/讲题档位：图解讲题（C 档）7 \/ 105 个题型/.test(textOf(app)),
  '基础快练页没报「C 档 7 / 105」，实际：' + (textOf(app).match(/讲题档位[^\n]*/) || ['（没有）'])[0]);
const cBadges = badges(app, 'figbadge c');
ok(cBadges.length === 7, '题型卡上的 C 档「图」标识不是 7 个，实际 ' + cBadges.length);
ok(cBadges.every((e) => textOf(e) === '图'), 'C 档标识不是一个字「图」（四字会在题型卡里换行）');
M.go('write');
ok(/这一科还没铺 C 档/.test(textOf(app)), '写解析式页应报「还没铺 C 档」');

/* 6a. 大题前两步：按板块显示全部得分点，每个可单独练，板块可随机 */
{
  M.go('entry');
  const et = textOf(app);
  const em = ctx.MT.moduleById('entry');
  const groups = [...new Set(em.items.map((x) => x.group))].filter(Boolean);
  ok(groups.length === 6, '大题前两步板块数不是 6，是 ' + groups.length);
  groups.forEach((g) => ok(et.includes(g), '大题前两步板块标题缺失：' + g));
  ok((et.match(/当前板块随机题练习/g) || []).length >= groups.length, '大题前两步不是每个板块都有随机按钮');
  ok((et.match(/练这个得分点/g) || []).length === em.items.length, '大题前两步没有逐个显示可练的得分点');
  ok(!et.includes('全部得分点混排'), '大题前两步还在用旧的「全部得分点混排」卡片');
  ok(et.includes('15(2) 等边三角形外接圆'), '第 15(2) 得分点没进模块页');
  /* 12-19 周末作业 16/17 页相似证明启动点必须进「相似与比例线段」板块 */
  ['entry.simthreepoint', 'entry.simequiv'].forEach((id) => {
    ok(em.items.some((x) => x.id === id && x.group === '相似与比例线段'),
      '12-19 相似证明得分点没进大题前两步：' + id);
  });
  const figItems = em.items.filter((x) => x.fig);
  ok(figItems.length >= 21, '圆与几何得分点的配图不足，只有 ' + figItems.length + ' 张');
  ok(figItems.every((x) => { const svg = ctx.MT.svgFor(x); return svg.indexOf('<svg') === 0 && !/undefined|NaN/.test(svg); }),
    '有配图的得分点渲染出空图或含 NaN/undefined');
  ok(ctx.MT.svgFor(em.items.find((x) => x.id === 'entry.w12q15')).includes('<circle'), '第 15(2) 外接圆图没画出圆');

  /* 指定得分点出题：必须就是那道题，而不是全场随机 */
  M.startSession('entry', 'entry.w12q15', 1);
  ok(M.S.sess.queue.length === 1, '单个得分点专项不是 1 题');
  ok(M.S.q.id === 'entry.w12q15' && M.S.q.kind === 'entry.w12q15', '专项练的不是指定的第 15(2) 得分点');
  ok(textOf(app).includes('题图（答题时看这张）'), '几何题答题前没显示题图（图被拖到答后才出现）');
  /* 选项位置是打散的（防「一路点 A」），所以不能写死下标：
     只断言「正确项的文字是 120°」和「按 ans 判对、换一个就判错」。 */
  const angOpts = M.S.q.fields[0].options, angAns = M.S.q.fields[0].ans;
  ok(angOpts[angAns] === '120°', '第 15(2) 圆心角的正确项不是 120°：' + angOpts[angAns]);
  ok(ctx.MT.judge(M.S.q, [angAns, 6]).ok === true, '第 15(2) 正确答案被判错');
  ok(ctx.MT.judge(M.S.q, [(angAns + 1) % angOpts.length, 6]).ok === false, '第 15(2) 圆心角选错仍判对');
  M.S.choice[0] = angAns; fill('in1_n', 6); M.submit();
  ok(!textOf(app).includes('图象验证'), '题前图又在答后重复出现了一次');
  const lastRec = M.db().recs[M.db().recs.length - 1];
  ok(lastRec.qid === 'entry..15(2) 等边三角形外接圆 · 半径第一步', 'entry 的 qid 格式变了，历史错题会被拆成两条：' + lastRec.qid);

  /* 板块随机：固定得分点每种恰好 1 题、覆盖全部、可按规则重来 */
  M.startGroupRandom('entry', em.items);
  let qs = M.S.sess.queue;
  const ids = qs.map((x) => x.kind);
  ok(qs.length === em.items.length, '大题前两步板块随机题量不对：' + qs.length);
  ok(new Set(ids).size === em.items.length, '大题前两步板块随机没覆盖全部得分点');
  ok(em.items.every((x) => ids.includes(x.id)), '大题前两步板块随机漏了某些得分点');
  ok(M.S.sess.groupLabel.includes('得分点'), '板块随机标签没说明是得分点');
  ok(M.S.sess.daily !== true, '大题前两步板块随机被误算成今日题单');
  const label = M.S.sess.groupLabel;
  M.S.sess.replay();
  ok(M.S.sess.groupLabel === label && M.S.sess.queue.length === em.items.length, '「再来一轮」没重放得分点板块规则');
}

/* 6b. 板块随机：每种题型 1~2 次、全覆盖、题数由题型数决定，重来按同板块规则 */
{
  const wm = ctx.MT.moduleById('write');
  M.startGroupRandom('write', wm.kinds);
  let qs = M.S.sess.queue;
  const n = wm.kinds.length;
  const cnt = {};
  qs.forEach((x) => { cnt[x.kind] = (cnt[x.kind] || 0) + 1; });
  ok(qs.length >= n && qs.length <= 2 * n, '写解析式板块随机题数超范围：' + qs.length);
  ok(Object.keys(cnt).length === n, '写解析式板块随机没覆盖全部题型');
  ok(Object.values(cnt).every((c) => c === 1 || c === 2), '写解析式板块随机次数不是 1~2');
  ok(M.S.sess.daily !== true, '板块随机被误算成今日题单');
  const label = M.S.sess.groupLabel;
  M.S.sess.replay();
  qs = M.S.sess.queue;
  ok(M.S.sess.groupLabel === label && qs.length >= n && qs.length <= 2 * n, '「再来一轮」没重放板块随机规则');

  /* 6c. 板块随机「新题优先」：把某题型题库里绝大多数题标记为已做过，
     随后该板块随机应只出剩下的没做过题；全做过时也能正常兜底出题。 */
  {
    const d0 = ctx.MT.moduleById('drill');
    const kind = d0.kinds.find((k) => k.id === 'rootvalue');
    const list = ctx.MT.enumerateKind('drill', kind.id);
    const done = list.slice(0, list.length - 2);
    const fresh = new Set(list.slice(-2).map((x) => x.key));
    const rec = (it) => ({ ts: Date.now(), mod: 'drill', kind: kind.id, sig: it.key, skel: it.skel, ok: true });
    const added = done.map(rec);
    db.recs.push(...added);
    for (let t = 0; t < 5; t++) {
      M.startGroupRandom('drill', [kind]);
      M.S.sess.queue.forEach((q) => ok(fresh.has(ctx.MT.sigOf(q)), '板块随机出了做过的旧题：' + ctx.MT.sigOf(q)));
    }
    ok(M.S.sess.groupLabel.includes('新题优先'), '板块随机标签没说明新题优先');
    db.recs.push(...list.slice(-2).map(rec));
    M.startGroupRandom('drill', [kind]);
    ok(M.S.sess.queue.length >= 1 && M.S.sess.queue.length <= 2, '板块随机全部做过后兜底题量异常');
    db.recs.length -= added.length + 2;
  }

  /* 6d. 板块随机「跳过此题（换一道）」：换同题型新题、题量不变、不写记录；
     无可换题（固定得分点只有 1 题）时直接删题顺延。 */
  {
    const d0 = ctx.MT.moduleById('drill');
    const kind = d0.kinds.find((k) => k.id === 'rootvalue');
    M.startGroupRandom('drill', [kind]);
    ok(textOf(app).includes('跳过此题（换一道）'), '板块随机练习页没有「跳过此题（换一道）」按钮');
    const before = ctx.MT.sigOf(M.S.q), total = M.S.sess.total, nRec = db.recs.length;
    M.skipGroupQuestion();
    ok(ctx.MT.sigOf(M.S.q) !== before, '板块随机跳过没换题');
    ok(M.S.q.kind === kind.id, '板块随机跳过换成了别的题型');
    ok(M.S.sess.total === total && M.S.sess.done === 0 && M.S.sess.skipped === 1, '板块随机跳过改变了题量或进度');
    ok(db.recs.length === nRec, '板块随机跳过写了答题记录');
    /* 跳过换题后每道最终都作答，总结分母仍是 total，不因 skipped 缩水 */
    const nBeforeSubmit = db.recs.length;
    for (let k = 0; k < 5 && M.S.view !== 'summary'; k++) {
      if (M.S.q && M.S.q.fields && M.S.q.fields[0] && M.S.q.fields[0].type === 'num') fill('in0_n', M.S.q.fields[0].ans);
      M.submit(); M.next();
    }
    ok(textOf(app).includes(' / ' + total + ' 全对'), '板块随机跳过把总结分母算小了：' + (textOf(app).match(/\d+ \/ \d+ 全对/) || ['无'])[0]);
    ok(textOf(app).includes('跳过 1 题（已换题，不计入正确率）'), '板块随机总结没说明跳过已换题');
    db.recs.length = nBeforeSubmit;
    const e0 = ctx.MT.moduleById('entry');
    M.startGroupRandom('entry', [e0.items[0]]);
    const t0 = M.S.sess.total;
    M.skipGroupQuestion();
    ok(M.S.sess.total === t0 - 1 || M.S.view === 'summary', '无题可换时跳过没顺延');
  }

  /* 6e. 「没练过的题型」入口也支持「跳过此题（换一道）」 */
  {
    M.startFreshKinds('drill');
    ok(M.S.sess.skippable === true, '「没练过的题型」没开启跳过');
    ok(textOf(app).includes('跳过此题（换一道）'), '「没练过的题型」练习页没有跳过按钮');
    const beforeKind = M.S.q.kind, before = ctx.MT.sigOf(M.S.q), total = M.S.sess.total, nRec = db.recs.length;
    M.skipGroupQuestion();
    ok(ctx.MT.sigOf(M.S.q) !== before && M.S.q.kind === beforeKind, '「没练过的题型」跳过没换成同题型新题');
    ok(M.S.sess.total === total && M.S.sess.done === 0 && M.S.sess.skipped === 1, '「没练过的题型」跳过改变了题量或进度');
    ok(db.recs.length === nRec, '「没练过的题型」跳过写了答题记录');
  }

  const dm = ctx.MT.moduleById('drill');
  /* 圆拆成四个板块（概念与角 / 圆周角与张角 / 弦与垂径 / 弧长面积与应用），每组 ≤ 10 题：
     板块随机一次能覆盖全组，避免单组题太多导致练不到。
     2026-11-27 按 11.25 小测补了 5 类（两解、直径+角平分线、网格定圆、射门角、等弦等弧），
     圆周角相关的 5 类从「概念与角」拆出成「圆周角与张角」。
     2026-12-04 按 12.02 周三练习又补了 4 类（最长弦、圆心角求弦、旋转路径长、隐圆轨迹），
     四组总数 24 → 28，弦与垂径 8 → 10；板块随机仍逐类覆盖，所以上限放宽到 10。
     2026-12-22 按 12 月月考补 4 类圆题（中点轨迹、内心轨迹、外心最值、弧中点垂径），
     四组总数 29 → 33，弦与垂径 10 → 11；板块随机仍逐类覆盖，上限放宽到 12。
     2026-12-24 按第 17 周周练卷补 3 类圆题（坐标判点与圆、内切圆扇形阴影、圆上点到直线最值），
     四组总数 33 → 36，相似三角形 16 → 18。
     2026-12-31 按 12.30 周三限时练习卷补 1 类圆题（圆上动点·转角与弦长，进「圆·圆周角与张角」），
     四组总数 36 → 37。 */
  const circleGroups = [...new Set(dm.kinds.map((k) => k.group))].filter((g) => g.indexOf('圆·') === 0);
  ok(circleGroups.length === 4, '圆板块数不是 4，是 ' + circleGroups.length);
  let circleTotal = 0;
  circleGroups.forEach((g) => {
    const grp = dm.kinds.filter((k) => k.group === g);
    circleTotal += grp.length;
    ok(grp.length <= 12, '圆板块「' + g + '」题型 ' + grp.length + ' 个，超过 12 会覆盖不到');
    M.startGroupRandom('drill', grp);
    const qs2 = M.S.sess.queue;
    const gc = {};
    qs2.forEach((x) => { gc[x.kind] = (gc[x.kind] || 0) + 1; });
    ok(qs2.length >= grp.length && qs2.length <= 2 * grp.length, g + ' 板块随机题数超范围：' + qs2.length);
    ok(Object.keys(gc).length === grp.length && Object.values(gc).every((c) => c === 1 || c === 2), g + ' 板块随机覆盖不全或次数超限');
  });
  ok(circleTotal === 37, '圆四个板块题型总数不是 37，是 ' + circleTotal);
  /* 11.25 小测补的 5 类必须在基础快练里（换数字也练得会），不能只留在「小测错题」 */
  ['twoans', 'diam45', 'gridcircle', 'shoot', 'eqarc'].forEach((id) => {
    ok(dm.kinds.some((k) => k.id === id), '11.25 的考点没补进基础快练：' + id);
  });
  /* 12-12 九上期末卷 + 第15周练习补的 5 类也必须在基础快练（带「不会」详解） */
  ['hexapothem', 'tanperim', 'conepath', 'rotabout', 'inverseineq'].forEach((id) => {
    ok(dm.kinds.some((k) => k.id === id && k.learn), '12-12 新补的考点没进基础快练或缺 learn：' + id);
  });
  /* 12-19 周末作业 14–17 页补的 6 类相似三角形必须在基础快练（带「不会」详解），单独成组 */
  ['simlin', 'simperim', 'simareaA', 'simareaX', 'simareacomb', 'simmaxarea'].forEach((id) => {
    ok(dm.kinds.some((k) => k.id === id && k.learn && k.group === '相似三角形'),
      '12-19 新补的相似三角形考点没进基础快练或缺 learn/分组：' + id);
  });
  /* 12-20 按 12.19 课堂反馈补的 5 类也必须在，且带 learn/分组 */
  ['simcorr', 'simcircle', 'simmodel', 'simsolve', 'simvscong'].forEach((id) => {
    ok(dm.kinds.some((k) => k.id === id && k.learn && k.group === '相似三角形'),
      '12-20 课堂反馈新补的相似三角形考点没进基础快练或缺 learn/分组：' + id);
  });
  /* 12-22 请假三天（12.20–12.22）+ 教案第 8–11 课时补的 5 类基础题型也必须在，且带 learn/分组 */
  ['simproj', 'simhomothety', 'simrectmax', 'pentadiag', 'simapp'].forEach((id) => {
    ok(dm.kinds.some((k) => k.id === id && k.learn && k.group === '相似三角形'),
      '12-22 请假三天新补的相似基础考点没进基础快练或缺 learn/分组：' + id);
  });
  ok(dm.kinds.filter((k) => k.group === '相似三角形').length === 18, '基础快练「相似三角形」板块不是 18 类');
  /* 2026-12-24 第 17 周周练卷新补 12 类基础题型必须在册且能出题 */
  ['rootvalue', 'growthsum', 'doubleloop', 'quadcompare', 'invpoint', 'coordptcirc',
    'incirclearea', 'tanbisect', 'diamtangent', 'circlelinedist', 'angbisim', 'trirecmax'].forEach((id) => {
    ok(dm.kinds.some((k) => k.id === id && ctx.MT.kindPool('drill', id) >= 10),
      '第 17 周周练卷新补题型没注册或容量异常：' + id);
  });
  /* 教案第 8–11 课时补强的各子模型要在 300 个 seed 内都能抽到（防止只改了注册没接进生成器） */
  {
    const titles = {};
    for (let s = 1; s <= 300; s++) {
      ['simapp', 'simhomothety', 'simrectmax'].forEach((id) => {
        const q = ctx.MT.gen('drill', id, s * 7919 + 13);
        if (q) (titles[id] = titles[id] || new Set()).add(q.title);
      });
    }
    const wantTitles = {
      simapp: ['影长测高', '影子落在墙上', '测河宽', '镜子测高', '标杆测高'],
      simhomothety: ['面积比等于相似比的平方', '概念辨析', '坐标两解'],
      simrectmax: ['角卡直角顶点']
    };
    Object.keys(wantTitles).forEach((id) => {
      wantTitles[id].forEach((t) => {
        ok(Array.from(titles[id] || []).some((x) => x.includes(t)), `新题型 ${id} 缺少子模型「${t}」`);
      });
    });
  }
  /* 12.02 周三练习补的 8 类必须都在，且都带「不会」详解 */
  ['longchord', 'tanchord', 'chordfac', 'rotpath', 'linepoint', 'hiddenarc', 'radroot', 'leadfactor'].forEach((id) => {
    const k = dm.kinds.find((x) => x.id === id);
    ok(!!k, '12.02 的考点没补进基础快练：' + id);
    ok(!!(k && k.learn && k.learn.kp), '12.02 题型缺 learn 考点详解：' + id);
  });
  /* 配方根号解的 h 必须是 (x − h)² 里的 h（与顶点式同口径），题面要写清，
     不能只给 (x − 5)² 和「5 ± √K」却问 h 是谁（2026-12-06 用户报错）。 */
  const rq = ctx.MT.enumerateKind('drill', 'radroot').map((x) => x.q).find((q) => q.prompt.includes('x² − 10x + 11'));
  ok(!!rq, '找不到 12.02 第 14(1) 题同款配方根号解');
  if (rq) {
    ok(rq.prompt.includes('(x − h)² = K') && rq.prompt.includes('h ± √K'), '配方根号解题面没写清 h 是谁');
    ok(rq.fields[0].ans === 5 && rq.fields[1].ans === 14, '配方根号解 h 用了旧口径：(x−5)² 应 h=5，不是 −5');
    ok(ctx.MT.judge(rq, [5, 14]).ok, '按新口径填 h=5、K=14 被判错');
  }
  ok(Array.isArray(dm.newKp) && dm.newKp.length >= 8, '基础快练导航卡片缺本次新增考点清单');
  const em = ctx.MT.moduleById('entry');
  ok(Array.isArray(em.newKp) && em.newKp.length >= 7, '大题前两步导航卡片缺本次新增考点清单');
  ['entry.w13q16', 'entry.w13q17', 'entry.w13q18'].forEach((id) => {
    ok(em.items.some((it) => it.id === id), '11.25 的大题第一步没进「大题前两步」：' + id);
  });
  ['entry.m1202q13', 'entry.m1202q15', 'entry.m1202q16a', 'entry.m1202q16b',
    'entry.m1202q17', 'entry.m1202q18a', 'entry.m1202q18b'].forEach((id) => {
    ok(em.items.some((it) => it.id === id), '12.02 的大题第一步没进「大题前两步」：' + id);
  });
}

/* ---------- 7. 审查后回归（B01/B03/B05/B06/B08） ---------- */
// 2026-11-22 回归：对称点坐标三种变式的答案必须与规则一致。
// 重点防「关于 y 轴只改纵坐标」这类坐标变换错位（答案与规则/图自相矛盾）。
{
  const seen = {};
  for (let s = 1; s <= 300 && Object.keys(seen).length < 3; s++) {
    const q = ctx.MT.gen('drill', 'sym', s * 7919);
    const m = q.prompt.match(/点 P\(([−-]?\d+), ([−-]?\d+)\) (.+?)的点是/);
    if (!m) { ok(false, '对称点题干解析失败：' + q.prompt); break; }
    const x = +m[1].replace('−', '-'), y = +m[2].replace('−', '-'), axis = m[3];
    const a = q.fields.map((f) => f.ans);
    const want = axis.indexOf('原点') >= 0 ? [-x, -y]
      : axis.indexOf('x 轴') >= 0 ? [x, -y] : [-x, y];
    ok(a[0] === want[0] && a[1] === want[1],
      '对称点坐标错：' + axis + ' P(' + x + ',' + y + ') → (' + a + ') 应为 (' + want + ')');
    /* 2026-12-07 讲题第 1 期：sym 的 explain 按附录 A 拆成两行——
       ① 讲「凭什么」（纯文字，不含 →），② 讲「所以结果」（含 →）。
       断言跟着改成「两行都在 + ② 行有箭头」。 */
    ok(q.explain.length === 2 && q.explain[1].indexOf('→') >= 0 && q.kp.length === 2, '对称点解析/知识点缺失');
    seen[axis] = true;
  }
  ok(Object.keys(seen).length === 3, '对称点没覆盖三种对称，只见到：' + Object.keys(seen).join('/'));
}
// B01：expr 必须按模板空位顺序判分 —— 把 a/h 互换应判错
{
  let checked = 0;
  for (let s = 1; s <= 60 && checked < 3; s++) {
    const q = ctx.MT.gen('write', 'vertex', s * 7919);
    const [a, h, k] = q.fields[0].ans;
    if (a === h) continue; // 数值相同，互换后本来就等价
    checked++;
    ok(ctx.MT.judge(q, [q.fields[0].ans.slice(), q.fields[1].ans]).ok === true, 'expr 正确答案被判错');
    ok(ctx.MT.judge(q, [[h, a, k], q.fields[1].ans]).ok === false, 'expr 空位互换仍判对（B01 回归）');
  }
  ok(checked > 0, '没取到可用于 expr 顺序断言的题');
}

// B03：例题页调 submit 不能写记录
{
  M.startExample('drill', 'factor');
  const n = M.db().recs.length;
  M.submit();
  ok(M.db().recs.length === n, '例题页提交写入了记录（B03 回归）');
}

// B05：空输入提交不写记录、不进错题本
{
  M.startSession('drill', 'factor', 1);
  const n = M.db().recs.length, w = Object.keys(M.db().wrong).length;
  M.submit();
  ok(M.db().recs.length === n, '空提交写入了记录（B05 回归）');
  ok(Object.keys(M.db().wrong).length === w, '空提交进了错题本（B05 回归）');
}

// B11（2026-11-26）：依据选择题漏选时不误判、不进错题本；选项状态并入草稿，重渲染不丢
{
  const db = M.db();
  const q = ctx.MT.gen('drill', 'diam90', 12345);
  const k = q.id + '|' + String(q.prompt).slice(0, 60);
  const now = Date.now();
  db.wrong[k] = { id: q.id, qid: 'drill.diam90.x', mod: q.mod, kind: q.kind, title: q.title, prompt: q.prompt,
    fields: q.fields, explain: q.explain, tip: q.tip, ts: now - 9e8, due: now - 1000,
    n: 1, lvl: 1, okStreak: 0, lastOkAt: 0, lastAt: now - 9e8 };
  M.startWrong();
  ok(M.S.q && M.S.q.kind === 'diam90', '错题回炉没取到 diam90（B11 回归）');

  // 只填数字、不点依据：必须拦住，不能报「2/3 个空对」塞错题本
  const nRec = db.recs.length;
  byId.in1_n.value = String(M.S.q.fields[1].ans);
  byId.in2_n.value = String(M.S.q.fields[2].ans);
  M.submit();
  ok(db.recs.length === nRec && !M.S.answered, '漏选依据仍被判分/写入记录（B11 回归）');

  // 点真正的选项按钮（走 UI 的 click 链路），再触发一次重渲染，选择必须还在
  const ansIdx = M.S.q.fields[0].ans;
  const letter = String.fromCharCode(65 + ansIdx);
  const buttons = [];
  (function walk(e) { if (!e || !e.children) return; if (e.tagName === 'button') buttons.push(e); e.children.forEach(walk); })(app);
  const opt = buttons.find((b) => textOf(b).trim().startsWith(letter + '.'));
  ok(!!opt, '没找到依据选项按钮（B11 回归）');
  if (opt) (opt._ls.click || []).forEach((fn) => fn.call(opt, { currentTarget: opt }));
  ok(M.S.choice[0] === ansIdx, '点击选项没记进 S.choice（B11 回归）');
  M.render();
  ok(M.S.choice[0] === ansIdx, '重渲染后选择丢了（B11 回归）');
  byId.in1_n.value = String(M.S.q.fields[1].ans);
  byId.in2_n.value = String(M.S.q.fields[2].ans);
  M.submit();
  ok(M.S.res && M.S.res.ok, '依据选对 + 填空对仍被判错（B11 回归）');
  delete db.wrong[k];
}

// B12（2026-11-26）：焦点在选项按钮上按回车 —— 选中选项，不能抢先提交（回炉三字段题实测 bug）
{
  const db = M.db();
  const q = ctx.MT.gen('drill', 'diam90', 54321);
  const k = q.id + '|' + String(q.prompt).slice(0, 60);
  const now = Date.now();
  db.wrong[k] = { id: q.id, qid: 'drill.diam90.enter', mod: q.mod, kind: q.kind, title: q.title, prompt: q.prompt,
    fields: q.fields, explain: q.explain, tip: q.tip, ts: now - 9e8, due: now - 1000,
    n: 1, lvl: 1, okStreak: 0, lastOkAt: 0, lastAt: now - 9e8 };
  M.startWrong();
  const ansIdx = M.S.q.fields[0].ans;
  const letter = String.fromCharCode(65 + ansIdx);
  const buttons = [];
  (function walk(e) { if (!e || !e.children) return; if (e.tagName === 'button') buttons.push(e); e.children.forEach(walk); })(app);
  const opt = buttons.find((b) => textOf(b).trim().startsWith(letter + '.'));
  ok(!!opt, '没找到依据选项按钮（B12 回归）');
  let prevented = false, selected = false;
  if (opt) (opt._ls.click || []).forEach((fn) => fn.call(opt, { currentTarget: opt, preventDefault() { prevented = true; } }));
  selected = M.S.choice[0] === ansIdx;
  // 模拟浏览器：焦点在按钮上时，回车先到 document 的 keydown 处理器
  const keydowns = docListeners.keydown || [];
  const nRec = db.recs.length;
  keydowns.forEach((fn) => fn.call(doc, { key: 'Enter', target: opt, preventDefault() { prevented = true; } }));
  ok(!prevented, '焦点在选项按钮上按回车被 preventDefault，选项 click 会被吃掉（B12 回归）');
  ok(selected && M.S.choice[0] === ansIdx, '回车后选项状态丢了（B12 回归）');
  ok(db.recs.length === nRec && !M.S.answered, '焦点在选项上按回车被当成提交（B12 回归）');
  // 焦点不在按钮上（如填空输入框）时，回车仍要提交
  byId.in1_n.value = String(M.S.q.fields[1].ans);
  byId.in2_n.value = String(M.S.q.fields[2].ans);
  keydowns.forEach((fn) => fn.call(doc, { key: 'Enter', target: { tagName: 'INPUT' }, preventDefault() { } }));
  ok(M.S.answered, '焦点在输入框按回车没提交（B12 回归）');
  delete db.wrong[k];
}

// B13（2026-11-26）：回炉遇到难题可以跳过 —— 顺补一道还没回炉的错题，做题量不缩水；
// 补位题是「还没到期」的那种，答对不能把已有连对清零（review.js practice）
{
  const db = M.db();
  const saved = db.wrong;
  db.wrong = {};
  const now = Date.now();
  const put = (q, due, streak, lvl, tag) => {
    const k = q.id + '|' + String(q.prompt).slice(0, 60);
    db.wrong[k] = { id: q.id, qid: 'B13.' + tag, mod: q.mod, kind: q.kind, title: q.title, prompt: q.prompt,
      fields: q.fields, explain: q.explain, tip: q.tip, ts: now - 9e8, due: due, n: 1,
      lvl: lvl || 1, okStreak: streak || 0, lastOkAt: 0, lastAt: now - 9e8 };
    return k;
  };
  const hard = [put(ctx.MT.gen('write', 'vertex', 11), now - 3000), put(ctx.MT.gen('write', 'vertex', 12), now - 2000),
    put(ctx.MT.gen('write', 'vertex', 13), now - 1000)];
  /* 还没到期、已经连对 1 次的那道：跳过时从它补位，答对也不能把连对清零 */
  const laterQ = ctx.MT.gen('write', 'vertex', 14);
  const laterKey = put(laterQ, now + 3 * 86400e3, 1, 2, 'later');

  M.startWrong();
  ok(M.S.sess.total === 3 && M.S.sess.queue.length === 3, '回炉轮应只取 3 道到期题');
  const skippedKey = M.S.sess.queue[0] && (M.S.sess.queue[0].id + '|' + String(M.S.sess.queue[0].prompt).slice(0, 60));
  const laterBefore = Object.assign({}, db.wrong[laterKey]);
  M.skipWrong();
  ok(db.wrong[skippedKey], '跳过本题把错题删了（只能把 due 推到明天）');
  ok(db.wrong[skippedKey] && db.wrong[skippedKey].due > now, '跳过本题没把 due 推到明天');
  ok(M.S.sess.total === 4 && M.S.sess.queue.length === 4, '跳过后没有顺补（total/queue 应各 +1）');
  ok(M.S.sess.skipped === 1 && M.S.sess.supplemented === 1, '跳过/顺补计数不对');
  const fillerKey = M.S.sess.queue[3] && (M.S.sess.queue[3].id + '|' + String(M.S.sess.queue[3].prompt).slice(0, 60));
  ok(fillerKey === laterKey, '顺补的不是那道还没到期的错题：' + fillerKey);
  ok(db.wrong[laterKey].due === laterBefore.due && db.wrong[laterKey].okStreak === 1,
    '顺补把补位题的 due/连对动了（只该补进队列，不该改题）');

  /* 走到补位题：答对 → 只记流水，连对/档位/due 都不动 */
  M.S.sess.done = 3;
  M.next();
  ok(M.S.q && M.S.early === true, '补位题没被标成 early（答对会把连对清零）');
  const recs0 = db.recs.length;
  const f0 = M.S.q.fields;
  f0[0].ans.forEach((v, j) => { byId['in0_' + j + '_n'].value = String(v); });
  byId.in1_n.value = String(f0[1].ans);
  M.submit();
  ok(db.recs.length === recs0 + 1, '补位题作答没写作答流水');
  const laterAfter = db.wrong[laterKey];
  ok(laterAfter, '答对补位题把错题删了（还没到期，不能算掌握）');
  ok(laterAfter && laterAfter.okStreak === 1 && laterAfter.lvl === 2 && laterAfter.due === laterBefore.due,
    '答对补位题动了连对/档位/due');
  db.wrong = saved;
}


{
  const p1 = JSON.stringify(M.plan());
  M.db().recs.push({ ts: Date.now(), mod: 'write', kind: 'profit', ok: false, got: 0, total: 1, sec: 1 });
  ok(JSON.stringify(M.plan()) === p1, '当天题单因中途答错而变（B06 回归）');
}

// B08：配比文案里的题数 == 实际队列题数
{
  const plan = M.plan();
  const wq = ctx.MT.dailyQueue('write', plan);
  const cnt = {};
  wq.forEach((q) => { cnt[q.kind] = (cnt[q.kind] || 0) + 1; });
  const noteNums = (plan.write.note.match(/\d+/g) || []).map(Number).sort((a, b) => a - b);
  const realNums = Object.values(cnt).sort((a, b) => a - b);
  ok(JSON.stringify(noteNums) === JSON.stringify(realNums), '配比文案题数与实际队列不一致（B08 回归）：' + plan.write.note);
}

// B09：覆盖优先（2026-12-08）——一周练一次也要见到没练过的题型
{
  const db = M.db();
  const recs0 = db.recs.slice();
  const plan0 = JSON.parse(JSON.stringify(db.meta.dayPlan || {}));

  /* ① 历史统计：同一情境练两次只算 1 个情境（与页面「情境 a/b」同一把尺子） */
  db.recs.push({ ts: 1, mod: 'drill', kind: 'circangle', ok: true, skel: 'drill.circangle.s1' });
  db.recs.push({ ts: 2, mod: 'drill', kind: 'circangle', ok: false, skel: 'drill.circangle.s1' });
  db.recs.push({ ts: 3, mod: 'drill', kind: 'circangle', ok: true, skel: 'drill.circangle.s2' });
  ok(M.hist().done['drill.circangle'] === 2,
    '历史覆盖把同一情境的两次作答算成了两个：' + M.hist().done['drill.circangle']);

  /* ② 没练过的题型必须进今日题单（构造历史走纯函数，不动作答记录） */
  const rest = ctx.MT.moduleById('drill').kinds.map((k) => k.id).filter((id) => id !== 'factor' && id !== 'eq');
  const never = rest.slice(0, 4);
  const hist = { done: {}, last: {} };
  rest.forEach((id) => { if (never.indexOf(id) < 0) hist.done['drill.' + id] = 6; });
  const p = ctx.MT.planForDay('2026-12-08', null, hist);
  never.forEach((id) => ok(p.drill.kinds.indexOf(id) >= 0, '没练过的 ' + id + ' 没进今日题单'));
  ok(new Set(p.drill.kinds).size === 6, '今日基础快练不是 6 类题型：' + p.drill.kinds.join(','));
  ok(new Set(p.write.kinds).size === 8, '今日写解析式没覆盖 8 类：' + p.write.kinds.join(','));

  /* ③ 改规则后当天冻结的旧题单必须作废（v 版本号），否则用户当天看不到变化。
     结构必须是新的 {day, rounds}，否则走的是「结构不对 → 重算」那条分支，测不到 v。 */
  db.recs = recs0;
  db.meta.dayPlan = plan0;
  const cur = M.plan();
  /* 冻结粒度是「轮次|模块」（2026-12-08）：各模块做完一轮的时刻不同，共用一份会让后做的模块
     重复它刚练过的题型。结构仍是 {day, rounds}，只是键换了。 */
  db.meta.dayPlan = { day: cur.day, rounds: { '0|drill': Object.assign({}, cur, { v: 1 }) } };
  ok(M.plan().v === 2, '旧版本（v=1）的当天题单没被作废，用户当天看不到新规则');
  ok(M.plan() === M.plan(), '同一轮每次调用都重新算，冻结失效（v 相同却重算）');
  /* 渲染只能预览、不能落盘：否则看一眼卡片就把下一轮冻死了，
     用户随后又练几题、再点「再来」用的还是渲染那一刻的旧计划。 */
  {
    const before = JSON.stringify(db.meta.dayPlan);
    M.planPeek(1, 'drill');
    ok(JSON.stringify(db.meta.dayPlan) === before, 'planPeek 落盘了：渲染一次就把下一轮提前冻死');
    ok(M.planPeek(1, 'drill').drill.n === 6, 'planPeek 拿不到下一轮的题量');
  }
  db.meta.dayPlan = plan0;
  db.recs = recs0;
}

// B10：冻结粒度是「轮次|模块」（2026-12-08）
/* 各模块做完一轮的时刻不同。共用一份「第 N 轮计划」时，A 模块先做完第 0 轮就把第 1 轮冻住了，
   B 模块随后开始第 1 轮会复用那份不含 B 作答的计划 —— B 会把它刚练过的题型再出一遍。
   按模块各冻一份，B 拿到的才是「它自己开始那一刻」的覆盖度。 */
{
  const db = M.db();
  const recs0 = db.recs.length;
  db.recs.length = 0;
  delete db.meta.dayPlan;
  const a = M.planRound(1, 'drill');
  const firstKinds = a.drill.kinds.slice().sort().join(',');
  /* 把 drill 第 1 轮刚冻住的那几类都练一遍（模拟「第 0 轮练完了这几类」） */
  a.drill.kinds.forEach((k) => db.recs.push({ ts: Date.now(), mod: 'drill', kind: k, ok: true, daily: true, round: 0, skel: 's|' + k }));
  const b = M.planRound(1, 'entry');
  ok(b.drill.kinds.slice().sort().join(',') !== firstKinds,
    '别的模块的第 1 轮计划被上一份冻结项顶掉了：模块 B 会重复它刚练过的题型');
  ok(a.drill.kinds.slice().sort().join(',') === firstKinds, 'drill 自己的第 1 轮冻结项被别人改掉了');
  db.recs.length = recs0;
  delete db.meta.dayPlan;
}

/* ---------- 8. 2026-11-20 功能审计回归 ---------- */
// A01：题干走 innerHTML，`0<x<5` 这类必须转义 —— 否则浏览器把 `<x` 当标签，一路吞到下一个 >
{
  const f = M.fracify;
  ok(f('0<x<5').includes('0&lt;x&lt;5'), 'fracify 没转义 0<x<5，题干会被吞掉半句');
  ok(f('a<b').includes('a&lt;b'), 'fracify 没转义 a<b（<b 会被当成加粗标签）');
  ok(f('x < 3').includes('&lt; 3'), 'fracify 没转义孤立的 <');
  ok(f('<br>换行').includes('<br>'), 'fracify 把合法的 <br> 也转义了');
  ok(f('<span class="muted small">小字</span>').includes('<span class="muted small">'), 'fracify 把合法的 span 也转义了');
  ok(!f('<img src=x onerror=alert(1)>').includes('<img'), 'fracify 没拦住注入标签');
  ok(f('1/2').includes('class="frac"'), 'fracify 的分数排版被转义弄坏了');

  /* 真题干：附加(3) 的 0<x<5 必须原样出现在卡片里 */
  const qbody = (e) => {
    if (!e || !e.children) return null;
    if (e.className === 'qbody') return e;
    for (const c of e.children) { const r = qbody(c); if (r) return r; }
    return null;
  };
  M.startSession('entry', 'entry.w12q17b', 1);
  const box = qbody(app);
  ok(box && String(box.innerHTML).includes('0&lt;x&lt;5'), '附加(3) 题干的 0<x<5 没转义，孩子只能看到半截话');

  /* 反馈里的「正确答案 / 你填的是」也是拼 HTML，字段标签同样不能漏 */
  const htmlOf = (e) => (e && e.children ? String(e.innerHTML || '') + e.children.map(htmlOf).join('') : '');
  M.S.choice[1] = 0;
  M.submit();
  ok(htmlOf(app).includes('0&lt;x&lt;5'), '附加(3) 反馈里没有转义后的 0<x<5');
  ok(!htmlOf(app).includes('0<x<5'), '附加(3) 反馈里还有未转义的 0<x<5（会被吞掉）');
}

// A02：坏记录不能白屏 —— normalizeDB 丢弃坏条目、保住能用的
{
  const n = M.normalizeDB({
    v: ctx.MT.VERSION, recs: 'oops', wrong: [1, 2], days: { '2026-11-20': { qs: 'x' } }, meta: 'x',
  });
  ok(Array.isArray(n.recs) && n.recs.length === 0, 'normalizeDB 没把字符串 recs 修成数组');
  ok(n.wrong && typeof n.wrong === 'object' && !Array.isArray(n.wrong), 'normalizeDB 没把数组 wrong 修成对象');
  ok(Array.isArray(n.days['2026-11-20'].qs), 'normalizeDB 没把坏 qs 修成数组');
  ok(n.meta && typeof n.meta === 'object', 'normalizeDB 没把字符串 meta 修成对象');
  const n2 = M.normalizeDB({ v: ctx.MT.VERSION, recs: [{ ts: 1, mod: 'drill' }, null, { mod: 'x' }], wrong: { a: { due: 1 }, b: 'bad' } });
  ok(n2.recs.length === 1, 'normalizeDB 没丢掉没有 ts 的记录');
  ok(Object.keys(n2.wrong).length === 1, 'normalizeDB 没丢掉非对象的错题条目');
}

// A03：错题条目缺 fields 时，回炉要清掉它而不是崩
{
  const d = M.db();
  const before = Object.keys(d.wrong).length;
  d.wrong['broken|bad'] = { id: 'broken', due: Date.now() - 1000, ts: Date.now() - 5000 };
  M.startWrong();
  ok(!('broken|bad' in M.db().wrong), '缺 fields 的坏错题条目没被清理');
  ok(Object.keys(M.db().wrong).length >= before - 1, '清理坏条目时误删了正常错题');
}

// A04：选项位置打散 —— 同一道固定题在不同种子下正确答案不总在 A
{
  const it = ctx.MT.moduleById('entry').items.find((x) => x.id === 'entry.w12q15');
  const pos = new Set();
  for (let s = 1; s <= 40; s++) {
    const q = ctx.MT.gen('entry', it.id, s * 7919 + 13);
    const f = q.fields.find((x) => x.type === 'choice');
    ok(f.options[f.ans] === '120°', '打散选项后正确项变了：' + f.options[f.ans]);
    pos.add(f.ans);
  }
  ok(pos.size >= 2, '固定题的选项位置没打散（一路点 A 就能蒙对）');
}

// A05：手绘题图的几何自洽（审计 §4：顶点要在圆上、标注角度要等于实际夹角、比例要对）
{
  const fig = (id) => ctx.MT.svgFor(ctx.MT.moduleById('entry').items.find((x) => x.id === id));
  const num = (s) => (s == null ? NaN : Number(s));
  const near = (a, b, t) => Math.abs(a - b) <= (t == null ? 1.5 : t);
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const deg = (v) => Math.atan2(v[1], v[0]) * 180 / Math.PI;

  /* t12：四边形四个顶点都必须落在圆上（原图只有 A 在） */
  {
    const s = fig('entry.t12');
    const c = s.match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/);
    const O = [num(c[1]), num(c[2])], r = num(c[3]);
    const m = s.match(/<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) Z"/);
    ok(!!m, '圆内接四边形没画成闭合四边形');
    if (m) for (let i = 0; i < 4; i++) {
      const p = [num(m[1 + i * 2]), num(m[2 + i * 2])];
      ok(near(dist(p, O), r), '圆内接四边形第 ' + (i + 1) + ' 个顶点不在圆上（距圆心 ' + dist(p, O).toFixed(1) + '，r=' + r + '）');
    }
  }

  /* t05：C、D 都在圆上，且 BC ∥ OD（平行是这个题的题设，画错就无从下手） */
  {
    const s = fig('entry.t05');
    const O = [160, 110], r = 80;
    const segs = [...s.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)]
      .map((m) => [[num(m[1]), num(m[2])], [num(m[3]), num(m[4])]]);
    const B = [240, 110];
    const onCircle = segs.flat().filter((p) => near(dist(p, O), r, 2));
    ok(onCircle.length >= 4, '圆内证角平分线：A/B/C/D 没有全落在圆上');
    /* BC：一端是 B、长度明显小于直径（AB 也以 B 为端点，但它就是直径，先排除） */
    const bc = segs.filter((g) => near(dist(g[0], B), 0, 0.5) || near(dist(g[1], B), 0, 0.5))
      .find((g) => dist(g[0], g[1]) < 1.5 * r);
    /* OD：一端是圆心 O、另一端正好在圆上（长度 = r）；AB 也过 O 但两端都在圆上 */
    const od = segs.find((g) => near(dist(g[0], O), 0, 0.5) && near(dist(g[1], O), r, 2));
    if (bc && od) {
      const u = [bc[1][0] - bc[0][0], bc[1][1] - bc[0][1]];
      const v = [od[1][0] - od[0][0], od[1][1] - od[0][1]];
      const cross = Math.abs(u[0] * v[1] - u[1] * v[0]) / (Math.hypot(...u) * Math.hypot(...v));
      ok(cross < 0.02, '圆内证角平分线：图上 BC 与 OD 不平行（sin=' + cross.toFixed(3) + '）');
    } else ok(false, '圆内证角平分线：没找到 BC / OD 两条线');
  }

  /* 14.1：标注 80°，图上 ∠BOC 就必须是 80°（原图只有 43.5°） */
  {
    const s = fig('entry.14.1');
    const O = [160, 108];
    const arc = s.match(/<path d="M ([\d.]+) ([\d.]+) A [\d.]+ [\d.]+ 0 0 0 ([\d.]+) ([\d.]+)"/);
    ok(!!arc, '平行得角：找不到 80° 的角标注弧');
    if (arc) {
      const a = deg([num(arc[1]) - O[0], num(arc[2]) - O[1]]);
      const b = deg([num(arc[3]) - O[0], num(arc[4]) - O[1]]);
      const d = Math.abs(((a - b) % 360 + 360) % 360);
      const ang = d > 180 ? 360 - d : d;
      ok(near(ang, 80, 1.5), '平行得角：图上 ∠BOC 实际是 ' + ang.toFixed(1) + '°，标注写的是 80°');
    }
  }

  /* t06：CD 与 HF 的像素比必须等于 12:31（原图 142:145 ≈ 1:1） */
  {
    const s = fig('entry.t06');
    const m = s.match(/<line x1="([\d.]+)" y1="200" x2="([\d.]+)" y2="200"/);
    const h = s.match(/<line x1="160" y1="([\d.]+)" x2="160" y2="([\d.]+)"/);
    ok(!!m && !!h, '灯罩轴截面：找不到底座线或轴线');
    if (m && h) {
      const cd = Math.abs(num(m[2]) - num(m[1]));
      const hf = Math.abs(num(h[2]) - num(h[1]));
      ok(near(cd / hf, 12 / 31, 0.02), '灯罩轴截面：CD:HF 画成 ' + cd.toFixed(0) + ':' + hf.toFixed(0) + '，题设是 12:31');
    }
  }

  /* t21：扇形两条腰必须等长，且等于弧半径（原图 101 vs 95） */
  {
    const s = fig('entry.t21');
    const m = s.match(/<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) A ([\d.]+) [\d.]+ 0 1 1 ([\d.]+) ([\d.]+) Z"/);
    ok(!!m, '圆锥展开图：扇形不是「圆心 + 两条腰 + 弧」');
    if (m) {
      const O = [num(m[1]), num(m[2])], r = num(m[5]);
      const d1 = dist([num(m[3]), num(m[4])], O), d2 = dist([num(m[6]), num(m[7])], O);
      ok(near(d1, d2, 1.5), '圆锥展开图：扇形两条腰不等长（' + d1.toFixed(1) + ' vs ' + d2.toFixed(1) + '）');
      ok(near(d1, r, 1.5) && near(d2, r, 1.5), '圆锥展开图：扇形腰长与弧半径不一致');
    }
  }

  /* 24.1：正方形必须是正方形，且 BP = BA（旋转保长） */
  {
    const s = fig('entry.24.1');
    const m = s.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
    ok(!!m, '求角度：没画正方形');
    if (m) ok(near(num(m[3]), num(m[4]), 1), '求角度：正方形画成了 ' + num(m[3]) + '×' + num(m[4]));
    const t = s.match(/<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) Z"/);
    ok(!!t, '求角度：没画 △ABP');
    if (t) {
      const A = [num(t[1]), num(t[2])], Pp = [num(t[3]), num(t[4])], B = [num(t[5]), num(t[6])];
      ok(near(dist(A, B), dist(Pp, B), 1), '求角度：图上 BP ≠ BA，看不出是旋转来的');
    }
  }
}

/* 7. 小测错题（quiz，2026-11-27 起两周合并）：注册表、基础/进阶分组、learn 详解、
      11.25 原题裁切图、练习页「不会」按钮、错题本只存 cropKey */
{
  const wm = ctx.MT.moduleById('quiz');
  ok(!!wm, '没有「小测错题」模块');
  ok(!ctx.MT.moduleById('week12'), '旧的「本周错题」week12 模块还在（应改名为 quiz）');
  if (wm) {
    ok(wm.name === '小测错题', '模块名不是「小测错题」，是 ' + wm.name);
    ok(wm.daily === false, '小测错题被算进今日任务（应 daily:false）');
    ok(wm.kinds && wm.kinds.length === 17, '小测错题题型数不是 17，是 ' + (wm.kinds ? wm.kinds.length : 0));
    const basic = wm.kinds.filter((k) => String(k.group || '').indexOf('基础') === 0);
    const adv = wm.kinds.filter((k) => String(k.group || '').indexOf('进阶') === 0);
    ok(basic.length === 7, '基础题不是 7 个，是 ' + basic.length);
    ok(adv.length === 10, '进阶题不是 10 个，是 ' + adv.length);
    ok(wm.kinds.every((k) => typeof k.gen === 'function'), '小测错题有题型没有生成器');
    /* 每题必须有完整 learn：考点 / 错因 / 分步解法 / 易错步骤 / 公式模型 —— 这是「不会」按钮的内容源 */
    const badLearn = wm.kinds.filter((k) => !k.learn || !k.learn.kp || !k.learn.why ||
      !Array.isArray(k.learn.steps) || !k.learn.steps.length ||
      !Array.isArray(k.learn.traps) || !k.learn.traps.length || !k.learn.model).map((k) => k.id);
    ok(badLearn.length === 0, '这些题型缺 learn 详解字段：' + badLearn.join('、'));

    /* 今日页：模块卡在（可点进去），但今日任务的结构与文案不变 */
    M.go('today');
    const tt = textOf(app);
    ok(tt.includes('小测错题'), '今日页没显示小测错题模块卡');
    ok(tt.includes('顺序：热身 → 写式 → 入口 → 错题'), '今日任务的顺序文案被改动了');

    /* 模块页：17 个题型、两个分组标题、每个都有「专项 3 题」 */
    M.go('quiz');
    const wt = textOf(app);
    ok(wt.includes('基础题'), '模块页没有「基础题」分组标题');
    ok(wt.includes('进阶题'), '模块页没有「进阶题」分组标题');
    wm.kinds.forEach((k) => ok(wt.includes(k.name), '小测错题模块页缺题型：' + k.name));
    /* 小测错题卡分两种：有变式的给「专项 3 题」，只有一道原题的给「原题重做 1 题」
       （否则同一道题连做三遍，孩子背答案）。当前 10 + 7。 */
    const n3 = (wt.match(/专项 3 题/g) || []).length;
    const nRedo = (wt.match(/原题重做 1 题/g) || []).length;
    ok(n3 + nRedo === 17, '小测错题模块页题型按钮总数不是 17：专项 ' + n3 + ' + 重做 ' + nRedo);
    const staticQuiz = wm.kinds.filter((k) => ctx.MT.kindPool('quiz', k.id) === 1).length;
    ok(nRedo === staticQuiz, '静态原题卡应全部显示「原题重做 1 题」：' + nRedo + ' ≠ ' + staticQuiz);
    ok(n3 === 17 - staticQuiz, '有变式的卡才给「专项 3 题」：' + n3 + ' ≠ ' + (17 - staticQuiz));

    /* 出题 + 判分：mod/kind 必须对得上（否则专项统计与错题归集会串） */
    wm.kinds.forEach((k) => {
      const kq = ctx.MT.gen('quiz', k.id, 12345);
      ok(kq.mod === 'quiz' && kq.kind === k.id, '小测错题出题 mod/kind 不对：' + k.id + ' → ' + kq.mod + '/' + kq.kind);
      ok(ctx.MT.judge(kq, kq.fields.map((f) => f.ans)).ok, '小测错题正确答案被判错：' + k.id);
      ok(!!kq.learn && kq.learn.kp === k.learn.kp, '小测错题出题没带 learn：' + k.id);
    });

    /* 基础快练不许再混进大题第一步（保持「一条定义一次就对」的定位） */
    const dm = ctx.MT.moduleById('drill');
    ['relatecircle', 'archcircle', 'isopoint', 'rangeopen', 'equiarc', 'paralleldist', 'constrcenter', 'path'].forEach((id) => {
      ok(!dm.kinds.some((k) => k.id === id), '大题得分点还没从基础快练移出：' + id);
    });
    ok(dm.kinds.some((k) => k.id === 'missingconst'), '基础快练漏了缺常数项（提公因式）');

    /* 每题都要有「卷面第几题」+ 原题裁切图（data URI，离线可用）；11.25 的图走 w13- 前缀，别串到 11.18 的图 */
    ok(!!dataSeg, '内联数据段与外置 题库图片.js 都没有（两周原题裁切图）');
    wm.kinds.forEach((k) => {
      const kq = ctx.MT.gen('quiz', k.id, 2026);
      ok(kq.no && kq.noLabel, '小测错题没标卷面题号：' + k.id);
      ok(kq.fig && kq.fig.need && kq.fig.cap && kq.fig.cap.indexOf('题') >= 0, '小测错题缺原题裁切图或图注：' + k.id);
      ok(/^w13-|^q\d+$/.test(kq.cropKey || ''), '裁切图 key 前缀不对：' + k.id + ' → ' + kq.cropKey);
      const svg = ctx.MT.svgFor(kq);
      ok(svg.indexOf('data:image/webp;base64,') > 0, '裁切图没内联成 data URI：' + k.id);
      /* 只查 base64 之外的部分：base64 里出现 "NaN" 这类子串是正常的，不能整体扫 */
      const shell = svg.replace(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g, 'IMG');
      ok(!/NaN|undefined/.test(shell), '裁切图 SVG 骨架含 NaN/undefined：' + k.id);
    });
    /* 11.25 的题读 w13 命名空间；11.18 的题还读旧的 q* 命名空间 */
    const q25 = ctx.MT.gen('quiz', 'b11', 2026);
    ok(q25.cropKey === 'w13-q11', '11.25 第 11 题的裁切图 key 不是 w13-q11：' + q25.cropKey);
    const q18 = ctx.MT.gen('quiz', 'bsec', 2026);
    ok(q18.cropKey === 'q10', '11.18 第 10 题的裁切图 key 不是 q10：' + q18.cropKey);
    ok(ctx.MT.cropFig({ key: 'w13-q3' }).svg.indexOf('data:image/webp') > 0,
      'cropFig 不能按 w13- 前缀重建 11.25 的裁切图（回炉时会没图）');

    /* 练习页：「不会」按钮要点得开，展开的是考点 + 分步解法 + 公式模型，并记为看过详解 */
    M.startSession('quiz', 'b3', 1);
    const bq = M.S.q;
    ok(!!bq.learn, '小测错题出题没带 learn（不会面板会空）');
    ok(textOf(app).includes('不会，看详解'), '练习页没有「不会，看详解」按钮');
    const dkBtn = findBtn('不会，看详解');
    ok(!!dkBtn, '练习页找不到「不会，看详解」按钮');
    if (dkBtn) (dkBtn._ls.click || []).forEach((fn) => fn.call(dkBtn, { currentTarget: dkBtn }));
    const dt = textOf(app);
    ok(dt.includes('考点：'), '点「不会」后没显示考点');
    ok(dt.includes('这次错在哪'), '点「不会」后没显示错因');
    ok(dt.includes('正确解法'), '点「不会」后没显示分步解法');
    ok(dt.includes('最容易翻车的地方'), '点「不会」后没显示易错步骤');
    ok(dt.includes('公式 / 模型与使用条件'), '点「不会」后没显示公式模型');
    ok(M.S.hint === true, '点「不会」没记为看过详解（回炉会误算有效答对）');
    /* 看懂后照样能提交：按钮不锁答题 */
    ok(!!byId['in1_n'] || !!byId['in0_0_n'], '点「不会」后输入框消失了（应还能自己写一遍）');

    /* 错题本不存裁切图（base64 会撑大 localStorage）：只存 cropKey/noLabel，回炉时按 key 重建 */
    M.startSession('quiz', 'b12', 1);
    const wq = M.S.q;
    ok(wq.cropKey === 'w13-q12', '小测错题出题没带 cropKey：' + wq.cropKey);
    if (wq.fields[0].type === 'choice') M.S.choice[0] = (wq.fields[0].ans + 1) % wq.fields[0].options.length;
    fill('in1_n', 999); fill('in2_n', 999); fill('in3_n', 999);
    M.submit();
    const wRec = Object.keys(M.db().wrong).map((k) => M.db().wrong[k]).filter((w) => w.cropKey === 'w13-q12').pop();
    ok(!!wRec, '小测错题答错后没进错题本');
    ok(!!wRec && !wRec.fig, '错题本存了整张裁切图（base64 会撑大 localStorage）');
    ok(!!wRec && wRec.noLabel === '11.25 第 12 题', '错题条目丢了卷面题号：' + (wRec && wRec.noLabel));
  }
}

/* 7b. 题设图与详解在「回炉」时不能丢（2026-11-28 code-review 修复）
   - 原题截图 = cropKey 重建；变式网格图 fig2 是题设图，随快照存（小 SVG，不含 base64）
   - learn 不进快照，回炉时按 MT.learnOf(mod, kind) 反查，否则「不会」面板只剩 tip */
{
  ok(typeof ctx.MT.learnOf === 'function', 'core 没导出 MT.learnOf（回炉详解会退化成只有 tip）');
  ok(!!ctx.MT.learnOf('quiz', 'b10'), 'MT.learnOf 取不到 quiz.b10 的详解');
  ok(!ctx.MT.learnOf('quiz', 'no-such-kind'), 'MT.learnOf 对未知题型应返回 null');

  M.startSession('quiz', 'b10', 1);
  const gq = M.S.q;
  ok(!!(gq.fig && gq.fig.need === 1), 'b10 的卷面原题不是题设图（need 应为 1）');
  ok(!!(gq.fig2 && gq.fig2.svg && gq.fig2.need === 1), 'b10 没有变式网格题设图（fig2）');
  const beforeTxt = textOf(app);
  ok(beforeTxt.includes('卷面原题'), '答题前没显示卷面原题截图');
  ok(beforeTxt.includes('变式网格'), '答题前没显示变式网格图');

  /* 答错 → 进错题本：大图只存 key，变式图存 SVG */
  fill('in0_n', 999);
  M.submit();
  const gRec = Object.keys(M.db().wrong).map((k) => M.db().wrong[k]).filter((w) => w.kind === 'b10').pop();
  ok(!!gRec, 'b10 答错后没进错题本');
  ok(!!gRec && !!(gRec.fig2 && gRec.fig2.svg), '回炉快照丢了变式图 fig2（回炉时题设图会消失）');
  ok(!!gRec && !gRec.fig, '回炉快照又存了大图（应只存 cropKey）');

  /* 把快照当题渲染（模拟回炉）：详解靠 learnOf 反查，变式图仍在 */
  M.S.q = gRec;
  M.S.sess = { mod: 'quiz', kind: 'b10', total: 1, done: 0, right: 0, t0: Date.now() };
  M.S.answered = false; M.S.choice = {}; M.S.dontKnow = true; M.S.hint = true;
  M.S.view = 'practice';
  M.render();
  const redoTxt = textOf(app);
  ok(redoTxt.includes('不会就先看这一页'), '回炉点「不会」没有详解面板（learn 丢了）');
  ok(redoTxt.includes('公式 / 模型与使用条件'), '回炉详解里没有公式/模型段（learn 丢了）');
  ok(redoTxt.includes('变式网格'), '回炉练习页没显示变式网格图');
  M.S.dontKnow = false; M.S.hint = false;
}

/* ---------- 知识覆盖面 + 专练没做过的题（2026-11-23） ---------- */
{
  M.db().recs.length = 0;
  M.startSession('drill', 'symshape', 1);   /* 对称图形判断：固定 3 道、单选 */
  const q1 = M.S.q;
  ok(q1.fields[0].type === 'choice', '对称图形判断第一空不是单选');
  M.S.choice[0] = q1.fields[0].ans;
  M.submit();
  ok(M.S.res && M.S.res.ok, '对称图形判断正确解被判错');
  const rec = M.db().recs[M.db().recs.length - 1];
  ok(!!rec.sig, '记录里没有题目指纹 sig');
  ok(rec.sig === ctx.MT.sigOf(q1), '记录里的 sig 与 MT.sigOf 不一致');
  ok(!!rec.skel && rec.skel === ctx.MT.skelOf(q1), '记录里的 skel（情境指纹）与 MT.skelOf 不一致');

  /* 覆盖率分母是「情境数」，不是题干数：同一句话换数字做第 2 遍不该涨 */
  const c1 = M.cover('drill', 'symshape');
  ok(c1.pool === ctx.MT.kindSkel('drill', 'symshape'), 'drill.symshape 情境数应为 kindSkel，实际 ' + c1.pool);
  ok(c1.done === 1 && c1.open === c1.pool - 1, '做完 1 道应 1/' + c1.pool + '，实际 ' + c1.done + '/' + c1.pool);

  /* 模块页：题型卡与模块头都要有情境覆盖 */
  M.go('drill');
  const pageTxt = textOf(app);
  ok(/情境 1\/\d+/.test(pageTxt), '题型卡没显示「情境 1/b」');
  ok(/情境覆盖 1\/\d+/.test(pageTxt), '模块头没显示「情境覆盖 a/b」');
  ok(/练没见过的情境 /.test(pageTxt), '题型卡没显示「练没见过的情境 N」');

  /* 专练未覆盖：出的必须是没见过情境 */
  M.startNocover('drill', 'symshape');
  ok(M.S.view === 'practice', '专练未覆盖没进入练习（view=' + M.S.view + '）');
  const q2 = M.S.q;
  ok(q2 && ctx.MT.skelOf(q2) !== ctx.MT.skelOf(q1), '专练未覆盖又出了刚见过的情境');
  M.S.choice[0] = q2.fields[0].ans;
  M.submit();
  ok(M.cover('drill', 'symshape').done === 2, '见过两个情境后覆盖数应为 2');

  /* 大池：只剩 1 个情境时，30 次「练未覆盖」必须每次都抽到它。
     旧实现按题干随机试 400 个 seed 去撞，circangle（244 条题干 / 4 个情境）
     剩 1 个情境时约 1/5 撞空 → 被判成「做完了」。 */
  const bigAll = ctx.MT.enumerateKind('drill', 'circangle');
  ok(bigAll.length >= 100, 'drill.circangle 只枚举到 ' + bigAll.length + ' 道，测试前提不成立');
  const bySkel = new Map();
  bigAll.forEach((it) => { if (!bySkel.has(it.skel)) bySkel.set(it.skel, it); });
  const groups = Array.from(bySkel.values());
  ok(groups.length >= 2, 'drill.circangle 只有 ' + groups.length + ' 个情境，测试前提不成立');
  const bigLast = groups[groups.length - 1];
  groups.slice(0, groups.length - 1).forEach((it) => {
    M.db().recs.push({ ts: Date.now(), mod: 'drill', kind: 'circangle', kn: '圆周角', ok: true, got: 1, total: 1,
      sec: 20, hint: false, mode: 'new', qid: 'drill.circangle', sig: it.key, skel: it.skel });
  });
  const cBig = M.cover('drill', 'circangle');
  ok(cBig.pool === groups.length, '覆盖率分母 ' + cBig.pool + ' ≠ 实际情境数 ' + groups.length);
  ok(cBig.done === groups.length - 1 && cBig.open === 1,
    '预置 ' + (groups.length - 1) + ' 个情境后应只剩 1 个，实际 ' + cBig.done + '/' + cBig.pool);
  for (let i = 0; i < 30; i++) {
    M.startNocover('drill', 'circangle');
    ok(M.S.view === 'practice', '第 ' + (i + 1) + ' 次「练未覆盖」被判成做完了（其实还剩 1 个情境）');
    ok(ctx.MT.skelOf(M.S.q) === bigLast.skel, '只剩 1 个情境却抽到了别的');
  }

  /* 今日任务第 1 题让给未覆盖（2026-11-23）：同题型换情境，题量与配比不动；
     同一天两次必须还是同一道（起点用日期种子，「一天一套」不破）。
     写解析式的顶点式标的是「数字随机、无固定情境」（SKELS -1），按口径不参与。 */
  const fAll = ctx.MT.enumerateKind('drill', 'factor');
  const fSkel = new Map();
  fAll.forEach((it) => { if (!fSkel.has(it.skel)) fSkel.set(it.skel, it); });
  const fGroups = Array.from(fSkel.values());
  ok(fGroups.length >= 2, 'drill.factor 只有 ' + fGroups.length + ' 个情境，测试前提不成立');
  const recN = M.db().recs.length;
  /* 退回旧实现时，今日热身首题是 dailyQueue 按 seed 固定的那道。要让「首题让给未覆盖」可测，
     剩下的那个未覆盖情境必须 ≠ 今日 q0 的情境；但 q0 随日期种子变（跨零点会换），
     所以不写死「最后一个情境」，而是挑一个不是 q0 的情境当唯一未覆盖项。 */
  const q0 = ctx.MT.dailyQueue('drill', M.plan())[0];
  const q0skel = ctx.MT.skelOf(q0);
  const fLast = fGroups.filter((it) => it.skel !== q0skel).pop();
  ok(!!fLast, 'drill.factor 除今日首题情境外没有别的未覆盖情境，测试前提不成立');
  fGroups.forEach((it) => {
    if (it.skel === fLast.skel) return;
    M.db().recs.push({ ts: Date.now(), mod: 'drill', kind: 'factor', ok: true, mode: 'new',
      qid: 'drill.factor', sig: it.key, skel: it.skel });
  });
  /* 第一次「开始」选定并冻结；记下这道题的 sig 与题面，后面 9 次 + 答题后再开都必须逐字一致 */
  M.startDaily('drill');
  const firstSig = ctx.MT.sigOf(M.S.q);
  const firstPrompt = M.S.q.prompt;
  const firstSkel = ctx.MT.skelOf(M.S.q);
  for (let i = 0; i < 9; i++) {
    M.startDaily('drill');
    ok(M.S.q.kind === 'factor', '第 ' + (i + 1) + ' 次今日热身首题题型被换掉了：' + M.S.q.kind);
    ok(ctx.MT.skelOf(M.S.q) === fLast.skel, '第 ' + (i + 1) + ' 次今日热身首题没用上剩下的那个未覆盖情境');
    ok(ctx.MT.sigOf(M.S.q) === firstSig, '第 ' + (i + 1) + ' 次今日热身首题换成了同情境的另一个数值版本（冻结必须记到具体题目）');
    ok(M.S.sess.queue.length === 6, '首题替换后今日热身题量不是 6 了');
  }
  /* 答完这道首题（该情境变成已覆盖）后再点「开始」：同一天必须还是同一道题、同一段题面。
     只比「没答题连点两次」测不出这条 —— 那时覆盖集没变，怎么实现都一样；
     只比 skel 也测不出 —— 那只能证明情境没变，证明不了数字没变。 */
  M.db().recs.push({ ts: Date.now(), mod: 'drill', kind: 'factor', ok: true, mode: 'new',
    qid: 'drill.factor', sig: 'answered', skel: firstSkel });
  M.startDaily('drill');
  ok(M.S.q.prompt === firstPrompt, '答完首题后再开，同一天的首题换了题面（「一天一套」被破坏）');
  /* 白盒：冻结记录必须存到具体题目（sig）。行为断言被当天的种子掩护 —— 只有当
     环扫先命中的变体恰好不是 list 第一条时，只记 skel 的实现才会换题面，平时测不出；
     记 sig 是确定性正确的，这里直接查。 */
  const fsMemo = M.db().meta.firstSeen || {};
  const fsKey = Object.keys(fsMemo).filter((k) => /\|drill\|factor\|0$/.test(k))[0];
  ok(fsKey && fsMemo[fsKey] && fsMemo[fsKey].sig === firstSig,
    '冻结记录里没有存题目指纹 sig（只记情境的话，同一天可能换成同情境的另一个数值版本）');
  /* 整卷都让给未覆盖（2026-12-08）：不止第 1 题，同一轮里每一题都换成了没见过的情境，
     而且同一轮内不能有两题撞同一个情境。 */
  ok(Object.keys(fsMemo).length >= 2, '只有第 1 题换了未覆盖情境，其余题还是种子抽的旧情境');
  /* 逐题核对：凡是「有情境表且还有没见过的情境」的题，都必须在这轮里被换过（有冻结记录） */
  {
    const day0 = M.plan().day;
    M.S.sess.queue.forEach((q, i) => {
      if (ctx.MT.kindSkel('drill', q.kind) <= 0) return;
      ok(!!fsMemo[day0 + '|drill|' + q.kind + '|' + i],
        '第 ' + (i + 1) + ' 题（' + q.kind + '）没走「换未覆盖情境」');
    });
  }
  const qSkels = M.S.sess.queue.map((x) => ctx.MT.skelOf(x)).filter((s) => s);
  ok(new Set(qSkels).size === qSkels.length, '同一轮里有两题用了同一个情境');
  M.db().recs.length = recN;
  delete M.db().meta.firstSeen;

  /* 轮次（2026-12-08）：同一个模块做完一轮再点「开始」，题型要按最新覆盖度换一批 ——
     否则一天练两次拿到的是两套一模一样的题，违反「练过就要有新的练习点」。 */
  {
    const db = M.db();
    const recs0 = db.recs.length;
    const firstSet = M.plan().drill.kinds.join(',');
    for (let i = 0; i < 6; i++) db.recs.push({ ts: Date.now(), mod: 'drill', kind: 'factor', ok: true, daily: true });
    ok(M.roundOf('drill') === 1, '做完 6 题后轮次不是 1：' + M.roundOf('drill'));
    const p1 = M.planRound(1, 'drill');
    ok(p1.drill.kinds.join(',') !== firstSet, '第二轮基础快练题型和第 0 轮一模一样：' + p1.drill.kinds.join(','));
    ok(M.plan().drill.kinds.join(',') === firstSet, '第 0 轮题单被第二轮顶掉了（中途退出再进就换题了）');
    /* 第 1 轮做了 2/6：卡片要显示「继续 / 已做 2/6」。全天累计 done=8 ≥ 6，
       直接拿累计值和题量比会误判成「做完」。 */
    for (let i = 0; i < 2; i++) db.recs.push({ ts: Date.now(), mod: 'drill', kind: 'factor', ok: true, daily: true, round: 1 });
    ok(M.roundOf('drill') === 1, '做完 1 轮又做 2 题，轮次不是 1：' + M.roundOf('drill'));
    M.go('today');
    const r1Txt = textOf(app);
    ok(/已做 2\/6/.test(r1Txt), '第 1 轮做了 2/6，卡片没显示「已做 2/6」');
    ok(r1Txt.includes('继续'), '第 1 轮做了 2/6，按钮不是「继续」');
    db.recs.length = recs0;
  }

  /* 部分完成（2026-12-08）：练 4 题就退出，下次只出没做过的那 2 题，不把做过的再放一遍；
     凑满 6 题才进下一轮。 */
  {
    const db = M.db();
    const recs0 = db.recs.length;
    M.startDaily('drill');
    const real = M.S.sess.queue.slice();
    ok(real.length === 6, '整轮题量不是 6：' + real.length);
    real.slice(0, 4).forEach((q) => db.recs.push({
      ts: Date.now(), mod: 'drill', kind: q.kind, ok: true, daily: true, round: 0,
      sig: ctx.MT.sigOf(q), skel: ctx.MT.skelOf(q),
    }));
    ok(M.roundOf('drill') === 0, '练 4 题就被判成下一轮了');
    M.go('today');
    const partTxt = textOf(app);
    ok(partTxt.includes('继续'), '练 4 题后按钮不是「继续」');
    ok(/已做 4\/6/.test(partTxt), '今日卡没显示「已做 4/6」进度');
    M.startDaily('drill');
    ok(M.S.sess.queue.length === 2, '练 4 题后重进不是剩下 2 题，是 ' + M.S.sess.queue.length);
    const done4 = new Set(real.slice(0, 4).map((q) => ctx.MT.sigOf(q)));
    ok(!M.S.sess.queue.some((q) => done4.has(ctx.MT.sigOf(q))), '重进后又把做过的题放回来了');
    ok(M.S.sess.queue.map((q) => ctx.MT.sigOf(q)).join('|') ===
      real.slice(4).map((q) => ctx.MT.sigOf(q)).join('|'), '剩下的 2 题不是本轮没做过的那 2 题');
    db.recs.length = recs0;
  }

  /* 跨轮不误清（2026-12-08）：drill 进到第 1 轮时，不能把 write 第 0 轮的冻结项清掉 ——
     清了的话 write 下次进来会重挑情境，中途退出就不再是「接着做」。 */
  {
    const db = M.db();
    const recs0 = db.recs.length;
    M.startDaily('write');
    const wq = M.S.sess.queue.map((q) => ctx.MT.sigOf(q));
    const firstW = M.S.sess.queue[0];
    db.recs.push({ ts: Date.now(), mod: 'write', kind: firstW.kind, ok: true, daily: true, round: 0,
      sig: ctx.MT.sigOf(firstW), skel: ctx.MT.skelOf(firstW) });
    for (let i = 0; i < 6; i++) db.recs.push({ ts: Date.now(), mod: 'drill', kind: 'factor', ok: true, daily: true });
    M.startDaily('drill');            /* drill 进第 1 轮，day 变成 2026-…#1，触发冻结项清理 */
    ok(Object.keys(db.meta.firstSeen || {}).some((k) => k.split('|')[1] === 'write'),
      'drill 进第 1 轮把 write 的冻结项清掉了');
    M.startDaily('write');
    ok(M.S.sess.queue.map((q) => ctx.MT.sigOf(q)).join('|') === wq.slice(1).join('|'),
      '跨轮后 write 第 0 轮剩下的题变了（冻结项被误清）');
    db.recs.length = recs0;
  }

  /* 报告页有知识覆盖面 */
  M.go('report');
  const repTxt = textOf(app);
  ok(repTxt.includes('知识覆盖面'), '报告页没有「知识覆盖面」');
  ok(/全科 \d+ \/ \d+/.test(repTxt), '报告页没有全科合计');

  /* 报告页错题本「重做本题」：点哪条做哪条（1 题一轮），判分仍走回炉规则。
     未到期的只记练习、不偷跑连对；到期的连对满 2 次照常移出错题本。 */
  {
    const db = M.db(), savedWrong = db.wrong, now = Date.now();
    db.wrong = {};
    const put = (seed, due, streak) => {
      const q = ctx.MT.gen('write', 'vertex', seed);
      const k = q.id + '|' + String(q.prompt).slice(0, 60);
      db.wrong[k] = { id: q.id, qid: 'redo.' + seed, mod: q.mod, kind: q.kind, title: q.title, prompt: q.prompt,
        fields: q.fields, explain: q.explain, tip: q.tip, ts: now - 2000 + seed, due: due,
        n: 1, lvl: 1, okStreak: streak, lastOkAt: 0, lastAt: now - 2000 };
      return { k: k, q: q };
    };
    const older = put(101, now - 1000, 1);    /* 已到期，已连对 1 次 */
    const newer = put(102, now + 3 * 86400e3, 0);  /* 未到期 */
    const btns = () => {
      const out = [];
      (function walk(e) { if (!e || !e.children) return; if (e.tagName === 'button' && textOf(e).trim() === '重做本题') out.push(e); e.children.forEach(walk); })(app);
      return out;
    };
    const answer = () => {
      const f = M.S.q.fields;
      f[0].ans.forEach((v, j) => { byId['in0_' + j + '_n'].value = String(v); });
      byId.in1_n.value = String(f[1].ans);
      M.S.t0 = Date.now() - 20000;   /* 写解析式最短有效用时 10 秒 */
      M.submit();
    };
    M.go('report');
    ok(btns().length === 2, '两条错题应各有 1 个「重做本题」，实际 ' + btns().length);
    /* 报告按 ts 倒序：newer（ts 大）在前 */
    const r0 = btns()[0];
    (r0._ls.click || []).forEach((fn) => fn.call(r0));
    ok(M.S.view === 'practice' && M.S.mode === 'wrong' && M.S.sess.single === true, '「重做本题」没进单题重做');
    ok(M.S.sess.queue.length === 1 && M.S.sess.total === 1, '单题重做不是 1 题一轮');
    ok(M.S.q === db.wrong[newer.k], '「重做本题」打开的不是点中的那道题');
    ok(M.S.early === true, '未到期的单题重做没标 early');
    answer();
    ok(M.S.res.ok, '单题重做填对却判错');
    ok(db.wrong[newer.k] && db.wrong[newer.k].okStreak === 0, '未到期重做答对偷加了连对');
    M.next();
    ok(M.S.view === 'summary' && textOf(app).includes('回报告'), '单题重做答完没有「回报告」总结');
    const replay = findBtn('再来一轮');
    (replay._ls.click || []).forEach((fn) => fn.call(replay));
    ok(M.S.q === db.wrong[newer.k] && M.S.sess.queue.length === 1, '总结「再来一轮」没重放同一道题');

    M.go('report');
    const r1 = btns()[1];
    (r1._ls.click || []).forEach((fn) => fn.call(r1));
    ok(M.S.q === db.wrong[older.k] && M.S.early === false, '到期题的单题重做没取到那道题 / 被误标 early');
    answer();
    ok(!db.wrong[older.k], '到期题连对第 2 次答对后没移出错题本');
    db.wrong = savedWrong;
  }

  /* 模块头「练没练过的题型」按题型口径（2026-11-23）：
     复现截图场景——写解析式只有顶点式 8 条无 skel 老记录，应报 7 个未练题型；
     情境口径的题型卡按钮仍只在拱桥建模出现，顶点式卡要把 legacy 显示出来。 */
  const wrecs = M.db().recs;
  for (let i = wrecs.length - 1; i >= 0; i--) if (wrecs[i].mod === 'write') wrecs.splice(i, 1);
  for (let i = 0; i < 8; i++) wrecs.push({ ts: Date.now() + i, mod: 'write', kind: 'vertex', kn: '顶点式求 a',
    ok: true, got: 1, total: 1, sec: 10, hint: false, mode: 'new' });
  M.go('write');
  const wTxt = textOf(app);
  ok(/练没练过的题型（7）/.test(wTxt), '模块头未练题型数应为 7，实际 ' + ((wTxt.match(/练没练过的题型（\d+）/) || ['无'])[0]));
  ok(!/练未覆盖的题/.test(wTxt), '模块头还留着旧的「练未覆盖的题」文案');
  ok(!/练未覆盖 /.test(wTxt), '题型卡还留着旧的「练未覆盖 N」文案');
  ok(/练过 8 题/.test(wTxt), '顶点式卡没显示练过 8 题');
  ok(/暂无情境记录/.test(wTxt) && /老记录无情境指纹未计/.test(wTxt), '顶点式卡没显示老记录未计入的提示');
  ok(/练没见过的情境 1/.test(wTxt), '拱桥建模应有且只有 1 个未见过情境');
  M.startFreshKinds('write');
  ok(M.S.view === 'practice' && M.S.sess.queue.length === 7, '未练题型按钮应出 7 题');
  ok(M.S.sess.queue.every((q) => q.kind !== 'vertex'), '未练题型按钮混进了练过的 vertex');
  ok(new Set(M.S.sess.queue.map((q) => q.kind)).size === 7, '未练题型应每个题型各 1 题');
}

/* need:1 的题设图（《题图显示规范》：题干文字没写全的，答题前就见图）。
   2026-12-07 新增两个 need:1 题型（twoans 两解、diam45），按规范「新增题设图时把
   该断言的覆盖范围一起扩掉」把冒烟扩到这里 —— 否则「图被拖到答后才出现」只在 entry 几何题上被抓到。 */
for (const [nmod, nkind] of [['drill', 'twoans'], ['drill', 'diam45']]) {
  M.startSession(nmod, nkind, 1);
  const nq = M.S.q;
  ok(nq.kind === nkind, nmod + '.' + nkind + ' 专项没出这道题，是 ' + nq.kind);
  ok(!!(nq.fig && nq.fig.need === 1), nkind + ' 的题设图没写 need:1（题干文字不足，答题前应见图）');
  ok(!!(nq.fig && nq.fig.layers && nq.fig.layers.length > 1), nkind + ' 没挂 fig.layers，走不了 C 档');
  ok(textOf(app).includes(nq.fig.cap || '题图（答题时看这张）'),
    nkind + ' 答题前没显示题图（图被拖到答后才出现）');
  ok(!/NaN|undefined/.test(String(ctx.MT.svgFor({ fig: nq.fig }))), nkind + ' 的题设图含 NaN/undefined');
}

/* ---------- 讲题：答错后一步一停（2026-12-07 第 1 期） ----------
   底线是「任何题答错都不再一次全倒」；bowarea 是 C 档样板（图跟着步骤走）。 */
{
  /* 底线：drill.eqdef 答错后进 B1（阅读步，出现「懂了，下一段」） */
  M.startSession('drill', 'eqdef', 1);
  const eq = M.S.q;
  ok(eq.kind === 'eqdef', '专项没出 eqdef，是 ' + eq.kind);
  M.S.choice[0] = (eq.fields[0].ans + 1) % eq.fields[0].options.length;   // 故意选错
  M.submit();
  ok(M.S.res.ok === false, 'eqdef 故意选错竟然判对');
  ok(!!M.S.walk && M.S.walk.kind === 'B1', 'eqdef 答错没进 B1 讲题，实际 ' + (M.S.walk ? M.S.walk.kind : 'null'));
  ok(M.S.walk && M.S.walk.steps.length >= 2, 'eqdef 的 B1 步骤不足 2 段（explain 只有 1 行？）');
  let wtxt = textOf(app);
  ok(/懂了，下一段/.test(wtxt), 'eqdef 讲题里没有「懂了，下一段」按钮');
  ok(!/正确答案/.test(wtxt), 'eqdef 讲题首屏漏出了「正确答案」');
  ok(!textOf(app).includes(eq.explain[0]), 'eqdef 讲题首屏漏出了 explain 第一行');
  ok(!byId.fx0, '讲题期间订正区没被藏住（fx0 还在）');
  /* 走完两段 */
  walkNext(); walkNext();
  ok(M.S.walk && M.S.walk.done === true, 'eqdef 走完两步后 S.walk.done 不是 true');
  wtxt = allText(app);
  ok(/正确答案/.test(wtxt), 'eqdef 走完后没出现「正确答案」');
  const lastRec = M.db().recs[M.db().recs.length - 1];
  ok(lastRec.walk === 1 && lastRec.walkStep === 2 && lastRec.walkTotal === 2,
    'eqdef 走完后记录不是 walk=1/walkStep=2/walkTotal=2，实际 ' + lastRec.walk + '/' + lastRec.walkStep + '/' + lastRec.walkTotal);
  ok(lastRec.hint === true, '走过讲题没把 hint 置 true');
}

/* C 档样板（bowarea）：fig.layers + train.geo.js + svgFor 的 step 参数（第 1 期切片 2）。
   验收要求见 docs/plans/闪练卡交互式讲题-开发规范-2026-12-07.md 第七节 smoke-ui 断言。

   注意：讲题面板与题目本身都在 app 里，题目自己的选择空也是 A–D 按钮，
   所以断言必须先定位讲题面板（含 .rail 的那个 box），不能全树找按钮。 */
function walkBox() {
  let found = null;
  const walk = (e, parent) => {
    if (!e || found) return;
    if (String(e.className || '').indexOf('rail') >= 0) { found = parent; return; }
    for (const c of e.children || []) walk(c, e);
  };
  walk(app, null);
  return found;
}
/* 讲题面板里那张图的 SVG（figbox 的 innerHTML） */
function walkFigSvg() {
  const box = walkBox();
  if (!box) return '';
  let svg = '';
  const walk = (e) => {
    if (!e) return;
    if (String(e.className || '').indexOf('figbox') >= 0) svg += String(e.innerHTML || '');
    for (const c of e.children || []) walk(c);
  };
  walk(box);
  return svg;
}
/* 在讲题面板内选第 n 个选项（0 起） */
function pickWalkOpt(n) {
  const box = walkBox();
  if (!box) return false;
  const opts = [];
  const walk = (e) => {
    if (!e) return;
    if (e.tagName === 'button' && /^([A-D])\. /.test(textOf(e))) opts.push(e);
    for (const c of e.children || []) walk(c);
  };
  walk(box);
  const b = opts[n];
  if (!b) return false;
  (b._ls.click || []).forEach((fn) => fn.call(b));
  return true;
}
/* explain 行走 fracify()：90/360 会被改写成 <span class="frac"><i>90</i><i>360</i></span>，
   原文串在 DOM 里根本不存在。所以断言要比对「渲染后的样子」，否则要么永远红、
   要么（比对前缀）被讲题提示里的同形文字骗过 —— 讲题第 1 步的 hint 就有「扇形面积 = n/360 × πr²」。 */
const fracifyLike = (s) => String(s).replace(/([−-]?)(\d+)\s*\/\s*([−-]?)(\d+)/g,
  (m, sa, a, sb, b) => '<span class="frac"><i>' + ((sa === '-' || sa === '−') !== (sb === '-' || sb === '−') ? '−' : '') + a + '</i><i>' + b + '</i></span>');
{
  M.startSession('drill', 'bowarea', 1);
  const bq = M.S.q;
  ok(bq.kind === 'bowarea', '专项没出 bowarea，是 ' + bq.kind);
  ok(!!(bq.fig && bq.fig.layers && bq.fig.layers.length === 4), 'bowarea 没有 4 层 fig.layers（底图 + 3 步）');
  ok(!!bq.probe, 'bowarea 的题目没有 probe');
  ok(!(bq.fig && bq.fig.probe), 'probe 不该挂进 fig（错题快照会把整份 fig 写进 localStorage）');
  ok(!(bq.fig && bq.fig.need), 'bowarea 的 fig 不该写 need（题干已写全，图只在讲题里出现）');
  const ex0 = fracifyLike(bq.explain[0]);   /* explain 第一行渲染后的样子 */
  /* 三个空全填错：两个 num + 一个 choice */
  fill('in0_n', Number(bq.fields[0].ans) + 1);
  fill('in1_n', Number(bq.fields[1].ans) + 1);
  M.S.choice[2] = (bq.fields[2].ans + 1) % bq.fields[2].options.length;
  M.submit();
  ok(M.S.res.ok === false, 'bowarea 故意填错竟然判对');
  ok(!!M.S.walk && M.S.walk.kind === 'C', 'bowarea 答错没进 C 档讲题，实际 ' + (M.S.walk ? M.S.walk.kind : 'null'));
  ok(M.S.walk && M.S.walk.steps.length === 3, 'bowarea 的 C 档应是 3 步，实际 ' + (M.S.walk ? M.S.walk.steps.length : 'null'));

  /* 首屏：不能露出正确答案，也不能露出 explain 第一行；订正区要藏住 */
  const first = allText(app);
  ok(!/正确答案/.test(first), 'bowarea 讲题首屏漏出了「正确答案」');
  ok(!first.includes(ex0), 'bowarea 讲题首屏漏出了 explain 第一行');
  ok(!byId.fx0, 'bowarea 讲题期间订正区没被藏住（fx0 还在）');
  /* 讲题时图总显示；图上只画到当前步，不能提前画出后面的层（只看 SVG，不看导轨文字） */
  const svg1 = walkFigSvg();
  ok(/<svg/.test(svg1), 'bowarea 讲题首屏没有画图（C 档必须带图）');
  ok(/扇形/.test(svg1), 'bowarea 第 1 步的图上没画扇形层');
  ok(!/弓形/.test(svg1), 'bowarea 第 1 步的图上就画出了弓形层（提前给答案）');
  ok(!/△OAB/.test(svg1), 'bowarea 第 1 步的图上就画出了三角形层（提前给答案）');
  ok(M.S.walk && M.S.walk.steps[0].opts.length === 3, 'bowarea 第 1 步不是 3 个选项');

  /* 走完 3 步：每步先选一个再下一步 */
  ok(pickWalkOpt(0), 'bowarea 第 1 步没有可选的选项');
  walkNext();
  ok(M.S.walk && M.S.walk.i === 1, 'bowarea 走完第 1 步后 i 不是 1，实际 ' + (M.S.walk ? M.S.walk.i : 'null'));
  const svg2 = walkFigSvg();
  ok(/△OAB/.test(svg2), 'bowarea 第 2 步的图上没画三角形层');
  ok(/opacity="0.16"/.test(svg2), 'bowarea 第 2 步没把第 1 层压暗');
  /* 底图永远满不透明：压暗的只能是「之前走过的讲题层」，第 2 步只压 1 层 */
  ok((svg2.match(/<g opacity="0\.16">/g) || []).length === 1, 'bowarea 第 2 步压暗层数不是 1（底图不该被压暗）');
  ok(!/弓形/.test(svg2), 'bowarea 第 2 步的图上就画出了弓形层（提前给答案）');
  ok(pickWalkOpt(0), 'bowarea 第 2 步没有可选的选项');
  walkNext();
  ok(M.S.walk && M.S.walk.i === 2, 'bowarea 走完第 2 步后 i 不是 2，实际 ' + (M.S.walk ? M.S.walk.i : 'null'));
  const svg3 = walkFigSvg();
  ok(/弓形/.test(svg3), 'bowarea 第 3 步的图上没画弓形层');
  ok((svg3.match(/<g opacity="0\.16">/g) || []).length === 2, 'bowarea 第 3 步压暗层数不是 2（底图不该被压暗）');
  ok(pickWalkOpt(0), 'bowarea 第 3 步没有可选的选项');
  walkNext();
  ok(M.S.walk && M.S.walk.done === true, 'bowarea 走完 3 步后 S.walk.done 不是 true');

  /* 走完才出现正确答案与完整解析 */
  const after = allText(app);
  ok(/正确答案/.test(after), 'bowarea 走完后没出现「正确答案」');
  ok(after.includes(ex0), 'bowarea 走完后没出现 explain 第一行');
  /* 走完后的 fb 不再重复画「图象验证」（硬规则 7） */
  ok(!/图象验证/.test(after), 'bowarea 走完后 fb 又画了一遍「图象验证」（讲题里已看过整张图）');

  const bRec = M.db().recs[M.db().recs.length - 1];
  ok(bRec.walk === 1 && bRec.walkStep === 3 && bRec.walkTotal === 3,
    'bowarea 走完后记录不是 walk=1/walkStep=3/walkTotal=3，实际 ' + bRec.walk + '/' + bRec.walkStep + '/' + bRec.walkTotal);
  ok(bRec.hint === true, 'bowarea 走过讲题没把 hint 置 true');
}

/* 报告页「讲题效果」：规范 5.5 的 3 天后回炉要「走 vs 没走」两组对照，
   只报走过的那组就把指标退化成绝对答对率（看不出讲题有没有用）。 */
{
  M.go('report');
  const rtxt = textOf(app);
  ok(/讲题效果/.test(rtxt), '报告页没有「讲题效果」这一块');
  ok(/3 天后回炉答对（走 \/ 没走）/.test(rtxt), '讲题效果表头没分「走 / 没走」两组');
  ok(/走 (\d+\/\d+|—)/.test(rtxt) && /没走 (\d+\/\d+|—)/.test(rtxt),
    '3 天后回炉那列没有按「走 / 没走」两组给数（无样本时该显示「—」）');
}

/* ---------- 第 2 期 6 个 C 档样板：与 bowarea 同一套底线断言，逐个题型跑 ----------
   sector / arclen 有「反求」变式主动不挂图（底图必须画出被问的那个角 = 提前给答案），
   所以先重开几次直到抽到挂图的题。 */
/* byId 是全局累积、从不清空的 map：上一个题型走完订正区留下的 fx0 会一直在。
   断言「订正区被藏住」必须查**当前这棵树**里有没有 fx 前缀的 id。 */
function liveIds(e, out) {
  out = out || {};
  if (!e) return out;
  if (e.id) out[e.id] = 1;
  for (const c of e.children || []) liveIds(c, out);
  return out;
}
/* 档位标识（2026-12-07）：一个字的「图」，颜色分档。byId 是全局累积的，必须查当前树。 */
function badges(root, cls) {
  const out = [];
  (function w(e) {
    if (!e) return;
    if (String(e._cls || '').includes(cls)) out.push(e);
    (e.children || []).forEach(w);
  })(root);
  return out;
}
function fillWrong(q) {
  q.fields.forEach((f, i) => {
    if (f.type === 'choice') { M.S.choice[i] = (f.ans + 1) % f.options.length; return; }
    if (f.type === 'set') {
      for (let j = 0; j < f.n; j++) fill('in' + i + '_' + j + '_n', Number(f.ans[j]) + 1);
      return;
    }
    if (f.type === 'expr') return;
    fill('in' + i + '_n', Number(f.ans) + 1);
  });
}
['perpchord', 'diam45', 'twoans', 'arclen', 'sector', 'tanchord'].forEach((kind) => {
  let q = null;
  for (let t = 0; t < 40; t++) {
    M.startSession('drill', kind, 1);
    q = M.S.q;
    if (q && q.fig && q.fig.layers) break;
  }
  ok(q && q.kind === kind, kind + ' 专项没出该题型，是 ' + (q && q.kind));
  ok(!!(q && q.fig && q.fig.layers && q.fig.layers.length >= 2), kind + ' 抽 40 次都没抽到带 fig.layers 的题');
  if (!q || !q.fig || !q.fig.layers) return;
  ok(!!q.probe, kind + ' 的题目没有 probe');
  ok(!(q.fig && q.fig.probe), kind + ' 的 probe 不该挂进 fig（错题快照会把整份 fig 写进 localStorage）');
  const total = q.fig.layers.length - 1;
  const ex0 = fracifyLike(q.explain[0]);

  fillWrong(q);
  M.submit();
  ok(M.S.res.ok === false, kind + ' 故意填错竟然判对');
  ok(!!M.S.walk && M.S.walk.kind === 'C', kind + ' 答错没进 C 档讲题，实际 ' + (M.S.walk ? M.S.walk.kind : 'null'));
  ok(M.S.walk && M.S.walk.steps.length === total, kind + ' 讲题应是 ' + total + ' 步，实际 ' + (M.S.walk && M.S.walk.steps.length));

  /* 首屏：不能露出正确答案与 explain 第一行；订正区要藏住；必须带图 */
  const first = allText(app);
  ok(!/正确答案/.test(first), kind + ' 讲题首屏漏出了「正确答案」');
  ok(!first.includes(ex0), kind + ' 讲题首屏漏出了 explain 第一行');
  ok(!liveIds(app).fx0, kind + ' 讲题期间订正区没被藏住（当前树里还有 fx0）');
  const svg1 = walkFigSvg();
  ok(/<svg/.test(svg1), kind + ' 讲题首屏没有画图（C 档必须带图）');

  /* 逐层走完：每一步都要有选项，图要跟着长出一层并压暗之前的层（底图不参与压暗） */
  let prev = svg1;
  for (let i = 0; i < total; i++) {
    ok(pickWalkOpt(0), kind + ' 第 ' + (i + 1) + ' 步没有可选的选项');
    /* 选项点击只是「揭示」（w.picked + w.revealed），前进要靠主按钮 */
    ok(walkNext(), kind + ' 第 ' + (i + 1) + ' 步没有「下一步」/「看完整解法」按钮');
    if (i < total - 1) {
      const sv = walkFigSvg();
      ok(sv.length > prev.length, kind + ' 第 ' + (i + 2) + ' 步的图没有长出新的一层');
      const dimN = (sv.match(/<g opacity="0\.16">/g) || []).length;
      ok(dimN === i + 1, kind + ' 第 ' + (i + 2) + ' 步压暗层数是 ' + dimN + '，应为 ' + (i + 1) + '（底图不该被压暗）');
      prev = sv;
    }
  }
  ok(M.S.walk && M.S.walk.done === true, kind + ' 走完 ' + total + ' 步后 S.walk.done 不是 true');

  const after = allText(app);
  ok(/正确答案/.test(after), kind + ' 走完后没出现「正确答案」');
  ok(after.includes(ex0), kind + ' 走完后没出现 explain 第一行');
  const rec = M.db().recs[M.db().recs.length - 1];
  ok(rec.walk === 1 && rec.walkStep === total && rec.walkTotal === total,
    kind + ' 走完后记录不是 walk=1/walkStep=' + total + '/walkTotal=' + total
    + '，实际 ' + rec.walk + '/' + rec.walkStep + '/' + rec.walkTotal);
  ok(rec.hint === true, kind + ' 走过讲题没把 hint 置 true');

  /* 讲题回顾（2026-12-07）：走完后留在页面上、默认折叠，展开才列步骤 */
  ok(/讲题回顾/.test(after), kind + ' 走完后没有「讲题回顾」面板');
  ok(/展开回看/.test(after), kind + ' 讲题回顾默认没折叠（应显示「展开回看」）');
  ok(!/第 1 步 · /.test(after), kind + ' 讲题回顾默认就把步骤摊开了');
  ok(badges(app, 'figbadge c').length >= 1, kind + ' C 档题的题头没有「图」标识');
  const rb = findBtn('展开回看');
  ok(!!rb, kind + ' 找不到「展开回看」按钮');
  if (rb) {
    (rb._ls.click || []).forEach((fn) => fn.call(rb));
    const opened = allText(app);
    ok(/第 1 步 · /.test(opened), kind + ' 展开讲题回顾后没有步骤');
    ok(opened.includes('第 ' + total + ' 步 · '), kind + ' 展开讲题回顾后缺最后一步');
    /* 回顾里的图是讲题图：展开后每步都有 figbox，且最后一步的图含全部层 */
    let figs = 0;
    const cnt = (e) => { if (!e) return; if (String(e.className || '').indexOf('figbox') >= 0) figs++; for (const c of e.children || []) cnt(c); };
    cnt(app);
    ok(figs >= total, kind + ' 讲题回顾里每步的图不全：' + figs + ' 个 figbox，应 ≥ ' + total);
    ok(/收起/.test(opened), kind + ' 展开后没有「收起」按钮');
    const cb = findBtn('收起');
    if (cb) {
      (cb._ls.click || []).forEach((fn) => fn.call(cb));
      ok(!/第 1 步 · /.test(allText(app)), kind + ' 收起后步骤还在');
    }
  }
});

/* 跳过也算走过：先点跳过再抄答案，不能被当成干净作答 */
{
  M.startSession('drill', 'eqdef', 1);
  const eq2 = M.S.q;
  M.S.choice[0] = (eq2.fields[0].ans + 1) % eq2.fields[0].options.length;
  M.submit();
  ok(!!M.S.walk, 'eqdef 第二次答错没进讲题');
  ok(skipWalk(), '讲题里没有「跳过讲题，直接订正」按钮');
  const r2 = M.db().recs[M.db().recs.length - 1];
  ok(r2.walk === 1 && r2.hint === true, '点跳过没回写 walk=1 / hint=true');
  ok(r2.walkStep === 1, '点跳过时 walkStep 应为 1（停在第 1 步），实际 ' + r2.walkStep);
  ok(/正确答案/.test(allText(app)), '点跳过后没回到订正区（没有「正确答案」）');
  /* 跳过也留回顾：B1 档的回顾默认折叠，展开后是 explain 拆出来的分段 */
  ok(/讲题回顾/.test(allText(app)), '点跳过后没有「讲题回顾」面板');
  const rb2 = findBtn('展开回看');
  ok(!!rb2, 'B1 档找不到「展开回看」按钮');
  if (rb2) {
    (rb2._ls.click || []).forEach((fn) => fn.call(rb2));
    ok(/第 1 步 · /.test(allText(app)), 'B1 档展开回顾后没有步骤');
  }
}

/* 换题后回顾状态要重置：上一题展开着，下一题不该跟着展开 */
{
  M.startSession('drill', 'eqdef', 1);
  const nq = M.S.q;
  M.S.choice[0] = (nq.fields[0].ans + 1) % nq.fields[0].options.length;
  M.submit();
  ok(M.S.recapOpen === false, '换题后 S.recapOpen 没重置为 false');
}

/* 答对不进讲题 */
{
  M.startSession('drill', 'eqdef', 1);
  const gq = M.S.q;
  M.S.choice[0] = gq.fields[0].ans;
  M.submit();
  ok(M.S.res.ok === true, 'eqdef 选对被判错');
  ok(M.S.walk === null, '答对也进了讲题');
}

/* 今日任务答题页直接加练：最后一题有「加练一轮」，点击进下一轮（跳过 summary）；普通轮不出现 */
{
  const fillRight = (q) => {
    q.fields.forEach((f, i) => {
      if (f.type === 'choice') M.S.choice[i] = f.ans;
      else if (f.type === 'set') (f.ans || []).forEach((v, j) => fill('in' + i + '_' + j + '_n', v));
      else if (f.type === 'expr') return;
      else fill('in' + i + '_n', f.ans);
    });
  };
  M.go('today');
  M.startDaily('drill');
  const beforeRound = M.roundOf('drill');
  const dTotal = M.S.sess.total;
  for (let i = 0; i < dTotal; i++) {
    fillRight(M.S.q);
    M.submit();
    ok(M.S.res && M.S.res.ok, '数学加练断言：答对却被判错 ' + (M.S.q.kind || '?'));
    if (i < dTotal - 1) M.next();
  }
  const add = findBtn('加练一轮');
  ok(!!add, '数学今日任务最后一题没有「加练一轮」按钮');
  if (add) (add._ls.click || []).forEach((fn) => fn.call(add));
  ok(M.S.view === 'practice' && M.S.sess.daily === true, '数学加练没进下一轮今日题单');
  ok(M.roundOf('drill') > beforeRound, '数学加练后轮次没递增：' + beforeRound + ' → ' + M.roundOf('drill'));
  M.startSession('drill', 'eqdef', 1);
  fillRight(M.S.q); M.submit();
  ok(!findBtn('加练一轮'), '数学普通轮错误出现「加练一轮」');
}

/* 三周冲刺导航深链：#view=drill&kind=eq[&act=example][&n=6]
   用独立上下文重跑 ui，断言开练 / 例题 / 非法 kind 静默落回模块页。 */
function bootWithHash(hash) {
  const s = { hash };
  const c2 = {
    console, document: doc, localStorage, location: s,
    setTimeout: () => 0, alert: () => {}, scrollTo: () => {},
    fetch: () => Promise.reject(new Error('offline smoke')),
    btoa: (v) => Buffer.from(String(v), 'binary').toString('base64'),
    unescape, encodeURIComponent,
  };
  vm.createContext(c2);
  c2.window = c2;
  if (dataSeg) vm.runInContext(dataSeg, c2);
  vm.runInContext(core, c2);
  if (geo) vm.runInContext(geo, c2);
  vm.runInContext(review, c2); vm.runInContext(merge, c2); vm.runInContext(sync, c2);
  vm.runInContext(ui, c2);
  return c2;
}
{
  const d = bootWithHash('#view=drill&kind=eq&n=6');
  ok(d.__mt.S.view === 'practice' && d.__mt.S.sess.kind === 'eq' && d.__mt.S.sess.total === 6,
    '深链 #view=drill&kind=eq&n=6 未直接开练 6 题');
  const e = bootWithHash('#view=drill&kind=eq&act=example');
  ok(e.__mt.S.view === 'practice' && e.__mt.S.example === true && e.__mt.S.sess.kind === 'eq',
    '深链 act=example 未进入例题');
  const bad = bootWithHash('#view=drill&kind=notexist');
  ok(bad.__mt.S.view === 'drill', '非法 kind 应静默落回模块页，实际 ' + bad.__mt.S.view);
  const ex = bootWithHash('#view=entry&kind=entry.15.1');
  ok(ex.__mt.S.view === 'practice' && ex.__mt.S.sess.kind === 'entry.15.1',
    'entry 模块固定得分点深链未开练');
  const wq = ctx.MT.gen('drill', 'diam90', 4242);
  const wk = wq.id + '|' + String(wq.prompt).slice(0, 60), wnow = Date.now();
  store.mathtrain_v1 = JSON.stringify({ v: ctx.MT.VERSION, deviceId: 'smoke', recs: [], days: {}, meta: {},
    wrong: { [wk]: { id: wq.id, qid: wk, mod: wq.mod, kind: wq.kind, title: wq.title,
      prompt: wq.prompt, fields: wq.fields, explain: wq.explain, tip: wq.tip,
      ts: wnow - 9e8, due: wnow - 1000, n: 1, lvl: 1, okStreak: 0, lastOkAt: 0, lastAt: wnow - 9e8 } } });
  const wr = bootWithHash('#view=wrong');
  ok(wr.__mt.S.mode === 'wrong' && wr.__mt.S.sess && wr.__mt.S.sess.mod === 'wrong',
    '#view=wrong 未直达错题回炉');
}

/* 回炉闭环：到期清零才打勾 / 低分题型排队首 / 题型级只回炉本型 / 报告按题型汇总 */
{
  delete store.mathtrain_v1;
  const c3 = bootWithHash('');
  const M3 = c3.__mt, db3 = M3.db(), now = Date.now();
  ['invprop', 'perpchord'].forEach((kind, i) => {
    const q = c3.MT.gen('drill', kind, 9876 + i);
    const k = q.id + '|' + String(q.prompt).slice(0, 60);
    db3.wrong[k] = { id: q.id, qid: k, mod: q.mod, kind: q.kind, title: q.title, prompt: q.prompt,
      fields: q.fields, explain: q.explain, tip: q.tip, ts: now - 9e8, due: now - 1000,
      n: 1, lvl: 1, okStreak: 0, lastOkAt: 0, lastAt: now - 9e8 };
  });
  db3.recs.push(
    { ts: now - 8e8, mod: 'drill', kind: 'invprop', ok: false, got: 0, total: 2 },
    { ts: now - 8e8, mod: 'drill', kind: 'perpchord', ok: true, got: 2, total: 2 }
  );
  M3.go('today');
  ok(textOf(app).includes('到期 2 题 · 清零才打勾'), '到期未清零时今日任务没写「清零才打勾」');
  M3.startWrong();
  ok(M3.S.sess.queue[0].kind === 'invprop', '低分题型没排到到期回炉队首');
  M3.startWrong('drill.perpchord');
  ok(M3.S.sess.queue.length === 1 && M3.S.sess.queue[0].kind === 'perpchord',
    '题型级回炉混入了其它题型');
  M3.go('report');
  ok(textOf(app).includes('按题型汇总'), '报告页没有错题本按题型汇总');
}

if (fails.length) {
  console.error('✗ UI 冒烟失败 ' + fails.length + ' 处：');
  fails.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('✓ UI 冒烟通过（今日渲染 / 题单一致 / expr 判分 / 系数位「−」= −1 / 回炉跳过顺补 / 报告错题单题重做 / 专项 3 题 / 大题前两步分组、配图与专项 / 板块随机覆盖与重来 / 板块随机新题优先与跳过换题 / 没练过的题型跳过 / 小测错题（两周合并、基础/进阶分组、17 题型、learn 详解、11.25 与 11.18 两套裁切图、「不会」按钮展开考点与解法、错题本只存 cropKey）/ 三周冲刺导航深链：开练 / 例题 / 非法 kind 落回 / entry 得分点）/ 回归：expr 顺序、例题提交、空提交、依据漏选拦截、选择草稿不丢、当天题单、配比文案、题干转义、坏记录自愈、选项打散、手绘题图几何自洽）');


