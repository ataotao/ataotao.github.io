(function () {
  'use strict';
  var KEY = 'physTrain_v1';
  var app = document.getElementById('app');
  var tabs = document.getElementById('tabs');

  /* ---------- 存储 ---------- */
  function devId() { return window.__ltSyncUI ? window.__ltSyncUI.deviceId() : undefined; }
  function blankDB() { return { v: PT.VERSION, deviceId: devId(), recs: [], wrong: {}, meta: { created: Date.now() } }; }
  var DB = (function () {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankDB();
      var o = JSON.parse(raw);
      if (!o || o.v !== PT.VERSION) return blankDB();
      if (!o.deviceId && window.__ltSyncUI) o.deviceId = devId();   /* 旧记录补 deviceId */
      o.recs = o.recs || []; o.wrong = o.wrong || {}; o.meta = o.meta || {};
      o.meta.lastRound = o.meta.lastRound || {};   /* 兼容旧记录：没有就不去重 */
      return o;
    } catch (e) { return blankDB(); }
  })();
  if (repairWrongBook(DB.wrong)) save();   /* 旧错题快照补题图（2026-12-20） */
  var SAVE_FAIL = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(DB)); SAVE_FAIL = false; }
    catch (e) { SAVE_FAIL = true; }
  }
  function dayKey(ts) { var t = new Date(ts); return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate(); }
  function today() { return dayKey(Date.now()); }

  /* ---------- 导航快速练习 · 正式做题记录 ----------
     与闪练卡 DB.recs 分开存：这里预留完整的「小测复盘」字段（卷面出处/分组/答题卡原始作答/
     是否看过详解/题型指纹），以后加复盘列表、错题回流、导出都只扩这个数组，不改判分口径。
     每条结构：{ v, ts, quiz, kind, title, group, ref, mine, right, mode, got, total, ok, sec, hint, learnShown, sig }
  */
  var NAV_LOG_KEY = 'physNavQuizLog_v1';
  function navLogs() {
    try {
      var a = JSON.parse(localStorage.getItem(NAV_LOG_KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function navLogAdd(entry) {
    var list = navLogs();
    entry.v = 1; entry.ts = Date.now();
    list.push(entry);
    if (list.length > 500) list = list.slice(list.length - 500);
    try { localStorage.setItem(NAV_LOG_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function navExportLogs() {
    var data = JSON.stringify({ quiz: PT.navQuiz.id, exportedAt: new Date().toISOString(), records: navLogs() }, null, 2);
    var blob = new Blob([data], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '物理-导航快速练习记录-' + today() + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 0);
  }

  /* ---------- 小工具 ---------- */
  function h(tag, attrs) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (k === 'value') e.value = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) {
      var kid = arguments[i];
      if (kid == null || kid === false) continue;
      if (Array.isArray(kid)) {
        kid.forEach(function (x) {
          if (x != null && x !== false) e.appendChild(typeof x === 'string' || typeof x === 'number' ? document.createTextNode(String(x)) : x);
        });
      } else e.appendChild(typeof kid === 'string' || typeof kid === 'number' ? document.createTextNode(String(kid)) : kid);
    }
    return e;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function fmtSec(s) { s = Math.round(s); return s < 60 ? s + ' 秒' : Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒'; }
  function todayRecs() { var t = today(); return DB.recs.filter(function (r) { return dayKey(r.ts) === t; }); }

  /* ---------- 今日题单（按「轮 × 模块」冻结，与数学闪练卡同一套机制，2026-12-08 统一） ----------
     round 0 是「今日任务」卡上那套；同一模块做完一轮再点「再来」进下一轮，
     下一轮用当时的覆盖度重新选题（所以会换一批没练过的题型），各自冻结互不干扰。
     同一天中途退出再进，还是原来那一轮 —— 防的是刷新换题，不是禁止再练一轮。

     为什么冻结粒度是「模块」而不只是「轮」：各模块做完一轮的时刻不同。A 模块先做完第 0 轮时
     冻住的第 1 轮计划，不含 B 模块随后做完第 0 轮的作答；B 若复用这份计划，就会把它刚练过的
     题型再出一遍。按模块各冻一份，每个模块拿到的都是「它自己要开始这一轮那一刻」的覆盖度。 */
  var PLAN_V = 2;   /* 改了 planForDay 的选题口径就 +1，让当天冻结的旧题单作废重算 */
  function dayPlan(round, modId) {
    var d = today();
    round = round || 0;
    if (!DB.meta || typeof DB.meta !== 'object') DB.meta = {};
    var store = DB.meta.dayPlan;
    if (!store || store.day !== d || !store.rounds) store = DB.meta.dayPlan = { day: d, rounds: {} };
    var key = round + '|' + modId;
    var plan = store.rounds[key];
    if (plan && plan.v === PLAN_V) return plan;
    plan = PT.planForDay(round ? d + '#' + round : d, histOf());
    plan.round = round;
    store.rounds[key] = plan;
    save();
    return plan;
  }
  /* 只读预览这一轮的题单：卡片上「这一轮练什么」用它。
     没有冻结过就现算一份**不落盘**的 —— 渲染时不能把下一轮提前冻死，
     否则用户看到卡片之后又练了几题，点「再来」用的还是渲染那一刻的旧计划。
     落盘只在 startDaily 里发生（那一刻才是真的开这一轮）。 */
  function planPreview(round, modId) {
    var store = DB.meta && DB.meta.dayPlan;
    var frozen = store && store.day === today() && store.rounds && store.rounds[round + '|' + modId];
    if (frozen && frozen.v === PLAN_V) return frozen;
    var p = PT.planForDay(round ? today() + '#' + round : today(), histOf());
    p.round = round;
    return p;
  }
  /* 今天某个模块已经做完几轮：题量按这一轮的固定配比算（读数 2 / 作图单日 2）。
     不用 core 的 DAILY_N 当分母：作图判断双日 n=0，用 2 当分母会把 0 题算成做过。 */
  function dailyDone(modId) {
    var done = 0;
    todayRecs().forEach(function (r) { if (r.daily && r.mod === modId) done++; });
    return done;
  }
  function roundOf(modId) {
    var p = planPreview(0, modId)[modId];
    var n = (p && p.n) || 0;
    return n ? Math.floor(dailyDone(modId) / n) : 0;
  }
  /* 历史覆盖：给「今日任务」按覆盖优先选题用。
     done 按「练过多少个不同情境」算（与页面「情境 a/b」同一把尺子，同一情境换数字不涨），
     老记录没有情境指纹就按 1 道算（练过就是练过，不能当没练）。
     last 记最近一次时间戳，覆盖度相同时优先「最久没练」的那一类。 */
  function histOf() {
    var done = {}, last = {}, seen = {};
    DB.recs.forEach(function (r) {
      if (!r || !r.kind) return;
      var k = r.mod + '.' + r.kind;
      if (!seen[k]) seen[k] = {};
      if (r.skel) { if (!seen[k][r.skel]) { seen[k][r.skel] = 1; done[k] = (done[k] || 0) + 1; } }
      else done[k] = (done[k] || 0) + 1;
      if (!last[k] || (r.ts || 0) > last[k]) last[k] = r.ts || 0;
    });
    return { done: done, last: last };
  }
  function figBlock(desc, cap) {
    var svg = PT.svgFor({ fig: desc });
    if (!svg) return null;
    var box = h('div', { class: 'figbefore' });
    if (cap) box.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:2px' }, cap));
    box.appendChild(h('div', { class: 'figbox', html: svg }));
    return box;
  }

  /* ---------- 状态 ---------- */
  var S = {
    view: 'today', sess: null, q: null, res: null, answered: false,
    choice: {}, draw: {}, hint: false, t0: 0, mode: 'new', draft: null, lastVals: null,
    scratch: false, fix: null, example: false, learnShown: false
  };

  /* ---------- 路由 ---------- */
  var VIEWS = {
    today: renderToday, model: renderModule, amount: renderModule, calc: renderModule,
    draw: renderModule, read: renderModule, nav: renderNavModule, wrong: renderWrong, report: renderReport,
    practice: renderPractice, summary: renderSummary
  };
  function go(view) { S.view = view; render(); try { window.scrollTo(0, 0); } catch (e) { } }
  function render() {
    clear(app);
    var fn = VIEWS[S.view] || renderToday;
    fn();
    if (SAVE_FAIL) {
      app.appendChild(h('div', { class: 'fb bad', style: 'margin-top:10px' },
        '⚠ 记录没能存进本机（隐私模式或空间满）：刷新后会丢，请先「报告 → 导出 JSON」。'));
    }
    Array.prototype.forEach.call(tabs.children, function (b) {
      b.classList.toggle('active', b.getAttribute('data-go') === S.view ||
        ((S.view === 'practice' || S.view === 'summary') && S.sess && b.getAttribute('data-go') === S.sess.mod));
    });
  }

  /* ---------- 今日任务卡（约 17 分钟） ---------- */
  /* 顺序：算到底 → 认量 → 认模型 → 读数 → 作图判断（单日）→ 错题回炉（最后一步）。
     题单来自 core 的 planForDay（覆盖优先 + 日期种子冻结），不再现场随机；
     副标题直接列这一轮会做的题型名 —— 取当前轮，做完一轮再回来写的已经是下一轮的题型。 */
  /* 副标题 = 「题量 · 时长 · 这一轮会做的题型名」。题型名直接列出来，
     不再写「覆盖最少 / 热身」这种看完不知道练什么的话。 */
  var TODAY_META = {
    calc: { min: 8 },
    amount: { min: 3 },
    model: { min: 3 },
    read: { min: 3 },
    draw: { min: 3 }
  };
  function renderToday() {
    var tr = todayRecs();
    var tasks_plan = [];
    PT.DAILY_ORDER.forEach(function (modId) {
      var m = PT.moduleById(modId);
      if (!m) return;
      var x = TODAY_META[modId] || { min: 0 };
      var mp = planPreview(roundOf(modId), modId);
      var p = mp[modId] || { n: 0, brief: '' };
      /* 作图判断只在单日加练：双日整卡不出现，别摆一张 0 题的卡让人点 */
      if (!p.n) return;
      tasks_plan.push({
        mod: modId, n: p.n, label: m.name,
        sub: p.n + ' 题 · ' + x.min + ' 分钟' + (p.brief ? ' · ' + p.brief : ''),
        go: modId
      });
    });
    var dueN = window.__ltReview.dueList(DB.wrong).length;
    /* 错题回炉固定最后一步：回炉是复习旧题，不该夹在新题中间 */
    tasks_plan.push({ mod: 'wrong', n: 1, label: '错题回炉', sub: (dueN ? '到期 ' + dueN + ' 题' : '暂无到期') + ' · 3 分钟', go: 'wrong' });

    var done = {};
    tasks_plan.forEach(function (p) { done[p.mod] = p.mod === 'wrong' ? 0 : dailyDone(p.mod); });
    tr.forEach(function (r) { if (r.mode === 'wrong') done.wrong++; });
    var mins = 0;
    tasks_plan.forEach(function (p) { mins += (TODAY_META[p.mod] || {}).min || 3; });

    var tasks = h('div', { class: 'card' });
    tasks.appendChild(h('div', { class: 'row' },
      h('h2', { style: 'margin:0;font-size:18px' }, '今日任务'),
      h('span', { class: 'pill' }, '约 ' + mins + ' 分钟'),
      h('span', { class: 'pill' }, planPreview(0, 'calc').drawDay ? '今天这一套 · 单日加作图' : '今天这一套')
    ));
    tasks.appendChild(h('div', { class: 'small muted', style: 'margin-top:4px' },
      '顺序：' + tasks_plan.map(function (p) { return p.label; }).join(' → ') + '。都做，不用等一个练熟。'));
    tasks.appendChild(h('div', { class: 'small muted', style: 'margin-top:2px' },
      '跳过几天不累计欠账，任务每天重置；同一天打开几次都是同一套（中途退出能接着做，只出没做过的那几题）。'));
    tasks_plan.forEach(function (p, i) {
      /* 进度按「当前这一轮」算：全天累计 done 可能已经跨了几轮，直接跟 n 比会把第 1 轮的 2/4 误判成做完 */
      var cur = p.n ? done[p.mod] % p.n : 0;
      var isDone = done[p.mod] > 0 && cur === 0;
      var started = cur > 0;
      tasks.appendChild(h('div', { class: 'task' + (isDone ? ' done' : '') },
        h('div', { class: 'no' }, isDone ? '✓' : String(i + 1)),
        h('div', { class: 'tt' }, h('b', null, p.label), h('span', null, p.sub),
          started && !isDone ? h('span', { class: 'muted small', style: 'display:block;margin-top:2px' },
            '已做 ' + cur + '/' + p.n + '，还剩 ' + (p.n - cur) + ' 题') : null),
        h('button', {
          class: 'btn btn-sm ' + (isDone ? '' : 'btn-primary'), onclick: function () {
            if (p.go === 'wrong') startWrong(); else startDaily(p.go);
          }
        }, isDone ? '再来' : (started ? '继续' : '开始'))
      ));
    });
    app.appendChild(tasks);

    /* 今日任务的规则：写在页面上，不藏在代码里 */
    app.appendChild(h('div', { class: 'card', style: 'margin-top:12px' },
      h('div', { class: 'small' }, h('b', null, '今日任务的规则')),
      h('ul', { class: 'small muted', style: 'margin:6px 0 0;padding-left:20px' },
        h('li', null, '一轮一套：题目由「日期种子」生成，同一轮打开几次都是同一套；中途退出能接着做，只出没做过的那几题，不会把做过的再放一遍。凑满一轮再点「再来」，会按最新覆盖度重新选题 —— 换一批题型，题目也换成没练过的情境。'),
        h('li', null, '今天的配比：' + planPreview(0, 'calc').note + '。具体练哪些题型，看每张卡片的副标题。'),
        h('li', null, '选题按覆盖度排队：练过的情境少的题型先上（没练过的排最前），练得一样少就选最久没练的；不再按日期轮换 —— 隔一周才练一次，轮换等于每次都在同一批题型里打转。'),
        h('li', null, '读数每天都练 2 题（量程 / 分度值 / 读数）；作图判断只在单日加练 2 题，双日不出这张卡。'),
        h('li', null, '同一套内题干不重复；错题按 1/3/7/14 天档位回炉，到期后连续 2 次答对才算掌握（看提示/秒答不算）；回炉固定排在最后一步。')
      )
    ));

    /* 老师反馈专项入口：画清力臂（认概念 → 判断 → 手绘），今天可单独练这一项 */
    var armCard = h('div', { class: 'card', style: 'margin-top:12px;border-left:4px solid var(--brand)' });
    armCard.appendChild(h('div', { class: 'row' },
      h('h2', { style: 'margin:0;font-size:17px' }, '✏️ 画清力臂 · 专项练'),
      h('span', { class: 'pill' }, '老师反馈')
    ));
    armCard.appendChild(h('div', { class: 'small muted', style: 'margin-top:4px' },
      '按老师要求走一遍：先认「力臂是哪个」→ 两道四选一判断画法 → 两道自己动手画垂线、标直角、把力臂这段距离画清楚。共 5 题。'));
    armCard.appendChild(h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn btn-primary', onclick: startArmFocus }, '开始练（5 题）'),
      h('button', { class: 'btn', onclick: function () { startExample('draw', 'armdraw'); } }, '先看例题'),
      h('button', { class: 'btn btn-ghost', onclick: function () { go('draw'); } }, '更多作图题 →')
    ));
    app.appendChild(armCard);

    app.appendChild(h('div', { class: 'grid', style: 'margin-top:12px' },
      statCard('今日题数', tr.length),
      statCard('今日正确率', tr.length ? pct(tr.filter(function (r) { return r.ok; }).length, tr.length) + '%' : '—'),
      statCard('错题待回炉', window.__ltReview.dueList(DB.wrong).length)
    ));

    var mods = h('div', { class: 'grid', style: 'margin-top:16px' });
    PT.modules.forEach(function (m) {
      var cm = coverOfMod(m);
      var card = h('div', { class: 'module' },
        h('div', { class: 'mh' }, h('span', null, m.icon), h('b', null, m.name)),
        h('div', { class: 'desc' }, m.desc),
        h('div', { class: 'kinds' }, (m.kinds || []).slice(0, 4).map(function (k) { return h('span', { class: 'kind' }, k.name); })),
        (cm.pool ? covLine(cm) : null),
        h('div', { class: 'row', style: 'margin-top:auto' },
          h('button', { class: 'btn btn-primary btn-sm', onclick: function () { startSession(m.id, null, m.id === 'draw' ? 4 : (m.id === 'read' ? 3 : 6)); } }, '开始'),
          h('button', { class: 'btn btn-sm', onclick: function () { startExample(m.id, lastKindOf(m.id)); } }, '看例题')
        )
      );
      mods.appendChild(card);
    });
    app.appendChild(mods);

    app.appendChild(h('div', { class: 'card', style: 'margin-top:16px' },
      h('div', { class: 'small' }, h('b', null, '怎么用')),
      h('ul', { class: 'small muted', style: 'margin:6px 0 0;padding-left:20px' },
        h('li', null, '每道题按「第 1 步 选公式 → 第 2 步 指认量 → 第 3 步 代入算结果」排，逐空判分。'),
        h('li', null, '不会就点「提示」，提示不扣分但会记录。'),
        h('li', null, '数值答错要订正：照着解析把正确答案再填一遍，对了才能下一题。'),
        h('li', null, '直接打字：1428000、1.428e6、1.428×10^6、1.428×10⁶、21%、0.21 都认；单位不用打。'),
        h('li', null, '单位默认不判；有效数字只提示不判错。'),
        h('li', null, '打草稿点「草稿纸」；第一次做某类题先点「例题」。')
      )
    ));
  }
  function statCard(label, val) { return h('div', { class: 'stat' }, h('span', null, label), h('b', null, String(val))); }

  /* ---------- 模块首页 ---------- */
  /* ---------- 导航快速练习（2026-11-27 电路小测）---------- */
  function navQueueStart(kinds, label) {
    var rnd = beginRound('nav');
    var queue = kinds.map(function (k) {
      var q = PT.gen('nav', k.id, (Math.random() * 1e9) | 0);
      recordQuestion(rnd.rec, q, k.id);
      return q;
    });
    S.mode = 'new'; S.example = false; S.back = null; S.learnShown = false;
    S.sess = { mod: 'nav', kind: null, groupLabel: label, total: queue.length, done: 0, right: 0,
      t0: Date.now(), queue: queue, round: rnd.rec };
    S.view = 'practice'; nextQuestion();
  }
  function navScoreCard() {
    var z = PT.navQuiz, sc = z.score;
    var grid = h('div', { class: 'scoregrid' });
    grid.appendChild(h('div', { class: 's' },
      h('b', { style: 'color:' + (sc.got / sc.total >= .6 ? 'var(--ok)' : 'var(--bad)') }, sc.got + ' / ' + sc.total),
      h('span', null, '本次得分 · ' + pct(sc.got, sc.total) + '%')));
    sc.parts.forEach(function (p) {
      grid.appendChild(h('div', { class: 's' }, h('b', null, p.got + ' / ' + p.total), h('span', null, p.name)));
    });
    var tb = h('table', { class: 'tb' },
      h('tr', null, h('th', null, '题号'), h('th', null, '得分'), h('th', null, '答题卡作答'), h('th', null, '正确作答'), h('th', null, '错因 / 说明')));
    z.rows.forEach(function (row) {
      tb.appendChild(h('tr', null,
        h('td', null, row.no + '（' + row.part + '）'),
        h('td', null, row.got + ' / ' + row.max),
        h('td', { class: row.got < row.max ? 'mine' : '' }, row.mine),
        h('td', { class: 'right' }, row.right),
        h('td', { class: 'small muted' }, row.note)));
    });
    return h('div', { class: 'card', style: 'margin-top:12px' },
      h('div', { class: 'row' },
        h('h2', { style: 'margin:0;font-size:17px' }, '本次小测得分 · 只认答题卡'),
        h('span', { class: 'pill' + (sc.got / sc.total >= .6 ? ' ok' : ' bad') }, z.date)),
      h('div', { class: 'small muted', style: 'margin-top:4px' }, z.name + ' · ' + z.who + ' · ' + z.basis),
      grid,
      h('div', { class: 'scorebar' }, h('i', { style: 'width:' + pct(sc.got, sc.total) + '%' })),
      h('div', { class: 'small muted' }, z.rule),
      h('div', { class: 'small', style: 'margin-top:8px' }, '本次答对：' + z.rightList),
      h('details', { class: 'quizdetail' },
        h('summary', null, '展开逐题得分明细（' + z.rows.length + ' 题，含做对的题）'), tb));
  }
  function navRecordsCard() {
    var logs = navLogs().slice(-8).reverse();
    var card = h('div', { class: 'card', style: 'margin-top:16px' },
      h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, '正式做题记录（可持续扩充）'), h('span', { class: 'grow' }),
        h('button', { class: 'btn btn-sm', onclick: navExportLogs }, '导出 JSON')),
      h('p', { class: 'small muted', style: 'margin:6px 0 0' },
        '每次提交单独记录：卷面出处、基础/进阶分组、答题卡原始作答、得分、用时、是否看过详解。本机最多留 500 条，结构固定后可继续加复盘筛选与错题回流。'));
    if (!logs.length) {
      card.appendChild(h('div', { class: 'empty' }, '还没有做题记录，先点上面的「练这道题」或板块练习。'));
      return card;
    }
    var box = h('div', { class: 'records' });
    logs.forEach(function (g) {
      var d = new Date(g.ts);
      box.appendChild(h('div', { class: 'r' },
        h('span', { class: 'pill ' + (g.ok ? 'ok' : 'bad') }, g.ok ? '✓ ' + g.got + '/' + g.total : '✗ ' + g.got + '/' + g.total),
        ' ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' · ',
        h('b', null, g.title || ''),
        h('span', { class: 'small muted' }, ' · ' + (g.group || '') + ' · ' + (g.refLabel || '') + ' · ' + (g.sec || 0) + ' 秒' +
          (g.learnShown ? ' · 看过详解' : '') + (g.hint ? ' · 看过提示' : ''))));
    });
    card.appendChild(box);
    return card;
  }
  function renderNavModule() {
    var m = PT.moduleById('nav');
    var recs = DB.recs.filter(function (r) { return r.mod === 'nav'; });
    var okN = recs.filter(function (r) { return r.ok; }).length;
    var base = m.kinds.filter(function (k) { return k.group.indexOf('基础题') === 0; });
    var adv = m.kinds.filter(function (k) { return k.group.indexOf('进阶题') === 0; });
    app.appendChild(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('h2', { style: 'margin:0;font-size:19px' }, m.icon + ' ' + m.name)),
      h('p', { class: 'muted small', style: 'margin:6px 0 0' }, m.desc),
      h('p', { class: 'small' + (recs.length ? '' : ' muted'), style: 'margin:6px 0 0' },
        recs.length ? '本模块已练 ' + recs.length + ' 题 · 正确率 ' + pct(okN, recs.length) + '%' : '还没开始练（做题记录会留在下面的「正式做题记录」里）'),
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'btn btn-primary', onclick: function () { navQueueStart(base, '基础题'); } }, '基础题 ' + base.length + ' 道 · 练一遍'),
        h('button', { class: 'btn', onclick: function () { navQueueStart(adv, '进阶题'); } }, '进阶题 ' + adv.length + ' 道 · 练一遍'),
        h('button', { class: 'btn', onclick: function () { startSession('nav', null, 6); } }, '全模块混抽 6 题')),
      h('div', { class: 'small muted', style: 'margin-top:8px' },
        '按基础题 / 进阶题分组，点题型卡「练这道题」做变式；「不会 · 看详解」展开原卷错因、分步解法与考点。做题记录只存本机。')));
    app.appendChild(navScoreCard());
    app.appendChild(h('div', { class: 'card', style: 'margin-top:12px' },
      h('div', { class: 'row' }, h('h2', { style: 'margin:0;font-size:16px' }, '这次小测的诊断'), h('span', { class: 'pill' }, '错因归类')),
      (function () {
        var ul = h('ul', { class: 'small', style: 'margin:8px 0 0;padding-left:20px' });
        (m.diag || []).forEach(function (line) { ul.appendChild(h('li', null, line)); });
        return ul;
      })()));
    var groups = [], byGroup = {};
    m.kinds.forEach(function (k) {
      if (!byGroup[k.group]) { byGroup[k.group] = []; groups.push(k.group); }
      byGroup[k.group].push(k);
    });
    groups.forEach(function (g) {
      app.appendChild(h('div', { class: 'gsec' }, h('b', null, g),
        h('span', null, byGroup[g].length + ' 个考点 · 每个考点 1 题起'),
        h('button', { class: 'btn btn-sm', onclick: function () { navQueueStart(byGroup[g], g); } }, '本板块练一遍')));
      var grid = h('div', { class: 'grid' });
      byGroup[g].forEach(function (k) {
        var st = kindStat('nav', k.id);
        grid.appendChild(h('div', { class: 'module' },
          h('div', { class: 'mh' }, h('b', null, k.name), h('span', { class: 'grow' }),
            h('button', { class: 'btn btn-ghost btn-sm', onclick: function () { startExample('nav', k.id); } }, '例题')),
          k.learn && k.learn.kp ? h('div', { class: 'small muted kp' }, '考点：' + k.learn.kp) : null,
          h('div', { class: 'desc small muted' },
            '卷面：' + (k.refLabel || '') + ' · 答题卡 ' + (k.ref || '') + ' · ' +
            (st.n ? '练过 ' + st.n + ' 题 · 正确率 ' + pct(st.ok, st.n) + '%' : '还没练过')),
          h('div', { class: 'row', style: 'margin-top:auto' },
            h('button', { class: 'btn btn-primary btn-sm', onclick: function () { startSession('nav', k.id, 1); } }, '练这道题'),
            h('button', { class: 'btn btn-sm', onclick: function () { navQueueStart([k], k.name); } }, '连练 1 题 · 看详解'))));
      });
      app.appendChild(grid);
    });
    app.appendChild(navRecordsCard());
  }
  function renderModule() {
    var m = PT.moduleById(S.view);
    if (!m) { go('today'); return; }
    var recs = DB.recs.filter(function (r) { return r.mod === m.id; });
    var okN = recs.filter(function (r) { return r.ok; }).length;
    var cm = coverOfMod(m);
    var head = h('div', { class: 'card' },
      h('div', { class: 'row' }, h('h2', { style: 'margin:0;font-size:19px' }, m.icon + ' ' + m.name)),
      h('p', { class: 'muted small', style: 'margin:6px 0 0' }, m.desc),
      h('p', { class: 'small' + (recs.length ? '' : ' muted'), style: 'margin:6px 0 0' },
        recs.length ? '已练 ' + recs.length + ' 题 · 正确率 ' + pct(okN, recs.length) + '%' : '还没开始练')
    );
    if (cm.pool) {
      head.appendChild(h('div', { class: 'cov', style: 'margin-top:4px' },
        h('span', null, '情境覆盖 ' + cm.done + '/' + cm.pool),
        h('div', { class: 'bar' }, h('i', { style: 'width:' + cm.pct + '%' })),
        h('span', null, cm.pct + '%'),
        (cm.legacy ? h('span', { class: 'muted' }, '· 另有 ' + cm.legacy + ' 条早期记录无情境指纹，未计入覆盖（往后新做的都会算）') : null)));
    }
    head.appendChild(h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn btn-primary', onclick: function () { startSession(m.id, null, m.id === 'draw' ? 4 : 6); } }, '开始一轮'),
      h('button', { class: 'btn', onclick: function () { startExample(m.id, lastKindOf(m.id)); } }, '先看例题'),
      (cm.open > 0 ? h('button', { class: 'btn', onclick: function () { startNocover(m.id, null); } },
        '练未覆盖的题（' + cm.open + '）') : null)
    ));
    head.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px' },
      cm.pool
        ? '「情境 a/b」= 见过的不同题目情境 / 全部情境。同一句话换数字算同一个情境，所以做第 2 遍不会让百分比上涨；「练未覆盖」只出没见过的那几种。'
        : '本模块题型都是换数字，没有固定情境，按练的题量算。'));
    app.appendChild(head);
    var list = h('div', { class: 'grid', style: 'margin-top:12px' });
    (m.kinds || []).forEach(function (k) {
      var st = kindStat(m.id, k.id);
      var c = coverOf(m.id, k.id);
      list.appendChild(h('div', { class: 'module' },
        h('div', { class: 'mh' }, h('b', null, k.name), h('span', { class: 'grow' }),
          h('button', { class: 'btn btn-ghost btn-sm', onclick: function () { startExample(m.id, k.id); } }, '例题')),
        h('div', { class: 'desc small muted' }, st.n ? '练过 ' + st.n + ' 题 · 正确率 ' + pct(st.ok, st.n) + '%' : '还没练过'),
        covLine(c),
        (function () {
          var kn = Math.min(m.id === 'draw' ? 4 : 6, poolSize(m.id, k.id));
          return h('div', { class: 'row', style: 'margin-top:auto' },
            h('button', { class: 'btn btn-primary btn-sm', onclick: function () { startSession(m.id, k.id, kn); } }, '练 ' + kn + ' 题'),
            (c.open > 0
              ? h('button', { class: 'btn btn-sm', onclick: function () { startNocover(m.id, k.id); } }, '练未覆盖 ' + c.open)
              : (c.pct === 100 ? h('span', { class: 'small', style: 'color:var(--ok);font-weight:600' }, '✓ 已全覆盖') : null))
          );
        })()
      ));
    });
    app.appendChild(list);
  }
  /* ---------- 知识覆盖面（分母 = core 的 SKELS 情境表）----------
     分子 = 记录里去重后的「情境」指纹 skel（题干抹平数字后哈希）。
     物理题库里同一句话平均换 12 次数值（热量计算 270 条题干只有 3 个情境），
     用题干数当分母会让覆盖率永远涨不动，也看不出真实薄弱点。
     老记录没有 skel（只有 sig）不知道属于哪个情境 —— 单独计数，不进分子，宁可少算。 */
  function doneSkels(mod, kind) {
    var seen = {}, n = 0, legacy = 0;
    DB.recs.forEach(function (r) {
      if (r.mod !== mod || r.kind !== kind) return;
      if (!r.skel) { legacy++; return; }
      if (!seen[r.skel]) { seen[r.skel] = 1; n++; }
    });
    return { map: seen, n: n, legacy: legacy };
  }
  function coverOf(mod, kind) {
    var pool = PT.kindSkel(mod, kind), d = doneSkels(mod, kind);
    var variants = PT.kindPool(mod, kind);
    if (pool > 0) {
      var got = Math.min(d.n, pool);
      return { pool: pool, done: got, pct: Math.min(100, Math.round(got / pool * 100)), open: Math.max(0, pool - d.n),
        legacy: d.legacy, variants: variants > 0 ? variants : 0 };
    }
    return { pool: 0, done: d.n, pct: null, open: null, legacy: d.legacy, variants: variants > 0 ? variants : 0 };
  }
  function coverOfMod(m) {
    var pool = 0, done = 0, legacy = 0;
    (m.kinds || []).forEach(function (k) {
      var c = coverOf(m.id, k.id);
      legacy += c.legacy || 0;
      if (c.pool > 0) { pool += c.pool; done += c.done; }
    });
    return { pool: pool, done: done, pct: pool ? Math.min(100, Math.round(done / pool * 100)) : null, open: Math.max(0, pool - done), legacy: legacy };
  }
  /* 抽一道「本题型没见过情境」的题：扫完整题库（PT.enumerateKind），
     跳过已见过情境与本轮已出情境。同一情境的不同数值版本不重复给 ——
     那是「练 N 题」的活，不是「练未覆盖」。返回 null = 情境都见过了，让调用方换题型。
     seed 可选：传了就当作扫描起点（今日任务用日期种子，同一天可复现），不传就随机起点。 */
  function pickUncovered(mod, kind, seenSkels, seed) {
    var list = PT.enumerateKind(mod, kind), d = doneSkels(mod, kind), n = list.length;
    if (!n) return null;
    var start = n > 1 ? (seed == null ? ((Math.random() * n) | 0) : ((seed >>> 0) % n)) : 0;
    for (var i = 0; i < n; i++) {
      var it = list[(start + i) % n];
      if (!d.map[it.skel] && seenSkels.indexOf(it.skel) < 0) return it.q;
    }
    return null;
  }
  /* 让给未覆盖：题量、配比、难度顺序都不动，只把这一题换成该题型没见过的情境。
     slot 是这一题在今日题单里的下标（同一题型可能出现 2 题，必须各自冻结，不能互相顶掉）；
     seenSkels 是本轮已经用掉的情境，避免两道题撞同一个情境。
     返回 null 的四种情况，调用方一律保持原题：
       ① 题型没有情境表（SKELS -1，页面标「数字随机」）或没有 kind；
       ② 该题型情境已经全见过；
       ③ 本轮这个位置已经选过题了 —— 见下面的冻结；
       ④ 剩下的未覆盖情境都被本轮别的题用掉了。
     为什么要冻结：答完这道题后覆盖集就变了，不冻结的话再点「开始」会换题，
     而页面写的是「同一轮打开几次都是同一套」。所以选定的**具体题目**（sig）
     记进 DB.meta.firstSeen，之后答题、刷新、重开都按它取，换轮/换天才重新选。
     非今日任务入口（模块页「开始一轮」/「专项」）不传 day，走原来的随机起点、不冻结。 */
  function firstUncovered(mod, kind, seed, day, slot, seenSkels) {
    if (!kind) return null;
    if (!day) {
      var c0 = coverOf(mod, kind);
      if (c0.pct == null || !c0.open) return null;
      return pickUncovered(mod, kind, seenSkels || [], seed);
    }
    /* 先看有没有冻结：答完这题后该题型可能已经全覆盖（open=0），
       这时若先查 open 就会退回原题，同一轮的题就换了 —— 所以冻结的判断必须在前面。 */
    var memo = DB.meta.firstSeen = DB.meta.firstSeen || {};
    /* 清理按「自然日」而不是按轮：同一天可能有多轮、多个模块，按轮清会把别的轮/别的模块的冻结项删掉，
       那些轮下次进来就会换题。day 形如 2026-12-8 或 2026-12-8#2，取 '#' 前那段当基准日。 */
    var base = String(day || '').split('#')[0];
    if (base) {
      Object.keys(memo).forEach(function (k) {
        var kd = k.split('|')[0];
        if (kd !== base && kd.indexOf(base + '#') !== 0) delete memo[k];
      });
      /* 一天最多几十条；一天刷很多轮时兜底丢最早的（对象保留插入顺序），别把 localStorage 撑大 */
      var left = Object.keys(memo);
      if (left.length > 120) left.slice(0, left.length - 120).forEach(function (k) { delete memo[k]; });
    }
    var key = day + '|' + mod + '|' + kind + '|' + (slot || 0);
    var rec = memo[key];
    if (rec) {
      /* 按 sig（具体题目）而不是 skel（情境）取回：一个情境底下有十几道换数值的变体，
         只记 skel 的话，同一轮第二次点「开始」会拿到同情境的另一个数值版本 —— 题面就变了。 */
      if (!rec.sig) return null;
      var list = PT.enumerateKind(mod, kind);
      for (var i = 0; i < list.length; i++) if (list[i].key === rec.sig) return list[i].q;
    }
    var c = coverOf(mod, kind);
    if (c.pct == null || !c.open) return null;
    var q = pickUncovered(mod, kind, seenSkels || [], seed);
    memo[key] = { sig: q ? PT.sigOf(q) : null, skel: q ? PT.skelOf(q) : null };
    return q;
  }
  /* 同一套里题干重复就算撞题：判据走 core 的 PT.sigOf，与 dailyQueue 的去重、
     覆盖率、整卷冻结是同一把尺子（另写一套比 prompt+fields 的规则迟早会分叉）。 */
  function sameQ(a, b) {
    return PT.sigOf(a) === PT.sigOf(b);
  }
  /* 覆盖面一行：有分母给进度条，没分母只说练了几道。
     加指纹之前的老记录不知道是哪道题，单独提示一句，别让「练过 30 题 / 覆盖 1」看起来像 bug。 */
  function covLine(c) {
    if (c.pct == null) return h('div', { class: 'cov' },
      h('span', null, c.done ? '已练 ' + c.done + ' 个情境' : '还没练'), h('span', { class: 'muted' }, '· 数字随机，无固定情境'));
    return h('div', { class: 'cov' },
      h('span', null, '情境 ' + c.done + '/' + c.pool),
      h('div', { class: 'bar' }, h('i', { style: 'width:' + c.pct + '%' })),
      h('span', null, c.pct + '%'),
      (c.variants ? h('span', { class: 'muted' }, '· 共 ' + c.variants + ' 道变体') : null),
      (c.legacy ? h('span', { class: 'muted' }, '· 另有 ' + c.legacy + ' 条早期记录无情境指纹未计') : null));
  }
  /* 练过几题 / 正确率：不含错题回炉（回炉是复习旧题，不该重复算进「练过」）。 */
  function kindStat(mod, kind) {
    var rs = DB.recs.filter(function (r) { return r.mode !== 'wrong' && r.mod === mod && r.kind === kind; });
    return { n: rs.length, ok: rs.filter(function (r) { return r.ok; }).length };
  }

  /* ---------- 出题去重 / 题型轮换（跨轮避开上一轮题面） ----------
     题面指纹统一走 core 的 PT.sigOf：去重、覆盖率、专练未覆盖必须同一把尺子，
     否则「这题做过没有」三处判定会互相打架。 */
  function sigOf(q) { return PT.sigOf(q); }
  /* 这个模块最近练过的题型（没有就返回 null，例题退化为随机） */
  function lastKindOf(mod) {
    var lk = DB.meta && DB.meta.lastKind;
    return (lk && lk[mod]) || null;
  }
  function shuffleArr(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  /* 上一轮的题型与题面指纹。sigv 是指纹格式版本：指纹从「id|题干」换成哈希后，
     旧记录里的 sigs 与新格式永远对不上，会让「本轮避开上一轮题面」静默失效一轮；
     版本不符时只保留 kinds（题型轮换仍然有效），sigs 丢弃重来。 */
  var SIGV = 2;
  function lastRoundOf(mod) {
    var lr = DB.meta && DB.meta.lastRound, r = lr && lr[mod];
    if (!r || !Array.isArray(r.sigs) || !Array.isArray(r.kinds)) return { at: 0, kinds: [], sigs: [] };
    return { at: r.at, kinds: r.kinds, sigs: r.sigv === SIGV ? r.sigs : [] };
  }
  function beginRound(mod) {
    DB.meta = DB.meta || {};
    DB.meta.lastRound = DB.meta.lastRound || {};
    var prev = lastRoundOf(mod);              /* 先把上一轮读走，再覆盖 */
    var rec = { at: Date.now(), sigv: SIGV, kinds: [], sigs: [] };
    DB.meta.lastRound[mod] = rec;
    save();
    return { prev: prev, rec: rec };
  }
  function recordQuestion(rec, q, kindId) {
    if (!rec) return;
    rec.kinds.push(kindId || q.kind || '');
    rec.sigs.push(sigOf(q));
    save();
  }
  /* 同模块内最多试 40 个 seed，取第一个题面签名不在「已做过」集合里的题；都不行才接受重复 */
  function pickQuestion(mod, kindId, seenSigs) {
    var q = null;
    for (var i = 0; i < 40; i++) {
      q = PT.gen(mod, kindId, (Math.random() * 1e9) | 0);
      if (seenSigs.indexOf(sigOf(q)) < 0) return q;
    }
    return q;
  }
  /* kind 队列：上一轮用过的 kind 排后、没用过的排前；一轮内 kind 不重复（用尽后才循环） */
  function kindQueue(mod, n) {
    var m = PT.moduleById(mod);
    var all = (m && m.kinds ? m.kinds.map(function (k) { return k.id; }) : []);
    if (!all.length) return null;
    var prevKinds = lastRoundOf(mod).kinds || [];
    var unused = shuffleArr(all.filter(function (k) { return prevKinds.indexOf(k) < 0; }));
    var used = shuffleArr(all.filter(function (k) { return prevKinds.indexOf(k) >= 0; }));
    var order = unused.concat(used), out = [];
    for (var i = 0; i < n; i++) out.push(order[i % order.length]);
    return out;
  }

  /* ---------- 练习 ---------- */
  /* 一轮题量上限：draw 每个 kind 只有 2 道固定题；生成类模块受 kind 数限制（4.8：一轮内 kind 不重复） */
  function poolSize(mod, kind) {
    var m = PT.moduleById(mod);
    if (!m) return 6;
    var byKind = (m.kinds && m.kinds.length) ? m.kinds.length : 6;
    if (kind) {
      if (m.items) return Math.max(1, m.items.filter(function (x) { return x.kind === kind; }).length);
      var p = PT.kindPool(mod, kind);
      return p > 0 ? p : 999;   /* 没登记容量的题型按「不限」处理 */
    }
    if (m.items) return Math.max(1, Math.min(m.items.length, byKind));
    return byKind;
  }
  function startSession(mod, kind, count) {
    if (mod === 'wrong') { startWrong(); return; }   /* 兜底：回炉走回炉入口 */
    S.mode = 'new'; S.example = false; S.back = null;
    var n = Math.max(1, Math.min(count || 6, poolSize(mod, kind)));
    var queue = kind ? null : kindQueue(mod, n);   /* 先按上一轮记录排 kind 队列 */
    var rnd = beginRound(mod);                     /* 再开启本轮记录（旧记录已被读走） */
    S.sess = {
      mod: mod, kind: kind, total: n, done: 0, right: 0, t0: Date.now(),
      prevSigs: rnd.prev.sigs, round: rnd.rec, kindQueue: queue
    };
    S.view = 'practice';
    nextQuestion();
  }
  /* 今日任务：用「当前轮」的固定题单开一轮（不是现场随机）。
     做完一轮再点「再来」→ roundOf 变大 → 用最新覆盖度重选题型，所以下一轮换一批没练过的。 */
  function startDaily(modId) {
    S.back = null;
    var plan = dayPlan(roundOf(modId), modId);
    var qs = PT.dailyQueue(plan, modId);
    /* 每一题都让给「没见过的情境」：题量、配比、难度顺序都不动，只把同题型的题换成没练过的变式。
       同一轮内按 slot 冻结（见 firstUncovered），答完题再点「开始」也还是这一套；
       替换后还要跟同一套其它题比一次：撞题就放弃替换，守住「同一套内题干不重复」。 */
    var seen = [];
    qs.forEach(function (q, i) {
      var rep = firstUncovered(modId, q.kind, (plan.seed + i * 7919) >>> 0, plan.day, i, seen);
      if (!rep) return;
      var sk = PT.skelOf(rep);
      if (seen.indexOf(sk) >= 0) return;
      for (var j = 0; j < qs.length; j++) if (j !== i && sameQ(qs[j], rep)) return;
      qs[i] = rep;
      seen.push(sk);
    });
    /* 本轮已经答过的题不再重复出：练 4 题就退出，下次接着做剩下 2 题（凑满一轮才进下一轮）。
       只按「本轮」的记录过滤 —— 跨轮时新旧题可能撞 sig，按全局过滤会误删新一轮的题。 */
    var answered = {};
    todayRecs().forEach(function (r) {
      if (r.mod === modId && r.daily && (r.round || 0) === plan.round && r.sig) answered[r.sig] = 1;
    });
    var rest = qs.filter(function (q) { return !answered[PT.sigOf(q)]; });
    if (rest.length && rest.length < qs.length) qs = rest;
    save();
    S.mode = 'new'; S.example = false;
    /* planRound 是轮次序号；S.sess.round 在物理里是「本轮记录对象」（beginRound 返回），别混 */
    S.sess = { mod: modId, kind: null, total: qs.length, done: 0, right: 0, t0: Date.now(),
      queue: qs, daily: true, planRound: plan.round };
    S.view = 'practice';
    nextQuestion();
  }
  /* 专练未覆盖的题：按题型排队，一题一抽；某题型抽空就换下一个，全空提前收尾。
     题量按「还没做过的题数」封顶，不会为了凑满 10 题重复出旧题。 */
  function startNocover(mod, kind) {
    var m = PT.moduleById(mod);
    if (!m) return;
    var queue = [], open = 0;
    (m.kinds || []).forEach(function (k) {
      if (kind && k.id !== kind) return;
      var c = coverOf(m.id, k.id);
      if (c.pct == null || c.open <= 0) return;
      queue.push(k.id); open += c.open;
    });
    if (!queue.length) {
      alert('这个' + (kind ? '题型' : '模块') + '的题目情境都已经见过了，去「错题本」或「报告」看看哪里还不稳。');
      return;
    }
    S.mode = 'nocover'; S.example = false; S.back = null;
    S.sess = {
      mod: mod, kind: kind || null, mode: 'nocover', total: Math.min(10, open), done: 0, right: 0,
      t0: Date.now(), queue: queue, sigs: [], skels: []
    };
    S.view = 'practice';
    nextQuestion();
  }
  /* 画清力臂专项：认概念 → 判断 → 手绘，固定 5 题顺序（复用 queue 分支，不参与去重） */
  function startArmFocus() {
    S.mode = 'new'; S.example = false; S.back = null;
    var items = PT.armFocusQueue();
    S.sess = {
      mod: 'draw', kind: 'armfocus', total: items.length, done: 0, right: 0, t0: Date.now(),
      queue: items
    };
    S.view = 'practice';
    nextQuestion();
  }
  function startWrong() {
    S.example = false;
    S.back = null;    var now = Date.now();
    var due = window.__ltReview.dueList(DB.wrong, now);
    if (!due.length) {
      var all = Object.keys(DB.wrong).length;
      alert(all ? '错题本里有 ' + all + ' 道，但还没到期（按 1/3/7/14 天档位回炉，到期后连对 2 次才算掌握）。今天先练新的。' : '错题本是空的，先做几题吧。');
      return;
    }
    S.mode = 'wrong';
    /* 队列只放本轮真的要做的几道：跳过时顺补的那道才排得进同一个下标序列 */
    S.sess = { mod: 'wrong', kind: null, total: Math.min(due.length, 5), done: 0, right: 0, skipped: 0, supplemented: 0, t0: Date.now(), queue: due.slice(0, Math.min(due.length, 5)) };
    S.view = 'practice';
    nextQuestion();
  }
  function startOneWrong(w) {
    S.example = false;
    S.back = null;
    S.mode = 'wrong';
    /* single：重做一道不进顺补（跳过就是放弃这一道，别顺手再拉一道进来） */
    S.sess = { mod: 'wrong', kind: null, single: true, total: 1, done: 0, right: 0, skipped: 0, supplemented: 0, t0: Date.now(), queue: [w] };
    S.view = 'practice';
    nextQuestion();
  }
  /* 回炉轮跳过：难题不硬扛——把这道推到明天（连对进度保留），再从错题本里顺补一道
     本轮还没排过的（最近到期的先补），做题量不缩水。补位题按「练习」判（见 reviewAnswer）。 */
  function skipWrong() {
    var s = S.sess, R = window.__ltReview, now = Date.now();
    var w = DB.wrong[wrongKey(S.q)];
    if (w) R.skip(w, now);
    if (!s.single) {
      var used = {};
      Object.keys(DB.wrong).forEach(function (k) { if (s.queue.indexOf(DB.wrong[k]) >= 0) used[k] = 1; });
      var extra = R.pickExtra(DB.wrong, used, now);
      if (extra) { s.queue.push(extra.w); s.total++; s.supplemented = (s.supplemented || 0) + 1; }
    }
    s.skipped = (s.skipped || 0) + 1;
    s.done++;
    save();
    nextQuestion();
  }
  function nextQuestion() {
    var s = S.sess;
    if (s.done >= s.total) { S.view = 'summary'; render(); return; }
    if (s.mode === 'nocover') {
      var qc = null, left = (s.queue || []).slice();
      while (!qc && left.length) {
        qc = pickUncovered(s.mod, left[0], s.skels || []);
        if (!qc) left.shift();
      }
      if (!qc) { s.coveredOut = true; S.view = 'summary'; render(); return; }
      S.q = qc;
      s.skels = s.skels || [];
      s.skels.push(PT.skelOf(qc));
    } else if (s.queue) {
      S.q = s.queue[s.done];                 /* 今日题单 / 错题回炉 / 专项：题单已定，不参与现场去重 */
      /* 补位题：还没到期的错题，答对不能算有效确认（reviewAnswer 里走 practice） */
      S.early = S.mode === 'wrong' && !!S.q && !window.__ltReview.isDue(S.q, Date.now());
    } else {
      S.early = false;
      var kindId = s.kindQueue ? s.kindQueue[s.done] : s.kind;
      var seen = (s.prevSigs || []).concat(s.round ? s.round.sigs : []);
      S.q = pickQuestion(s.mod, kindId, seen);
      recordQuestion(s.round, S.q, kindId);
    }
    S.res = null; S.answered = false; S.choice = {}; S.draw = {}; S.hint = false;
    S.draft = null; S.lastVals = null; S.t0 = Date.now(); S.fix = null; S.learnShown = false;
    render();
  }

  /* 例题：先看一个完整解答（题目 → 答案 → 怎么想 → 图），再开始练 */
  function startExample(mod, kind) {
    if (!PT.moduleById(mod)) return;   /* 兜底：未知模块不进入例题页 */
    S.example = true;
    S.sess = { mod: mod, kind: kind, total: 6, done: 0, right: 0, t0: Date.now() };
    S.q = PT.gen(mod, kind, (Math.random() * 1e9) | 0);
    S.view = 'practice';
    render();
  }
  function renderExample() {
    var q = S.q, s = S.sess;
    app.appendChild(h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('span', { class: 'pill' }, '例题'),
      h('span', { class: 'small muted' }, q.title || ''),
      h('span', { class: 'grow' }),
      h('span', { class: 'small muted' }, '先看懂，再开始练')
    ));
    var card = h('div', { class: 'card' });
    card.appendChild(h('div', { class: 'qbody', html: q.prompt }));
    if (q.fig) { var f0 = figBlock(q.fig, ''); if (f0) card.appendChild(f0); }
    /* 作图判断：例题页也要把四张选项图铺出来，正确那张标 ✓ */
    q.fields.forEach(function (f) {
      if (f.type === 'drawline') {
        card.appendChild(h('div', { class: 'small muted', style: 'margin-top:12px;font-weight:600' }, '从 O 向作用线作垂线，垂足处标直角——绿线就是力臂 l'));
        var ansFig = q.answerFig || { type: 'armanswer', rodDeg: f.rodDeg, fDeg: f.fDeg };
        card.appendChild(h('div', { class: 'figbox', html: PT.svgFor({ fig: ansFig }) }));
        return;
      }
      if (!f.figs) return;
      if (f.label) card.appendChild(h('div', { class: 'small muted', style: 'margin-top:12px;font-weight:600' }, f.label));
      var box = h('div', { class: 'optgrid' });
      f.options.forEach(function (opt, oi) {
        box.appendChild(h('button', { class: 'opt' + (oi === f.ans ? ' ok' : '') },
          h('div', { class: 'optfig', html: PT.svgFor({ fig: f.figs[oi] }) }),
          h('div', null, opt)));
      });
      card.appendChild(box);
    });
    var ansBox = h('div', { class: 'fb good', style: 'margin-top:14px' });
    ansBox.appendChild(h('div', { class: 'ftitle' }, '答案'));
    var ul = h('ul');
    q.fields.forEach(function (f, i) { ul.appendChild(h('li', null, (f.label ? f.label + ' ' : '') + PT.ansText(f))); });
    ansBox.appendChild(ul);
    card.appendChild(ansBox);
    var exBox = h('div', { class: 'fb', style: 'margin-top:10px' });
    exBox.appendChild(h('div', { class: 'ftitle' }, '怎么想'));
    (q.explain || []).forEach(function (line) { exBox.appendChild(h('div', { class: 'small' }, line)); });
    card.appendChild(exBox);
    card.appendChild(h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn btn-primary', onclick: function () {
        if (S.back) {
          /* 从练习页点进来的：回到刚才那题，别把今日题单丢掉 */
          var b = S.back; S.back = null;
          S.q = b.q; S.sess = b.sess; S.draft = b.draft; S.choice = b.choice || {}; S.draw = b.draw || {}; S.hint = !!b.hint;
          S.res = null; S.answered = false; S.fix = null; S.example = false;
          S.view = 'practice'; render();
          return;
        }
        startSession(s.mod, s.kind, 6);
      } }, S.back ? '看懂了，回到刚才那题' : '看懂了，开始练'),
      h('button', { class: 'btn', onclick: function () { startExample(s.mod, s.kind); } }, '换一道')
    ));
    app.appendChild(card);
  }

  function draftAt(i) {
    var d = S.draft && S.draft[i];
    return (typeof d === 'string') ? d : '';
  }
  function numInput(base, val, cls) {
    return h('div', { class: 'fin ' + (cls || '') },
      h('input', {
        class: 'fone', id: base + '_n', value: val || '', inputmode: 'text',
        autocomplete: 'off', spellcheck: 'false', placeholder: '数字'
      })
    );
  }
  /* 草稿纸：鼠标 / 手指 / 触控笔都能写，不识别，只当纸用 */
  function scratchPad() {
    var cv = h('canvas', { class: 'pad', width: 900, height: 420 });
    var wrap = h('div', { class: 'padwrap' },
      cv,
      h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { class: 'btn btn-sm', onclick: function () { cv._pen = !cv._pen; } }, '笔 / 橡皮'),
        h('button', {
          class: 'btn btn-sm', onclick: function () {
            var g = cv.getContext && cv.getContext('2d');
            if (g) g.clearRect(0, 0, cv.width, cv.height);
          }
        }, '清空')
      )
    );
    setTimeout(function () { setupCanvas(cv); }, 0);
    return wrap;
  }
  function setupCanvas(cv) {
    if (!cv.getContext) return;
    var g = cv.getContext('2d');
    if (!g) return;
    var drawing = false, last = null;
    function pos(e) {
      var r = cv.getBoundingClientRect();
      var sx = cv.width / (r.width || 1), sy = cv.height / (r.height || 1);
      return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
    }
    function pen() {
      g.strokeStyle = cv._pen ? '#ffffff' : '#1b2333';
      g.fillStyle = cv._pen ? '#ffffff' : '#1b2333';
      g.lineWidth = cv._pen ? 16 : 3.5;
      g.lineCap = 'round'; g.lineJoin = 'round';
    }
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault(); drawing = true; last = pos(e); pen();
      g.beginPath(); g.arc(last.x, last.y, cv._pen ? 8 : 1.7, 0, 6.3); g.fill();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drawing) return;
      e.preventDefault();
      var p = pos(e);
      g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke();
      last = p;
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
      cv.addEventListener(ev, function () { drawing = false; });
    });
  }

  /* 手绘力臂：在题图上用鼠标/手指从 O 拖到作用线，画一条垂线段。
     SVG viewBox=340×280；把线存进 S.draw[i]={x1,y1,x2,y2}（viewBox 坐标）。 */
  function drawArmPad(q, i) {
    var wrap = h('div', { class: 'drawpad' });
    wrap.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:4px' },
      '从支点 O 按住拖到 F 的作用线上（虚线），松手画出垂线。画错可重画。'));
    var figBox = h('div', { class: 'figbox', style: 'position:relative' });
    var baseFig = q.drawFig || { type: 'armbase', rodDeg: f.rodDeg, fDeg: f.fDeg };  /* 兼容早期错题无图字段 */
    figBox.innerHTML = PT.svgFor({ fig: baseFig });
    wrap.appendChild(figBox);
    var status = h('div', { class: 'small muted', style: 'margin-top:4px' }, '还没画线');
    wrap.appendChild(h('div', { class: 'row', style: 'margin-top:6px' },
      h('button', {
        class: 'btn btn-sm', onclick: function () { delete S.draw[i]; render(); }
      }, '重画')
    ));
    wrap.appendChild(status);
    setTimeout(function () { setupDrawArm(figBox, q, i, status); }, 0);
    return wrap;
  }

  function setupDrawArm(figBox, q, i, status) {
    var f = q.fields[i];
    var g = PT.armProbe.geom(f.rodDeg, f.fDeg);
    var svg = figBox.querySelector && figBox.querySelector('svg');
    if (!svg || !svg.addEventListener) return;
    var NS = 'http://www.w3.org/2000/svg', W = g.W, H = g.H;
    var stroke = null, halo = null, drawing = false, startPt = null;
    var readonly = !!S.answered;

    function toView(e) {
      var r = svg.getBoundingClientRect();
      var cx = (e.clientX != null) ? e.clientX : ((e.touches && e.touches[0]) ? e.touches[0].clientX : 0);
      var cy = (e.clientY != null) ? e.clientY : ((e.touches && e.touches[0]) ? e.touches[0].clientY : 0);
      return { x: (cx - r.left) / (r.width || 1) * W, y: (cy - r.top) / (r.height || 1) * H };
    }
    function ensureStroke() {
      if (stroke) return;
      halo = document.createElementNS(NS, 'line');
      halo.setAttribute('stroke', '#ffffff'); halo.setAttribute('stroke-width', '9');
      halo.setAttribute('stroke-linecap', 'round'); halo.setAttribute('opacity', '0.85');
      svg.appendChild(halo);
      stroke = document.createElementNS(NS, 'line');
      stroke.setAttribute('stroke', '#2563eb'); stroke.setAttribute('stroke-width', '4');
      stroke.setAttribute('stroke-linecap', 'round');
      svg.appendChild(stroke);
    }
    function paint(seg) {
      if (!seg) { if (stroke) { stroke.setAttribute('visibility', 'hidden'); halo.setAttribute('visibility', 'hidden'); } return; }
      ensureStroke();
      [[halo], [stroke]].forEach(function (arr) {
        var l = arr[0];
        l.setAttribute('visibility', 'visible');
        l.setAttribute('x1', seg.x1); l.setAttribute('y1', seg.y1);
        l.setAttribute('x2', seg.x2); l.setAttribute('y2', seg.y2);
      });
    }
    function setStatus(t) { if (status) status.textContent = t; }

    var saved = S.draw[i];
    if (readonly) {
      if (saved) {
        paint(saved);
        if (stroke) stroke.setAttribute('stroke', (S.res && S.res.res[i] && S.res.res[i].ok) ? '#0f9d58' : '#d93025');
      }
      return;
    }
    if (saved) { paint(saved); setStatus('已画好一条线，可以提交，或点「重画」重来。'); }

    function down(e) {
      if (S.answered) return;
      e.preventDefault();
      drawing = true; startPt = toView(e);
      paint({ x1: startPt.x, y1: startPt.y, x2: startPt.x, y2: startPt.y });
      setStatus('拖动中…松手后确定垂线');
      if (svg.setPointerCapture && e.pointerId != null) { try { svg.setPointerCapture(e.pointerId); } catch (x) { } }
    }
    function move(e) {
      if (!drawing) return;
      e.preventDefault();
      var p = toView(e);
      paint({ x1: startPt.x, y1: startPt.y, x2: p.x, y2: p.y });
    }
    function up(e) {
      if (!drawing) return;
      drawing = false;
      var p = toView(e);
      var seg = { x1: Math.round(startPt.x), y1: Math.round(startPt.y), x2: Math.round(p.x), y2: Math.round(p.y) };
      S.draw[i] = seg;
      paint(seg);
      setStatus('已画好：从 (' + seg.x1 + ',' + seg.y1 + ') 到 (' + seg.x2 + ',' + seg.y2 + ')。可以提交，或点「重画」重来。');
    }
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', function () { drawing = false; });
  }

  function readDraft() {
    return S.q.fields.map(function (f, i) {
      if (f.type === 'choice') return '';
      if (f.type === 'drawline') return S.draw[i] || '';
      var el = document.getElementById('in' + i + '_n');
      return el ? String(el.value || '') : '';
    });
  }
  function rawAns(i) {
    var f = S.q.fields[i], v = (S.lastVals || [])[i];
    if (f.type === 'choice') return S.choice[i] == null ? '空' : (f.figs ? '甲乙丙丁'.charAt(S.choice[i]) : String.fromCharCode(65 + S.choice[i]));
    if (f.type === 'drawline') return (v && isFinite(v.x1)) ? '画的一条线（起点 ' + v.x1 + ',' + v.y1 + '）' : '没画';
    return (v == null || v === '') ? '空' : String(v);
  }

  function renderPractice() {
    if (S.example) { renderExample(); return; }
    var q = S.q, s = S.sess;
    if (!q) { go('today'); return; }
    var modName = S.mode === 'wrong' ? '错题回炉'
      : ((PT.moduleById(s.mod) || {}).name || '练习') + (S.mode === 'nocover' ? ' · 没做过的题' : '');
    app.appendChild(h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('span', { class: 'pill' }, modName),
      h('span', { class: 'small muted' }, q.title || ''),
      h('span', { class: 'grow' }),
      h('span', { class: 'small muted' }, (s.done + 1) + ' / ' + s.total)
    ));
    app.appendChild(h('div', { class: 'progress' }, h('i', { style: 'width:' + (s.done / s.total * 100) + '%' })));

    var card = h('div', { class: 'card', style: 'margin-top:12px' });
    card.appendChild(h('div', { class: 'qhead' },
      h('span', { class: 'pill' }, q.kp ? q.kp[0] : '新题'),
      q.kp ? h('span', { class: 'small muted' }, q.kp.join(' · ')) : null
    ));
    card.appendChild(h('div', { class: 'qbody', html: q.prompt }));
    if (q.fig && q.figBefore) {
      var fb0 = figBlock(q.fig, '看图作答');
      if (fb0) card.appendChild(fb0);
    }

    q.fields.forEach(function (f, i) {
      if (f.type === 'choice') {
        if (f.label) card.appendChild(h('div', { class: 'small muted', style: 'margin-top:12px;font-weight:600' }, f.label));
        var box = f.figs ? h('div', { class: 'optgrid' }) : null;
        f.options.forEach(function (opt, oi) {
          var cls = 'opt';
          if (S.answered) { if (oi === f.ans) cls += ' ok'; else if (S.choice[i] === oi) cls += ' bad'; }
          else if (S.choice[i] === oi) cls += ' sel';
          var kids = [];
          if (f.figs && f.figs[oi]) kids.push(h('div', { class: 'optfig', html: PT.svgFor({ fig: f.figs[oi] }) }));
          kids.push(h('div', null, f.figs ? opt : (String.fromCharCode(65 + oi) + '. ' + opt)));
          var btn = h('button', {
            class: cls, onclick: (function (oi2) {
              return function () { if (S.answered) return; S.choice[i] = oi2; S.draft = readDraft(); render(); };
            })(oi)
          }, kids);
          if (box) box.appendChild(btn); else card.appendChild(btn);
        });
        if (box) card.appendChild(box);
      } else if (f.type === 'drawline') {
        card.appendChild(drawArmPad(q, i));
      } else if (f.type === 'text') {
        card.appendChild(h('div', { class: 'field' },
          h('span', { class: 'lbl full' }, f.label),
          h('input', {
            class: 'input', id: 'in' + i + '_n', value: draftAt(i), inputmode: 'text',
            autocomplete: 'off', spellcheck: 'false', placeholder: f.hint || '填文字',
            style: S.answered ? ('border-color:' + (S.res.res[i].ok ? 'var(--ok)' : 'var(--bad)')) : ''
          })));
      } else {
        card.appendChild(h('div', { class: 'field' },
          h('span', { class: 'lbl full' }, f.label),
          numInput('in' + i, draftAt(i), S.answered ? (S.res.res[i].ok ? 'ok' : 'bad') : ''),
          f.unit ? h('span', { class: 'unit' }, f.unit) : null
        ));
      }
    });

    if (!S.answered) {
      card.appendChild(h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: function () { S.draft = readDraft(); S.scratch = !S.scratch; render(); } }, S.scratch ? '收起草稿' : '草稿纸'),
        h('button', { class: 'btn btn-sm', onclick: function () {
          /* 例题必须和当前这题同题型：今日任务/开始一轮的 sess.kind 是 null，要用当前题的 kind */
          var mod = S.mode === 'wrong' ? ((S.q && S.q.mod) || 'model') : S.sess.mod;
          var kind = (S.q && S.q.kind) || S.sess.kind || null;
          S.back = { q: S.q, sess: S.sess, draft: readDraft(), choice: S.choice, draw: S.draw, hint: S.hint };
          startExample(mod, kind);
        } }, '例题'),
        S.mode === 'wrong' ? h('button', { class: 'btn btn-ghost btn-sm', onclick: skipWrong }, '跳过本题（换一道）') : null
      ));
      card.appendChild(h('div', { class: 'small muted' }, '直接打字：整数、小数、1.428e6、1.428×10^6、21% 都认；单位不用打；回车提交。'));
      if (S.scratch) card.appendChild(scratchPad());
    }
    if (q.tip && !S.answered && S.hint) card.appendChild(h('div', { class: 'tipbox' }, '提示：' + q.tip));

    /* 导航快速练习：卷面出处 + 「不会 · 看详解」（等同看提示，不算有效答对）
       错题回炉时 q.mod 仍是 nav，所以一并放行，否则回炉页拿不到卷面对照 */
    if (s && (s.mod === 'nav' || q.mod === 'nav') && q.refLabel) {
      var learn = PT.navLearn(q.kind);
      card.appendChild(h('div', { class: 'row', style: 'margin-top:10px' },
        h('span', { class: 'small muted' }, '卷面：' + q.refLabel + ' · 答题卡作答：' + (q.mine || '—') + ' · 正确：' + (q.right || '—')),
        h('span', { class: 'grow' }),
        h('button', {
          class: 'btn btn-sm', onclick: function () {
            S.learnShown = !S.learnShown; S.hint = S.hint || S.learnShown; render();
          }
        }, S.learnShown ? '收起详解' : '不会 · 看详解')));
      if (S.learnShown && learn) {
        var lb = h('div', { class: 'learnbox' },
          h('div', null, h('b', null, '这次为什么错'), learn.why),
          h('b', null, '分步解法'),
          h('ol', null, learn.steps.map(function (x) { return h('li', null, x); })),
          h('b', null, '易错步骤'),
          h('ul', null, (learn.traps || []).map(function (x) { return h('li', null, x); })),
          h('b', null, '公式 / 模型'), h('div', null, learn.model),
          h('b', null, '配套练习'), h('div', null, learn.tryIt || '—'));
        card.appendChild(lb);
      }
    }

    if (!S.answered) {
      card.appendChild(h('div', { class: 'row', style: 'margin-top:16px' },
        h('button', { class: 'btn btn-primary', onclick: submit }, '提交'),
        h('button', { class: 'btn btn-ghost', onclick: function () { S.draft = readDraft(); S.hint = true; render(); } }, S.hint ? '提示已展开' : '看提示'),
        h('span', { class: 'grow' }),
        h('span', { class: 'small muted' }, '回车提交')
      ));
    } else {
      /* 逐字段判分：每步 ✓/✗ + 「3 步对 2 步」 */
      var fb = h('div', { class: 'fb ' + (S.res.ok ? 'good' : 'bad') });
      var title = S.res.ok
        ? (S.res.total > 1 ? '✓ ' + S.res.total + ' 步全对' : '✓ 全对')
        : (S.res.total > 1 ? '✗ ' + S.res.total + ' 步对 ' + S.res.got + ' 步' : '✗ 不对');
      fb.appendChild(h('div', { class: 'ftitle' }, title));
      var ul = h('ul', { class: 'steps' });
      q.fields.forEach(function (f, i) {
        var r = S.res.res[i];
        ul.appendChild(h('li', null,
          h('span', { class: 'mk ' + (r.ok ? 'ok' : 'bad') }, r.ok ? '✓' : '✗'),
          h('span', null,
            h('span', { class: 'stepno' }, '第 ' + (i + 1) + ' 步 '),
            (f.label ? f.label + ' ' : ''),
            '正确答案：' + PT.ansText(f),
            r.ok ? '' : ('（你填的是 ' + rawAns(i) + '）')
          )
        ));
      });
      fb.appendChild(ul);
      (q.explain || []).forEach(function (line) {
        fb.appendChild(h('div', { class: 'small', style: 'margin-top:4px' }, line));
      });
      /* 有效数字只提示、不判错 */
      for (var si = 0; si < q.fields.length; si++) {
        var sf = q.fields[si];
        if (sf.type !== 'num' || !S.res.res[si].ok) continue;
        var sraw = String((S.lastVals || [])[si] || '');
        var sm = sraw.match(/\.(\d+)/);
        if (sm && sm[1].length > 2) {
          fb.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px' }, '提示：小数位偏多不判错，考试时按题目要求保留位数即可。'));
          break;
        }
      }
      q.fields.forEach(function (f, i) {
        if (f.figs && f.figs[f.ans]) {
          fb.appendChild(h('div', { class: 'figcap' }, '正确答案：' + (f.figs ? '甲乙丙丁'.charAt(f.ans) : String.fromCharCode(65 + f.ans)) + '（' + f.options[f.ans] + '）'));
          fb.appendChild(h('div', { class: 'figbox', html: PT.svgFor({ fig: f.figs[f.ans] }) }));
        }
        if (f.type === 'drawline') {
          fb.appendChild(h('div', { class: 'figcap' }, '正确画法：绿线是力臂 l，垂足处标了直角'));
          var ansFig = q.answerFig || { type: 'armanswer', rodDeg: f.rodDeg, fDeg: f.fDeg };
          fb.appendChild(h('div', { class: 'figbox', html: PT.svgFor({ fig: ansFig }) }));
        }
      });
      if (q.fig && !q.figBefore) {
        var fb2 = figBlock(q.fig, '图');
        if (fb2) fb.appendChild(fb2);
      }
      card.appendChild(fb);

      /* 答错必须订正：数值字段重填正确答案，对了才出现「下一题」 */
      if (S.fix && !S.fix.ok) {
        var fxb = h('div', { class: 'fb', style: 'margin-top:10px' });
        fxb.appendChild(h('div', { class: 'ftitle' }, '订正：照着上面的解析，把正确答案重新填一遍'));
        S.fix.fields.forEach(function (i) {
          var f = q.fields[i];
          fxb.appendChild(h('div', { class: 'field' },
            h('span', { class: 'lbl full' }, f.label),
            h('input', { class: f.type === 'text' ? 'input' : 'fone', id: 'fx' + i,
              value: (S.fix.draft && S.fix.draft[i]) || '', placeholder: f.type === 'text' ? (f.hint || '填文字') : '数字' }),
            f.unit ? h('span', { class: 'unit' }, f.unit) : null
          ));
        });
        if (S.fix.tries) fxb.appendChild(h('div', { class: 'small', style: 'color:var(--bad)' }, '还不对（第 ' + S.fix.tries + ' 次），再对一下上面的解析。'));
        fxb.appendChild(h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', { class: 'btn btn-primary btn-sm', onclick: submitFix }, '订正'),
          h('span', { class: 'small muted' }, '订正对了才能下一题')
        ));
        card.appendChild(fxb);
      } else if (S.fix && S.fix.ok) {
        card.appendChild(h('div', { class: 'small', style: 'color:var(--ok);margin-top:8px' }, '✓ 已订正'));
      }

      if (S.res.ok || !S.fix || S.fix.ok) {
        card.appendChild(h('div', { class: 'row', style: 'margin-top:14px' },
          h('button', { class: 'btn btn-primary', onclick: next }, s.done >= s.total ? '看本轮总结' : '下一题 →'),
          /* 今日任务最后一题：直接加练下一轮，跳过 summary；普通轮不出现。 */
          s.daily && s.done >= s.total
            ? h('button', { class: 'btn', onclick: function () { startDaily(S.sess.mod); } }, '加练一轮') : null
        ));
      }
    }
    app.appendChild(card);

    if (!S.answered) {
      setTimeout(function () {
        var el = document.querySelector ? document.querySelector('.fone') : null;
        if (el && el.focus) { try { el.focus(); } catch (e) { } }
      }, 30);
    }
  }

  function f_hasDraw(q) {
    return (q.fields || []).some(function (f) { return f.type === 'drawline'; });
  }

  function submit() {
    if (S.answered || S.example) return;
    var q = S.q;
    var draft = readDraft();
    /* 一个空都没填（含选择题未选）时不判分、不记记录、不进错题本 */
    var anyFilled = q.fields.some(function (f, i) {
      if (f.type === 'choice') return S.choice[i] != null;
      if (f.type === 'drawline') return !!(S.draw[i] && isFinite(S.draw[i].x1));
      return String(draft[i] == null ? '' : draft[i]).trim() !== '';
    });
    if (!anyFilled) { alert(f_hasDraw(q) ? '先从 O 画一条线到作用线，再提交' : '先填答案再提交'); return; }
    var vals = q.fields.map(function (f, i) {
      if (f.type === 'choice') return S.choice[i] == null ? null : S.choice[i];
      if (f.type === 'drawline') return S.draw[i] || null;
      if (f.type === 'text') return draft[i];   /* 文字填空按白名单判，不走数字解析 */
      return PT.parseNum(draft[i]);
    });
    var res = PT.judge(q, vals);
    S.lastVals = draft; S.draft = draft;
    var fixIdx = [];
    /* drawline 不作数字订正：错了就重画（反馈区给出正确画法图），不进订正框 */
    if (!res.ok) q.fields.forEach(function (f, i) { if (!res.res[i].ok && f.type !== 'choice' && f.type !== 'drawline') fixIdx.push(i); });
    S.fix = fixIdx.length ? { fields: fixIdx, ok: false, tries: 0 } : null;
    var sec = Math.max(1, Math.round((Date.now() - S.t0) / 1000));
    S.res = res; S.answered = true; S.answeredAt = Date.now();
    var s = S.sess;
    s.done++;
    if (res.ok) s.right++;
    var recMod = s.mod === 'wrong' ? (q.mod || 'model') : s.mod;
    var qid = recMod + '.' + (q.kind || '') + '.' + String(q.title || '');
    var rec = {
      ts: Date.now(), mod: recMod,
      kind: q.kind, kn: q.title, ok: res.ok, got: res.got, total: res.total,
      sec: sec, hint: S.hint, mode: S.mode, steps: res.total,
      qid: qid, sig: PT.sigOf(q), skel: PT.skelOf(q)   /* sig = 具体题目；skel = 情境，覆盖率按它去重 */
    };
    /* 今日题单的题打上 daily + 轮次：卡片进度按「这一轮做了几题」算，
       专项 3 题 / 板块随机 / 模块页「开始一轮」都不算今日任务的进度。 */
    if (s.daily) { rec.daily = true; rec.round = s.planRound || 0; }
    DB.recs.push(rec);
    /* 记住这个模块最近练的题型：模块页「先看例题」用它，别随机抽到别的题型 */
    if (q.kind) { DB.meta.lastKind = DB.meta.lastKind || {}; DB.meta.lastKind[recMod] = q.kind; }
    reviewAnswer(q, res.ok, sec, qid);   /* 统一错题回炉（ADR-0010）：连对2次+行为约束才算掌握 */
    /* 导航快速练习：额外的正式做题记录，字段预留给后续复盘（分组、出处、答题卡作答、详解） */
    if (recMod === 'nav') {
      var mNav = PT.moduleById('nav'), kNav = null;
      (mNav.kinds || []).forEach(function (k) { if (k.id === q.kind) kNav = k; });
      navLogAdd({ quiz: PT.navQuiz.id, kind: q.kind, title: q.title,
        group: (kNav && kNav.group) || '', ref: q.ref || '', refLabel: q.refLabel || '',
        mine: q.mine || '', right: q.right || '', mode: S.mode,
        got: res.got, total: res.total, ok: res.ok, sec: sec,
        hint: S.hint, learnShown: S.learnShown, sig: PT.sigOf(q) });
    }
    save();
    render();
  }
  function submitFix() {
    if (!S.fix || S.fix.ok) return;
    var q = S.q, fields = [], vals = [];
    S.fix.fields.forEach(function (i) {
      var f = q.fields[i];
      fields.push(f);
      var el = document.getElementById('fx' + i);
      vals.push(f.type === 'text' ? (el ? el.value : '') : PT.parseNum(el ? el.value : ''));
    });
    var r = PT.judge({ fields: fields }, vals);
    if (r.ok) {
      S.fix.ok = true;
      var last = DB.recs[DB.recs.length - 1];
      if (last) last.fixed = true;
      save();
    } else {
      S.fix.tries++;
      var keep = {};
      S.fix.fields.forEach(function (i) { var el = document.getElementById('fx' + i); if (el) keep[i] = el.value; });
      S.fix.draft = keep;
    }
    render();
  }
  function next() {
    if (S.sess.done >= S.sess.total) { S.view = 'summary'; render(); return; }
    nextQuestion();
  }

  /* ---------- 错题本（共享回炉内核 ADR-0010，规则只在 工具/trainer/review.js） ---------- */
  /* 错题 key：题号 + 题干 + 图/选项图摘要（题面一样、只有图不同的题不能合并成一条） */
  function figSig(q) {
    var s = q.fig ? JSON.stringify(q.fig) : '';
    (q.fields || []).forEach(function (f) { if (f.figs) s += '|' + JSON.stringify(f.figs); });
    return s;
  }
  function wrongKey(q) { return q.id + '|' + String(q.prompt).slice(0, 60) + '|' + figSig(q); }
  /* 旧错题快照补题图（2026-12-20）：nav 旧题与补图前的 read.sensorpoint 错题没有 fig / figBefore，
     回炉时看不到图。按题干补回；fig 变了 wrongKey 跟着变，要重排 key，撞上已有新条目就合并调度字段（同 merge.mjs 口径）。 */
  function repairWrongBook(map) {
    var n = 0;
    Object.keys(map || {}).forEach(function (k) {
      var w = map[k]; if (!w) return;
      var p = PT.navFigPatch(w) || PT.sensorFigPatch(w);
      if (!p) return;
      var oldSig = w.fig ? JSON.stringify(w.fig) : '';
      w.fig = p.fig;
      if (p.figBefore !== undefined) w.figBefore = p.figBefore; else delete w.figBefore;
      if ((w.fig ? JSON.stringify(w.fig) : '') !== oldSig) {
        var nk = wrongKey(w);
        if (nk !== k) {
          var ex = map[nk];
          delete map[k];
          if (ex) {
            Object.keys(w).forEach(function (f) { if (ex[f] == null || ex[f] === '') ex[f] = w[f]; });
            ex.ts = Math.min(ex.ts || Infinity, w.ts || Infinity);
            ex.due = Math.min(ex.due || Infinity, w.due || Infinity);
            ex.n = Math.max(ex.n || 1, w.n || 1);
          } else map[nk] = w;
        }
      }
      n++;
    });
    return n;
  }
  /* 物理最短有效用时：算到底/作图判断 10 秒，认模型/认量/读数 3 秒 */
  function minSecOf(q) {
    if (q.minSec) return q.minSec;   /* 题目自带档位（导航快速练习的计算题按 10 秒） */
    var mod = q.mod || '', kind = q.kind || '';
    return (mod === 'calc' || mod === 'draw' || kind === 'armdraw') ? 10 : 3;
  }
  function reviewAnswer(q, ok, sec, qid) {
    var R = window.__ltReview, k = wrongKey(q), w = DB.wrong[k], now = Date.now();
    if (R.migrate(w, now)) save();
    if (!ok) {
      if (!w) {
        w = {
          id: q.id, qid: qid, mod: q.mod || S.sess.mod, kind: q.kind, title: q.title, prompt: q.prompt,
          fields: q.fields, explain: q.explain, tip: q.tip, kp: q.kp, fig: q.fig, figBefore: q.figBefore,
          /* 卷面出处随题存下来：从错题本回炉时才能继续显示「卷面／答题卡作答／正确」并进详解 */
          ref: q.ref, refLabel: q.refLabel, mine: q.mine, right: q.right, minSec: q.minSec,
          /* 手绘题回炉要重建画板与正确画法图，否则 drawArmPad 拿不到 fig 会渲染空 */
          drawFig: q.drawFig, answerFig: q.answerFig
        };
        DB.wrong[k] = w;
      }
      if (qid && !w.qid) w.qid = qid;   /* 旧条目补 qid，供历史错题清单匹配 */
      R.onWrong(w, now);
      return;
    }
    /* 补位题（还没到期）：答对只记一下时间，不加连对也不清零、不重排 due */
    if (S.early) { R.practice(w, true, now); return; }
    var sig = { sec: sec, minSec: minSecOf(q), hint: !!S.hint, fixed: false };
    var act = R.onPass(w, sig, now);
    if (act === 'mastered') delete DB.wrong[k];
  }

  function renderWrong() {
    var ws = Object.keys(DB.wrong).map(function (k) { return DB.wrong[k]; }).sort(function (a, b) { return a.due - b.due; });
    var head = h('div', { class: 'card' },
      h('div', { class: 'row' }, h('h2', { style: 'margin:0;font-size:19px' }, '错题本'), h('span', { class: 'pill' }, ws.length + ' 道')),
      h('p', { class: 'muted small', style: 'margin:6px 0 0' }, '答错的题自动进本；按 1 / 3 / 7 / 14 天档位回炉，到期后连续 2 次答对才算掌握（看提示/秒答不算）。')
    );
    head.appendChild(h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn btn-primary', onclick: startWrong }, '回炉到期的'),
      h('button', { class: 'btn', onclick: function () { go('report'); } }, '看报告')
    ));
    app.appendChild(head);
    var card = h('div', { class: 'card' });
    if (!ws.length) card.appendChild(h('div', { class: 'empty' }, '还没有错题。做几题吧。'));
    ws.forEach(function (w) {
      var dueTxt = window.__ltReview.statusText(w);
      card.appendChild(h('div', { class: 'wrongitem' },
        h('div', { class: 'wt' }, String(w.prompt).replace(/<br\s*\/?>/g, ' ').slice(0, 90) + '…'),
        h('div', { class: 'small muted' }, dueTxt + ' · 错过 ' + (w.n || 1) + ' 次'),
        h('button', { class: 'btn btn-sm', onclick: (function (ww) { return function () { startOneWrong(ww); }; })(w) }, '重做')
      ));
    });
    app.appendChild(card);
  }

  /* ---------- 本轮总结 ---------- */
  function renderSummary() {
    var s = S.sess;
    var mins = Math.max(1, Math.round((Date.now() - s.t0) / 60000));
    /* 专练未覆盖会提前收尾：分母按实际做了几题算，别显示 7/10 好像欠了 3 题；
       跳过的也不进分母（跳过不是答错） */
    var total = s.coveredOut ? s.done : s.total;
    var answered = Math.max(0, total - (s.skipped || 0));
    app.appendChild(h('div', { class: 'card', style: 'text-align:center;padding:28px 18px' },
      h('div', { style: 'font-size:44px;line-height:1.1' }, s.right === total ? '🎉' : (s.right / (total || 1) >= .6 ? '👍' : '💪')),
      h('h2', { style: 'margin:8px 0 4px' }, s.right + ' / ' + (answered || total) + ' 全对'),
      h('p', { class: 'muted' }, '用时约 ' + mins + ' 分钟 · 正确率 ' + pct(s.right, Math.max(1, answered || total)) + '%' +
        (s.skipped ? ' · 跳过 ' + s.skipped + ' 题（明天再来' + (s.supplemented ? '，已顺补 ' + s.supplemented + ' 题' : '') + '）' : '') +
        (s.coveredOut ? ' · 这个范围里没做过的题已经做完了' : '')),
      h('div', { class: 'row', style: 'justify-content:center;margin-top:16px' },
        h('button', { class: 'btn btn-primary', onclick: function () {
          if (s.mode === 'nocover') startNocover(s.mod, s.kind);
          else if (s.mod === 'wrong') startWrong();
          else if (s.daily) startDaily(s.mod);      /* 今日题单：进下一轮（换一批没练过的题型） */
          else startSession(s.mod, s.kind, s.total);
        } }, s.daily ? '下一轮' : '再来一轮'),
        h('button', { class: 'btn', onclick: function () { go('today'); } }, '回今日')
      )
    ));
    var tips = [];
    if (total && s.right / total < .6) tips.push('正确率偏低：先点「例题」看一遍完整解答，再独立做一遍。');
    if (s.mod === 'calc' && s.right / total < .8) tips.push('「算到底」的目标是一次算对：选公式 → 指认量 → 代入，三步各写一行。');
    if (s.mod === 'amount' && s.right / total < .8) tips.push('认量的关键是先圈出题目里的 m、Δt、h、s、n，再动笔。');
    if (tips.length) app.appendChild(h('div', { class: 'card' }, h('b', null, '下一步'), tips.map(function (t) { return h('p', { class: 'small' }, '· ' + t); })));
  }

  /* ---------- 报告 ---------- */
  function renderReport() {
    var recs = DB.recs;
    var allMods = PT.modules.concat([PT.navModule]);   /* 导航快速练习也进报告，但不进今日任务 */
    var ok = recs.filter(function (r) { return r.ok; }).length;
    var secs = recs.reduce(function (a, r) { return a + (r.sec || 0); }, 0);
    app.appendChild(h('div', { class: 'grid' },
      statCard('累计题数', recs.length),
      statCard('总正确率', recs.length ? pct(ok, recs.length) + '%' : '—'),
      statCard('累计用时', recs.length ? fmtSec(secs) : '—'),
      statCard('看提示做题', recs.filter(function (r) { return r.hint; }).length),
      statCard('错题本', Object.keys(DB.wrong).length)
    ));

    /* 知识覆盖面：分母 = 每个题型的「不同情境数」（core 的 SKELS），按模块汇总 */
    var covDone = 0, covPool = 0, covLegacy = 0, covRows = h('div');
    allMods.forEach(function (m) {
      var c = coverOfMod(m);
      covLegacy += c.legacy || 0;
      if (c.pool) { covDone += c.done; covPool += c.pool; }
      covRows.appendChild(h('div', { style: 'margin-top:10px' },
        h('div', { class: 'row' }, h('b', { class: 'small' }, m.icon + ' ' + m.name), h('span', { class: 'grow' }),
          h('span', { class: 'small muted' }, c.pct == null ? '不限量 · 已练 ' + c.done : c.done + ' / ' + c.pool + ' · ' + c.pct + '%')),
        h('div', { class: 'bar', style: 'margin-top:4px' },
          h('i', { style: 'width:' + (c.pct || 0) + '%' }))));
    });
    app.appendChild(h('div', { class: 'card' },
      h('h3', { style: 'margin-top:0' }, '知识覆盖面（见过多少个不同情境）'),
      h('p', { class: 'small muted', style: 'margin:0 0 4px' },
        '全科 ' + covDone + ' / ' + covPool + ' 个情境（' + pct(covDone, covPool || 1) + '%）。分母是每个题型的「不同情境数」——' +
        '题干抹平数字后去重：同一句话换十几次数值只算一个情境，所以这个百分比涨得动，也更能看出哪里没见过。' +
        '纯数字随机的题型不计百分比。' +
        (covLegacy ? '另有 ' + covLegacy + ' 条早期记录没有情境指纹，不知道属于哪个情境，未计入分子。' : '')),
      covRows));

    /* 主视图：5 类断点命中率 */
    var t = h('table', { class: 'tb' },
      h('tr', null, h('th', null, '断点'), h('th', { class: 'n' }, '题数'), h('th', { class: 'n' }, '正确率'), h('th', { class: 'n' }, '平均用时')));
    allMods.forEach(function (m) {
      var rs = recs.filter(function (r) { return r.mod === m.id; });
      var o = rs.filter(function (r) { return r.ok; }).length;
      t.appendChild(h('tr', null,
        h('td', null, m.icon + ' ' + m.name),
        h('td', { class: 'n' }, rs.length || '—'),
        h('td', { class: 'n' }, rs.length ? pct(o, rs.length) + '%' : '未练'),
        h('td', { class: 'n' }, rs.length ? fmtSec(rs.reduce(function (a, r) { return a + r.sec; }, 0) / rs.length) : '—')
      ));
    });
    app.appendChild(h('div', { class: 'card', style: 'margin-top:16px' }, h('h3', { style: 'margin-top:0' }, allMods.length + ' 类断点命中率'), t));

    /* 按题型（≥5 题才显示） */
    var byKind = {};
    recs.forEach(function (r) { var k = r.kn || r.kind; (byKind[k] = byKind[k] || []).push(r); });
    var rows = Object.keys(byKind).filter(function (k) { return byKind[k].length >= 5; })
      .sort(function (a, b) {
        var ra = byKind[a].filter(function (r) { return r.ok; }).length / byKind[a].length;
        var rb = byKind[b].filter(function (r) { return r.ok; }).length / byKind[b].length;
        return ra - rb;   /* 弱项（正确率低）排前面 */
      });
    var t2 = h('table', { class: 'tb' },
      h('tr', null, h('th', null, '题型'), h('th', { class: 'n' }, '题数'), h('th', { class: 'n' }, '正确率')));
    rows.forEach(function (k) {
      var rs = byKind[k], o = rs.filter(function (r) { return r.ok; }).length;
      t2.appendChild(h('tr', null, h('td', null, k), h('td', { class: 'n' }, rs.length), h('td', { class: 'n' }, pct(o, rs.length) + '%')));
    });
    if (!rows.length) t2.appendChild(h('tr', null, h('td', { colspan: 3, class: 'muted small' }, '每个题型练满 5 题后显示')));
    app.appendChild(h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, '按题型（弱项在前）'), t2));

    /* 近 7 天 */
    var days = [], maxN = 1;
    for (var i = 6; i >= 0; i--) {
      var t0 = new Date(Date.now() - i * PT.DAY);
      var k = dayKey(t0.getTime());
      var n = recs.filter(function (r) { return dayKey(r.ts) === k; }).length;
      maxN = Math.max(maxN, n);
      days.push({ label: (t0.getMonth() + 1) + '/' + t0.getDate(), n: n });
    }
    var spark = h('div', { class: 'spark' });
    days.forEach(function (x) {
      spark.appendChild(h('div', { class: 'col' },
        h('i', { style: 'height:' + Math.max(2, Math.round(x.n / maxN * 52)) + 'px' }),
        h('span', null, x.label)
      ));
    });
    app.appendChild(h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, '近 7 天题数'), spark));

    /* 错题本最近 10 条 */
    var ws = Object.keys(DB.wrong).map(function (k) { return DB.wrong[k]; })
      .sort(function (a, b) { return b.ts - a.ts; }).slice(0, 10);
    var wc = h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, '错题本（最近 10 条）'));
    if (!ws.length) wc.appendChild(h('div', { class: 'empty' }, '还没有错题'));
    ws.forEach(function (w) {
      var dueTxt = window.__ltReview.statusText(w);
      wc.appendChild(h('div', { class: 'wrongitem' },
        h('div', { class: 'wt' }, String(w.prompt).replace(/<br\s*\/?>/g, ' ').slice(0, 80) + '…'),
        h('div', { class: 'small muted' }, dueTxt)
      ));
    });
    wc.appendChild(h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn btn-primary btn-sm', onclick: startWrong }, '回炉到期的'),
      h('button', { class: 'btn btn-sm', onclick: function () { go('wrong'); } }, '看全部错题')
    ));
    app.appendChild(wc);

    /* 历史错题清单：从 recs 聚合整学期曾错过的题（掌握后移出错题本仍留档） */
    var hist = window.__ltReview.everWrong(DB.recs, DB.wrong);
    var hc = h('div', { class: 'card' },
      h('h3', { style: 'margin-top:0' }, '曾经错过的题（期末复盘 · ' + hist.length + ' 道）'),
      h('p', { class: 'small muted', style: 'margin:0 0 8px' }, '按错次排序。移到「已掌握」的题仍留档；错题库已清的浏览器无历史，导出 JSON 可长期保存。'));
    if (!hist.length) hc.appendChild(h('div', { class: 'empty' }, '还没有答错的记录'));
    else {
      var ht = h('table', { class: 'tb' }, h('tr', null,
        h('th', null, '题目'), h('th', { class: 'n' }, '错/对'), h('th', null, '首错'), h('th', null, '末错'), h('th', null, '状态')));
      hist.forEach(function (e) {
        ht.appendChild(h('tr', null,
          h('td', null, e.label.slice(0, 40)),
          h('td', { class: 'n' }, e.wrong + '/' + e.okCount),
          h('td', null, window.__ltReview.dayText(e.firstWrongAt)),
          h('td', null, window.__ltReview.dayText(e.lastWrongAt)),
          h('td', null, e.inBook ? '在错题本' : '已掌握')));
      });
      hc.appendChild(ht);
    }
    app.appendChild(hc);

    /* 数据 */
    app.appendChild(h('div', { class: 'card' },
      h('h3', { style: 'margin-top:0' }, '数据'),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: exportJSON }, '导出 JSON'),
        h('button', { class: 'btn btn-sm', onclick: importJSON }, '导入 JSON'),
        h('button', { class: 'btn btn-sm', onclick: selfCheck }, '自检（120 题 × 全部题类）'),
        h('button', { class: 'btn btn-sm', style: 'color:#d93025', onclick: clearAll }, '清空记录')
      ),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'btn btn-sm', onclick: runSync }, '云同步（跨设备）'),
        h('button', { class: 'btn btn-sm btn-ghost', title: 'PAT 怎么生成', onclick: function () { alert(window.__ltSyncUI.patHelp); } }, 'PAT 是什么？'),
        h('input', { id: 'syncPat', type: 'password', placeholder: 'GitHub PAT（存本机）', style: 'flex:1;min-width:160px;padding:6px;border:1px solid var(--line);border-radius:8px' }),
        h('span', { id: 'syncMsg', class: 'small muted' })
      ),
      h('p', { class: 'small muted', style: 'margin-bottom:0' }, '记录只在本机浏览器（physTrain_v1）；清缓存 / 换设备前先导出，放进 学习记录/。')
    ));
  }

  function exportJSON() {
    var blob = new Blob([JSON.stringify(DB, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    var t = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = '物理训练记录-' + t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }
  function importJSON() {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files && inp.files[0]; if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var o = JSON.parse(String(fr.result));
          if (!o || o.v !== PT.VERSION || !Array.isArray(o.recs)) throw new Error('格式不对');
          /* 与云同步共用同一合并函数（merge.mjs 内联）；同份导入两次不翻倍。
             脚手架族 recs 带 kn 无 prompt，合并键取 prompt[:40]||kn，见 ADR-0007 决定 4。 */
          var before = DB.recs.length;
          var merged = window.__ltMerge.mergeRecords(DB, o);
          DB.recs = merged.recs;
          Object.keys(merged.wrong || {}).forEach(function (k) {
            var w = merged.wrong[k];
            if (!w || !Array.isArray(w.fields) || !w.fields.length || typeof w.due !== 'number') return;   /* 结构坏的错题跳过 */
            DB.wrong[k] = w;
          });
          repairWrongBook(DB.wrong);   /* 别的设备导出的旧错题快照可能也不带图 */
          var added = DB.recs.length - before;
          save(); render(); alert('已导入 ' + added + ' 条记录（重复的已跳过）');
        } catch (e) { alert('导入失败：' + e.message); }
      };
      fr.readAsText(f);
    };
    inp.click();
  }
  function runSync() {
    if (!window.__ltSyncUI) { alert('云同步组件未加载'); return; }
    var patEl = document.getElementById('syncPat');
    if (patEl && patEl.value) window.__ltSyncUI.setPAT(patEl.value);
    window.__ltSyncUI.run();
  }
  function selfCheck() {
    var t0 = Date.now();
    var r = PT.selfTest(120);
    alert('自检：' + r.count + ' 题 + ' + r.cases + ' 项边界用例，' +
      (r.fails.length ? r.fails.length + ' 处失败\n' + r.fails.slice(0, 8).join('\n') : '全部通过') +
      '\n用时 ' + (Date.now() - t0) + ' ms');
  }
  function clearAll() {
    if (!confirm('清空所有记录和错题？建议先导出。')) return;
    DB = blankDB(); save(); render();
  }

  /* ---------- 启动 ---------- */
  Array.prototype.forEach.call(tabs.children, function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('data-go');
      go(v);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || S.view !== 'practice' || S.example) return;
    /* 焦点在按钮上（选项/提交/下一题）时回车属于按钮自己：浏览器会派发 click。
       抢先 preventDefault + submit 会吃掉选项的 click，出现「选了却判空」（2026-11-26 修）。 */
    if (e.target && String(e.target.tagName || '').toUpperCase() === 'BUTTON') return;
    e.preventDefault();
    if (!S.answered) { submit(); return; }
    if (S.fix && !S.fix.ok) { submitFix(); return; }
    if (S.answeredAt && Date.now() - S.answeredAt < 600) return;   /* 刚提交，先让学生看解析 */
    next();
  });
  /* 段三：云同步适配层注入宿主接口（DB 读写/通知），报告页「云同步」按钮触发 runSync */
  if (window.__ltSyncUI) window.__ltSyncUI.init({
    getDB: function () { return DB; },
    setDB: function (d) { DB = d; repairWrongBook(DB.wrong); save(); render(); },
    notify: function (msg) { var el = document.getElementById('syncMsg'); if (el) el.textContent = msg; }
  });
  (function boot() {
    var hash = location.hash || '';
    var m = hash.match(/view=([a-z]+)/);
    var v = m && m[1];
    var allowed = { today: 1, model: 1, amount: 1, calc: 1, draw: 1, read: 1, nav: 1, wrong: 1, report: 1 };
    go(allowed[v] ? v : 'today');
    /* 快捷导航深链：#view=calc&kind=csolve[&act=example][&n=6]
       act=example 先看例题；n 限定题量（1–20，默认 6 / 作图 4）。
       只认模块里真实存在的题型，非法参数静默落回模块页，不让外部链接把做题状态搞坏。 */
    if (['model', 'amount', 'calc', 'draw', 'read'].indexOf(v) < 0) return;
    var km = hash.match(/kind=([A-Za-z0-9_]+)/);
    if (!km) return;
    var mod = PT.moduleById(v);
    if (!mod || !(mod.kinds || []).some(function (k) { return k.id === km[1]; })) return;
    var am = hash.match(/act=([a-z]+)/);
    if (am && am[1] === 'example') { startExample(v, km[1]); return; }
    var nm = hash.match(/n=(\d+)/);
    startSession(v, km[1], nm ? Math.min(20, Math.max(1, parseInt(nm[1], 10))) : (v === 'draw' ? 4 : 6));
  })();

  /* 调试/自测钩子：不参与界面，供 node 里的 DOM 桩测试使用 */
  window.__pt = {
    S: S, db: function () { return DB; }, MT: PT, PT: PT,
    startSession: startSession, startWrong: startWrong, startOneWrong: startOneWrong, startExample: startExample,
    startDaily: startDaily, planRound: dayPlan, planPeek: planPreview, roundOf: roundOf, hist: histOf,
    skipWrong: skipWrong, repairWrongBook: repairWrongBook,
    startArmFocus: startArmFocus, startNocover: startNocover,
    cover: coverOf, coverMod: coverOfMod,
    importJSON: importJSON, clearAll: clearAll,
    submit: submit, submitFix: submitFix, next: next, go: go, render: render,
    exportJSON: exportJSON, selfCheck: selfCheck
  };
})();
