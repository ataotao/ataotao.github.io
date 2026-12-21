/* ============================================================
   化学闪练卡 · 核心逻辑（纯数据 + 出题 + 判分，不碰 DOM）
   节点：本文件由 build.mjs 内联为 core 脚本节点，check-flash.mjs 抽出跑自检
   ============================================================ */
var CH = (function () {
  'use strict';
  var VERSION = 1, DAY = 86400000;

  /* ---------- 可复现随机 ---------- */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function ri(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
  function shuffled(r, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pair(r, correct, wrongs) {
    /* 1 对 3：正确项 + 从错项里取 3，打乱 */
    var opts = [correct].concat(shuffled(r, wrongs).slice(0, 3));
    opts = shuffled(r, opts);
    return { type: 'choice', options: opts, ans: opts.indexOf(correct) };
  }

  /* ---------- 输入归一 ---------- */
  function parseNum(input) {
    if (input === null || input === undefined) return NaN;
    if (typeof input === 'number') return isFinite(input) ? input : NaN;
    var s = String(input).trim();
    if (!s) return NaN;
    s = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[．。]/g, '.').replace(/[−－—–]/g, '-').replace(/[，,\s]/g, '');
    if (/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return parseFloat(s);
    var s2 = s.replace(/[A-Za-z\u4e00-\u9fa5%°()（）\/·]+$/g, '');
    if (s2 && s2 !== s && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s2)) return parseFloat(s2);
    return NaN;
  }
  var SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-' };
  var SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
  function normChem(s) {
    s = String(s == null ? '' : s);
    s = s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, function (c) { return SUP[c] || c; });
    s = s.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, function (c) { return SUB[c] || c; });
    s = s.replace(/[（）]/g, function (m) { return m === '（' ? '(' : ')'; });
    s = s.replace(/[＋]/g, '+').replace(/[－]/g, '-');
    s = s.replace(/\s+/g, '');
    return s.toLowerCase();
  }
  function fmtNum(x) {
    if (!isFinite(x)) return '?';
    return String(Math.round(x * 1000) / 1000).replace('-', '−');
  }

  /* ---------- 化学方程式输入判分（type: 'eq'，2026-12-22 加）----------
     考场给分点拆开检查：① 化学式 + 配平（eqSkel：去条件/↑↓/空白，两边加数项排序后比对）
     ② 条件词（每条给可接受写法组，命中任一个即可）③ ↑/↓ 符号。返回是整体判对/判错。 */
  var EQ_CONDS = ['高温高压', '高温', '点燃', '通电', '催化剂', '催化', '加热', '光照', '△', 'δ', '二氧化锰', 'mno2'];
  function eqSkel(s) {
    s = String(s == null ? '' : s).replace(/＝/g, '=');
    s = normChem(s);
    s = s.replace(/[-—–]+>/g, '=').replace(/[→⟶]/g, '=');
    s = s.replace(/[↑↓^]/g, '').replace(/[-—–]/g, '').replace(/[、,，]/g, '');
    /* 条件只从「括号里」或「等号旁 / 式首尾」剥掉：MnO₂ 作为生成物出现在式子中间时不能被误删
       （否则 2KMnO₄=K₂MnO₄+O₂↑ 漏写 MnO₂ 会被判对）。 */
    var cw = EQ_CONDS.map(normChem).sort(function (a, b) { return b.length - a.length; }).join('|');
    var condOnly = new RegExp('^(?:' + cw + ')+$'), condRun = '(?:' + cw + ')+';
    s = s.replace(/\(([^()]*)\)/g, function (m, inner) { return condOnly.test(inner) ? '' : m; });
    for (var pass = 0; pass < 2; pass++) {
      s = s.replace(new RegExp('=' + condRun, 'g'), '=').replace(new RegExp(condRun + '=', 'g'), '=')
        .replace(new RegExp('^' + condRun), '').replace(new RegExp(condRun + '$'), '');
    }
    s = s.replace(/=+/g, '=').replace(/^=+|=$/g, '');
    return s.split('=').map(function (side) {
      return side.split('+').filter(function (t) { return !!t; }).sort().join('+');
    }).join('=');
  }
  function eqOk(f, v) {
    var raw = String(v == null ? '' : v), low = normChem(raw);
    var want = eqSkel(f.ans);
    var okSkel = eqSkel(raw) === want || (f.alts || []).some(function (a) { return eqSkel(a) === eqSkel(raw); });
    var okMark = !f.mark || raw.indexOf(f.mark) >= 0 || (f.mark === '↑' && raw.indexOf('^') >= 0);
    var okCond = (f.conds || []).every(function (grp) {
      return grp.some(function (c) { return low.indexOf(normChem(c)) >= 0; });
    });
    return okSkel && okMark && okCond;
  }

  /* ---------- 字段构造 ---------- */
  function cf(r, correct, wrongs, label) { var f = pair(r, correct, wrongs); f.label = label || ''; return f; }
  function nf(ans, label, unit, tol) { return { type: 'num', ans: ans, label: label || '', unit: unit || '', tol: tol == null ? 0.01 : tol }; }
  function tf(ans, label, alts) { return { type: 'text', ans: ans, label: label || '', alts: alts || [] }; }
  function ef(ans, label, opts) {
    opts = opts || {};
    return { type: 'eq', ans: ans, label: label || '', conds: opts.conds || [], mark: opts.mark || '', alts: opts.alts || [] };
  }

  /* ---------- 判分 ---------- */
  function judge(q, vals) {
    var res = q.fields.map(function (f, i) {
      var v = vals[i];
      if (f.type === 'choice') return { ok: v === f.ans };
      if (f.type === 'text') {
        var s = normChem(v);
        return { ok: s === normChem(f.ans) || (f.alts || []).some(function (a) { return s === normChem(a); }) };
      }
      if (f.type === 'eq') return { ok: eqOk(f, v) };
      var x = (typeof v === 'number') ? v : parseNum(v);
      if (!isFinite(x)) return { ok: false };
      return { ok: Math.abs(x - f.ans) <= (f.tol == null ? 0.01 : f.tol) + 1e-9 };
    });
    var got = res.filter(function (x) { return x.ok; }).length;
    return { ok: got === res.length, got: got, total: res.length, res: res };
  }
  function ansText(f) {
    if (f.type === 'choice') return f.options[f.ans];
    if (f.type === 'text' || f.type === 'eq') return f.ans;
    return fmtNum(f.ans) + (f.unit || '');
  }

  /* ============================================================
     生成器：每个 kind 一个 gen(r)，返回
     {title, prompt, fields:[...], tip, explain:[...], kp:[...]}
     ============================================================ */

  /* ---- 第一单元 走进化学世界 ---- */
  var CHANGES = [
    { c: '铁生锈', p: '把铁丝弯成铁圈' }, { c: '食物腐烂', p: '冰雪融化' },
    { c: '蜡烛燃烧', p: '蜡烛熔化' }, { c: '纸张燃烧', p: '纸张撕碎' },
    { c: '光合作用', p: '水蒸发' }, { c: '酿酒', p: '酒精挥发' },
    { c: '火药爆炸', p: '玻璃破碎' }, { c: '呼吸作用', p: '灯泡发光' }
  ];
  function genChange(r) {
    var list = shuffled(r, CHANGES);
    var askChem = r() < 0.5;
    var target = askChem ? list[0].c : list[0].p;
    var others = [];
    for (var i = 1; i < list.length; i++) others.push(askChem ? list[i].p : list[i].c);
    var f = cf(r, target, others);
    return {
      id: 'intro.change', kind: 'change', title: askChem ? '化学变化判断' : '物理变化判断',
      prompt: '下列变化中，属于' + (askChem ? '化学变化' : '物理变化') + '的是（　）',
      fields: [f],
      tip: '判断唯一标准：有没有新物质生成。发光、放热、变色、冒气都不是判据（灯泡发光也放热）。',
      explain: [askChem ? '「' + target + '」过程中生成了原来没有的新物质，是化学变化。' : '「' + target + '」只是形状或状态改变，没有新物质生成，是物理变化。',
        '口诀：化学变化 = 有新物质；物理变化 = 仅形状 / 状态改变。'],
      kp: ['物理变化与化学变化', '第一单元', '易错：现象≠本质']
    };
  }
  function genProperty(r) {
    var chem = [['铁能生锈', ['铁是银白色固体', '水在 0℃结冰', '酒精有刺激性气味']],
      ['木材可以燃烧', ['木材是棕色', '食盐能溶于水', '铜能导电']],
      ['粮食能酿酒', ['粮食是颗粒状', '氧气无色无味', '玻璃易碎']]];
    var phys = [['酒精易挥发', ['酒精能燃烧', '铁会生锈', '食物会腐烂']],
      ['水能溶解食盐', ['水能电解生成氢气', '氢气能燃烧', '铁在潮湿空气中生锈']],
      ['铜有良好的导电性', ['铜在空气中会生成铜绿', '镁条能燃烧', '煤炭能燃烧']]];
    var useChem = r() < 0.5;
    var bank = useChem ? chem : phys;
    var it = pick(r, bank);
    var f = cf(r, it[0], it[1]);
    return {
      id: 'intro.property', kind: 'property', title: useChem ? '化学性质判断' : '物理性质判断',
      prompt: '下列描述中，属于' + (useChem ? '化学性质' : '物理性质') + '的是（　）',
      fields: [f],
      tip: '性质描述里有「能 / 会 / 可以 / 易」等多半讲性质；要不要通过化学变化才能表现出来，是区分化学 / 物理性质的关键。',
      explain: ['「' + it[0] + '」' + (useChem ? '要通过化学变化才能表现出来，属于化学性质。' : '不需要发生化学变化就能表现出来，属于物理性质。'),
        '注意区分：物理变化 / 化学变化是「正在发生的过程」，物理性质 / 化学性质是「能力」。'],
      kp: ['物理性质与化学性质', '第一单元', '易错：性质与变化混淆']
    };
  }
  function genLabBasic(r) {
    var bank = [
      { t: '量筒读数', ok: '量筒读数时视线与凹液面最低处相平', bad: ['仰视读数', '俯视读数', '把量筒放在天平上称量'] },
      { t: '给试管里的液体加热', ok: '给试管里的液体加热，液体不超过试管容积的 1/3', bad: ['液体装满试管', '试管口朝着自己', '用酒精灯内焰加热'] },
      { t: '过滤操作', ok: '过滤时漏斗下端紧靠烧杯内壁', bad: ['漏斗下端悬空', '液面高于滤纸边缘', '用玻璃棒搅动过滤器中的液体'] },
      { t: '用胶头滴管滴加液体', ok: '用胶头滴管滴加液体时，滴管垂直悬空于试管口上方', bad: ['滴管伸入试管内', '滴管平放或倒置', '滴管口接触试管壁'] },
      { t: '称量干燥固体药品', ok: '称量干燥固体药品前，两边托盘各放一张相同的纸', bad: ['用手直接拿砝码', '药品与砝码位置放反（左码右物）', '把潮湿药品直接放托盘上'] },
      { t: '熄灭酒精灯', ok: '熄灭酒精灯时用灯帽盖灭', bad: ['用嘴吹灭', '用燃着的酒精灯去点另一盏', '向燃着的酒精灯内添加酒精'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'intro.labbasic', kind: 'labbasic', title: '基本实验操作',
      prompt: '关于' + it.t + '，下列实验操作中正确的是（　）', fields: [cf(r, it.ok, it.bad)],
      tip: '高频操作考点：量筒平视、试管液体≤1/3、滴管悬空、过滤「一贴二低三靠」、灯帽盖灭酒精灯。',
      explain: ['「' + it.ok + '」符合规范操作要求。', '三个错误选项分别违反了对应的操作要点，考查的正是实验基本功。'],
      kp: ['化学实验基本操作', '第一单元', '仪器使用与规范']
    };
  }
  function genLabAccident(r) {
    var bank = [
      { t: '少量酒精洒在桌面着火', ok: '少量酒精洒在桌面着火，立即用湿抹布盖灭', bad: ['用水冲浇', '用嘴吹灭', '置之不理等它自己熄灭'] },
      { t: '浓硫酸沾到皮肤上', ok: '浓硫酸沾到皮肤上，先用大量水冲洗，再涂 3%～5% 的碳酸氢钠溶液', bad: ['先涂氢氧化钠溶液', '直接用干布擦掉就行', '不做任何处理'] },
      { t: '氢氧化钠溶液沾到皮肤上', ok: '氢氧化钠溶液沾到皮肤上，先用大量水冲洗，再涂硼酸溶液', bad: ['涂浓硫酸中和', '用酒精擦洗', '不处理'] },
      { t: '酸洒到实验台上', ok: '酸洒到实验台上，可先加适量碳酸氢钠中和，再用水冲洗', bad: ['直接用手擦拭', '用氢氧化钠固体覆盖', '任其挥发'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'intro.accident', kind: 'accident', title: '实验意外处理',
      prompt: it.t + '，下列处理方法正确的是（　）', fields: [cf(r, it.ok, it.bad)],
      tip: '记牢两条：酸沾皮肤 → 大量水冲 + 碳酸氢钠；碱沾皮肤 → 大量水冲 + 硼酸。酒精着火 → 湿抹布盖灭。',
      explain: ['「' + it.ok + '」是教材要求的正确处理方法。', '处理的关键是先大量水冲稀释，再用弱酸 / 弱碱中和，绝不能用强酸强碱。'],
      kp: ['实验安全与事故处理', '第一单元']
    };
  }

  /* ---- 第二单元 我们周围的空气 ---- */
  function genAirComp(r) {
    var tabs = [
      { q: '空气中体积分数约为 78% 的气体是', a: '氮气', w: ['氧气', '二氧化碳', '稀有气体'] },
      { q: '空气中体积分数约为 21% 的气体是', a: '氧气', w: ['氮气', '二氧化碳', '稀有气体'] },
      { q: '空气中含量最多的气体是', a: '氮气', w: ['氧气', '二氧化碳', '水蒸气'] }
    ];
    var it = pick(r, tabs);
    return {
      id: 'air.comp', kind: 'comp', title: '空气的成分',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '空气成分体积分数：氮气约 78%、氧气约 21%、稀有气体约 0.94%、二氧化碳约 0.03%。记「氮七八、氧二一」。',
      explain: ['空气是混合物，各成分体积分数近似为氮 78%、氧 21%。', '注意是体积分数不是质量分数；二氧化碳含量虽小却至关重要。'],
      kp: ['空气的成分', '第二单元', '体积分数记忆']
    };
  }
  function genO2Measure(r) {
    var bank = [
      { t: '红磷的用量', ok: '红磷的量不足，会使测得的氧气体积分数偏小', bad: ['红磷足量也不会有影响', '会使结果偏大', '与红磷的量无关'] },
      { t: '打开弹簧夹的时机', ok: '未等装置冷却到室温就打开止水夹，会使结果偏小', bad: ['会使结果偏大', '对结果没有影响', '会使水倒吸更多'] },
      { t: '用红磷而不用木炭的原因', ok: '该实验常用红磷而不用木炭，是因为木炭燃烧生成气体', bad: ['因为木炭太贵', '因为红磷颜色红', '因为木炭不能燃烧'] },
      { t: '进入瓶内水的体积', ok: '进入集气瓶中水的体积约占瓶内原空气体积的 1/5', bad: ['约占 1/2', '约占 2/3', '全部充满'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'air.measure', kind: 'measure', title: '空气中氧气含量的测定',
      prompt: '关于' + it.t + '，下列说法正确的是（　）', fields: [cf(r, it.ok, it.bad)],
      tip: '误差口诀：红磷不足、装置漏气、未冷却就开夹 → 结果偏小；点燃后伸入太慢 → 偏大。木炭 / 硫因生成气体不能代替红磷。',
      explain: ['「' + it.ok + '」符合实验原理与误差分析。', '本实验利用红磷只与氧气反应且生成固体五氧化二磷，使瓶内气压减小，水被吸入约 1/5。'],
      kp: ['空气中氧气含量的测定', '第二单元', '误差分析']
    };
  }
  function genO2Prop(r) {
    var bank = [
      { q: '硫在氧气中燃烧的现象是', a: '发出明亮的蓝紫色火焰，生成有刺激性气味的气体', w: ['发出白光，生成使石灰水变浑浊的气体', '火星四射，生成黑色固体', '产生大量白烟'] },
      { q: '细铁丝在氧气中燃烧的现象是', a: '火星四射，生成黑色固体', w: ['发出蓝紫色火焰', '产生大量白烟', '生成白色固体'] },
      { q: '木炭在氧气中燃烧，生成的气体能使', a: '澄清石灰水变浑浊', w: ['紫色石蕊试液变红后不恢复', '无水硫酸铜变蓝', '带火星木条复燃'] },
      { q: '红磷在空气中燃烧的典型现象是', a: '产生大量白烟', w: ['发出蓝紫色火焰', '火星四射', '生成黑色固体'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'air.o2prop', kind: 'o2prop', title: '氧气的化学性质',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '现象要分清：硫——蓝紫色火焰（在空气中是淡蓝色）；铁丝——火星四射、黑色 Fe₃O₄；红磷——大量白烟；木炭——白光、CO₂。',
      explain: ['正确项是「' + it.a + '」，这是该物质在氧气中燃烧的典型现象。', '描述现象要注意「烟」（固体小颗粒）与「雾」（小液滴）的区别，且不能把结论（生成物名称）当现象。'],
      kp: ['氧气的化学性质', '第二单元', '燃烧现象辨析']
    };
  }
  function genO2Prep(r) {
    var v = ri(r, 0, 3);
    if (v === 0) return {
      id: 'air.o2prep', kind: 'o2prep', title: '实验室制氧气（催化剂）',
      prompt: '实验室用过氧化氢溶液制氧气时，常加入少量二氧化锰，它的作用是（　）',
      fields: [cf(r, '催化剂，加快反应速率，本身质量和化学性质不变', ['反应物，提供氧气', '增加生成氧气的总量', '溶剂，溶解过氧化氢'])],
      tip: '催化剂「一变两不变」：改变反应速率（可加快可减慢），本身质量和化学性质反应前后不变；它不改变生成物的量。',
      explain: ['二氧化锰在此反应中作催化剂，只加快过氧化氢分解速率。', '它既不是反应物，也不决定产氧总量——同样的过氧化氢，加不加 MnO₂ 最终氧气一样多，只是快慢不同。'],
      kp: ['催化剂', '实验室制取氧气', '第二单元', '难点：催化剂概念']
    };
    if (v === 1) return {
      id: 'air.o2prep', kind: 'o2prep', title: '实验室制氧气（方程式）',
      prompt: '实验室用过氧化氢溶液和二氧化锰制氧气，反应的化学方程式是（　）',
      fields: [cf(r, '2H₂O₂ ⟦MnO₂⟧ 2H₂O＋O₂↑', ['H₂O₂ → H₂O＋O₂', '2H₂O ⟦通电⟧ 2H₂↑＋O₂↑', '2KMnO₄ ⟦Δ⟧ K₂MnO₄＋MnO₂＋O₂↑'])],
      tip: '写方程式三查：化学式对不对、配平没有、条件与 ↑↓ 标没标。MnO₂ 写在箭头上方作催化剂。',
      explain: ['过氧化氢分解生成水和氧气，MnO₂ 作催化剂写在箭头上方，配平后为 2H₂O₂ ⟦MnO₂⟧ 2H₂O + O₂↑。', '注意氧气是气体生成物，要标 ↑；催化剂不是反应物，不能写进等号左边。'],
      kp: ['实验室制取氧气', '化学方程式书写', '第二单元']
    };
    if (v === 2) return {
      id: 'air.o2prep', kind: 'o2prep', title: '氧气的收集与验满',
      prompt: '关于氧气的收集和验满，下列说法正确的是（　）',
      fields: [cf(r, '氧气不易溶于水，可用排水法收集；验满时将带火星木条放在集气瓶口', ['氧气易溶于水，只能用排空气法', '验满时将带火星木条伸入瓶内', '氧气密度比空气小，用向下排空气法'])],
      tip: '收集看溶解性和密度：氧气不易溶于水 → 排水法（较纯）；密度略大于空气 → 向上排空气法。验满在瓶口，检验在瓶内。',
      explain: ['氧气不易溶于水，排水法收集的氧气更纯；密度比空气略大，也可用向上排空气法。', '验满要把带火星的木条放在集气瓶口，若复燃说明已满；伸入瓶内是「检验」而非「验满」。'],
      kp: ['氧气的收集与验满', '第二单元', '易错：检验与验满']
    };
    return {
      id: 'air.o2prep', kind: 'o2prep', title: '加热高锰酸钾制氧气',
      prompt: '用加热高锰酸钾的方法制氧气，试管口要塞一团棉花，其主要作用是（　）',
      fields: [cf(r, '防止加热时高锰酸钾粉末进入导管', ['防止试管炸裂', '防止氧气逸出', '使反应更快'])],
      tip: '高锰酸钾制氧「茶庄定点收利息」：查、装、定、点、收、离、熄。试管口略向下倾斜是防冷凝水倒流炸裂。',
      explain: ['高锰酸钾是粉末状，加热时易随气流进入导管，塞棉花可防止堵塞导管。', '试管口略向下倾斜则是为了防止冷凝水倒流使试管炸裂——两个「口」的作用别混。'],
      kp: ['实验室制取氧气', '第二单元', '实验装置细节']
    };
  }
  function genAirPollution(r) {
    var bank = [
      { t: '二氧化碳与空气污染', ok: '二氧化碳含量过高会引起温室效应，但不计入空气污染物', bad: ['二氧化碳是首要空气污染物', '二氧化碳有毒', '二氧化碳会导致酸雨'] },
      { t: '酸雨的成因', ok: '二氧化硫、二氧化氮是形成酸雨的主要气体', bad: ['二氧化碳和氧气', '氮气和稀有气体', '一氧化碳和甲烷'] },
      { t: '空气污染指数的项目', ok: '目前计入空气污染指数的项目有 PM2.5、PM10、二氧化硫、二氧化氮、一氧化碳、臭氧等', bad: ['二氧化碳计入污染指数', '氮气计入污染指数', '氧气计入污染指数'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'air.pollution', kind: 'pollution', title: '空气污染与防治',
      prompt: '关于' + it.t + '，下列说法正确的是（　）', fields: [cf(r, it.ok, it.bad)],
      tip: '常见空气污染物：CO、SO₂、NO₂、可吸入颗粒物（PM10 / PM2.5）、臭氧。CO₂ 不是污染物，但会加剧温室效应。',
      explain: ['「' + it.ok + '」说法正确。', 'CO₂ 是空气固有成分、植物光合作用需要它，因此不算污染物；酸雨主要由 SO₂、NO₂ 造成。'],
      kp: ['空气污染与防治', '第二单元', '易错：CO₂是否污染物']
    };
  }

  /* ---- 第三单元 物质构成的奥秘 ---- */
  function genMoleculeAtom(r) {
    var bank = [
      { q: '保持物质化学性质的最小粒子是', a: '分子', w: ['原子', '离子', '电子'] },
      { q: '化学变化中的最小粒子是', a: '原子', w: ['分子', '离子', '质子'] },
      { q: '在化学变化中，一定发生改变的是', a: '分子的种类', w: ['原子的种类', '原子的数目', '原子的质量'] },
      { q: '「墙内开花墙外香」说明', a: '分子在不断运动', w: ['分子很小', '分子间有间隔', '分子可分'] },
      { q: '下列事实中，能说明分子之间有间隔的是', a: '100 mL 水与 100 mL 酒精混合后总体积小于 200 mL', w: ['墙内开花墙外香', '湿衣服在阳光下变干', '一滴水中含有大量水分子'] },
      { q: '化学变化的实质是', a: '分子分裂成原子，原子重新组合成新的分子', w: ['分子的数目增多', '原子的种类发生改变', '分子停止了运动'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'struct.molatom', kind: 'molatom', title: '分子与原子',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '分子是保持物质化学性质的最小粒子；原子是化学变化中的最小粒子。化学变化中分子可分、原子不可再分。',
      explain: ['正确答案是「' + it.a + '」。', '记住三条基本性质：分子原子都很小、不断运动、粒子间有间隔；扩散现象（闻到气味）说明分子在运动。'],
      kp: ['分子与原子', '第三单元', '微粒基本性质']
    };
  }
  /* 原子的构成只抽前 20 号：Fe/Cu/Ag/Zn 只要求会写符号，不要求背原子序数。
     否则「铁原子的质子数是」会把超纲记忆当成解题前提（2026-11-29 反馈）。 */
  var ATOMS = [
    { n: '氢', s: 'H', z: 1, ar: 1 }, { n: '碳', s: 'C', z: 6, ar: 12 }, { n: '氮', s: 'N', z: 7, ar: 14 },
    { n: '氧', s: 'O', z: 8, ar: 16 }, { n: '钠', s: 'Na', z: 11, ar: 23 }, { n: '镁', s: 'Mg', z: 12, ar: 24 },
    { n: '铝', s: 'Al', z: 13, ar: 27 }, { n: '氯', s: 'Cl', z: 17, ar: 35 }, { n: '钾', s: 'K', z: 19, ar: 39 },
    { n: '钙', s: 'Ca', z: 20, ar: 40 }, { n: '硫', s: 'S', z: 16, ar: 32 }
  ];
  function genAtomStruct(r) {
    var a = pick(r, ATOMS), v = ri(r, 0, 2);
    var ask, ans, why;
    if (v === 0) { ask = a.n + '原子的质子数是'; ans = a.z; why = '原子序数 = 核电荷数 = 质子数 = 核外电子数。'; }
    else if (v === 1) { ask = a.n + '原子的核外电子数是'; ans = a.z; why = '原子整体不显电性，核外电子数 = 核内质子数 = 原子序数。'; }
    else { var neu = a.ar - a.z; ask = a.n + '原子（相对原子质量 ' + a.ar + '）的中子数约是'; ans = neu; why = '相对原子质量 ≈ 质子数 + 中子数，所以中子数 ≈ 相对原子质量 − 质子数。'; }
    return {
      id: 'struct.atom', kind: 'atom', title: '原子的构成',
      prompt: ask + '（填数字）', fields: [nf(ans, '你的答案', '', 0.01)],
      tip: '四个等量关系必背：原子序数 = 核电荷数 = 质子数 = 核外电子数；相对原子质量 ≈ 质子数 + 中子数。',
      explain: [why, '「' + a.n + '」是 ' + a.z + ' 号元素，相对原子质量约 ' + a.ar + '，据此可推出质子、电子、中子三数。'],
      kp: ['原子的构成', '第三单元', '数量关系']
    };
  }
  function genElementSymbol(r) {
    var bank = [['镁', 'Mg', ['mg', 'MG', 'Mn']], ['铜', 'Cu', ['CU', 'Ca', 'Cn']],
      ['铁', 'Fe', ['FE', 'Fr', 'F']], ['钠', 'Na', ['NA', 'N', 'Ne']],
      ['钙', 'Ca', ['CA', 'C', 'Cd']], ['铝', 'Al', ['AL', 'Ar', 'Ag']],
      ['氯', 'Cl', ['CL', 'C', 'Cd']], ['银', 'Ag', ['AG', 'Ar', 'Hg']]];
    var it = pick(r, bank);
    return {
      id: 'struct.symbol', kind: 'symbol', title: '元素符号的书写',
      prompt: '写出「' + it[0] + '」元素的元素符号：', fields: [tf(it[1], '元素符号', [it[1]])],
      tip: '元素符号书写规则「一大二小」：第一个字母大写，第二个字母小写。如镁 Mg、铜 Cu、铁 Fe。',
      explain: ['「' + it[0] + '」的元素符号是 ' + it[1] + '（注意大小写）。', '大小写写错在考试中算错，如把 Mg 写成 mg 或 MG 都不得分。'],
      kp: ['元素符号', '第三单元', '一大二小规范']
    };
  }
  function genIon(r) {
    var bank = [
      ['钠离子', 'Na⁺', ['Na+']], ['镁离子', 'Mg²⁺', ['Mg2+']], ['铝离子', 'Al³⁺', ['Al3+']],
      ['氯离子', 'Cl⁻', ['Cl-']], ['氧离子', 'O²⁻', ['O2-']], ['氢氧根离子', 'OH⁻', ['OH-']],
      ['碳酸根离子', 'CO₃²⁻', ['CO3 2-']], ['硫酸根离子', 'SO₄²⁻', ['SO4 2-']],
      ['铵根离子', 'NH₄⁺', ['NH4+']], ['硝酸根离子', 'NO₃⁻', ['NO3-']]
    ];
    var it = pick(r, bank);
    return {
      id: 'struct.ion', kind: 'ion', title: '离子符号的书写',
      prompt: '写出「' + it[0] + '」的离子符号：', fields: [tf(it[1], '离子符号', it[2])],
      tip: '离子符号：数字在前、正负号在后，写在右上角，如 Al³⁺、SO₄²⁻。化合价则相反，符号在前数字在后（+3、−2）。',
      explain: ['「' + it[0] + '」写作 ' + it[1] + '。', '注意「2−」要写在右上角；写成 −2 就把离子符号和化合价的规矩弄反了。'],
      kp: ['离子符号', '第三单元', '易错：离子与化合价写法']
    };
  }
  function genConstituent(r) {
    var bank = [
      { q: '下列物质由分子构成的是', a: '水', w: ['铁', '氯化钠', '金刚石'] },
      { q: '下列物质由原子直接构成的是', a: '铜', w: ['水', '二氧化碳', '氯化钠'] },
      { q: '下列物质由离子构成的是', a: '氯化钠', w: ['氧气', '水', '铁'] },
      { q: '下列各组物质中，构成微粒全是分子的是', a: '氧气、水、二氧化碳', w: ['铁、铜、碳', '氯化钠、氢氧化钠', '氦气、铁、水'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'struct.cons', kind: 'cons', title: '物质的微观构成',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '口诀：金属、稀有气体、固态非金属（碳硅等）由原子构成；非金属氧化物、酸、水、气体多由分子构成；碱和盐由离子构成。',
      explain: ['正确答案是「' + it.a + '」。', '判断时先看物质类别：金属 → 原子；盐 / 碱 → 离子；非金属氧化物 / 酸 / 常见气体 → 分子。'],
      kp: ['物质的微观构成', '第三单元', '分子/原子/离子判断']
    };
  }

  /* 微粒结构示意图（2026-11-23 补：本次期中第 11 题丢分点，原 53 类里没有）
     示意图用文本记法：①（＋17）2 8 7 —— 括号里是核电荷数（质子数），其后依次是第一、二、三层电子数。 */
  var SHELLS = { 1: [1], 2: [2], 3: [2, 1], 4: [2, 2], 5: [2, 3], 6: [2, 4], 7: [2, 5], 8: [2, 6],
    9: [2, 7], 10: [2, 8], 11: [2, 8, 1], 12: [2, 8, 2], 13: [2, 8, 3], 14: [2, 8, 4],
    15: [2, 8, 5], 16: [2, 8, 6], 17: [2, 8, 7], 18: [2, 8, 8], 19: [2, 8, 8, 1], 20: [2, 8, 8, 2] };
  var SD_MARK = ['①', '②', '③', '④'];
  function sdText(p) { return '（＋' + p.z + '）' + (SHELLS[p.e] || []).join(' '); }
  /* 显示层标记：prompt 里保留 sdText 纯文本（错题键引用 prompt，必须稳定可读），
     display 用 ⟦sd:z|e,e,e⟧ 交给 kernel 的 rich() 画成真示意图。 */
  function sdTag(p) { return '⟦sd:' + p.z + '|' + (SHELLS[p.e] || []).join(',') + '⟧'; }
  function sdKind(p) { return p.e > p.z ? '阴离子' : (p.e < p.z ? '阳离子' : '原子'); }
  /* 同种元素、不同粒子（质子数相同，电子数不同）——「几种元素」题的经典陷阱 */
  var SD_SAMEZ = [
    [{ z: 11, e: 11 }, { z: 11, e: 10 }], [{ z: 8, e: 8 }, { z: 8, e: 10 }],
    [{ z: 17, e: 17 }, { z: 17, e: 18 }], [{ z: 12, e: 12 }, { z: 12, e: 10 }],
    [{ z: 13, e: 13 }, { z: 13, e: 10 }], [{ z: 16, e: 16 }, { z: 16, e: 18 }]
  ];
  var SD_DISTINCT = [{ z: 11, e: 11 }, { z: 10, e: 10 }, { z: 9, e: 10 }, { z: 12, e: 10 },
    { z: 17, e: 18 }, { z: 19, e: 18 }, { z: 8, e: 10 }, { z: 16, e: 18 }, { z: 13, e: 10 }, { z: 20, e: 18 }];
  var SD_PART = [{ z: 11, e: 11 }, { z: 11, e: 10 }, { z: 8, e: 8 }, { z: 8, e: 10 },
    { z: 17, e: 17 }, { z: 17, e: 18 }, { z: 12, e: 12 }, { z: 12, e: 10 },
    { z: 9, e: 10 }, { z: 10, e: 10 }, { z: 13, e: 13 }, { z: 13, e: 10 }];
  var SD_ATOM = [{ z: 11, e: 11 }, { z: 12, e: 12 }, { z: 13, e: 13 }, { z: 8, e: 8 },
    { z: 9, e: 9 }, { z: 17, e: 17 }, { z: 16, e: 16 }, { z: 10, e: 10 }, { z: 19, e: 19 }, { z: 20, e: 20 }];
  var SD_ION = [{ z: 11, e: 10, sym: 'Na⁺' }, { z: 12, e: 10, sym: 'Mg²⁺' }, { z: 13, e: 10, sym: 'Al³⁺' },
    { z: 9, e: 10, sym: 'F⁻' }, { z: 8, e: 10, sym: 'O²⁻' }, { z: 17, e: 18, sym: 'Cl⁻' },
    { z: 16, e: 18, sym: 'S²⁻' }, { z: 19, e: 18, sym: 'K⁺' }, { z: 20, e: 18, sym: 'Ca²⁺' }];
  var SD_EL = [
    { z: 11, e: 11, n: '钠', act: '失', out: 'Na⁺' }, { z: 12, e: 12, n: '镁', act: '失', out: 'Mg²⁺' },
    { z: 13, e: 13, n: '铝', act: '失', out: 'Al³⁺' }, { z: 19, e: 19, n: '钾', act: '失', out: 'K⁺' },
    { z: 8, e: 8, n: '氧', act: '得', out: 'O²⁻' }, { z: 9, e: 9, n: '氟', act: '得', out: 'F⁻' },
    { z: 16, e: 16, n: '硫', act: '得', out: 'S²⁻' }, { z: 17, e: 17, n: '氯', act: '得', out: 'Cl⁻' },
    { z: 10, e: 10, n: '氖', act: '平', out: 'Ne' }, { z: 2, e: 2, n: '氦', act: '平', out: 'He' }
  ];
  function genStructDiagram(r) {
    var v = ri(r, 0, 4);
    if (v === 0) {
      /* 几种元素：按质子数去重计数。两种出法——同种元素的两粒子 + 另一元素（2 种），或三个互不相同（3 种） */
      var list, ans, why;
      if (r() < 0.5) {
        var pr = pick(r, SD_SAMEZ), pool = SD_DISTINCT.filter(function (o) { return o.z !== pr[0].z; });
        list = shuffled(r, [pr[0], pr[1], pick(r, pool)]);
        ans = 2;
        why = '前两个粒子的核电荷数都是 ' + pr[0].z + '（第 ' + pr[0].z + ' 号元素），后面那个核电荷数是 ' + list.filter(function (p) { return p.z !== pr[0].z; })[0].z + '，所以一共 2 种元素。';
      } else {
        list = shuffled(r, SD_DISTINCT).slice(0, 3);
        ans = 3;
        why = '三个粒子的核电荷数分别是 ' + list.map(function (p) { return p.z; }).join('、') + '，都不相同，所以是 3 种元素。';
      }
      var show = list.map(function (p, i) { return SD_MARK[i] + sdText(p); }).join('　');
      var showTag = list.map(function (p, i) { return SD_MARK[i] + sdTag(p); }).join('　');
      return {
        id: 'struct.diagram', kind: 'diagram', title: '微粒结构示意图',
        prompt: '下列微粒结构示意图中，一共涉及几种元素？' + show + '（填数字）',
        display: '下列微粒结构示意图中，一共涉及几种元素？' + showTag + '（填数字）',
        fields: [nf(ans, '元素种类', '种', 0.01)],
        tip: '元素种类只由核电荷数（质子数）决定：核电荷数相同就是同种元素，与电子数无关。中子数、电子数、最外层电子数都不能用来区分元素。',
        explain: [why, '所以答案是 ' + ans + ' 种。这类题先数圆圈里「＋」后面的数，重复的只算一次，别看电子层数。'],
        kp: ['微粒结构示意图', '第三单元', '质子数决定元素种类']
      };
    }
    if (v === 1) {
      var p1 = pick(r, SD_PART), k1 = sdKind(p1), rest = ['原子', '阳离子', '阴离子'].filter(function (x) { return x !== k1; });
      return {
        id: 'struct.diagram', kind: 'diagram', title: '微粒结构示意图',
        prompt: '某微粒的结构示意图为' + sdText(p1) + '，该微粒是（　）',
        display: '某微粒的结构示意图为' + sdTag(p1) + '，该微粒是（　）',
        fields: [cf(r, k1, rest)],
        tip: '一招判定：核内质子数 ＝ 核外电子总数 → 原子；质子数 ＞ 电子数 → 阳离子（失电子）；质子数 ＜ 电子数 → 阴离子（得电子）。',
        explain: ['质子数 ' + p1.z + '，核外电子共 ' + p1.e + ' 个，' + (p1.e === p1.z ? '两者相等，所以是原子。' : (p1.e < p1.z ? '电子比质子少 ' + (p1.z - p1.e) + ' 个，说明失去了 ' + (p1.z - p1.e) + ' 个电子，是阳离子。' : '电子比质子多 ' + (p1.e - p1.z) + ' 个，说明得到了 ' + (p1.e - p1.z) + ' 个电子，是阴离子。')),
          '这一题只要把圆圈里的数和弧上的数字全加起来，和圆圈里的数比大小，不用管是第几层。'],
        kp: ['微粒结构示意图', '第三单元', '质子数与电子数比较']
      };
    }
    if (v === 2) {
      var p2 = pick(r, SD_ATOM), lay = SHELLS[p2.e].length;
      return {
        id: 'struct.diagram', kind: 'diagram', title: '微粒结构示意图',
        prompt: '某原子的结构示意图为' + sdText(p2) + '，它位于元素周期表的第几周期？（填数字）',
        display: '某原子的结构示意图为' + sdTag(p2) + '，它位于元素周期表的第几周期？（填数字）',
        fields: [nf(lay, '周期数', '', 0.01)],
        tip: '周期数 ＝ 电子层数。示意图里原子核外面画了几个弧线（几组数字），就是第几周期。',
        explain: ['这个原子核外有 ' + lay + ' 层电子（' + SHELLS[p2.e].join('、') + '），所以位于第 ' + lay + ' 周期。',
          '注意只有原子才这样数：离子的电子层数会因得失电子而改变，不能直接读周期。'],
        kp: ['微粒结构示意图', '第三单元', '周期数＝电子层数']
      };
    }
    if (v === 3) {
      var p3 = pick(r, SD_EL), act = p3.act === '失' ? '易失电子' : (p3.act === '得' ? '易得电子' : '既不易得也不易失电子');
      var other = ['易失电子', '易得电子', '既不易得也不易失电子'].filter(function (x) { return x !== act; });
      return {
        id: 'struct.diagram', kind: 'diagram', title: '微粒结构示意图',
        prompt: '某元素原子的结构示意图为' + sdText(p3) + '，该元素的原子在化学反应中（　）',
        display: '某元素原子的结构示意图为' + sdTag(p3) + '，该元素的原子在化学反应中（　）',
        fields: [cf(r, act, other)],
        tip: '看最外层：少于 4 个 → 易失电子（金属）；多于 4 个 → 易得电子（非金属）；已经达到 8 个（氦 2 个）→ 结构稳定，不易得失。',
        explain: ['这个原子最外层有 ' + SHELLS[p3.e][SHELLS[p3.e].length - 1] + ' 个电子，' +
          (p3.act === '失' ? '小于 4 个，容易失去最外层电子，形成 ' + p3.out + '。' : (p3.act === '得' ? '大于 4 个，容易得到电子，形成 ' + p3.out + '。' : '已经排满，属于稳定结构，既不容易得也不容易失。')),
          '元素的性质主要由最外层电子数决定，这也是金属元素（少）与非金属元素（多）的根本区别。'],
        kp: ['微粒结构示意图', '第三单元', '最外层电子决定性质']
      };
    }
    var p4 = pick(r, SD_ION);
    return {
      id: 'struct.diagram', kind: 'diagram', title: '微粒结构示意图',
      prompt: '某离子的结构示意图为' + sdText(p4) + '，写出该离子的符号：',
      display: '某离子的结构示意图为' + sdTag(p4) + '，写出该离子的符号：',
      fields: [tf(p4.sym, '离子符号', [])],
      tip: '先由质子数定元素，再看电荷：质子数 − 电子数 ＝ 所带电荷数，正电荷写「＋」、负电荷写「−」，都标在右上角，数字在前、符号在后。',
      explain: ['质子数 ' + p4.z + ' 是 ' + (p4.z === 11 ? '钠' : p4.z === 12 ? '镁' : p4.z === 13 ? '铝' : p4.z === 9 ? '氟' : p4.z === 8 ? '氧' : p4.z === 17 ? '氯' : p4.z === 16 ? '硫' : p4.z === 19 ? '钾' : '钙') +
        '，' + (p4.e < p4.z ? '失去 ' + (p4.z - p4.e) + ' 个电子，带 ' + (p4.z - p4.e) + ' 个单位正电荷' : '得到 ' + (p4.e - p4.z) + ' 个电子，带 ' + (p4.e - p4.z) + ' 个单位负电荷') +
        '，所以写作 ' + p4.sym + '。',
        '易错：把电荷数写到右下角（写成化合价的写法）、或把「＋」写在数字前面（那是化合价），都算错。'],
      kp: ['微粒结构示意图', '第三单元', '离子符号书写']
    };
  }

  /* ---- 第四单元 自然界的水 ---- */
  function genWaterPurify(r) {
    var bank = [
      { q: '下列净水方法中，净化程度最高的是', a: '蒸馏', w: ['沉淀', '过滤', '吸附'] },
      { q: '过滤操作不能除去的是', a: '溶于水的可溶性杂质', w: ['不溶性固体杂质', '泥沙', '悬浮固体'] },
      { q: '活性炭在净水过程中的主要作用是', a: '吸附色素和异味', w: ['杀菌消毒', '除去所有杂质', '增加水的硬度'] },
      { q: '区分硬水和软水，常用的试剂是', a: '肥皂水', w: ['澄清石灰水', '紫色石蕊试液', '蒸馏水'] },
      { q: '下列净水方法中，发生化学变化的是', a: '投药消毒', w: ['静置沉淀', '过滤', '活性炭吸附'] },
      { q: '自来水厂净水过程中，没有用到的净水方法是', a: '蒸馏', w: ['沉淀', '过滤', '吸附'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'water.purify', kind: 'purify', title: '水的净化',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '净化程度由低到高：静置沉淀 → 吸附沉淀 → 过滤 → 吸附 → 蒸馏。蒸馏得到的是蒸馏水，净化程度最高。',
      explain: ['正确答案是「' + it.a + '」。', '过滤只能除去不溶性杂质；活性炭靠疏松多孔结构吸附色素异味；硬水加肥皂水泡沫少、浮渣多。'],
      kp: ['水的净化', '第四单元', '过滤与硬水软水']
    };
  }
  function genElectrolysis(r) {
    var v = ri(r, 0, 3);
    if (v === 0) return {
      id: 'water.electro', kind: 'electro', title: '电解水实验',
      prompt: '电解水时，与电源正极相连的玻璃管内收集到的气体是（　）',
      fields: [cf(r, '氧气', ['氢气', '氮气', '二氧化碳'])],
      tip: '口诀「正氧负氢，氢二氧一」：正极出氧气、负极出氢气，氢气体积是氧气的 2 倍。',
      explain: ['正极产生氧气，能使带火星木条复燃；负极产生氢气，能燃烧产生淡蓝色火焰。', '体积比约为氢气∶氧气 = 2∶1，可记「氢二氧一」。'],
      kp: ['水的组成', '电解水', '第四单元', '口诀记忆']
    };
    if (v === 1) return {
      id: 'water.electro', kind: 'electro', title: '电解水的结论',
      prompt: '电解水生成氢气和氧气，这一事实说明水是由（　）',
      fields: [cf(r, '氢元素和氧元素组成的', ['氢气和氧气组成的', '氢原子和氧原子直接混合而成', '两种气体溶解而成的'])],
      tip: '宏观：水由氢、氧两种元素组成；微观：水分子由氢原子和氧原子构成。元素论「组成」，分子原子论「构成」。',
      explain: ['化学反应前后元素种类不变，生成物有氢气和氧气，说明水由氢元素和氧元素组成。', '注意不能说「水由氢气和氧气组成」——那是两种物质，水是纯净物。'],
      kp: ['水的组成', '第四单元', '组成与构成辨析']
    };
    if (v === 3) return {
      id: 'water.electro', kind: 'electro', title: '电解水结论辨析',
      prompt: '关于电解水实验，下列说法正确的是（　）',
      fields: [cf(r, '电解水生成的氢气与氧气的体积比约为 2∶1', ['此实验说明水属于混合物', '与电源正极相连的玻璃管内收集到的气体是氢气', '电解水证明水中氢分子与氧分子的个数比为 2∶1'])],
      tip: '电解水：正氧负氢、氢二氧一（体积比 2∶1，质量比 1∶8）；水是纯净物，由氢、氧两种元素组成。',
      explain: ['「氢气与氧气的体积比约为 2∶1」正确。电解水生成了氢气和氧气，说明水由氢、氧元素组成，不能说明水是混合物。',
        '水由水分子构成，不含氢分子、氧分子；电解水证明的是水分子中氢、氧原子个数比（或化学计量数比）为 2∶1。'],
      kp: ['水的组成', '电解水', '第四单元', '易错：纯净物与组成']
    };
    return {
      id: 'water.electro', kind: 'electro', title: '电解水的体积比',
      prompt: '电解水时，负极与正极产生气体的体积比约为（　）',
      fields: [cf(r, '2∶1', ['1∶2', '1∶8', '8∶1'])],
      tip: '氢二氧一是体积比（2∶1），氢氧质量比是 1∶8。两个数字别混：体积比 2∶1，质量比 1∶8。',
      explain: ['方程式 2H₂O 通电 2H₂↑ + O₂↑，氢气与氧气的化学计量数之比是 2∶1，同温同压下体积比也是 2∶1。', '质量比 = (2×2)∶32 = 4∶32 = 1∶8，是常考的另一个数字。'],
      kp: ['水的组成', '电解水', '第四单元', '易错：体积比与质量比']
    };
  }
  function genFormulaWrite(r) {
    var bank = [
      ['氧化钠', 'Na₂O', ['NaO', 'NaO₂']], ['氧化铝', 'Al₂O₃', ['AlO', 'Al₂O₂']],
      ['氯化镁', 'MgCl₂', ['MgCl', 'Mg₂Cl']], ['氢氧化钙', 'Ca(OH)₂', ['CaOH', 'Ca(OH)']],
      ['碳酸钠', 'Na₂CO₃', ['NaCO₃', 'Na₂CO₂']], ['硫酸铝', 'Al₂(SO₄)₃', ['AlSO₄', 'Al₂(SO₄)₂']],
      ['氯化铁', 'FeCl₃', ['FeCl₂', 'FeCl']], ['硝酸铵', 'NH₄NO₃', ['NH₄NO₂', 'NH₄NO₃₂']]
    ];
    var it = pick(r, bank);
    return {
      id: 'water.formula', kind: 'formula', title: '根据化合价写化学式',
      prompt: '写出「' + it[0] + '」的化学式：', fields: [tf(it[1], '化学式', [it[1]])],
      tip: '写化学式两步：① 排顺序（正价在前负价在后）② 化合价绝对值交叉约简。原子团多于一个要打括号，如 Ca(OH)₂。',
      explain: ['「' + it[0] + '」的化学式是 ' + it[1] + '。', '写完后可用「化合价代数和为 0」复核：正负化合价的绝对值乘原子个数后相等。'],
      kp: ['化学式的书写', '第四单元', '化合价应用']
    };
  }
  function genValenceCalc(r) {
    var bank = [
      { q: 'KMnO₄ 中锰元素的化合价是', a: 7 }, { q: 'H₂SO₄ 中硫元素的化合价是', a: 6 },
      { q: 'Na₂CO₃ 中碳元素的化合价是', a: 4 }, { q: 'CO₂ 中碳元素的化合价是', a: 4 },
      { q: 'KClO₃ 中氯元素的化合价是', a: 5 }, { q: 'Fe₂O₃ 中铁元素的化合价是', a: 3 },
      { q: 'NH₄Cl 中氮元素的化合价是', a: -3 }, { q: 'HNO₃ 中氮元素的化合价是', a: 5 }
    ];
    var it = pick(r, bank);
    return {
      id: 'water.valence', kind: 'valence', title: '化合价的计算',
      prompt: it.q + '（填数字，正价写正数、负价写负数）', fields: [nf(it.a, '化合价', '', 0.01)],
      tip: '化合物中正负化合价代数和为 0。已知 H 为 +1、O 为 −2、Na 为 +1、K 为 +1，列方程求未知即可。',
      explain: ['设未知元素化合价为 x，利用「各元素化合价 × 原子个数之和 = 0」列式求解，得 x = ' + it.a + '。',
        '易错：不要把原子团当单个原子；如 SO₄ 整体是 −2 价。'],
      kp: ['化合价的计算', '第四单元', '代数和为0']
    };
  }
  function genRelMass(r) {
    var bank = [
      ['H₂O', 18], ['CO₂', 44], ['O₂', 32], ['NaCl', 58.5], ['CaCO₃', 100],
      ['H₂SO₄', 98], ['NaOH', 40], ['KMnO₄', 158], ['C₂H₅OH', 46], ['CH₄', 16], ['NH₄NO₃', 80]
    ];
    var it = pick(r, bank);
    return {
      id: 'water.mr', kind: 'mr', title: '相对分子质量',
      prompt: '计算 ' + it[0] + ' 的相对分子质量（填数字）：', fields: [nf(it[1], '相对分子质量', '', 0.02)],
      tip: '相对分子质量 = 各原子的相对原子质量 × 原子个数之和。H-1、C-12、N-14、O-16、Na-23、S-32、Cl-35.5、Ca-40、Fe-56。',
      explain: ['按化学式把各原子的相对原子质量乘以个数再相加，得到 ' + it[0] + ' 的相对分子质量约为 ' + it[1] + '。',
        '注意括号：如 Ca(OH)₂ 要把 OH 的相对质量算出后再乘 2。'],
      kp: ['相对分子质量', '第四单元', '化学式计算']
    };
  }
  function genMassFraction(r) {
    var bank = [
      { q: 'CO₂ 中氧元素的质量分数约为', a: 72.7 }, { q: 'H₂O 中氢元素的质量分数约为', a: 11.1 },
      { q: 'CaCO₃ 中钙元素的质量分数是', a: 40 }, { q: 'NH₄NO₃ 中氮元素的质量分数是', a: 35 },
      { q: 'H₂SO₄ 中硫元素的质量分数约为', a: 32.7 }, { q: 'Fe₂O₃ 中铁元素的质量分数是', a: 70 }
    ];
    var it = pick(r, bank);
    return {
      id: 'water.mf', kind: 'mf', title: '元素的质量分数',
      prompt: it.q + '%（填数字，保留一位小数）', fields: [nf(it.a, '质量分数', '%', 0.15)],
      tip: '某元素质量分数 = (该元素相对原子质量 × 原子个数) ÷ 相对分子质量 × 100%。先算准相对分子质量。',
      explain: ['公式：元素质量分数 = 该元素总相对质量 / 相对分子质量 × 100%，代入计算约 ' + it.a + '%。',
        '质量分数之和为 100%，可用这一条反查是否算错。'],
      kp: ['元素的质量分数', '第四单元', '化学式计算']
    };
  }

  /* ---- 第五单元 化学方程式 ---- */
  function genConservation(r) {
    var bank = [
      { t: '质量守恒定律的内容', ok: '参加化学反应的各物质质量总和等于反应后生成的各物质质量总和', bad: ['反应前后物质种类不变', '反应前后分子数目一定不变', '只有化合反应才遵守质量守恒定律'] },
      { t: '质量守恒的微观解释', ok: '化学反应前后，原子的种类、数目和质量都不变', bad: ['分子的种类一定不变', '元素的种类可能改变', '物质的种类一定不变'] },
      { t: '镁条燃烧后固体质量增大', ok: '镁条燃烧后固体质量增大，是因为空气中的氧气参加了反应', bad: ['该反应不遵守质量守恒定律', '质量守恒定律对它有例外', '镁原子变重了'] },
      { t: '蜡烛燃烧后质量变小', ok: '蜡烛燃烧后质量变小，是因为生成的二氧化碳和水蒸气逸散到空气中', bad: ['蜡烛燃烧不遵守质量守恒定律', '蜡烛被烧掉的部分消失了', '质量守恒定律不适用于燃烧'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'eq.conservation', kind: 'conservation', title: '质量守恒定律',
      prompt: '关于' + it.t + '，下列说法正确的是（　）', fields: [cf(r, it.ok, it.bad)],
      tip: '质量守恒的微观本质：反应前后原子种类、数目、质量都不变。「守恒」指参加反应的与生成的质量总和，任何化学反应都遵守。',
      explain: ['「' + it.ok + '」正确。', '易错点：蜡烛变轻、镁条变重看似「不守恒」，是因为有气体参加或逸出——把气体算进去总质量仍守恒。所有化学反应都遵守质量守恒定律。'],
      kp: ['质量守恒定律', '第五单元', '难点：表观质量变化']
    };
  }
  function genBalance(r) {
    /* prompt 与 HEAD 历史错题键逐字一致（裸串条件，无 —→、无 ↑）：
       wrongKey 用 normChem(prompt)[:90]、qid 用 prompt[:40]，改一个字就会让老错题失配。
       display 只用于显示层：条件排在箭头上下、补上教材要求的 ↑。 */
    var bank = [
      { q: '配平：___H₂ ＋ O₂ 点燃 2H₂O，H₂ 前的系数是',
        d: '配平：___H₂ ＋ O₂ ⟦点燃⟧ 2H₂O，H₂ 前的系数是', a: 2 },
      { q: '配平：2KClO₃ MnO₂/Δ 2KCl ＋ ___O₂，O₂ 前的系数是',
        d: '配平：2KClO₃ ⟦MnO₂|△⟧ 2KCl ＋ ___O₂↑，O₂ 前的系数是', a: 3 },
      { q: '配平：Fe₃O₄ ＋ ___CO 高温 3Fe ＋ 4CO₂，CO 前的系数是',
        d: '配平：Fe₃O₄ ＋ ___CO ⟦高温⟧ 3Fe ＋ 4CO₂，CO 前的系数是', a: 4 },
      { q: '配平：2KMnO₄ Δ K₂MnO₄ ＋ MnO₂ ＋ ___O₂，O₂ 前的系数是',
        d: '配平：2KMnO₄ ⟦|△⟧ K₂MnO₄ ＋ MnO₂ ＋ ___O₂↑，O₂ 前的系数是', a: 1 },
      { q: '配平：C₂H₅OH ＋ ___O₂ 点燃 2CO₂ ＋ 3H₂O，O₂ 前的系数是',
        d: '配平：C₂H₅OH ＋ ___O₂ ⟦点燃⟧ 2CO₂ ＋ 3H₂O，O₂ 前的系数是', a: 3 },
      { q: '配平：___Al ＋ 3CuSO₄ Al₂(SO₄)₃ ＋ 3Cu，Al 前的系数是',
        d: '配平：___Al ＋ 3CuSO₄ = Al₂(SO₄)₃ ＋ 3Cu，Al 前的系数是', a: 2 },
      { q: '配平：___Fe₂O₃ ＋ 3CO 高温 2Fe ＋ 3CO₂，Fe₂O₃ 前的系数是',
        d: '配平：___Fe₂O₃ ＋ 3CO ⟦高温⟧ 2Fe ＋ 3CO₂，Fe₂O₃ 前的系数是', a: 1 },
      { q: '配平：C₂H₄ ＋ ___O₂ 点燃 2CO₂ ＋ 2H₂O，O₂ 前的系数是',
        d: '配平：C₂H₄ ＋ ___O₂ ⟦点燃⟧ 2CO₂ ＋ 2H₂O，O₂ 前的系数是', a: 3 }
    ];
    var it = pick(r, bank);
    return {
      id: 'eq.balance', kind: 'balance', title: '化学方程式的配平',
      prompt: it.q + '（填数字）', display: it.d + '（填数字）', fields: [nf(it.a, '系数', '', 0.01)],
      tip: '书写格式：反应物在左、生成物在右，条件写在箭头上方（催化剂）和下方（加热 △）；纸上写等号时，条件同样标在等号上／下。配平用观察法、最小公倍数法、奇数配偶法：只改系数不改下标；反应物无气体时，生成的气体才标 ↑。',
      explain: ['根据质量守恒，逐个元素配平后系数为 ' + it.a + '。', '切记：配平只能改化学式前面的系数，绝不能改化学式右下角的原子个数。', '问「系数是几」就填数字 1；完整书写方程式时才省略系数 1——两个场景不矛盾（人教 P122 T6 配套习题同样要求「1 也要填上」）。'],
      kp: ['化学方程式的配平', '第五单元', '系数与下标']
    };
  }
  function genEquationJudge(r) {
    var bank = [
      { t: '镁条燃烧', ok: '2Mg ＋ O₂ ⟦点燃⟧ 2MgO，化学式、配平、条件均正确', bad: ['Mg ＋ O₂ = MgO₂', '2Mg ＋ O₂ = 2MgO（未写反应条件）', 'Mg ＋ O₂ ⟦点燃⟧ MgO（未配平）'] },
      { t: '实验室制二氧化碳', ok: '实验室制二氧化碳：CaCO₃ ＋ 2HCl = CaCl₂ ＋ H₂O ＋ CO₂↑', bad: ['CaCO₃ ＋ HCl = CaCl ＋ H₂O ＋ CO₂', 'Na₂CO₃ ＋ 2HCl = 2NaCl ＋ H₂O ＋ CO₂↑（不用粉末状碳酸钠）', 'CaCO₃ ＋ H₂SO₄ = CaSO₄ ＋ H₂O ＋ CO₂↑'] },
      { t: '铁与硫酸铜溶液反应', ok: '铁与硫酸铜溶液反应：Fe ＋ CuSO₄ = FeSO₄ ＋ Cu', bad: ['2Fe ＋ 3CuSO₄ = Fe₂(SO₄)₃ ＋ 3Cu', 'Fe ＋ CuSO₄ = FeSO₄ ＋ Cu↓', 'Fe ＋ CuSO₄ = Fe₂(SO₄)₃ ＋ Cu'] },
      { t: '过氧化氢分解制氧气', ok: '2H₂O₂ ⟦MnO₂⟧ 2H₂O ＋ O₂↑，化学式、配平、条件、↑ 均正确', bad: ['H₂O₂ = H₂O ＋ O₂↑（未配平）', '2H₂O₂ = 2H₂O ＋ O₂↑（漏写催化剂 MnO₂）', '2H₂O₂ ⟦MnO₂⟧ 2H₂O ＋ O₂（气体漏标 ↑）'] },
      { t: '铁与稀盐酸反应', ok: 'Fe ＋ 2HCl = FeCl₂ ＋ H₂↑，化学式、配平、↑ 均正确', bad: ['2Fe ＋ 6HCl = 2FeCl₃ ＋ 3H₂↑', 'Fe ＋ 2HCl = FeCl₂ ＋ H₂（气体漏标 ↑）', 'Fe ＋ HCl = FeCl₂ ＋ H₂↑（未配平）'] },
      { t: '电解水', ok: '2H₂O ⟦通电⟧ 2H₂↑ ＋ O₂↑，化学式、配平、条件、↑ 均正确', bad: ['2H₂O = 2H₂↑ ＋ O₂↑（漏写通电条件）', 'H₂O ⟦通电⟧ H₂↑ ＋ O₂↑（未配平）', '2H₂O ⟦通电⟧ 2H₂ ＋ O₂↑（氢气漏标 ↑）'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'eq.judge', kind: 'judge', title: '化学方程式书写正误',
      prompt: '关于' + it.t + '的化学方程式，书写完全正确的是（　）', fields: [cf(r, it.ok, it.bad)],
      tip: '检查「四关」：① 化学式是否正确 ② 是否配平 ③ 反应条件是否标注 ④ ↑↓ 符号是否合理。铁参加置换反应生成亚铁盐（+2）。',
      explain: ['「' + it.ok + '」化学式、配平、条件、气体符号都正确。', '写错往往错在：把铁写成 +3 价、漏写条件、不该标沉淀符号却标了。'],
      kp: ['化学方程式的书写', '第五单元', '书写四关']
    };
  }
  function genEquationCalc(r) {
    var bank = [
      { q: '完全分解 36 g 水，理论上可得到氧气的质量是', a: 32, u: 'g' },
      { q: '高温煅烧 100 g 碳酸钙（CaCO₃ → CaO + CO₂↑），可得到二氧化碳的质量是', a: 44, u: 'g' },
      { q: '完全分解 68 g 过氧化氢（2H₂O₂ → 2H₂O + O₂↑），可得到氧气的质量是', a: 32, u: 'g' },
      { q: '用 6.5 g 锌与足量稀硫酸反应（Zn + H₂SO₄ = ZnSO₄ + H₂↑），可制得氢气的质量是', a: 0.2, u: 'g' },
      { q: '某流程中环节Ⅰ共消耗 2.2 t CO₂（CO₂ + H₂ → CO + H₂O），理论上可生成 CO 的质量是', a: 1.4, u: 't', tol: 0.01, n: '关系式 CO₂ ~ CO：相对质量 44 对应 28，2.2 t × 28/44 = 1.4 t。结果保留一位小数，写成 1.4，不要取整。' },
      { q: '用 48.0 g Fe₂O₃ 与足量 CO 在高温下反应（Fe₂O₃ + 3CO → 2Fe + 3CO₂），理论上可炼得铁的质量是', a: 33.6, u: 'g', tol: 0.01, n: 'Fe₂O₃ ~ 2Fe：160 对应 112，48.0 g × 112/160 = 33.6 g。题目给 48.0 是三位有效数字，结果写 33.6，不能写成 34。' },
      { q: '电解 36 g 水（2H₂O → 2H₂↑ + O₂↑），理论上可得到氢气的质量是', a: 4, u: 'g', tol: 0.05, n: '2H₂O ~ 2H₂：相对质量 36 对应 4，36 g 水生成 4 g 氢气。' },
      { q: '高温下用足量 CO 还原 16 g Fe₂O₃（Fe₂O₃ + 3CO → 2Fe + 3CO₂），可得到铁的质量是', a: 11.2, u: 'g', tol: 0.05, n: 'Fe₂O₃ ~ 2Fe：160 对应 112，16 g × 112/160 = 11.2 g。' }
    ];
    var it = pick(r, bank);
    return {
      id: 'eq.calc', kind: 'eqcalc', title: '根据化学方程式的计算',
      prompt: it.q + '（填数字）', fields: [nf(it.a, '质量', it.u, it.tol == null ? 0.05 : it.tol)],
      tip: '解题步骤：设未知 → 写方程式并配平 → 找相关物质的相对质量 → 列比例 → 求解 → 答。用「相对质量之比 = 实际质量之比」。',
      explain: ['按方程式计算，对应物质的相对质量之比等于实际质量之比，求得结果为 ' + it.a + it.u + '。',
        it.n || '易错点：代入的必须是纯物质的质量；若给的是溶液或不纯物，要先乘质量分数 / 纯度。'],
      kp: ['根据化学方程式的计算', '第五单元', '难点：比例与精度']
    };
  }

  /* ---- 第六单元 碳和碳的氧化物 ---- */
  function genCarbonAllotrope(r) {
    var bank = [
      { q: '金刚石和石墨物理性质差异很大的根本原因是', a: '碳原子的排列方式不同', w: ['组成元素不同', '碳原子大小不同', '含有不同的杂质'] },
      { q: '下列物质中，可用于切割玻璃的是', a: '金刚石', w: ['石墨', 'C₆₀', '木炭'] },
      { q: '石墨可用作电极，主要利用了它的', a: '导电性', w: ['硬度大', '润滑性', '熔点高'] },
      { q: 'C₆₀ 分子是由 60 个碳原子构成的足球状分子，它属于', a: '单质', w: ['化合物', '混合物', '氧化物'] },
      { q: '下列物质中，可用于制作干电池电极的是', a: '石墨', w: ['金刚石', '活性炭', 'C₆₀'] },
      { q: '木炭和活性炭具有疏松多孔的结构，因此具有', a: '吸附性', w: ['可燃性', '还原性', '导电性'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'carbon.allotrope', kind: 'allotrope', title: '碳的单质',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '金刚石、石墨、C₆₀ 都是碳元素组成的单质（同素异形体），性质差异源于碳原子排列方式不同——结构决定性质。',
      explain: ['正确答案是「' + it.a + '」。', '它们燃烧产物都是 CO₂，可证明都由碳元素组成；物理性质不同是原子排列方式不同造成的。'],
      kp: ['碳的单质', '第六单元', '结构决定性质']
    };
  }
  function genCO2(r) {
    var v = ri(r, 0, 3);
    if (v === 0) return {
      id: 'carbon.co2', kind: 'co2', title: '二氧化碳的实验室制法',
      prompt: '实验室制取二氧化碳，常用的药品是（　）',
      fields: [cf(r, '大理石（或石灰石）与稀盐酸', ['碳酸钠粉末与稀盐酸', '石灰石与稀硫酸', '木炭在氧气中燃烧'])],
      tip: '不用稀硫酸（生成微溶 CaSO₄ 覆盖在石灰石表面阻止反应），不用 Na₂CO₃ 粉末（反应太快难收集）。',
      explain: ['CaCO₃ + 2HCl = CaCl₂ + H₂O + CO₂↑，块状石灰石与稀盐酸反应速率适中，便于收集。',
        '收集用向上排空气法（CO₂ 能溶于水且密度比空气大）；验满用燃着的木条放在瓶口。'],
      kp: ['二氧化碳的实验室制法', '第六单元', '药品选择']
    };
    if (v === 1) return {
      id: 'carbon.co2', kind: 'co2', title: '二氧化碳的性质',
      prompt: '关于二氧化碳的性质，下列说法错误的是（　）',
      fields: [cf(r, '二氧化碳有毒，会使人中毒死亡', ['二氧化碳密度比空气大', '二氧化碳能溶于水', '二氧化碳不能燃烧也不支持燃烧'])],
      tip: 'CO₂ 本身无毒，但不能供给呼吸，浓度过高会使人窒息。CO 才有毒——两者要分清。',
      explain: ['CO₂ 无毒，只是不供给呼吸；说它「有毒」是错误说法，故为本题答案。',
        'CO₂ 能溶于水生成碳酸，能使紫色石蕊试液变红，能使澄清石灰水变浑浊（检验 CO₂）。'],
      kp: ['二氧化碳的性质', '第六单元', '易错：CO₂与CO毒性']
    };
    if (v === 2) return {
      id: 'carbon.co2', kind: 'co2', title: '二氧化碳与石灰水',
      prompt: '把二氧化碳通入澄清石灰水，观察到的现象及结论正确的是（　）',
      fields: [cf(r, '石灰水变浑浊，生成了碳酸钙沉淀', ['石灰水变红，生成碳酸', '无明显现象', '产生气泡，石灰水不变'])],
      tip: 'CO₂ + Ca(OH)₂ = CaCO₃↓ + H₂O，这是检验二氧化碳的特征反应，石灰水变浑浊。',
      explain: ['生成的碳酸钙是白色沉淀，使石灰水变浑浊，可用来检验 CO₂。',
        '若继续通入过量 CO₂，沉淀会溶解（生成可溶的碳酸氢钙），这是拓展考点。'],
      kp: ['二氧化碳的性质', '第六单元', '检验方法']
    };
    return {
      id: 'carbon.co2', kind: 'co2', title: '二氧化碳与环境',
      prompt: '导致温室效应增强的主要气体是（　）',
      fields: [cf(r, '二氧化碳', ['氧气', '氮气', '稀有气体'])],
      tip: '温室效应主要由 CO₂ 增多引起（还有甲烷、氟利昂等）；酸雨主要由 SO₂、NO₂ 引起。两种环境问题别混。',
      explain: ['化石燃料大量燃烧使大气中 CO₂ 含量上升，加剧温室效应。',
        '「低碳生活」就是减少 CO₂ 排放：节约用电、乘坐公共交通、植树造林等。'],
      kp: ['二氧化碳对环境的影响', '第六单元', '温室效应']
    };
  }
  function genCO(r) {
    var bank = [
      { q: '一氧化碳使人中毒的原因是', a: '它极易与血液中的血红蛋白结合，使人体缺氧', w: ['它有强烈的腐蚀性', '它密度太大', '它会与氧气反应生成有毒物质'] },
      { q: '一氧化碳还原氧化铜实验中，正确的操作顺序是', a: '先通一氧化碳再加热，实验结束先停止加热继续通气至冷却', w: ['先加热再通气', '一结束就停止通气', '边加热边通气且立即停止'] },
      { q: '一氧化碳和二氧化碳化学性质不同的根本原因是', a: '它们的分子构成不同', w: ['组成元素不同', '碳原子大小不同', '密度不同'] },
      { q: '一氧化碳还原氧化铁（Fe₂O₃）实验中，观察到的主要现象是', a: '红棕色粉末逐渐变成黑色，澄清石灰水变浑浊', w: ['黑色粉末变红，澄清石灰水不变', '产生大量白烟', '溶液由蓝色变为浅绿色'] },
      { q: '一氧化碳在空气中燃烧的现象是', a: '产生蓝色火焰，生成能使澄清石灰水变浑浊的气体', w: ['产生淡蓝色火焰，烧杯内壁有水雾', '发出白光，生成黑色固体', '产生大量白烟'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'carbon.co', kind: 'co', title: '一氧化碳',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: 'CO 三性：可燃性（蓝色火焰）、还原性（还原 CuO / Fe₂O₃）、毒性（结合血红蛋白）。CO 与 CO₂ 分子构成不同，性质不同。',
      explain: ['正确答案是「' + it.a + '」。', '还原氧化铜要先通气排尽空气再加热，防止 CO 与空气混合加热爆炸；结束先停热继续通气，防止生成的铜被重新氧化。'],
      kp: ['一氧化碳的性质', '第六单元', '难点：实验操作顺序']
    };
  }

  /* ---- 第七单元 燃料及其利用 ---- */
  function genCombustion(r) {
    var bank = [
      { q: '燃烧必须同时具备的三个条件是', a: '可燃物、与氧气接触、温度达到着火点', w: ['可燃物、氧气、水', '氧气、温度、催化剂', '可燃物、氮气、着火点'] },
      { q: '用锅盖盖灭着火的油锅，其灭火原理是', a: '隔绝氧气（或空气）', w: ['降低着火点', '清除可燃物', '降低油的着火点'] },
      { q: '用水灭火的主要原理是', a: '降低温度到着火点以下', w: ['降低着火点', '隔绝氧气', '清除可燃物'] },
      { q: '下列做法符合安全要求的是', a: '电器着火先切断电源再灭火', w: ['油锅着火用水浇灭', '室内起火立即打开门窗', '发现煤气泄漏立即开灯检查'] },
      { q: '《茶经》中「风能兴火」，说明风（空气流动）能为燃烧提供', a: '氧气（或空气）', w: ['能量', '可燃物', '着火点'], n: '燃烧三条件：可燃物、与氧气（或空气）接触、温度达到着火点。风只带来助燃的氧气，本身不提供能量，也不是可燃物或着火点。' },
      { q: '下列关于化学反应中能量变化的说法正确的是', a: '不是所有化学反应都放热，如碳与二氧化碳在高温下反应吸热', w: ['化学反应发生时都会放热', '所有化学反应都需要加热才能发生', '放热反应一定需要点燃才能发生'], n: '常见放热：燃烧、中和、金属与酸、生石灰与水；常见吸热：大多数分解反应、碳与 CO₂ 高温反应等。说「都会放热」太绝对。' }
    ];
    var it = pick(r, bank);
    return {
      id: 'fuel.combustion', kind: 'combustion', title: '燃烧与灭火',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '燃烧三条件缺一不可；灭火只需破坏其中一个：清除可燃物 / 隔绝氧气 / 降温至着火点以下。注意「降低着火点」是错误说法——着火点是物质固有属性。',
      explain: ['正确答案是「' + it.a + '」。', it.n || '灭火原理常考陷阱：「降低着火点」错，应说「降低温度到着火点以下」。'],
      kp: ['燃烧的条件与灭火原理', '第七单元', '易错：降低着火点']
    };
  }
  function genFuel(r) {
    var bank = [
      { q: '下列属于化石燃料的是', a: '煤、石油、天然气', w: ['太阳能、风能、水能', '氢气、酒精、沼气', '木材、秸秆、木炭'] },
      { q: '天然气的主要成分是', a: '甲烷（CH₄）', w: ['一氧化碳', '乙醇', '氢气'] },
      { q: '煤燃烧产生的气体中，能形成酸雨的是', a: '二氧化硫和二氧化氮', w: ['二氧化碳和氧气', '一氧化碳和氮气', '甲烷和氢气'] },
      { q: '被视为最理想、最清洁的燃料是', a: '氢气', w: ['煤', '石油', '天然气'] },
      { q: '下列能源中，属于可再生能源的是', a: '太阳能', w: ['煤', '石油', '天然气'] },
      { q: '化石燃料燃烧造成空气污染的原因之一是', a: '产生二氧化硫、氮氧化物和烟尘等', w: ['只生成二氧化碳和水', '产生大量氧气', '消耗空气中的氮气'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'fuel.fuel', kind: 'fuel', title: '燃料及其利用',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '三大化石燃料（煤、石油、天然气）都是不可再生能源。氢气燃烧只生成水，是最清洁燃料；乙醇是可再生能源。',
      explain: ['正确答案是「' + it.a + '」。', '化石燃料不可再生且燃烧会带来 SO₂、NO₂、CO 等污染，节约和合理利用非常重要。'],
      kp: ['化石燃料与新能源', '第七单元', '能源分类']
    };
  }
  function genHeat(r) {
    var bank = [
      { q: '下列反应属于吸热反应的是', a: '碳与二氧化碳在高温下反应生成一氧化碳', w: ['镁条燃烧', '生石灰与水反应', '盐酸与氢氧化钠中和'] },
      { q: '下列反应放出热量的是', a: '生石灰与水反应生成熟石灰', w: ['碳与二氧化碳高温反应', '碳酸钙高温分解', '水在通电条件下分解'] },
      { q: '「钻木取火」说明', a: '摩擦生热可使温度达到可燃物的着火点', w: ['木头本身会放热', '木头着火点很低', '氧气被压缩放热'] },
      { q: '下列变化或反应中，需要吸收热量的是', a: '高温煅烧石灰石（碳酸钙分解）', w: ['镁条燃烧', '食物腐败', '生石灰与水反应'] },
      { q: '下列关于化学变化中能量变化的说法正确的是', a: '化学反应在生成新物质的同时，常伴随着能量变化', w: ['所有化学反应都吸收热量', '化学反应都不会放出热量', '能量变化与反应吸放热无关'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'fuel.heat', kind: 'heat', title: '化学反应中的能量变化',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '常见放热：燃烧、中和、金属与酸、生石灰与水。常见吸热：大多数分解反应、碳与 CO₂ 高温、碳与水蒸气高温。',
      explain: ['正确答案是「' + it.a + '」。', '记住典型例子即可应对：燃烧和中和一定放热；需要持续高温的分解 / 还原反应多为吸热。'],
      kp: ['化学反应中的能量变化', '第七单元', '吸热与放热']
    };
  }

  /* ---- 第八单元 金属和金属材料 ---- */
  function genMetalProp(r) {
    var bank = [
      { q: '下列金属中，常温下呈液态的是', a: '汞', w: ['铁', '铜', '铝'] },
      { q: '关于合金的说法，正确的是', a: '合金的硬度一般比组成它的纯金属更大', w: ['合金是纯净物', '合金熔点一定比纯金属高', '合金抗腐蚀性一定更差'] },
      { q: '下列物质属于合金的是', a: '黄铜（铜锌合金）', w: ['纯铜', '氧化铁', '氯化钠'] },
      { q: '生铁和钢都是铁的合金，它们的主要区别是', a: '含碳量不同', w: ['颜色不同', '是否含铁', '密度不同'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'metal.prop', kind: 'prop', title: '金属材料与合金',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '合金是混合物，硬度一般更大、熔点一般更低、抗腐蚀性更强。生铁含碳 2%～4.3%，钢含碳 0.03%～2%，区别在含碳量。',
      explain: ['正确答案是「' + it.a + '」。', '合金性能优于纯金属，是因为加入其他元素改变了金属内部结构，这也是广泛使用的原因。'],
      kp: ['金属材料与合金', '第八单元', '合金特性']
    };
  }
  function genMetalO2(r) {
    var bank = [
      { q: '铁丝在氧气中燃烧，生成物的化学式是', a: 'Fe₃O₄', w: ['Fe₂O₃', 'FeO', 'Fe(OH)₃'] },
      { q: '铝制品比铁制品更耐腐蚀，主要原因是', a: '铝表面易生成致密的氧化铝保护膜', w: ['铝不如铁活泼', '铝不与氧气反应', '铝制品更厚'] },
      { q: '铜在空气中加热，表面变黑，生成的物质是', a: '氧化铜（CuO）', w: ['铜绿', '氧化亚铜', '氢氧化铜'] },
      { q: '「真金不怕火炼」说明金', a: '化学性质很稳定，高温下也不与氧气反应', w: ['熔点很高', '硬度很大', '密度很大'] },
      { q: '下列物质在氧气中燃烧，生成黑色固体的是', a: '铁丝', w: ['硫粉', '红磷', '镁条'] },
      { q: '铜绿的主要成分是碱式碳酸铜 Cu₂(OH)₂CO₃，它受热分解生成氧化铜、水和二氧化碳。由此推断铜生锈与哪些物质有关', a: '氧气、水和二氧化碳', w: ['只有氧气', '只有水', '氧气和氮气'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'metal.o2', kind: 'mo2', title: '金属与氧气的反应',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '镁、铝常温就能与氧气反应；铁、铜需加热或点燃；金即使高温也不反应。铁在氧气中燃烧生成黑色的 Fe₃O₄，不是 Fe₂O₃。',
      explain: ['正确答案是「' + it.a + '」。', '金属与氧气反应的难易程度，反映金属活动性强弱；铝的致密氧化膜能保护内部金属不再被氧化。'],
      kp: ['金属的化学性质', '第八单元', '易错：Fe₃O₄与Fe₂O₃']
    };
  }
  function genMetalAcid(r) {
    var bank = [
      { q: '铁与稀盐酸反应，生成物是', a: '氯化亚铁（FeCl₂）和氢气', w: ['氯化铁（FeCl₃）和氢气', '氧化铁和氢气', '氯化亚铁和水'] },
      { q: '下列金属不能与稀盐酸反应放出氢气的是', a: '铜', w: ['镁', '锌', '铁'] },
      { q: '镁与稀硫酸反应的化学方程式，书写正确的是', a: 'Mg + H₂SO₄ = MgSO₄ + H₂↑', w: ['Mg + H₂SO₄ = MgSO₄ + H₂O', '2Mg + H₂SO₄ = Mg₂SO₄ + H₂↑', 'Mg + H₂SO₄ = MgSO₄ + H₂'] },
      { q: '把等质量的镁、锌、铁分别放入足量同浓度稀盐酸中，产生氢气质量最多的是（相对原子质量 Mg-24、Zn-65、Fe-56）', a: '镁', w: ['锌', '铁', '一样多'] },
      { q: '下列金属中，与同浓度稀硫酸反应最剧烈的是', a: '镁', w: ['锌', '铁', '铜'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'metal.acid', kind: 'macid', title: '金属与酸的反应',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '活动性在氢前面的金属（Mg、Al、Zn、Fe 等）才能置换出酸中的氢；铁参加置换反应生成 +2 价亚铁盐（浅绿色溶液）。',
      explain: ['正确答案是「' + it.a + '」。', '铁与酸 / 盐溶液发生置换反应时显 +2 价，这是最常考的易错点；铜在氢后，不与稀盐酸、稀硫酸反应。'],
      kp: ['金属与酸的反应', '第八单元', '易错：铁的化合价']
    };
  }
  function genActivity(r) {
    var bank = [
      { q: '下列金属活动性由强到弱排列正确的是', a: 'Mg > Zn > Fe > Cu', w: ['Cu > Fe > Zn > Mg', 'Fe > Mg > Cu > Zn', 'Zn > Mg > Fe > Cu'] },
      { q: '下列反应能够发生的是', a: 'Fe + CuSO₄ = FeSO₄ + Cu', w: ['Cu + FeSO₄ = CuSO₄ + Fe', 'Ag + CuSO₄ = Ag₂SO₄ + Cu', 'Au + HCl = AuCl + H₂↑'] },
      { q: '验证铁、铜、银三种金属活动性顺序，可选用的试剂组是', a: '铁、硫酸铜溶液、银', w: ['铜、硫酸亚铁溶液、银', '铁、银、硫酸锌溶液', '铜、银、稀盐酸'] },
      { q: 'Mg、Fe、Cu、Ag 四种金属的活动性由强到弱排列正确的是', a: 'Mg > Fe > Cu > Ag', w: ['Fe > Mg > Cu > Ag', 'Cu > Fe > Mg > Ag', 'Mg > Cu > Fe > Ag'] },
      { q: '向硫酸铜溶液中加入下列金属，不能发生置换反应的是', a: '银', w: ['铁', '锌', '镁'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'metal.activity', kind: 'activity', title: '金属活动性顺序',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '活动性顺序：K Ca Na Mg Al Zn Fe Sn Pb (H) Cu Hg Ag Pt Au。前面的金属能把后面的金属从其盐溶液中置换出来（K、Ca、Na 除外）。',
      explain: ['正确答案是「' + it.a + '」。', '判断置换能否发生：看金属在不在盐中金属前面；铁参加反应生成亚铁盐。'],
      kp: ['金属活动性顺序', '第八单元', '难点：置换反应判断']
    };
  }
  function genRust(r) {
    var bank = [
      { q: '铁生锈的条件是', a: '铁与氧气和水同时接触', w: ['只需与氧气接触', '只需与水接触', '需要高温加热'] },
      { q: '下列防锈措施中，原理与其他不同的是', a: '制成不锈钢（改变金属内部结构）', w: ['涂油', '刷漆', '电镀'] },
      { q: '铁锈的主要成分是', a: 'Fe₂O₃·xH₂O（疏松多孔）', w: ['Fe₃O₄', 'Fe', 'Fe(OH)₂'] },
      { q: '下列做法中，能防止铁制品生锈的是', a: '铁锅洗净擦干后存放', w: ['用湿抹布长期覆盖铁栏杆', '把铁钉浸在蒸馏水中并敞口放置', '把铁制品放在潮湿的空气中'] },
      { q: '铁锈的主要成分 Fe₂O₃·xH₂O 中，铁元素的化合价是', a: '+3', w: ['+2', '0', '+4'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'metal.rust', kind: 'rust', title: '金属的锈蚀与防护',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '铁生锈需要氧气和水同时存在；铁锈疏松多孔不能阻止内部继续锈蚀。防锈核心是隔绝氧气和水（涂油、刷漆、电镀、烤蓝、制合金）。',
      explain: ['正确答案是「' + it.a + '」。', '探究生锈条件常用对比实验：一支试管干燥空气、一支只有水无氧、一支水和空气都有——只有第三支生锈。'],
      kp: ['铁锈蚀条件与防护', '第八单元', '对比实验']
    };
  }
  function genRefining(r) {
    var bank = [
      { q: '工业炼铁的主要反应原理是', a: 'Fe₂O₃ + 3CO ⟦高温⟧ 2Fe + 3CO₂', w: ['Fe₂O₃ + 3C ⟦高温⟧ 2Fe + 3CO↑', '2Fe₂O₃ ⟦高温⟧ 4Fe + 3O₂↑', 'Fe₂O₃ + 3H₂ ⟦高温⟧ 2Fe + 3H₂O'] },
      { q: '炼铁高炉中，焦炭的主要作用是', a: '提供热量并生成还原剂一氧化碳', w: ['只提供热量', '提供氧气', '作催化剂'] },
      { q: '炼铁的主要原料不包括', a: '氢氧化钠', w: ['铁矿石', '焦炭', '石灰石'] },
      { q: '用一氧化碳还原氧化铁炼铁，下列说法正确的是', a: '反应前后固体质量减小，减少的质量是氧元素的质量', w: ['反应前后固体质量增大', '生成的气体是 CO', '铁元素的化合价由 +3 变为 +2'] },
      { q: '下列物质中，属于铁的合金的是', a: '生铁和钢', w: ['氧化铁和四氧化三铁', '铁锈和纯铁', '铁矿石和焦炭'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'metal.refine', kind: 'refine', title: '金属的冶炼',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '炼铁原理：在高温下用 CO 把铁从铁矿石（如 Fe₂O₃）中还原出来。原料：铁矿石、焦炭、石灰石、空气。焦炭既供热又生成 CO。',
      explain: ['正确答案是「' + it.a + '」。', '注意还原剂是 CO 而不是 C 单质（高炉内焦炭先生成 CO₂ 再与 C 反应生成 CO）。'],
      kp: ['金属资源的利用和保护', '第八单元', '炼铁原理']
    };
  }

  /* ---- 第九单元 溶液 ---- */
  function genSolutionForm(r) {
    var bank = [
      { q: '关于溶液，下列说法正确的是', a: '溶液是均一、稳定的混合物', w: ['溶液一定是无色透明的', '溶液是纯净物', '溶液中只能有一种溶质'] },
      { q: '碘酒中的溶质和溶剂分别是', a: '碘、酒精', w: ['酒精、碘', '碘、水', '水、碘'] },
      { q: '下列现象中，利用乳化作用的是', a: '用洗洁精洗去餐具上的油污', w: ['用汽油洗去油污', '用酒精溶解碘', '用蒸馏水冲洗'] },
      { q: '下列物质溶于水，溶液温度明显降低的是', a: '硝酸铵', w: ['氢氧化钠', '浓硫酸', '氯化钠'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'sol.form', kind: 'form', title: '溶液的形成',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '溶液 = 均一、稳定的混合物，不一定无色（如硫酸铜溶液蓝色）。水是最常用溶剂；溶解吸热：NH₄NO₃；放热：NaOH、浓 H₂SO₄。',
      explain: ['正确答案是「' + it.a + '」。', '洗洁精去油污是乳化（把油污分散成小液滴随水冲走），汽油去油污是溶解，原理不同。'],
      kp: ['溶液的形成', '第九单元', '乳化与溶解辨析']
    };
  }
  function genSaturation(r) {
    var bank = [
      { q: '关于饱和溶液，下列说法正确的是', a: '一定温度下，一定量的溶剂里不能再溶解某种溶质的溶液，叫该溶质的饱和溶液', w: ['饱和溶液一定是很浓的溶液', '饱和溶液不能再溶解任何物质', '不饱和溶液一定是稀溶液'] },
      { q: '把接近饱和的硝酸钾溶液变成饱和溶液，不可行的方法是', a: '升高温度', w: ['加入硝酸钾固体', '蒸发水分', '降低温度'] },
      { q: '饱和溶液析出晶体后，剩余溶液', a: '仍一定是饱和溶液', w: ['变成不饱和溶液', '溶质质量分数变大', '溶剂质量增加'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'sol.sat', kind: 'sat', title: '饱和溶液与不饱和溶液',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '饱和 / 不饱和与浓稀没有必然关系。不饱和变饱和的通用方法：加溶质、蒸发溶剂；对大多数固体还可降低温度。',
      explain: ['正确答案是「' + it.a + '」。', '析出晶体后的母液一定是该温度下的饱和溶液；升温一般使饱和溶液变不饱和（氢氧化钙等例外）。'],
      kp: ['饱和溶液', '第九单元', '易错：饱和与浓稀']
    };
  }
  function genSolubility(r) {
    var bank = [
      { q: '固体溶解度的概念中，溶剂的质量规定为', a: '100 g', w: ['50 g', '10 g', '1000 g'] },
      { q: '溶解度曲线中，曲线上的点表示该温度下该物质形成的是', a: '饱和溶液', w: ['不饱和溶液', '稀溶液', '过饱和溶液'] },
      { q: '大多数固体物质的溶解度随温度升高而', a: '增大', w: ['减小', '不变', '先减小后增大'] },
      { q: '氢氧化钙的溶解度随温度升高而', a: '减小', w: ['增大', '不变', '先增大后减小'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'sol.solub', kind: 'solub', title: '溶解度与溶解度曲线',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '溶解度四要素：一定温度、100 g 溶剂、达到饱和、单位是克。曲线上点 = 饱和；曲线下方 = 不饱和；多数固体溶解度随温度升高而增大，Ca(OH)₂ 例外。',
      explain: ['正确答案是「' + it.a + '」。', '比较溶解度大小必须在同一温度下；降温结晶适合溶解度随温度变化大的物质（如 KNO₃）。'],
      kp: ['溶解度与溶解度曲线', '第九单元', '四要素']
    };
  }
  function genMassFracSol(r) {
    var m = ri(r, 5, 40), water = ri(r, 60, 140);
    var frac = Math.round(m / (m + water) * 1000) / 10;
    return {
      id: 'sol.mf', kind: 'smf', title: '溶质质量分数的计算',
      prompt: '把 ' + m + ' g 食盐完全溶解在 ' + water + ' g 水中，所得溶液的溶质质量分数约为（填数字）',
      fields: [nf(frac, '质量分数', '%', 0.15)],
      tip: '溶质质量分数 = 溶质质量 ÷ 溶液质量 × 100%，而溶液质量 = 溶质质量 + 溶剂质量。分母是「溶液」不是「溶剂」。',
      explain: ['溶液质量 = ' + m + ' + ' + water + ' = ' + (m + water) + ' g；质量分数 = ' + m + ' ÷ ' + (m + water) + ' × 100% ≈ ' + frac + '%。',
        '易错：未溶解的固体不算溶质；分母要用溶液总质量，不能只用溶剂质量。'],
      kp: ['溶质质量分数', '第九单元', '难点：溶液质量作分母']
    };
  }
  function genDilution(r) {
    var w1 = ri(r, 10, 30), m1 = ri(r, 100, 200), w2 = ri(r, 2, 8);
    var m2 = Math.round(m1 * w1 / w2);
    if (m2 <= m1) { w2 = 5; m2 = m1 * w1 / w2; }
    return {
      id: 'sol.dilute', kind: 'dilute', title: '溶液的稀释',
      prompt: '要将 ' + m1 + ' g 质量分数为 ' + w1 + '% 的溶液稀释成 ' + w2 + '%，需加水多少克？（填数字）',
      fields: [nf(Math.round(m2 - m1), '加水质量', 'g', 0.5)],
      tip: '稀释前后溶质质量不变：m₁×w₁ = m₂×w₂。加水质量 = 稀溶液质量 − 浓溶液质量。',
      explain: ['设稀释后溶液质量为 m₂，则 ' + m1 + '×' + w1 + '% = m₂×' + w2 + '%，解得 m₂ = ' + Math.round(m2) + ' g。',
        '加水质量 = ' + Math.round(m2) + ' − ' + m1 + ' = ' + Math.round(m2 - m1) + ' g。稀释时溶质不变、溶剂增加。'],
      kp: ['溶液的稀释', '第九单元', '溶质守恒']
    };
  }

  /* ---- 第十单元 酸和碱 ---- */
  function genIndicator(r) {
    var bank = [
      { q: '紫色石蕊试液遇到酸性溶液，会变成', a: '红色', w: ['蓝色', '无色', '绿色'] },
      { q: '无色酚酞试液遇到碱性溶液，会变成', a: '红色', w: ['蓝色', '紫色', '无色'] },
      { q: '能使紫色石蕊试液变蓝、使无色酚酞变红的溶液呈', a: '碱性', w: ['酸性', '中性', '无法确定'] },
      { q: '测定溶液酸碱性强弱程度，常用', a: 'pH 试纸', w: ['紫色石蕊试液', '无色酚酞试液', '澄清石灰水'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'ab.indicator', kind: 'indicator', title: '酸碱指示剂',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '石蕊：遇酸变红、遇碱变蓝；酚酞：遇酸不变色、遇碱变红。指示剂只能判断酸碱性，测强弱用 pH 试纸。',
      explain: ['正确答案是「' + it.a + '」。', '注意「使石蕊变红的是酸性溶液」不能反说成「使石蕊变红的一定是酸」——某些盐溶液也显酸性。'],
      kp: ['酸碱指示剂', '第十单元', '变色规律']
    };
  }
  function genPH(r) {
    var v = ri(r, 0, 2), q, ans, ex;
    if (v === 0) { q = '常温下，中性溶液的 pH 等于'; ans = 7; ex = 'pH = 7 呈中性，pH < 7 呈酸性（越小酸性越强），pH > 7 呈碱性（越大碱性越强）。'; }
    else if (v === 1) { q = 'pH 范围 0～14 中，酸性最强的溶液 pH 接近'; ans = 0; ex = 'pH 越小酸性越强，pH = 0 附近酸性最强；越接近 7 酸性越弱。'; }
    else { q = 'pH 范围 0～14 中，碱性最强的溶液 pH 接近'; ans = 14; ex = 'pH 越大碱性越强，pH = 14 附近碱性最强；pH > 7 显碱性，能使酚酞变红、石蕊变蓝。'; }
    return {
      id: 'ab.ph', kind: 'ph', title: 'pH 与酸碱性',
      prompt: q + '（填数字，范围 0～14）', fields: [nf(ans, 'pH', '', 0.01)],
      tip: 'pH 范围 0～14：pH<7 酸性，=7 中性，>7 碱性。pH 越小酸性越强。测定时 pH 试纸不能先用水润湿。',
      explain: [ex, '测定方法：用玻璃棒蘸取待测液滴在 pH 试纸上，再与标准比色卡对照读数；试纸先润湿会稀释溶液导致读数不准。'],
      kp: ['pH 与酸碱性', '第十单元', '易错：试纸润湿']
    };
  }
  function genAcidProp(r) {
    var bank = [
      { q: '打开浓盐酸的瓶盖，瓶口出现白雾，这是因为浓盐酸具有', a: '挥发性', w: ['吸水性', '脱水性', '腐蚀性'] },
      { q: '稀释浓硫酸的正确操作是', a: '把浓硫酸沿器壁慢慢注入水中，并不断搅拌', w: ['把水倒入浓硫酸中', '把浓硫酸快速倒入水中不搅拌', '两者同时倒入容器'] },
      { q: '浓硫酸使蔗糖变黑，体现了它的', a: '脱水性', w: ['吸水性', '挥发性', '酸性'] },
      { q: '酸具有相似化学性质的原因是溶液中都含有', a: '氢离子（H⁺）', w: ['氢氧根离子', '金属离子', '酸根离子'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'ab.acid', kind: 'acid', title: '常见的酸',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '浓盐酸有挥发性（瓶口白雾）；浓硫酸有吸水性、脱水性、强腐蚀性。稀释浓硫酸必须「酸入水、沿器壁、慢慢倒、不断搅」。',
      explain: ['正确答案是「' + it.a + '」。', '酸的通性源于都能电离出 H⁺；浓硫酸稀释放热，若把水倒入酸中会因剧烈放热使液体飞溅，非常危险。'],
      kp: ['常见的酸', '第十单元', '浓硫酸稀释']
    };
  }
  function genBaseProp(r) {
    var bank = [
      { q: '氢氧化钠的俗称是', a: '烧碱、火碱、苛性钠', w: ['纯碱、苏打', '熟石灰、消石灰', '食盐'] },
      { q: '氢氧化钙的俗称是', a: '熟石灰、消石灰', w: ['烧碱、火碱', '纯碱', '生石灰'] },
      { q: '可用于改良酸性土壤的物质是', a: '熟石灰', w: ['氢氧化钠', '浓硫酸', '食盐'] },
      { q: '碱具有相似化学性质的原因是溶液中都含有', a: '氢氧根离子（OH⁻）', w: ['氢离子', '金属离子', '酸根离子'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'ab.base', kind: 'base', title: '常见的碱',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '氢氧化钠（烧碱 / 火碱 / 苛性钠）易潮解、腐蚀性强；氢氧化钙（熟石灰 / 消石灰）用于改良酸性土壤、配制石灰浆。生石灰是 CaO，遇水生成熟石灰。',
      explain: ['正确答案是「' + it.a + '」。', '俗称是高频考点：纯碱（Na₂CO₃）是盐不是碱，别与烧碱混淆。'],
      kp: ['常见的碱', '第十单元', '俗称辨析']
    };
  }
  function genNeutral(r) {
    var bank = [
      { q: '中和反应的实质是', a: 'H⁺ 和 OH⁻ 结合生成水', w: ['酸和碱混合', '生成盐和水的所有反应', '有热量放出'] },
      { q: '下列反应属于中和反应的是', a: 'NaOH + HCl = NaCl + H₂O', w: ['CaO + H₂O = Ca(OH)₂', 'CO₂ + 2NaOH = Na₂CO₃ + H₂O', 'Fe + 2HCl = FeCl₂ + H₂↑'] },
      { q: '被蚊虫叮咬（分泌蚁酸）后，可涂抹下列哪种物质减轻痛痒', a: '肥皂水（呈碱性）', w: ['食醋', '柠檬汁', '稀硫酸'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'ab.neutral', kind: 'neutral', title: '中和反应',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '中和反应特指「酸 + 碱 → 盐 + 水」，实质是 H⁺ + OH⁻ = H₂O，放热。生成盐和水的反应不一定是中和（如金属氧化物与酸）。',
      explain: ['正确答案是「' + it.a + '」。', '应用：改良酸性土壤、处理工业废水、中和胃酸过多、蚊虫叮咬涂碱性物质。'],
      kp: ['中和反应', '第十单元', '难点：中和反应判定']
    };
  }

  /* ---- 第十一单元 盐 化肥 ---- */
  function genCommonSalt(r) {
    var bank = [
      { q: '下列物质俗称「纯碱」或「苏打」的是', a: '碳酸钠（Na₂CO₃）', w: ['氢氧化钠', '碳酸氢钠', '碳酸钙'] },
      { q: '烘焙糕点常用的「小苏打」是', a: '碳酸氢钠（NaHCO₃）', w: ['碳酸钠', '氯化钠', '碳酸钙'] },
      { q: '可用于补钙、也是大理石主要成分的是', a: '碳酸钙（CaCO₃）', w: ['碳酸钠', '氯化钠', '氢氧化钠'] },
      { q: '碳酸钠溶液显碱性，能使', a: '无色酚酞试液变红', w: ['紫色石蕊试液变红', 'pH 试纸显酸性', '石蕊不变色'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'salt.common', kind: 'common', title: '生活中常见的盐',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: 'NaCl 食盐、Na₂CO₃ 纯碱 / 苏打、NaHCO₃ 小苏打、CaCO₃ 石灰石 / 大理石。纯碱是盐不是碱，但溶液显碱性。',
      explain: ['正确答案是「' + it.a + '」。', '注意俗称与类别的对应：纯碱名字带「碱」却是盐，这是最经典的陷阱。'],
      kp: ['常见的盐', '第十一单元', '俗称与类别']
    };
  }
  function genDoubleDecomp(r) {
    var bank = [
      { q: '复分解反应能够发生的条件是', a: '生成物中有沉淀、气体或水', w: ['反应物都可溶', '有气泡或颜色变化即可', '必须加热'] },
      { q: '下列反应不能发生的是', a: 'NaCl + KNO₃ = NaNO₃ + KCl', w: ['NaCl + AgNO₃ = AgCl↓ + NaNO₃', 'Na₂CO₃ + 2HCl = 2NaCl + H₂O + CO₂↑', 'NaOH + HCl = NaCl + H₂O'] },
      { q: '检验氯离子（Cl⁻）常用的试剂是', a: '硝酸银溶液和稀硝酸', w: ['氯化钡溶液', '澄清石灰水', '紫色石蕊试液'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'salt.decomp', kind: 'decomp', title: '复分解反应',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '复分解反应 AB+CD→AD+CB，发生条件是生成物有沉淀、气体或水（弱电解质）。两种化合物交换成分，元素化合价不变。',
      explain: ['正确答案是「' + it.a + '」。', '若两种物质交换成分后没有沉淀 / 气体 / 水生成，反应就不能发生，如 NaCl 与 KNO₃ 混合无现象。'],
      kp: ['复分解反应', '第十一单元', '难点：发生条件']
    };
  }
  function genFertilizer(r) {
    var bank = [
      { q: '植物生长需要量较大的三种营养元素是', a: '氮、磷、钾', w: ['碳、氢、氧', '铁、锌、碘', '钙、镁、硫'] },
      { q: '尿素 CO(NH₂)₂ 属于', a: '氮肥', w: ['磷肥', '钾肥', '复合肥'] },
      { q: '能使植物茎叶生长茂盛、叶色浓绿的是', a: '氮肥', w: ['磷肥', '钾肥', '硼肥'] },
      { q: '复合肥料是指', a: '含氮、磷、钾中两种或两种以上营养元素的化肥', w: ['只含一种营养元素的化肥', '所有化肥', '农家肥'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'salt.fert', kind: 'fert', title: '化学肥料',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '氮肥促茎叶（叶色浓绿）、磷肥促根系果实（抗寒抗旱）、钾肥促茎秆（抗倒伏抗病）。含 N、P、K 中两种及以上的是复合肥。',
      explain: ['正确答案是「' + it.a + '」。', '判断某化肥种类看它所含的营养元素：只含 N 是氮肥，只含 P 是磷肥，含多种是复合肥。'],
      kp: ['化学肥料', '第十一单元', '氮磷钾作用']
    };
  }
  function genNH4Test(r) {
    var bank = [
      { q: '检验铵态氮肥的方法是', a: '与熟石灰混合研磨，闻到刺激性气味', w: ['加水溶解观察颜色', '加入稀盐酸看气泡', '直接加热看是否熔化'] },
      { q: '铵态氮肥不能与碱性物质混合施用，原因是', a: '会反应放出氨气，降低肥效', w: ['会发生爆炸', '会生成沉淀堵塞土壤', '会使土壤板结'] },
      { q: '与熟石灰混合研磨能放出刺激性气味气体的物质是', a: '氯化铵（NH₄Cl）', w: ['氯化钠', '碳酸钠', '硫酸钾'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'salt.nh4', kind: 'nh4', title: '铵态氮肥的检验',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '铵根离子 NH₄⁺ 与碱（OH⁻）反应生成氨气 NH₃（刺激性气味、能使湿润红色石蕊试纸变蓝）。铵态氮肥忌与碱性物质混用。',
      explain: ['正确答案是「' + it.a + '」。', '这是检验 NH₄⁺ 的特征方法；放出的氨气有刺激性气味，注意扇闻。'],
      kp: ['铵态氮肥的检验', '第十一单元', '离子检验']
    };
  }

  /* ---- 第十二单元 化学与生活 ---- */
  function genNutrient(r) {
    var bank = [
      { q: '人体所需的六大基本营养素是', a: '糖类、油脂、蛋白质、维生素、水、无机盐', w: ['糖类、脂肪、蛋白质、维生素、氧气、水', '蛋白质、维生素、纤维素、水、空气、盐', '糖、盐、油、醋、水、蛋白质'] },
      { q: '人体主要的供能物质是', a: '糖类', w: ['维生素', '水', '无机盐'] },
      { q: '缺乏维生素 C 会引起', a: '坏血病', w: ['夜盲症', '佝偻病', '贫血'] },
      { q: '构成人体细胞的基本物质、青少年生长需要较多的是', a: '蛋白质', w: ['糖类', '维生素', '水'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'life.nutrient', kind: 'nutrient', title: '人类重要的营养物质',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '六大营养素：糖类、油脂、蛋白质、维生素、水、无机盐。糖类是主要供能物质，蛋白质是构成细胞的基本物质。',
      explain: ['正确答案是「' + it.a + '」。', '缺乏症要记牢：缺维生素 A 夜盲症、缺维生素 C 坏血病、缺钙佝偻病 / 骨质疏松、缺铁贫血、缺碘甲状腺肿大。'],
      kp: ['人类重要的营养物质', '第十二单元', '缺乏症']
    };
  }
  function genElementHealth(r) {
    var bank = [
      { q: '人体缺铁会导致', a: '贫血', w: ['甲状腺肿大', '骨质疏松', '夜盲症'] },
      { q: '人体缺碘会导致', a: '甲状腺肿大', w: ['贫血', '佝偻病', '坏血病'] },
      { q: '儿童缺钙会导致', a: '佝偻病', w: ['贫血', '夜盲症', '甲状腺肿大'] },
      { q: '关于化学元素与人体健康，下列说法正确的是', a: '微量元素过量或不足都不利于健康', w: ['微量元素越多越好', '人体不需要微量元素', '常量元素没有作用'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'life.element', kind: 'healthelem', title: '化学元素与人体健康',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '缺铁贫血、缺钙佝偻病 / 骨质疏松、缺碘甲状腺肿大、缺锌食欲不振、缺氟易龋齿。元素不是越多越好，过量也有害。',
      explain: ['正确答案是「' + it.a + '」。', '常量元素（O、C、H、N、Ca、P 等）和微量元素（Fe、Zn、I、Se 等）都不可缺少，但要适量。'],
      kp: ['化学元素与人体健康', '第十二单元', '缺乏症与元素']
    };
  }
  function genMaterial(r) {
    var bank = [
      { q: '下列物质属于有机合成材料的是', a: '塑料', w: ['棉花', '羊毛', '蚕丝'] },
      { q: '三大合成材料是', a: '塑料、合成纤维、合成橡胶', w: ['棉花、羊毛、蚕丝', '玻璃、陶瓷、水泥', '钢铁、铜、铝'] },
      { q: '「白色污染」主要指', a: '废弃塑料造成的污染', w: ['白色粉尘污染', '纸张污染', '废钢铁污染'] },
      { q: '区分天然纤维和合成纤维，常用的方法是', a: '灼烧闻气味', w: ['看颜色', '测密度', '加水溶解'] }
    ];
    var it = pick(r, bank);
    return {
      id: 'life.material', kind: 'material', title: '有机合成材料',
      prompt: it.q + '（　）', fields: [cf(r, it.a, it.w)],
      tip: '三大合成材料：塑料、合成纤维、合成橡胶，都是有机物。棉花、羊毛、蚕丝是天然纤维。白色污染 = 废弃塑料污染。',
      explain: ['正确答案是「' + it.a + '」。', '灼烧时，羊毛 / 蚕丝（蛋白质）有烧焦羽毛气味，棉（纤维素）有烧纸味，合成纤维常熔化成黑色小球，可据此鉴别。'],
      kp: ['有机合成材料', '第十二单元', '材料鉴别']
    };
  }

  /* ============================================================
     中考基础点补充（2026-11-23）
     单点题用 mkBank 工厂：一类题 = 一个题库数组，题干 / 正确项 / 干扰项 / 解析同源。
     口径按广州中考现行卷：写「化学方程式」、单位印在空后只填数字、
     物质分类填汉字、鉴别必须说出现象。
     ============================================================ */
  function mkBank(id, title, bank, tip, kp, note) {
    var kd = id.split('.')[1];
    return function (r) {
      var it = pick(r, bank);
      return {
        id: id, kind: kd, title: title,
        prompt: it.q + '（　）',
        fields: [cf(r, it.a, it.w)],
        tip: it.tip || tip,
        explain: ['正确答案是「' + it.a + '」。', it.n || note || ''],
        kp: kp
      };
    };
  }

  /* ---- ① 走进化学世界（补充） ---- */
  var OP_NAMES = { read: '量筒读数', pour: '倾倒液体', heat: '加热试管', drop: '滴管滴液', filter: '过滤' };
  function genOpFig(r) {
    var ops = shuffled(r, ['read', 'pour', 'heat', 'drop', 'filter']).slice(0, 4);
    var askWrong = r() < 0.5, okAt = ri(r, 0, 3);
    var opts = [], ans = 0;
    for (var i = 0; i < 4; i++) {
      var isOk = askWrong ? (i !== okAt) : (i === okAt);
      if (isOk) ans = i;
      opts.push('⟦op:' + ops[i] + '-' + (isOk ? 'ok' : 'bad') + '⟧');
    }
    var names = ops.map(function (o) { return OP_NAMES[o]; }).join('、');
    return {
      id: 'intro.opfig', kind: 'opfig', title: '实验基本操作正误（看图）',
      prompt: '下列实验操作中，' + (askWrong ? '错误' : '正确') + '的是（　）（四图依次为：' + names + '）',
      display: '下列实验操作中，' + (askWrong ? '错误' : '正确') + '的是（　）',
      fields: [{ type: 'choice', options: opts, ans: ans }],
      tip: '读数视线与凹液面最低处平齐；倾倒时瓶塞倒放、标签朝手心、口对口；加热用外焰、液体不超过试管容积 1/3；滴管垂直悬空、不伸入管内；过滤要一贴二低三靠。',
      explain: ['正确选项是第 ' + (ans + 1) + ' 个图。',
        askWrong ? '其余三个都是规范操作，只有这一处有错——中考这类题只设一个错误点，抓住「瓶塞 / 视线 / 外焰 / 是否伸入 / 是否靠壁」这五个位置去比。'
          : '另外三个各有一处不规范——中考这类题只设一个正确操作，其余三项各错一个细节。'],
      kp: ['实验基本操作', '第一单元', '操作正误判断']
    };
  }
  var BANK_INQUIRY = [
    { q: '探究"影响物质溶解快慢的因素"时，每次只改变一个条件，其他条件相同，这种方法叫', a: '控制变量法', w: ['类比法', '归纳法', '模型法'] },
    { q: '用干冷烧杯罩在蜡烛火焰上方，烧杯内壁出现水雾，说明蜡烛中一定含有', a: '氢元素', w: ['碳元素', '氧元素', '氢、氧两种元素'] },
    { q: '科学探究的一般过程中，紧接"提出问题"之后的环节是', a: '猜想与假设', w: ['设计实验', '得出结论', '反思评价'] },
    { q: '某同学说"这种气体可能是二氧化碳"，这一环节属于科学探究中的', a: '猜想与假设', w: ['提出问题', '收集证据', '获得结论'] },
    { q: '把燃着的木条分别伸入两瓶气体，根据燃烧情况不同来区分它们，这属于实验中的', a: '检验', w: ['制备', '分离', '提纯'] },
    { q: '为了说明"二氧化锰能加快过氧化氢分解"，必须补做的对比实验是', a: '不加二氧化锰、其他条件相同的过氧化氢溶液', w: ['加二氧化锰的蒸馏水', '加热不加二氧化锰的水', '加二氧化锰的稀盐酸'] }
  ];

  /* ---- ② 空气和氧气（补充） ---- */
  var BANK_BREATH = [
    { q: '向呼出气体中滴加澄清石灰水，比在空气中更浑浊，说明呼出气体中', a: '二氧化碳含量比空气高', w: ['氧气含量比空气高', '水蒸气含量比空气低', '氮气含量比空气高'] },
    { q: '将燃着的木条分别伸入空气和呼出气体的集气瓶中，呼出气体中木条熄灭更快，说明', a: '呼出气体中氧气含量比空气低', w: ['呼出气体中二氧化碳不能燃烧', '呼出气体中氮气含量高', '呼出气体温度低'] },
    { q: '对着干冷的玻璃片哈气，玻璃片表面出现水雾，说明呼出气体中', a: '水蒸气含量比空气高', w: ['氧气含量高', '二氧化碳含量低', '含有氢气'] },
    { q: '收集一瓶呼出气体，最合理的收集方法是', a: '排水法（集气瓶先装满水再倒扣水槽中）', w: ['向上排空气法', '向下排空气法', '用注射器抽取后直接排空'] },
    { q: '比较空气与呼出气体中氧气含量多少，可用的方法是', a: '分别伸入燃着的木条，比较燃烧情况', w: ['分别加入澄清石灰水', '分别闻气味', '分别测密度'] }
  ];
  var BANK_AQI = [
    { q: '下列物质中，不计入空气污染指数项目的是', a: '二氧化碳', w: ['二氧化硫', '二氧化氮', '可吸入颗粒物'] },
    { q: 'PM2.5 是指大气中直径小于或等于 2.5 μm 的颗粒物，它对人体主要的危害是', a: '进入肺部并进入血液', w: ['使人中毒窒息', '破坏臭氧层', '形成酸雨'] },
    { q: '空气质量指数（AQI）越大，说明', a: '空气污染越严重', w: ['空气质量越好', '氧气含量越高', '湿度越大'] },
    { q: '下列做法不利于改善空气质量的是', a: '露天焚烧垃圾', w: ['使用太阳能路灯', '公交出行', '工地覆盖防尘网'] },
    { q: '计入空气质量评价的主要污染物中，能形成酸雨的是', a: '二氧化硫和二氧化氮', w: ['二氧化碳和甲烷', '氮气和氧气', '一氧化碳和二氧化碳'] }
  ];

  /* ---- ③ 物质构成的奥秘（补充） ---- */
  function genMicSvg(r) {
    var cs = [
      { spec: 'O2~2,H2O~1', q: '该图表示的物质属于', a: '混合物', w: ['纯净物', '单质', '化合物'],
        n: '图中有 O₂ 和 H₂O 两种分子，由两种物质组成，属于混合物。' },
      { spec: 'O2~4', q: '该图表示的物质属于', a: '纯净物', w: ['混合物', '化合物', '氧化物'],
        n: '图中只有一种分子，属于纯净物；O₂ 只由一种元素组成，还是单质。' },
      { spec: 'H2~2,O2~1>H2O~2', q: '该反应中，参加反应的氢气分子与氧气分子的个数比是', a: '2∶1', w: ['1∶2', '1∶1', '2∶3'],
        n: '反应前 2 个 H₂ 分子、1 个 O₂ 分子，反应后 2 个 H₂O 分子，个数比 2∶1。' },
      { spec: 'H2~2,O2~1>H2O~2', q: '该反应前后，原子的种类和数目', a: '都不变', w: ['种类改变、数目不变', '种类不变、数目改变', '都改变'],
        n: '化学变化中分子可分、原子不可分，所以原子种类和数目都不变，这就是质量守恒的微观解释。' },
      { spec: 'CO2~1,H2O~1', q: '该图表示的物质属于', a: '混合物', w: ['纯净物', '氧化物', '化合物'],
        n: '两种不同分子共存，属于混合物；氧化物、化合物都必须是纯净物。' }
    ];
    var it = pick(r, cs);
    return {
      id: 'struct.micsvg', kind: 'micsvg', title: '微观粒子示意图',
      prompt: '如图是某微观粒子示意图（图中圆圈和字母代表不同原子）。' + it.q + '（　）',
      display: '⟦mic:' + it.spec + '⟧　' + it.q + '（　）',
      fields: [cf(r, it.a, it.w)],
      tip: '看微观图三步：数分子种类（一种=纯净物，多种=混合物）、比反应前后原子（种类数目不变）、数分子个数。圆圈连在一起的是一个分子，分开的是不同分子。',
      explain: ['正确答案是「' + it.a + '」。', it.n],
      kp: ['微观粒子示意图', '第三单元', '分子与原子']
    };
  }
  var BANK_PTABLE = [
    { q: '元素周期表中某格显示：左上角数字为 13，右上角符号为 Al，下方数字为 26.98。该元素的质子数是', a: '13', w: ['14', '27', '26.98'] },
    { q: '元素周期表一格中，下方的数字 26.98 表示该元素的', a: '相对原子质量', w: ['质子数', '中子数', '电子数'] },
    { q: '某元素原子结构示意图中核电荷数为 17，则该元素在周期表中位于第', a: '三周期', w: ['二周期', '四周期', '七周期'] },
    { q: '元素周期表中同一周期的元素，原子结构上的共同点是', a: '电子层数相同', w: ['最外层电子数相同', '质子数相同', '中子数相同'] },
    { q: '元素周期表中同一族的元素，原子结构上的共同点是', a: '最外层电子数相同', w: ['电子层数相同', '质子数相同', '相对原子质量相同'] },
    { q: '元素周期表中原子序数为 11 的元素，下列说法正确的是', a: '钠元素，位于第三周期', w: ['钠元素，位于第一周期', '镁元素，位于第三周期', '氯元素，位于第三周期'] },
    { q: '元素周期表同一横行（周期）的元素，下列说法正确的是', a: '电子层数相同，从左到右原子序数依次增大', w: ['最外层电子数相同', '质子数相同', '相对原子质量相同'] }
  ];

  /* ---- ④ 自然界的水（补充） ---- */
  var BANK_HARDSOFT = [
    { q: '区分硬水和软水，应加入的试剂是', a: '肥皂水', w: ['澄清石灰水', '紫色石蕊溶液', '无色酚酞溶液'] },
    { q: '加肥皂水后泡沫多、浮渣少的水是', a: '软水', w: ['硬水', '蒸馏水以外的硬水', '海水'] },
    { q: '生活中降低水硬度最常用的方法是', a: '煮沸', w: ['过滤', '静置沉降', '加入明矾'] },
    { q: '实验室中制取净化程度最高的水，应采用的方法是', a: '蒸馏', w: ['过滤', '吸附', '沉淀'] },
    { q: '长期使用硬水的主要危害是', a: '浪费肥皂、锅炉结垢', w: ['使人中毒', '使水变酸', '产生温室效应'] },
    { q: '自来水厂净水过程中，加入活性炭的主要作用是', a: '吸附色素和异味', w: ['杀菌消毒', '使硬水软化', '除去可溶性钙镁化合物'] }
  ];

  /* ---- ⑤ 化学反应的定量关系（补充） ---- */
  var BANK_RTYPE = [
    { q: '反应 C + O₂ —点燃→ CO₂ 属于', a: '化合反应', w: ['分解反应', '置换反应', '复分解反应'] },
    { q: '反应 CaCO₃ —高温→ CaO + CO₂↑ 属于', a: '分解反应', w: ['化合反应', '置换反应', '复分解反应'] },
    { q: '反应 Fe + CuSO₄ → FeSO₄ + Cu 属于', a: '置换反应', w: ['化合反应', '分解反应', '复分解反应'] },
    { q: '反应 HCl + NaOH → NaCl + H₂O 属于', a: '复分解反应', w: ['化合反应', '分解反应', '置换反应'] },
    { q: '反应 CO + CuO —Δ→ Cu + CO₂ 属于', a: '不属于四种基本反应类型', w: ['置换反应', '化合反应', '分解反应'],
      n: '置换反应要求"单质+化合物→单质+化合物"，此反应反应物是两种化合物，故不属于四种基本类型。' },
    { q: '下列反应中，属于置换反应的是', a: 'Zn + H₂SO₄ → ZnSO₄ + H₂↑', w: ['2H₂ + O₂ → 2H₂O', 'CaCO₃ → CaO + CO₂↑', 'Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂↑'] }
  ];
  var BANK_UNKNOWN = [
    { q: '某物质 X 燃烧：X + 2O₂ —点燃→ CO₂ + 2H₂O，则 X 的化学式是', a: 'CH₄', w: ['C₂H₂', 'CH₃OH', 'CO'] },
    { q: '反应 C₂H₅OH + 3O₂ —点燃→ 2CO₂ + 3X，则 X 的化学式是', a: 'H₂O', w: ['H₂O₂', 'CO', 'H₂'] },
    { q: '反应 2KClO₃ —MnO₂/Δ→ 2KCl + 3X↑，则 X 的化学式是', a: 'O₂', w: ['O₃', 'ClO₂', 'K₂O'] },
    { q: '反应 2NaOH + X → Na₂CO₃ + H₂O，则 X 的化学式是', a: 'CO₂', w: ['CO', 'NaHCO₃', 'CaCO₃'] },
    { q: '反应 3Fe + 2O₂ —点燃→ X，则 X 的化学式是', a: 'Fe₃O₄', w: ['FeO', 'Fe₂O₃', 'Fe(OH)₃'] },
    { q: '反应 2H₂S + 3O₂ —点燃→ 2X + 2SO₂，则 X 的化学式是', a: 'H₂O', w: ['H₂', 'H₂O₂', 'SO₃'] },
    { q: '反应 4NH₃ + 5O₂ —催化剂/△→ 4X + 6H₂O，则 X 的化学式是', a: 'NO', w: ['NO₂', 'N₂O', 'N₂'] }
  ];
  function genImpure(r) {
    var cases = [
      { m: ri(r, 2, 9) * 10, w: 80, name: '赤铁矿', f: 'Fe₂O₃', el: '铁', el2: 'Fe', m1: 160, m2: 112 },
      { m: ri(r, 2, 9) * 10, w: 90, name: '石灰石', f: 'CaCO₃', el: '氧化钙', el2: 'CaO', m1: 100, m2: 56 }
    ];
    var it = pick(r, cases), k = it.m2 / it.m1;
    var pure = it.m * it.w / 100, ans = Math.round(pure * k * 10) / 10, pct = Math.round(k * 1000) / 10;
    return {
      id: 'eq.impure', kind: 'impure', title: '含杂质计算',
      prompt: '用含 ' + it.f + ' 质量分数为 ' + it.w + '% 的' + it.name + ' ' + it.m + ' t，理论上可制得' + it.el + '多少吨？',
      fields: [nf(ans, '质量', 't', 0.1)],
      tip: '含杂质计算两步：① 纯物质质量 = 总量 × 纯度（质量分数）；② 按关系式换算目标物。中间不要四舍五入，最后一步才取近似值。',
      explain: ['纯 ' + it.f + ' 的质量 = ' + it.m + ' t × ' + it.w + '% = ' + fmtNum(pure) + ' t。',
        '关系式 ' + it.f + ' ~ ' + it.el2 + '：相对质量 ' + it.m1 + ' 对应 ' + it.m2 + '，即 ' + it.el2 + ' 占 ' + fmtNum(pct) + '%。' +
        '所以 ' + fmtNum(pure) + ' t × ' + fmtNum(pct) + '% ≈ ' + fmtNum(ans) + ' t。'],
      kp: ['含杂质计算', '第五单元', '化学方程式计算']
    };
  }

  /* ---- ⑥ 碳和碳的氧化物（补充） ---- */
  var BANK_CREDUCE = [
    { q: '古代用墨书写的字画能保存很长时间不变色，原因是常温下', a: '碳的化学性质不活泼', w: ['碳具有可燃性', '碳具有还原性', '碳具有吸附性'] },
    { q: '木炭还原氧化铜实验中，观察到的现象是', a: '黑色粉末逐渐变成红色，澄清石灰水变浑浊', w: ['红色粉末变黑，石灰水不变', '产生蓝色火焰', '有刺激性气味气体生成'] },
    { q: '反应 C + CO₂ —高温→ 2CO 中，碳单质的作用是', a: '作还原剂', w: ['作氧化剂', '作催化剂', '作燃料'] },
    { q: '金刚石和石墨的物理性质差异很大，主要原因是', a: '碳原子的排列方式不同', w: ['碳原子的种类不同', '碳原子的数目不同', '所含元素不同'] },
    { q: '活性炭能吸附色素和异味，这利用的是它的', a: '物理性质（吸附性）', w: ['还原性', '可燃性', '稳定性'] },
    { q: '下列碳单质中，硬度最大的是', a: '金刚石', w: ['石墨', '活性炭', 'C₆₀'] }
  ];
  function genCO2Dev(r) {
    var cs = [
      { q: '实验室用大理石和稀盐酸制取二氧化碳，应选用的发生装置是', devs: ['room', 'heat', 'room2', 'water'], a: 'room',
        n: '固体+液体、不需加热 → 固液常温型（锥形瓶 + 长颈漏斗）。' },
      { q: '实验室制取二氧化碳，收集时应选用', devs: ['up', 'down', 'water', 'heat'], a: 'up',
        n: 'CO₂ 密度比空气大且能溶于水 → 只能用向上排空气法。' },
      { q: '实验室用高锰酸钾制取氧气，应选用的发生装置是', devs: ['heat', 'room', 'up', 'water'], a: 'heat',
        n: '固体加热型：试管口略向下倾斜、塞一团棉花、用酒精灯外焰加热。' },
      { q: '要收集一瓶较纯净的氧气，最好选用', devs: ['water', 'up', 'down', 'room'], a: 'water',
        n: '排水法收集到的气体较纯净；向上排空气法操作简便但纯度略低。' },
      { q: '用向上排空气法收集气体时，导管应伸到集气瓶底部，目的是', devs: ['up', 'down', 'water', 'room'], a: 'up',
        n: '把瓶内空气排尽，导管伸到瓶底，收集到的气体才较纯。' },
      { q: '实验室用锌粒与稀硫酸反应制取氢气，应选用的发生装置是', devs: ['room', 'heat', 'up', 'down'], a: 'room',
        n: '锌粒（固体）+ 稀硫酸（液体）、不需要加热 → 固液常温型（锥形瓶 + 长颈漏斗）。' },
      { q: '要收集一瓶干燥的氢气（密度比空气小），应选用的收集装置是', devs: ['up', 'down', 'water', 'heat'], a: 'down',
        n: 'H₂ 密度比空气小且难溶于水：可用向下排空气法或排水法；要「干燥」只能选向下排空气法。' },
      { q: '实验室用过氧化氢溶液和二氧化锰制取氧气，应选用的发生装置是', devs: ['room2', 'heat', 'up', 'down'], a: 'room2',
        n: '过氧化氢（液体）+ 二氧化锰（固体催化剂）、常温 → 固液常温型；MnO₂ 只改速率，不需加热。' }
    ];
    var it = pick(r, cs);
    var opts = it.devs.map(function (d) { return '⟦dev:' + d + '⟧'; });
    return {
      id: 'carbon.co2dev', kind: 'co2dev', title: '气体制取与收集装置（看图）',
      prompt: it.q + '（　）（四图依次为：' + it.devs.join('、') + '）',
      display: it.q + '（　）',
      fields: [{ type: 'choice', options: opts, ans: it.devs.indexOf(it.a) }],
      tip: '发生装置看"反应物状态 + 是否加热"：固体加热型 / 固液常温型。收集装置看"密度 + 溶解性"：密度大→向上排空气，密度小→向下排空气，难溶于水→排水法。',
      explain: ['正确选项是第 ' + (it.devs.indexOf(it.a) + 1) + ' 个装置图。', it.n],
      kp: ['气体制取装置', '第二单元/第六单元', '装置选择']
    };
  }
  var BANK_GASDIFF = [
    { q: '鉴别二氧化碳和一氧化碳，最简便的方法是', a: '分别通入澄清石灰水，看是否变浑浊', w: ['分别闻气味', '分别点燃看火焰颜色', '分别通入水中'] },
    { q: '除去一氧化碳中混有的少量二氧化碳，应将气体', a: '通过足量氢氧化钠溶液', w: ['通过灼热的氧化铜', '点燃', '通过浓硫酸'] },
    { q: '除去二氧化碳中混有的少量一氧化碳，应将气体', a: '通过灼热的氧化铜', w: ['通过氢氧化钠溶液', '通过澄清石灰水', '点燃'] },
    { q: '除去二氧化碳中混有的少量水蒸气，应将气体', a: '通过浓硫酸', w: ['通过氢氧化钠溶液', '通过饱和碳酸氢钠溶液', '通过灼热铜网'] },
    { q: '鉴别氧气和二氧化碳，可用的方法是', a: '分别伸入燃着的木条', w: ['分别加入澄清石灰水', '分别闻气味', '分别观察颜色'] }
  ];
  var BANK_LOWCARBON = [
    { q: '下列做法不利于实现"碳达峰""碳中和"的是', a: '大量焚烧秸秆和化石燃料', w: ['植树造林', '使用太阳能、风能', '推广新能源汽车'] },
    { q: '自然界中消耗二氧化碳的主要途径是', a: '绿色植物的光合作用', w: ['植物的呼吸作用', '海水蒸发', '化石燃料燃烧'] },
    { q: '温室效应进一步增强的主要原因是', a: '化石燃料的大量燃烧', w: ['臭氧层空洞', '酸雨增多', '森林面积增大'] },
    { q: '二氧化碳虽然不是污染物，但被计入温室气体，因为它', a: '能增强温室效应', w: ['有毒', '能形成酸雨', '会破坏臭氧层'] },
    { q: '下列物质中，大量排放后会导致温室效应增强的是', a: '二氧化碳', w: ['氮气', '氧气', '稀有气体'] }
  ];

  /* ---- ⑦ 能源的合理利用与开发（补充） ---- */
  var BANK_IGNITE = [
    { q: '用水浇灭燃着的纸箱，其灭火原理是', a: '降低温度到可燃物的着火点以下', w: ['降低可燃物的着火点', '隔绝氧气', '清除可燃物'] },
    { q: '下列关于灭火的说法中，正确的是', a: '着火点是可燃物的固有属性，一般不能降低', w: ['用水灭火是降低了着火点', '灭火必须同时破坏三个条件', '只要隔绝氧气就一定能灭火'] },
    { q: '用灯帽盖灭酒精灯，其灭火原理是', a: '隔绝氧气', w: ['降低着火点', '清除可燃物', '降低温度'] },
    { q: '森林火灾中开辟隔离带，其灭火原理是', a: '清除（隔离）可燃物', w: ['隔绝氧气', '降低着火点', '降低温度到着火点以下'] },
    { q: '野炊时用纸张引燃木炭，是因为纸张的', a: '着火点比木炭低', w: ['着火点比木炭高', '密度比木炭小', '含碳量比木炭高'] },
    { q: '吹灭蜡烛的灭火原理是', a: '使温度降到着火点以下', w: ['隔绝氧气', '清除可燃物', '降低着火点'] }
  ];
  var BANK_EXPLODE = [
    { q: '点燃可燃性气体（如氢气、甲烷）前，必须先', a: '检验气体的纯度', w: ['检验气体的密度', '闻气味', '通入水中'] },
    { q: '厨房里油锅着火，最恰当的灭火方法是', a: '立即盖上锅盖', w: ['加水扑灭', '用嘴吹灭', '端起锅往外跑'] },
    { q: '发现家中燃气泄漏，下列做法正确的是', a: '立即关闭阀门并开窗通风', w: ['立即打开抽油烟机', '立即开灯查看', '立即打电话报警'] },
    { q: '加油站、面粉加工厂等场所都严禁烟火，是因为', a: '可燃性气体或粉尘与空气混合遇明火可能爆炸', w: ['这些场所温度太高', '这些场所氧气不足', '这些物质都有毒'] },
    { q: '面粉厂发生粉尘爆炸，说明爆炸的条件之一是', a: '可燃物与空气混合且达到一定浓度', w: ['必须有氧气瓶', '温度必须超过 1000℃', '必须密闭且无氧气'] }
  ];
  var BANK_SLOWOX = [
    { q: '白磷通常保存在水中，主要目的是', a: '隔绝氧气，防止白磷自燃', w: ['防止白磷挥发', '使白磷降温到 0℃', '防止白磷与水反应'] },
    { q: '食物腐败、钢铁生锈都属于', a: '缓慢氧化', w: ['剧烈氧化', '化合反应以外的反应', '物理变化'] },
    { q: '堆积的柴草、煤堆有时会自发燃烧，其原因是', a: '缓慢氧化放出的热量使温度达到着火点', w: ['着火点降低了', '产生了可燃性气体', '与氧气接触面积增大'] },
    { q: '下列变化中，属于缓慢氧化的是', a: '动植物的呼吸作用', w: ['木炭燃烧', '铁丝在氧气中燃烧', '镁条燃烧'] },
    { q: '燃烧、缓慢氧化、自燃的共同点是', a: '都是氧化反应，都放出热量', w: ['都发光', '都达到着火点', '都剧烈反应'] }
  ];

  /* ---- ⑧ 金属和金属材料（补充） ---- */
  var BANK_MSALT = [
    { q: '把铁片放入硫酸铜溶液中，观察到的现象是', a: '铁片表面析出红色固体，溶液由蓝色变为浅绿色', w: ['铁片表面析出银白色固体，溶液变蓝', '有气泡产生，溶液不变色', '无明显现象'] },
    { q: '下列金属中，能与硫酸亚铁溶液反应的是', a: '锌', w: ['铜', '银', '金'] },
    { q: '下列金属中，不能与稀盐酸反应的是', a: '铜', w: ['镁', '锌', '铁'] },
    { q: '金属活动性顺序中，位于氢后面的金属是', a: 'Cu、Hg、Ag、Pt、Au', w: ['K、Ca、Na', 'Mg、Al、Zn', 'Fe、Sn、Pb'] },
    { q: '铁与稀盐酸反应生成的盐是', a: '氯化亚铁（FeCl₂）', w: ['氯化铁（FeCl₃）', '硫酸亚铁', '氧化铁'] },
    { q: '把铜丝放入硝酸银溶液中，溶液逐渐变蓝，说明', a: '铜的活动性比银强', w: ['银的活动性比铜强', '铜的密度比银大', '铜的熔点比银低'] }
  ];
  var BANK_MDESIGN = [
    { q: '要比较铁和铜的金属活动性，下列方案可行的是', a: '把铁片放入硫酸铜溶液中，观察现象', w: ['把铁片和铜片分别放入水中', '把铁片和铜片分别放入酒精中', '比较铁和铜的硬度'] },
    { q: '要一次实验比较锌、铜、银三种金属的活动性，下列方案可行的是', a: '把铜分别放入硫酸锌溶液和硝酸银溶液中', w: ['把锌、铜、银分别放入稀盐酸中', '把锌放入硝酸银溶液', '比较三种金属的密度'] },
    { q: '验证锌、铁、铜的活动性顺序，最简便的一组试剂是', a: '锌片、铁片、硫酸铜溶液', w: ['锌片、铜片、稀盐酸', '铁片、硫酸铜溶液', '锌片、铁片、铜片'] },
    { q: '下列实验不能达到"比较镁和铁活动性"目的的是', a: '比较镁和铁的硬度', w: ['把镁和铁分别放入稀盐酸中', '把镁条放入硫酸亚铁溶液', '把铁片放入硫酸镁溶液'] },
    { q: '把铁片放入硫酸铜溶液后，溶液颜色变化的原因是', a: '溶液中铜离子减少、亚铁离子增多', w: ['溶液中的水减少', '硫酸根离子被消耗', '铁离子增多'] }
  ];
  var BANK_DERUST = [
    { q: '铁锈的主要成分是', a: 'Fe₂O₃·xH₂O（氧化铁）', w: ['Fe₃O₄', 'FeO', 'Fe(OH)₃'] },
    { q: '用稀盐酸除铁锈，反应的化学方程式是', a: 'Fe₂O₃ + 6HCl → 2FeCl₃ + 3H₂O', w: ['Fe + 2HCl → FeCl₂ + H₂↑', 'Fe₂O₃ + 3HCl → FeCl₃ + 3H₂O', 'Fe(OH)₃ + 3HCl → FeCl₃ + 3H₂O'] },
    { q: '用盐酸除铁锈时，不能把铁制品长时间浸泡在酸中，原因是', a: '铁也能与盐酸反应', w: ['盐酸会挥发', '铁锈不与盐酸反应', '会生成有毒气体'] },
    { q: '铝制品比铁制品耐腐蚀，是因为铝表面', a: '能生成致密的氧化铝薄膜', w: ['不与氧气反应', '密度小', '活动性比铁弱'] },
    { q: '下列防锈措施中，错误的是', a: '铁制品长期存放在潮湿的空气中', w: ['铁栏杆表面刷漆', '自行车链条涂油', '铁锅洗净擦干'] }
  ];
  var BANK_FILTRATE = [
    { q: '把铁粉加入硝酸银和硫酸铜的混合溶液中，充分反应后过滤，滤渣中一定有', a: '银', w: ['铜', '铁', '银和铜'] },
    { q: '把过量铁粉加入硫酸铜溶液中，充分反应后过滤，滤渣的成分是', a: '铁和铜', w: ['只有铜', '只有铁', '铜和硫酸铜'] },
    { q: '把铜粉加入硝酸银溶液中，充分反应后过滤，滤液中一定含有', a: '硝酸铜', w: ['硝酸银', '铜', '银'] },
    { q: '向硫酸亚铁和硫酸铜的混合溶液中加入锌粉，锌先与哪种物质反应', a: '硫酸铜', w: ['硫酸亚铁', '水', '两种同时反应'] },
    { q: '金属与盐溶液反应后判断滤液成分，遵循的规律是', a: '活动性强的金属先从活动性弱的金属盐溶液中置换', w: ['活动性弱的先置换', '同时置换', '与活动性无关'] }
  ];

  /* ---- ⑨ 溶液（补充） ---- */
  var BANK_HEATDISS = [
    { q: '氢氧化钠固体溶于水时，溶液温度', a: '升高', w: ['降低', '不变', '先升高后降低'] },
    { q: '硝酸铵固体溶于水时，溶液温度', a: '降低', w: ['升高', '不变', '先降低后升高'] },
    { q: '稀释浓硫酸时，溶液温度', a: '升高', w: ['降低', '不变', '无法判断'] },
    { q: '鉴别氢氧化钠固体和硝酸铵固体，最简便的方法是', a: '分别加水溶解，比较温度变化', w: ['分别闻气味', '分别观察颜色', '分别加入澄清石灰水'] },
    { q: '下列物质溶于水时吸热的是', a: '硝酸铵', w: ['氢氧化钠', '浓硫酸', '生石灰'] },
    { q: '生石灰与水反应放出大量热，该变化属于', a: '化学变化', w: ['物理变化', '溶解过程', '中和反应'] }
  ];
  /* 溶解度数据（与内核绘图用的同一张表，保证题目问法与图形一致） */
  var CUR_DATA = {
    NH4Cl: [29.4, 37.2, 45.8, 55.2, 65.6, 77.3],
    NaCl: [35.7, 36.0, 36.6, 37.3, 38.4, 39.8],
    KNO3: [13.3, 31.6, 63.9, 110, 169, 246],
    CaOH2: [0.185, 0.165, 0.121, 0.116, 0.094, 0.074]
  };
  var CUR_NAME = { NH4Cl: 'NH₄Cl', NaCl: 'NaCl', KNO3: 'KNO₃', CaOH2: 'Ca(OH)₂' };
  function genCurveDiss(r) {
    var pairs = [['NH4Cl', 'NaCl'], ['KNO3', 'NaCl']];
    var pr = pick(r, pairs), a = pr[0], b = pr[1];
    var da = CUR_DATA[a], db = CUR_DATA[b];
    var at20 = da[1] > db[1];
    var variants = [
      { q: '由曲线可知，20℃ 时 ' + CUR_NAME[a] + '的溶解度比' + CUR_NAME[b] + '的', a: at20 ? '大' : '小', w: at20 ? ['小', '相等', '无法比较'] : ['大', '相等', '无法比较'],
        n: '读图要横着看：在 20℃ 处作一条竖直虚线，与哪条曲线交点更高，谁的溶解度就更大。' },
      { q: '图中两条曲线的交点表示', a: '该温度下两种物质的溶解度相等', w: ['两种物质的质量相等', '两种溶液的浓度相等', '两种物质的溶解度都为零'],
        n: '交点是"同一温度、同一溶解度"，只能说明溶解度相等，不能说明溶液质量或浓度相等。' },
      { q: CUR_NAME[a] + '的溶解度随温度升高明显增大。要从' + CUR_NAME[a] + '的饱和溶液中获得晶体，宜采用的方法是', a: '降温结晶', w: ['蒸发结晶', '过滤', '蒸馏'],
        n: '溶解度受温度影响大的物质用降温结晶；影响小的（如 NaCl）用蒸发结晶。' }
    ];
    var it = pick(r, variants);
    return {
      id: 'sol.curvediss', kind: 'curvediss', title: '溶解度曲线读图',
      prompt: '如图是' + CUR_NAME[a] + '和' + CUR_NAME[b] + '的溶解度曲线。' + it.q + '（　）',
      display: '⟦cur:' + a + ',' + b + '⟧　' + it.q + '（　）',
      fields: [cf(r, it.a, it.w)],
      tip: '读溶解度曲线四个动作：横看温度、竖看溶解度、看交点（溶解度相等）、看走势（陡升用降温结晶，平缓用蒸发结晶）。',
      explain: ['正确答案是「' + it.a + '」。', it.n],
      kp: ['溶解度曲线', '第九单元', '读图与结晶']
    };
  }
  var BANK_CRYSTAL = [
    { q: '硝酸钾中混有少量氯化钠，要提纯硝酸钾，应采用的方法是', a: '降温结晶', w: ['蒸发结晶', '过滤', '蒸馏'] },
    { q: '氯化钠中混有少量硝酸钾，要提纯氯化钠，应采用的方法是', a: '蒸发结晶', w: ['降温结晶', '过滤', '分液'] },
    { q: '海水晒盐利用的原理是', a: '蒸发溶剂使食盐结晶析出', w: ['降温使食盐结晶析出', '过滤除去杂质', '蒸馏分离'] },
    { q: '溶解度受温度影响较小的物质，从溶液中析出晶体常用', a: '蒸发结晶', w: ['降温结晶', '冷却热的饱和溶液', '加溶剂'] },
    { q: '对溶解度随温度升高而减小的物质（如氢氧化钙），升高温度时', a: '有固体析出', w: ['溶解得更多', '溶解度不变', '溶液变不饱和'] }
  ];
  function genConfig(r) {
    var total = ri(r, 5, 20) * 10, pct = pick(r, [5, 10, 15, 20]);
    var salt = total * pct / 100, water = total - salt;
    return {
      id: 'sol.config', kind: 'config', title: '配制一定溶质质量分数的溶液',
      prompt: '要配制 ' + total + ' g 溶质质量分数为 ' + pct + '% 的氯化钠溶液，需要氯化钠____g，需要水____g。（只填数字）',
      fields: [nf(salt, '氯化钠', 'g'), nf(water, '水', 'g')],
      tip: '配制三步算清楚：溶质质量 = 溶液质量 × 溶质质量分数；溶剂质量 = 溶液质量 − 溶质质量。操作顺序：计算→称量→量取→溶解，玻璃棒的作用是搅拌加速溶解。',
      explain: ['氯化钠质量 = ' + total + ' g × ' + pct + '% = ' + fmtNum(salt) + ' g。',
        '水的质量 = ' + total + ' g − ' + fmtNum(salt) + ' g = ' + fmtNum(water) + ' g（水的密度按 1 g/mL，量取 ' + fmtNum(water) + ' mL）。'],
      kp: ['配制溶液', '第九单元', '溶质质量分数']
    };
  }
  var BANK_EMULSIFY = [
    { q: '用洗洁精清洗餐具上的油污，利用的是', a: '乳化作用', w: ['溶解作用', '中和反应', '吸附作用'] },
    { q: '用汽油清洗衣服上的油渍，利用的是', a: '溶解作用', w: ['乳化作用', '中和反应', '氧化反应'] },
    { q: '洗涤剂能使油污分散成细小的液滴随水冲走，这种现象叫', a: '乳化', w: ['溶解', '结晶', '潮解'] },
    { q: '下列现象中，属于乳化的是', a: '用洗发水洗去头发上的油脂', w: ['蔗糖溶于水', '铁钉生锈', '酒精溶于水'] },
    { q: '溶液、乳浊液、悬浊液的区别在于', a: '分散微粒的大小和状态不同', w: ['是否无色', '是否透明', '是否有气味'] }
  ];

  /* ---- ⑩ 常见的酸、碱、盐（原⑩酸和碱 + ⑪盐 化肥 合并，2024 新版教材） ---- */
  var BANK_ACIDELEc = [
    { q: '稀盐酸能使紫色石蕊溶液变红，是因为溶液中大量存在', a: '氢离子（H⁺）', w: ['氯离子（Cl⁻）', '氢氧根离子（OH⁻）', '水分子'] },
    { q: '氢氧化钠溶液显碱性，是因为溶液中大量存在', a: '氢氧根离子（OH⁻）', w: ['钠离子（Na⁺）', '氢离子（H⁺）', '氧分子'] },
    { q: '能使无色酚酞溶液变红的是', a: '氢氧化钙溶液', w: ['稀硫酸', '氯化钠溶液', '蒸馏水'] },
    { q: '酸溶液和碱溶液都能使石蕊变色，本质区别在于', a: '所含的离子不同（H⁺ 与 OH⁻）', w: ['所含元素种类不同', '是否有水', '是否有金属离子'] },
    { q: '下列物质中，能导电且显酸性的是', a: '稀硫酸', w: ['蔗糖溶液', '酒精溶液', '氢氧化钠溶液'] }
  ];
  var BANK_CONCACID = [
    { q: '浓硫酸敞口放置在空气中，质量增大，是因为它具有', a: '吸水性', w: ['挥发性', '脱水性', '腐蚀性'] },
    { q: '用玻璃棒蘸取浓硫酸滴在小木条上，木条变黑，说明浓硫酸具有', a: '脱水性（腐蚀性）', w: ['吸水性', '挥发性', '酸性'] },
    { q: '浓盐酸敞口放置一段时间后，溶质质量分数变小，是因为', a: '氯化氢挥发', w: ['水分蒸发', '盐酸分解', '与氧气反应'] },
    { q: '稀释浓硫酸的正确操作是', a: '把浓硫酸沿器壁慢慢注入水中，并用玻璃棒不断搅拌', w: ['把水慢慢注入浓硫酸中', '把两者同时倒入烧杯', '在量筒中稀释'] },
    { q: '浓硫酸沾到皮肤上，应立即', a: '用大量水冲洗，再涂上 3%~5% 的碳酸氢钠溶液', w: ['用氢氧化钠溶液中和', '用干布擦拭后涂油', '用酒精擦洗'] },
    { q: '实验室常用浓硫酸干燥氧气，是因为浓硫酸', a: '具有吸水性且不与氧气反应', w: ['具有脱水性', '具有挥发性', '能吸收二氧化碳'] }
  ];
  var BANK_DETERIORATE = [
    { q: '氢氧化钠固体敞口放置在空气中会变质，生成的物质是', a: '碳酸钠', w: ['氧化钠', '氢氧化钙', '碳酸氢钠'] },
    { q: '检验氢氧化钠是否变质，可加入的试剂是', a: '足量稀盐酸（有气泡说明已变质）', w: ['无色酚酞溶液', '氢氧化钙溶液', '氯化钠溶液'] },
    { q: '要检验氢氧化钠是部分变质还是全部变质，应先加入足量氯化钙溶液，目的是', a: '除尽碳酸钠，再用酚酞检验是否有氢氧化钠剩余', w: ['检验是否有碳酸钠', '使溶液变中性', '除去水'] },
    { q: '氢氧化钙溶液敞口放置会变浑浊，原因是', a: '与空气中的二氧化碳反应生成碳酸钙', w: ['水分蒸发析出固体', '氢氧化钙分解', '吸收氧气'] },
    { q: '下列物质必须密封保存的是', a: '氢氧化钠固体', w: ['氯化钠固体', '碳酸钙固体', '二氧化锰粉末'] }
  ];
  var BANK_SOIL = [
    { q: '改良酸性土壤，常用的物质是', a: '熟石灰', w: ['氢氧化钠', '氯化钠', '稀硫酸'] },
    { q: '不能用氢氧化钠改良酸性土壤的原因是', a: '碱性太强、腐蚀性强，会伤害作物', w: ['碱性太弱', '价格太贵', '不能与酸反应'] },
    { q: '测定土壤酸碱度，应使用', a: 'pH 试纸', w: ['紫色石蕊溶液', '无色酚酞溶液', '蓝色石蕊试纸'] },
    { q: '长期施用铵态氮肥会使土壤酸化，原因是', a: '铵态氮肥与土壤中的碱性物质反应放出氨', w: ['铵态氮肥本身是酸', '铵态氮肥吸收水分', '铵态氮肥挥发'] },
    { q: '下列化肥中，属于复合肥的是', a: 'KNO₃', w: ['NH₄NO₃', 'KCl', 'Ca₃(PO₄)₂'] },
    { q: '铵态氮肥不能与碱性物质混用，因为混合后会', a: '放出氨气，降低肥效', w: ['产生沉淀', '发生爆炸', '生成有毒气体'] }
  ];
  var BANK_IDENTIFY = [
    { q: '鉴别稀盐酸和氯化钠溶液，应选用的试剂是', a: '紫色石蕊溶液', w: ['无色酚酞溶液', '澄清石灰水', '蒸馏水'],
      n: '酚酞遇酸和中性溶液都不变色，不能鉴别；石蕊遇酸变红、遇中性不变色。' },
    { q: '鉴别氢氧化钠溶液和碳酸钠溶液，最简便的方法是', a: '分别加入足量稀盐酸，看是否有气泡', w: ['分别滴加无色酚酞', '分别测密度', '分别闻气味'] },
    { q: '除去二氧化碳中混有的少量氯化氢气体，应将气体通过', a: '饱和碳酸氢钠溶液', w: ['氢氧化钠溶液', '澄清石灰水', '浓硫酸'] },
    { q: '除去氯化钠溶液中混有的少量碳酸钠，应加入', a: '适量稀盐酸', w: ['适量硫酸', '过量氯化钙', '适量氢氧化钠'] },
    { q: '除去铜粉中混有的少量铁粉，下列方法可行的是', a: '加入足量稀盐酸充分反应后过滤、洗涤、干燥', w: ['加入足量硫酸铜溶液后过滤', '用磁铁吸引后灼烧', '加水溶解后过滤'] },
    { q: '鉴别硬水和软水，应加入', a: '肥皂水', w: ['食盐水', '白醋', '白糖水'] }
  ];
  function genClassify(r) {
    var bank = [
      { q: 'LiFePO₄', a: '盐' }, { q: 'NaOH', a: '碱' }, { q: 'CO₂', a: '氧化物' },
      { q: 'H₂SO₄', a: '酸' }, { q: 'CaCO₃', a: '盐' }, { q: 'CH₄', a: '有机物' },
      { q: 'NaHCO₃', a: '盐' }, { q: 'Fe₂O₃', a: '氧化物' }, { q: 'Ca(OH)₂', a: '碱' }
    ];
    var it = pick(r, bank);
    return {
      id: 'ab.classify', kind: 'classify', title: '物质分类（填汉字）',
      prompt: '根据化合物的分类，' + it.q + ' 属于____（填"酸""碱""盐""氧化物"或"有机物"）',
      fields: [tf(it.a, '', [it.a + '类'])],
      tip: '分类四问：电离出的阳离子全是 H⁺ → 酸；全是金属离子（或 NH₄⁺）且阴离子全是 OH⁻ → 碱；两种元素且一种是氧 → 氧化物；金属离子（或 NH₄⁺）+ 酸根 → 盐。含碳的有机物除外，CO、CO₂、碳酸盐不算有机物。',
      explain: ['' + it.q + ' 属于「' + it.a + '」。',
        '广州卷连续四年在这个位置设空（2023 盐、2024 碱、2025 盐、2026 氧化物），答案只写汉字，不写化学式。'],
      kp: ['物质分类', '第十单元', '酸/碱/盐/氧化物']
    };
  }
  var BANK_PRECIP = [
    { q: '下列沉淀中，既不溶于水也不溶于稀硝酸的是', a: 'BaSO₄', w: ['CaCO₃', 'Cu(OH)₂', 'Fe(OH)₃'] },
    { q: '氢氧化铜沉淀的颜色是', a: '蓝色', w: ['白色', '红褐色', '黑色'] },
    { q: '氢氧化铁沉淀的颜色是', a: '红褐色', w: ['蓝色', '白色', '浅绿色'] },
    { q: '复分解反应发生的条件是', a: '生成沉淀、气体或水', w: ['一定有沉淀生成', '一定有气体生成', '必须加热'] },
    { q: '下列各组物质中，能在溶液中大量共存的是', a: 'NaCl 和 KNO₃', w: ['BaCl₂ 和 Na₂SO₄', 'Ca(OH)₂ 和 Na₂CO₃', 'HCl 和 NaOH'] }
  ];
  var BANK_CARBONATE = [
    { q: '检验某物质中是否含有碳酸根离子，应加入', a: '稀盐酸，并把产生的气体通入澄清石灰水', w: ['无色酚酞溶液', '氯化钠溶液', '氢氧化钠溶液'] },
    { q: '碳酸氢钠与稀盐酸反应的现象是', a: '产生大量气泡', w: ['产生白色沉淀', '溶液变红', '无明显现象'] },
    { q: '侯氏制碱法中，碳酸氢钠能从溶液中析出，是因为', a: '该温度下生成的碳酸氢钠质量超过了它的溶解量', w: ['碳酸氢钠的溶解度随温度升高而增大', '溶液中的水被消耗完', '碳酸氢钠不溶于水'] },
    { q: '下列物质中，能与稀盐酸反应产生气体的是', a: '碳酸钙', w: ['氯化钠', '氢氧化钠', '硫酸钠'] },
    { q: '向碳酸钙粉末中加入足量稀盐酸，观察到的现象是', a: '白色固体逐渐溶解，产生大量气泡', w: ['产生蓝色沉淀', '白色固体不溶解，无明显现象', '溶液变红并放出热量'], n: 'CaCO₃ + 2HCl = CaCl₂ + H₂O + CO₂↑：白色固体溶解、有大量气泡，生成的气体能使澄清石灰水变浑浊。只写「产生气泡」或只写「固体溶解」都不完整。' },
    { q: '检验二氧化碳时，常用澄清石灰水，现象是', a: '澄清石灰水变浑浊', w: ['产生气泡', '溶液变蓝', '有刺激性气味'] }
  ];
  var BANK_CRUDESALT = [
    { q: '除去粗盐中难溶性杂质的实验步骤依次是', a: '溶解、过滤、蒸发', w: ['溶解、蒸发、过滤', '过滤、溶解、蒸发', '蒸发、溶解、过滤'] },
    { q: '粗盐提纯的"溶解"步骤中，玻璃棒的作用是', a: '搅拌，加速溶解', w: ['引流', '防止液体飞溅', '增大溶解度'] },
    { q: '粗盐提纯的"过滤"步骤中，玻璃棒的作用是', a: '引流，防止液体溅出', w: ['搅拌加速溶解', '防止局部过热', '转移固体'] },
    { q: '蒸发食盐水时，当出现较多固体时应', a: '停止加热，利用余热蒸干', w: ['继续加热至完全干燥', '立即加入冷水', '继续加热并搅拌'] },
    { q: '下列操作中，粗盐提纯过程不涉及的是', a: '蒸馏', w: ['溶解', '过滤', '蒸发'] },
    { q: '粗盐提纯得到的精盐产率偏低，可能的原因是', a: '溶解时水量不足、部分食盐未溶解', w: ['蒸发时没有蒸干', '过滤时滤纸破损', '称量时精盐偏多'] }
  ];

  /* ---- ⑪ 化学与社会（原⑫化学与生活） ---- */
  var BANK_ORGANIC = [
    { q: '下列物质中，属于有机物的是', a: '蔗糖（C₁₂H₂₂O₁₁）', w: ['二氧化碳', '碳酸钙', '一氧化碳'] },
    { q: '有机物一定含有的元素是', a: '碳', w: ['氢', '氧', '氮'] },
    { q: '下列含碳物质中，不属于有机物的是', a: '碳酸钠', w: ['甲烷', '乙醇', '葡萄糖'] },
    { q: '下列物质中，属于无机化合物的是', a: '氯化钠', w: ['酒精', '淀粉', '蛋白质'] },
    { q: '天然气的主要成分甲烷属于', a: '有机物', w: ['无机物', '单质', '氧化物'] }
  ];
  var BANK_FIBER = [
    { q: '鉴别羊毛纤维和合成纤维，最简便的方法是', a: '灼烧，闻气味', w: ['观察颜色', '用手触摸', '放入水中'] },
    { q: '灼烧时产生烧焦羽毛气味的是', a: '羊毛（蚕丝）', w: ['棉花', '涤纶', '尼龙'] },
    { q: '灼烧时产生烧纸气味的是', a: '棉花', w: ['羊毛', '蚕丝', '腈纶'] },
    { q: '下列材料中，属于合成纤维的是', a: '涤纶', w: ['棉花', '羊毛', '蚕丝'] },
    { q: '下列材料中，属于有机合成材料的是', a: '塑料', w: ['青铜', '陶瓷', '棉花'] }
  ];
  var BANK_HARMFUL = [
    { q: '下列物质中，不能用于食品加工的是', a: '甲醛', w: ['食盐', '蔗糖', '小苏打'] },
    { q: '工业酒精中含有有毒物质，不能用于配制饮料，该物质是', a: '甲醇', w: ['乙醇', '蔗糖', '乙酸'] },
    { q: '亚硝酸钠（NaNO₂）外观与食盐相似，但有毒，它属于', a: '工业用盐，不能食用', w: ['营养强化剂', '食品防腐剂', '调味剂'] },
    { q: '下列做法中，符合食品安全要求的是', a: '用低温冷藏保存食品', w: ['用甲醛溶液浸泡海鲜保鲜', '用亚硝酸钠代替食盐炒菜', '发霉大米淘洗后食用'] },
    { q: '人体缺乏碘元素会引起的疾病是', a: '甲状腺肿大', w: ['贫血', '佝偻病', '龋齿'] }
  ];
  var BANK_FMEAN = [
    { q: '牙釉质的主要成分 Ca₅(OH)(PO₄)₃ 中，钙、磷两种原子的个数比是', a: '5∶3', w: ['3∶5', '5∶1', '1∶3'] },
    { q: 'Ca₅(OH)(PO₄)₃ 由几种元素组成', a: '4 种', w: ['3 种', '5 种', '6 种'] },
    { q: '尿素 CO(NH₂)₂ 中，质量分数最大的元素是', a: '氮', w: ['碳', '氧', '氢'] },
    { q: '醋酸（CH₃COOH）中碳、氢、氧原子的个数比是', a: '1∶2∶1', w: ['2∶4∶2', '1∶1∶1', '2∶1∶2'] },
    { q: '化学式 H₂O 表示的意义中，错误的是', a: '水由氢气和氧气组成', w: ['水由氢、氧两种元素组成', '1 个水分子由 2 个氢原子和 1 个氧原子构成', '水中氢、氧元素的质量比为 1∶8'] }
  ];

  /* ============================================================
     模块注册表：顺序 = 页签顺序 = 人教版 12 单元
     ============================================================ */
  /* ---- 单点题库实例化（mkBank 工厂）---- */
  var genInquiry = mkBank('intro.inquiry', '科学探究的基本环节', BANK_INQUIRY,
    '科学探究八环节：提出问题→猜想与假设→制定计划→进行实验→收集证据→解释与结论→反思与评价→表达与交流。对比实验必须只有一个变量不同。',
    ['科学探究', '第一单元', '环节与方法']);
  var genBreath = mkBank('air.breath', '吸入与呼出气体', BANK_BREATH,
    '呼出气体中 CO₂ 和水蒸气比空气多、O₂ 比空气少。检验 CO₂ 用澄清石灰水，比较 O₂ 含量用燃着的木条。',
    ['吸入与呼出气体', '第二单元', '实验探究']);
  var genAqi = mkBank('air.aqi', '空气质量与环境保护', BANK_AQI,
    '空气污染指数项目：SO₂、NO₂、CO、O₃、可吸入颗粒物（PM10）、PM2.5。**CO₂ 不是污染物**，但属温室气体。',
    ['空气质量', '第二单元', '污染物']);
  var genPtable = mkBank('struct.ptable', '元素周期表单元格', BANK_PTABLE,
    '周期表一格：左上数字=质子数=核电荷数=原子序数，右上符号=元素符号，下方数字=相对原子质量（不是整数，也不带 g）。周期数=电子层数，族数=最外层电子数。',
    ['元素周期表', '第三单元', '单元格信息']);
  var genHardSoft = mkBank('water.hardsoft', '硬水与软水', BANK_HARDSOFT,
    '加肥皂水：泡沫多浮渣少是软水，反之是硬水。生活用煮沸，实验室用蒸馏。活性炭只吸附色素异味，不能软化硬水。',
    ['硬水与软水', '第四单元', '检验与软化']);
  var genRtype = mkBank('eq.rtype', '四种基本反应类型', BANK_RTYPE,
    '化合 A+B→AB；分解 AB→A+B；置换 单质+化合物→单质+化合物；复分解 两种化合物互相交换成分。CO+CuO→Cu+CO₂ 不属任何一类。',
    ['反应类型', '第五单元', '四大基本反应']);
  var genUnknown = mkBank('eq.unknown', '质量守恒推未知化学式', BANK_UNKNOWN,
    '推化学式只看原子个数守恒：数清反应前后每种原子的个数，差值就是未知物中的原子。不用管配平系数以外的信息。',
    ['质量守恒定律', '第五单元', '推未知化学式'],
    '做法：先数反应前后每种原子的个数（系数要乘进去），把差值除到未知物前面，就得到它的化学式。');
  var genCreduce = mkBank('carbon.creduce', '碳单质的性质', BANK_CREDUCE,
    '碳三性质：常温稳定（字画不褪色）、可燃性、还原性（C+CuO、C+CO₂）。金刚石/石墨差异源于碳原子排列方式，不是种类。',
    ['碳单质', '第六单元', '性质与用途']);
  var genGasDiff = mkBank('carbon.gasdiff', '气体的鉴别与除杂', BANK_GASDIFF,
    '除杂三原则：不引入新杂质、不消耗主体、操作可行。除 CO₂ 用 NaOH，除 CO 用灼热 CuO，干燥用浓硫酸。鉴别 CO₂ 一律用澄清石灰水。',
    ['气体鉴别与除杂', '第六单元', 'CO/CO₂']);
  var genLowCarbon = mkBank('carbon.lowcarbon', '碳循环与低碳', BANK_LOWCARBON,
    '自然界消耗 CO₂ 靠光合作用，排放主要来自化石燃料燃烧。碳中和 = 排放与吸收平衡，不是不排放。',
    ['碳循环与低碳', '第六单元', '温室效应']);
  var genIgnite = mkBank('fuel.ignite', '着火点与灭火原理', BANK_IGNITE,
    '灭火三原理：清除可燃物、隔绝氧气、降温到着火点以下。**着火点是固有属性，不能降低**——选项里出现"降低着火点"一律错。',
    ['燃烧与灭火', '第七单元', '着火点陷阱']);
  var genExplode = mkBank('fuel.explode', '爆炸与安全常识', BANK_EXPLODE,
    '可燃性气体或粉尘与空气混合达到爆炸极限，遇明火即爆炸。点燃前必须验纯；燃气泄漏先关阀开窗，禁开关电器。',
    ['爆炸与安全', '第七单元', '安全常识']);
  var genSlowOx = mkBank('fuel.slowox', '缓慢氧化与自燃', BANK_SLOWOX,
    '缓慢氧化：动植物的呼吸、食物腐败、钢铁生锈、农家肥腐熟。自燃 = 缓慢氧化放热累积到着火点。白磷存水中是为隔绝氧气。',
    ['缓慢氧化', '第七单元', '自燃']);
  var genMSalt = mkBank('metal.msalt', '金属与盐溶液', BANK_MSALT,
    '置换两条铁律：前置后（活动性强的置换弱的）、盐可溶。铁与酸/盐反应一律生成亚铁（Fe²⁺），溶液变浅绿色。',
    ['金属与盐溶液', '第八单元', '置换反应']);
  var genMDesign = mkBank('metal.mdesign', '金属活动性探究方案', BANK_MDESIGN,
    '比较三种金属最省试剂：取中间金属，分别放入两端金属的盐溶液；或取两端金属，放入中间金属的盐溶液。只比较硬度、密度不算活动性证据。',
    ['金属活动性', '第八单元', '方案设计']);
  var genDeRust = mkBank('metal.derust', '铁的锈蚀与除锈', BANK_DERUST,
    '铁锈主要成分 Fe₂O₃·xH₂O。除锈方程式 Fe₂O₃+6HCl→2FeCl₃+3H₂O；不能久泡，因为铁也会与酸反应。铝耐腐蚀靠致密氧化铝膜。',
    ['锈蚀与除锈', '第八单元', '金属氧化物与酸']);
  var genFiltrate = mkBank('metal.filtrate', '滤液与滤渣成分判断', BANK_FILTRATE,
    '判断顺序：先排活动性（强的先置换弱的），再看谁过量。滤渣中一定有最不活泼的金属，滤液中一定有最先被置换出来的金属离子。',
    ['滤液滤渣', '第八单元', '金属与盐溶液']);
  var genHeatDiss = mkBank('sol.heatdiss', '溶解时的吸热与放热', BANK_HEATDISS,
    '放热：NaOH 固体、浓硫酸、生石灰（与水反应）。吸热：NH₄NO₃。NaCl 几乎不变。鉴别 NaOH 与 NH₄NO₃ 就靠加水测温。',
    ['溶解吸放热', '第九单元', '温度变化']);
  var genCrystal = mkBank('sol.crystal', '蒸发结晶与降温结晶', BANK_CRYSTAL,
    '溶解度受温度影响大（KNO₃）→ 降温结晶；影响小（NaCl）→ 蒸发结晶。海水晒盐是蒸发结晶。Ca(OH)₂ 升温反而析出。',
    ['结晶方法', '第九单元', '提纯']);
  var genEmulsify = mkBank('sol.emulsify', '乳化与洗涤', BANK_EMULSIFY,
    '洗洁精洗油污是乳化（把油分散成小液滴），汽油洗油渍是溶解。两者原理不同，中考常放在同一题里对比。',
    ['乳化', '第九单元', '洗涤原理']);
  var genAcidElec = mkBank('ab.acidelec', '酸碱性本质', BANK_ACIDELEc,
    '酸显酸性因为电离出 H⁺，碱显碱性因为电离出 OH⁻，与酸根、金属离子无关。这是"为什么"类题的唯一正确答案方向。',
    ['酸碱性本质', '第十单元', 'H⁺/OH⁻']);
  var genConcAcid = mkBank('ab.concacid', '浓酸的性质', BANK_CONCACID,
    '浓硫酸：吸水（干燥剂）、脱水（变黑）、腐蚀、溶于水放热。浓盐酸：易挥发。稀释口诀"酸入水、沿器壁、不断搅拌"。',
    ['浓酸性质', '第十单元', '浓硫酸/浓盐酸']);
  var genDeteriorate = mkBank('ab.deteriorate', '氢氧化钠与氢氧化钙变质', BANK_DETERIORATE,
    'NaOH 变质生成 Na₂CO₃；检验是否变质加足量稀盐酸看气泡；检验变质程度先加足量 CaCl₂ 除尽 Na₂CO₃，再用酚酞看是否还有 NaOH。',
    ['变质检验', '第十单元', 'NaOH/ Ca(OH)₂']);
  var genSoil = mkBank('ab.soil', '土壤酸碱性与化肥', BANK_SOIL,
    '改良酸性土壤用熟石灰（不能用 NaOH）。铵态氮肥与碱性物质混用会放出 NH₃ 降低肥效。复合肥 = 含 N、P、K 中至少两种。',
    ['土壤与化肥', '第十单元', '酸碱性与化肥']);
  var genIdentify = mkBank('ab.identify', '鉴别与除杂方案评价', BANK_IDENTIFY,
    '评价方案只问"能否达到目的"：鉴别要产生**不同现象**（酚酞不能鉴别盐酸与 NaCl）；除杂不能引入新杂质、不能消耗主体。',
    ['鉴别与除杂', '第十单元', '方案评价']);
  var genPrecip = mkBank('ab.precip', '常见沉淀与复分解条件', BANK_PRECIP,
    '记五类沉淀：AgCl、BaSO₄（不溶于酸）、CaCO₃/BaCO₃（溶于酸产气）、Cu(OH)₂ 蓝色、Fe(OH)₃ 红褐色。复分解发生条件：生成沉淀、气体或水。',
    ['沉淀与复分解', '第十单元', '复分解反应']);
  var genCarbonate = mkBank('ab.carbonate', '碳酸盐的检验', BANK_CARBONATE,
    '检验 CO₃²⁻/HCO₃⁻：加稀盐酸产生气体，气体使澄清石灰水变浑浊。两个现象都要有，缺一不给分。',
    ['碳酸盐检验', '第十单元', '离子检验']);
  var genCrudeSalt = mkBank('ab.crudesalt', '粗盐提纯', BANK_CRUDESALT,
    '三步：溶解→过滤→蒸发。玻璃棒作用各不相同（搅拌/引流/防止飞溅）。蒸发到出现较多固体就停火，用余热蒸干。',
    ['粗盐提纯', '第十单元', '实验操作']);
  var genOrganic = mkBank('life.organic', '有机物与无机物', BANK_ORGANIC,
    '有机物必含碳，但 CO、CO₂、碳酸盐、碳酸氢盐虽含碳仍算无机物——这是每年必设的坑。',
    ['有机物', '第十一单元', '分类']);
  var genFiber = mkBank('life.fiber', '纤维与材料鉴别', BANK_FIBER,
    '灼烧法：羊毛/蚕丝（蛋白质）烧焦羽毛味，棉花（纤维素）烧纸味，合成纤维熔化成黑色小球。',
    ['材料鉴别', '第十一单元', '纤维']);
  var genHarmful = mkBank('life.harmful', '有害物质与食品安全', BANK_HARMFUL,
    '甲醛、甲醇、亚硝酸钠、黄曲霉素都不能用于食品。缺碘甲状腺肿大、缺铁贫血、缺钙佝偻病、缺氟龋齿。',
    ['食品安全', '第十一单元', '有害物质']);
  var genFMean = mkBank('life.fmean', '化学式的意义与质量分数', BANK_FMEAN,
    '化学式四问：元素种类、原子个数比、相对分子质量、元素质量分数。比较质量分数大小时，用"相对原子质量×个数"比大小最快。',
    ['化学式意义', '第十一单元', '质量分数']);

  /* ---- 两份试卷题型补入（2026-12-05）：14 类，均用 mkBank 单点题 ---- */
  var BANK_HISTORY = [
    { q: '为测定相对原子质量做出卓越贡献的中国科学家是', a: '张青莲', w: ['拉瓦锡', '道尔顿', '门捷列夫'], n: '张青莲主持测定了多种元素相对原子质量的新值并被国际采用；拉瓦锡研究空气成分，道尔顿提出原子论。' },
    { q: '通过实验测定空气成分并阐述质量守恒定律的科学家是', a: '拉瓦锡', w: ['张青莲', '阿伏加德罗', '屠呦呦'], n: '拉瓦锡用定量实验研究空气，得出空气由氧气和氮气等组成，并用天平验证反应前后质量守恒。' },
    { q: '提出近代原子论、认为物质由原子构成的科学家是', a: '道尔顿', w: ['阿伏加德罗', '门捷列夫', '拉瓦锡'], n: '道尔顿提出原子论；阿伏加德罗在原子论基础上提出分子学说，二者要分清。' },
    { q: '发现元素周期律并编制出第一张元素周期表的是', a: '门捷列夫', w: ['道尔顿', '拉瓦锡', '张青莲'], n: '门捷列夫按相对原子质量排列元素发现周期律，并据此编制周期表，还预言了未知元素。' },
    { q: '提出分子学说、指出分子是保持物质化学性质的最小粒子的是', a: '阿伏加德罗', w: ['道尔顿', '门捷列夫', '拉瓦锡'], n: '阿伏加德罗提出分子学说，弥补了原子论不能解释气体反应体积关系的不足。' },
    { q: '因发现青蒿素、显著降低疟疾患者死亡率而获诺贝尔奖的中国科学家是', a: '屠呦呦', w: ['张青莲', '门捷列夫', '道尔顿'], n: '屠呦呦从青蒿中提取青蒿素，是首位获得诺贝尔科学奖的中国本土科学家。' },
    { q: '发明联合制碱法（侯氏制碱法）的科学家是', a: '侯德榜', w: ['张青莲', '屠呦呦', '门捷列夫'], n: '侯德榜改进制碱工艺，把合成氨与制碱联合，提高了食盐利用率，被称为侯氏制碱法。' }
  ];
  var genHistory = mkBank('intro.history', '化学史与科学家', BANK_HISTORY,
    '科学史按「人物—贡献」配对记忆：张青莲测相对原子质量，拉瓦锡测空气成分与质量守恒，道尔顿原子论，阿伏加德罗分子学说，门捷列夫周期表，屠呦呦青蒿素，侯德榜制碱。',
    ['化学史', '第一单元', '科学家与贡献']);

  var BANK_CLASSIFY = [
    { q: '厨房里常用的食盐水属于', a: '混合物', w: ['纯净物', '单质', '氧化物'], n: '食盐水由氯化钠和水两种物质组成，没有固定组成，属于混合物；判断标准是看由几种物质组成。' },
    { q: '煤、空气和食盐水这三种物质都属于', a: '混合物', w: ['纯净物', '化合物', '单质'], n: '煤含碳和多种杂质，空气含氮气氧气等，食盐水含氯化钠和水，都是由多种物质混合而成。' },
    { q: '液态的氮气（液氮）属于', a: '纯净物', w: ['混合物', '化合物', '氧化物'], n: '液氮只是氮气的状态改变，仍只含 N₂ 一种物质，既是纯净物，又是只含一种元素的单质。' },
    { q: '干冰即固态二氧化碳，它属于', a: '氧化物', w: ['混合物', '单质', '酸'], n: '二氧化碳由碳、氧两种元素组成，其中一种是氧元素，是纯净物中的氧化物，不是酸。' },
    { q: '高锰酸钾（KMnO₄）从组成上看属于', a: '化合物', w: ['氧化物', '单质', '混合物'], n: '高锰酸钾由钾、锰、氧三种元素组成，是纯净物中的化合物；氧化物必须只含两种元素，故它不是氧化物。' },
    { q: '红磷这种物质属于', a: '单质', w: ['氧化物', '化合物', '混合物'], n: '红磷只由磷元素组成，是纯净物中的单质；单质与化合物的区别在于元素种类是否只有一种。' },
    { q: '氧化汞（HgO）属于', a: '氧化物', w: ['单质', '混合物', '酸'], n: '氧化汞由汞和氧两种元素组成，其中一种是氧元素，符合氧化物的定义。' },
    { q: '下列物质中，既属于纯净物又属于单质的是', a: '红磷', w: ['食盐水', '干冰', '高锰酸钾'], n: '红磷只含磷元素，是纯净物也是单质；食盐水是混合物，干冰和高锰酸钾都含多种元素，是化合物。' }
  ];
  var genIntroClassify = mkBank('intro.classify', '物质分类判断', BANK_CLASSIFY,
    '分类先问「几种物质」：一种→纯净物，多种→混合物；纯净物再问「几种元素」：一种→单质，多种→化合物；氧化物还必须恰好两种元素且含氧。',
    ['物质分类', '第一单元', '纯净物与混合物']);

  var BANK_LABOR = [
    { q: '厨余堆肥时有机物逐渐腐熟，其中主要发生的变化是', a: '缓慢氧化', w: ['物理变化', '剧烈燃烧', '中和反应'], n: '有机物与氧气发生缓慢、不易察觉的氧化反应并放出热量，有新物质生成，属于化学变化中的缓慢氧化。' },
    { q: '农村常用明矾净化浑浊的河水，其主要原理是', a: '吸附悬浮杂质并加速沉降', w: ['杀菌消毒', '降低水的硬度', '把水蒸馏提纯'], n: '明矾溶于水形成胶状物，吸附悬浮杂质使其沉降；它不能杀菌，也不能除去可溶性的钙、镁化合物。' },
    { q: '木炭烧烤时，木炭燃烧过程中的能量转化主要是', a: '化学能转化为热能', w: ['热能转化为化学能', '光能转化为化学能', '没有能量变化'], n: '木炭燃烧放出热量，储存的化学能转化为内能（热能），所以烧烤、取暖都利用放热反应。' },
    { q: '节日气球常用氦气而不用氢气填充，主要因为氦气', a: '密度小且化学性质稳定', w: ['密度比空气大', '容易燃烧放热', '能与空气剧烈反应'], n: '氦气密度小能使气球升空，且是稀有气体、性质稳定不燃烧；氢气虽更轻但易燃易爆，不安全。' },
    { q: '炒菜时油锅着火，下列处理方法正确的是', a: '立即盖上锅盖', w: ['用水浇灭', '用扇子扇灭', '把油锅端出厨房'], n: '盖锅盖隔绝空气使火熄灭；油的密度比水小，浇水会使油浮在水面继续燃烧并扩大火势。' },
    { q: '用稀盐酸除去铁钉表面的铁锈，主要利用了盐酸的', a: '能与金属氧化物反应', w: ['挥发性', '吸水性', '强氧化性'], n: '铁锈主要成分是氧化铁，属于金属氧化物，与盐酸反应生成可溶的氯化铁和水；但不能长时间浸泡，否则盐酸会继续腐蚀铁。' },
    { q: '用洗洁精清洗餐具上的油污，利用的是洗洁精的', a: '乳化作用', w: ['溶解作用', '中和作用', '催化作用'], n: '洗洁精把油污分散成细小液滴，随水冲走，这是乳化；油不溶于水，并不是被溶解，也不是酸碱中和。' },
    { q: '用铅笔芯的粉末打开锈锁，主要利用了石墨', a: '质软且有滑腻感', w: ['硬度很大', '优良的导电性', '常温下化学性质活泼'], n: '铅笔芯的主要成分是石墨，石墨层与层之间容易滑动，质软有滑腻感，可作润滑剂；与导电性、稳定性无关。' },
    { q: '用木炭净化室内空气（放在冰箱或衣柜中除味），主要利用了木炭的', a: '吸附性（物理性质），常温下碳的化学性质不活泼', w: ['可燃性', '还原性', '常温下碳的化学性质活泼'], n: '木炭疏松多孔，能吸附异味和色素，属于物理性质；常温下碳的化学性质不活泼，不是靠化学反应净化空气。' },
    { q: '在阳光下晾干湿衣服，下列解释正确的是', a: '水分蒸发，属于物理变化，温度越高水分子运动越快', w: ['水见光分解成氢气和氧气', '水与氧气反应生成过氧化氢', '属于化学变化，生成了新物质'], n: '晾干是水由液态变成气态逸散，没有新物质生成，属于物理变化；水分解需要通电等条件，阳光照射下不会分解成氢气和氧气。' },
    { q: '用天然气灶生火做饭，下列说法正确的是', a: '天然气燃烧放出热量，但并非所有化学反应都放热', w: ['化学反应发生时都会放热', '天然气燃烧是吸收热量的反应', '天然气的主要成分是一氧化碳'], n: '天然气主要成分是甲烷 CH₄，燃烧放热；但有些反应吸热（如 C + CO₂ 高温），不能说「都会放热」。' }
  ];
  var genLabor = mkBank('intro.labor', '劳动项目中的化学', BANK_LABOR,
    '劳动场景要对准原理：堆肥=缓慢氧化，明矾=吸附沉降（不杀菌），燃烧=放热，氦气=轻且稳定，油锅着火=隔绝空气，除铁锈=酸与金属氧化物，洗洁精=乳化，铅笔芯=石墨软滑，木炭净空气=吸附+常温稳定，晒衣服=蒸发（非分解）。',
    ['化学与生活', '第一单元', '劳动中的化学']);

  var BANK_SAFETY = [
    { q: '发现家中燃气泄漏，首先应该', a: '关闭阀门并开窗通风', w: ['立即开灯检查', '点火查看泄漏位置', '在室内打电话报警'], n: '泄漏的燃气与空气混合可能达到爆炸极限，开关电器或点火产生的火花会引燃；应先关阀通风，再到室外打电话。' },
    { q: '在煤炉上放一壶水来防止煤气中毒，这种做法', a: '无效，因为一氧化碳难溶于水', w: ['有效，因为一氧化碳极易溶于水', '有效，因为水能吸收所有气体', '有效，因为水能降低室温'], n: '煤气中毒的元凶是一氧化碳，它难溶于水，放水不能吸收；正确做法是保持通风并安装报警器。' },
    { q: '点燃氢气等可燃性气体之前，必须先', a: '检验气体的纯度', w: ['直接点燃观察火焰', '闻一闻气味即可', '把气体加热到高温'], n: '不纯的可燃性气体与空气混合遇火可能爆炸，验纯是安全操作的第一步；听到尖锐爆鸣声说明不纯。' },
    { q: '电器着火时，正确的处理顺序是', a: '先切断电源，再灭火', w: ['直接用水浇灭', '用湿手去拔插头', '打开门窗等火自行熄灭'], n: '普通水能导电，带电灭火有触电危险；必须先断电，再用干粉等灭火器扑救。' },
    { q: '少量酒精洒在桌面上燃烧起来，应立即', a: '用湿抹布盖灭', w: ['用水冲浇', '用嘴吹灭', '置之不理等它自熄'], n: '湿抹布既能隔绝空气又能降温；用水冲会使酒精随水流扩散，用嘴吹会带入更多氧气。' },
    { q: '进入久未开启的菜窖或深井之前，应先', a: '做灯火试验', w: ['直接下去看看', '开灯照明后直接进入', '深吸一口气再进入'], n: '二氧化碳密度比空气大，易在低处聚集且不能供给呼吸；灯火熄灭说明氧气不足，不能进入。' },
    { q: '室内发生火灾逃生时，正确做法是', a: '用湿毛巾捂口鼻、弯腰低姿撤离', w: ['直立快速奔跑', '乘坐电梯下楼', '躲进衣柜等待救援'], n: '有毒热烟上升，近地面空气相对清洁；火灾时电梯可能断电或成为烟囱，不能乘坐。' }
  ];
  var genSafety = mkBank('air.safety', '安全常识与事故处理', BANK_SAFETY,
    '安全题抓三个词：防爆（验纯、禁火花）、隔绝（盖锅盖、湿抹布）、先断电。CO 难溶于水，CO₂ 不能供给呼吸且密度比空气大。',
    ['安全常识', '第二单元', '事故处理']);

  var BANK_ATOMFIG = [
    { q: '某原子结构示意图标为「+35 2 X 18 7」，其中 X 应为', a: '8', w: ['2', '18', '7'], n: '原子中质子数等于核外电子总数：35 = 2 + X + 18 + 7，解得 X = 8。' },
    { q: '某原子的结构示意图为「+17 2 8 7」，它最外层的电子数是', a: '7', w: ['2', '8', '17'], n: '弧线上的数字依次为各层电子数，最外面一层的数字是 7；最外层电子数大于 4，反应中易得到 1 个电子。' },
    { q: '结构示意图为「+12 2 8 2」的原子，在化学变化中容易', a: '失去最外层的 2 个电子', w: ['得到 2 个电子', '得到 6 个电子', '既不得到也不失去电子'], n: '最外层只有 2 个电子，小于 4，易失去形成带 2 个单位正电荷的镁离子 Mg²⁺。' },
    { q: '圆圈内数字为 17 的原子结构示意图，表示的元素是', a: '氯元素', w: ['硫元素', '氩元素', '氟元素'], n: '圆圈内的数字是核电荷数即质子数，质子数 17 对应氯元素；18 才是氩。' },
    { q: '数一数结构示意图「+12 2 8 2」中的电子层，该原子共有', a: '3 个电子层', w: ['2 个电子层', '4 个电子层', '12 个电子层'], n: '弧线上的数字组数就是电子层数，2、8、2 共三组，说明该原子有 3 个电子层。' },
    { q: '某原子结构示意图为「+35 2 8 18 7」，其原子核内质子数等于', a: '35', w: ['8', '18', '7'], n: '圆圈内「+35」表示核电荷数为 35，核电荷数 = 质子数 = 核外电子总数（2+8+18+7）。' },
    { q: '质子数为 17、核外电子排布为 2 8 7 的原子，其结构示意图可写成', a: '+17 2 8 7', w: ['+17 2 8 8', '+18 2 8 7', '+17 2 7 8'], n: '圆圈内写质子数 17，核外电子总数也必须是 17，按 2、8、7 分层排布。' }
  ];
  var genAtomFig = mkBank('struct.atomfig', '原子结构示意图判读', BANK_ATOMFIG,
    '读图三看：圈内正数=质子数=电子总数；每层弧线上的数字=该层电子数；数字组数=电子层数。最外层少于 4 易失电子，多于 4 易得电子。',
    ['原子结构示意图', '第三单元', '核外电子排布']);

  var BANK_MICROEXPLAIN = [
    { q: '水结冰时体积会变大，从微观角度解释正确的是', a: '水分子间隔变大，分子仍在运动', w: ['水分子停止了运动', '水分子本身体积变大', '水分子变成了冰分子'], n: '状态改变只是分子间隔和排列方式改变，分子本身不变、运动永不停止；水结冰后分子间隔增大所以体积膨胀。' },
    { q: '金刚石和石墨的物理性质差别很大，微观原因是', a: '碳原子的排列方式不同', w: ['碳原子的结构不同', '碳原子的质子数不同', '所含元素的种类不同'], n: '两者都由碳原子构成，碳原子本身相同，差别在于碳原子的排列方式不同，这属于结构决定性质。' },
    { q: '氧气和液氧的化学性质相同，根本原因是', a: '都由氧分子构成，同种分子化学性质相同', w: ['都由氧原子直接构成', '液氧中分子已经停止运动', '两者所含元素种类不同'], n: '氧气与液氧只是状态不同，构成粒子都是 O₂；分子是保持物质化学性质的最小粒子，同种分子性质相同。' },
    { q: '瘪掉的乒乓球放进热水中又鼓起来，微观解释是', a: '球内气体分子间的间隔变大', w: ['气体分子的体积变大', '气体分子的数目变多', '气体分子的质量变小'], n: '温度升高，分子间隔变大而不是分子变大，球内气体受热膨胀把球撑起；分子数目和质量都不变。' },
    { q: '在花园里能闻到花香，这个现象说明', a: '分子在不断运动', w: ['分子之间有间隔', '分子可以再分成原子', '分子的质量很小'], n: '花香分子运动到空气中并扩散到人的鼻孔，才被闻到；扩散现象是分子不断运动的直接证据。' },
    { q: '一滴水中大约有 1.67×10²¹ 个水分子，这一事实说明', a: '分子的体积和质量都很小', w: ['分子在不断运动', '分子之间有间隔', '水分子可分成氢原子和氧原子'], n: '极小体积的一滴水中分子数目巨大，说明单个分子的体积和质量都非常小。' },
    { q: '加压可以把二氧化碳气体压缩成液态二氧化碳（压入地下封存），从微观角度解释正确的是', a: '压强增大，二氧化碳分子之间的间隔减小', w: ['二氧化碳分子本身的体积变小', '二氧化碳分子变成了新的分子', '二氧化碳分子停止了运动'], n: '气体加压液化：分子本身不变，只是分子间隔减小；题目问「微观角度」，答案必须落到分子间隔。' },
    { q: '100 mL 水与 100 mL 酒精混合后总体积小于 200 mL，从微观角度解释正确的是', a: '分子之间有间隔，混合时彼此进入对方的间隔中', w: ['分子本身的体积变小', '分子停止了运动', '分子变成了原子'], n: '混合体积变小说明分子之间有间隔；分子本身体积不变，混合前后分子种类也没变。' }
  ];
  var genMicroExplain = mkBank('water.microexplain', '宏观现象的微观解释', BANK_MICROEXPLAIN,
    '微观解释的万能三句：分子不断运动、分子间有间隔、分子本身不变（化学变化中原子重新组合）。状态变化、加压液化、混合体积变化都只改变分子间隔，不改变分子本身。',
    ['分子基本性质', '第四单元', '宏观现象微观解释']);

  var BANK_REACTIONMICRO = [
    { q: '反应「2H₂O₂ —MnO₂→ 2H₂O + O₂↑」中，二氧化锰所起的作用是', a: '催化剂，加快反应速率', w: ['反应物', '生成物', '溶剂'], n: '二氧化锰改变化学反应速率而本身的质量和化学性质反应前后不变，是催化剂，不写入方程式的反应物一侧。' },
    { q: '在反应 2H₂O₂ —MnO₂→ 2H₂O + O₂↑ 中，反应前后一定不变的是', a: '原子的种类和数目', w: ['分子的种类', '分子的数目', '物质的种类'], n: '化学变化的实质是分子分成原子、原子重新组合，原子种类和数目都不变，这是质量守恒的微观原因。' },
    { q: '文字示意：黑球代表 N、白球代表 H，反应为 2NH₃ → N₂H₄ + H₂。该反应中分子种类', a: '发生了改变', w: ['完全没有改变', '只是数目改变', '无法判断'], n: '反应物是 NH₃ 分子，生成物是 N₂H₄ 与 H₂ 分子，分子种类变了；原子种类和数目仍不变。' },
    { q: '文字示意：3H₂ + N₂ → 2NH₃ 中，参加反应的氢分子与氮分子个数比为', a: '3∶1', w: ['1∶3', '2∶1', '1∶1'], n: '化学方程式中化学式前面的系数之比就是粒子个数比，氢气前是 3、氮气前是 1，故为 3∶1。' },
    { q: '对反应「2H₂O₂ → 2H₂O + O₂↑」的判断正确的是', a: '属于分解反应', w: ['属于化合反应', '属于置换反应', '属于复分解反应'], n: '一种反应物生成两种生成物，符合「一变多」，是分解反应；催化剂不改变反应类型。' },
    { q: '关于催化剂，下列说法正确的是', a: '反应前后质量和化学性质不变', w: ['反应前后物理性质也一定不变', '反应后质量一定减小', '只加快反应，不能减慢反应'], n: '催化剂只要求质量和化学性质反应前后不变；颗粒大小等物理性质可能改变，且催化剂也可以减慢反应。' }
  ];
  var genReactionMicro = mkBank('eq.reactionmicro', '微观反应示意图与催化剂', BANK_REACTIONMICRO,
    '微观示意题只数三样：分子种类看物质种类是否变，原子种类与数目永远不变，系数比就是粒子个数比；催化剂只改速率，质量和化学性质不变。',
    ['微观反应示意图', '第五单元', '催化剂与质量守恒']);

  var BANK_PLAN = [
    { q: '鉴别水和酒精，不能达到目的的方法是', a: '观察颜色', w: ['闻气味', '分别点燃', '测密度'], n: '水和酒精都是无色液体，看颜色无法区分；酒精有特殊气味、能燃烧且密度比水小，其余方法都可行。' },
    { q: '鉴别一氧化碳和甲烷，点燃后各罩一个干冷烧杯，能区分的依据是', a: '甲烷燃烧生成水，烧杯内壁出现水雾', w: ['一氧化碳燃烧生成水', '甲烷燃烧不生成水', '两种火焰颜色完全不同'], n: '甲烷含氢元素，燃烧生成水；一氧化碳燃烧只生成二氧化碳，干冷烧杯内壁无水雾，现象不同可鉴别。' },
    { q: '除去氧化铜粉末中混有的少量木炭粉，可采用的方法是', a: '在空气中充分灼烧', w: ['隔绝空气加强热', '加稀盐酸后过滤', '加水溶解后过滤'], n: '木炭在空气中燃烧生成二氧化碳逸出，氧化铜不反应；隔绝空气加强热会使碳还原氧化铜，盐酸会把氧化铜一起溶掉。' },
    { q: '用加热高锰酸钾的方法除去二氧化锰中混有的高锰酸钾，结果是', a: '不可行，会生成锰酸钾引入新杂质', w: ['可行，高锰酸钾受热只剩二氧化锰', '可行，高锰酸钾受热会挥发', '可行，高锰酸钾不参加反应'], n: '2KMnO₄ 加热生成 K₂MnO₄、MnO₂ 和 O₂，新生成的锰酸钾仍是固体杂质，除杂原则是不能引入新杂质。' },
    { q: '鉴别硬水和软水，可行的方法是', a: '加肥皂水振荡，观察泡沫和浮渣', w: ['观察颜色', '闻气味', '测量温度'], n: '泡沫多、浮渣少的是软水，泡沫少、浮渣多的是硬水；硬软水都是无色无味，颜色气味无法区分。' },
    { q: '检验一瓶气体是不是二氧化碳，正确的操作是', a: '通入澄清石灰水，观察是否变浑浊', w: ['伸入燃着的木条', '观察气体颜色', '闻气味'], n: '使燃着木条熄灭的气体也可能是氮气，只有使澄清石灰水变浑浊才是二氧化碳的特征反应。' },
    { q: '除去二氧化碳中混有的少量一氧化碳，正确方法是', a: '通过灼热的氧化铜', w: ['点燃混合气体', '通过澄清石灰水', '通过氢氧化钠溶液'], n: '一氧化碳还原灼热氧化铜生成二氧化碳；二氧化碳不支持燃烧无法点燃，石灰水和氢氧化钠都会把二氧化碳一并除掉。' }
  ];
  var genPlan = mkBank('ab.plan', '实验方案能否达到目的', BANK_PLAN,
    '判断方案只看两条：现象是否不同（鉴别）、是否只除掉杂质且不引入新杂质（除杂）；除杂时主要物质不能被消耗。',
    ['实验方案评价', '第十单元', '鉴别与除杂']);

  var BANK_EXPERFIG = [
    { q: '蜡烛熄灭后产生的白烟能被点燃并使蜡烛复燃，这说明', a: '白烟是石蜡蒸气凝结成的石蜡小颗粒，具有可燃性', w: ['燃烧生成了可燃的新气体', '白烟是二氧化碳', '白烟是水蒸气'], n: '白烟是石蜡蒸气遇冷凝结的石蜡固体小颗粒，仍是石蜡，所以能被点燃；它不是燃烧产物二氧化碳或水。' },
    { q: '在敞口天平上用稀盐酸和碳酸钠反应，反应后指针右偏，正确解释是', a: '生成的二氧化碳逸散到空气中，反应仍遵守质量守恒定律', w: ['该反应不遵守质量守恒定律', '反应后原子总数减少了', '只是天平出现了故障'], n: '质量守恒指参加反应的各物质质量总和等于生成物质量总和；敞口装置中气体逸出，称到的剩余质量减小，并不违背定律。' },
    { q: '简易净水器过滤后得到澄清透明的水，这说明', a: '只能除去不溶性杂质，不能说明已除去可溶性杂质', w: ['得到的水是纯净物', '所有杂质都被除去了', '水已经消毒可以直接饮用'], n: '过滤、吸附只能除去不溶性杂质和部分色素异味，可溶性杂质及微生物仍在，澄清不等于纯净，也不能直接饮用。' },
    { q: '铜片上的白磷燃烧而热水中的白磷不燃烧，对比说明燃烧需要', a: '与氧气（或空气）接触', w: ['温度达到着火点', '有可燃物', '产生白烟'], n: '两处白磷都是可燃物、温度都达到着火点，唯一差别是热水中的白磷被水隔绝了氧气，说明燃烧需要接触氧气。' },
    { q: '测定空气中氧气含量时，红磷熄灭后未冷却到室温就打开弹簧夹，测量结果会', a: '偏小', w: ['偏大', '不受影响', '无法判断'], n: '瓶内气体温度高、压强较大，进入集气瓶的水偏少，测得的氧气体积分数偏小；必须冷却到室温再打开。' },
    { q: '过滤后发现滤液仍然浑浊，可能的原因是', a: '液面高于滤纸边缘', w: ['漏斗下端紧靠烧杯内壁', '玻璃棒下端靠在三层滤纸处', '滤纸边缘低于漏斗边缘'], n: '液面高于滤纸边缘会使液体从滤纸与漏斗的缝隙流下，未经滤纸过滤；其余三项都是规范操作。' }
  ];
  var genExperFig = mkBank('intro.experfig', '四图实验说法判断', BANK_EXPERFIG,
    '四个经典实验的判据：白烟是石蜡小颗粒；敞口装置逸气不等于不守恒；净水澄清不等于纯净；白磷对比说明燃烧需要氧气。',
    ['经典实验判断', '第一单元', '实验现象与结论']);

  var BANK_DIFFUSION = [
    { q: '长玻璃管两端同时塞入蘸浓氨水和浓盐酸的棉花，白烟出现的位置靠近', a: '浓盐酸一端', w: ['浓氨水一端', '玻璃管正中间', '无法判断'], n: '氨气的相对分子质量 17 小于氯化氢的 36.5，氨分子运动更快、扩散得更远，相遇处靠近浓盐酸一端，生成氯化铵白烟。' },
    { q: '浓氨水与浓盐酸靠近时产生的白烟，主要成分是', a: '氯化铵', w: ['氯化钠', '氨水小液滴', '盐酸小液滴'], n: '氨气与氯化氢气体相遇反应生成氯化铵固体小颗粒：NH₃ + HCl = NH₄Cl，固体小颗粒形成白烟。' },
    { q: '试管中滴入浓氨水后，管口附近的酚酞溶液变红，原因是', a: '氨分子运动到酚酞中，氨水显碱性', w: ['酚酞溶液本身会变红', '氨分子停止不动', '空气使酚酞变红'], n: '氨分子不断运动扩散到酚酞溶液中，与水形成氨水显碱性，使酚酞变红，这是分子运动的证据。' },
    { q: '向试管中加入浓氨水，不考虑水时，液面上方的气体微粒主要有', a: '氮气分子、氧气分子和氨分子', w: ['只有氨分子', '氢气分子和氧气分子', '二氧化碳分子和水分子'], n: '试管液面上方原有空气（主要是氮气和氧气），又混入挥发出的氨分子；题目已说明不考虑水，故选氮气、氧气、氨分子。' },
    { q: '把一滴红墨水滴入清水中，整杯水逐渐变红，这说明', a: '分子在不断运动', w: ['分子之间有间隔', '分子可以再分', '分子的质量很小'], n: '红墨水分子自主扩散到水中，是分子不断运动的宏观表现；该现象不能说明分子可再分。' },
    { q: '湿衣服在阳光下比在阴凉处干得快，从微观角度说明', a: '温度越高，分子运动速率越快', w: ['温度越高，分子体积越小', '阳光把水分解了', '水分子停止运动后蒸发'], n: '温度升高使水分子运动加快，逸出液面的分子更多，蒸发加快；分子大小和种类都没有改变。' }
  ];
  var genDiffusion = mkBank('air.diffusion', '分子运动与白烟位置', BANK_DIFFUSION,
    '扩散快慢看相对分子质量：Mr 小的运动快，NH₃（17）比 HCl（36.5）快，白烟偏向 HCl 一侧；酚酞遇碱性氨水变红。',
    ['分子运动', '第二单元', '扩散现象']);

  var BANK_EQTABLE = [
    { q: '电解水探究记录：甲 0.4% NaOH、10V，收集 10mL 氢气和 5mL 氧气用 3.0min；乙 0.8%、10V 用 2.6min；丙 1.6%、10V 用 2.0min。比较甲乙丙可得结论', a: '其他条件相同时，NaOH 浓度越大电解速率越快', w: ['电压越大电解速率越快', '浓度越高速率越慢', '浓度对速率没有影响'], n: '甲乙丙的电压、收集气体体积都相同，只有 NaOH 浓度不同，用时依次缩短，说明浓度越大反应越快。' },
    { q: '要探究电压对电解速率的影响，丁实验应与哪一组只改变电压', a: '与乙组对比，用 0.8% NaOH、12V，收集 10mL 氢气和 5mL 氧气', w: ['与甲组对比，用 0.4% NaOH、10V', '与丙组对比，用 1.6% NaOH、10V', '与乙组对比，仍用 0.8% NaOH、10V'], n: '控制变量法只允许改变要研究的电压，浓度和收集气体体积必须与乙组相同，所以取 0.8%、12V。' },
    { q: '电解水实验中，正极气体与负极气体的体积比约为', a: '1∶2', w: ['2∶1', '1∶1', '1∶8'], n: '正极产生氧气、负极产生氢气，方程式 2H₂O 通电 2H₂↑+O₂↑ 表明氢气与氧气体积比为 2∶1，故正极∶负极 = 1∶2。' },
    { q: '电解水的化学方程式，书写完全正确的是', a: '2H₂O 通电 2H₂↑+O₂↑', w: ['H₂O → H₂ + O₂', '2H₂O → 2H₂ + O₂（无通电条件和气体符号）', '2H₂ + O₂ 点燃 2H₂O'], n: '方程式要配平、注明「通电」条件并给气体标 ↑；最后一个选项是氢气燃烧，方向相反。' },
    { q: '电解水时向水中加入少量氢氧化钠，其目的是', a: '增强水的导电性', w: ['作催化剂', '增加生成氢气的质量', '使水分解出氮气'], n: '纯水导电性很弱，加入氢氧化钠提供自由移动的离子以加快电解；它不是催化剂，也不改变生成气体的种类。' },
    { q: '乙组与甲组电压相同而收集相同体积气体用时更短，这说明', a: '0.8% 组的电解速率比 0.4% 组快', w: ['乙组电压一定更高', '乙组温度一定更高', '乙组生成的气体种类不同'], n: '甲乙唯一差别是 NaOH 浓度（0.8% 对 0.4%），2.6min 小于 3.0min，说明浓度较大的一组电解更快。' }
  ];
  var genEqTable = mkBank('eq.table', '控制变量实验表格补全', BANK_EQTABLE,
    '控制变量法：研究谁就只改谁，其余条件照抄对照组。电解水结论是「浓度越高速率越快」，气体体积比永远是氢二氧一。',
    ['控制变量法', '第五单元', '电解水表格分析']);

  var BANK_CO2SETUP = [
    { q: '加热碳酸氢钠制二氧化碳（方案Ⅰ）与加热碳酸氢铵（方案Ⅱ）相比，方案Ⅰ的优点是', a: '只放出二氧化碳和水蒸气，气体更纯', w: ['完全不需要加热', '反应速率一定更快', '能生成更多种类的气体'], n: '碳酸氢铵受热还会放出氨气，使二氧化碳不纯；碳酸氢钠受热只生成碳酸钠、水和二氧化碳，气体更纯。' },
    { q: '把二氧化碳通入紫色石蕊溶液，溶液变红，加热后又变紫，说明', a: '二氧化碳与水生成碳酸，碳酸不稳定易分解', w: ['二氧化碳本身具有酸性', '石蕊遇二氧化碳直接变色且不可逆', '反应生成了盐酸'], n: 'CO₂ + H₂O = H₂CO₃，碳酸显酸性使石蕊变红；碳酸不稳定，受热分解，溶液又恢复紫色。' },
    { q: '把干燥的二氧化碳通入干燥的紫色石蕊试纸，试纸不变色，这说明', a: '干燥的二氧化碳不能使石蕊变色，变色需要水参与', w: ['二氧化碳不是酸性氧化物', '石蕊试纸已经失效', '二氧化碳与水不发生反应'], n: '二氧化碳本身不显酸性，必须与水反应生成碳酸后才使石蕊变红；该对比实验说明水是变色条件之一。' },
    { q: '向放有阶梯蜡烛的烧杯中倾倒二氧化碳，下层蜡烛先熄灭，说明二氧化碳', a: '密度比空气大且不能燃烧、不支持燃烧', w: ['密度比空气小', '能燃烧但不能支持燃烧', '密度大且能支持燃烧'], n: '下层先熄灭说明二氧化碳沉到下方，即密度比空气大；蜡烛熄灭说明它本身不燃烧也不支持燃烧。' },
    { q: '用排水量气装置测二氧化碳体积时，量筒的 c 端接集气瓶的 b 端，目的是', a: '让水从长管排出，排出水的体积即气体体积', w: ['让气体直接排入量筒', '加快二氧化碳在水中的溶解', '防止空气进入集气瓶'], n: '气体从短管进入集气瓶，把水从长管压入量筒，排出水的体积等于通入气体的体积；连接方向接反会把气体直接排走。' },
    { q: '实验室制取二氧化碳最常用的药品是', a: '大理石（或石灰石）与稀盐酸', w: ['碳酸钠粉末与稀盐酸', '大理石与稀硫酸', '碳酸钙与浓盐酸'], n: '碳酸钠反应太快不便收集；稀硫酸生成微溶硫酸钙覆盖在大理石表面使反应停止；浓盐酸挥发出的氯化氢会混入气体。' },
    { q: '检验集气瓶中二氧化碳是否已经收集满的方法是', a: '把燃着的木条放在瓶口，木条熄灭说明已满', w: ['把燃着的木条伸入瓶底', '向瓶内倒入澄清石灰水', '用手扇闻气体气味'], n: '验满必须在瓶口操作；伸入瓶内是检验气体性质，石灰水变浑浊是检验二氧化碳而不是验满。' }
  ];
  var genCo2Setup = mkBank('carbon.co2setup', '二氧化碳制取与性质综合', BANK_CO2SETUP,
    '制 CO₂ 用大理石加稀盐酸；NH₄HCO₃ 受热会混氨气；CO₂ 要遇水成碳酸才使石蕊变红；下层蜡烛先灭说明密度大且不燃烧不支持燃烧。',
    ['二氧化碳制取与性质', '第六单元', '实验综合']);

  var BANK_ELECTRODESIGN = [
    { q: '下列事实中，能证明水是由氢、氧两种元素组成的是', a: '电解水生成氢气和氧气', w: ['蒸馏得到蒸馏水', '把水煮沸', '过滤河水除去泥沙'], n: '化学反应前后元素种类不变，电解水生成含氢元素的氢气和含氧元素的氧气，说明水由氢、氧元素组成；蒸馏煮沸都是物理变化。' },
    { q: '氢气在氧气中燃烧只生成水，这一事实说明', a: '水由氢元素和氧元素组成', w: ['水由氢气和氧气组成', '水中含有氢分子和氧分子', '氢气中含有氧元素'], n: '水是纯净物，由氢、氧两种元素组成，不再含有氢气或氧气分子；反应物氢气提供氢元素，氧气提供氧元素。' },
    { q: '电解水时，与电源负极相连的电极产生的气体是', a: '氢气', w: ['氧气', '二氧化碳', '氮气'], n: '口诀「正氧负氢」：负极产生能燃烧的氢气，正极产生能使带火星木条复燃的氧气。' },
    { q: '电解水实验中，正极气体与负极气体的体积比（正极在前）为', a: '1∶2', w: ['2∶1', '1∶1', '8∶1'], n: '由方程式 2H₂O 通电 2H₂↑+O₂↑ 可知氢气与氧气体积比为 2∶1；正极是氧气、负极是氢气，故正极∶负极 = 1∶2。' },
    { q: '电解水实验中常向水中加入少量硫酸钠或氢氧化钠，目的是', a: '增强水的导电性', w: ['作催化剂', '增加水的质量', '改变生成气体的种类'], n: '纯水几乎不导电，加入少量可溶性电解质可提供自由移动的离子，加快电解；生成气体仍是氢气和氧气。' },
    { q: '电解水这一变化属于', a: '分解反应', w: ['化合反应', '置换反应', '物理变化'], n: '水一种物质生成氢气、氧气两种新物质，是「一变多」的分解反应，同时是化学变化而不是物理变化。' },
    { q: '蒸馏和煮沸都不能用来证明水的组成，主要原因是', a: '它们都是物理变化，没有生成新物质', w: ['水中不含氢元素', '必须加入催化剂才能证明', '蒸馏会生成氧气'], n: '要通过生成物推断反应物的元素组成，必须依靠化学变化；蒸馏、煮沸只改变状态，没有新物质生成。' }
  ];
  var genElectroDesign = mkBank('water.electrodesign', '电解水实验与组成探究', BANK_ELECTRODESIGN,
    '证明水的组成靠化学变化：电解水或氢气燃烧。正极氧气、负极氢气，氢二氧一；加 NaOH 只为增强导电性。',
    ['水的组成', '第四单元', '电解水实验']);

  var BANK_DETERIORATION = [
    { q: '过氧化钙（CaO₂）与水反应生成氢氧化钙和氧气，方程式书写正确的是', a: '2CaO₂+2H₂O=2Ca(OH)₂+O₂↑', w: ['CaO₂+H₂O=Ca(OH)₂+O₂↑', 'CaO₂+2H₂O=Ca(OH)₂+H₂↑', '2CaO₂+H₂O=2CaO+O₂↑'], n: '按氧原子守恒配平：2CaO₂+2H₂O=2Ca(OH)₂+O₂↑；生成的是氧气而不是氢气，也不能留下氧化钙。' },
    { q: '探究过氧化钙变质产物时，假设「氧气和氧化钙」不成立，理由是', a: '氧化钙会继续与水反应生成氢氧化钙', w: ['氧气会立即消失在空气中', '氧化钙不溶于水', '氧化钙不能与水反应'], n: 'CaO₂ 遇水先生成氢氧化钙和氧气，即使有氧化钙生成，它也会立即与水反应生成氢氧化钙，故不可能以氧化钙留在样品中。' },
    { q: '向过氧化钙样品中加水，伸入带火星的木条后木条复燃，说明', a: '样品与水反应能产生氧气', w: ['样品中含有二氧化碳', '生成的气体是氢气', '样品已经完全变质'], n: '氧气能使带火星木条复燃，这是氧气的特征检验；若完全变成碳酸钙，加水就不会再放出氧气。' },
    { q: '向加水后的上层清液中滴加酚酞，溶液变红，说明清液中含有', a: '氢氧化钙', w: ['碳酸钙', '稀盐酸', '氧气'], n: '酚酞遇碱变红，反应生成的氢氧化钙微溶于水且显碱性；碳酸钙难溶，不能使酚酞变红。' },
    { q: '过氧化钙敞口放置在空气中完全变质后，最终主要成分是', a: '碳酸钙', w: ['氢氧化钙', '氧化钙', '氯化钙'], n: 'CaO₂ 先与水生成 Ca(OH)₂，Ca(OH)₂ 再吸收空气中的 CO₂ 生成难溶的 CaCO₃，完全变质后主要是碳酸钙。' },
    { q: '向变质样品中加酸，传感器测得二氧化碳体积分数先升高后保持不变，说明', a: '样品中含碳酸盐，反应结束后不再产生气体', w: ['样品中只有氢氧化钙', '反应始终没有结束', '生成的气体一定是氧气'], n: '二氧化碳体积分数上升说明碳酸盐与酸反应放出 CO₂，之后出现平台说明反应物已耗尽、反应停止。' }
  ];
  var genDeterioration = mkBank('life.deterioration', '变质探究与图像判断', BANK_DETERIORATION,
    '变质链：CaO₂ 遇水生成 Ca(OH)₂ 和 O₂，Ca(OH)₂ 再吸收 CO₂ 变成 CaCO₃；平台说明反应结束，酚酞变红说明有碱。',
    ['变质探究', '第十一单元', '图像与检验']);

  /* ============================================================
     12 月月考失分题型补漏（2026-12-22）
     依据：docs/化学月考失分分析-2026-12-22.md 第四、五节。
     新增 10 类：eqwrite / tablerange / multicurve / flowchart / pressurecurve /
     tgacurve / inspectdesign / ioncount / colorclass / opname。
     ============================================================ */

  /* ---- 化学方程式默写（type:'eq'：化学式+配平 / 条件 / ↑↓ 分开检查）---- */
  var EQ_WRITE = [
    { q: '实验室用大理石（或石灰石）与稀盐酸制取二氧化碳', a: 'CaCO₃+2HCl=CaCl₂+H₂O+CO₂↑', mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分', n: '反应物没有气体、生成物有 CO₂ 气体 → 要标 ↑。' },
    { q: '二氧化碳通入澄清石灰水（检验 CO₂）', a: 'CO₂+Ca(OH)₂=CaCO₃↓+H₂O', mark: '↓', pts: '化学式全对 0.5 分，配平 0.5 分，↓ 0.5 分', n: '石灰水中生成难溶的 CaCO₃ → 标 ↓。' },
    { q: '用氢氧化钠溶液吸收（捕捉）二氧化碳', a: '2NaOH+CO₂=Na₂CO₃+H₂O', pts: '化学式全对 0.5 分，配平 0.5 分', n: 'NaOH 前的系数是 2，别忘配平。' },
    { q: '氢氧化钙溶液与碳酸钠溶液反应（制烧碱）', a: 'Ca(OH)₂+Na₂CO₃=CaCO₃↓+2NaOH', mark: '↓', pts: '化学式全对 0.5 分，配平 0.5 分，↓ 0.5 分' },
    { q: '实验室用锌粒与稀硫酸制取氢气', a: 'Zn+H₂SO₄=ZnSO₄+H₂↑', mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分' },
    { q: '高温下水蒸气与锌反应生成氧化锌和氢气（海水制氢）', a: 'Zn+H₂O=ZnO+H₂（高温）', conds: [['高温']], pts: '化学式全对 0.5 分，条件 0.5 分', n: '信息型方程式：从文字找反应物 Zn、H₂O 和生成物 ZnO、H₂，条件「高温」；水蒸气是气态反应物，H₂ 不标 ↑。' },
    { q: '一氧化碳在高温下还原氧化铁（炼铁原理）', a: '3CO+Fe₂O₃=2Fe+3CO₂（高温）', conds: [['高温']], pts: '化学式全对 1 分，条件 0.5 分，配平 0.5 分', n: 'CO 前配 3：C 守恒 → 3CO₂，Fe 守恒 → 2Fe。' },
    { q: '二氧化碳与氢气在催化剂、高温高压条件下生成一氧化碳和水', a: 'CO₂+H₂=CO+H₂O（催化剂、高温高压）', conds: [['催化'], ['高温']], pts: '化学式全对 0.5 分，条件 0.5 分', n: '信息型方程式：CO₂ 得氧变 CO，H₂ 夺氧变 H₂O，系数都是 1；催化剂与高温高压都要写在等号上。' },
    { q: '高温煅烧碳酸钙（工业制生石灰）', a: 'CaCO₃=CaO+CO₂↑（高温）', conds: [['高温']], mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分' },
    { q: '氧化钙与水反应（生石灰变熟石灰）', a: 'CaO+H₂O=Ca(OH)₂', pts: '化学式全对 0.5 分，配平 0.5 分' },
    { q: '过氧化氢在二氧化锰催化下分解制氧气', a: '2H₂O₂=2H₂O+O₂↑（催化剂）', conds: [['催化', 'mno2', '二氧化锰']], mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分', n: 'MnO₂ 写在条件上，不写进反应物；H₂O₂ 前配 2。' },
    { q: '加热高锰酸钾制氧气', a: '2KMnO₄=K₂MnO₄+MnO₂+O₂↑（加热）', conds: [['加热', '△']], mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分', n: 'MnO₂ 是生成物，不能写进左边。' },
    { q: '水在通电条件下分解', a: '2H₂O=2H₂↑+O₂↑（通电）', conds: [['通电']], mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分' },
    { q: '铁与稀盐酸反应', a: 'Fe+2HCl=FeCl₂+H₂↑', mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分', n: '铁与酸反应生成 +2 价亚铁盐（FeCl₂），不是 FeCl₃。' },
    { q: '铁与硫酸铜溶液反应（湿法炼铜）', a: 'Fe+CuSO₄=FeSO₄+Cu', pts: '化学式全对 0.5 分，配平 0.5 分', n: '铁置换生成 FeSO₄（+2 价），不标 ↓。' },
    { q: '铜在空气中加热生成氧化铜', a: '2Cu+O₂=2CuO（加热）', conds: [['加热', '△']], pts: '化学式全对 0.5 分，配平 0.5 分，条件 0.5 分' },
    { q: '木炭在高温下还原氧化铜', a: 'C+2CuO=2Cu+CO₂↑（高温）', conds: [['高温']], mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分' },
    { q: '碳在氧气中充分燃烧', a: 'C+O₂=CO₂（点燃）', conds: [['点燃']], pts: '化学式全对 0.5 分，配平 0.5 分，条件 0.5 分' },
    { q: '碳酸氢钠与稀盐酸反应', a: 'NaHCO₃+HCl=NaCl+H₂O+CO₂↑', mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分' },
    { q: '加热碳酸氢钠固体', a: '2NaHCO₃=Na₂CO₃+H₂O+CO₂↑（加热）', conds: [['加热', '△']], mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分' },
    { q: '镁条在空气中燃烧', a: '2Mg+O₂=2MgO（点燃）', conds: [['点燃']], pts: '化学式全对 0.5 分，配平 0.5 分，条件 0.5 分' },
    { q: '红磷在空气中燃烧（测定空气中氧气含量）', a: '4P+5O₂=2P₂O₅（点燃）', conds: [['点燃']], pts: '化学式全对 0.5 分，配平 0.5 分，条件 0.5 分' },
    { q: '一氧化碳在氧气中燃烧', a: '2CO+O₂=2CO₂（点燃）', conds: [['点燃']], pts: '化学式全对 0.5 分，配平 0.5 分，条件 0.5 分' },
    { q: '一氧化碳在加热条件下还原氧化铜', a: 'CO+CuO=Cu+CO₂（加热）', conds: [['加热', '△']], pts: '化学式全对 0.5 分，配平 0.5 分，条件 0.5 分', n: '反应物 CO 是气体，生成物 CO₂ 不标 ↑。' },
    { q: '甲烷在空气中完全燃烧', a: 'CH₄+2O₂=CO₂+2H₂O（点燃）', conds: [['点燃']], pts: '化学式全对 0.5 分，配平 0.5 分，条件 0.5 分' },
    { q: '氢氧化钠溶液与硫酸铜溶液反应', a: '2NaOH+CuSO₄=Cu(OH)₂↓+Na₂SO₄', mark: '↓', pts: '化学式全对 0.5 分，配平 0.5 分，↓ 0.5 分' },
    { q: '碳酸钠溶液与稀盐酸反应', a: 'Na₂CO₃+2HCl=2NaCl+H₂O+CO₂↑', mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分' },
    { q: '用稀盐酸除去铁锈（氧化铁与盐酸反应）', a: 'Fe₂O₃+6HCl=2FeCl₃+3H₂O', pts: '化学式全对 0.5 分，配平 0.5 分', n: 'Fe₂O₃ 与酸反应生成 +3 价铁（FeCl₃），不是 FeCl₂，也不生成氢气。' },
    { q: '二氧化碳通入紫色石蕊试液变红（与水反应）', a: 'CO₂+H₂O=H₂CO₃', pts: '化学式全对 0.5 分，配平 0.5 分' },
    { q: '铝与稀盐酸反应', a: '2Al+6HCl=2AlCl₃+3H₂↑', mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分', n: '铝显 +3 价，生成 AlCl₃；配平后 HCl 前是 6、H₂ 前是 3。' },
    { q: '氯酸钾在二氧化锰催化并加热的条件下分解制氧气', a: '2KClO₃=2KCl+3O₂↑（催化剂、加热）', conds: [['催化', 'mno2', '二氧化锰'], ['加热', '△']], mark: '↑', pts: '化学式全对 0.5 分，配平 0.5 分，↑ 0.5 分', n: 'KClO₃ 前配 2，生成 KCl 和 O₂；MnO₂ 作催化剂、加热都要写在等号上。' },
    { q: '氢氧化铜与稀盐酸反应', a: 'Cu(OH)₂+2HCl=CuCl₂+2H₂O', pts: '化学式全对 0.5 分，配平 0.5 分', n: '碱与酸反应生成盐和水：Cu(OH)₂+2HCl=CuCl₂+2H₂O，不标 ↓（反应物是沉淀，生成物可溶）。' }
  ];
  function genEqWrite(r) {
    var it = pick(r, EQ_WRITE);
    return {
      id: 'eq.eqwrite', kind: 'eqwrite', title: '化学方程式默写',
      prompt: '写出「' + it.q + '」的化学方程式（化学式、配平、条件、↑↓ 都要写全）：',
      fields: [ef(it.a, '化学方程式', { conds: it.conds || [], mark: it.mark || '' })],
      tip: '书写四关：① 化学式正确（右下角数字、括号）② 配平（只改系数，不改下标）③ 条件（点燃 / 高温 / 通电 / 催化剂 / 加热△）④ ↑↓：反应物没有气体、生成气体才标 ↑；溶液中生成沉淀才标 ↓。',
      explain: ['正确写法：' + it.a + '（' + it.pts + '）', it.n || '写完后逐项自查：化学式 → 配平 → 条件 → ↑↓。'],
      kp: ['化学方程式书写', '第五单元', '输出型基本功']
    };
  }

  /* ---- 控制变量数据表：研究因素 + t 取值范围 ---- */
  var TABLE_RANGE = [
    { q: '用 70 mL 盐酸与大理石反应制取 CO₂，连续收集每瓶 CO₂ 所用时间（单位：s）：实验1：10%、小颗粒 → 8；实验2：10%、块状 → 11；实验3：7.5%、小颗粒 → 10；实验4：7.5%、块状 → t；实验5：5%、小颗粒 → 14；实验6：5%、块状 → 20。',
      factors: ['盐酸浓度、大理石形状（反应物接触面积）', ['只有盐酸浓度', '只有大理石形状', '大理石颜色和盐酸体积']],
      lo: 11, hi: 14,
      n: '同形状（块状）看浓度：7.5% 比 10% 稀 → t > 11；同形状块状：7.5% 比 5% 浓 → t < 20；再与 5% 小颗粒（14）比：7.5% 块状应快于 5% 小颗粒 → t < 14。取最紧的上下界：11 < t < 14。' },
    { q: '探究过氧化氢分解速率，每次取 30 mL 过氧化氢溶液，收集 100 mL 氧气所用时间（单位：s）：实验A：5%、无催化剂 → 200；实验B：5%、MnO₂ → 40；实验C：10%、无催化剂 → 100；实验D：10%、MnO₂ → t；实验E：15%、MnO₂ → 28。',
      factors: ['过氧化氢溶液的浓度、是否加入催化剂', ['只有过氧化氢溶液的浓度', '只有是否加入催化剂', '过氧化氢溶液的质量']],
      lo: 28, hi: 40,
      n: '同为 MnO₂：10% 比 15%（28 s）稀 → t > 28；同为 MnO₂：10% 比 5%（40 s）浓 → t < 40。故 28 < t < 40。' },
    { q: '探究锌与稀硫酸反应速率，每次取 10 mL 稀硫酸与足量锌，收集 10 mL 氢气所用时间（单位：s）：实验1：10%、锌粒 → 20；实验2：10%、锌片 → 35；实验3：5%、锌粒 → 45；实验4：5%、锌片 → t；实验5：7.5%、锌片 → 50；实验6：2.5%、锌片 → 110。',
      factors: ['稀硫酸浓度、锌的形状（反应物接触面积）', ['只有稀硫酸浓度', '只有锌的形状', '锌的质量和稀硫酸的体积']],
      lo: 50, hi: 110,
      n: '同为锌片：5% 比 7.5%（50 s）稀 → t > 50；同为锌片：5% 比 2.5%（110 s）浓 → t < 110。故 50 < t < 110。' },
    { q: '探究温度、石灰石颗粒大小对反应快慢的影响，每次取足量石灰石与 50 mL 同浓度稀盐酸，收集 50 mL CO₂ 所用时间（单位：s）：实验1：20℃、块状 → 60；实验2：20℃、粉末 → 25；实验3：40℃、块状 → 30；实验4：40℃、粉末 → t；实验5：60℃、粉末 → 10。',
      factors: ['温度、石灰石的颗粒大小（接触面积）', ['只有温度', '只有石灰石的颗粒大小', '稀盐酸的浓度']],
      lo: 10, hi: 25,
      n: '同为粉末：40℃ 比 60℃（10 s）慢 → t > 10；同为粉末：40℃ 比 20℃（25 s）快 → t < 25。故 10 < t < 25。' },
    { q: '探究温度、锌的颗粒大小对锌与稀硫酸反应速率的影响，每次取 10 mL 同浓度稀硫酸与足量锌，收集 10 mL 氢气所用时间（单位：s）：实验1：20℃、锌粒 → 40；实验2：20℃、锌粉 → 18；实验3：40℃、锌粒 → 22；实验4：40℃、锌粉 → t；实验5：60℃、锌粉 → 8。',
      factors: ['温度、锌的颗粒大小（反应物接触面积）', ['只有温度', '只有锌的颗粒大小', '稀硫酸的浓度']],
      lo: 8, hi: 18,
      n: '同为锌粉：40℃ 比 60℃（8 s）慢 → t > 8；同为锌粉：40℃ 比 20℃（18 s）快 → t < 18。故 8 < t < 18。' },
    { q: '探究不同催化剂对过氧化氢分解速率的影响，每次取 10 mL 5% 过氧化氢溶液，收集 20 mL 氧气所用时间（单位：s）：实验1：不加催化剂 → 180；实验2：加 MnO₂ → 15；实验3：加 CuO → t；实验4：加 FeCl₃ → 20。',
      factors: ['催化剂的种类（用哪种催化剂）', ['过氧化氢溶液的浓度', '反应温度', '过氧化氢溶液的体积']],
      lo: 15, hi: 20,
      n: '同为催化剂：CuO 比 MnO₂（15 s）慢 → t > 15；CuO 比 FeCl₃（20 s）快 → t < 20。故 15 < t < 20。' }
  ];
  function genTableRange(r) {
    var it = pick(r, TABLE_RANGE);
    return {
      id: 'eq.tablerange', kind: 'tablerange', title: '控制变量实验表格与取值范围',
      prompt: it.q,
      fields: [
        cf(r, it.factors[0], it.factors[1], '研究的影响因素'),
        nf(it.lo, 't 应大于', 's', 0.01),
        nf(it.hi, 't 应小于', 's', 0.01)
      ],
      tip: '控制变量：研究谁就只改谁，其余条件相同。求 t 的范围用「同形状比浓度、同浓度比形状」找相邻实验上下夹逼，不要拿表里最大最小值瞎猜。',
      explain: ['影响因素：' + it.factors[0] + '。', it.n],
      kp: ['控制变量法', '实验数据分析', '取值范围']
    };
  }

  /* ---- 多曲线对比结论 ---- */
  var MULTICURVE = [
    { q: '相同质量的锌粒与一定量水蒸气反应，生成 H₂ 的质量随「锌和水的质量比」变化的三条曲线分别对应反应 1 小时、2 小时、3 小时：同一质量比下，3 小时曲线最高，1 小时曲线最低。下列结论正确的是',
      a: '锌和水的质量比一定时，反应时间越长，生成 H₂ 的质量越高', w: ['反应时间越长，生成 H₂ 的质量越低', '生成 H₂ 的质量与锌和水的质量比无关', '相同时间内，锌和水的质量比越大，生成 H₂ 的质量越高'],
      n: '先控制变量：同一条竖直线上质量比相同，曲线越高对应时间越长 → 时间越长 H₂ 越多；同一时间内曲线随质量比增大而下降，所以「质量比越大 H₂ 越多」错。' },
    { q: '等质量的镁、锌分别与足量同浓度稀盐酸反应，生成 H₂ 质量随时间变化的曲线：镁的曲线更陡、平台更高。下列判断正确的是',
      a: '镁比锌活泼，且等质量时镁产生的 H₂ 多', w: ['锌比镁活泼，且等质量时锌产生的 H₂ 多', '镁、锌产生 H₂ 的质量一样多', '镁比锌活泼，但等质量时镁产生的 H₂ 少'],
      n: '曲线越陡反应越快 → 镁更活泼；平台越高生成 H₂ 越多 → 等质量时镁产生的 H₂ 多（相对原子质量 Mg 24＜Zn 65，都显 +2 价）。' },
    { q: '两份相同的过氧化氢溶液中，一份加入少量 MnO₂，另一份不加。生成 O₂ 质量随时间变化的曲线：加 MnO₂ 的曲线先变陡、先到平台，两条曲线最终平台一样高。下列结论正确的是',
      a: 'MnO₂ 加快反应速率，但不改变生成 O₂ 的总量', w: ['MnO₂ 使生成 O₂ 的总量增多', 'MnO₂ 是反应物，反应后质量减少', '不加 MnO₂ 时过氧化氢不分解'],
      n: '催化剂「一变两不变」：只改速率；最终平台相同说明生成 O₂ 总量相同。' },
    { q: '加热一定质量的高锰酸钾固体，剩余固体质量随加热时间的变化曲线：开始一段时间不变，随后减小，最后保持恒定。下列判断正确的是',
      a: '曲线不再下降时，高锰酸钾已完全分解', w: ['曲线刚开始水平时高锰酸钾已分解完', '剩余固体是纯净的二氧化锰', '剩余固体中氧元素的质量分数比反应前大'],
      n: '固体减少的质量就是逸出 O₂ 的质量；曲线走平说明不再产生气体，即 KMnO₄ 已完全分解；剩余固体是 K₂MnO₄ 和 MnO₂ 的混合物。' },
    { q: '等质量的锌、铁分别与足量同浓度稀盐酸反应，生成 H₂ 质量随时间变化的曲线：锌的曲线更陡但平台较低，铁的曲线较平缓但平台较高。下列判断正确的是',
      a: '锌比铁活泼，但等质量时铁产生的 H₂ 多', w: ['铁比锌活泼，且等质量时铁产生的 H₂ 多', '锌、铁产生 H₂ 的质量一样多', '锌比铁活泼，且等质量时锌产生的 H₂ 多'],
      n: '斜率看活动性：锌更活泼、反应更快；平台看产量：Fe 的相对原子质量 56 小于 Zn 65，等质量时铁产生的 H₂ 更多。' },
    { q: '等质量的碳酸钙粉末和块状碳酸钙分别与足量同浓度稀盐酸反应，生成 CO₂ 质量随时间变化的曲线：粉末的曲线更陡、先到平台，两条曲线最终平台一样高。下列结论正确的是',
      a: '碳酸钙粉末比块状反应快，但等质量时产生 CO₂ 一样多', w: ['块状碳酸钙比粉末反应快', '粉末产生的 CO₂ 比块状多', '两条曲线最终平台高度不同'],
      n: '接触面积越大反应越快（粉末更陡）；等质量的同种物质完全反应，生成 CO₂ 的总量相同（平台一样高）。' },
    { q: '加热一定质量的氯酸钾和二氧化锰混合物，剩余固体质量随加热时间的变化曲线：先不变，随后减小，最后保持不变。下列判断正确的是',
      a: '曲线不再下降时，氯酸钾已完全分解', w: ['固体减少的质量等于生成 KCl 的质量', '曲线走平后剩余固体只有 KCl', '开始加热瞬间氯酸钾就立即分解'],
      n: '固体减少的质量是放出 O₂ 的质量；曲线走平说明不再产生气体，即 KClO₃ 已完全分解；剩余固体是 KCl 和催化剂 MnO₂ 的混合物。' }
  ];
  function genMultiCurve(r) {
    var it = pick(r, MULTICURVE);
    return {
      id: 'eq.multicurve', kind: 'multicurve', title: '多曲线对比结论',
      prompt: it.q + '（　）',
      fields: [cf(r, it.a, it.w)],
      tip: '读多条曲线：先找「斜率」（反应快慢 / 活动性），再看「平台高低」（产量多少），最后看「同一横坐标下谁高谁低」——先控制变量，再说结论，结论必须带条件。',
      explain: ['正确答案是「' + it.a + '」。', it.n],
      kp: ['曲线图像', '控制变量', '结论表述']
    };
  }

  /* ---- 压强传感器曲线（三颈烧瓶）---- */
  var PRESSURE_CURVE = [
    { q: '三颈烧瓶内充满 CO₂，a 注射器装澄清石灰水、b 注射器装稀盐酸。用压力传感器测得压强随时间变化：开始迅速减小，出现一段水平后突然迅速增大，最后趋于平缓（曲线 m→n→p→q）。',
      first: ['a（澄清石灰水）', ['b（稀盐酸）', 'a 和 b 同时加入', '无法判断']],
      eq: 'CO₂+Ca(OH)₂=CaCO₃↓+H₂O', eqMark: '↓',
      second: ['b（稀盐酸）', ['a（澄清石灰水）', '不需要再加试剂', '无法判断']],
      phen: ['白色固体溶解，溶液变澄清，产生气泡', ['只产生白色沉淀，溶液变浑浊', '溶液变红并放出大量热', '无明显现象']],
      n: '先加 a：CO₂ 被石灰水吸收生成 CaCO₃，气体减少 → 压强迅速减小；再加 b：稀盐酸与 CaCO₃ 反应重新放出 CO₂ → 压强迅速增大，同时白色固体溶解、产生气泡。' },
    { q: '三颈烧瓶内充满 CO₂，a 注射器装 NaOH 溶液、b 注射器装稀盐酸。先推入 a，压强迅速减小；一段时间后推入 b，压强又迅速增大。',
      first: ['a（NaOH 溶液）', ['b（稀盐酸）', 'a 和 b 同时加入', '无法判断']],
      eq: '2NaOH+CO₂=Na₂CO₃+H₂O', eqMark: '',
      second: ['b（稀盐酸）', ['a（NaOH 溶液）', '不需要再加试剂', '无法判断']],
      phen: ['有气泡产生，压强增大', ['产生白色沉淀，压强减小', '溶液变红，压强不变', '无明显现象']],
      n: '先加 NaOH：2NaOH+CO₂=Na₂CO₃+H₂O，CO₂ 被吸收 → 压强减小；再加稀盐酸：Na₂CO₃+2HCl=2NaCl+H₂O+CO₂↑，重新放出 CO₂ → 压强增大。' },
    { q: '三颈烧瓶内放少量 MnO₂，a 注射器装过氧化氢溶液。把 a 中液体推入后，压强传感器显示压强迅速增大，最后趋于平缓。',
      eq: '2H₂O₂=2H₂O+O₂↑（催化剂）', eqMark: '↑', eqConds: [['催化', 'mno2', '二氧化锰']],
      phen: ['有气泡产生，压强增大', ['产生白色沉淀，压强减小', '溶液变红，压强不变', '无明显现象']],
      flat: ['过氧化氢已完全分解', ['氧气又变回液体', '装置漏气', 'MnO₂ 已被消耗完']],
      n: 'MnO₂ 催化过氧化氢分解：2H₂O₂ → 2H₂O+O₂↑，瓶内气体增多 → 压强增大；曲线走平说明过氧化氢已完全分解。' },
    { q: '三颈烧瓶内放碳酸钙粉末，b 注射器装足量稀盐酸。把 b 中液体推入后，压强迅速增大，最后保持不变。',
      eq: 'CaCO₃+2HCl=CaCl₂+H₂O+CO₂↑', eqMark: '↑',
      phen: ['固体逐渐溶解，产生大量气泡', ['产生白色沉淀，压强减小', '溶液变红，压强不变', '无明显现象']],
      flat: ['碳酸钙已完全反应', ['稀盐酸已完全挥发', '生成的 CO₂ 又变回固体', '装置漏气']],
      n: 'CaCO₃+2HCl=CaCl₂+H₂O+CO₂↑：白色固体溶解、产生大量气泡，瓶内气体增多 → 压强增大；曲线走平说明碳酸钙已完全反应。' },
    { q: '三颈烧瓶内放少量白磷，用电热丝引燃后熄灭。压强传感器显示：引燃后压强先迅速增大，冷却后压强减小到低于初始值。',
      eq: '4P+5O₂=2P₂O₅（点燃）', eqMark: '', eqConds: [['点燃']],
      phen: ['产生大量白烟，放出热量', ['产生淡蓝色火焰，无固体生成', '产生蓝色沉淀', '无明显现象']], phenLabel: '引燃后观察到的现象',
      flat: ['氧气被消耗，且温度恢复到室温，气体减少、压强低于初始值', ['白磷燃烧生成了新的气体', '瓶内气体全部消失', '水倒吸入瓶内导致压强减小']], flatLabel: '冷却后压强低于初始值的原因',
      n: '4P+5O₂ —点燃→ 2P₂O₅：先升是燃烧放热使气体膨胀；后降是氧气被消耗、温度恢复室温，气体减少 → 压强低于初始值（红磷测氧原理）。' },
    { q: '三颈烧瓶内放碳酸氢钠粉末，b 注射器装足量稀盐酸。把稀盐酸推入后，压强迅速增大，最后保持不变。',
      eq: 'NaHCO₃+HCl=NaCl+H₂O+CO₂↑', eqMark: '↑',
      phen: ['固体逐渐溶解，产生大量气泡', ['产生白色沉淀，压强减小', '溶液变红，压强不变', '无明显现象']],
      flat: ['碳酸氢钠已完全反应', ['稀盐酸已完全挥发', '生成的 CO₂ 又变回固体', '装置漏气']],
      n: 'NaHCO₃+HCl=NaCl+H₂O+CO₂↑：固体溶解、产生大量气泡，瓶内气体增多 → 压强增大；曲线走平说明碳酸氢钠已完全反应。' }
  ];
  function genPressureCurve(r) {
    var it = pick(r, PRESSURE_CURVE);
    var fields = [];
    if (it.first) fields.push(cf(r, it.first[0], it.first[1], '先加入的注射器'));
    fields.push(ef(it.eq, it.eqLabel || '相关反应的化学方程式', { mark: it.eqMark || '', conds: it.eqConds || [] }));
    if (it.second) fields.push(cf(r, it.second[0], it.second[1], '随后加入的注射器'));
    fields.push(cf(r, it.phen[0], it.phen[1], it.phenLabel || '现象'));
    if (it.flat) fields.push(cf(r, it.flat[0], it.flat[1], it.flatLabel || '曲线走平的原因'));
    return {
      id: 'fuel.pressurecurve', kind: 'pressurecurve', title: '压强传感器曲线（三颈烧瓶）',
      prompt: it.q,
      fields: fields,
      tip: '压强曲线看方向：压强迅速减小 = 气体被吸收（CO₂ 与石灰水 / NaOH）；压强迅速增大 = 有气体生成（加酸放出 CO₂、过氧化氢分解）；曲线走平 = 反应物已耗尽。',
      explain: ['反应方程式：' + it.eq + '。', it.n],
      kp: ['压强传感器曲线', '二氧化碳性质', '实验分析']
    };
  }

  /* ---- 热重曲线（固体质量-温度）：Fe₂O₃ → Fe₃O₄ → FeO → Fe ---- */
  var TGA_MASSES = [48.0, 50.0, 40.0, 80.0, 32.0, 64.0];
  function genTgaCurve(r) {
    var m = pick(r, TGA_MASSES);
    var m34 = Math.round(m * 0.9667 * 10) / 10, mfeo = Math.round(m * 0.9 * 10) / 10, x = Math.round(m * 0.7 * 100) / 100;
    return {
      id: 'metal.tgacurve', kind: 'tgacurve', title: '热重曲线（固体质量-温度）',
      prompt: '用 CO 还原 ' + m.toFixed(1) + ' g Fe₂O₃，热分析仪测得固体质量随温度变化的曲线：约 450℃ 起固体质量由 ' + m.toFixed(1) + ' g 降至 ' + m34.toFixed(1) + ' g；约 600℃ 降至 ' + mfeo.toFixed(1) + ' g；约 800℃ 以后稳定在 x g。',
      fields: [
        cf(r, 'Fe₃O₄', ['FeO', 'Fe', 'Fe₂O₃'], '约 450℃ 时所得固体'),
        cf(r, '800', ['600', '400', '500'], '用 CO 炼铁（得到 Fe）应控制的最低温度（℃）'),
        nf(x, 'x 的值（保留一位小数）', 'g', 0.011)
      ],
      tip: '热重曲线读三步：① 每个平台对应一种固体，固体质量减小是因为氧被 CO 带走；② 平台：Fe₂O₃→Fe₃O₄（约 450℃）→FeO（约 600℃）→Fe（约 800℃）；③ 质量用「Fe 元素守恒」算：m(Fe) = m(Fe₂O₃) × 112/160。',
      explain: [m.toFixed(1) + ' g Fe₂O₃ 中 Fe 元素质量 = ' + m.toFixed(1) + ' g × 112/160 = ' + x.toFixed(1) + ' g（即 x）。',
        '450℃ 平台约为 ' + m34.toFixed(1) + ' g，对应 Fe₂O₃→Fe₃O₄；600℃ 平台约为 ' + mfeo.toFixed(1) + ' g，对应 FeO；800℃ 以后才出现 Fe 平台，所以炼铁温度不低于 800℃。',
        '易错：x 要保留一位小数，写成 ' + x.toFixed(1) + '，不要取整。'],
      kp: ['金属冶炼', '热重曲线', '元素守恒计算']
    };
  }

  /* ---- 资料型检验方案设计 ---- */
  var INSPECT_DESIGN = [
    { q: '资料：① Fe 粉为黑色固体，能与稀盐酸反应：Fe + 2HCl = FeCl₂ + H₂↑；② Fe₃O₄ 为黑色固体，能被磁铁吸引，几乎不溶于稀的酸溶液。要检验某黑色固体中同时含有 Fe₃O₄ 和 Fe，下列方案正确的是',
      a: '取样品加入足量稀盐酸，有气泡产生；充分反应后过滤，滤渣能被磁铁吸引', w: ['取样品在空气中充分灼烧，观察固体颜色变化', '取样品加入足量稀盐酸，振荡后观察溶液是否变黄', '取样品加足量水溶解后过滤，向滤液中滴加酚酞'],
      n: '资料①对应「加稀盐酸有气泡 → 有 Fe」；资料②对应「过滤后滤渣能被磁铁吸引 → 有 Fe₃O₄」。两条资料各用一步，操作 + 现象 + 结论齐全。' },
    { q: '要证明铜粉中混有氧化铜，下列方案正确的是',
      a: '取样品加入足量稀硫酸，固体部分溶解，溶液变蓝', w: ['取样品在空气中充分灼烧，固体质量增大', '取样品加水溶解后过滤，观察滤液颜色', '取样品用磁铁吸引，观察能否被吸引'],
      n: 'CuO + H₂SO₄ = CuSO₄ + H₂O，CuSO₄ 溶液蓝色；铜不与稀硫酸反应，所以「固体部分溶解、溶液变蓝」说明混有 CuO。' },
    { q: '要证明生石灰（CaO）中混有碳酸钙（CaCO₃），下列方案正确的是',
      a: '取样品加水溶解后过滤，向滤渣中滴加稀盐酸，有气泡产生', w: ['取样品加水，用手触摸烧杯外壁，明显发热', '取样品直接滴加酚酞溶液，溶液变红', '取样品在空气中灼烧，固体质量增加'],
      n: 'CaO 与水反应生成微溶的 Ca(OH)₂，CaCO₃ 不溶于水留在滤渣中；向滤渣加稀盐酸产生气泡（CO₂），说明有 CaCO₃。生石灰放热、酚酞变红只能说明有 CaO 或 Ca(OH)₂。' },
    { q: '要证明氢氧化钠溶液已经部分变质，下列方案正确的是',
      a: '取样品加入足量 CaCl₂ 溶液，有白色沉淀；静置后取上层清液滴加酚酞，溶液变红', w: ['取样品直接滴加酚酞溶液，溶液变红', '取样品加入适量稀盐酸，有气泡产生', '取样品加入足量 Ca(OH)₂ 溶液，有白色沉淀'],
      n: '部分变质 = 既有 Na₂CO₃ 又有 NaOH。先加足量 CaCl₂ 除尽 Na₂CO₃（有白色沉淀），再用酚酞检验上层清液是否变红；直接加酚酞不能说明 NaOH 是否还剩，加稀盐酸只能证明有 Na₂CO₃。' },
    { q: '要证明二氧化碳中混有一氧化碳，下列方案正确的是',
      a: '将气体通过灼热的氧化铜，黑色粉末变红', w: ['将气体通入澄清石灰水，石灰水变浑浊', '将燃着的木条伸入集气瓶，木条熄灭', '闻气体的气味，有刺激性气味'],
      n: 'CO + CuO —△→ Cu + CO₂：黑色 CuO 变红证明有 CO；澄清石灰水变浑浊只能证明有 CO₂，不能证明 CO。' },
    { q: '要证明碳酸钠溶液中混有氢氧化钠，下列方案正确的是',
      a: '取样品加入足量 CaCl₂ 溶液，有白色沉淀；静置后取上层清液滴加酚酞，溶液变红', w: ['取样品直接滴加酚酞溶液，溶液变红', '取样品加入足量稀盐酸，有气泡产生', '取样品加入适量 NaOH 溶液，观察颜色变化'],
      n: 'Na₂CO₃ 溶液也显碱性，直接加酚酞变红不能证明 NaOH 存在；先用足量 CaCl₂ 把 Na₂CO₃ 变成 CaCO₃ 沉淀除去，再用酚酞检验上层清液。' },
    { q: '要证明某无色气体是甲烷（CH₄），下列方案正确的是',
      a: '点燃气体，在火焰上方罩一个干冷烧杯，内壁出现水雾；迅速倒转烧杯，倒入澄清石灰水，变浑浊', w: ['将气体通入澄清石灰水，石灰水变浑浊', '把燃着的木条伸入集气瓶，木条熄灭', '闻气体的气味，有特殊香味'],
      n: '甲烷燃烧生成 H₂O 和 CO₂：干冷烧杯出现水雾证明含氢元素，澄清石灰水变浑浊证明含碳元素（且燃烧只生成这两种产物）→ 甲烷。' },
    { q: '要证明铁粉中混有炭粉，下列方案正确的是',
      a: '取样品加入足量稀盐酸，有气泡产生；充分反应后过滤，滤渣干燥后为黑色固体', w: ['取样品用磁铁吸引，全部被吸引', '取样品加水溶解后过滤，观察滤液颜色', '取样品在空气中充分灼烧，固体质量增大'],
      n: '铁与稀盐酸反应溶解并放出 H₂，炭粉不与稀盐酸反应，过滤后剩余的黑色固体就是炭粉；用磁铁吸引会把铁和炭粉一起吸住，无法证明。' }
  ];
  function genInspectDesign(r) {
    var it = pick(r, INSPECT_DESIGN);
    return {
      id: 'metal.inspectdesign', kind: 'inspectdesign', title: '资料型检验方案设计',
      prompt: it.q + '（　）',
      fields: [cf(r, it.a, it.w)],
      tip: '检验方案四步：取样 → 加试剂 → 现象 → 结论。资料里每一条性质都要对应一步操作和一个现象；先排除干扰（如 CO₃²⁻ 也显碱性、CO₂ 也能使石灰水变浑浊）。',
      explain: ['正确答案是「' + it.a + '」。', it.n],
      kp: ['实验方案设计', '物质检验', '资料迁移']
    };
  }

  /* ---- 离子核外电子数（周期表格子 + 离子电荷）---- */
  var ION_COUNT = [
    { el: '铜', sym: 'Cu', z: 29, ar: '63.55', charge: 2, sign: '+' },
    { el: '铁', sym: 'Fe', z: 26, ar: '55.85', charge: 3, sign: '+' },
    { el: '铁', sym: 'Fe', z: 26, ar: '55.85', charge: 2, sign: '+' },
    { el: '锌', sym: 'Zn', z: 30, ar: '65.38', charge: 2, sign: '+' },
    { el: '银', sym: 'Ag', z: 47, ar: '107.87', charge: 1, sign: '+' },
    { el: '镁', sym: 'Mg', z: 12, ar: '24.31', charge: 2, sign: '+' },
    { el: '铝', sym: 'Al', z: 13, ar: '26.98', charge: 3, sign: '+' },
    { el: '氧', sym: 'O', z: 8, ar: '16.00', charge: 2, sign: '-' },
    { el: '硫', sym: 'S', z: 16, ar: '32.06', charge: 2, sign: '-' },
    { el: '氯', sym: 'Cl', z: 17, ar: '35.45', charge: 1, sign: '-' },
    { el: '钠', sym: 'Na', z: 11, ar: '22.99', charge: 1, sign: '+' },
    { el: '钙', sym: 'Ca', z: 20, ar: '40.08', charge: 2, sign: '+' }
  ];
  function genIonCount(r) {
    var it = pick(r, ION_COUNT);
    var ionTxt = it.sign === '+' ? it.sym + { 1: '⁺', 2: '²⁺', 3: '³⁺' }[it.charge] : it.sym + { 1: '⁻', 2: '²⁻' }[it.charge];
    var ionName = it.el === '铁' && it.sign === '+' ? (it.charge === 3 ? '铁离子（Fe³⁺）' : '亚铁离子（Fe²⁺）') :
      (it.sign === '+' ? '阳离子 ' + ionTxt : '阴离子 ' + ionTxt);
    var ans = it.sign === '+' ? it.z - it.charge : it.z + it.charge;
    var how = it.sign === '+' ? it.z + ' − ' + it.charge + ' = ' + ans : it.z + ' + ' + it.charge + ' = ' + ans;
    return {
      id: 'struct.ioncount', kind: 'ioncount', title: '离子核外电子数',
      prompt: '一个' + ionName + ' 含有的核外电子数是（填数字）。已知元素周期表中' + it.el + '单元格：左上角 ' + it.z + '、右上角 ' + it.sym + '、下方 ' + it.ar + '。',
      fields: [nf(ans, '核外电子数', '', 0.01)],
      tip: '原子：质子数 = 核外电子数 = 原子序数（周期表左上角数字）；阳离子电子数 = 质子数 − 所带电荷数；阴离子电子数 = 质子数 + 所带电荷数。周期表下方的小数（相对原子质量）不参与计算。',
      explain: [it.el + '的质子数 = ' + it.z + '；' + ionTxt + (it.sign === '+' ? ' 是原子失去 ' + it.charge + ' 个电子形成的，核外电子数 = ' : ' 是原子得到 ' + it.charge + ' 个电子形成的，核外电子数 = ') + how + '。',
        '易错：不要把原子序数（' + it.z + '）直接当答案，阳离子要减、阴离子要加；下方 ' + it.ar + ' 是相对原子质量，与电子数无关。'],
      kp: ['原子结构', '离子', '核外电子数']
    };
  }

  /* ---- 物质颜色与分类 ---- */
  var COLOR_CLASS = [
    { q: '书坊街的青砖因含有某种氧化物而显现特别的青色，这种物质可能是', a: 'FeO', w: ['FeSO₄', 'KMnO₄', 'CO'], n: '先圈「氧化物」：FeSO₄ 是盐（溶液浅绿色），KMnO₄ 是盐（紫黑色），CO 是无色气体，只有 FeO 既是氧化物又能显色。' },
    { q: '下列物质中属于氧化物的是', a: 'Fe₃O₄', w: ['FeSO₄', 'KMnO₄', 'Cu(OH)₂'], n: '氧化物 = 两种元素且其中一种是氧元素；FeSO₄、KMnO₄ 含三种元素（盐），Cu(OH)₂ 是碱。' },
    { q: '下列物质的水溶液呈浅绿色的是', a: 'FeSO₄', w: ['CuSO₄', 'KMnO₄', 'Fe₂O₃'], n: 'CuSO₄ 溶液蓝色，KMnO₄ 溶液紫红色，Fe₂O₃ 不溶于水（红棕色固体），FeSO₄ 溶液浅绿色。' },
    { q: '下列关于物质颜色与类别的对应正确的是', a: 'Cu(OH)₂ 是蓝色沉淀，属于碱', w: ['CuSO₄ 是蓝色沉淀，属于碱', 'Fe₂O₃ 是黑色固体，属于氧化物', 'KMnO₄ 是黑色固体，属于氧化物'], n: 'CuSO₄ 是蓝色溶液（盐），Fe₂O₃ 是红棕色固体（氧化物），KMnO₄ 是紫黑色固体（盐）；Cu(OH)₂ 蓝色沉淀、属于碱。' },
    { q: '铁锈的主要成分是红棕色的氧化铁（Fe₂O₃），它属于', a: '氧化物', w: ['单质', '碱', '盐'], n: 'Fe₂O₃ 由 Fe、O 两种元素组成，属于氧化物。' },
    { q: '铜绿受热分解生成氧化铜、水和二氧化碳，其中氧化铜属于', a: '氧化物', w: ['单质', '碱', '盐'], n: 'CuO 由 Cu、O 两种元素组成，属于氧化物。' },
    { q: '下列关于 FeSO₄ 的说法正确的是', a: '它由 Fe²⁺ 和 SO₄²⁻ 构成，属于盐', w: ['它属于氧化物', '它由 Fe³⁺ 和 SO₄²⁻ 构成', '它属于酸'], n: 'FeSO₄ 含金属离子和硫酸根，属于盐；溶液中的 Fe²⁺ 使溶液呈浅绿色。' },
    { q: '下列物质的水溶液呈蓝色的是', a: 'CuSO₄', w: ['FeSO₄', 'KMnO₄', 'NaCl'], n: 'CuSO₄ 溶液蓝色（含 Cu²⁺），FeSO₄ 溶液浅绿色（含 Fe²⁺），KMnO₄ 溶液紫红色，NaCl 溶液无色。' }
  ];
  function genColorClass(r) {
    var it = pick(r, COLOR_CLASS);
    return {
      id: 'intro.colorclass', kind: 'colorclass', title: '物质颜色与分类',
      prompt: it.q + '（　）',
      fields: [cf(r, it.a, it.w)],
      tip: '分类先看元素种类：氧化物 = 两种元素且含氧；盐 = 金属离子（或 NH₄⁺）+ 酸根；碱 = 金属离子 + OH⁻。颜色只是线索，先圈限定词「氧化物 / 单质 / 盐」再选。',
      explain: ['正确答案是「' + it.a + '」。', it.n],
      kp: ['物质分类', '氧化物与盐', '常见物质颜色']
    };
  }

  /* ---- 实验操作名称（操作名称 vs 仪器名）---- */
  var OPNAME = [
    { q: '「漉水囊可将茶叶与茶水分离」，这类似于基本实验操作中的', a: '过滤', w: ['漏斗', '蒸发', '蒸馏'], n: '题目问「基本实验操作」，要填操作名称「过滤」；「漏斗」是仪器名称，不是操作。' },
    { q: '实验室中要从食盐水得到固体食盐，应采用的实验操作是', a: '蒸发', w: ['过滤', '蒸馏', '溶解'], n: '蒸发溶剂使食盐结晶析出。' },
    { q: '实验室中制取净化程度最高的水（蒸馏水），应进行的操作是', a: '蒸馏', w: ['过滤', '蒸发', '吸附'], n: '蒸馏可除去水中几乎所有杂质，净化程度最高。' },
    { q: '除去水中不溶性泥沙，应采用的实验操作是', a: '过滤', w: ['蒸发', '蒸馏', '乳化'], n: '过滤把不溶性固体与液体分离。' },
    { q: '利用沸点不同分离水和酒精，应进行的操作是', a: '蒸馏', w: ['过滤', '蒸发', '溶解'], n: '蒸馏利用沸点差异先蒸出酒精再冷凝。' },
    { q: '「一贴、二低、三靠」描述的是下列哪项操作的要点', a: '过滤', w: ['蒸发', '蒸馏', '溶解'], n: '一贴：滤纸紧贴漏斗内壁；二低：滤纸边缘低于漏斗口、液面低于滤纸边缘；三靠：烧杯尖嘴靠玻璃棒、玻璃棒下端靠三层滤纸、漏斗下端靠烧杯内壁。' },
    { q: '粗盐提纯中「用玻璃棒不断搅拌，防止局部温度过高造成液滴飞溅」，对应的步骤是', a: '蒸发', w: ['溶解', '过滤', '蒸馏'], n: '蒸发时搅拌防止局部过热液滴飞溅；溶解时搅拌是加速溶解；过滤时玻璃棒的作用是引流。' },
    { q: '从混有泥沙的食盐水中得到固体食盐，正确的操作顺序是', a: '溶解、过滤、蒸发', w: ['过滤、溶解、蒸发', '溶解、蒸发、过滤', '蒸发、过滤、溶解'], n: '先把粗盐溶解，过滤除去泥沙，再蒸发结晶得到食盐。' }
  ];
  function genOpName(r) {
    var it = pick(r, OPNAME);
    return {
      id: 'intro.opname', kind: 'opname', title: '实验操作名称',
      prompt: it.q + '（　）',
      fields: [cf(r, it.a, it.w)],
      tip: '审题先看问的是「操作」还是「仪器」：问操作填过滤 / 蒸发 / 蒸馏 / 溶解 / 吸附；问仪器才填漏斗 / 烧杯 / 玻璃棒 / 酒精灯。',
      explain: ['正确答案是「' + it.a + '」。', it.n],
      kp: ['实验基本操作', '操作名称', '过滤与蒸发']
    };
  }

  /* ---- 工艺流程图（循环物质 + 流程中方程式 + 操作/目的）---- */
  var FLOWCHART = [
    { q: '烟气中 CO₂ 的捕捉流程：CO₂ 含量高的气体进入捕捉室，与喷成雾状的 NaOH 溶液反应，排出 CO₂ 含量低的气体；捕捉室所得溶液进入反应器，加入 Ca(OH)₂ 溶液，生成 CaCO₃ 沉淀和 NaOH 溶液；过滤后 NaOH 溶液返回捕捉室；CaCO₃ 送入高温反应炉分解得到 CaO 和 CO₂（储存利用），CaO 与水反应生成 Ca(OH)₂ 后返回反应器。',
      f1: ['可循环使用的物质', 'NaOH 溶液、Ca(OH)₂（或 CaO）', ['CO₂ 和 CaCO₃', '只有 NaOH 溶液', '只有 CaO']],
      eq: ['捕捉室中发生反应的化学方程式', '2NaOH+CO₂=Na₂CO₃+H₂O', {}],
      f3: ['捕捉室中 NaOH 溶液喷成雾状的目的', '增大 NaOH 溶液与 CO₂ 的接触面积，使反应更快、更充分', ['降低 NaOH 的碱性，便于安全操作', '减少 CO₂ 的吸收量', '便于观察溶液颜色变化']],
      n: '沿流程找「返回 / 循环」箭头上的物质：操作 a 后返回捕捉室的是 NaOH 溶液，高温炉后返回反应器的是 CaO（与水生成 Ca(OH)₂）。CO₂ 是目标产品，不是循环试剂。' },
    { q: '直接利用海水制氢的流程：反应器 1 中隔网上放置锌粒，下层注入海水，通入高温水蒸气，锌与水蒸气反应生成 ZnO 和 H₂；ZnO 进入反应器 2，在通电条件下生成物质 M 和 O₂；M 返回反应器 1 循环使用；海水蒸发得到粗盐。',
      f1: ['可循环利用的物质 M', 'Zn（锌）', ['ZnO', 'H₂O', 'CO₂']],
      eq: ['反应器 1 中发生反应的化学方程式', 'Zn+H₂O=ZnO+H₂（高温）', { conds: [['高温']] }],
      f3: ['与电解水制氢相比，新方法的优点', '利用海水和光伏发电，节约淡水与电能、更环保', ['需要电解大量淡水，能耗更高', '副产物只有有毒气体', '反应不需要任何能量']],
      n: '反应器 2 中 ZnO 在通电条件下分解：2ZnO —通电→ 2Zn + O₂↑，所以 M 是 Zn，可循环回反应器 1。' },
    { q: '工业制烧碱（NaOH）的流程：石灰石高温煅烧得到生石灰 A 和 CO₂；A 与水反应得到熟石灰 B；B 与纯碱（Na₂CO₃）溶液反应生成 CaCO₃ 沉淀和 NaOH 溶液，过滤分离；滤渣 CaCO₃ 高温煅烧又得到 A 和 CO₂，A 返回第一步。',
      f1: ['可循环使用的物质', 'CaO（生石灰 A）', ['NaOH', 'Na₂CO₃', 'CaCO₃']],
      eq: ['B 与纯碱溶液反应的化学方程式', 'Ca(OH)₂+Na₂CO₃=CaCO₃↓+2NaOH', { mark: '↓' }],
      f3: ['分离 CaCO₃ 沉淀与 NaOH 溶液的操作', '过滤', ['蒸发', '蒸馏', '降温结晶']],
      n: '煅烧 CaCO₃ 得到的 CaO 又用于制熟石灰，所以可循环的是 CaO；过滤后滤渣是 CaCO₃、滤液是 NaOH 溶液。' },
    { q: '从含氧化铜和铜的混合物中回收铜的流程：混合物在空气中充分灼烧得到固体 B；B 加入足量稀硫酸溶解得到蓝色溶液 C；向 C 中加入过量铁粉，充分反应后过滤，得到滤渣和滤液。',
      f1: ['灼烧后固体 B 的成分', 'CuO', ['Cu', 'Cu(OH)₂', 'CuCO₃']],
      eq: ['B 与稀硫酸反应的化学方程式', 'CuO+H₂SO₄=CuSO₄+H₂O', {}],
      f3: ['滤渣的成分', 'Cu 和过量的 Fe', ['只有 Cu', 'Cu 和 CuO', 'Fe 和 CuO']],
      n: '灼烧使铜变 CuO，加稀硫酸得 CuSO₄ 溶液；加过量铁粉把 Cu 置换出来，滤渣是生成的 Cu 和剩余的 Fe（用磁铁或加稀盐酸可把 Fe 除去）。' },
    { q: '石灰窑与碳捕集联合流程：CaCO₃ 高温煅烧得到 CaO 和 CO₂；CaO 加水生成 Ca(OH)₂；Ca(OH)₂ 吸收烟气中的 CO₂ 又生成 CaCO₃ 和水；CaCO₃ 返回煅烧。',
      f1: ['可循环使用的物质', 'CaCO₃（或 CaO、Ca(OH)₂）', ['只有 CO₂', '只有 CaO', '只有 H₂O']],
      eq: ['高温煅烧炉中反应的化学方程式', 'CaCO₃=CaO+CO₂↑（高温）', { conds: [['高温']], mark: '↑' }],
      f3: ['该流程中可减少排放的气体', 'CO₂', ['O₂', 'N₂', 'H₂O']],
      n: '沿流程看循环：CaCO₃ → CaO → Ca(OH)₂ → CaCO₃ 闭合成环，三种物质都可循环；煅烧 CaCO₃ 生成 CaO+CO₂↑；该流程吸收烟气中的 CO₂。' },
    { q: '用过氧化氢溶液制氧气并回收催化剂：向过氧化氢溶液中加入少量 MnO₂，迅速产生氧气；反应结束后过滤，滤渣经洗涤、干燥后回收。',
      f1: ['可循环使用的物质', 'MnO₂', ['H₂O₂', 'H₂O', 'O₂']],
      eq: ['该反应的化学方程式', '2H₂O₂=2H₂O+O₂↑（催化剂）', { conds: [['催化', 'mno2', '二氧化锰']], mark: '↑' }],
      f3: ['过滤后滤渣的成分', 'MnO₂', ['H₂O', 'H₂O₂', 'O₂']],
      n: 'MnO₂ 是催化剂，反应前后质量和化学性质不变，过滤可回收循环使用；2H₂O₂ —MnO₂→ 2H₂O+O₂↑。' }
  ];
  function genFlowchart(r) {
    var it = pick(r, FLOWCHART);
    return {
      id: 'carbon.flowchart', kind: 'flowchart', title: '工艺流程图（循环物质与流程反应）',
      prompt: it.q,
      fields: [
        cf(r, it.f1[1], it.f1[2], it.f1[0]),
        ef(it.eq[1], it.eq[0], it.eq[2]),
        cf(r, it.f3[1], it.f3[2], it.f3[0])
      ],
      tip: '流程图题三步：① 沿箭头找「返回 / 循环」的物质（不是目标产品）；② 在「进入 → 出来」的框之间找反应物、生成物，写方程式（配平、条件、↑↓）；③ 操作名看「分离固体和液体」= 过滤、「得到固体」= 蒸发。',
      explain: ['正确答案：' + it.f1[1] + '；' + it.eq[1] + '；' + it.f3[1] + '。', it.n],
      kp: ['工艺流程图', '物质循环', '流程中方程式']
    };
  }

  /* ============================================================
     题型结构优化（2026-12-22 第二轮）：输出型 + 多空综合题
     输出型：方程式改错(eq)、方程式计算·分步(num×2)、实验基本操作填空(text)、微观解释填空(text)
     综合题：照着三份真实卷（期中 / 第14周周练 / 12月月考）的非选择题 13–17，
             5 类「综合填空①–⑤」各 5 题，每题 4–5 空，混合 choice / num / text / eq。
     ============================================================ */

  /* ---- 化学方程式改错（type:'eq' 输出正确方程式）---- */
  var EQ_CORRECT = [
    { wrong: 'CaCO₃+HCl=CaCl₂+H₂O+CO₂↑', a: 'CaCO₃+2HCl=CaCl₂+H₂O+CO₂↑', mark: '↑', why: 'HCl 前漏配 2（Cl 不守恒）；其余化学式、条件、↑ 都对。' },
    { wrong: 'Fe+2HCl=FeCl₃+H₂↑', a: 'Fe+2HCl=FeCl₂+H₂↑', mark: '↑', why: '铁与酸反应生成 +2 价亚铁盐 FeCl₂，不是 FeCl₃。' },
    { wrong: 'H₂O₂=H₂O+O₂↑', a: '2H₂O₂=2H₂O+O₂↑（催化剂）', conds: [['催化', 'mno2', '二氧化锰']], mark: '↑', why: 'H₂O₂ 前漏配 2（O 不守恒），且缺少催化剂条件（MnO₂ 写在等号上）。' },
    { wrong: 'Mg+O₂=MgO', a: '2Mg+O₂=2MgO（点燃）', conds: [['点燃']], why: '未配平（Mg、O 都不守恒），且漏写「点燃」条件。' },
    { wrong: '2H₂O=2H₂↑+O₂↑', a: '2H₂O=2H₂↑+O₂↑（通电）', conds: [['通电']], mark: '↑', why: '化学式、配平、↑ 都正确，但漏写「通电」条件。' },
    { wrong: 'CO₂+Ca(OH)₂=CaCO₃+H₂O', a: 'CO₂+Ca(OH)₂=CaCO₃↓+H₂O', mark: '↓', why: 'CaCO₃ 是难溶沉淀，漏标 ↓。' },
    { wrong: '3CO+Fe₂O₃=2Fe+3CO₂↑', a: '3CO+Fe₂O₃=2Fe+3CO₂（高温）', conds: [['高温']], why: '反应物 CO 是气体，生成物 CO₂ 不应标 ↑；同时漏写「高温」条件。' },
    { wrong: 'Fe₂O₃+6HCl=2FeCl₂+3H₂O', a: 'Fe₂O₃+6HCl=2FeCl₃+3H₂O', why: '氧化铁与酸反应生成 +3 价铁 FeCl₃，不是 FeCl₂。' },
    { wrong: 'Cu+O₂=CuO（加热）', a: '2Cu+O₂=2CuO（加热）', conds: [['加热', '△']], why: '未配平：Cu 前配 2，CuO 前配 2。' },
    { wrong: 'Na₂CO₃+HCl=NaCl+H₂O+CO₂↑', a: 'Na₂CO₃+2HCl=2NaCl+H₂O+CO₂↑', mark: '↑', why: 'HCl 前配 2、NaCl 前配 2（Na、Cl 守恒）。' },
    { wrong: 'Zn+H₂SO₄=ZnSO₄+H₂', a: 'Zn+H₂SO₄=ZnSO₄+H₂↑', mark: '↑', why: '生成物 H₂ 是气体，漏标 ↑。' },
    { wrong: 'C+CuO=Cu+CO₂↑', a: 'C+2CuO=2Cu+CO₂↑（高温）', conds: [['高温']], mark: '↑', why: 'CuO、Cu 前配 2，并补「高温」条件。' }
  ];
  function genEqCorrect(r) {
    var it = pick(r, EQ_CORRECT);
    return {
      id: 'eq.eqcorrect', kind: 'eqcorrect', title: '化学方程式改错',
      prompt: '【方程式改错】' + it.wrong + ' 有错误，请直接写出正确的化学方程式（化学式、配平、条件、↑↓ 写全）：',
      fields: [ef(it.a, '正确的化学方程式', { conds: it.conds || [], mark: it.mark || '' })],
      tip: '方程式的错误只有四类：化学式写错、没有配平、条件漏写或写错、↑↓ 标错。改错按「四关」逐项对照，改完再检查一遍配平。',
      explain: ['正确写法：' + it.a, it.why],
      kp: ['化学方程式书写', '书写正误', '改错']
    };
  }

  /* ---- 根据方程式计算·分步（两个数值空：相对质量 + 结果）---- */
  var CALC_STEP = [
    { q: '完全分解 24.5 g KClO₃（2KClO₃ —加热→ 2KCl + 3O₂↑），设生成 O₂ 的质量为 x。', l1: '2KClO₃ 与 3O₂ 的相对质量之比是 245∶____', a1: 96, a2: 9.6, u: 'g', why: '245∶(3×32)=245∶96；24.5 g × 96/245 = 9.6 g。' },
    { q: '高温煅烧 100 g CaCO₃（CaCO₃ —高温→ CaO + CO₂↑），设生成 CO₂ 的质量为 x。', l1: 'CaCO₃ 与 CO₂ 的相对质量之比是 100∶____', a1: 44, a2: 44, u: 'g', why: '100∶44；100 g × 44/100 = 44 g。' },
    { q: '用 6.5 g 锌与足量稀硫酸反应（Zn + H₂SO₄ = ZnSO₄ + H₂↑），设生成 H₂ 的质量为 x。', l1: 'Zn 与 H₂ 的相对质量之比是 65∶____', a1: 2, a2: 0.2, u: 'g', why: '65∶2；6.5 g × 2/65 = 0.2 g。' },
    { q: '某流程中 2.2 t CO₂ 与 H₂ 反应（CO₂ + H₂ = CO + H₂O），设生成 CO 的质量为 x。', l1: 'CO₂ 与 CO 的相对质量之比是 44∶____', a1: 28, a2: 1.4, u: 't', why: '44∶28；2.2 t × 28/44 = 1.4 t（写 1.4，不要取整）。' },
    { q: '用 48.0 g Fe₂O₃ 与足量 CO 在高温下反应（Fe₂O₃ + 3CO = 2Fe + 3CO₂），设生成 Fe 的质量为 x。', l1: 'Fe₂O₃ 与 2Fe 的相对质量之比是 160∶____', a1: 112, a2: 33.6, u: 'g', why: '160∶112；48.0 g × 112/160 = 33.6 g（写 33.6，不要写成 34）。' },
    { q: '12 g 镁条在氧气中完全燃烧（2Mg + O₂ = 2MgO），设生成 MgO 的质量为 x。', l1: '2Mg 与 2MgO 的相对质量之比是 48∶____', a1: 80, a2: 20, u: 'g', why: '48∶80；12 g × 80/48 = 20 g。' },
    { q: '5.6 g 铁与足量稀盐酸反应（Fe + 2HCl = FeCl₂ + H₂↑），设生成 H₂ 的质量为 x。', l1: 'Fe 与 H₂ 的相对质量之比是 56∶____', a1: 2, a2: 0.2, u: 'g', why: '56∶2；5.6 g × 2/56 = 0.2 g。' },
    { q: '34 g 过氧化氢在二氧化锰催化下完全分解（2H₂O₂ = 2H₂O + O₂↑），设生成 O₂ 的质量为 x。', l1: '2H₂O₂ 与 O₂ 的相对质量之比是 68∶____', a1: 32, a2: 16, u: 'g', why: '68∶32；34 g × 32/68 = 16 g。' }
  ];
  function genCalcStep(r) {
    var it = pick(r, CALC_STEP);
    return {
      id: 'eq.calcstep', kind: 'calcstep', title: '根据方程式计算·分步',
      prompt: it.q + ' 先填相对质量，再求结果。',
      fields: [nf(it.a1, '相对质量', '', 0.01), nf(it.a2, 'x =', it.u, 0.011)],
      tip: '计算五步：设未知 → 写方程式并配平 → 标相对质量（相对分子质量×系数）→ 列比例 → 求解写单位。相对质量之比 = 实际质量之比；结果按题目给的精度写，别提前取整。',
      explain: [it.why],
      kp: ['根据化学方程式的计算', '相对质量比', '分步书写']
    };
  }

  /* ---- 实验基本操作填空（text 输出，答案都是短规范词）---- */
  var LAB_FILL = [
    ['用量筒量取液体读数时，视线要与量筒内液体的____保持水平。', '凹液面最低处', ['凹液面的最低处', '凹液面最低点', '凹液面的最低点']],
    ['给试管里的液体加热时，液体体积不能超过试管容积的____。', '1/3', ['三分之一', '１/３']],
    ['用胶头滴管滴加液体时，滴管应垂直悬空在试管口上方，不能____试管内或接触试管内壁。', '伸入', ['伸入试管', '伸入试管内', '伸进试管', '伸进']],
    ['过滤操作中，玻璃棒的作用是____。', '引流', ['引流，防止液体溅出', '引流,防止液滴飞溅', '引流防止液体溅出']],
    ['熄灭酒精灯时，应用____盖灭，不能用嘴吹灭。', '灯帽', ['灯帽盖灭', '用灯帽盖灭']],
    ['给试管中的固体加热时，试管口应____，防止冷凝水倒流使试管炸裂。', '略向下倾斜', ['向下倾斜', '试管口略向下倾斜', '管口略向下倾斜', '略向下']],
    ['过滤后发现滤液仍然浑浊，可能的原因之一是____。', '滤纸破损', ['液面高于滤纸边缘', '漏斗内液面高于滤纸边缘', '滤纸边缘高于漏斗边缘', '滤纸破了', '滤纸高出漏斗边缘', '液面超过滤纸边缘']],
    ['检查装置气密性时，先把导管一端浸入水中，再用双手紧握试管外壁，若导管口有____冒出，说明装置气密性良好。', '气泡', ['气泡冒出', '有气泡', '连续的气泡']],
    ['给物质加热时，酒精灯的____温度最高，应用它来加热。', '外焰', ['外焰']],
    ['用托盘天平称量固体药品时，药品应放在____上（填“左盘”或“右盘”）。', '左盘', ['左盘', '左']],
    ['实验室取用粉末状固体药品一般用____（填仪器名称）。', '药匙', ['药匙或纸槽', '纸槽', '药匙（或纸槽）']]
  ];
  function genLabFill(r) {
    var it = pick(r, LAB_FILL);
    return {
      id: 'intro.labfill', kind: 'labfill', title: '实验基本操作填空',
      prompt: it[0],
      fields: [tf(it[1], '你的答案', it[2])],
      tip: '基本操作高频词：视线与凹液面最低处相平；试管液体不超过 1/3；滴管垂直悬空不伸入；过滤「一贴二低三靠」、玻璃棒引流；灯帽盖灭；固体加热试管口略向下倾斜；气密性看气泡；外焰温度最高；左物右码；粉末用药匙或纸槽。',
      explain: ['正确答案：' + it[1] + '。', '答题要写规范术语：问「作用」答「引流」，问「原因」答「滤纸破损 / 液面高于滤纸边缘」。'],
      kp: ['化学实验基本操作', '规范术语', '第一单元']
    };
  }

  /* ---- 微观解释关键词填空（text 输出）---- */
  var MICRO_FILL = [
    ['加压可以把二氧化碳气体压缩成液态，从微观角度看，是因为压强增大，二氧化碳分子之间的____减小。', '间隔', ['间隔', '距离', '空隙', '间隙', '间隙减小', '间隔减小']],
    ['在花园里能闻到花香，说明分子在不断____。', '运动', ['运动', '运动着', '做无规则运动', '不停地运动', '不断运动']],
    ['100 mL 水与 100 mL 酒精混合后总体积小于 200 mL，说明分子之间有____。', '间隔', ['间隔', '间隙', '空隙']],
    ['水结冰后体积变大，从微观角度看，是水分子之间的____变大（分子本身不变）。', '间隔', ['间隔', '距离', '间隙']],
    ['温度升高，分子运动速率____（填“加快”或“减慢”）。', '加快', ['加快', '变快', '变大', '增大']],
    ['氧化汞受热分解生成汞和氧气，从微观角度看，是氧化汞分子分成汞原子和氧原子，原子重新组合成新的____。', '分子', ['分子', '氧分子']],
    ['氧气和液氧都能支持燃烧，是因为它们都由氧分子构成，同种____化学性质相同。', '分子', ['分子']],
    ['一滴水中大约含有 1.67×10²¹ 个水分子，这说明分子的____和体积都很小。', '质量', ['质量', '体积和质量', '质量和体积']],
    ['化学变化中分子种类一定改变，而原子的种类和数目都不变——这是____守恒的微观解释。', '质量', ['质量', '质量守恒', '质量守恒定律']],
    ['电解水生成的氢气与氧气的体积比约为____（填最简整数比，如 1:2）。', '1∶2', ['1:2', '2:1', '1比2', '1∶2', '1：2']]
  ];
  function genMicroFill(r) {
    var it = pick(r, MICRO_FILL);
    return {
      id: 'water.microfill', kind: 'microfill', title: '微观解释关键词填空',
      prompt: it[0],
      fields: [tf(it[1], '你的答案', it[2])],
      tip: '微观解释万能三句：分子不断运动、分子之间有间隔、分子本身不变（化学变化中原子重新组合）。看到「从微观角度」必须写「分子 / 原子 / 间隔 / 运动」这些词，不能只写宏观现象。温度越高分子运动越快，间隔变大而不是分子体积变大。',
      explain: ['正确答案：' + it[1] + '。', '易错：分子间隔 ↔ 分子体积——状态变化、加压液化、混合体积变化都只改变间隔，分子本身大小不变。'],
      kp: ['分子基本性质', '微观解释', '第四单元']
    };
  }

  /* ---- 综合填空（多空混合字段）---- */
  function compField(r, s) {
    if (s[0] === 'c') return cf(r, s[1], s[2], s[3] || '');
    if (s[0] === 'n') return nf(s[1], s[2] || '', s[3] || '', s[4] == null ? 0.01 : s[4]);
    if (s[0] === 't') return tf(s[1], s[2] || '', s[3] || []);
    if (s[0] === 'e') return ef(s[1], s[2] || '', s[3] || {});
    return null;
  }
  function compGen(id, kind, title, bank, tip, kp) {
    return function (r) {
      var it = pick(r, bank);
      return {
        id: id, kind: kind, title: title, prompt: it.q,
        fields: it.fs.map(function (s) { return compField(r, s); }),
        tip: tip,
        explain: it.ex && it.ex.length ? it.ex : ['逐空对照考点：' + kp[0] + '；看清每空要求（化学方程式 / 化学式 / 填数字 / 填操作名称）。'],
        kp: kp
      };
    };
  }

  /* ---- 综合填空①·元素与化学式（对应三份卷 Q13）---- */
  var COMPRE1 = [
    { q: '陶瓷是中华文化的象征。高岭土的主要成分可表示为 Al₂(Si₂O₅)(OH)₄。',
      fs: [
        ['t', '质子数', 'Al、Si、H、O 四种元素的本质区别是____不同（填“质子数”“中子数”或“电子数”）', ['质子数', '核电荷数', '质子数不同', '核电荷数不同', '质子数（核电荷数）']],
        ['t', '1∶36', 'Al₂(Si₂O₅)(OH)₄ 中氢、氧元素的质量比为____（写最简整数比，如 1:36）', ['1:36', '1/36', '1比36', '1∶36']],
        ['c', '燃烧产物只有 CO₂ 和 H₂O，不产生 SO₂ 等污染物', ['燃烧放热更多，且生成 SO₂', '产物只有 CO 和 H₂O，不污染空气', '天然气是可再生能源，燃烧不生成 CO₂'], '现代窑炉用天然气（主要成分 CH₄）代替煤炭，从产物角度的优点是'],
        ['t', 'CO', '补全化学方程式：3SiO₂ + 6C + 2N₂ —高温→ Si₃N₄ + 6____（填化学式）', ['CO', 'co']]
      ],
      ex: ['元素本质区别看质子数；质量比 H∶O = 4×1 ∶ 9×16 = 1∶36；甲烷燃烧只生成 CO₂ 和 H₂O；补化学式靠原子守恒：右边缺 6 个 C、6 个 O → 6CO。'] },
    { q: '月壤中硅元素主要以二氧化硅形式存在。硅在元素周期表中的单元格为 14 Si 28.09，硅原子结构示意图为 (+14) 2 8 4。',
      fs: [
        ['n', 28.09, '硅元素的相对原子质量是', '', 0.01],
        ['n', 4, '硅原子的最外层电子数是', '', 0.01],
        ['c', '氧化物', ['单质', '碱', '盐'], '根据化合物的分类，二氧化硅属于'],
        ['e', 'Si+O₂=SiO₂（高温）', '硅与氧气在高温下反应生成二氧化硅的化学方程式', { conds: [['高温']] }]
      ],
      ex: ['周期表小格下方 28.09 是相对原子质量；结构示意图最外层 4 个电子；SiO₂ 只含 Si、O 两种元素且含氧 → 氧化物；Si + O₂ —高温→ SiO₂。'] },
    { q: '磷酸钠是一种常见的钠盐，已知磷酸根为 PO₄³⁻。',
      fs: [
        ['t', 'Na₃PO₄', '磷酸钠的化学式是____（写化学式）', ['Na3PO4', 'Na₃PO₄', 'na3po4']],
        ['n', 5, 'PO₄³⁻ 中磷元素的化合价是____（填数字，正价不带“+”）', '', 0.01],
        ['t', '3∶1∶4', 'Na₃PO₄ 中钠、磷、氧三种原子的个数比是____', ['3:1:4', '3:1:4', '3比1比4', '3∶1∶4']],
        ['n', 164, 'Na₃PO₄ 的相对分子质量是____（Na-23、P-31、O-16）', '', 0.01]
      ],
      ex: ['Na 为 +1、PO₄³⁻ 为 −3 → Na₃PO₄；设 P 为 x：(+1)×3 + x + (−2)×4 = 0 → x = +5；原子个数比 3∶1∶4；相对分子质量 23×3+31+16×4 = 164。'] },
    { q: '钛铁矿的主要成分是 FeTiO₃，其中铁元素显 +2 价。',
      fs: [
        ['n', 4, 'FeTiO₃ 中钛元素的化合价是____（填数字，正价不带“+”）', '', 0.01],
        ['n', 3, 'FeTiO₃ 由____种元素组成', '种', 0.01],
        ['n', 152, 'FeTiO₃ 的相对分子质量是____（Fe-56、Ti-48、O-16）', '', 0.01],
        ['n', 36.8, 'FeTiO₃ 中铁元素的质量分数约为____%（保留一位小数）', '%', 0.11]
      ],
      ex: ['设 Ti 为 x：(+2)+x+(−2)×3 = 0 → x = +4；Fe、Ti、O 共 3 种元素；56+48+16×3 = 152；铁的质量分数 56/152 ≈ 36.8%。'] },
    { q: '钴（Co）是制造耐高温合金的重要元素，元素周期表中钴的单元格为 27 Co 58.93。尿素是常用的氮肥，化学式为 CO(NH₂)₂。',
      fs: [
        ['n', 25, 'Co²⁺ 的核外电子数是', '', 0.01],
        ['n', 60, '尿素 CO(NH₂)₂ 的相对分子质量是____（C-12、O-16、N-14、H-1）', '', 0.01],
        ['c', '46.7%', ['23.3%', '35.0%', '30.0%'], '尿素中氮元素的质量分数约为'],
        ['e', 'CH₄+2O₂=CO₂+2H₂O（点燃）', '写出甲烷在空气中完全燃烧的化学方程式', { conds: [['点燃']] }]
      ],
      ex: ['Co²⁺：27 − 2 = 25；尿素相对分子质量 12+16+(14+2)×2 = 60；氮的质量分数 28/60 ≈ 46.7%；CH₄ 完全燃烧生成 CO₂ 和 H₂O。'] }
  ];
  var genCompre1 = compGen('eq.compre1', 'compre1', '综合填空①·元素与化学式', COMPRE1,
    '这一组对应真实卷 Q13：周期表小格（下方数字=相对原子质量，左上=原子序数=质子数）、离子电子数 = 质子数 − 电荷数、氧化物与盐的分类、化合价代数和为 0、相对分子质量与质量分数、化学方程式。逐空先看清「填化学式 / 填数字 / 填化学方程式」。',
    ['综合填空', '元素与化学式', 'Q13 题型']);

  /* ---- 综合填空②·水与微观（对应期中卷 Q14 材料阅读 + 水/净化/微观）---- */
  var COMPRE2 = [
    { q: '海水淡化主要有两种技术：太阳能蒸馏（海水受热汽化再冷凝）和渗透膜加压（加压下只允许水分子通过）。',
      fs: [
        ['c', '蒸馏', ['过滤', '吸附', '蒸发'], '太阳能蒸馏利用的净水方法，相当于实验室中的'],
        ['t', '间隔', '海水汽化时，从微观角度看发生变化的是分子之间的____（填“间隔”或“体积”）', ['间隔', '间隙', '距离']],
        ['t', 'H₂O', '加压通过渗透膜的主要微观粒子是____（填微粒符号）', ['H2O', '水分子', 'h2o']],
        ['n', 96.5, '某海水含盐 3.5%，用渗透膜法淡化 100 kg 该海水，理论上最多能得到淡水', 'kg', 0.05]
      ],
      ex: ['汽化再冷凝 = 蒸馏；状态变化改变的是分子间隔，不是分子体积；水由水分子构成，符号 H₂O；淡水 = 100 × (1−3.5%) = 96.5 kg。'] },
    { q: '自来水厂净水流程：取水 → 加絮凝剂明矾 → 沉淀 → 过滤 → 活性炭吸附 → 投药消毒 → 配水。',
      fs: [
        ['c', '吸附悬浮杂质，使其加速沉降', ['杀菌消毒', '降低水的硬度', '把海水变成淡水'], '明矾在净水中的作用是'],
        ['c', '吸附色素和异味', ['杀菌消毒', '除去可溶性钙、镁化合物', '使硬水软化'], '活性炭在净水中的作用是'],
        ['t', '引流', '过滤时玻璃棒的作用是____', ['引流', '引流，防止液体溅出']],
        ['c', '混合物', ['纯净物', '单质', '氧化物'], '经上述流程得到的自来水属于']
      ],
      ex: ['明矾溶于水形成胶状物吸附悬浮杂质加速沉降，不能杀菌也不能软化硬水；活性炭只吸附色素和异味；过滤时玻璃棒引流；自来水仍含可溶性杂质，是混合物。'] },
    { q: '某地井水洗衣服时泡沫少、浮渣多，烧水时水壶内壁结水垢。',
      fs: [
        ['c', '硬水', ['软水', '蒸馏水', '纯水'], '该井水属于'],
        ['t', '肥皂水', '区分硬水和软水，可加入____（填试剂名称）', ['肥皂水', '肥皂水振荡', '加肥皂水']],
        ['c', '煮沸', ['过滤', '静置沉降', '加入明矾'], '生活中降低水硬度最常用的方法是'],
        ['t', '蒸馏', '实验室中可得到几乎不含杂质的水的方法是____（填操作名称）', ['蒸馏', '蒸馏法']]
      ],
      ex: ['泡沫少、浮渣多、水垢多 = 硬水；加肥皂水区分；生活用煮沸软化，实验室用蒸馏；蒸馏净化程度最高。'] },
    { q: '用如图装置电解水，通电一段时间后，a 管与 b 管中气体的体积比约为 2∶1。',
      fs: [
        ['c', '氢气', ['氧气', '二氧化碳', '氮气'], 'a 管中收集到的气体是'],
        ['e', '2H₂O=2H₂↑+O₂↑（通电）', '电解水的化学方程式', { conds: [['通电']], mark: '↑' }],
        ['c', '将带火星的木条伸入试管，木条复燃', ['将燃着的木条伸入试管，木条熄灭', '通入澄清石灰水，变浑浊', '滴入酚酞溶液，变红'], '检验 b 管中气体的方法是'],
        ['c', '氢元素和氧元素组成的', ['氢气和氧气组成的', '氢分子和氧分子构成的', '两种气体混合而成的'], '该实验说明水是由']
      ],
      ex: ['体积大（2 份）的是氢气 → a 为 H₂、b 为 O₂；2H₂O —通电→ 2H₂↑+O₂↑；氧气用带火星木条检验（复燃）；电解水证明水由氢、氧两种元素组成，水是纯净物。'] },
    { q: '下列生活现象都能用微观粒子的性质来解释。',
      fs: [
        ['t', '加快', '湿衣服在阳光下比在阴凉处干得快，说明温度越高，分子运动速率____', ['加快', '变快', '越快', '变大']],
        ['t', '间隔', '100 mL 水与 100 mL 酒精混合后总体积小于 200 mL，说明分子之间有____', ['间隔', '间隙', '空隙']],
        ['c', '气体分子之间有间隔，受压时间隔变小', ['气体分子的体积变小', '气体分子的数目变少', '气体分子变成了液体分子'], '用打气筒能把大量空气压入轮胎，说明'],
        ['t', '质量与体积', '一滴水中约含 1.67×10²¹ 个水分子，说明分子的____都很小（填“质量”“体积”或“质量与体积”）', ['质量与体积', '质量和体积', '体积和质量', '体积与质量']]
      ],
      ex: ['温度升高分子运动加快；混合体积变小说明分子间有间隔；加压是间隔变小不是分子变小；一滴水分子数巨大说明分子质量与体积都很小。'] }
  ];
  var genCompre2 = compGen('water.compre2', 'compre2', '综合填空②·水与微观', COMPRE2,
    '这一组对应真实卷 Q14：净水方法名称（蒸馏/过滤/吸附）、微观解释必须落到「分子间隔/运动」、微粒符号、混合物判断、硬水软化、电解水结论。',
    ['综合填空', '水与微观', 'Q14 题型']);

  /* ---- 综合填空③·气体制取与性质实验（对应期中/周练 Q15）---- */
  var COMPRE3 = [
    { q: '实验室用分液漏斗与锥形瓶（固液常温型）制取并收集氧气，并用排水法测量氧气体积。',
      fs: [
        ['e', '2H₂O₂=2H₂O+O₂↑（催化剂）', '用二氧化锰催化过氧化氢分解制氧气的化学方程式', { conds: [['催化', 'mno2', '二氧化锰']], mark: '↑' }],
        ['c', '固液常温型发生装置，不需要加热', ['固体加热型，试管口略向下倾斜', '固体加热型，试管口略向上倾斜', '固液常温型，但需要酒精灯加热'], '关于发生装置的选择，正确的是'],
        ['c', '排水法，因为氧气不易溶于水', ['向上排空气法，因为氧气密度比空气大', '向下排空气法，因为氧气密度比空气小', '向下排空气法，因为氧气密度比空气大'], '若要收集一瓶较纯净的氧气，最好采用'],
        ['c', '防止冷凝水倒流使试管炸裂', ['防止高锰酸钾粉末进入导管', '收集更纯净的氧气', '使试管受热更均匀'], '若改用高锰酸钾制氧气，加热时试管口略向下倾斜的目的是']
      ],
      ex: ['H₂O₂ 分解：2H₂O₂ —MnO₂→ 2H₂O+O₂↑；固+液、常温 → 固液常温型；较纯净用排水法（氧气不易溶于水）；试管口略向下倾斜防止冷凝水倒流炸裂试管（塞棉花才是防粉末）。'] },
    { q: '实验室制取二氧化碳并进行性质实验：把制得的气体通入紫色石蕊溶液，加热后溶液又变回紫色。',
      fs: [
        ['e', 'CaCO₃+2HCl=CaCl₂+H₂O+CO₂↑', '实验室用大理石与稀盐酸制取二氧化碳的化学方程式', { mark: '↑' }],
        ['c', '生成的硫酸钙微溶，覆盖在大理石表面，阻止反应继续进行', ['稀硫酸与大理石不反应', '稀硫酸会挥发出有害气体', '稀硫酸的酸性太弱'], '不能用稀硫酸代替稀盐酸的原因是'],
        ['c', 'CO₂ 与水反应生成碳酸，碳酸显酸性', ['CO₂ 本身是酸', 'CO₂ 能使石蕊变红且不与水反应', '生成了盐酸'], '通入紫色石蕊溶液变红，说明'],
        ['e', 'H₂CO₃=H₂O+CO₂↑（加热）', '加热后溶液由红变紫，发生反应的化学方程式', { conds: [['加热', '△']], mark: '↑' }],
        ['c', '将燃着的木条放在集气瓶口，木条熄灭', ['将燃着的木条伸入集气瓶内，木条熄灭', '向集气瓶中倒入澄清石灰水，变浑浊', '用手扇闻气体气味'], '检验二氧化碳是否收集满的方法是']
      ],
      ex: ['CaCO₃+2HCl=CaCl₂+H₂O+CO₂↑；稀硫酸生成微溶 CaSO₄ 覆盖表面阻止反应；CO₂ 与水生成碳酸使石蕊变红；碳酸不稳定受热分解 H₂CO₃ —△→ H₂O+CO₂↑；验满在瓶口。'] },
    { q: '向放有高低两支蜡烛的烧杯中缓缓倾倒二氧化碳，下层蜡烛先熄灭，上层蜡烛后熄灭。',
      fs: [
        ['c', '密度比空气大，不能燃烧也不支持燃烧', ['密度比空气小，不能燃烧', '密度比空气大，能燃烧但不支持燃烧', '能供给呼吸，密度比空气大'], '该现象说明二氧化碳'],
        ['c', '菜窖内二氧化碳含量可能较高，不能供给呼吸', ['菜窖内氧气含量可能过高', '菜窖内一氧化碳含量一定很高', '二氧化碳有毒，会使人中毒死亡'], '进入久未开启的菜窖前应先做灯火试验，原因是'],
        ['e', 'CO₂+Ca(OH)₂=CaCO₃↓+H₂O', '二氧化碳通入澄清石灰水的化学方程式', { mark: '↓' }],
        ['c', '反应速率太快，不便收集', ['碳酸钠与盐酸不反应', '生成的气体不是二氧化碳', '会生成有毒气体'], '实验室制二氧化碳不能用碳酸钠粉末代替大理石的原因是']
      ],
      ex: ['下层先熄灭说明 CO₂ 密度比空气大，且不燃烧、不支持燃烧；CO₂ 本身无毒但不能供给呼吸；CO₂+Ca(OH)₂=CaCO₃↓+H₂O；碳酸钠粉末反应太快不便收集。'] },
    { q: '氧气是一种化学性质比较活泼的气体。某同学做铁丝、硫在氧气中燃烧的实验。',
      fs: [
        ['e', '3Fe+2O₂=Fe₃O₄（点燃）', '铁丝在氧气中燃烧的化学方程式', { conds: [['点燃']] }],
        ['c', '防止高温熔融物溅落使集气瓶底部炸裂', ['吸收有毒的二氧化硫，防止污染空气', '增大氧气的浓度', '降低铁的着火点'], '做铁丝在氧气中燃烧实验时，集气瓶底部先放少量水的目的是'],
        ['c', '吸收生成的二氧化硫，防止污染空气', ['防止熔融物溅落炸裂瓶底', '降低硫的着火点', '使燃烧更旺'], '硫在氧气中燃烧，集气瓶底部放少量水的原因是'],
        ['c', '燃烧的剧烈程度与氧气的浓度有关', ['氧气具有可燃性', '铁的着火点很低', '空气中不含氧气'], '铁丝在空气中不能燃烧，在氧气中却能剧烈燃烧，说明'],
        ['c', '硫在氧气中燃烧发出明亮的蓝紫色火焰', ['铁丝在氧气中燃烧，生成四氧化三铁', '红磷在空气中燃烧产生大量白雾', '镁条燃烧发出淡蓝色火焰'], '下列对实验现象的描述正确的是']
      ],
      ex: ['3Fe+2O₂ —点燃→ Fe₃O₄；铁丝实验瓶底放水防熔融物溅落炸裂；硫燃烧放水是吸收 SO₂ 防污染；空气与氧气中现象不同说明氧气浓度影响燃烧剧烈程度；描述现象不能说出生成物名称（「生成四氧化三铁」是结论不是现象）。'] },
    { q: '用带双导管的集气瓶收集或测量气体：瓶内装满水时可测量气体体积，瓶内装空气时可排空气收集气体。',
      fs: [
        ['c', '短管（刚露出瓶塞的导管）', ['长管（伸到瓶底的导管）', '两管同时通入', '先通长管再通短管'], '用排水法测量氧气体积时，氧气应从____通入，水从另一管排入量筒'],
        ['c', '长管（伸到瓶底）通入', ['短管通入', '从瓶口直接倾倒', '两管同时通入'], '用该瓶收集密度比空气大的二氧化碳，二氧化碳应从'],
        ['c', '短管通入', ['长管（伸到瓶底）通入', '只能从长管通入', '必须先把瓶口向下倒放'], '用该瓶收集密度比空气小的氢气，氢气应从'],
        ['e', 'Zn+H₂SO₄=ZnSO₄+H₂↑', '写出实验室用锌粒与稀硫酸制取氢气的化学方程式', { mark: '↑' }]
      ],
      ex: ['排水测体积：气体从短管进，水从长管压入量筒；收集密度大的气体（CO₂）从长管进（伸到瓶底排尽空气）；收集密度小的气体（H₂）从短管进；Zn+H₂SO₄=ZnSO₄+H₂↑。'] }
  ];
  var genCompre3 = compGen('carbon.compre3', 'compre3', '综合填空③·气体制取与性质实验', COMPRE3,
    '这一组对应真实卷 Q15：发生装置看「反应物状态 + 是否加热」，收集装置看「密度 + 溶解性」，验满在瓶口，实验现象不能写生成物名称，多功能瓶「排水测气短进长出、排空气大长小短」。',
    ['综合填空', '气体制取与性质', 'Q15 题型']);

  /* ---- 综合填空④·燃烧与能量 / 控制变量 / 曲线（对应周练 Q16、期中 Q17、12月 Q15）---- */
  var COMPRE4 = [
    { q: '探究燃烧的条件：铜片上的白磷燃烧而水中的白磷不燃烧；向水中的白磷通入氧气后，白磷也燃烧；铜片上的红磷不燃烧。',
      fs: [
        ['c', '与氧气（或空气）接触', ['温度达到着火点', '有可燃物', '产生白烟'], '铜片上的白磷燃烧而水中的白磷不燃烧，说明燃烧需要'],
        ['c', '燃烧需要温度达到可燃物的着火点', ['红磷不是可燃物', '红磷的着火点比白磷低', '燃烧需要与氧气接触'], '铜片上的白磷燃烧而铜片上的红磷不燃烧，说明'],
        ['c', '隔绝氧气，防止白磷自燃', ['防止白磷挥发', '使白磷降温到 0℃', '防止白磷与水反应'], '白磷通常保存在水中，主要目的是'],
        ['e', '4P+5O₂=2P₂O₅（点燃）', '白磷（磷）燃烧的化学方程式', { conds: [['点燃']] }]
      ],
      ex: ['铜片上白磷与水中白磷唯一差别是是否接触氧气；铜片上白磷与红磷都接触氧气，差别是温度是否达到着火点；白磷着低（40℃），存水中隔绝氧气防自燃；4P+5O₂ —点燃→ 2P₂O₅。'] },
    { q: '某同学家使用天然气（主要成分 CH₄）作燃料，燃气灶火焰呈黄色并伴有炭黑。',
      fs: [
        ['e', 'CH₄+2O₂=CO₂+2H₂O（点燃）', '甲烷在空气中完全燃烧的化学方程式', { conds: [['点燃']] }],
        ['c', '调大进风口，增大氧气进入量，使燃烧更充分', ['调小进风口，减少氧气进入量', '把燃气灶移到密闭房间使用', '增大燃气流量'], '燃气灶进风口调得太小、火焰发黄并产生炭黑，此时应'],
        ['c', '立即关闭阀门并开窗通风', ['立即打开抽油烟机', '立即开灯查看漏气位置', '在室内打电话报警'], '发现家中天然气泄漏，下列做法正确的是'],
        ['c', '检验气体的纯度', ['检验气体的密度', '闻气味', '通入水中'], '点燃甲烷等可燃性气体前，必须先']
      ],
      ex: ['CH₄+2O₂ —点燃→ CO₂+2H₂O；氧气不足 → 不完全燃烧产生炭黑，调大进风口；燃气泄漏先关阀开窗，禁开关电器；点燃可燃性气体前必须验纯。'] },
    { q: '氢能是最理想的清洁能源，按制取方式可分为「绿氢」「灰氢」等。',
      fs: [
        ['c', '燃烧产物只有水，不污染空气，且热值高', ['制取容易、成本低', '燃烧放出的热量很少', '常温下是固体，便于储存'], '氢气作为燃料最突出的优点是'],
        ['c', '煤、石油、天然气', ['氢气、酒精、沼气', '太阳能、风能、水能', '木材、秸秆、木炭'], '下列属于化石燃料的是'],
        ['e', '2H₂O=2H₂↑+O₂↑（通电）', '电解水制氢的化学方程式', { conds: [['通电']], mark: '↑' }],
        ['c', '制取过程中利用可再生能源，不排放二氧化碳，更环保', ['制取成本一定比灰氢低', '制取过程不需要消耗能量', '制得的氢气比灰氢更轻'], '与用煤、天然气制氢（灰氢）相比，绿氢的优点是']
      ],
      ex: ['氢气燃烧只生成水、热值高；三大化石燃料：煤、石油、天然气；电解水 2H₂O —通电→ 2H₂↑+O₂↑；绿氢用太阳能、风能发电制氢，不排 CO₂。'] },
    { q: '探究影响过氧化氢分解快慢的因素：每次取 20 mL 过氧化氢溶液，记录收集 50 mL 氧气所需时间（单位：s）：实验1：5%、20℃、无催化剂 → 120；实验2：5%、20℃、MnO₂ → 22；实验3：10%、20℃、无催化剂 → 60；实验4：10%、40℃、无催化剂 → t；实验5：10%、60℃、无催化剂 → 20。',
      fs: [
        ['c', '过氧化氢溶液的浓度、温度、是否加入催化剂', ['只有浓度和温度', '只有温度和催化剂', '只有浓度和催化剂'], '该小组研究了哪些因素对反应快慢的影响'],
        ['n', 20, 't 应大于', 's', 0.01],
        ['n', 60, 't 应小于', 's', 0.01],
        ['c', '相同条件下，加入 MnO₂ 能加快过氧化氢分解速率', ['MnO₂ 使生成氧气的总量增多', 'MnO₂ 是反应物，反应后质量减少', '不加 MnO₂ 时过氧化氢不分解'], '由实验 1、2 可得出的结论是']
      ],
      ex: ['实验 1/2 比催化剂，1/3 比浓度，3/4/5 比温度，共三个因素；同为 10% 无催化剂：40℃ 比 60℃（20 s）慢 → t > 20，比 20℃（60 s）快 → t < 60；实验 1、2 说明 MnO₂ 加快反应速率但不改变产量。'] },
    { q: '用红磷燃烧测定空气中氧气含量（集气瓶带弹簧夹与导管）。瓶内压强随时间变化：点燃红磷后先迅速增大，随后逐渐减小到低于初始值，冷却后打开弹簧夹，压强回升。',
      fs: [
        ['c', '红磷燃烧放热，瓶内气体温度升高、体积膨胀，压强增大', ['红磷燃烧消耗了氧气', '生成的白烟占据体积', '瓶内生成了新的气体'], '红磷燃烧初期瓶内压强增大的原因是'],
        ['c', '氧气被消耗，气体减少，且温度逐渐恢复到室温', ['氮气被消耗', '瓶内气体全部消失', '水倒吸入瓶内导致压强减小'], '红磷燃烧后瓶内压强减小的主要原因是'],
        ['c', '红磷量不足，氧气没有耗尽', ['红磷过量', '点燃红磷后立即伸入集气瓶并塞紧', '冷却到室温后再打开弹簧夹'], '下列操作会导致测得氧气体积分数偏小的是'],
        ['e', '4P+5O₂=2P₂O₅（点燃）', '红磷燃烧的化学方程式', { conds: [['点燃']] }]
      ],
      ex: ['先升：燃烧放热使气体膨胀；后降：氧气被消耗且温度恢复；结果偏小的原因：红磷不足、装置漏气、未冷却就打开弹簧夹；4P+5O₂ —点燃→ 2P₂O₅。'] }
  ];
  var genCompre4 = compGen('fuel.compre4', 'compre4', '综合填空④·燃烧与能量', COMPRE4,
    '这一组对应真实卷 Q16/Q17：燃烧三条件对照实验、灭火与防爆、燃料与能源、控制变量表格（因素 + t 范围上下夹逼）、压强曲线「先升后降」的原因与误差分析。',
    ['综合填空', '燃烧与能量', 'Q16/Q17 题型']);

  /* ---- 综合填空⑤·金属冶炼与探究（对应 12月月考 Q17、金属单元）---- */
  var COMPRE5 = [
    { q: '用 CO 还原 Fe₂O₃ 的装置：玻璃管内红色固体逐渐变成黑色，澄清石灰水变浑浊。',
      fs: [
        ['e', '3CO+Fe₂O₃=2Fe+3CO₂（高温）', 'CO 还原 Fe₂O₃ 的化学方程式', { conds: [['高温']] }],
        ['c', '排尽装置内空气，防止 CO 与空气混合加热时发生爆炸', ['检验装置的气密性', '使 CO 充分燃烧', '防止生成的铁被氧化'], '实验开始前先通一段时间 CO 的目的是'],
        ['c', '有二氧化碳生成', ['有一氧化碳生成', '有铁生成', '反应放热'], '澄清石灰水变浑浊说明'],
        ['c', '防止生成的铁在高温下被重新氧化，并防止澄清石灰水倒吸', ['使 CO 充分反应', '检验生成的 CO₂', '加快装置冷却'], '实验结束时应先停止加热，继续通 CO 直到玻璃管冷却，目的是'],
        ['c', '点燃或用气球收集，防止 CO 污染空气', ['直接排放到空气中', '通入澄清石灰水中吸收', '用水吸收'], '尾气中可能含有 CO，正确处理方法是']
      ],
      ex: ['3CO+Fe₂O₃ —高温→ 2Fe+3CO₂；先通气排尽空气防爆炸；石灰水变浑浊证明生成 CO₂；结束继续通 CO 防铁被氧化、防倒吸；CO 有毒不能直接排放，要点燃或收集。'] },
    { q: '乙同学认为 CO 还原 Fe₂O₃ 后的黑色固体还可能是 Fe₃O₄。资料：Fe 能与稀盐酸反应放出 H₂；Fe₃O₄ 几乎不溶于稀盐酸，能被磁铁吸引。',
      fs: [
        ['c', '取样品加足量稀盐酸，有气泡产生；充分反应后过滤，滤渣能被磁铁吸引', ['取样品在空气中充分灼烧，观察颜色变化', '取样品加足量水溶解后过滤', '取样品加稀盐酸后观察溶液是否变黄'], '检验黑色固体中同时含有 Fe 和 Fe₃O₄ 的方案是'],
        ['n', 33.6, '若 48.0 g Fe₂O₃ 完全还原，理论上得到铁的质量是', 'g', 0.011],
        ['c', '铁矿石、焦炭、石灰石、空气', ['铁矿石、一氧化碳、石灰石、空气', '氧化铁、木炭、水、空气', '铁矿石、氢气、石灰石、水'], '工业炼铁的主要原料是'],
        ['c', '燃烧提供热量，并生成还原剂 CO', ['只作燃料提供热量', '作催化剂', '提供氧气'], '高炉炼铁中焦炭的作用是'],
        ['n', 56, '用含 Fe₂O₃ 80% 的赤铁矿 100 t，理论上可炼得铁的质量是', 't', 0.1]
      ],
      ex: ['Fe 与盐酸反应有气泡、Fe₃O₄ 不溶且能被磁铁吸引；48.0×112/160 = 33.6 g；炼铁原料：铁矿石、焦炭、石灰石、空气；焦炭既供热又生成 CO；100×80%×112/160 = 56 t。'] },
    { q: '向硝酸银和硝酸铜的混合溶液中加入一定量铁粉，充分反应后过滤，得到滤渣和滤液。',
      fs: [
        ['c', '硝酸银（AgNO₃）', ['硝酸铜（Cu(NO₃)₂）', '水', '两种溶质同时等量反应'], '铁粉首先与哪种物质反应'],
        ['c', '银和铜', ['只有银', '只有铜', '银、铜和铁'], '若滤液呈浅绿色，则滤渣中一定含有'],
        ['e', 'Fe+2AgNO₃=Fe(NO₃)₂+2Ag', '铁与硝酸银溶液反应的化学方程式', {}],
        ['c', '滤渣中含有铁，铁粉过量', ['滤渣中只含银', '滤液中含有硝酸银', '铁粉不足'], '若向滤渣中滴加稀盐酸有气泡产生，说明']
      ],
      ex: ['活动性 Fe > Cu > Ag，铁先置换银再置换铜；滤液浅绿色说明有 Fe²⁺，铁已反应完，滤渣一定含 Ag、Cu（可能含 Fe）；Fe+2AgNO₃=Fe(NO₃)₂+2Ag；滤渣加盐酸有气泡说明铁过量。'] },
    { q: '铁钉在潮湿空气中容易生锈，铁锈的主要成分是 Fe₂O₃·xH₂O。',
      fs: [
        ['c', '铁与氧气和水同时接触', ['只与氧气接触', '只与水接触', '只需要高温'], '铁生锈的条件是'],
        ['c', '制成不锈钢', ['涂油', '刷漆', '电镀'], '下列防锈方法中，原理与其他三种不同的是'],
        ['e', 'Fe₂O₃+6HCl=2FeCl₃+3H₂O', '用稀盐酸除去铁锈（Fe₂O₃）的化学方程式', {}],
        ['c', '铁也会与稀盐酸反应', ['盐酸会挥发', '铁锈不与盐酸反应', '会生成有毒气体'], '除锈时不能把铁制品长时间浸泡在稀盐酸中，原因是']
      ],
      ex: ['铁生锈需氧气和水同时接触；制成不锈钢改变内部结构，涂油/刷漆/电镀都是隔绝氧气和水；Fe₂O₃+6HCl=2FeCl₃+3H₂O（生成 +3 价铁）；铁会继续与盐酸反应。'] },
    { q: '用 CO 还原 48.0 g Fe₂O₃，热分析仪测得固体质量随温度变化：约 450℃ 降至 46.4 g，约 600℃ 降至 43.2 g，约 800℃ 以后稳定在 x g。',
      fs: [
        ['c', 'Fe₃O₄', ['FeO', 'Fe', 'Fe₂O₃'], '约 450℃ 时所得固体是'],
        ['n', 33.6, 'x 的值是（保留一位小数）', 'g', 0.011],
        ['c', '800℃', ['400℃', '500℃', '600℃'], '用 CO 炼铁，温度应不低于'],
        ['c', '稀盐酸（有气泡产生，溶液变浅绿色）', ['澄清石灰水', '蒸馏水', '酚酞溶液'], '要确认最终得到的黑色固体是铁，可用的试剂是']
      ],
      ex: ['热重平台：Fe₂O₃（48.0 g）→ Fe₃O₄（约 46.4 g）→ FeO（约 43.2 g）→ Fe（800℃ 以后）；x = 48.0×112/160 = 33.6 g；铁与稀盐酸反应有气泡、溶液变浅绿色。'] }
  ];
  var genCompre5 = compGen('metal.compre5', 'compre5', '综合填空⑤·金属冶炼与探究', COMPRE5,
    '这一组对应 12 月月考 Q17 与金属单元：CO 还原实验操作顺序（先通气防爆、后停热防氧化、尾气处理）、资料型检验、炼铁原料与计算、金属活动性滤液滤渣、铁生锈与除锈、热重曲线。',
    ['综合填空', '金属冶炼与探究', 'Q17 题型']);

  var MODULES = [
    { id: 'intro', name: '① 走进化学世界', icon: '🔬', desc: '物质的变化与性质、实验基本操作、科学探究、事故处理。', kinds: [
      { id: 'change', name: '化学变化判断', gen: genChange },
      { id: 'property', name: '物理/化学性质', gen: genProperty },
      { id: 'labbasic', name: '基本实验操作', gen: genLabBasic },
      { id: 'labfill', name: '实验基本操作填空', gen: genLabFill },
      { id: 'opfig', name: '操作正误（看图）', gen: genOpFig },
      { id: 'inquiry', name: '科学探究环节', gen: genInquiry },
      { id: 'accident', name: '实验事故处理', gen: genLabAccident },
      { id: 'history', name: '化学史与科学家', gen: genHistory },
      { id: 'classify', name: '物质分类判断', gen: genIntroClassify },
      { id: 'colorclass', name: '物质颜色与分类', gen: genColorClass },
      { id: 'opname', name: '实验操作名称', gen: genOpName },
      { id: 'labor', name: '劳动项目中的化学', gen: genLabor },
      { id: 'experfig', name: '四图实验说法判断', gen: genExperFig }
    ] },
    { id: 'air', name: '② 空气和氧气', icon: '💨', desc: '空气成分、氧气含量测定、氧气性质与制取、空气质量。', kinds: [
      { id: 'comp', name: '空气的成分', gen: genAirComp },
      { id: 'measure', name: '氧气含量测定', gen: genO2Measure },
      { id: 'o2prop', name: '氧气的化学性质', gen: genO2Prop },
      { id: 'o2prep', name: '氧气的制取', gen: genO2Prep },
      { id: 'breath', name: '吸入与呼出气体', gen: genBreath },
      { id: 'pollution', name: '空气污染', gen: genAirPollution },
      { id: 'aqi', name: '空气质量与环保', gen: genAqi },
      { id: 'safety', name: '安全常识与事故处理', gen: genSafety },
      { id: 'diffusion', name: '分子运动与白烟位置', gen: genDiffusion }
    ] },
    { id: 'struct', name: '③ 物质构成的奥秘', icon: '⚛', desc: '分子原子、原子结构、元素符号、离子符号、周期表、微观图。', kinds: [
      { id: 'molatom', name: '分子与原子', gen: genMoleculeAtom },
      { id: 'atom', name: '原子的构成', gen: genAtomStruct },
      { id: 'symbol', name: '元素符号', gen: genElementSymbol },
      { id: 'ion', name: '离子符号', gen: genIon },
      { id: 'cons', name: '物质的微观构成', gen: genConstituent },
      { id: 'diagram', name: '微粒结构示意图', gen: genStructDiagram },
      { id: 'micsvg', name: '微观粒子示意图', gen: genMicSvg },
      { id: 'ptable', name: '元素周期表单元格', gen: genPtable },
      { id: 'ioncount', name: '离子核外电子数', gen: genIonCount },
      { id: 'atomfig', name: '原子结构示意图判读', gen: genAtomFig }
    ] },
    { id: 'water', name: '④ 自然界的水', icon: '💧', desc: '水的净化、硬水软水、电解水、化学式、化合价、相对分子质量。', kinds: [
      { id: 'purify', name: '水的净化', gen: genWaterPurify },
      { id: 'hardsoft', name: '硬水与软水', gen: genHardSoft },
      { id: 'electro', name: '电解水', gen: genElectrolysis },
      { id: 'formula', name: '化学式的书写', gen: genFormulaWrite },
      { id: 'valence', name: '化合价计算', gen: genValenceCalc },
      { id: 'mr', name: '相对分子质量', gen: genRelMass },
      { id: 'mf', name: '元素质量分数', gen: genMassFraction },
      { id: 'microexplain', name: '宏观现象的微观解释', gen: genMicroExplain },
      { id: 'microfill', name: '微观解释关键词填空', gen: genMicroFill },
      { id: 'electrodesign', name: '电解水实验与组成探究', gen: genElectroDesign },
      { id: 'compre2', name: '综合填空②·水与微观', gen: genCompre2 }
    ] },
    { id: 'eq', name: '⑤ 化学反应的定量关系', icon: '⚖', desc: '质量守恒、方程式书写配平、反应类型、根据方程式的计算。', kinds: [
      { id: 'conservation', name: '质量守恒定律', gen: genConservation },
      { id: 'balance', name: '方程式配平', gen: genBalance },
      { id: 'judge', name: '书写正误', gen: genEquationJudge },
      { id: 'rtype', name: '四种基本反应类型', gen: genRtype },
      { id: 'unknown', name: '推未知化学式', gen: genUnknown },
      { id: 'eqcalc', name: '根据方程式计算', gen: genEquationCalc },
      { id: 'impure', name: '含杂质计算', gen: genImpure },
      { id: 'reactionmicro', name: '微观反应示意图与催化剂', gen: genReactionMicro },
      { id: 'table', name: '控制变量实验表格补全', gen: genEqTable },
      { id: 'eqwrite', name: '化学方程式默写', gen: genEqWrite },
      { id: 'eqcorrect', name: '化学方程式改错', gen: genEqCorrect },
      { id: 'calcstep', name: '根据方程式计算·分步', gen: genCalcStep },
      { id: 'tablerange', name: '控制变量表格与取值范围', gen: genTableRange },
      { id: 'multicurve', name: '多曲线对比结论', gen: genMultiCurve },
      { id: 'compre1', name: '综合填空①·元素与化学式', gen: genCompre1 }
    ] },
    { id: 'carbon', name: '⑥ 碳和碳的氧化物', icon: '⬛', desc: '碳单质、二氧化碳制取与性质、一氧化碳、碳循环与低碳。', kinds: [
      { id: 'allotrope', name: '碳的单质', gen: genCarbonAllotrope },
      { id: 'creduce', name: '碳的化学性质', gen: genCreduce },
      { id: 'co2', name: '二氧化碳', gen: genCO2 },
      { id: 'co2dev', name: '制取与收集装置', gen: genCO2Dev },
      { id: 'co', name: '一氧化碳', gen: genCO },
      { id: 'gasdiff', name: '气体的鉴别与除杂', gen: genGasDiff },
      { id: 'lowcarbon', name: '碳循环与低碳', gen: genLowCarbon },
      { id: 'co2setup', name: '二氧化碳制取与性质综合', gen: genCo2Setup },
      { id: 'flowchart', name: '工艺流程图（循环物质与流程反应）', gen: genFlowchart },
      { id: 'compre3', name: '综合填空③·气体制取与性质实验', gen: genCompre3 }
    ] },
    { id: 'fuel', name: '⑦ 能源的合理利用与开发', icon: '🔥', desc: '燃烧条件与灭火、着火点辨析、爆炸与安全、能源与能量变化。', kinds: [
      { id: 'combustion', name: '燃烧与灭火', gen: genCombustion },
      { id: 'ignite', name: '着火点与灭火原理', gen: genIgnite },
      { id: 'explode', name: '爆炸与安全', gen: genExplode },
      { id: 'slowox', name: '缓慢氧化与自燃', gen: genSlowOx },
      { id: 'fuel', name: '燃料与能源', gen: genFuel },
      { id: 'heat', name: '能量变化', gen: genHeat },
      { id: 'pressurecurve', name: '压强传感器曲线（三颈烧瓶）', gen: genPressureCurve },
      { id: 'compre4', name: '综合填空④·燃烧与能量', gen: genCompre4 }
    ] },
    { id: 'metal', name: '⑧ 金属和金属材料', icon: '🔩', desc: '合金、金属化学性质、活动性顺序、锈蚀与冶炼、滤液滤渣。', kinds: [
      { id: 'prop', name: '金属材料与合金', gen: genMetalProp },
      { id: 'mo2', name: '金属与氧气', gen: genMetalO2 },
      { id: 'macid', name: '金属与酸', gen: genMetalAcid },
      { id: 'msalt', name: '金属与盐溶液', gen: genMSalt },
      { id: 'activity', name: '活动性顺序', gen: genActivity },
      { id: 'mdesign', name: '活动性探究方案', gen: genMDesign },
      { id: 'filtrate', name: '滤液与滤渣', gen: genFiltrate },
      { id: 'rust', name: '锈蚀与防护', gen: genRust },
      { id: 'derust', name: '除锈与氧化物', gen: genDeRust },
      { id: 'refine', name: '金属的冶炼', gen: genRefining },
      { id: 'tgacurve', name: '热重曲线（固体质量-温度）', gen: genTgaCurve },
      { id: 'inspectdesign', name: '资料型检验方案设计', gen: genInspectDesign },
      { id: 'compre5', name: '综合填空⑤·金属冶炼与探究', gen: genCompre5 }
    ] },
    { id: 'sol', name: '⑨ 溶液', icon: '🥤', desc: '溶液的形成、饱和溶液、溶解度与曲线、质量分数、配制与结晶。', kinds: [
      { id: 'form', name: '溶液的形成', gen: genSolutionForm },
      { id: 'emulsify', name: '乳化与洗涤', gen: genEmulsify },
      { id: 'sat', name: '饱和溶液', gen: genSaturation },
      { id: 'solub', name: '溶解度', gen: genSolubility },
      { id: 'curvediss', name: '溶解度曲线读图', gen: genCurveDiss },
      { id: 'crystal', name: '蒸发/降温结晶', gen: genCrystal },
      { id: 'heatdiss', name: '溶解吸放热', gen: genHeatDiss },
      { id: 'smf', name: '质量分数计算', gen: genMassFracSol },
      { id: 'config', name: '配制一定浓度溶液', gen: genConfig },
      { id: 'dilute', name: '溶液的稀释', gen: genDilution }
    ] },
    { id: 'ab', name: '⑩ 常见的酸、碱、盐', icon: '🧪', desc: '酸碱性与 pH、常见的酸和碱、变质检验、盐与化肥、鉴别除杂、粗盐提纯。', kinds: [
      { id: 'indicator', name: '酸碱指示剂', gen: genIndicator },
      { id: 'acidelec', name: '酸碱性本质', gen: genAcidElec },
      { id: 'ph', name: 'pH 与酸碱性', gen: genPH },
      { id: 'acid', name: '常见的酸', gen: genAcidProp },
      { id: 'concacid', name: '浓酸的性质', gen: genConcAcid },
      { id: 'base', name: '常见的碱', gen: genBaseProp },
      { id: 'deteriorate', name: '变质检验', gen: genDeteriorate },
      { id: 'neutral', name: '中和反应', gen: genNeutral },
      { id: 'soil', name: '土壤与化肥', gen: genSoil },
      { id: 'identify', name: '鉴别与除杂', gen: genIdentify },
      { id: 'common', name: '常见的盐', gen: genCommonSalt },
      { id: 'decomp', name: '复分解反应', gen: genDoubleDecomp },
      { id: 'precip', name: '沉淀与复分解条件', gen: genPrecip },
      { id: 'carbonate', name: '碳酸盐检验', gen: genCarbonate },
      { id: 'crudesalt', name: '粗盐提纯', gen: genCrudeSalt },
      { id: 'fert', name: '化学肥料', gen: genFertilizer },
      { id: 'nh4', name: '铵态氮肥检验', gen: genNH4Test },
      { id: 'classify', name: '物质分类（填汉字）', gen: genClassify },
      { id: 'plan', name: '实验方案能否达到目的', gen: genPlan }
    ] },
    { id: 'life', name: '⑪ 化学与社会', icon: '🍎', desc: '营养素、元素与健康、有机物判断、材料与纤维、食品安全。', kinds: [
      { id: 'nutrient', name: '营养物质', gen: genNutrient },
      { id: 'healthelem', name: '元素与健康', gen: genElementHealth },
      { id: 'organic', name: '有机物与无机物', gen: genOrganic },
      { id: 'fiber', name: '纤维与材料鉴别', gen: genFiber },
      { id: 'material', name: '有机合成材料', gen: genMaterial },
      { id: 'harmful', name: '食品安全', gen: genHarmful },
      { id: 'fmean', name: '化学式意义/质量分数', gen: genFMean },
      { id: 'deterioration', name: '变质探究与图像判断', gen: genDeterioration }
    ] }
  ];
  /* ---------- 题库容量（2026-11-23）----------
     每个题型的「不重复题干数」，口径 = kernel.js 的 sigOf（kind + 题干前 40 字），
     与作答记录 qid 同一把尺子 —— 分母和分子必须是同一个口径，否则覆盖率永远到不了 100%。
     由 seed 扫描 1..6000 饱和得出；页面据此算「已做 a / 总 b」的覆盖比例。
     -1 = 不设上限，三类：纯数字随机（sol.smf 质量分数计算 / sol.dilute 稀释）、
     排列组合（intro.opfig 四图顺序）、元素×问法组合（struct.diagram 结构示意图）——
     这类只统计练了几道，不给覆盖百分比，否则永远到不了 100%。
     改题/加题后这张表会漂移：`node 化学/题库工具/check-flash.mjs pools` 会重扫并比对，
     不一致时按打印出的新数字改这里，不要手估。 */
  var POOLS = {
    /* ① 走进化学世界 */
    'intro.change': 2, 'intro.property': 2, 'intro.labbasic': 6, 'intro.labfill': 11, 'intro.opfig': -1, 'intro.inquiry': 6,
    'intro.accident': 4, 'intro.history': 7, 'intro.classify': 8, 'intro.colorclass': 8, 'intro.opname': 8, 'intro.labor': 11,
    'intro.experfig': 6,
    /* ② 空气和氧气 */
    'air.comp': 3, 'air.measure': 4, 'air.o2prop': 4, 'air.o2prep': 4, 'air.breath': 5, 'air.pollution': 3,
    'air.aqi': 5, 'air.safety': 7, 'air.diffusion': 6,
    /* ③ 物质构成的奥秘 */
    'struct.molatom': 6, 'struct.atom': 33, 'struct.symbol': 8, 'struct.ion': 10, 'struct.cons': 4, 'struct.diagram': -1,
    'struct.micsvg': 3, 'struct.ptable': 7, 'struct.ioncount': 12, 'struct.atomfig': 7,
    /* ④ 自然界的水 */
    'water.purify': 6, 'water.hardsoft': 6, 'water.electro': 4, 'water.formula': 8, 'water.valence': 8, 'water.mr': 11,
    'water.mf': 6, 'water.microexplain': 8, 'water.microfill': 10, 'water.electrodesign': 7, 'water.compre2': 5,
    /* ⑤ 化学反应的定量关系 */
    'eq.conservation': 4, 'eq.balance': 8, 'eq.judge': 6, 'eq.rtype': 6, 'eq.unknown': 7, 'eq.eqcalc': 8,
    'eq.impure': 16, 'eq.reactionmicro': 6, 'eq.table': 6, 'eq.eqwrite': 32, 'eq.eqcorrect': 12, 'eq.calcstep': 8,
    'eq.tablerange': 6, 'eq.multicurve': 7, 'eq.compre1': 5,
    /* ⑥ 碳和碳的氧化物 */
    'carbon.allotrope': 6, 'carbon.creduce': 6, 'carbon.co2': 4, 'carbon.co2dev': 8, 'carbon.co': 5, 'carbon.gasdiff': 5,
    'carbon.lowcarbon': 5, 'carbon.co2setup': 7, 'carbon.flowchart': 6, 'carbon.compre3': 5,
    /* ⑦ 能源的合理利用与开发 */
    'fuel.combustion': 6, 'fuel.ignite': 6, 'fuel.explode': 5, 'fuel.slowox': 5, 'fuel.fuel': 6, 'fuel.heat': 5,
    'fuel.pressurecurve': 6, 'fuel.compre4': 5,
    /* ⑧ 金属和金属材料 */
    'metal.prop': 4, 'metal.mo2': 6, 'metal.macid': 5, 'metal.msalt': 6, 'metal.activity': 5, 'metal.mdesign': 5,
    'metal.filtrate': 5, 'metal.rust': 5, 'metal.derust': 5, 'metal.refine': 5, 'metal.tgacurve': 6, 'metal.inspectdesign': 8,
    'metal.compre5': 5,
    /* ⑨ 溶液 */
    'sol.form': 4, 'sol.emulsify': 5, 'sol.sat': 3, 'sol.solub': 4, 'sol.curvediss': 6, 'sol.crystal': 5,
    'sol.heatdiss': 6, 'sol.smf': -1, 'sol.config': 64, 'sol.dilute': -1,
    /* ⑩ 常见的酸、碱、盐 */
    'ab.indicator': 4, 'ab.acidelec': 5, 'ab.ph': 3, 'ab.acid': 4, 'ab.concacid': 6, 'ab.base': 4,
    'ab.deteriorate': 5, 'ab.neutral': 3, 'ab.soil': 6, 'ab.identify': 6, 'ab.common': 4, 'ab.decomp': 3,
    'ab.precip': 5, 'ab.carbonate': 6, 'ab.crudesalt': 6, 'ab.fert': 4, 'ab.nh4': 3, 'ab.classify': 9,
    'ab.plan': 7,
    /* ⑪ 化学与社会 */
    'life.nutrient': 4, 'life.healthelem': 4, 'life.organic': 5, 'life.fiber': 5, 'life.material': 4, 'life.harmful': 5,
    'life.fmean': 5, 'life.deterioration': 6
  };

  /* ---------- 题目情境数（2026-11-23）----------
     覆盖率的正确分母：把题干里的数字抹平后去重。物理/数学的题库里同一个情境会换
     十几次数值（热量计算 270 条题干只有 3 个情境），拿题干数当分母，覆盖率永远
     涨不动，也看不出真实薄弱点。SKELS = 每个题型的「不同情境数」，由 seed 扫描
     按同一把尺子得出；-1 = 不设上限，页面只报练过几个情境，不给百分比。
     改题后跑 `check-*.mjs pools` 会重扫并逐项比对。 */
  var SKELS = {
    /* ① 走进化学世界 */
    'intro.change': 2, 'intro.property': 2, 'intro.labbasic': 6, 'intro.labfill': 11, 'intro.opfig': -1, 'intro.inquiry': 6,
    'intro.accident': 4, 'intro.history': 7, 'intro.classify': 8, 'intro.colorclass': 8, 'intro.opname': 8, 'intro.labor': 11,
    'intro.experfig': 6,
    /* ② 空气和氧气 */
    'air.comp': 2, 'air.measure': 4, 'air.o2prop': 4, 'air.o2prep': 4, 'air.breath': 5, 'air.pollution': 3,
    'air.aqi': 5, 'air.safety': 7, 'air.diffusion': 6,
    /* ③ 物质构成的奥秘 */
    'struct.molatom': 6, 'struct.atom': 33, 'struct.symbol': 8, 'struct.ion': 10, 'struct.cons': 4, 'struct.diagram': -1,
    'struct.micsvg': 3, 'struct.ptable': 7, 'struct.ioncount': 12, 'struct.atomfig': 7,
    /* ④ 自然界的水 */
    'water.purify': 6, 'water.hardsoft': 6, 'water.electro': 4, 'water.formula': 8, 'water.valence': 8, 'water.mr': 11,
    'water.mf': 6, 'water.microexplain': 8, 'water.microfill': 10, 'water.electrodesign': 7, 'water.compre2': 5,
    /* ⑤ 化学反应的定量关系 */
    'eq.conservation': 4, 'eq.balance': 8, 'eq.judge': 6, 'eq.rtype': 6, 'eq.unknown': 7, 'eq.eqcalc': 8,
    'eq.impure': 2, 'eq.reactionmicro': 6, 'eq.table': 6, 'eq.eqwrite': 32, 'eq.eqcorrect': 12, 'eq.calcstep': 8,
    'eq.tablerange': 6, 'eq.multicurve': 7, 'eq.compre1': 5,
    /* ⑥ 碳和碳的氧化物 */
    'carbon.allotrope': 6, 'carbon.creduce': 6, 'carbon.co2': 4, 'carbon.co2dev': 8, 'carbon.co': 5, 'carbon.gasdiff': 5,
    'carbon.lowcarbon': 5, 'carbon.co2setup': 7, 'carbon.flowchart': 6, 'carbon.compre3': 5,
    /* ⑦ 能源的合理利用与开发 */
    'fuel.combustion': 6, 'fuel.ignite': 6, 'fuel.explode': 5, 'fuel.slowox': 5, 'fuel.fuel': 6, 'fuel.heat': 5,
    'fuel.pressurecurve': 6, 'fuel.compre4': 5,
    /* ⑧ 金属和金属材料 */
    'metal.prop': 4, 'metal.mo2': 6, 'metal.macid': 5, 'metal.msalt': 6, 'metal.activity': 5, 'metal.mdesign': 5,
    'metal.filtrate': 5, 'metal.rust': 5, 'metal.derust': 5, 'metal.refine': 5, 'metal.tgacurve': 1, 'metal.inspectdesign': 8,
    'metal.compre5': 5,
    /* ⑨ 溶液 */
    'sol.form': 4, 'sol.emulsify': 5, 'sol.sat': 3, 'sol.solub': 4, 'sol.curvediss': 6, 'sol.crystal': 5,
    'sol.heatdiss': 6, 'sol.smf': -1, 'sol.config': 1, 'sol.dilute': -1,
    /* ⑩ 常见的酸、碱、盐 */
    'ab.indicator': 4, 'ab.acidelec': 5, 'ab.ph': 3, 'ab.acid': 4, 'ab.concacid': 6, 'ab.base': 4,
    'ab.deteriorate': 5, 'ab.neutral': 3, 'ab.soil': 6, 'ab.identify': 6, 'ab.common': 4, 'ab.decomp': 3,
    'ab.precip': 5, 'ab.carbonate': 6, 'ab.crudesalt': 6, 'ab.fert': 4, 'ab.nh4': 3, 'ab.classify': 9,
    'ab.plan': 7,
    /* ⑪ 化学与社会 */
    'life.nutrient': 4, 'life.healthelem': 4, 'life.organic': 5, 'life.fiber': 5, 'life.material': 4, 'life.harmful': 5,
    'life.fmean': 5, 'life.deterioration': 6
  };
  MODULES.forEach(function (m) {
    m.kinds.forEach(function (k) {
      var p = POOLS[m.id + '.' + k.id];
      k.pool = (p == null ? 0 : p);   /* 0 = 未登记（页面按“不限”处理，别静默当 0 题） */
    });
  });
  function kindPool(modId, kindId) {
    var m = moduleById(modId);
    if (!m) return 0;
    for (var i = 0; i < m.kinds.length; i++) if (m.kinds[i].id === kindId) return m.kinds[i].pool || 0;
    return 0;
  }

  function kindSkel(modId, kindId) {
    var s = SKELS[modId + '.' + kindId];
    return s == null ? 0 : s;
  }

  var ALL_KINDS = (function () {
    var a = [];
    MODULES.forEach(function (m) { m.kinds.forEach(function (k) { a.push({ mod: m.id, kind: k.id, name: k.name, gen: k.gen, pool: k.pool }); }); });
    return a;
  })();

  /* 2024 新版教材把原⑩酸和碱 + ⑪盐 化肥 合并为⑩常见的酸、碱、盐。
     旧深链 #view=mod&m=salt 与旧记录里的 mod='salt' 通过别名继续可用，
     错题键（含 mod）因此不会因为合并而错位。 */
  var MOD_ALIAS = { salt: 'ab' };
  function moduleById(id) {
    id = MOD_ALIAS[id] || id;
    for (var i = 0; i < MODULES.length; i++) if (MODULES[i].id === id) return MODULES[i];
    return null;
  }

  /* ---------- 出题：gen(modId, kindId, seed) ---------- */
  function gen(modId, kindId, seed) {
    var r = mulberry32((seed >>> 0) || 1);
    var k = null;
    if (modId && kindId) {
      var m = moduleById(modId);
      if (m) for (var i = 0; i < m.kinds.length; i++) if (m.kinds[i].id === kindId) { k = m.kinds[i]; break; }
    }
    if (!k) k = pick(r, ALL_KINDS);
    var q = k.gen(r);
    q.mod = modId || k.mod;
    q.kind = kindId || k.id;
    q.kindName = k.name;
    q.modName = (moduleById(q.mod) || {}).name || '';
    return q;
  }

  /* ---------- 自检：批量跑生成器，断言题面 / 答案 / 判分 ---------- */
  function selfTest(N) {
    var fails = [], count = 0;
    ALL_KINDS.forEach(function (k) {
      for (var i = 0; i < N; i++) {
        var seed = ((k.mod.length * 131 + k.kind.length * 17 + i * 2654435761) >>> 0) || 1;
        var q;
        try { q = gen(k.mod, k.kind, seed); }
        catch (e) { fails.push(k.mod + '.' + k.kind + ' 生成器异常: ' + e.message); continue; }
        count++;
        var tag = k.mod + '.' + k.kind + '#' + i;
        if (!q.prompt || /undefined|\bNaN\b|\[object/.test(q.prompt)) fails.push(tag + ' 题干异常: ' + q.prompt);
        if (!q.fields || !q.fields.length) { fails.push(tag + ' 无字段'); continue; }
        if (!q.tip || !Array.isArray(q.explain) || !q.explain.length || !Array.isArray(q.kp) || !q.kp.length) fails.push(tag + ' 解析/考点缺失（explain、kp 必须是数组）');
        q.fields.forEach(function (f, fi) {
          if (f.type === 'choice') {
            if (!f.options || f.options.length < 2) fails.push(tag + ' 选项不足');
            if (!(f.ans >= 0 && f.ans < f.options.length)) fails.push(tag + ' 正确项下标越界');
            if (new Set(f.options).size !== f.options.length) fails.push(tag + ' 选项重复: ' + f.options.join('/'));
          } else if (f.type === 'num') {
            if (!isFinite(f.ans)) fails.push(tag + ' 数值答案非有限数');
          } else if (f.type === 'text' || f.type === 'eq') {
            if (!f.ans || !String(f.ans).trim()) fails.push(tag + ' 文本答案为空');
          } else fails.push(tag + ' 非法字段类型 ' + f.type);
        });
        /* 正确解必须判对（choice 用下标，num/text 用答案文本） */
        var right = q.fields.map(function (f) { return f.type === 'choice' ? f.ans : ansText(f); });
        var jr = judge(q, right);
        if (!jr.ok) fails.push(tag + ' 正确解未判对 ' + JSON.stringify(right) + ' => ' + JSON.stringify(jr.res));
        /* 明显错误解必须判错 */
        var wrong = q.fields.map(function (f) {
          if (f.type === 'choice') return f.options[(f.ans + 1) % f.options.length];
          if (f.type === 'num') return '__bad__';
          return '__zzz_bad__';
        });
        if (judge(q, wrong).ok) fails.push(tag + ' 错误解被判对');
      }
    });
    return { count: count, fails: fails, kinds: ALL_KINDS.length, modules: MODULES.length };
  }

  return {
    VERSION: VERSION, DAY: DAY, modules: MODULES, allKinds: ALL_KINDS,
    gen: gen, judge: judge, ansText: ansText, parseNum: parseNum, normChem: normChem,
    moduleById: moduleById, selfTest: selfTest, kindPool: kindPool, kindSkel: kindSkel
  };
})();
