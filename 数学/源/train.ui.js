(function () {
  'use strict';
  var KEY = 'mathtrain_v1';
  /* 今日题单规则版本：改了 planForDay 的选题口径就 +1，让当天冻结的旧题单作废重算 */
  var PLAN_V = 2;
  var app = document.getElementById('app');
  var tabs = document.getElementById('tabs');

  /* ---------- 存储 ---------- */
  function devId() { return window.__ltSyncUI ? window.__ltSyncUI.deviceId() : undefined; }
  function blankDB() { return { v: MT.VERSION, deviceId: devId(), recs: [], wrong: {}, days: {}, meta: { created: Date.now() } }; }
  /* 记录有两个写入方：本机 UI 和云同步回写。任何一方写坏一个字段（recs 变成字符串、
     wrong 变成数组）都不能让整站白屏，所以统一过一遍规整，坏的条目直接丢弃。 */
  function normalizeDB(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return blankDB();
    var out = { v: MT.VERSION, deviceId: o.deviceId || devId(), recs: [], wrong: {}, days: {}, meta: {} };
    if (Array.isArray(o.recs)) {
      out.recs = o.recs.filter(function (r) { return r && typeof r === 'object' && !Array.isArray(r) && typeof r.ts === 'number'; });
    }
    if (o.wrong && typeof o.wrong === 'object' && !Array.isArray(o.wrong)) {
      Object.keys(o.wrong).forEach(function (k) {
        var w = o.wrong[k];
        if (w && typeof w === 'object' && !Array.isArray(w)) out.wrong[k] = w;
      });
    }
    if (o.days && typeof o.days === 'object' && !Array.isArray(o.days)) {
      Object.keys(o.days).forEach(function (k) {
        var d = o.days[k];
        if (!d || typeof d !== 'object') return;
        out.days[k] = { qs: Array.isArray(d.qs) ? d.qs.filter(function (q) { return q && typeof q === 'object'; }) : [] };
      });
    }
    if (o.meta && typeof o.meta === 'object' && !Array.isArray(o.meta)) {
      out.meta = o.meta;
      var dp = out.meta.dayPlan;
      if (dp && (typeof dp !== 'object' || !dp.rounds)) delete out.meta.dayPlan;
    }
    return out;
  }
  var DB = (function () {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankDB();
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || o.v !== MT.VERSION) {
        try { localStorage.setItem(KEY + '.bak', raw); } catch (e2) { }   /* 旧版本先留备份，再重置 */
        return blankDB();
      }
      var n = normalizeDB(o);
      if (!n.deviceId && window.__ltSyncUI) n.deviceId = devId();   /* 旧记录补 deviceId */
      return n;
    } catch (e) { return blankDB(); }
  })();
  var SAVE_FAIL = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(DB)); SAVE_FAIL = false; }
    catch (e) { SAVE_FAIL = true; }
  }
  /* 当天题单：按「轮 × 模块」冻结。
     round 0 是「今日任务」卡上那套；同一个模块做完一轮再点「再来」进入下一轮，
     下一轮用当时的覆盖度重新选题（所以会换一批没练过的题型），各自冻结互不干扰。
     同一天中途退出再进，还是原来那一轮 —— 「一天一套」防的是刷新换题，不是禁止再练一轮。

     为什么冻结粒度是「模块」而不只是「轮」：各模块做完一轮的时刻不同。A 模块先做完第 0 轮时
     冻住的第 1 轮计划，不含 B 模块随后做完第 0 轮的作答；B 若复用这份计划，就会把它刚练过的
     题型再出一遍。按模块各冻一份，每个模块拿到的都是「它自己要开始这一轮那一刻」的覆盖度。
     存的是整份计划（各模块的 slice 都在里面），多占几 KB，换来 dailyQueue/planForDay 签名不用动。 */
  function dayPlan(round, modId) {
    var d = today();
    round = round || 0;
    if (!DB.meta || typeof DB.meta !== 'object') DB.meta = {};
    var store = DB.meta.dayPlan;
    if (!store || store.day !== d || !store.rounds) store = DB.meta.dayPlan = { day: d, rounds: {} };
    var key = round + '|' + modId;
    var plan = store.rounds[key];
    /* v 对不上就重算：改选题规则后，冻结着的旧题单要让位给新规则（否则用户看不到变化） */
    if (plan && plan.v === PLAN_V) return plan;
    plan = MT.planForDay(round ? d + '#' + round : d, weakKind(), histOf());
    plan.round = round;
    store.rounds[key] = plan;
    save();
    return plan;
  }
  /* 只读预览：卡片上「这一轮练什么」用它。
     没有冻结过就现算一份**不落盘**的 —— 渲染时不能把下一轮提前冻死，
     否则用户看完卡片又练了几题、点「再来」用的还是渲染那一刻的旧计划。
     落盘只在 startDaily 里发生（那一刻才是真的开这一轮）。 */
  function planPreview(round, modId) {
    var store = DB.meta && DB.meta.dayPlan;
    var frozen = store && store.day === today() && store.rounds && store.rounds[round + '|' + modId];
    if (frozen && frozen.v === PLAN_V) return frozen;
    var p = MT.planForDay(round ? today() + '#' + round : today(), weakKind(), histOf());
    p.round = round;
    return p;
  }
  /* 今天某个模块已经答了几题（只算「今日题单」的题；专项 3 题 / 板块随机不算进度） */
  function dailyDone(modId) {
    var done = 0;
    todayRecs().forEach(function (r) { if (r.daily && r.mod === modId) done++; });
    return done;
  }
  /* 今天某个模块已经做完几轮：题量按「今日任务」的固定配比算（6 / 8 / 3） */
  var DAILY_N = { drill: 6, write: 8, entry: 3 };
  function roundOf(modId) {
    var n = DAILY_N[modId] || 6;
    return Math.floor(dailyDone(modId) / n);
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
  function dayKey(ts) { var t = new Date(ts); return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate(); }
  function today() { return dayKey(Date.now()); }
  /* 日期键是 YYYY-M-D（不补零）：字符串排序会把 11-9 排到 11-10 后面，这里按真实日期比较 */
  function dayOrd(k) { var p = String(k).split('-'); return Date.UTC(+p[0], (+p[1]) - 1, +p[2]); }
  function dayKeys() { return Object.keys(DB.days).sort(function (a, b) { return dayOrd(a) - dayOrd(b); }); }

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
      if (Array.isArray(kid)) { kid.forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === 'string' || typeof x === 'number' ? document.createTextNode(String(x)) : x); }); }
      else e.appendChild(typeof kid === 'string' || typeof kid === 'number' ? document.createTextNode(String(kid)) : kid);
    }
    return e;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  /* 题号标签：数字 →「第 5 题」；非数字（附加题的「附加」）→「附加题」 */
  function qnoLabel(no, fallback) {
    var s = (no == null || no === '') ? (fallback == null ? '?' : String(fallback)) : String(no);
    return /^\d+$/.test(s) ? ('第 ' + s + ' 题') : (s + '题');
  }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function fmtSec(s) { s = Math.round(s); return s < 60 ? s + ' 秒' : Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒'; }
  function todayRecs() { var t = today(); return DB.recs.filter(function (r) { return dayKey(r.ts) === t; }); }

  /* ---------- 状态 ---------- */
  var S = { view: 'today', sess: null, q: null, res: null, answered: false, choice: {}, hint: false, t0: 0, mode: 'new', draft: null, lastVals: null, scratch: false, fix: null, example: false, dontKnow: false,
    /* 讲题（答错后一步一停）：steps 一律来自 MT.teachOf(q)，UI 不自己判断该用哪种。
       只有这一个「走完」标志 S.walk.done —— 不要再加 S.walkDone，两处状态必然不同步。 */
    walk: null };

  /* ---------- 路由 ---------- */
  var VIEWS = { today: renderToday, write: renderModule, entry: renderModule, drill: renderModule, quiz: renderModule, report: renderReport, practice: renderPractice, summary: renderSummary };
  function go(view) { S.view = view; render(); window.scrollTo(0, 0); }
  function render() {
    clear(app);
    var fn = VIEWS[S.view] || renderToday;
    try {
      fn();
    } catch (err) {
      /* 单页渲染炸掉不能整站白屏：把错误摊在页面上，并给两条自救路径 */
      clear(app);
      app.appendChild(renderCrash(err));
    }
    if (SAVE_FAIL) {
      app.appendChild(h('div', { class: 'fb bad', style: 'margin-top:10px' },
        '⚠ 记录没能存进本机（隐私模式或空间满）：刷新后会丢，请先「报告 → 导出 JSON」。'));
    }
    Array.prototype.forEach.call(tabs.children, function (b) {
      b.classList.toggle('active', b.getAttribute('data-go') === S.view || (S.view === 'practice' && b.getAttribute('data-go') === S.sess.mod));
    });
  }
  function renderCrash(err) {
    var box = h('div', { class: 'card' });
    box.appendChild(h('h2', { style: 'margin:0 0 6px' }, '这一页没画出来'));
    box.appendChild(h('div', { class: 'small muted' },
      '本机记录里可能有一条坏数据。先导出备份，再重置本机记录：错题和打卡会清空，题目本身不受影响。'));
    box.appendChild(h('pre', { class: 'small', style: 'white-space:pre-wrap;margin:8px 0;color:#b3261e' },
      String((err && (err.stack || err.message)) || err)));
    box.appendChild(h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn', onclick: function () { try { exportJSON(); } catch (e) { alert('导出也失败了：' + e.message); } } }, '导出备份 JSON'),
      h('button', {
        class: 'btn', onclick: function () {
          if (!window.confirm('确定重置本机记录？建议先导出备份。')) return;
          try { localStorage.setItem(KEY + '.bak', localStorage.getItem(KEY) || ''); } catch (e) { }
          DB = blankDB(); S.view = 'today'; S.sess = null; S.q = null; S.example = false; S.mode = 'new';
          save(); render();
        }
      }, '重置本机记录')));
    return box;
  }

  /* ---------- 今日 ---------- */
  function renderToday() {
    var tr = todayRecs();
    var plan = planPreview(0, 'drill');   /* 规则卡与「约 25 分钟」只取第 0 轮的配比文案：与模块/轮次无关 */
    var META = {
      drill: { sub: '6 题 · 5 分钟 · ' },
      write: { sub: '8 题 · 10 分钟 · ' },
      entry: { sub: '3 题 · 8 分钟 · ' }
    };
    /* 顺序由 MT.modules 决定，这里只配题量与说明；daily:false 的临时项目（小测错题）不进今日任务。
       副标题直接列「这一轮会做的题型名」，取当前轮（做完一轮再回来，卡片上写的已经是下一轮的题型）。 */
    var tasks_plan = MT.modules.filter(function (m) { return m.daily !== false; }).map(function (m) {
      var x = META[m.id] || { sub: '' };
      var mp = planPreview(roundOf(m.id), m.id);
      var n = (mp[m.id] && mp[m.id].n) || DAILY_N[m.id] || 6;
      var sub = x.sub + ((mp[m.id] && (mp[m.id].brief || mp[m.id].note)) || '');
      return { mod: m.id, n: n, label: m.name, sub: sub, go: m.id };
    });
    var dueN = window.__ltReview.dueList(DB.wrong).length;
    tasks_plan.push({ mod: 'wrong', n: Math.max(1, dueN), label: '错题回炉',
      sub: (dueN ? '到期 ' + dueN + ' 题 · 清零才打勾' : '已清零 · 暂无到期') + ' · 1/3/7/14 天', go: 'wrong' });
    var done = {};
    tasks_plan.forEach(function (p) { done[p.mod] = p.mod === 'wrong' ? 0 : dailyDone(p.mod); });
    tr.forEach(function (r) { if (r.mode === 'wrong') done.wrong++; });

    var tasks = h('div', { class: 'card' });
    tasks.appendChild(h('div', { class: 'row' }, h('h2', { style: 'margin:0;font-size:18px' }, '今日任务'),
      h('span', { class: 'pill' }, '约 25 分钟'),
      h('span', { class: 'pill' + (plan.weak ? ' warn' : '') }, plan.weak ? '弱项覆盖' : '今天这一套')));
    tasks.appendChild(h('div', { class: 'small muted', style: 'margin-top:4px' }, '顺序：热身 → 写式 → 入口 → 错题。四个都做，不用等一个练熟。'));
    tasks_plan.forEach(function (p, i) {
      /* 进度按「当前这一轮」算：全天累计 done 可能已经跨了几轮（8/8 之后又做了 2/8），
         直接拿累计值和 n 比，会把第 1 轮的 2/8 误判成「做完」。 */
      var cur = done[p.mod] % p.n;
      /* 错题回炉以「到期清零」为准：做 1 道不等于完成，也不按 n=1 取模打勾 */
      var isDone = p.mod === 'wrong' ? (dueN === 0) : (done[p.mod] > 0 && cur === 0);
      /* 练一半退出：按钮写「继续」，进去只出没做过的那几题（startDaily 按本轮已答 sig 过滤） */
      var started = cur > 0;
      var row = h('div', { class: 'task' + (isDone ? ' done' : '') },
        h('div', { class: 'no' }, isDone ? '✓' : String(i + 1)),
        h('div', { class: 'tt' }, h('b', null, p.label), h('span', null, p.sub),
          started && !isDone ? h('span', { class: 'muted small', style: 'display:block;margin-top:2px' },
            '已做 ' + cur + '/' + p.n + '，还剩 ' + (p.n - cur) + ' 题') : null),
        h('button', {
          class: 'btn btn-sm ' + (isDone ? '' : 'btn-primary'), onclick: function () {
            if (p.go === 'wrong') startWrong(); else startDaily(p.go);
          }
        }, isDone ? '再来' : (started ? '继续' : '开始'))
      );
      tasks.appendChild(row);
    });
    app.appendChild(tasks);

    /* 今日任务的规则：写在页面上，不藏在代码里 */
    app.appendChild(h('div', { class: 'card', style: 'margin-top:12px' },
      h('div', { class: 'small' }, h('b', null, '今日任务的规则')),
      h('ul', { class: 'small muted', style: 'margin:6px 0 0;padding-left:20px' },
        h('li', null, '一轮一套：题目由「日期种子」生成，同一轮打开几次都是同一套（中途退出能接着做，只出没做过的那几题，不会把做过的再放一遍）。凑满一轮再点「再来」，会按最新覆盖度重新选题——换一批题型，题目也换成没练过的情境。'),
        h('li', { title: plan.note }, '今天的配比：基础快练 6 题 · 写解析式 8 题 · 大题前两步 3 题 · 错题回炉按到期；' +
          '具体练哪些题型，看每张卡片的副标题。'),
        h('li', null, '选题按覆盖度排队：练过的情境少的题型先上（没练过的排最前），练得一样少就选最久没练的；不再按日期轮换 —— 隔一周才练一次，轮换等于每次都在同一批题型里打转。'),
        h('li', null, '弱项优先：最近一轮写解析式有错题，那一类多给 1 题，顶掉「除它以外练得最多」的那一类；除它以外都还没练过时保持 8 类各 1，不为加题砍掉新题型。'),
        h('li', null, '难度顺序：因式分解 → 解方程 → 其余按章节序；写解析式按顶点式 → 交点式 → 反比例 → 线段 → 分段 → 利润 → 拱桥 → 对称轴。'),
        h('li', null, '同一套内题干不重复；错题按 1/3/7/14 天档位回炉，到期后连续 2 次答对才算掌握（看提示/秒答不算）；低分题型优先排到队首，回炉任务以「到期清零」为准，做 1 道不算完成；跳过几天不累计欠账。'),
        h('li', null, '「小测错题」是两条小测卷的错题合集（11.18 限时练习 + 11.25 圆2 周三练习卷），按基础题/进阶题分组；每题都能点「不会」看原题截图 + 分步解法 + 考点，不计入上面 4 个任务。')
      )
    ));

    var stats = h('div', { class: 'grid', style: 'margin-top:12px' },
      statCard('今日题数', tr.length),
      statCard('今日正确率', tr.length ? pct(tr.filter(function (r) { return r.ok; }).length, tr.length) + '%' : '—'),
      statCard('错题待回炉', window.__ltReview.dueList(DB.wrong).length)
    );
    app.appendChild(stats);

    var mods = h('div', { class: 'grid', style: 'margin-top:16px' });
    MT.modules.forEach(function (m) {
      var cm = coverOfMod(m);
      var card = h('div', { class: 'module' },
        h('div', { class: 'mh' }, h('span', null, m.icon), h('b', null, m.name)),
        h('div', { class: 'desc' }, m.desc),
        h('div', { class: 'kinds' }, (m.kinds || m.items.map(function (x) { return { name: x.title }; })).slice(0, 5).map(function (k) { return h('span', { class: 'kind' }, k.name); })),
        /* 本次新增考点单独一行：不然 slice(0,5) 会把新题型挡在导航卡片外面 */
        m.newKp ? h('div', { class: 'kinds' }, [h('span', { class: 'small muted' }, '本次新增考点：')].concat(
          m.newKp.map(function (n) { return h('span', { class: 'kind' }, n); }))) : null,
        (cm.pool ? covLine(cm) : null),
        h('div', { class: 'row', style: 'margin-top:auto' },
          h('button', { class: 'btn btn-primary btn-sm', onclick: function () { startSession(m.id, null, m.id === 'entry' ? 3 : 8); } }, '开始'),
          h('button', { class: 'btn btn-sm', onclick: function () { startExample(m.id, lastKindOf(m.id)); } }, '看例题')
        )
      );
      mods.appendChild(card);
    });
    app.appendChild(mods);

    var note = h('div', { class: 'card', style: 'margin-top:16px' },
      h('div', { class: 'small' }, h('b', null, '怎么用')),
      h('ul', { class: 'small muted', style: 'margin:6px 0 0;padding-left:20px' },
        h('li', null, '不用等一个练熟再下一个：四个每天都做，顺序就是上面 1→2→3→4。'),
        h('li', null, '不会就点「提示」，提示不扣分，但会记录。'),
        h('li', null, '答错要订正：照着解析把正确答案再填一遍，对了才能下一题。'),
        h('li', null, '第一次做某类题，先点「例题」看一遍完整解答。'),
        h('li', null, '直接打字：整数、小数、1/2 都行；负号写分子前、分母前都算对。'),
        h('li', null, '打草稿点「草稿纸」；想手写就用系统输入法的手写模式。'),
        h('li', null, '时间不够：砍基础快练，保「写解析式 + 大题前两步」。')
      )
    );
    app.appendChild(note);
  }
  function statCard(label, val) { return h('div', { class: 'stat' }, h('span', null, label), h('b', null, String(val))); }

  /* ---------- 模块首页 ---------- */
  function renderModule() {
    var m = MT.moduleById(S.view);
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
    /* 讲题档位覆盖量：C 档（图解讲题）有几个题型，一眼看出铺了多少。
       只读注册表的 teach 字段，不扫题库 —— 扫 3000 个 seed 会卡住模块页。 */
    if (m.kinds) {
      var cN = m.kinds.filter(function (k) { return k.teach === 'C'; }).length;
      head.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px' },
        '讲题档位：图解讲题（C 档）' + cN + ' / ' + m.kinds.length + ' 个题型' +
        (cN ? '' : '（这一科还没铺 C 档）')));
    }
    app.appendChild(head);
    /* 小测错题：把「这次丢在哪」摊在模块页顶部——错因归类比多做几道题更有用 */
    if (m.diag && m.diag.length) {
      var dg = h('div', { class: 'card', style: 'margin-top:12px' },
        h('div', { class: 'row' }, h('h2', { style: 'margin:0;font-size:16px' }, '这次小测的诊断'),
          h('span', { class: 'pill' }, '错因归类')));
      var dul = h('ul', { class: 'small', style: 'margin:8px 0 0;padding-left:20px' });
      m.diag.forEach(function (line) { dul.appendChild(h('li', { html: escLt(line) })); });
      dg.appendChild(dul);
      app.appendChild(dg);
    }
    /* 分组抽象：kinds（生成器题型）和 items（固定得分点）都按 group 切板块。
       这样大题前两步也能看到全部题型、单独练某一题、按板块随机练。 */
    var isItems = !m.kinds;
    var cards = m.kinds || m.items.map(function (it) {
      return { id: it.id, name: it.title, group: it.group || '' };
    });
    var groups = [], byGroup = {};
    cards.forEach(function (k) {
      var g = k.group || '';
      if (!byGroup[g]) { byGroup[g] = []; groups.push(g); }
      byGroup[g].push(k);
    });
    var showGroupHead = groups.length > 1 || (groups.length === 1 && groups[0] !== '');
    function randomBtn(arr) {
      return h('button', { class: 'btn btn-sm btn-random', onclick: function () { startGroupRandom(m.id, arr); } }, '当前板块随机题练习');
    }
    /* 模块头按「题型」统计未练数：判据是 kindStat 的非回炉记录数，不是情境覆盖。
       纯数字随机题型（SKELS -1）没有情境池，老记录也没有 skel，用 done 会把练过的误判成没练。 */
    var freshN = kindIdsOf(m).filter(function (id) { return kindStat(m.id, id).n === 0; }).length;
    head.appendChild(h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn btn-primary', onclick: function () { startSession(m.id, null, m.id === 'entry' ? 3 : 8); } }, '开始一轮'),
      h('button', { class: 'btn', onclick: function () { startExample(m.id, lastKindOf(m.id)); } }, '先看例题'),
      (!showGroupHead) ? randomBtn(cards) : null,
      (freshN > 0 ? h('button', { class: 'btn', onclick: function () { startFreshKinds(m.id); } },
        '练没练过的题型（' + freshN + '）') : null)
    ));
    head.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px' },
      isItems
        ? '「开始一轮」从全部得分点混抽 3 个；每个得分点可单独练 1 题；板块标题右侧按该板块每个得分点各出 1 题。「练没练过的题型」专挑还没练过的得分点；随机题练习可点「跳过此题（换一道）」。'
        : ('「开始一轮」按题型混抽（每次不同）；每个题型可以单独连做 3 题（专项）。' +
           '「练没练过的题型」从还没练过的题型里各抽 1 题（可点「跳过此题（换一道）」换同题型新题）；题型卡的「练没见过的情境」只出固定情境题型里没见过的情境。' +
           (showGroupHead ? '板块标题右侧「当前板块随机题练习」按该板块题型各出 1~2 题，尽量抽没做过的新题（优先新情境），不想做的可点「跳过此题（换一道）」。' : '「当前板块随机题练习」按本页题型各出 1~2 题，尽量抽没做过的新题（优先新情境），不想做的可点「跳过此题（换一道）」。'))
    ));
    var list = h('div', { style: 'margin-top:4px' });
    groups.forEach(function (g) {
      if (showGroupHead && g) list.appendChild(h('div', { class: 'gsec' },
        h('b', null, g),
        h('span', null, byGroup[g].length + (isItems ? ' 个得分点' : ' 个题型')),
        h('span', null, isItems ? '每个得分点 1 题' : '每种 1~2 题'),
        randomBtn(byGroup[g])
      ));
      var grid = h('div', { class: 'grid' });
      byGroup[g].forEach(function (k) {
        var st = kindStat(m.id, k.id);
        var c = coverOf(m.id, k.id);
        /* 小测错题里「只有一道原题」的题型（大体、概念辨析等）：专项 3 题会把同一题做三遍，
           改成「原题重做 1 题」；有变式的题型（情境/题干会换）才给 3 题。 */
        var redoOnly = (m.daily === false) && MT.kindPool(m.id, k.id) === 1;
        var runN = isItems ? 1 : (redoOnly ? 1 : 3);
        grid.appendChild(h('div', { class: 'module' },
          h('div', { class: 'mh' }, h('b', null, k.name),
            /* 档位标识：C 档（图解讲题）与「有题图」在题型卡上就能看出覆盖量 */
            (!isItems && k.teach === 'C' ? h('span', { class: 'pill figbadge c', style: 'margin-left:6px', title: '图解讲题（C 档）' }, '图') : null),
            h('span', { class: 'grow' }),
            h('button', { class: 'btn btn-ghost btn-sm', onclick: function () { startExample(m.id, k.id); } }, '例题')),
          /* 每题都标考点：卡片上截两行，完整版在「不会」面板里 */
          (k.learn && k.learn.kp ? h('div', { class: 'small muted kp' }, '考点：' + k.learn.kp) : null),
          h('div', { class: 'desc small muted' }, st.n ? '练过 ' + st.n + ' 题 · 正确率 ' + pct(st.ok, st.n) + '%' : '还没练过'),
          covLine(c),
          h('div', { class: 'row', style: 'margin-top:auto' },
            h('button', { class: 'btn btn-primary btn-sm', onclick: function () { startSession(m.id, k.id, runN); } },
              isItems ? '练这个得分点' : (redoOnly ? '原题重做 1 题' : '专项 3 题')),
            /* 得分点只有一道题：「练这个得分点」出的就是那道没做过的，不用再单开「练未覆盖」入口 */
            (!isItems && c.open > 0 ? h('button', { class: 'btn btn-sm', onclick: function () { startNocover(m.id, k.id); } }, '练没见过的情境 ' + c.open) : null),
            (c.pct === 100 ? h('span', { class: 'small', style: 'color:var(--ok);font-weight:600' }, '✓ 已全覆盖') : null)
          )
        ));
      });
      list.appendChild(grid);
    });
    app.appendChild(list);
  }
  /* 这个模块最近练过的题型（没有就返回 null，例题退化为随机） */
  function lastKindOf(mod) {
    var lk = DB.meta && DB.meta.lastKind;
    return (lk && lk[mod]) || null;
  }
  /* 练过几题 / 正确率：不含错题回炉（回炉是复习旧题，不该重复算进「练过」）。 */
  function kindStat(mod, kind) {
    var rs = DB.recs.filter(function (r) { return r.mode !== 'wrong' && r.mod === mod && r.kind === kind; });
    return { n: rs.length, ok: rs.filter(function (r) { return r.ok; }).length };
  }

  /* ---------- 知识覆盖面（分母 = core 的 SKELS 情境表）----------
     分子 = 记录里去重后的「情境」指纹 skel（题干抹平数字后哈希）。
     数学题库里同一句话平均换 25 次数值（圆周角 244 条题干只有 4 个情境），
     用题干数当分母会让覆盖率永远涨不动，也看不出真实薄弱点。
     老记录没有 skel（只有 sig）不知道属于哪个情境 —— 单独计数，不进分子，宁可少算。
     「大题前两步」一个得分点一道题，情境数 = 1，做过就是 100%。 */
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
    var pool = MT.kindSkel(mod, kind), d = doneSkels(mod, kind);
    var variants = MT.kindPool(mod, kind);
    if (pool > 0) {
      var got = Math.min(d.n, pool);
      return { pool: pool, done: got, pct: Math.min(100, Math.round(got / pool * 100)), open: Math.max(0, pool - d.n),
        legacy: d.legacy, variants: variants > 0 ? variants : 0 };
    }
    return { pool: 0, done: d.n, pct: null, open: null, legacy: d.legacy, variants: variants > 0 ? variants : 0 };
  }
  /* 模块合计：kinds 型模块按题型累加；大题前两步按得分点累加 */
  function coverOfMod(m) {
    var ids = m.kinds ? m.kinds.map(function (k) { return k.id; })
      : Array.from(new Set(m.items.map(function (it) { return it.kind || it.id; })));
    var pool = 0, done = 0, legacy = 0;
    ids.forEach(function (id) {
      var c = coverOf(m.id, id);
      legacy += c.legacy || 0;
      if (c.pool > 0) { pool += c.pool; done += c.done; }
    });
    return { pool: pool, done: done, pct: pool ? Math.min(100, Math.round(done / pool * 100)) : null, open: Math.max(0, pool - done), legacy: legacy };
  }
  /* 抽一道「本题型没见过情境」的题：从起点扫完整题库（MT.enumerateKind），
     跳过已见过情境与本轮已出情境。同一情境的不同数值版本不重复给 ——
     那是「练 N 题」的活，不是「练未覆盖」。返回 null = 情境都见过了，让调用方换题型。
     seed 可选：传了就当作扫描起点（今日任务用日期种子），不传就随机起点（「练未覆盖」每次换着看）。 */
  function pickUncovered(mod, kind, seenSkels, seed) {
    var list = MT.enumerateKind(mod, kind), d = doneSkels(mod, kind), n = list.length;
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
       ① 题型没有情境表（SKELS -1，页面标「数字随机」）或固定得分点（没有 kind）；
       ② 该题型情境已经全见过；
       ③ 本轮这个位置已经选过题了 —— 见下面的冻结；
       ④ 剩下的未覆盖情境都被本轮别的题用掉了。
     为什么要冻结：答完这道题后覆盖集就变了，不冻结的话再点「开始」会换题，
     而页面写的是「同一轮打开几次都是同一套」。所以选定的**具体题目**（sig）
     记进 DB.meta.firstSeen，之后答题、刷新、重开都按它取，换轮/换天才重新选。 */
  function firstUncovered(mod, kind, seed, day, slot, seenSkels) {
    if (!kind) return null;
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
    var key = (day || '') + '|' + mod + '|' + kind + '|' + (slot || 0);
    var rec = memo[key];
    if (rec) {
      /* 按 sig（具体题目）而不是 skel（情境）取回：一个情境底下有十几道换数值的变体，
         只记 skel 的话，同一轮第二次点「开始」会拿到同情境的另一个数值版本 —— 题面就变了。 */
      if (!rec.sig) return null;
      var list = MT.enumerateKind(mod, kind);
      for (var i = 0; i < list.length; i++) if (list[i].key === rec.sig) return list[i].q;
    }
    var c = coverOf(mod, kind);
    if (c.pct == null || !c.open) return null;
    var q = pickUncovered(mod, kind, seenSkels || [], seed);
    memo[key] = { sig: q ? MT.sigOf(q) : null, skel: q ? MT.skelOf(q) : null };
    return q;
  }
  /* 同一套里题干重复就算撞题：判据走 core 的 MT.sigOf，与 dailyQueue 的去重、覆盖率、
     整卷冻结是同一把尺子（另写一套比 prompt+fields 的规则迟早会分叉）。 */
  function sameQ(a, b) {
    return MT.sigOf(a) === MT.sigOf(b);
  }
  function covLine(c) {
    if (c.pct == null) return h('div', { class: 'cov' },
      h('span', null, c.done ? '已练 ' + c.done + ' 个情境' : (c.legacy ? '暂无情境记录' : '还没练')),
      h('span', { class: 'muted' }, '· 数字随机，无固定情境'),
      (c.legacy ? h('span', { class: 'muted' }, '· ' + c.legacy + ' 条老记录无情境指纹未计') : null));
    return h('div', { class: 'cov' },
      h('span', null, '情境 ' + c.done + '/' + c.pool),
      h('div', { class: 'bar' }, h('i', { style: 'width:' + c.pct + '%' })),
      h('span', null, c.pct + '%'),
      (c.variants ? h('span', { class: 'muted' }, '· 共 ' + c.variants + ' 道变体') : null),
      (c.legacy ? h('span', { class: 'muted' }, '· 另有 ' + c.legacy + ' 条早期记录无情境指纹未计') : null));
  }
  /* 模块里所有可覆盖的题型 / 得分点 id */
  function kindIdsOf(m) {
    return m.kinds ? m.kinds.map(function (k) { return k.id; })
      : Array.from(new Set(m.items.map(function (it) { return it.kind || it.id; })));
  }

  /* ---------- 练习 ---------- */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function startSession(mod, kind, count) {
    if (mod === 'wrong') { startWrong(); return; }   /* 兜底：回炉走回炉入口 */
    S.mode = 'new';
    S.example = false;
    S.back = null;
    var n = count || 8;
    var sess = { mod: mod, kind: kind, total: n, done: 0, right: 0, t0: Date.now() };
    if (mod === 'entry') {
      if (kind) {
        /* 单个得分点专项：固定题只有一道，练 1 题就够，不重复三遍同样的题 */
        sess.queue = [MT.gen('entry', kind, (Math.random() * 1e9) | 0)];
        sess.total = 1;
      } else {
        var items = MT.moduleById('entry').items.map(function (x) {
          var c = JSON.parse(JSON.stringify(x)); c.mod = 'entry'; c.kind = x.id; return c;
        });
        sess.queue = shuffle(items).slice(0, n);
        sess.total = sess.queue.length;
      }
    }
    S.sess = sess;
    S.view = 'practice';
    nextQuestion();
  }
  /* 已做过的具体题目（sig）与情境（skel）：「当前板块随机题练习」出新题用。
     两把指纹都自带 mod.kind 前缀，直接全局收即可；老记录缺字段就当没做过，不误杀新题。 */
  function seenOfRecs() {
    var sig = {}, skel = {};
    DB.recs.forEach(function (r) {
      if (!r) return;
      if (r.sig) sig[r.sig] = 1;
      if (r.skel) skel[r.skel] = 1;
    });
    return { sig: sig, skel: skel };
  }
  /* 板块随机抽一道题：优先从该题型的完整题库（与覆盖率同一把尺子）里等概率随机挑
     「没做过、且是新情境」的题；没有全新情境时退而挑「没做过的新数值题」；
     全做过才随机 seed 兜底并避开本轮已出。不按顺序发题，所以每次点仍是随机的，只是尽量不给旧题。 */
  function pickFreshGroupQ(mod, id, used, seen) {
    var list = [];
    try { list = MT.enumerateKind(mod, id) || []; } catch (e) { list = []; }
    var t1 = [], t2 = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (used.sig[it.key] || seen.sig[it.key]) continue;
      if (!used.skel[it.skel] && !seen.skel[it.skel]) t1.push(it);
      else t2.push(it);
    }
    var cand = t1.length ? t1 : (t2.length ? t2 : null);
    if (cand) return cand[Math.floor(Math.random() * cand.length)].q;
    var q, key, tries = 0;
    do {
      q = MT.gen(mod, id, (Math.random() * 1e9) | 0);
      key = MT.sigOf(q);   /* 同一把指纹尺子：去重、覆盖、未覆盖都认它 */
      tries++;
    } while (used.sig[key] && tries < 6);
    return q;
  }
  /* 当前板块随机题：每种题型先保证 1 题，再掷骰子加 1 题（1~2 次），题数 = 板块题型数 ~ 2 倍，
     尽量抽历史没做过的新题（优先新情境）。队列现场生成，「再来一轮」走 sess.replay 重放同一板块规则。 */
  function startGroupRandom(mod, kinds) {
    if (!kinds || !kinds.length) { startSession(mod, null, 8); return; }
    var isItems = !MT.moduleById(mod).kinds;   /* 大题前两步是固定得分点：每种只出 1 题，避免同题重复 */
    var pool = [];
    kinds.forEach(function (k) {
      pool.push(k.id);
      if (!isItems && Math.random() < 0.5) pool.push(k.id);
    });
    var ids = shuffle(pool), seen = seenOfRecs(), used = { sig: {}, skel: {} }, qs = [];
    ids.forEach(function (id) {
      var q = pickFreshGroupQ(mod, id, used, seen);
      used.sig[MT.sigOf(q)] = true;
      used.skel[MT.skelOf(q)] = true;
      qs.push(q);
    });
    S.mode = 'new';
    S.example = false;
    S.back = null;
    var sess = { mod: mod, kind: null, total: qs.length, done: 0, right: 0, t0: Date.now(),
      queue: qs, skippable: true, used: used, seen: seen,
      groupLabel: '本板块 ' + kinds.length + (isItems ? ' 个得分点 · 各 1 题' : ' 个题型 · 每种 1~2 题') + ' · 新题优先' };
    sess.replay = function () { startGroupRandom(mod, kinds); };
    S.sess = sess;
    S.view = 'practice';
    nextQuestion();
  }
  /* 队列练习跳过（板块随机 / 没练过的题型）：不写记录、不算对错，
     把当前位置换成同题型的另一道新题（题量与题型覆盖都不缩水）。
     同题型没有可替换的题（如固定得分点只有 1 题）时，直接删掉这一题顺延到下一题。 */
  function skipGroupQuestion() {
    var s = S.sess;
    if (!s || !s.skippable || s.done >= s.total || !S.q) return;
    var mod = s.mod, kind = S.q.kind || (s.queue[s.done] && s.queue[s.done].kind);
    var used = s.used = s.used || { sig: {}, skel: {} }, seen = s.seen || seenOfRecs();
    var oldSig = MT.sigOf(S.q), oldSkel = MT.skelOf(S.q);
    used.sig[oldSig] = true;   /* 跳过的题本轮不再出现，但没写记录，下次板块随机仍可能再抽到 */
    used.skel[oldSkel] = true;
    var next = null;
    if (kind) {
      var list = [];
      try { list = MT.enumerateKind(mod, kind) || []; } catch (e) { list = []; }
      var t1 = [], t2 = [];
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (used.sig[it.key] || seen.sig[it.key]) continue;
        if (!used.skel[it.skel] && !seen.skel[it.skel]) t1.push(it); else t2.push(it);
      }
      var cand = t1.length ? t1 : (t2.length ? t2 : null);
      if (cand) next = cand[Math.floor(Math.random() * cand.length)].q;
    }
    s.skipped = (s.skipped || 0) + 1;
    if (next) {
      var ns = MT.sigOf(next);
      used.sig[ns] = true; used.skel[MT.skelOf(next)] = true;
      s.queue[s.done] = next;
      S.q = next;
      S.res = null; S.answered = false; S.choice = {}; S.hint = false; S.draft = null; S.lastVals = null;
      S.t0 = Date.now(); S.dontKnow = false; S.scratch = false; S.fix = null; S.walk = null; S.recapOpen = false;
      S.early = false;
      render();
    } else {
      s.queue.splice(s.done, 1); s.total--;
      save();
      nextQuestion();
    }
  }
  /* 专练未覆盖的题：按题型（得分点）排队，一题一抽；某类抽空就换下一个，全空提前收尾。
     题量按「还没做过的题数」封顶，不为了凑满 8 题重复出旧题。 */
  function startNocover(mod, kind) {
    var m = MT.moduleById(mod);
    if (!m) return;
    var queue = [], open = 0;
    kindIdsOf(m).forEach(function (id) {
      if (kind && id !== kind) return;
      var c = coverOf(m.id, id);
      if (c.pct == null || c.open <= 0) return;
      queue.push(id); open += c.open;
    });
    if (!queue.length) {
      alert('这个' + (kind ? '题型' : '模块') + '的题目情境都已经见过了，去「错题本」或「报告」看看哪里还不稳。');
      return;
    }
    S.mode = 'nocover';
    S.example = false;
    S.back = null;
    S.sess = { mod: mod, kind: kind || null, mode: 'nocover', total: Math.min(8, open), done: 0, right: 0,
      t0: Date.now(), queue: queue, sigs: [], skels: [] };
    S.view = 'practice';
    nextQuestion();
  }
  /* 练没练过的题型：模块头按钮用。每个题型抽 1 题，最多 8 题；都练过就退化为全场随机一轮。
     判据走 kindStat（非回炉记录数），不走情境覆盖：老记录没有 skel，数字随机题型没有情境池，
     用 done 判会把「顶点式练过 8 题」误报成没练。队列现场生成，复用普通作答链路。 */
  function startFreshKinds(mod) {
    var m = MT.moduleById(mod);
    if (!m) return;
    var ids = kindIdsOf(m).filter(function (id) { return kindStat(mod, id).n === 0; });
    if (!ids.length) { startSession(mod, null, mod === 'entry' ? 3 : 8); return; }
    var qs = ids.slice(0, 8).map(function (id) { return MT.gen(mod, id, (Math.random() * 1e9) | 0); });
    var seen = seenOfRecs(), used = { sig: {}, skel: {} };
    qs.forEach(function (q) { used.sig[MT.sigOf(q)] = true; used.skel[MT.skelOf(q)] = true; });
    S.mode = 'new';
    S.example = false;
    S.back = null;
    var sess = { mod: mod, kind: null, total: qs.length, done: 0, right: 0, t0: Date.now(),
      queue: qs, skippable: true, used: used, seen: seen,
      groupLabel: '没练过的题型 · ' + qs.length + ' 个' };
    sess.replay = function () { startFreshKinds(mod); };
    S.sess = sess;
    S.view = 'practice';
    nextQuestion();
  }
  /* 今日任务：用「当前轮」的固定题单开一轮（不是现场随机）。
     做完一轮再点「再来」→ roundOf 变大 → 用最新覆盖度重选题型，所以下一轮换一批没练过的。 */
  function startDaily(modId) {
    S.back = null;
    var plan = dayPlan(roundOf(modId), modId);
    var qs = MT.dailyQueue(modId, plan);
    /* 每一题都让给「没见过的情境」：题量、配比、难度顺序都不动，只把同题型的题换成没练过的变式。
       同一轮内按 slot 冻结（见 firstUncovered），答完题再点「开始」也还是这一套；
       替换后还要跟同一套其它题比一次：撞题就放弃替换，守住「同一套内题干不重复」。 */
    var seen = [];
    qs.forEach(function (q, i) {
      var rep = firstUncovered(modId, q.kind, (plan.seed + i * 7919) >>> 0, plan.day, i, seen);
      if (!rep) return;
      var sk = MT.skelOf(rep);
      if (seen.indexOf(sk) >= 0) return;
      for (var j = 0; j < qs.length; j++) if (j !== i && sameQ(qs[j], rep)) return;
      qs[i] = rep;
      seen.push(sk);
    });
    /* 本轮已经答过的题不再重复出：练 4 题就退出，下次接着做剩下 2 题（凑满 6 题才进下一轮）。
       只按「本轮」的记录过滤 —— 跨轮时新旧题可能撞 sig，按全局过滤会误删新一轮的题。 */
    var answered = {};
    todayRecs().forEach(function (r) {
      if (r.mod === modId && r.daily && (r.round || 0) === plan.round && r.sig) answered[r.sig] = 1;
    });
    var rest = qs.filter(function (q) { return !answered[MT.sigOf(q)]; });
    if (rest.length && rest.length < qs.length) qs = rest;
    save();
    S.mode = 'new';
    S.example = false;
    S.sess = { mod: modId, kind: null, total: qs.length, done: 0, right: 0, t0: Date.now(), queue: qs, daily: true, round: plan.round };
    S.view = 'practice';
    nextQuestion();
  }
  /* 按题型统计得分率（非回炉记录；got/total 优先，缺字段时退回 ok/n）。
     供「低分错题优先回炉」与报告页红灯清单共用；只反映本机记录。 */
  function kindMastery() {
    var byKind = {};
    DB.recs.forEach(function (r) {
      if (!r || r.mode === 'wrong' || !r.kind) return;
      var k = (r.mod && r.mod !== 'wrong' ? r.mod : 'drill') + '.' + r.kind;
      var a = byKind[k] || (byKind[k] = { n: 0, ok: 0, got: 0, total: 0 });
      a.n++; if (r.ok) a.ok++;
      a.got += r.got || 0; a.total += r.total || 0;
    });
    var out = {};
    Object.keys(byKind).forEach(function (k) {
      var a = byKind[k];
      out[k] = { n: a.n, ok: a.ok, got: a.got, total: a.total,
        rate: a.total ? a.got / a.total : (a.n ? a.ok / a.n : 1) };
    });
    return out;
  }
  /* 到期错题按「题型低分优先」排：<60% 先上、60–85% 次之、其余按 due 升序。
     review.js 的 dueList 保持通用（按 due 升序），六科共享内核不动。 */
  function dueWrongOrder(now) {
    var due = window.__ltReview.dueList(DB.wrong, now);
    var mast = kindMastery();
    function rateOf(w) {
      var k = (w.mod && w.mod !== 'wrong' ? w.mod : 'drill') + '.' + (w.kind || '');
      var m = mast[k];
      return m ? m.rate : 1;
    }
    function tier(w) {
      var r = rateOf(w);
      return !mast[(w.mod && w.mod !== 'wrong' ? w.mod : 'drill') + '.' + (w.kind || '')]
        ? 2 : (r < 0.6 ? 0 : (r < 0.85 ? 1 : 2));
    }
    due.sort(function (a, b) {
      var ta = tier(a), tb = tier(b);
      if (ta !== tb) return ta - tb;
      /* 同为低分档时，得分率越低越先上（0% 排到 50% 前），同分再按最早到期 */
      if (ta <= 1 && Math.abs(rateOf(a) - rateOf(b)) > 0.001) return rateOf(a) - rateOf(b);
      return (a.due - b.due) || ((b.n || 0) - (a.n || 0));
    });
    return due;
  }
  /* 弱项：最近 8 条写解析式记录里，最后一次错的题型 */
  function weakKind() {
    var ws = DB.recs.filter(function (r) { return r.mod === 'write'; }).slice(-8);
    for (var i = ws.length - 1; i >= 0; i--) if (!ws[i].ok) return ws[i].kind;
    return null;
  }
  function startWrong(kind) {
    if (typeof kind !== 'string') kind = null;   /* DOM onclick 会传 Event，不能当题型 */
    S.example = false;   /* 例题页残留标记必须清掉，否则回炉会显示例题 */
    S.back = null;
    /* 坏条目（缺 fields 的快照，多半是旧版本或云同步写坏）不能拿去渲染，先清掉，
       否则点「错题回炉」会直接 Cannot read properties of undefined */
    var bad = 0;
    Object.keys(DB.wrong).forEach(function (k) {
      var w = DB.wrong[k];
      if (!w || !Array.isArray(w.fields) || !w.fields.length) { delete DB.wrong[k]; bad++; }
    });
    if (bad) save();
    var now = Date.now();
    var due = dueWrongOrder(now);
    if (kind) {
      var modOf = kind.indexOf('.') >= 0 ? kind.split('.')[0] : null;
      var shortOf = kind.indexOf('.') >= 0 ? kind.split('.').slice(1).join('.') : kind;
      due = due.filter(function (w) {
        return w.kind === shortOf && (!modOf || w.mod === modOf || w.mod === 'wrong');
      });
    }
    if (!due.length) {
      if (kind) {
        /* 低分题型库里只有 1 条、连对清零后就没有到期题：开同型新题专练，不伪造回炉连对 */
        var key = kind.indexOf('.') >= 0 ? kind : 'drill.' + kind;
        var m = kindMastery()[key];
        if (m && m.rate < 0.6) {
          startSession(kind.indexOf('.') >= 0 ? kind.split('.')[0] : 'drill',
            kind.indexOf('.') >= 0 ? kind.split('.').slice(1).join('.') : kind, 6);
          return;
        }
        alert('「' + kind + '」暂无到期错题，且得分率不低于 60%。');
        return;
      }
      var all = Object.keys(DB.wrong).length;
      alert(all ? '错题本里有 ' + all + ' 道，但还没到期（按 1/3/7/14 天档位回炉，到期后连对 2 次才算掌握）。今天先练新的。'
        : (bad ? '有 ' + bad + ' 条错题记录已损坏，已自动清理，现在错题本是空的。' : '错题本是空的，先做几题吧。'));
      return;
    }
    /* 存量 >10 条时每轮最多 15 道（约 1/3 存量），配总结页「再来」把积压追平；日常仍是 5 道 */
    var cap = due.length > 10 ? Math.max(5, Math.min(15, Math.ceil(due.length / 3))) : 5;
    S.mode = 'wrong';
    /* 队列只放本轮真的要做的几道：跳过时顺补的那道才排得进同一个下标序列 */
    S.sess = { mod: 'wrong', kind: null, wrongKind: kind,
      total: Math.min(due.length, cap), done: 0, right: 0, skipped: 0, supplemented: 0,
      t0: Date.now(), queue: due.slice(0, Math.min(due.length, cap)) };
    S.view = 'practice';
    nextQuestion();
  }
  /* 报告页错题本「重做本题」：绕开到期队列，只把这一条排进来。
     作答/判分/调度仍走回炉链路——到期的答对才算有效连对，没到期的答对只记练习（S.early）。 */
  function startOneWrong(w) {
    if (!w || !Array.isArray(w.fields) || !w.fields.length) {
      alert('这条错题记录已损坏，无法重做。');
      return;
    }
    if (window.__ltReview.migrate(w, Date.now())) save();
    S.example = false;
    S.back = null;
    S.mode = 'wrong';
    var sess = { mod: 'wrong', kind: null, total: 1, done: 0, right: 0, skipped: 0, supplemented: 0,
      t0: Date.now(), queue: [w], single: true };
    sess.replay = function () { startOneWrong(w); };
    S.sess = sess;
    S.view = 'practice';
    nextQuestion();
  }
  /* 回炉轮跳过：难题不硬扛——把这道推到明天（连对进度保留），再从错题本里顺补一道
     本轮还没排过的（最近到期的先补），做题量不缩水。补位题按「练习」判（见 reviewAnswer）。 */
  function skipWrong() {
    var s = S.sess, R = window.__ltReview, now = Date.now();
    var w = DB.wrong[wrongKey(S.q)];
    if (w) R.skip(w, now);
    var used = {};
    Object.keys(DB.wrong).forEach(function (k) { if (s.queue.indexOf(DB.wrong[k]) >= 0) used[k] = 1; });
    var pool = DB.wrong;
    if (s.wrongKind) {
      /* 题型级回炉时顺补也只补同题型，不把别的题型混进来 */
      var shortKind = s.wrongKind.indexOf('.') >= 0 ? s.wrongKind.split('.').slice(1).join('.') : s.wrongKind;
      pool = {};
      Object.keys(DB.wrong).forEach(function (k) {
        var w = DB.wrong[k];
        if (w && w.kind === shortKind) pool[k] = w;
      });
    }
    var extra = R.pickExtra(pool, used, now);
    if (extra) { s.queue.push(extra.w); s.total++; s.supplemented = (s.supplemented || 0) + 1; }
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
      s.skels.push(MT.skelOf(qc));
    } else if (S.mode === 'wrong') {
      S.q = s.queue[s.done];
      /* 补位题：还没到期的错题，答对不能算有效确认（会在 reviewAnswer 里走 practice） */
      S.early = !!S.q && !window.__ltReview.isDue(S.q, Date.now());
    } else if (s.queue) {
      S.q = s.queue[s.done];
      S.early = false;
    } else {
      S.q = MT.gen(s.mod, s.kind, (Math.random() * 1e9) | 0);
      S.early = false;
    }
    S.res = null; S.answered = false; S.choice = {}; S.hint = false; S.draft = null; S.lastVals = null; S.t0 = Date.now();
    S.dontKnow = false;
    S.scratch = false;
    S.fix = null;
    S.walk = null;
    S.recapOpen = false;   /* 讲题回顾默认折叠，别把上一题的展开状态带到下一题 */
    render();
  }

  /* 例题：先看一个完整解答（题目 → 答案 → 怎么想 → 图），再开始练 */
  function startExample(mod, kind) {
    if (!MT.moduleById(mod)) mod = 'drill';   /* 兜底：未知模块用基础快练，不抛错 */
    S.example = true;
    S.mode = 'new';
    S.sess = { mod: mod, kind: kind, total: 8, done: 0, right: 0, t0: Date.now() };
    S.q = MT.gen(mod, kind, (Math.random() * 1e9) | 0);
    S.res = null; S.answered = false; S.choice = {}; S.hint = false;
    S.fix = null; S.draft = null; S.lastVals = null; S.t0 = Date.now();
    S.walk = null;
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
    var figEx = figOf(q);
    card.appendChild(h('div', { class: 'qbody', html: fracify(q.prompt) }));
    if (figEx && figEx.need) {
      card.appendChild(h('div', { class: 'figcap' }, figEx.cap || '题图（答题时看这张）'));
      card.appendChild(h('div', { class: 'figbox' + (q.cropKey ? ' wide' : ''), html: MT.svgFor({ fig: figEx }) }));
    }
    /* 变式图也是「题设图」：放在答案之前，和原题截图一起先看 */
    if (q.fig2) {
      card.appendChild(h('div', { class: 'figcap' }, q.fig2.cap || '变式图（练习用）'));
      card.appendChild(h('div', { class: 'figbox', html: MT.svgFor({ fig: q.fig2 }) }));
    }
    var ansBox = h('div', { class: 'fb good', style: 'margin-top:14px' });
    ansBox.appendChild(h('div', { class: 'ftitle' }, '答案'));
    var ul = h('ul');
    q.fields.forEach(function (f) {
      ul.appendChild(h('li', { html: (f.label ? escLt(f.label) + ' ' : '') + fracify(MT.ansText(f)) }));
    });
    ansBox.appendChild(ul);
    card.appendChild(ansBox);
    var exBox = h('div', { class: 'fb', style: 'margin-top:10px' });
    exBox.appendChild(h('div', { class: 'ftitle' }, '怎么想'));
    (q.explain || []).forEach(function (line) { exBox.appendChild(h('div', { class: 'small', html: fracify(line) })); });
    card.appendChild(exBox);
    if (q.learn || MT.learnOf(q.mod, q.kind)) card.appendChild(learnPanel(q, true));
    /* 例题页同理：C 档的图只在讲题里出现（layers），这里不画 ——
       例题页给的是「答案 + 怎么想」，再挂一张只有底图的「图象」是噪音。 */
    if (figEx && !figEx.need && !figEx.layers) {
      card.appendChild(h('div', { class: 'figcap' }, figEx.cap || '图象'));
      card.appendChild(h('div', { class: 'figbox' + (q.cropKey ? ' wide' : ''), html: MT.svgFor({ fig: figEx }) }));
    }
    card.appendChild(h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn btn-primary', onclick: function () {
        if (S.back) {
          /* 从练习页点进来的：回到刚才那题，别把今日题单丢掉 */
          var b = S.back; S.back = null;
          S.q = b.q; S.sess = b.sess; S.draft = b.draft; S.choice = b.choice || {}; S.hint = !!b.hint;
          S.res = null; S.answered = false; S.fix = null; S.example = false;
          S.walk = null;
          S.t0 = Date.now();   /* 看例题的时间不算进这题的用时，否则报告里的「平均用时」全被撑大 */
          S.view = 'practice'; render();
          return;
        }
        startSession(s.mod, s.kind, s.mod === 'entry' ? 3 : 8);
      } }, S.back ? '看懂了，回到刚才那题' : '看懂了，开始练'),
      h('button', { class: 'btn', onclick: function () { startExample(s.mod, s.kind); } }, '换一道')
    ));
    app.appendChild(card);
  }

  /* 「不会」面板：考点 / 这次错在哪 / 正确解法分步 / 易错步骤 / 公式模型。
     q.learn 由 core 挂在错题题型上（第 12 周 11.18 + 11.25 圆2 两周错题）；
     没有 learn 的题型退化成 tip，不编造解析。原题截图在题目上方（fig.need = 1）。
     after=true：答完/例题里用，末行改成「照着订正」，不再是「看完再写」。 */
  function learnPanel(q, after) {
    /* 回炉时拿到的是错题快照（不存 learn 原文），按 mod/kind 从注册表反查 */
    var L = q.learn || MT.learnOf(q.mod, q.kind) || {};
    var box = h('div', { class: 'fb', style: 'margin-top:12px;background:#fbf7ee;border-color:#e6d9bd' });
    box.appendChild(h('div', { class: 'ftitle' }, after ? '详解：这题的思路与考点' : '不会就先看这一页：思路 → 考点 → 易错点'));
    if (L.kp) box.appendChild(h('div', { class: 'small' }, h('b', null, '考点：'), h('span', { html: fracify(L.kp) })));
    if (L.why) box.appendChild(h('div', { class: 'small', style: 'margin-top:4px' }, h('b', null, '这次错在哪：'), h('span', { html: fracify(L.why) })));
    if (L.steps && L.steps.length) {
      box.appendChild(h('div', { class: 'small', style: 'margin-top:6px' }, h('b', null, '正确解法（一步一步来）')));
      var ol = h('ol', { style: 'margin:4px 0 0;padding-left:20px' });
      L.steps.forEach(function (s) { ol.appendChild(h('li', { class: 'small', html: fracify(s) })); });
      box.appendChild(ol);
    }
    if (L.traps && L.traps.length) {
      box.appendChild(h('div', { class: 'small', style: 'margin-top:6px' }, h('b', null, '最容易翻车的地方')));
      var ul = h('ul', { style: 'margin:4px 0 0;padding-left:20px' });
      L.traps.forEach(function (s) { ul.appendChild(h('li', { class: 'small', html: fracify(s) })); });
      box.appendChild(ul);
    }
    if (L.model) box.appendChild(h('div', { class: 'small', style: 'margin-top:6px' }, h('b', null, '公式 / 模型与使用条件：'), h('span', { html: fracify(L.model) })));
    if (L.tryIt) box.appendChild(h('div', { class: 'small', style: 'margin-top:6px' }, h('b', null, '配套强化：'), h('span', { html: escLt(L.tryIt) })));
    if (!L.steps && q.tip) box.appendChild(h('div', { class: 'small', style: 'margin-top:6px' }, h('b', null, '提示：'), h('span', { html: fracify(q.tip) })));
    box.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px' },
      after ? '照着上面的思路把订正做一遍；这一步比看答案有用。' : '看完把答案自己写一遍再提交——这次记为「看过详解」，不算有效答对。'));
    return box;
  }

  /* ---------- 讲题：答错后一步一停 ----------
     steps 一律来自 MT.teachOf(q)。两种步：
       判断步（有 opts）：图上/文字里问一句，孩子选一个，答后给针对性 why
       阅读步（无 opts，只有 say）：B1 兜底与「不需要作答的推理」，按钮是「懂了，下一段」
     C 档的图跟着步骤走：第 i 步对应第 i+1 层（steps = layers.slice(1)），传 step: i + 1。
     一步的内容块由 stepBody 统一渲染 —— 讲题面板与讲题回顾只差交互（可点 / 只读），
     文案口径（档位名、判断/阅读）由 walkKindText / stepTag 单点提供。 */
  function walkKindText(kind) {
    return kind === 'C' ? '看着图走' : (kind === 'B' ? '一步一步判断' : '分段读解析');
  }
  function stepTag(st) {
    return st.tag || ((st.opts && st.opts.length) ? '判断' : '阅读');
  }
  function walkFig(q, i) {
    return h('div', { class: 'figbox', html: MT.svgFor({ fig: q.fig, step: i + 1 }) });
  }
  /* 一步的内容：问句 / 提示 / 选项 / why。
     mode 'live'  = 讲题面板：选项打散、可点、答后标绿红，错项给其 why + 正确答案
     mode 'recap' = 讲题回顾：固定顺序、只读，只标正确项与它的 why */
  function stepBody(st, mode, w) {
    var box = h('div');
    var isAsk = !!(st.opts && st.opts.length);
    box.appendChild(h('div', { class: 'qbody', style: 'margin-top:10px', html: fracify(st.ask || st.say || '') }));
    if (st.hint) box.appendChild(h('div', { class: 'tipbox', html: '提示：' + fracify(st.hint) }));

    if (!isAsk) {
      if (st.why) box.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px', html: fracify(st.why) }));
      return box;
    }
    if (mode === 'recap') {
      st.opts.forEach(function (o, k) {
        box.appendChild(h('div', { class: 'opt' + (o.ok ? ' ok' : ''), style: 'cursor:default' },
          String.fromCharCode(65 + k) + '. ' + o.t + (o.ok ? ' ✓' : '')));
      });
      var rightR = st.opts.filter(function (o) { return o.ok; })[0];
      if (rightR && rightR.why) box.appendChild(h('div', { class: 'small', style: 'margin-top:4px', html: '为什么：' + fracify(rightR.why) }));
      return box;
    }

    /* 选项在渲染期打散（fig 里只存固定顺序）；同一屏内顺序要稳定，所以按步号缓存 */
    if (w.orderFor !== w.i) { w.order = shuffle(st.opts.map(function (_, k) { return k; })); w.orderFor = w.i; }
    w.order.forEach(function (k, pos) {
      var o = st.opts[k], cls = 'opt';
      if (w.revealed) { if (o.ok) cls += ' ok'; else if (w.picked === k) cls += ' bad'; }
      else if (w.picked === k) cls += ' sel';
      box.appendChild(h('button', {
        class: cls, onclick: function () {
          if (w.revealed) return;
          w.picked = k; w.revealed = true; render();
        }
      }, String.fromCharCode(65 + pos) + '. ' + o.t));
    });
    if (w.revealed) {
      var picked = st.opts[w.picked];
      var fbk = h('div', { class: 'fb ' + (picked && picked.ok ? 'good' : 'bad'), style: 'margin-top:10px' });
      fbk.appendChild(h('div', { class: 'ftitle' }, picked && picked.ok ? '✓ 对了' : '✗ 再看一眼'));
      if (picked && picked.why) fbk.appendChild(h('div', { class: 'small', html: fracify(picked.why) }));
      if (!(picked && picked.ok)) {
        var right = st.opts.filter(function (o) { return o.ok; })[0];
        if (right) fbk.appendChild(h('div', { class: 'small', style: 'margin-top:4px', html: '正确答案是 ' + fracify(right.t) + (right.why ? '：' + fracify(right.why) : '') }));
      }
      box.appendChild(fbk);
    }
    return box;
  }

  function renderWalk() {
    var q = S.q, w = S.walk;
    var st = w.steps[w.i];
    var box = h('div', { class: 'fb', style: 'margin-top:12px' });

    /* 导轨：按整题步数；走过的打勾、当前高亮 */
    var rail = h('div', { class: 'rail' });
    w.steps.forEach(function (_, i) {
      rail.appendChild(h('div', { class: 'n' + (i < w.i ? ' done' : (i === w.i ? ' now' : '')) },
        h('b', null, i < w.i ? '✓' : String(i + 1)),
        h('span', null, stepTag(w.steps[i]))));
    });
    box.appendChild(rail);
    box.appendChild(h('div', { class: 'small muted', style: 'margin-top:4px' },
      '第 ' + (w.i + 1) + ' / ' + w.steps.length + ' 步 · ' + walkKindText(w.kind)));

    /* 图：C 档才画，图层跟着步骤推进 */
    if (w.kind === 'C' && q.fig && q.fig.layers) box.appendChild(walkFig(q, w.i));

    box.appendChild(stepBody(st, 'live', w));

    var isAsk = !!(st.opts && st.opts.length);
    var last = w.i >= w.steps.length - 1;
    box.appendChild(h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', {
        class: 'btn btn-primary', onclick: function () {
          if (isAsk && !w.revealed) { alert('先选一个，再往下走。'); return; }
          if (last) { walkDone(); return; }
          w.i++; w.picked = -1; w.revealed = false; render();
        }
      }, last ? '看完整解法' : (isAsk ? '下一步' : '懂了，下一段')),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-ghost btn-sm', onclick: walkDone }, '跳过讲题，直接订正')
    ));
    return box;
  }
  /* 走完或点跳过：回写最后一条记录（照 fixed = true 的写法）。
     点跳过也算 walk = 1 —— 防止「先点跳过再抄答案」被当成干净作答。 */
  function walkDone() {
    var w = S.walk;
    if (!w || w.done) return;
    w.done = true;
    var last = DB.recs[DB.recs.length - 1];
    if (last) {
      last.hint = true;
      last.walk = 1;
      last.walkStep = w.i + 1;
      last.walkTotal = w.steps.length;
      save();
    }
    render();
  }

  /* 讲题回顾：走完/跳过后把刚才那几步原样留在页面上（默认折叠）。
     订正时要对着解析回看「第 2 步我选了什么、为什么错」——讲题面板一关就没了。
     默认折叠：不占订正区的位置，也不让 B1 的解析被重复摊开一遍。
     C 档每步重画那一层的图（讲题图，不是 fb 里那张「图象验证」）。 */
  function renderRecap() {
    var q = S.q, w = S.walk;
    if (!w || !w.done || !w.steps || !w.steps.length) return null;
    var open = !!S.recapOpen;
    var box = h('div', { class: 'fb', style: 'margin-top:10px' });
    box.appendChild(h('div', { class: 'row' },
      h('div', { class: 'ftitle' }, '讲题回顾（' + w.steps.length + ' 步 · ' + walkKindText(w.kind) + '）'),
      h('span', { class: 'grow' }),
      h('button', {
        class: 'btn btn-ghost btn-sm', onclick: function () { S.recapOpen = !S.recapOpen; render(); }
      }, open ? '收起' : '展开回看')
    ));
    if (!open) return box;
    w.steps.forEach(function (st, i) {
      var sec = h('div', { class: 'recap-step' });
      sec.appendChild(h('div', { class: 'small muted' }, '第 ' + (i + 1) + ' 步 · ' + stepTag(st)));
      if (w.kind === 'C' && q.fig && q.fig.layers) sec.appendChild(walkFig(q, i));
      sec.appendChild(stepBody(st, 'recap', w));
      box.appendChild(sec);
    });
    return box;
  }

  /* 图形/讲题档位标识：只标元信息（这题有没有图、讲题走不走图），不含任何答案线索。
     判定直接问 MT.isTeachC（与 MT.teachOf 的 C 分支同一把尺子），不在这里另抄一份 C 判定：
     所以 sector / arclen 的「反求」变式（主动不挂图）会老实显示成「有图」或无标识。 */
  function figBadge(q) {
    if (!q) return null;
    if (MT.isTeachC(q)) return h('span', { class: 'pill figbadge c', title: '图解讲题（C 档）' }, '图');
    if (figOf(q)) return h('span', { class: 'pill figbadge', title: '有题设图（讲题不走图解）' }, '图');
    return null;
  }

  function renderPractice() {
    if (S.example) { renderExample(); return; }
    var q = S.q, s = S.sess;
    if (!q) { go('today'); return; }
    /* 讲题期间：答错后一步一停，此时不能露出正确答案、✓/✗、fb、订正区与「下一题」。
       只认这一个变量 —— 各处单独判 S.answered 必然漏改。
       「还没答」时讲题不可能有效：S.answered 为假一律不算 walking，
       兜住「手动换题/回炉快照重渲染」绕过 nextQuestion() 导致 S.walk 残留的情况。 */
    var walking = !!(S.answered && S.walk && !S.walk.done);
    var head = h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('span', { class: 'pill' }, s.single ? '单题重做' : (S.mode === 'wrong' ? '错题回炉' : (MT.moduleById(s.mod).name + (s.groupLabel ? ' · ' + s.groupLabel : '')))),
      h('span', { class: 'small muted' }, (q.title || '')),
      figBadge(q),
      h('span', { class: 'grow' }),
      h('span', { class: 'small muted' }, Math.min(s.done + (S.answered && !walking ? 0 : 1), s.total) + ' / ' + s.total)
    );
    app.appendChild(head);
    var prog = h('div', { class: 'progress' }, h('i', { style: 'width:' + (s.done / s.total * 100) + '%' }));
    app.appendChild(prog);

    var card = h('div', { class: 'card', style: 'margin-top:12px' });
    card.appendChild(h('div', { class: 'qhead' },
      h('span', { class: 'pill' }, q.noLabel ? q.noLabel : (q.no ? qnoLabel(q.no) : (q.mod === 'entry' ? '得分点' : '新题'))),
      /* 回炉快照里没有 kp 时，用题型详解里的考点兜底 */
      (function () {
        var kp = q.kp || (MT.learnOf(q.mod, q.kind) || {}).kp;
        return kp ? h('span', { class: 'small muted' }, Array.isArray(kp) ? kp.join(' · ') : kp) : null;
      })()
    ));
    card.appendChild(h('div', { class: 'qbody', html: fracify(q.prompt) }));
    var figP = figOf(q);
    if (figP && figP.need) {
      card.appendChild(h('div', { class: 'figcap' }, figP.cap || '题图（答题时看这张）'));
      card.appendChild(h('div', { class: 'figbox' + (q.cropKey ? ' wide' : ''), html: MT.svgFor({ fig: figP }) }));
    }
    /* 小测错题：上面是卷面原题截图（fig），下面再挂一张「变式图」（fig2，如换点位的网格） */
    if (q.fig2) {
      card.appendChild(h('div', { class: 'figcap' }, q.fig2.cap || '变式图（练习用）'));
      card.appendChild(h('div', { class: 'figbox', html: MT.svgFor({ fig: q.fig2 }) }));
    }

    q.fields.forEach(function (f, i) {
      if (f.type === 'choice') {
        /* 选择题的 label 也要显示：小测错题里一题两三个「依据/结论」选择，
           不写 label 就分不清 A–D 是在回答哪一问 */
        if (f.label) card.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px' }, f.label));
        f.options.forEach(function (opt, oi) {
          var cls = 'opt';
          if (S.answered && !walking) { if (oi === f.ans) cls += ' ok'; else if (S.choice[i] === oi) cls += ' bad'; }
          else if (S.choice[i] === oi) cls += ' sel';
          card.appendChild(h('button', {
            class: cls, onclick: function () {
              if (S.answered && !walking) return;
              S.choice[i] = oi;
              S.draft = readDraft();   /* 重渲染前先存草稿，已填数字不丢 */
              render();
            }
          }, String.fromCharCode(65 + oi) + '. ' + opt));
        });
      } else if (f.type === 'expr') {
        var ewrap = h('div', { class: 'field' }, h('span', { class: 'lbl' }, f.label + '：'));
        var erow = h('div', { class: 'exprline' });
        var eparts = String(f.tpl || 'y = {}').split('{}');
        eparts.forEach(function (seg, si) {
          if (si > 0) erow.appendChild(h('input', {
            class: 'fone expr-slot', id: 'in' + i + '_' + (si - 1) + '_n', value: draftAt(i, si - 1),
            inputmode: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: '?'
          }));
          if (seg) erow.appendChild(h('span', { class: 'exprtxt' }, seg));
        });
        ewrap.appendChild(erow);
        if (S.answered && !walking) ewrap.appendChild(h('span', { class: 'unit', style: 'color:' + (S.res.res[i].ok ? 'var(--ok)' : 'var(--bad)') }, S.res.res[i].ok ? '✓' : '✗'));
        card.appendChild(ewrap);
      } else if (f.type === 'set') {
        var wrap = h('div', { class: 'field' }, h('span', { class: 'lbl' }, f.label + '：'));
        for (var j = 0; j < nSlots(f); j++) {
          wrap.appendChild(numInput('in' + i + '_' + j, draftAt(i, j), S.answered && !walking ? (S.res.res[i].ok ? 'ok' : 'bad') : ''));
        }
        card.appendChild(wrap);
      } else {
        card.appendChild(h('div', { class: 'field' },
          h('span', { class: 'lbl' }, f.label),
          numInput('in' + i, draftAt(i), S.answered && !walking ? (S.res.res[i].ok ? 'ok' : 'bad') : ''),
          f.unit ? h('span', { class: 'unit' }, f.unit) : null
        ));
      }
    });

    if (!S.answered && !walking) {
      card.appendChild(h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'btn btn-ghost btn-sm', onclick: function () { S.draft = readDraft(); S.scratch = !S.scratch; render(); } }, S.scratch ? '收起草稿' : '草稿纸'),
        h('button', { class: 'btn btn-sm', onclick: function () {
          /* 例题必须和当前这题同题型：今日任务/开始一轮的 sess.kind 是 null，要用当前题的 kind */
          var mod = S.sess.mod === 'wrong' ? ((S.q && S.q.mod) || 'drill') : S.sess.mod;
          var kind = (S.q && S.q.kind) || S.sess.kind || null;
          S.back = { q: S.q, sess: S.sess, draft: readDraft(), choice: S.choice, hint: S.hint };
          startExample(mod, kind);
        } }, '例题'),
        s.single ? h('button', { class: 'btn btn-ghost btn-sm', onclick: function () { go('report'); } }, '回报告页') :
          (S.mode === 'wrong' ? h('button', { class: 'btn btn-ghost btn-sm', onclick: skipWrong }, '跳过本题（换一道）') :
            (s.skippable ? h('button', { class: 'btn btn-ghost btn-sm', onclick: skipGroupQuestion }, '跳过此题（换一道）') : null))
      ));
      card.appendChild(h('div', { class: 'small muted' }, '负号写哪儿都算对；系数位只写一个「−」也算 −1；回车提交。'));
      if (S.scratch) card.appendChild(scratchPad());
    }

    if (q.tip && !S.answered && !walking && S.hint && !S.dontKnow) card.appendChild(h('div', { class: 'tipbox', html: '提示：' + fracify(q.tip) }));
    if (!S.answered && !walking && S.dontKnow) card.appendChild(learnPanel(q, false));

    if (walking) {
      card.appendChild(renderWalk());
    } else if (!S.answered) {
      card.appendChild(h('div', { class: 'row', style: 'margin-top:16px' },
        h('button', { class: 'btn btn-primary', onclick: submit }, '提交'),
        h('button', { class: 'btn btn-ghost', onclick: function () {
          S.draft = readDraft();
          S.hint = true;                 /* 「不会」＝看过详解：回炉时不记为有效答对 */
          S.dontKnow = true;
          render();
        } }, S.dontKnow ? '详解已展开' : '不会，看详解'),
        h('button', { class: 'btn btn-ghost', onclick: function () { S.draft = readDraft(); S.hint = true; render(); } }, S.hint ? '提示已展开' : '看提示'),
        h('span', { class: 'grow' }),
        h('span', { class: 'small muted' }, '回车提交')
      ));
    } else {
      var fb = h('div', { class: 'fb ' + (S.res.ok ? 'good' : 'bad') });
      fb.appendChild(h('div', { class: 'ftitle' }, S.res.ok ? '✓ 全对' : '✗ 差一点（' + S.res.got + '/' + S.res.total + ' 个空对）'));
      var ul = h('ul');
      q.fields.forEach(function (f, i) {
        ul.appendChild(h('li', {
          html: (f.label ? escLt(f.label) + ' ' : '') + '正确答案：' + fracify(MT.ansText(f)) +
            (S.res.res[i].ok ? '' : '（你填的是 ' + fracify(rawAns(i)) + '）')
        }));
      });
      fb.appendChild(ul);
      (q.explain || []).forEach(function (line) { fb.appendChild(h('div', { class: 'small', html: fracify(line) })); });
      /* 讲题走过的图不在这里重画（硬规则 7）：C 档的图只在讲题里出现，
         走完已经看过整张图，再画一遍「图象验证」是重复。 */
      if (figP && !figP.need && !figP.layers) {
        fb.appendChild(h('div', { class: 'figcap' }, '图象验证：上面的式子画出来是这样——对着图再读一遍顶点、交点、增减。'));
        fb.appendChild(h('div', { class: 'figbox' + (q.cropKey ? ' wide' : ''), html: MT.svgFor({ fig: figP }) }));
      }
      card.appendChild(fb);
      /* 讲题回顾：走过/跳过讲题才画。放在 fb 之后、订正区之前 —— 订正时要对着它回看。 */
      var recap = renderRecap();
      if (recap) card.appendChild(recap);
      /* 错题（带 learn 的题型）：答完把「考点/错因/分步/易错/模型」再摊开一遍，订正前先看懂 */
      if (!S.res.ok && (q.learn || MT.learnOf(q.mod, q.kind))) card.appendChild(learnPanel(q, true));

      /* 答错必须订正：把正确答案重新填一遍，对了才出现「下一题」 */
      if (S.fix && !S.fix.ok) {
        var fxb = h('div', { class: 'fb', style: 'margin-top:10px' });
        fxb.appendChild(h('div', { class: 'ftitle' }, '订正：照着上面的解析，把正确答案重新填一遍'));
        S.fix.fields.forEach(function (i) {
          var f = q.fields[i];
          if (f.type === 'expr') {
            var ew = h('div', { class: 'field' }, h('span', { class: 'lbl' }, f.label + '：'));
            var er = h('div', { class: 'exprline' });
            String(f.tpl || 'y = {}').split('{}').forEach(function (seg, si) {
              if (si > 0) er.appendChild(h('input', { class: 'fone expr-slot', id: 'fx' + i + '_' + (si - 1), placeholder: '?' }));
              if (seg) er.appendChild(h('span', { class: 'exprtxt' }, seg));
            });
            ew.appendChild(er);
            fxb.appendChild(ew);
          } else if (f.type === 'set') {
            var w = h('div', { class: 'field' }, h('span', { class: 'lbl' }, f.label + '：'));
            for (var j = 0; j < nSlots(f); j++) w.appendChild(h('input', { class: 'fone', id: 'fx' + i + '_' + j, placeholder: '数字' }));
            fxb.appendChild(w);
          } else {
            fxb.appendChild(h('div', { class: 'field' },
              h('span', { class: 'lbl' }, f.label),
              h('input', { class: 'fone', id: 'fx' + i, placeholder: '数字' }),
              f.unit ? h('span', { class: 'unit' }, f.unit) : null
            ));
          }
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

    /* 自动聚焦第一个空：打开题就能直接打字 */
    if (!S.answered && !walking) {
      setTimeout(function () {
        var el = document.querySelector ? document.querySelector('.fone') : null;
        if (el && el.focus) { try { el.focus(); } catch (e) { } }
      }, 30);
    }
  }
  /* 一个字段要填几个数：expr 看模板空数，set 看 n */
  function nSlots(f) { return f.type === 'expr' ? (f.ans || []).length : f.n; }
  function draftAt(i, j) {
    var d = S.draft && S.draft[i];
    if (d == null) return '';
    if (j != null) d = d[j];
    return (typeof d === 'string') ? d : '';
  }
  /* 普通输入框：整数、小数、分数（1/2 或 ½）都能直接打；负号写哪儿都算对 */
  function numInput(base, val, cls) {
    var v = (val && typeof val === 'object') ? (val.n || '') : (val || '');
    return h('div', { class: 'fin ' + (cls || '') },
      h('input', {
        class: 'fone', id: base + '_n', value: v, inputmode: 'text', autocomplete: 'off', spellcheck: 'false',
        placeholder: '数字'
      })
    );
  }
  /* 草稿纸：鼠标 / 手指 / 触控笔都能写，不识别，只当纸用 */
  function scratchPad() {
    var cv = h('canvas', { class: 'pad', width: 900, height: 420 });
    var wrap = h('div', { class: 'padwrap' },
      cv,
      h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { class: 'btn btn-sm', onclick: function (e) { cv._pen = !cv._pen; e.currentTarget.textContent = cv._pen ? '工具：橡皮' : '工具：笔'; } }, '工具：笔'),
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
  function toggleSign(id) {
    var el = document.getElementById(id);
    if (!el) return;
    var v = String(el.value || '');
    el.value = v.charAt(0) === '-' ? v.slice(1) : '-' + v;
  }
  function readFracObj(base) {
    var el = document.getElementById(base + '_n');
    return el ? String(el.value || '') : '';
  }
  /* 题干/解析走 innerHTML，但数学里的 `0<x<5`、`a<b` 会被浏览器当成标签起始，
     一路吞到下一个 `>`（`<x<5 …</span>` 整段消失，孩子看到的就是半截话）。
     这里只放行白名单标签，其余 `<` 一律转义。先把合法标签换成占位符，避免误伤。 */
  var SAFE_TAGS = /<\/?(?:br|span|b|i|sub|sup)\b[^<>]*>/gi;
  function escLt(s) {
    var keep = [];
    var t = String(s == null ? '' : s).replace(SAFE_TAGS, function (m) {
      keep.push(m);
      return '\u0001' + (keep.length - 1) + '\u0001';
    });
    t = t.replace(/</g, '&lt;');
    return t.replace(/\u0001(\d+)\u0001/g, function (m, i) { return keep[+i]; });
  }
  /* 把文本里的 1/2、-1/2、1/-2 都显示成上下结构的分数（负号统一放分子前） */
  function fracify(s) {
    return escLt(s).replace(/([−-]?)(\d+)\s*\/\s*([−-]?)(\d+)/g, function (m, sa, a, sb, b) {
      var neg = (sa === '-' || sa === '−') !== (sb === '-' || sb === '−');
      return '<span class="frac"><i>' + (neg ? '−' : '') + a + '</i><i>' + b + '</i></span>';
    });
  }
  function readDraft() {
    var out = [];
    S.q.fields.forEach(function (f, i) {
      /* 选择也算草稿的一部分：重渲染/存草稿时别把已选的选项抹掉，
         提交时只读这一份，避免 S.choice 与 S.draft 各说各话（2026-11-26 修） */
      if (f.type === 'choice') {
        var c = S.choice[i] != null ? S.choice[i] : (S.draft && typeof S.draft[i] === 'number' ? S.draft[i] : '');
        out.push(c); return;
      }
      if (f.type === 'set' || f.type === 'expr') {
        var arr = [];
        for (var j = 0; j < nSlots(f); j++) arr.push(readFracObj('in' + i + '_' + j));
        out.push(arr);
      } else out.push(readFracObj('in' + i));
    });
    return out;
  }
  function rawAns(i) {
    var f = S.q.fields[i], v = (S.lastVals || [])[i];
    if (f.type === 'choice') {
      var c = S.choice[i] != null ? S.choice[i] : (v != null ? v : '');
      return (typeof c === 'number' && c >= 0) ? String.fromCharCode(65 + c) : '未选';
    }
    if (f.type === 'set' || f.type === 'expr') {
      return (v || []).map(function (o) { return o ? String(o) : '空'; }).join('、');
    }
    return v ? String(v) : '空';
  }

  /* ---------- 当日题单快照：那天到底做了哪几题（复盘用，只留最近 14 天） ---------- */
  var SNAP_DAYS = 14;
  /* 同一天同一题可能做两遍，所以键要带时间戳；只按题干去重会把第二遍吞掉 */
  function snapKey(q) { return [q.mod || '', q.kind || '', q.p || '', q.t || 0].join('|'); }
  function snapAdd(mod, q, res, sec) {
    var k = today();
    var d = DB.days[k] || (DB.days[k] = { qs: [] });
    d.qs.push({
      mod: mod, kind: q.kind || '', kn: q.title || '',
      p: String(q.prompt || '').replace(/<br>/g, ' ').slice(0, 160),
      a: (q.fields || []).map(function (f) { return MT.ansText(f); }).join('；').slice(0, 140),
      ok: !!res.ok, sec: sec, t: Date.now()
    });
    var keys = dayKeys();
    while (keys.length > SNAP_DAYS) delete DB.days[keys.shift()];
  }

  function submit() {
    /* 讲题期间 S.answered 已是 true，这条守卫必须继续拦住：放行会重新判分、
       再 push 一条 DB.recs、s.done 多加一次（重复入库）。
       它拦的是「再提交一次」，不是「露出答案」，所以归 S.answered 管、不归 walking 管。 */
    if (S.answered || S.example) return;
    var q = S.q;
    var draft = readDraft();
    /* 有任何一个空没填就不判分、不记记录、不进错题本。
       以前只在「全空」时才拦，漏选一个依据照样判分：页面报「2/3 个空对」、
       题目被塞进错题本，孩子以为自己填对了却被判错（2026-11-26 修）。
       选择题的值统一从 draft 读（readDraft 已把 S.choice 并进去），不再两处状态来源。 */
    function emptyField(f, i) {
      var d = draft[i];
      if (f.type === 'choice') return !(typeof d === 'number' && d >= 0);
      if (Array.isArray(d)) return !d.some(function (x) { return String(x == null ? '' : x).trim() !== ''; });
      return String(d == null ? '' : d).trim() === '';
    }
    var missing = [];
    q.fields.forEach(function (f, i) { if (emptyField(f, i)) missing.push(i); });
    if (missing.length) {
      var names = missing.map(function (i) { return q.fields[i].label || ('第 ' + (i + 1) + ' 空'); });
      alert('还没填完：' + names.join('、') + '。选择题要先点一下选项。');
      return;
    }
    var vals = q.fields.map(function (f, i) {
      if (f.type === 'choice') return draft[i];
      /* 原始输入 → 判分数值统一走 core.fieldVals：系数位只写一个「−」按 −1 判（2026-11-26） */
      return MT.fieldVals(f, draft[i]);
    });
    var res = MT.judge(q, vals);
    S.lastVals = draft;
    S.draft = draft;
    var fixIdx = [];
    if (!res.ok) {
      q.fields.forEach(function (f, i) { if (!res.res[i].ok && f.type !== 'choice') fixIdx.push(i); });
    }
    S.fix = fixIdx.length ? { fields: fixIdx, ok: false, tries: 0 } : null;
    var sec = Math.max(1, Math.round((Date.now() - S.t0) / 1000));
    S.res = res; S.answered = true;
    var s = S.sess;
    s.done++;
    if (res.ok) s.right++;
    var recMod = s.mod === 'wrong' ? (S.q.mod || 'drill') : s.mod;
    /* qid 要和历史记录兼容：entry 的 kind 现在是得分点 id，拼进去会把老记录拆成两条 */
    var qid = recMod + '.' + (q.mod === 'entry' ? '' : (q.kind || '')) + '.' + String(q.title || '');
    DB.recs.push({ ts: Date.now(), mod: recMod, kind: q.kind, kn: q.title, ok: res.ok, got: res.got, total: res.total, sec: sec, hint: S.hint, mode: S.mode, daily: !!s.daily,
      qid: qid, sig: MT.sigOf(q), skel: MT.skelOf(q), round: s.round || 0 });
    /* 记住这个模块最近练的题型：模块页「先看例题」用它，别随机抽到别的题型 */
    if (q.kind) { DB.meta.lastKind = DB.meta.lastKind || {}; DB.meta.lastKind[recMod] = q.kind; }
    snapAdd(s.mod === 'wrong' ? (S.q.mod || 'drill') : s.mod, q, res, sec);
    reviewAnswer(q, res.ok, sec, qid);   /* 统一错题回炉（ADR-0010）：连对2次+行为约束才算掌握 */
    save();
    /* 讲题插在最后：记录、回炉、订正全部照旧跑完再进。
       不在 res.ok === false 处提前 return —— 那会跳过 DB.recs.push 与 reviewAnswer，答错不进错题本。 */
    if (!res.ok) {
      var t = MT.teachOf(q);
      S.walk = t ? { i: 0, picked: -1, revealed: false, done: false, kind: t.kind, steps: t.steps, order: null, orderFor: -1 } : null;
    }
    render();
  }
  function submitFix() {
    if (!S.fix || S.fix.ok) return;
    var q = S.q, fields = [], vals = [];
    S.fix.fields.forEach(function (i) {
      var f = q.fields[i], raw;
      fields.push(f);
      if (f.type === 'set' || f.type === 'expr') {
        raw = [];
        for (var j = 0; j < nSlots(f); j++) {
          var el = document.getElementById('fx' + i + '_' + j);
          raw.push(el ? el.value : '');
        }
      } else {
        var el2 = document.getElementById('fx' + i);
        raw = el2 ? el2.value : '';
      }
      /* 订正与提交同一把尺子：系数位写「−」也算 −1，否则孩子订正时照样被判错 */
      vals.push(MT.fieldVals(f, raw));
    });
    var r = MT.judge({ fields: fields }, vals);
    if (r.ok) {
      S.fix.ok = true;
      var last = DB.recs[DB.recs.length - 1];
      /* fixTries：0 = 讲完一次就填对（报告页「讲完就懂」用它）；
         现在只写 fixed=true，分不出第几次订正对的。 */
      if (last) { last.fixed = true; last.fixTries = S.fix.tries; }
      save();
    } else {
      S.fix.tries++;
    }
    render();
  }

  function next() {
    if (S.sess.done >= S.sess.total) { S.view = 'summary'; render(); return; }
    nextQuestion();
  }

  /* ---------- 错题本（共享回炉内核 ADR-0010，规则只在 工具/trainer/review.js） ---------- */
  function wrongKey(q) { return q.id + '|' + String(q.prompt).slice(0, 60); }
  /* 原题裁切图（第 12 周）不进错题本：base64 动辄几十 KB，快照只存 cropKey，渲染时按 key 重建 */
  function figOf(q) {
    if (q.fig) return q.fig;
    if (q.cropKey && MT.cropFig) return MT.cropFig({ key: q.cropKey, cap: q.cropCap });
    return null;
  }
  /* 数学最短有效用时：选择/填空 3 秒，写解析式/大题前两步(entry，含单空题) 10 秒 */
  function minSecOf(q) { return (q.mod === 'write' || q.mod === 'entry' || (q.fields && q.fields.length > 1)) ? 10 : 3; }
  function reviewAnswer(q, ok, sec, qid) {
    var R = window.__ltReview, k = wrongKey(q), w = DB.wrong[k], now = Date.now();
    if (R.migrate(w, now)) save();
    if (!ok) {
      if (!w) {
        w = { id: q.id, qid: qid, mod: q.mod || S.sess.mod, kind: q.kind, title: q.title, prompt: q.prompt,
          fields: q.fields, explain: q.explain, tip: q.tip, kp: q.kp, no: q.no, noLabel: q.noLabel,
          cropKey: q.cropKey, cropCap: q.cropCap, fig: q.cropKey ? null : q.fig,
          /* fig2 是生成的小 SVG（几 KB，不含 base64），存下来回炉时才不会丢题设图；裁切大图仍只存 cropKey */
          fig2: q.fig2 || null };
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

  /* ---------- 本轮总结 ---------- */
  function renderSummary() {
    var s = S.sess;
    var mins = Math.max(1, Math.round((Date.now() - s.t0) / 60000));
    /* 专练未覆盖会提前收尾：分母按实际做了几题算，别显示 5/8 好像欠了 3 题 */
    var total = s.coveredOut ? s.done : s.total;
    /* 错题库跳过是「推到明天」，那道没作答，不算分母；
       板块随机跳过已换题（或删题顺延），队列里每道最终都作答了，分母仍是 total。 */
    var answered = s.skippable ? total : Math.max(0, total - (s.skipped || 0));
    app.appendChild(h('div', { class: 'card', style: 'text-align:center;padding:28px 18px' },
      h('div', { style: 'font-size:44px;line-height:1.1' }, s.right === total ? '🎉' : (s.right / (total || 1) >= .6 ? '👍' : '💪')),
      h('h2', { style: 'margin:8px 0 4px' }, s.right + ' / ' + (answered || total) + ' 全对'),
      h('p', { class: 'muted' }, '用时约 ' + mins + ' 分钟 · 正确率 ' + pct(s.right, answered || total || 1) + '%' +
        (s.skipped ? (s.skippable ? ' · 跳过 ' + s.skipped + ' 题（已换题，不计入正确率）' :
          ' · 跳过 ' + s.skipped + ' 题（明天再来' + (s.supplemented ? '，已顺补 ' + s.supplemented + ' 题' : '') + '）') : '') +
        (s.coveredOut ? ' · 这个范围里没做过的题已经做完了' : '')),
      h('div', { class: 'row', style: 'justify-content:center;margin-top:16px' },
        h('button', { class: 'btn btn-primary', onclick: function () {
          if (s.mode === 'nocover') startNocover(s.mod, s.kind);
          else if (s.replay) s.replay();
          else if (s.mod === 'wrong') startWrong();
          else if (s.daily) startDaily(s.mod);
          else startSession(s.mod, s.kind, s.total);
        } }, '再来一轮'),
        h('button', { class: 'btn', onclick: function () { go(s.single ? 'report' : 'today'); } }, s.single ? '回报告' : '回今日')
      )
    ));
    var tips = [];
    if (s.right / (total || 1) < .6) tips.push('正确率偏低：先点「看提示」把例题看懂，再独立做一遍。');
    if (s.mod === 'write' && s.right / (total || 1) < .8) tips.push('写解析式的目标是一次就对：设 → 代 → 求，三步各写一行。');
    if (s.mod === 'entry' && s.right / (total || 1) < .7) tips.push('前两步的关键是「先落笔」：写出设、列出式子，比算完更重要。');
    if (tips.length) app.appendChild(h('div', { class: 'card' }, h('b', null, '下一步'), tips.map(function (t) { return h('p', { class: 'small' }, '· ' + t); })));
  }

  /* ---------- 报告 ---------- */
  /* 讲题效果里的「3 天后回炉答对」：按 qid 找 3 天后的回炉记录，统计答对数。
     分两组：走过讲题的（rs）与同模块没走讲题的（peers）——规范 5.5 要的是「走 vs 没走」，
     只报走的那组等于把指标退化成绝对答对率，看不出讲题有没有用。
     两组各自建 qid → 首次时间（同一道题可能走过也跳过，各算各的）。
     没有样本时 n = 0，表格里显示「—」，不虚报 0%。 */
  function laterOkOf(rs, peers) {
    var DAY3 = 3 * MT.DAY;
    function count(list) {
      var qids = {}, n = 0, ok = 0;
      list.forEach(function (r) { if (r.qid) qids[r.qid] = Math.min(qids[r.qid] || Infinity, r.ts); });
      DB.recs.forEach(function (r) {
        if (r.mode !== 'wrong' || !r.qid || qids[r.qid] == null) return;
        if (r.ts - qids[r.qid] < DAY3) return;
        n++; if (r.ok) ok++;
      });
      return { n: n, ok: ok };
    }
    return { walk: count(rs), noWalk: count(peers || []) };
  }

  function renderReport() {
    var recs = DB.recs;
    var ok = recs.filter(function (r) { return r.ok; }).length;
    var secs = recs.reduce(function (a, r) { return a + (r.sec || 0); }, 0);
    app.appendChild(h('div', { class: 'grid' },
      statCard('累计题数', recs.length),
      statCard('总正确率', recs.length ? pct(ok, recs.length) + '%' : '—'),
      statCard('累计用时', recs.length ? fmtSec(secs) : '—'),
      statCard('错题本', Object.keys(DB.wrong).length)
    ));

    /* 知识覆盖面：分母 = 每个题型的「不同情境数」（core 的 SKELS），按模块汇总 */
    var covDone = 0, covPool = 0, covLegacy = 0, covRows = h('div');
    MT.modules.forEach(function (m) {
      var c = coverOfMod(m);
      covLegacy += c.legacy || 0;
      if (c.pool) { covDone += c.done; covPool += c.pool; }
      covRows.appendChild(h('div', { style: 'margin-top:10px' },
        h('div', { class: 'row' }, h('b', { class: 'small' }, m.icon + ' ' + m.name), h('span', { class: 'grow' }),
          h('span', { class: 'small muted' }, c.pct == null ? '不限量 · 已练 ' + c.done : c.done + ' / ' + c.pool + ' · ' + c.pct + '%')),
        h('div', { class: 'bar', style: 'margin-top:4px' },
          h('i', { style: 'width:' + (c.pct || 0) + '%' }))));
    });
    app.appendChild(h('div', { class: 'card', style: 'margin-top:16px' },
      h('h3', { style: 'margin-top:0' }, '知识覆盖面（见过多少个不同情境）'),
      h('p', { class: 'small muted', style: 'margin:0 0 4px' },
        '全科 ' + covDone + ' / ' + covPool + ' 个情境（' + pct(covDone, covPool || 1) + '%）。分母是每个题型的「不同情境数」——' +
        '题干抹平数字后去重：同一句话换十几次数值只算一个情境，所以这个百分比涨得动，也更能看出哪里没见过。' +
        '纯数字随机的题型（判别式、写解析式各题型）不计百分比。' +
        (covLegacy ? '另有 ' + covLegacy + ' 条早期记录没有情境指纹，不知道属于哪个情境，未计入分子。' : '')),
      covRows));

    /* 讲题效果：答错后走过讲题的题，按模块分开列（quiz 单独一行，不和基础快练混）。
       走完率 = walkStep === walkTotal 的条数 ÷ walk === 1 的条数
       讲完就懂 = fixTries === 0 的条数 ÷ 走完的条数
       3 天后回炉答对率 = 按 qid 关联后续记录，走过 vs 没走过 */
    var walked = recs.filter(function (r) { return r.walk === 1; });
    var wc2 = h('div', { class: 'card', style: 'margin-top:16px' },
      h('h3', { style: 'margin-top:0' }, '讲题效果（答错后一步一停）'));
    if (!walked.length) {
      wc2.appendChild(h('div', { class: 'empty' }, '还没有走过讲题的题——答错一道就会自动进入'));
    } else {
      var byModW = {};
      walked.forEach(function (r) { (byModW[r.mod] = byModW[r.mod] || []).push(r); });
      var t3 = h('table', { class: 'tb' }, h('tr', null,
        h('th', null, '模块'), h('th', { class: 'n' }, '走过讲题'), h('th', { class: 'n' }, '走完率'),
        h('th', { class: 'n' }, '讲完就懂'), h('th', { class: 'n' }, '3 天后回炉答对（走 / 没走）')));
      Object.keys(byModW).forEach(function (k) {
        var rs = byModW[k];
        var fin = rs.filter(function (r) { return r.walkStep === r.walkTotal; });
        var firstTry = fin.filter(function (r) { return r.fixTries === 0; });
        /* 对照组：同模块答错但没走讲题的（含当时点「不会」看详解的），只取答错的记录 */
        var peers = recs.filter(function (r) { return r.mod === k && !r.ok && r.walk !== 1; });
        var later = laterOkOf(rs, peers), lw = later.walk, ln = later.noWalk;
        /* 没样本也把两组摆出来（显示「—」）：让「等数据」和「这列坏了」看得出来是两回事 */
        var laterCell = (lw.n ? '走 ' + lw.ok + '/' + lw.n + '（' + pct(lw.ok, lw.n) + '%）' : '走 —') +
          ' · ' + (ln.n ? '没走 ' + ln.ok + '/' + ln.n + '（' + pct(ln.ok, ln.n) + '%）' : '没走 —');
        t3.appendChild(h('tr', null,
          h('td', null, (MT.moduleById(k) || {}).name || k),
          h('td', { class: 'n' }, rs.length),
          h('td', { class: 'n' }, fin.length + ' / ' + rs.length + '（' + pct(fin.length, rs.length) + '%）'),
          h('td', { class: 'n' }, fin.length ? firstTry.length + ' / ' + fin.length + '（' + pct(firstTry.length, fin.length) + '%）' : '—'),
          h('td', { class: 'n' }, laterCell)));
      });
      wc2.appendChild(t3);
      wc2.appendChild(h('p', { class: 'small muted', style: 'margin:8px 0 0' },
        '走完率 = 走完全部步骤的条数 ÷ 走过讲题的条数（点「跳过」也算走过，但不计入走完）。' +
        '讲完就懂 = 走完后第一次订正就填对的条数 ÷ 走完的条数。' +
        '3 天后回炉答对 = 同一道题（按 qid）在 3 天后的回炉记录里答对的比例，' +
        '分「走过讲题」与「同模块答错但没走讲题」两组对照——只报走过的那组看不出讲题有没有用。' +
        '一个孩子一周几十题，长期指标要攒一个月才准，先看前两个。'));
    }
    app.appendChild(wc2);

    /* 按模块 */
    var byMod = {};
    recs.forEach(function (r) { var k = r.mod; (byMod[k] = byMod[k] || []).push(r); });
    var t1 = h('table', { class: 'tb' }, h('tr', null, h('th', null, '模块'), h('th', { class: 'n' }, '题数'), h('th', { class: 'n' }, '正确率'), h('th', { class: 'n' }, '平均用时')));
    Object.keys(byMod).forEach(function (k) {
      var rs = byMod[k], o = rs.filter(function (r) { return r.ok; }).length;
      var name = (MT.moduleById(k) || {}).name || k;
      t1.appendChild(h('tr', null, h('td', null, name), h('td', { class: 'n' }, rs.length), h('td', { class: 'n' }, pct(o, rs.length) + '%'), h('td', { class: 'n' }, fmtSec(rs.reduce(function (a, r) { return a + r.sec; }, 0) / rs.length))));
    });
    app.appendChild(h('div', { class: 'card', style: 'margin-top:16px' }, h('h3', { style: 'margin-top:0' }, '按模块'), t1));

    /* 按题型（≥5 题才显示） */
    var byKind = {};
    recs.forEach(function (r) { (byKind[r.kn || r.kind] = byKind[r.kn || r.kind] || []).push(r); });
    var rows = Object.keys(byKind).filter(function (k) { return byKind[k].length >= 5; }).sort(function (a, b) { return byKind[a].length - byKind[b].length; });
    var t2 = h('table', { class: 'tb' }, h('tr', null, h('th', null, '题型'), h('th', { class: 'n' }, '题数'), h('th', { class: 'n' }, '正确率')));
    rows.forEach(function (k) {
      var rs = byKind[k], o = rs.filter(function (r) { return r.ok; }).length;
      t2.appendChild(h('tr', null, h('td', null, k), h('td', { class: 'n' }, rs.length), h('td', { class: 'n' }, pct(o, rs.length) + '%')));
    });
    if (!rows.length) t2.appendChild(h('tr', null, h('td', { colspan: 3, class: 'muted small' }, '每个题型练满 5 题后显示')));
    app.appendChild(h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, '按题型（弱项在前）'), t2));

    /* 近 7 天 */
    var days = [], maxN = 1;
    for (var i = 6; i >= 0; i--) {
      var t = new Date(Date.now() - i * MT.DAY);
      var k = dayKey(t.getTime());
      var n = recs.filter(function (r) { return dayKey(r.ts) === k; }).length;
      maxN = Math.max(maxN, n);
      days.push({ label: (t.getMonth() + 1) + '/' + t.getDate(), n: n });
    }
    var spark = h('div', { class: 'spark' });
    days.forEach(function (x) {
      spark.appendChild(h('div', { class: 'col' },
        h('i', { style: 'height:' + Math.max(2, Math.round(x.n / maxN * 52)) + 'px' }),
        h('span', null, x.label)
      ));
    });
    app.appendChild(h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, '近 7 天题数'), spark));

    /* 错题本 · 按题型汇总：低分 / 从未回炉的题型排最前，一键只回炉本型 */
    var mast = kindMastery();
    var nowR = Date.now();
    var dueKeys = {}, dueTotal = 0;
    Object.keys(DB.wrong).forEach(function (k) {
      if (window.__ltReview.isDue(DB.wrong[k], nowR)) { dueKeys[k] = 1; dueTotal++; }
    });
    var wrongRecKinds = {};
    DB.recs.forEach(function (r) {
      if (r && r.mode === 'wrong' && r.kind) wrongRecKinds[r.kind] = (wrongRecKinds[r.kind] || 0) + 1;
    });
    var byKind = {};
    Object.keys(DB.wrong).forEach(function (k) {
      var w = DB.wrong[k];
      if (!w || !w.kind) return;
      var id = (w.mod && w.mod !== 'wrong' ? w.mod : 'drill') + '.' + w.kind;
      var a = byKind[id] || (byKind[id] = { id: id, kind: w.kind, n: 0, due: 0, title: w.title || '' });
      a.n++; if (dueKeys[k]) a.due++;
    });
    var krows = Object.keys(byKind).map(function (id) {
      var a = byKind[id], m = mast[id], rate = m ? m.rate : 1;
      var reviewed = wrongRecKinds[a.kind] || 0;
      var red = rate < 0.6 && !reviewed;
      return { a: a, m: m, rate: rate, red: red,
        tier: red ? 0 : (rate < 0.6 ? 1 : (rate < 0.85 ? 2 : 3)) };
    }).sort(function (x, y) {
      return (x.tier - y.tier) || (y.a.due - x.a.due) ||
        Math.round((x.rate - y.rate) * 100) || (y.a.n - x.a.n);
    });
    var redN = krows.filter(function (x) { return x.red; }).length;
    var kw = h('div', { class: 'card' },
      h('h3', { style: 'margin-top:0' }, '错题本 · 按题型汇总（共 ' + Object.keys(DB.wrong).length + ' 条 / 到期 ' + dueTotal + ' 条）'),
      h('p', { class: 'small muted', style: 'margin:0 0 8px' },
        '低分题型排最前，按「1/3/7/14 天 + 到期连对 2 次」清零；' +
        (redN ? '其中 ' + redN + ' 个题型得分率 <60% 且从未回炉，标为红灯。' : '暂无「低分且从未回炉」的红灯题型。')));
    if (!krows.length) kw.appendChild(h('div', { class: 'empty' }, '还没有错题'));
    krows.forEach(function (x) {
      var a = x.a, m = x.m, tags = [];
      if (x.red) tags.push('🔴 低分且从未回炉');
      else if (x.rate < 0.6) tags.push('需重建');
      if (a.due) tags.push('到期 ' + a.due);
      kw.appendChild(h('div', { class: 'wrongitem' },
        h('div', { class: 'wt' },
          h('b', null, a.title || a.kind),
          h('span', { class: 'small muted' }, ' · ' + a.id + (m ? ' · ' + m.n + ' 次 ' + Math.round(x.rate * 100) + '%' : '')),
          tags.length ? h('div', { class: 'small' }, tags.join(' · ')) : null),
        (a.due || x.rate < 0.6) ? h('button', {
          class: 'btn btn-sm' + (a.due ? ' btn-primary' : ''),
          title: '只回炉这个题型的到期错题；已清零但得分率仍 <60% 时开同型新题专练',
          onclick: function () { startWrong(a.id); }
        }, a.due ? '回炉本型' : '练同型 6') : null
      ));
    });
    kw.appendChild(h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn btn-primary btn-sm', onclick: function () { startWrong(); } },
        '回炉到期的' + (dueTotal ? '（' + dueTotal + '）' : ''))
    ));
    app.appendChild(kw);

    /* 错题明细（最近 5 条）：保留单题定向重做 */
    var ws = Object.keys(DB.wrong).map(function (k) { return DB.wrong[k]; })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }).slice(0, 5);
    var wc = h('div', { class: 'card', style: 'margin-top:16px' },
      h('h3', { style: 'margin-top:0' }, '错题明细（最近 5 条 · 可单题重做）'));
    if (!ws.length) wc.appendChild(h('div', { class: 'empty' }, '还没有错题'));
    ws.forEach(function (w) {
      var dueTxt = window.__ltReview.statusText(w);
      /* 预览只留纯文字：题干里的 <span class="muted small">、<br> 去掉后再转义，
         否则「0<x<5」这类会被 HTML 解析器吃掉半句话 */
      var brief = String(w.prompt == null ? '' : w.prompt).replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      wc.appendChild(h('div', { class: 'wrongitem' },
        h('div', { class: 'wt', html: escLt(brief.slice(0, 80)) + (brief.length > 80 ? '…' : '') }),
        h('div', { class: 'small muted' }, dueTxt),
        h('button', { class: 'btn btn-sm', title: '不按到期日，单独重做这一题（答对仍按回炉规则计）', onclick: function () { startOneWrong(w); } }, '重做本题')
      ));
    });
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

    /* 当日题单快照（最近 14 天，按天倒序） */
    var dkeys = dayKeys().reverse();
    var dc = h('div', { class: 'card' },
      h('h3', { style: 'margin-top:0' }, '题单快照（最近 14 天）'),
      h('p', { class: 'small muted', style: 'margin:0 0 8px' }, '每天做过的题逐条留档：题干、答案、对错、用时；导出 JSON 会一起带走。'));
    if (!dkeys.length) dc.appendChild(h('div', { class: 'empty' }, '还没有记录'));
    dkeys.forEach(function (k) {
      var d = DB.days[k];
      var qs = d.qs || [];
      var okN = qs.filter(function (x) { return x.ok; }).length;
      var sum = qs.reduce(function (a, x) { return a + (x.sec || 0); }, 0);
      dc.appendChild(h('div', { class: 'snapday' },
        h('div', { class: 'snaph' }, h('b', null, k),
          h('span', { class: 'small muted' }, ' · ' + qs.length + ' 题 · 对 ' + okN + ' · ' + fmtSec(sum))),
        h('div', null, qs.map(function (x) {
          return h('div', { class: 'snapq small' },
            h('span', { class: x.ok ? 'ok' : 'bad' }, x.ok ? '✓ ' : '✗ '),
            h('span', null, (x.kn ? '[' + x.kn + '] ' : '') + x.p + ' → ' + x.a));
        }))
      ));
    });
    app.appendChild(dc);

    /* 数据 */
    var data = h('div', { class: 'card' },
      h('h3', { style: 'margin-top:0' }, '数据'),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: exportJSON }, '导出 JSON'),
        h('button', { class: 'btn btn-sm', onclick: importJSON }, '导入 JSON'),
        h('button', { class: 'btn btn-sm', onclick: selfCheck }, '自检（每组 120 题）'),
        h('button', { class: 'btn btn-sm', style: 'color:#d93025', onclick: clearAll }, '清空记录')
      ),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'btn btn-sm', onclick: runSync }, '云同步（跨设备）'),
        h('button', { class: 'btn btn-sm btn-ghost', title: 'PAT 怎么生成', onclick: function () { alert(window.__ltSyncUI.patHelp); } }, 'PAT 是什么？'),
        h('input', { id: 'syncPat', type: 'password', placeholder: 'GitHub PAT（存本机）', style: 'flex:1;min-width:160px;padding:6px;border:1px solid var(--line);border-radius:8px' }),
        h('span', { id: 'syncMsg', class: 'small muted' })
      ),
      h('p', { class: 'small muted', style: 'margin-bottom:0' }, '记录只在本机浏览器；清缓存 / 换设备前先导出，放进 学习记录/。')
    );
    app.appendChild(data);
  }

  function exportJSON() {
    var blob = new Blob([JSON.stringify(DB, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    var t = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = '数学训练记录-' + t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0') + '.json';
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
          if (!o || o.v !== MT.VERSION || !Array.isArray(o.recs)) throw new Error('格式不对');
          /* recs/wrong 与云同步共用同一合并函数（merge.mjs 内联），同份导入两次不翻倍。
             脚手架族 recs 带 kn 无 prompt，合并键取 prompt[:40]||kn，见 ADR-0007 决定 4。
             days 是设备态、不进云同步载体；本地导入仍需它算连续天数，故照原样合并。 */
          var before = DB.recs.length;
          var merged = window.__ltMerge.mergeRecords(DB, o);
          DB.recs = merged.recs;
          Object.keys(merged.wrong || {}).forEach(function (k) {
            var w = merged.wrong[k];
            if (!w || !Array.isArray(w.fields) || typeof w.due !== 'number') return;   /* 结构坏的错题跳过 */
            DB.wrong[k] = w;
          });
          var added = DB.recs.length - before;
          Object.keys(o.days || {}).forEach(function (k) {
            var src = o.days[k];
            if (!src || !Array.isArray(src.qs)) return;
            var dst = DB.days[k] || (DB.days[k] = { qs: [] });
            var seen = {};
            dst.qs.forEach(function (q) { if (q && typeof q === 'object') seen[snapKey(q)] = 1; });
            src.qs.forEach(function (q) {
              if (!q || typeof q !== 'object') return;
              var sk = snapKey(q);
              if (seen[sk]) return;   /* 同一份文件导两次，题单快照不该翻倍 */
              seen[sk] = 1;
              dst.qs.push(q);
            });
          });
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
    var r = MT.selfTest(120);
    alert('自检：' + r.count + ' 题，' + (r.fails.length ? r.fails.length + ' 处失败\n' + r.fails.slice(0, 8).join('\n') : '全部通过') + '\n用时 ' + (Date.now() - t0) + ' ms');
  }
  function clearAll() {
    if (!confirm('清空所有记录和错题？建议先导出。')) return;
    DB = blankDB(); save(); render();
  }

  /* ---------- 启动 ---------- */
  Array.prototype.forEach.call(tabs.children, function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('data-go');
      if (v === 'today') { go('today'); return; }
      if (v === 'report') { go('report'); return; }
      go(v); /* 模块页：题型列表 + 例题 + 开始练 */
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || S.view !== 'practice' || S.example) return;
    /* 焦点在按钮上（尤其是「依据」选项、提交/下一题）时，回车属于这个按钮本身：
       浏览器会派发 click。这里若抢先 preventDefault + submit，选项的 click 就被吃掉，
       出现「点了 B、填空也对，却按 2/3 判错」（回炉三字段题最容易踩，2026-11-26 修）。 */
    if (e.target && String(e.target.tagName || '').toUpperCase() === 'BUTTON') return;
    e.preventDefault();
    /* 讲题期间回车不提交、不订正、不跳题：讲题有自己的「下一步」按钮，
       放行会让 S.fix.tries 白涨、或直接 next() 把整段讲题跳过去（回写丢失）。 */
    if (S.walk && !S.walk.done) return;
    if (!S.answered) { submit(); return; }
    if (S.fix && !S.fix.ok) { submitFix(); return; }
    next();
  });
  /* 段三：云同步适配层注入宿主接口（DB 读写/通知），报告页「云同步」按钮触发 runSync */
  if (window.__ltSyncUI) window.__ltSyncUI.init({
    getDB: function () { return DB; },
    setDB: function (d) { DB = normalizeDB(d); save(); render(); },   /* 云端回写也要过一遍规整，坏数据不能进内存 */
    notify: function (msg) { var el = document.getElementById('syncMsg'); if (el) el.textContent = msg; }
  });
  (function boot() {
    var hash = location.hash || '';
    var m = hash.match(/view=([a-z]+)/);
    var v = m && m[1];
    if (MT.moduleById(v)) { go(v); }   /* 模块页：drill / write / entry / quiz…按注册表走，加模块不用改这里 */
    else if (v === 'report') { go('report'); }
    else if (v === 'wrong') { startWrong(); }   /* 回炉直达：#view=wrong（三周导航状态条入口） */
    else { go('today'); v = null; }
    /* 三周冲刺导航深链：#view=drill&kind=eq[&act=example][&n=6]
       act=example 先看例题；n 限定题量（1–20，默认 6）。
       entry 模块是固定得分点，kind 传 entry.xx；只认模块里真实存在的题型/得分点，
       非法参数静默落回模块页，不让外部链接把做题状态搞坏。 */
    if (!v) return;
    var mod = MT.moduleById(v);
    if (!mod) return;
    var km = hash.match(/kind=([A-Za-z0-9_.]+)/);
    if (!km) return;
    if (kindIdsOf(mod).indexOf(km[1]) < 0) return;
    var am = hash.match(/act=([a-z]+)/);
    if (am && am[1] === 'example') { startExample(v, km[1]); return; }
    var nm = hash.match(/n=(\d+)/);
    startSession(v, km[1], nm ? Math.min(20, Math.max(1, parseInt(nm[1], 10))) : 6);
  })();

  /* 调试/自测钩子：不参与界面，供 node 里的 DOM 桩测试使用 */
  window.__mt = {
    S: S, db: function () { return DB; },
    fracify: fracify, escLt: escLt, normalizeDB: normalizeDB,
    startSession: startSession, startWrong: startWrong, startOneWrong: startOneWrong, startDaily: startDaily, startExample: startExample,
    startGroupRandom: startGroupRandom, startNocover: startNocover, startFreshKinds: startFreshKinds,
    cover: coverOf, coverMod: coverOfMod,
    plan: function () { return dayPlan(0, 'drill'); }, planRound: dayPlan, planPeek: planPreview,
    roundOf: roundOf, hist: histOf,
    submit: submit, submitFix: submitFix, next: next, go: go, render: render,
    skipWrong: skipWrong, skipGroupQuestion: skipGroupQuestion
  };
})();
