/* =====================================================================
   数学闪练卡 · 纯逻辑层（不碰 DOM，可在 node 里单测）
   题库全部参数化生成：没有固定答案可背，题量无限。
   ===================================================================== */
var MT = (function () {
  'use strict';

  var VERSION = 1;
  var DAY = 86400000;

  /* ---------- 随机数：可复现（同一 seed 同一题，方便排错） ---------- */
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

  /* ---------- 数字与字符串 ---------- */
  /* 手写/输入法常输出的分数字符（½ ⅓ …），直接认 */
  var VULGAR = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8, '⅙': 1 / 6, '⅚': 5 / 6, '⅐': 1 / 7, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875, '⅑': 1 / 9, '⅒': 0.1 };
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function d(n) { return String(n).replace('-', '−'); }
  function frac(x) {
    if (!isFinite(x)) return '?';
    if (Number.isInteger(x)) return d(x);
    for (var den = 2; den <= 12; den++) {
      var num = x * den;
      if (Math.abs(num - Math.round(num)) < 1e-9) {
        var n = Math.round(num), g = gcd(n, den);
        return d(n / g) + '/' + (den / g);
      }
    }
    return d(Math.round(x * 1000) / 1000);
  }
  function nice(x, unit) { return frac(x) + (unit || ''); }
  /* π 的系数：k = 1 时写「π」，不写「1π」 */
  function piText(k) { return k === 1 ? 'π' : frac(k) + 'π'; }
  function near(a, b, tol) { return isFinite(a) && Math.abs(a - b) <= (tol || 1e-6); }

  /* ---------- 原题裁切图（第 12 周 11.18 卷 + 11.25 圆2 卷，2026-11-27） ----------
     图放在 数学/源/week12-img.js 与 数学/源/week13-img.js（构建合并外置成同目录 题库图片.js），
     只给「小测错题」用：每道练习点旁边显示卷面原题，点「不会」时连图带解析一起看。
     没有这些全局（如 check-training 只抽 core）就返回 null——不画图，其余照跑。 */
  var WEEK_IMG = {};
  (function () {
    var src = [
      [typeof W12_IMG !== 'undefined' ? W12_IMG : null, ''],
      [typeof W13_IMG !== 'undefined' ? W13_IMG : null, 'w13-']
    ];
    for (var i = 0; i < src.length; i++) {
      var obj = src[i][0], pre = src[i][1];
      if (!obj) continue;
      for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) WEEK_IMG[pre + k] = obj[k];
    }
  })();
  function cropFig(c) {
    var im = (c && c.key) ? WEEK_IMG[c.key] : null;
    if (!im) return null;
    return {
      w: im.w, h: im.h, need: 1, cap: c.cap,
      /* 同时写 href 与 xlink:href：老一点的安卓 WebView（微信 X5 等）只认 xlink 版本 */
      svg: '<image href="' + im.uri + '" xlink:href="' + im.uri + '" x="0" y="0" width="' + im.w + '" height="' + im.h + '" preserveAspectRatio="xMidYMid meet"/>'
    };
  }
  function parseNum(s) {
    s = String(s == null ? '' : s).trim()
      .replace(/[−－—–]/g, '-').replace(/[／]/g, '/').replace(/[，,]/g, '')
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    if (!s) return NaN;
    /* 带分数必须在删空格之前认：否则「2 1/2」会被拼成「21/2」= 10.5，静默判错 */
    var mixed = s.match(/^([-+]?)(\d+)\s+(\d+)\s*\/\s*([-+]?\d+)$/);
    if (mixed) {
      var mden = parseFloat(mixed[4]);
      if (!mden) return NaN;
      var mval = parseFloat(mixed[2]) + parseFloat(mixed[3]) / mden;
      return mixed[1] === '-' ? -mval : mval;
    }
    s = s.replace(/\s+/g, '');
    var negv = false, tv = s;
    if (tv.charAt(0) === '-') { negv = true; tv = tv.slice(1); }
    if (VULGAR[tv] != null) return negv ? -VULGAR[tv] : VULGAR[tv];
    var mv = s.match(/^(-?\d+)([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅐⅛⅜⅝⅞⅑⅒])$/);
    if (mv) return parseFloat(mv[1]) + (mv[1].charAt(0) === '-' ? -VULGAR[mv[2]] : VULGAR[mv[2]]);
    if (/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return parseFloat(s);
    /* 比号写法 3:4 / 3：4 / 3∶4 按 3/4 判（相似比标签就用冒号） */
    var mr = s.match(/^([-+]?\d+(?:\.\d+)?)[:：∶]([-+]?\d+(?:\.\d+)?)$/);
    if (mr) { var rd = parseFloat(mr[2]); return rd ? parseFloat(mr[1]) / rd : NaN; }
    var m = s.match(/^([-+]?\d+)\/([-+]?\d+)$/);
    if (m) return parseFloat(m[1]) / parseFloat(m[2]);
    m = s.match(/^([-+]?\d+)\/([-+]?\d+)\s*$/);
    if (m) return parseFloat(m[1]) / parseFloat(m[2]);
    return NaN;
  }
  /* 系数位只写一个「−」= −1：模板里这个空紧挨着 x / x² / (x（如 y = {}(x − {})² + {}），
     所以 y = −(x − 3)² 和 y = −1(x − 3)² 是同一个式子，孩子照课本那样敲一个负号不能判错。
     其它空位（h、k、常数项）不享受这条：那里省掉数字，「−」就没有系数可代表，该判错。
     判定不靠题型白名单，靠模板里紧跟这个空的那个字符——以后新加 expr 题型自动适用。 */
  function isCoefSlot(f, j) {
    if (!f || f.type !== 'expr' || !f.tpl) return false;
    var after = String(f.tpl).split('{}')[j + 1];
    return !!after && /^[x(]/.test(after.replace(/^\s+/, ''));
  }
  /* 一个空的原始输入 → 判分用的数。提交、订正、自检都走这里，不许各自 parseNum。 */
  function slotVal(f, j, raw) {
    var s = String(raw == null ? '' : raw).replace(/\s+/g, '');
    if (/^[-−－—–﹣]$/.test(s) && isCoefSlot(f, j)) return -1;
    return parseNum(s);
  }
  function fieldVals(f, raw) {
    if (f.type === 'expr') return (raw || []).map(function (o, j) { return slotVal(f, j, o); });
    if (f.type === 'set') return (raw || []).map(parseNum);
    return parseNum(raw);
  }
  function poly2(a, b, c) {
    var s = a === 1 ? 'x²' : (a === -1 ? '−x²' : d(a) + 'x²');
    if (b) s += (b > 0 ? ' + ' : ' − ') + (Math.abs(b) === 1 ? '' : Math.abs(b)) + 'x';
    if (c) s += (c > 0 ? ' + ' : ' − ') + Math.abs(c);
    return s;
  }
  function binom(h) { return h === 0 ? 'x' : (h > 0 ? '(x − ' + h + ')' : '(x + ' + (-h) + ')'); }
  function kterm(k) { return k === 0 ? '' : (k > 0 ? ' + ' + k : ' − ' + (-k)); }
  function leadCoef(a) { return a === 1 ? '' : (a === -1 ? '−' : d(a)); }

  /* ---------- 题生成器 ---------- */
  function genVertex(r) {
    var h = ri(r, -4, 4), k = ri(r, -4, 4);
    var a = pick(r, [-2, -1, -0.5, 0.5, 1, 2]);
    var dx = pick(r, [-2, -1, 1, 2]);
    var x0 = h + dx, y0 = k + a * dx * dx;
    var x1 = h + pick(r, [-3, -1, 1, 3]);
    var y1 = k + a * (x1 - h) * (x1 - h);
    var base = 'y = a' + binom(h) + '²' + kterm(k);
    return {
      id: 'write.vertex', kind: 'vertex', title: '顶点式求 a',
      prompt: '抛物线顶点为 (' + d(h) + ', ' + d(k) + ')，且经过点 (' + d(x0) + ', ' + d(y0) + ')。<br>' +
        '求它的解析式（用顶点式写）。',
      fields: [
        { type: 'expr', form: 'vertex', tpl: 'y = {}(x − {})² + {}', label: '写出完整解析式', ans: [a, h, k] },
        { type: 'num', label: '当 x = ' + d(x1) + ' 时，y =', ans: y1 }
      ],
      tip: '顶点式 y = a(x − h)² + k：h、k 就是顶点的横、纵坐标（h 带符号，顶点横坐标是 −2 就填 −2）；a 由代一个点定。',
      explain: [
        '设 ' + base + '，把 (' + d(x0) + ', ' + d(y0) + ') 代进去：' + d(y0) + ' = a·' + (dx * dx) + kterm(k) + '，得 a = ' + frac(a) + '。',
        '所以解析式是 ' + exprText('vertex', [a, h, k]) + '。',
        '再代 x = ' + d(x1) + '：y = ' + frac(a) + '·' + ((x1 - h) * (x1 - h)) + kterm(k) + ' = ' + frac(y1) + '。'
      ],
      fig: { type: 'parabola', a: a, h: h, k: k, dots: [[h, k, '顶点'], [x0, y0, '已知点'], [x1, y1, 'x=' + x1]] },
      kp: ['二次函数', '待定系数法']
    };
  }

  /* 交点式：给两个 x 轴交点 + 一点。先判断用哪种形式（选择题），再写全式 */
  function genIntercept(r) {
    var x1 = pick(r, [-4, -3, -2, -1, 1, 2, 3, 4]);
    var x2 = x1 + pick(r, [-3, -2, -1, 1, 2, 3]);
    if (x2 === x1) x2 = x1 + 2;
    var a = pick(r, [-2, -1, -0.5, 0.5, 1, 2]);
    var x0 = pick(r, [-3, -2, -1, 1, 2, 3]);
    while (x0 === x1 || x0 === x2) x0++;
    var y0 = a * (x0 - x1) * (x0 - x2);
    var h = (x1 + x2) / 2, k = -a * (x2 - x1) * (x2 - x1) / 4;
    return {
      id: 'write.intercept', kind: 'intercept', title: '交点式写解析式',
      prompt: '抛物线与 x 轴交于 (' + d(x1) + ', 0)、(' + d(x2) + ', 0)，且经过点 (' + d(x0) + ', ' + d(y0) + ')。<br>' +
        '先选最省事的形式，再写出它的解析式。',
      fields: [
        (function () {
          /* 选项顺序打乱，避免「永远选 B」被背下来 */
          var opts = ['顶点式 y = a(x − h)² + k', '交点式 y = a(x − x₁)(x − x₂)', '一般式 y = ax² + bx + c'];
          var right = opts[1];
          for (var oi = opts.length - 1; oi > 0; oi--) { var oj = Math.floor(r() * (oi + 1)), tt = opts[oi]; opts[oi] = opts[oj]; opts[oj] = tt; }
          return { type: 'choice', label: '先设哪种形式？', options: opts, ans: opts.indexOf(right) };
        })(),
        { type: 'expr', form: 'intercept', tpl: 'y = {}(x − {})(x − {})', label: '写出完整解析式', ans: [a, x1, x2], free: [1, 2] }
      ],
      tip: '给了两个 x 轴交点 → 直接设 y = a(x − x₁)(x − x₂)，再代一个点求 a。用一般式要解三元方程组，最慢。',
      explain: [
        '两个交点是 (' + d(x1) + ', 0)、(' + d(x2) + ', 0)，所以设 y = a(x − ' + d(x1) + ')(x − ' + d(x2) + ')。',
        '代 (' + d(x0) + ', ' + d(y0) + ')：' + d(y0) + ' = a·(' + d(x0 - x1) + ')·(' + d(x0 - x2) + ')，得 a = ' + frac(a) + '。',
        '所以解析式是 ' + exprText('intercept', [a, x1, x2]) + '。'
      ],
      fig: { type: 'parabola', a: a, h: h, k: k, dots: [[x1, 0, '交点'], [x2, 0, '交点'], [x0, y0, '已知点']] },
      kp: ['二次函数', '交点式', '待定系数法']
    };
  }
  function genInverse(r) {
    var x0 = pick(r, [-4, -3, -2, -1, 1, 2, 3, 4]);
    var y0 = pick(r, [-3, -2, -1, 1, 2, 3]);
    var k = x0 * y0;
    var ds = [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6].filter(function (v) { return k % v === 0 && v !== x0; });
    var x1 = pick(r, ds);
    return {
      id: 'write.inverse', kind: 'inverse', title: '反比例求 k',
      prompt: '反比例函数 y = k/x 的图象经过点 (' + d(x0) + ', ' + d(y0) + ')。',
      fields: [
        { type: 'num', label: 'k =', ans: k },
        { type: 'num', label: '当 x = ' + d(x1) + ' 时，y =', ans: k / x1 }
      ],
      tip: 'k = x·y，代一个点就出来；k 的符号决定图象在哪两个象限。',
      explain: [
        'k = ' + d(x0) + ' × ' + d(y0) + ' = ' + d(k) + '。',
        'y = k/x = ' + d(k) + ' ÷ (' + d(x1) + ') = ' + frac(k / x1) + '。'
      ],
      fig: { type: 'hyperbola', k: k, xr: [-6, 6], dots: [[x0, y0, '已知点'], [x1, k / x1, 'x=' + x1]] },
      kp: ['反比例函数', '待定系数法']
    };
  }

  /* 利润建模：按真实中考设问改写（2026-12-20）
     真实考题（人教版九下 26.4 第2课时 / 中考网「最大利润问题」/ 21cnjy 2025 板块十二 / 2024 烟台）
     的标准链条：情境化商品 → 每涨(降) 1 元引起销量变化 → 单件利润 × 销量 = 总利润(二次函数)
     → 求最大利润与定价 → 验取值范围/约束。
     旧版把字母 a、b 塞进 label 让学生填，学生把 a 当成进价；"每涨 4 元少卖 4 件"口径绕、
     b 常出分数，且只代一个值不求最值。新版三问都是真题原问法，且由顶点反推初始销量，
     保证顶点 x* 与最大利润 W* 都是整数。 */
  var PROFIT_GOODS = [
    { name: '食用油', unit: '桶', time: '每天' }, { name: '文具', unit: '件', time: '每天' },
    { name: '篮球', unit: '个', time: '每月' }, { name: 'T恤', unit: '件', time: '每周' },
    { name: '轮椅', unit: '辆', time: '每天' }, { name: '特产', unit: '件', time: '每天' },
    { name: '毛巾', unit: '条', time: '每天' }, { name: '樱桃', unit: '千克', time: '每天' },
    { name: '手工艺品', unit: '个', time: '每天' }, { name: '计算器', unit: '只', time: '每天' },
    { name: '玩具', unit: '件', time: '每月' }, { name: '水果', unit: '千克', time: '每天' }
  ];

  function genProfit(r) {
    var g = pick(r, PROFIT_GOODS);
    var up = r() < 0.5;                            /* 涨价（销量减、售价有上限）或降价（销量增、利润有下限） */
    var cost = ri(r, 20, 80);
    var A = ri(r, up ? 10 : 20, up ? 40 : 60);     /* 原来每件盈利 = 售价 − 进价 */
    var price = cost + A;
    var k = pick(r, [5, 10, 15, 20]);              /* 每涨(降) 1 元，少(多)卖 k 件 */
    var xStar = ri(r, 2, 8);                       /* 顶点处的涨(降)价，先定它再反推销量 */
    if (!up && A <= 2 * xStar + 2) xStar = Math.max(1, Math.floor((A - 2) / 2));
    var N = up ? k * (2 * xStar + A) : k * (A - 2 * xStar);   /* 由顶点反推：保证 x* 是整数 */
    var lin = 2 * k * xStar;                       /* 展开后一次项系数：W = −k·x² + lin·x + A·N */
    var unitProfit = up ? A + xStar : A - xStar;  /* 顶点处的单件盈利 */
    var sales = up ? N - k * xStar : N + k * xStar;           /* 顶点处的销量 */
    var WStar = unitProfit * sales;                /* = k(A ± x*)²，必为整数 */
    /* 约束不卡顶点：涨价时售价上限 ≥ price+x*；降价时利润下限 ≤ A−x* */
    var capVal = up ? price + xStar + pick(r, [0, 2, 5]) : 0;
    var minVal = up ? 0 : A - xStar - pick(r, [0, 2, 5]);
    var limit = up ? '售价不能超过 ' + capVal + ' 元' : '每件利润不低于 ' + minVal + ' 元';
    var check = up ? '此时售价 ' + (price + xStar) + ' ≤ ' + capVal + ' 元'
                   : '此时每件盈利 ' + (A - xStar) + ' ≥ ' + minVal + ' 元';
    var sign = up ? ' + ' : ' − ';
    var rev = up ? ' − ' : ' + ';
    return {
      id: 'write.profit', kind: 'profit', title: '利润建模',
      prompt: '某商店销售一种' + g.name + '，进价 ' + cost + ' 元/' + g.unit + '，售价 ' + price + ' 元/' + g.unit +
        '，' + g.time + '可卖 ' + N + ' ' + g.unit + '。<br>' +
        '市场调查发现：售价每' + (up ? '提高' : '降低') + ' 1 元，' + g.time + (up ? '少卖' : '多卖') + ' ' + k + ' ' + g.unit + '。' +
        limit + '。设每件' + (up ? '涨' : '降') + '价 x 元。',
      fields: [
        { type: 'num', label: '原来每件盈利 = 售价 − 进价 =', ans: A, unit: '元' },
        { type: 'num', label: '利润最大时，每件' + (up ? '涨' : '降') + '价 x =', ans: xStar, unit: '元' },
        { type: 'num', label: '最大利润 W =', ans: WStar, unit: '元' }
      ],
      tip: '这类题四步：①算原来每件盈利；②写 W = 单件盈利 × 销量，它是开口向下的二次函数；③顶点 x = −b/(2a) 处利润最大；④检查 x 是否满足售价/利润约束与销量非负。',
      explain: [
        '原来每件盈利 = 售价 − 进价 = ' + price + ' − ' + cost + ' = ' + A + '（元）。',
        '设每件' + (up ? '涨' : '降') + '价 x 元：单件盈利 = ' + A + sign + 'x，' + g.time + '销量 = ' + N + rev + k + 'x。',
        '总利润 W = 单件盈利 × 销量 = (' + A + sign + 'x)(' + N + rev + k + 'x) = −' + k + 'x² + ' + lin + 'x + ' + (A * N) + '。',
        'W 是开口向下的二次函数（a = −' + k + ' < 0），顶点处最大：x = −b/(2a) = ' + lin + '/(2×' + k + ') = ' + xStar + '（元），符合' + limit + '（' + check + '）。',
        '代回：单件盈利 = ' + unitProfit + ' 元，' + g.time + '销量 = ' + sales + ' ' + g.unit + '，所以 W = ' + unitProfit + ' × ' + sales + ' = ' + WStar + '（元）。'
      ],
      kp: ['二次函数', '建模', '利润']
    };
  }

  /* 拱桥/隧道建模：顶点在 y 轴上 → 设 y = ax² + k（第 11 周周练卷 15(1) 就是这一型） */
  function genArch(r) {
    var b = pick(r, [5, 10, 20]);                    /* 水面半宽 */
    var ks = b === 20 ? [8, 10] : (b === 5 ? [2] : [4, 5]);   /* 拱高约为半宽的 1/3–1/2，别画成扁平拱 */
    var k = pick(r, ks);                             /* 拱顶距水面 */
    var a = -k / (b * b);
    var x1 = pick(r, [-6, -4, -3, 2, 3, 4, 6]);
    if (Math.abs(x1) >= b) x1 = Math.round(b / 2);
    var y1 = a * x1 * x1 + k;
    var opts = ['y = ax² + k（顶点在 y 轴上）', 'y = a(x − h)² + k（顶点不在 y 轴上）', 'y = ax² + bx + c（一般式）'];
    var right = opts[0];
    for (var oi = opts.length - 1; oi > 0; oi--) { var oj = Math.floor(r() * (oi + 1)), tt = opts[oi]; opts[oi] = opts[oj]; opts[oj] = tt; }
    return {
      id: 'write.arch', kind: 'arch', title: '拱桥建模',
      prompt: '一座抛物线形拱桥，水面宽 ' + (2 * b) + ' m，拱顶距水面 ' + k + ' m。<br>' +
        '以水面为 x 轴、拱顶所在竖直线为 y 轴建系，求抛物线的解析式。',
      fields: [
        { type: 'choice', label: '先设哪种形式最省事？', options: opts, ans: opts.indexOf(right) },
        { type: 'num', label: '解析式 y = ax² + k 中，a =（可填分数）', ans: a },
        { type: 'num', label: '离桥中心 ' + d(Math.abs(x1)) + ' m 处的拱高 =', ans: y1, unit: 'm' }
      ],
      tip: '顶点在 y 轴上 → 设 y = ax² + k，k 就是拱高；再把 (±半宽, 0) 代进去求 a。',
      explain: [
        '顶点在 y 轴上，设 y = ax² + k，拱顶 (' + 0 + ', ' + k + ') 给出 k = ' + k + '。',
        '水面宽 ' + (2 * b) + ' m → 抛物线过 (' + d(-b) + ', 0) 和 (' + d(b) + ', 0)：0 = a×' + (b * b) + ' + ' + k + '，所以 a = ' + frac(a) + '。',
        '解析式：y = ' + frac(a) + 'x² + ' + k + '。',
        '再代 x = ' + d(x1) + '：y = ' + frac(a) + '×' + (x1 * x1) + ' + ' + k + ' = ' + frac(y1) + '（m）。'
      ],
      fig: { type: 'parabola', a: a, h: 0, k: k, xr: [-b - 0.6, b + 0.6], dots: [[0, k, '拱顶'], [-b, 0, '水面'], [b, 0, '水面'], [x1, y1, 'x=' + d(x1)]] },
      kp: ['二次函数', '建模', '待定系数法']
    };
  }

  /* 对称轴 + 一点求一般式：b 由对称轴定，c 由代点定（第 11 周周练卷附加题 (1)） */
  function genAxis(r) {
    var a = pick(r, [-2, -1, 1, 2]);
    var h = ri(r, -3, 3);
    var x0 = h + pick(r, [-3, -2, -1, 1, 2, 3]);
    if (x0 > 5) x0 = h + 2;
    if (x0 < -5) x0 = h - 2;
    var c = ri(r, -4, 4);
    var b = -2 * a * h;
    var y0 = a * x0 * x0 + b * x0 + c;
    var k = c - a * h * h;
    var atxt = (a === 1 ? '' : (a === -1 ? '−' : d(a)));
    return {
      id: 'write.axis', kind: 'axis', title: '对称轴求一般式',
      prompt: '已知抛物线 y = ' + atxt + 'x² + bx + c 的对称轴是直线 x = ' + d(h) + '，且经过点 A(' + d(x0) + ', ' + d(y0) + ')。<br>' +
        '求 b 和 c。',
      fields: [
        { type: 'num', label: 'b =', ans: b },
        { type: 'num', label: 'c =', ans: c }
      ],
      tip: '对称轴 x = −b/(2a)：a 已知、轴已知 → 先定 b；再把 A 代进去定 c。',
      explain: [
        '对称轴 −b/(2a) = ' + d(h) + '，a = ' + d(a) + '，所以 b = −2a·h = −2×(' + d(a) + ')×' + d(h) + ' = ' + d(b) + '。',
        '把 A(' + d(x0) + ', ' + d(y0) + ') 代入 y = ' + atxt + 'x² + ' + d(b) + 'x + c：' + d(y0) + ' = ' + d(a * x0 * x0) + (b * x0 >= 0 ? ' + ' + d(b * x0) : ' − ' + d(-b * x0)) + ' + c，得 c = ' + d(c) + '。',
        '所以 y = ' + poly2(a, b, c) + '，顶点 (' + d(h) + ', ' + d(k) + ')。'
      ],
      fig: { type: 'parabola', a: a, h: h, k: k, dots: [[h, k, '顶点'], [x0, y0, 'A']] },
      kp: ['二次函数', '待定系数法']
    };
  }

  function genSegment(r) {
    var k = pick(r, [-3, -2, -1, 1, 2, 3]);
    var b = ri(r, -4, 4);
    var x1 = ri(r, -4, 2), x2 = x1 + ri(r, 2, 4);
    var y1 = k * x1 + b, y2 = k * x2 + b;
    var x3 = ri(r, x1 + 1, x2 - 1);
    return {
      id: 'write.segment', kind: 'segment', title: '线段解析式',
      prompt: '某段图象是一条线段，经过点 (' + d(x1) + ', ' + d(y1) + ') 和 (' + d(x2) + ', ' + d(y2) + ')。',
      fields: [
        { type: 'expr', form: 'line', tpl: 'y = {}x + {}', label: '写出完整解析式', ans: [k, b] },
        { type: 'num', label: '当 x = ' + d(x3) + ' 时，y =', ans: k * x3 + b }
      ],
      tip: '两点求一次函数：k = 纵坐标差 ÷ 横坐标差，再代一个点求 b（b 是负数就带负号填）。',
      explain: [
        'k = (' + d(y2) + ' − ' + d(y1) + ') ÷ (' + d(x2) + ' − ' + d(x1) + ') = ' + d(k) + '。',
        '把 (' + d(x1) + ', ' + d(y1) + ') 代进 y = kx + b：' + d(y1) + ' = ' + d(k) + '×(' + d(x1) + ') + b，得 b = ' + d(b) + '。',
        '当 x = ' + d(x3) + ' 时，y = ' + d(k) + '×(' + d(x3) + ') ' + (b >= 0 ? '+ ' + b : '− ' + (-b)) + ' = ' + d(k * x3 + b) + '。'
      ],
      fig: { type: 'segment', x1: x1, y1: y1, x2: x2, y2: y2, dots: [[x1, y1, ''], [x2, y2, ''], [x3, k * x3 + b, 'x=' + x3]] },
      kp: ['一次函数', '待定系数法']
    };
  }

  function genPiece(r) {
    var t1 = ri(r, 4, 10);
    var y0 = ri(r, 10, 30);
    var k1 = ri(r, 2, 6);
    var y1 = y0 + k1 * t1;
    var k2 = t1 * y1;
    var cands = [];
    /* 从 t1+1 起找：xc 若等于转折点 t1，第 4 问的答案就是题干里的 (t1, y1)，等于白送 */
    for (var xv = t1 + 1; xv <= Math.floor(3 * t1); xv++) { if (k2 % xv === 0) cands.push(xv); }
    var xc = cands.length ? pick(r, cands) : 2 * t1;
    var c0 = k2 / xc;
    return {
      id: 'write.piece', kind: 'piece', title: '分段函数',
      prompt: '上课后，学生的注意力指标 y 随时间 x（分钟）变化：<br>' +
        '先沿直线上升，过 (0, ' + y0 + ') 和 (' + t1 + ', ' + y1 + ')；之后沿反比例曲线下降，过 (' + t1 + ', ' + y1 + ')。',
      fields: [
        { type: 'num', label: '上升段 y = kx + b 中，k =', ans: k1 },
        { type: 'num', label: 'b =', ans: y0 },
        { type: 'num', label: '下降段 y = k/x 中，k =', ans: k2 },
        { type: 'num', label: '下降段上 y = ' + c0 + ' 时，x =', ans: xc, unit: '分钟' }
      ],
      tip: '分段函数：每段各求各的；反比例段的 k 用段上的一个点定。',
      explain: [
        '上升段：k = (' + y1 + ' − ' + y0 + ') ÷ ' + t1 + ' = ' + k1 + '，b = ' + y0 + '（x=0 时的 y）。',
        '下降段过 (' + t1 + ', ' + y1 + ')：k = ' + t1 + ' × ' + y1 + ' = ' + k2 + '。',
        'y = ' + c0 + ' 时，x = k/y = ' + k2 + ' ÷ ' + c0 + ' = ' + xc + '。'
      ],
      fig: { type: 'piece', k1: k1, b1: y0, t1: t1, y1: y1, k2: k2, dots: [[0, y0, ''], [t1, y1, '转折'], [xc, c0, 'y=' + c0]] },
      kp: ['分段函数', '反比例函数', '建模']
    };
  }

  function genEq(r) {
    var p = ri(r, -6, 6), q = ri(r, -6, 6);
    var b = -(p + q), c = p * q;
    return {
      id: 'drill.eq', kind: 'eq', title: '解一元二次方程',
      prompt: '解方程：' + poly2(1, b, c) + ' = 0（两个根都填，顺序不限）',
      fields: [{ type: 'set', n: 2, label: '两个根', ans: [p, q] }],
      tip: '先看能不能因式分解：找两个数，和是 −b、积是 c。',
      explain: ['因式分解：' + poly2(1, b, c) + ' = (x ' + (p >= 0 ? '− ' + p : '+ ' + (-p)) + ')(x ' + (q >= 0 ? '− ' + q : '+ ' + (-q)) + ') = 0，',
        '所以 x₁ = ' + d(p) + '，x₂ = ' + d(q) + '。'],
      fig: { type: 'parabola', a: 1, h: (p + q) / 2, k: -Math.pow(p - q, 2) / 4, dots: [[p, 0, 'x₁'], [q, 0, 'x₂']] },
      kp: ['一元二次方程']
    };
  }

  /* 因式分解（十字相乘）：x² + bx + c = (x + p)(x + q)，p、q 顺序不限 */
  function genFactor(r) {
    var p = pick(r, [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6]);
    var q = pick(r, [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6]);
    if (p === q) q = -q;
    /* b = p+q = 0 时题干是 x²−k，考的是平方差，不是标题写的十字相乘 */
    if (p + q === 0) q = q > 0 ? q + 1 : q - 1;
    var b = p + q, c = p * q;
    return {
      id: 'drill.factor', kind: 'factor', title: '因式分解（十字相乘）',
      prompt: '把 ' + poly2(1, b, c) + ' 分解成 (x + p)(x + q) 的形式。',
      fields: [{ type: 'set', n: 2, label: 'p、q（顺序不限）', ans: [p, q], names: ['p', 'q'] }],
      tip: '找两个数：和为 ' + d(b) + '、积为 ' + d(c) + '。',
      explain: [
        '要找 p、q，使 p + q = ' + d(b) + '，p × q = ' + d(c) + '。',
        '试出 p = ' + d(p) + '，q = ' + d(q) + '，所以 ' + poly2(1, b, c) + ' = ' + binom(-p) + binom(-q) + '。'
      ],
      kp: ['一元二次方程', '因式分解']
    };
  }
  function genDisc(r) {
    var a = ri(r, 1, 3), b = ri(r, -8, 8), c = ri(r, -6, 6);
    var delta = b * b - 4 * a * c;
    var cnt = delta > 0 ? 2 : (delta === 0 ? 1 : 0);
    return {
      id: 'drill.disc', kind: 'disc', title: '判别式',
      prompt: '方程 ' + poly2(a, b, c) + ' = 0。',
      fields: [
        { type: 'num', label: 'Δ = b² − 4ac =', ans: delta },
        { type: 'num', label: '不同实数根的个数 =', ans: cnt }
      ],
      tip: 'Δ>0 两个不等实根；Δ=0 两个相等实根（算 1 个不同根）；Δ<0 没有实根。',
      explain: ['Δ = (' + d(b) + ')² − 4×' + a + '×(' + d(c) + ') = ' + d(delta) + '。',
        delta > 0 ? 'Δ > 0，有两个不相等的实数根。' : (delta === 0 ? 'Δ = 0，有两个相等的实数根。' : 'Δ < 0，没有实数根。')],
      fig: (function () {
        var dd = b * b - 4 * a * c;
        var dots = dd >= 0 ? [[(-b + Math.sqrt(dd)) / (2 * a), 0, '根'], [(-b - Math.sqrt(dd)) / (2 * a), 0, '根']] : [];
        return { type: 'parabola', a: a, h: -b / (2 * a), k: c - b * b / (4 * a), dots: dots };
      })(),
      kp: ['一元二次方程', '判别式']
    };
  }

  function genVieta(r) {
    var p = ri(r, -6, 6), q = ri(r, -6, 6);
    var b = -(p + q), c = p * q;
    return {
      id: 'drill.vieta', kind: 'vieta', title: '韦达定理',
      prompt: '设 x₁、x₂ 是方程 ' + poly2(1, b, c) + ' = 0 的两个根。',
      fields: [
        { type: 'num', label: 'x₁ + x₂ =', ans: p + q },
        { type: 'num', label: 'x₁·x₂ =', ans: c }
      ],
      tip: 'x₁ + x₂ = −b/a，x₁·x₂ = c/a。',
      explain: ['a = 1，b = ' + d(b) + '，c = ' + d(c) + '。',
        'x₁ + x₂ = −b/a = ' + d(p + q) + '；x₁·x₂ = c/a = ' + d(c) + '。'],
      kp: ['一元二次方程', '韦达定理']
    };
  }

  /* 配方法 / 直接开平方（知识图谱 25.2 的 220–222）：现有「解一元二次方程」只练因式分解，
     这里补另外两条解法：形如 (x − p)² = q 直接开平方；一般式 x² + bx + c 配方成 (x + h)² = k。 */
  function genComplete(r) {
    if (r() < 0.4) {
      var p = ri(r, -5, 5);
      if (p === 0) p = pick(r, [-3, -2, 2, 3]);   /* (x − 0)² 读起来别扭，避开 p = 0 */
      var t = ri(r, 2, 7), q = t * t;
      var x1 = p + t, x2 = p - t;
      return {
        id: 'drill.complete', kind: 'complete', title: '配方法 / 直接开平方',
        prompt: '解方程：(' + (p >= 0 ? 'x − ' + p : 'x + ' + (-p)) + ')² = ' + q + '（两个根都填，顺序不限）',
        fields: [{ type: 'set', n: 2, label: '两个根', ans: [x1, x2], names: ['x₁', 'x₂'] }],
        tip: '直接开平方：两边同时开平方时别漏负号，(x − p) = ±√q，得到两个根。',
        explain: ['两边开平方：' + (p >= 0 ? 'x − ' + p : 'x + ' + (-p)) + ' = ±' + t + '。',
          '所以 x₁ = ' + d(x1) + '，x₂ = ' + d(x2) + '。',
          '坑：开平方只写正根，漏掉负根；一元二次方程应该有两个根（相等时算两个相同根）。'],
        kp: ['一元二次方程', '直接开平方法']
      };
    }
    var h = ri(r, 1, 6), m = ri(r, 0, 5);
    var c = h * h - m * m;
    if (c === 0) c = -(h * h);                 /* 避免 c = 0 让方程变成 x² + bx = 0 的特殊形 */
    var b = 2 * h, k = h * h - c;
    return {
      id: 'drill.complete', kind: 'complete', title: '配方法 / 直接开平方',
      prompt: '把方程 ' + poly2(1, b, c) + ' = 0 配方成 (x + h)² = k 的形式，求 h 和 k。',
      fields: [
        { type: 'num', label: 'h =', ans: h },
        { type: 'num', label: 'k =', ans: k }
      ],
      tip: '配方：x² + bx 配上 (b/2)²，凑成完全平方；右边 = (b/2)² − c。',
      explain: [poly2(1, b, c) + ' = 0 ⟹ x² + ' + b + 'x = ' + d(-c) + '。',
        '两边加 (b/2)² = ' + h + '² = ' + (h * h) + '：x² + ' + b + 'x + ' + (h * h) + ' = ' + d(-c) + ' + ' + (h * h) + ' = ' + d(k) + '。',
        '左边写成完全平方：(x + ' + h + ')² = ' + d(k) + '，所以 h = ' + h + '，k = ' + d(k) + '。'],
      kp: ['一元二次方程', '配方法']
    };
  }

  /* 缺常数项（形如 x² − 2021x = 0）：先提公因式，别两边同除以 x。
     第 12 周卷第 13 题 (1) 就是这一类——第 (2) 题她会配方，第 (1) 题换了形式就卡住。
     现有题型都绕开了它：genFactor 的两根都不为 0，genComplete 还特意把 c = 0 排除，
     genEq 虽然偶尔抽出 0 根，但题干不带「缺常数项」的提示，孩子认不出这是一个题型。 */
  var MISSING_CONST = [
    { a: 1, b: 2021 }, { a: 1, b: 7 }, { a: 1, b: 15 }, { a: 1, b: 3 },
    { a: 2, b: 5 }, { a: 3, b: 6 }, { a: 5, b: 2 }, { a: 4, b: 3 }
  ];
  function genMissingConst(r) {
    var v = ri(r, 0, 2);
    if (v === 2) {
      /* 整体提公因式：(x − m)² = k(x − m) */
      var m = ri(r, 2, 6), kk = pick(r, [2, 3, 4, 5]);
      var right = '把 (x − ' + m + ') 看成一个整体，移项后提公因式';
      var opts = shuffle(r, [right, '两边同除以 (x − ' + m + ')', '直接开平方', '用求根公式硬算']);
      return {
        id: 'drill.missingconst', kind: 'missingconst', title: '缺常数项：提公因式',
        prompt: '解方程：' + binom(m) + '² = ' + kk + binom(m) + '（两个根都填，顺序不限）。' +
          '<br><span class="muted small">这一类先把公因式提出来，两边不能直接除。</span>',
        fields: [
          { type: 'choice', label: '第一步做什么', options: opts, ans: opts.indexOf(right) },
          { type: 'set', n: 2, label: '两个根', ans: [m, m + kk], names: ['x₁', 'x₂'] }
        ],
        tip: '把 (x − m) 看成一个整体 a：a² = k·a ⟹ a(a − k) = 0 ⟹ a = 0 或 a = k。别两边除以 a，会把它等于 0 的那个根除掉。',
        explain: ['移项：' + binom(m) + '² − ' + kk + ' ' + binom(m) + ' = 0。',
          '提公因式 ' + binom(m) + '：' + binom(m) + '[' + binom(m) + ' − ' + kk + '] = 0。',
          '所以 ' + binom(m) + ' = 0 或 ' + binom(m) + ' = ' + kk + '，即 x₁ = ' + m + '，x₂ = ' + (m + kk) + '。',
          '坑：两边同除以 ' + binom(m) + '，就只剩 x₂ = ' + (m + kk) + '，把 x₁ = ' + m + ' 弄丢了。'],
        kp: ['一元二次方程', '因式分解法', '整体思想']
      };
    }
    var t = pick(r, MISSING_CONST), a = t.a, b = t.b, x2 = b / a;
    var right2 = '提出公因式 x';
    var opts2 = shuffle(r, [right2, '两边同除以 x', '配方', '用求根公式']);
    return {
      id: 'drill.missingconst', kind: 'missingconst', title: '缺常数项：提公因式',
      prompt: '解方程：' + poly2(a, -b, 0) + ' = 0（两个根都填，顺序不限）。' +
        '<br><span class="muted small">来源：第 12 周限时练习（11.18）第 13 题 (1) 的形式——缺常数项。</span>',
      fields: [
        { type: 'choice', label: '第一步做什么', options: opts2, ans: opts2.indexOf(right2) },
        { type: 'set', n: 2, label: '两个根', ans: [0, x2], names: ['x₁', 'x₂'] }
      ],
      tip: '缺常数项（c = 0）就提公因式 x：x(ax − b) = 0 ⟹ x = 0 或 ax − b = 0。千万别两边同除以 x。',
      explain: [poly2(a, -b, 0) + ' = 0 ⟹ 提公因式 x：x(' + leadCoef(a) + 'x − ' + b + ') = 0。',
        '所以 x = 0 或 ' + leadCoef(a) + 'x − ' + b + ' = 0，得 x = ' + frac(x2) + '。',
        '两个根：x₁ = 0，x₂ = ' + frac(x2) + '。',
        '坑：两边同除以 x 只剩 x = ' + frac(x2) + '，把 x = 0 这个根丢掉了——这是第 13 题 (1) 最容易丢的分。'],
      kp: ['一元二次方程', '因式分解法', '缺常数项']
    };
  }

  function genVertexProp(r) {
    var a = pick(r, [-2, -1, 1, 2]);
    var h = ri(r, -4, 4), k = ri(r, -6, 6);
    var b = -2 * a * h, c = k + a * h * h;
    return {
      id: 'drill.vertex', kind: 'vertexprop', title: '二次函数顶点',
      prompt: '二次函数 y = ' + poly2(a, b, c) + '。',
      fields: [
        { type: 'num', label: '顶点横坐标 =', ans: h },
        { type: 'num', label: '顶点纵坐标 =', ans: k }
      ],
      tip: '配方成 y = a(x − h)² + k，或直接用 h = −b/(2a)。',
      explain: ['h = −b/(2a) = −(' + d(b) + ')/(2×' + a + ') = ' + d(h) + '。',
        'k = 把 x = ' + d(h) + ' 代回：y = ' + d(k) + '。'],
      fig: { type: 'parabola', a: a, h: h, k: k, dots: [[h, k, '顶点']] },
      kp: ['二次函数', '顶点']
    };
  }

  /* 对称点坐标：三种对称各列一张表（名称/答案/规则/知识点同一行），避免平行数组错位。
     关于 y 轴横坐标要变号（反射轴是 y，x 反号）——这一项最容易写漏。 */
  var SYM_CASES = [
    { name: '关于原点中心对称', px: function (x) { return -x; }, py: function (y) { return -y; },
      rule: '(x, y) → (−x, −y)：横纵坐标都变号', kp: '中心对称' },
    { name: '关于 x 轴对称', px: function (x) { return x; }, py: function (y) { return -y; },
      rule: '(x, y) → (x, −y)：只把 y 变号，横坐标不变', kp: '轴对称' },
    { name: '关于 y 轴对称', px: function (x) { return -x; }, py: function (y) { return y; },
      rule: '(x, y) → (−x, y)：只把 x 变号，纵坐标不变', kp: '轴对称' }
  ];
  function genSym(r) {
    var x = ri(r, -5, 5), y = ri(r, -5, 5);
    var t = pick(r, SYM_CASES);
    var px = t.px(x), py = t.py(y);
    return {
      id: 'drill.sym', kind: 'sym', title: '对称点坐标',
      prompt: '点 P(' + d(x) + ', ' + d(y) + ') ' + t.name + '的点是 P′。',
      fields: [
        { type: 'num', label: 'P′ 的横坐标 =', ans: px },
        { type: 'num', label: 'P′ 的纵坐标 =', ans: py }
      ],
      tip: '关于原点对称：横纵坐标都变号；关于 x 轴对称：x 不变、y 变号；关于 y 轴对称：y 不变、x 变号。',
      explain: [t.name + '：' + t.rule.replace(/^[^：]*：/, '') + '。',
        '(' + d(x) + ', ' + d(y) + ') → (' + d(px) + ', ' + d(py) + ')。'],
      fig: { type: 'points', dots: [[x, y, 'P'], [px, py, 'P′']] },
      kp: ['图形的变换', t.kp]
    };
  }

  function genInvProp(r) {
    var k = pick(r, [-12, -8, -6, -4, -3, -2, 2, 3, 4, 6, 8, 12]);
    var cand = [-4, -3, -2, -1, 1, 2, 3, 4].filter(function (x) { return k % x === 0; });
    var x0 = pick(r, cand), y0 = k / x0;
    var variant = ri(r, 0, 2);
    if (variant === 0) {
      var pos = k > 0;
      return {
        id: 'drill.invprop', kind: 'invprop', title: '反比例·象限',
        prompt: '反比例函数 y = k/x 的图象经过点 (' + d(x0) + ', ' + d(y0) + ')。它的图象在哪两个象限？',
        fields: [{ type: 'choice', label: '', ans: pos ? 0 : 1, options: ['第一、三象限', '第二、四象限'] }],
        tip: 'k > 0 在一、三象限；k < 0 在二、四象限。',
        explain: ['k = ' + d(x0) + ' × ' + d(y0) + ' = ' + d(k) + (pos ? ' > 0' : ' < 0') + '，', pos ? '所以图象在第一、三象限。' : '所以图象在第二、四象限。'],
        fig: { type: 'hyperbola', k: k, xr: [-6, 6], dots: [[x0, y0, '已知点']] },
        kp: ['反比例函数']
      };
    }
    if (variant === 1) {
      var neg = cand.filter(function (x) { return x < 0; }), pos2 = cand.filter(function (x) { return x > 0; });
      var br = (neg.length >= 2 && r() < 0.5) ? neg : (pos2.length >= 2 ? pos2 : neg);
      br.sort(function (a, b) { return a - b; });
      var x1 = br[0], x2 = br[br.length - 1];
      var y1 = k / x1, y2 = k / x2;
      return {
        id: 'drill.invprop', kind: 'invprop', title: '反比例·比大小',
        prompt: '点 A(' + d(x1) + ', y₁)、B(' + d(x2) + ', y₂) 都在反比例函数 y = k/x（k = ' + d(k) + '）的图象上，且在同一支上。比较 y₁ 和 y₂。',
        fields: [{ type: 'choice', label: '', ans: k > 0 ? 0 : 1, options: ['y₁ > y₂', 'y₁ < y₂', 'y₁ = y₂', '不能确定'] }],
        tip: '同一支上：k > 0 时 y 随 x 增大而减小；k < 0 时 y 随 x 增大而增大。',
        explain: ['反比例函数在同一支上：k > 0 时 y 随 x 增大而减小，k < 0 时 y 随 x 增大而增大。',
          'x₁ = ' + d(x1) + ' < x₂ = ' + d(x2) + '，k = ' + d(k) + (k > 0 ? ' > 0，所以 y₁ > y₂。' : ' < 0，所以 y₁ < y₂。')],
        fig: { type: 'hyperbola', k: k, xr: [-6, 6], dots: [[x1, y1, 'A'], [x2, y2, 'B']] },
        kp: ['反比例函数', '增减性']
      };
    }
    var kn = -pick(r, [2, 3, 4, 6, 8]);
    return {
      id: 'drill.invprop', kind: 'invprop', title: '反比例·定符号',
      prompt: '若反比例函数 y = k/x 的图象在第二、四象限，则 k 的取值是？',
      fields: [{ type: 'choice', label: '', ans: 1, options: ['k > 0', 'k < 0', 'k = 0'] }],
      tip: '图象在二、四象限 ⟺ k < 0。',
      explain: ['反比例函数 y = k/x：k > 0 时图象在第一、三象限，k < 0 时在第二、四象限。',
        '图象在第二、四象限，所以 k < 0。'],
      fig: { type: 'hyperbola', k: kn, xr: [-6, 6], dots: [] },
      kp: ['反比例函数']
    };
  }

  function genInvArea(r) {
    var k = pick(r, [2, 4, 6, 8, 12, -2, -4, -6, -8, -12]);
    var xs = [1, 2, 3, 4, 6].filter(function (x) { return k % x === 0; });
    var x0 = pick(r, xs), y0 = k / x0;
    var tri = r() < 0.5;
    return {
      id: 'drill.invarea', kind: 'invarea', title: '反比例·面积',
      prompt: '点 P(' + d(x0) + ', ' + d(y0) + ') 在反比例函数 y = k/x 的图象上。' +
        (tri ? 'PA ⊥ x 轴于点 A，求 △OAP 的面积。' : '过 P 作两坐标轴的垂线，求与坐标轴围成的矩形面积。'),
      fields: [{ type: 'num', label: '面积 =', ans: tri ? Math.abs(k) / 2 : Math.abs(k) }],
      tip: '|k| 的几何意义：矩形面积 = |k|，△OAP 面积 = |k|/2。',
      explain: ['k = ' + d(x0) + ' × ' + d(y0) + ' = ' + d(k) + '，|k| = ' + Math.abs(k) + '。',
        tri ? '△OAP 的面积 = |k|/2 = ' + frac(Math.abs(k) / 2) + '。' : '矩形面积 = |k| = ' + Math.abs(k) + '。'],
      fig: { type: 'hyperbola', k: k, xr: [-6, 6], dots: [[x0, y0, 'P'], [x0, 0, 'A']], dashes: [[[x0, 0], [x0, y0]], [[0, y0], [x0, y0]]] },
      kp: ['反比例函数', 'k 的几何意义']
    };
  }

  function genRot(r) {
    var x = 0, y = 0;
    while (x === 0 && y === 0) { x = ri(r, -4, 4); y = ri(r, -4, 4); }
    var ang = pick(r, [90, 90, 180]);
    var ccw = r() < 0.5;
    var x2, y2, dir;
    if (ang === 180) { x2 = -x; y2 = -y; dir = '180°'; }
    else if (ccw) { x2 = -y; y2 = x; dir = '逆时针 90°'; }
    else { x2 = y; y2 = -x; dir = '顺时针 90°'; }
    return {
      id: 'drill.rot', kind: 'rot', title: '旋转后坐标',
      prompt: '点 P(' + d(x) + ', ' + d(y) + ') 绕原点 O ' + dir + ' 后得到 P′。求 P′ 的坐标。',
      fields: [{ type: 'num', label: 'P′ 的横坐标 =', ans: x2 }, { type: 'num', label: 'P′ 的纵坐标 =', ans: y2 }],
      tip: '逆时针 90°：(x, y) → (−y, x)；顺时针 90°：(x, y) → (y, −x)；180°：(x, y) → (−x, −y)。',
      explain: ['绕原点转 ' + dir + '：' + (ang === 180 ? '(x, y) → (−x, −y)，就是关于原点对称。' : (ccw ? '(x, y) → (−y, x)。' : '(x, y) → (y, −x)。')),
        '(' + d(x) + ', ' + d(y) + ') → (' + d(x2) + ', ' + d(y2) + ')。'],
      fig: { type: 'points', rays: true, dots: [[x, y, 'P'], [x2, y2, 'P′']] },
      kp: ['图形的变换', '旋转']
    };
  }

  var SHAPES = {
    both: ['圆', '正方形', '矩形', '菱形', '正六边形', '线段'],
    axis: ['等边三角形', '等腰三角形', '正五边形', '角'],
    center: ['平行四边形'],
    none: ['一般三角形', '不等腰的直角三角形']
  };
  var SHAPE_FACT = {
    '圆': '任意一条直径所在直线都是对称轴；绕圆心旋转 180° 与自身重合。',
    '正方形': '4 条对称轴；绕对角线交点旋转 180° 重合。',
    '矩形': '2 条对称轴；绕对角线交点旋转 180° 重合。',
    '菱形': '2 条对称轴（两条对角线）；绕对角线交点旋转 180° 重合。',
    '正六边形': '6 条对称轴；绕中心旋转 180° 重合。',
    '线段': '中垂线和它本身所在直线是对称轴；绕中点旋转 180° 重合。',
    '等边三角形': '3 条对称轴；旋转 180° 不能与自身重合。',
    '等腰三角形': '1 条对称轴（底边中垂线）；旋转 180° 不能重合。',
    '正五边形': '5 条对称轴；旋转 180° 不能重合。',
    '角': '角平分线所在直线是对称轴；旋转 180° 不能重合。',
    '平行四边形': '没有对称轴；绕对角线交点旋转 180° 与自身重合。',
    '一般三角形': '既没有对称轴，也不能旋转 180° 重合。',
    '不等腰的直角三角形': '既没有对称轴，也不能旋转 180° 重合（等腰直角三角形才有一条对称轴）。'
  };
  function genSymShape(r) {
    var v = ri(r, 0, 2);
    var ans, prompt, distract;
    if (v === 0) {
      ans = pick(r, SHAPES.both);
      prompt = '下列图形中，既是轴对称图形又是中心对称图形的是（　）';
      distract = SHAPES.axis.concat(SHAPES.center, SHAPES.none);
    } else if (v === 1) {
      ans = pick(r, SHAPES.axis);
      prompt = '下列图形中，是轴对称图形但不是中心对称图形的是（　）';
      distract = SHAPES.both.concat(SHAPES.center, SHAPES.none);
    } else {
      ans = pick(r, SHAPES.center);
      prompt = '下列图形中，是中心对称图形但不是轴对称图形的是（　）';
      distract = SHAPES.both.concat(SHAPES.axis, SHAPES.none);
    }
    var opts = [ans], guard = 0;
    while (opts.length < 4 && guard++ < 200) {
      var c = pick(r, distract);
      if (opts.indexOf(c) < 0) opts.push(c);
    }
    for (var i = opts.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1)), t = opts[i]; opts[i] = opts[j]; opts[j] = t;
    }
    return {
      id: 'drill.symshape', kind: 'symshape', title: '对称图形判断',
      prompt: prompt,
      fields: [{ type: 'choice', label: '', ans: opts.indexOf(ans), options: opts }],
      tip: '轴对称：能沿一条直线对折重合；中心对称：绕一点旋转 180° 能重合。',
      explain: ['轴对称 = 能沿一条直线折过去重合；中心对称 = 转 180° 能重合。',
        ans + '：' + (SHAPE_FACT[ans] || '')],
      kp: ['图形的变换', '轴对称与中心对称']
    };
  }

  function genCoef(r) {
    var a = pick(r, [-2, -1, 1, 2]);
    var b = pick(r, [-3, -2, -1, 0, 1, 2, 3]);
    var c = pick(r, [-4, -3, -2, -1, 0, 1, 2, 3, 4]);
    var h = -b / (2 * a);
    var k = c - b * b / (4 * a);
    var v = ri(r, 0, 2);
    var fields, prompt, explain;
    if (v === 0) {
      var side = b === 0 ? 2 : (h < 0 ? 0 : 1);
      prompt = '抛物线 y = ' + poly2(a, b, c) + ' 的对称轴在 y 轴的（　）';
      fields = [{ type: 'choice', label: '', ans: side, options: ['左侧', '右侧', '就是 y 轴'] }];
      explain = ['对称轴 x = −b/(2a)：a、b 同号在左，异号在右，b = 0 时就是 y 轴。',
        '对称轴 x = −b/(2a) = ' + frac(h) + '，' + (side === 2 ? '所以对称轴就是 y 轴。' : side === 0 ? '是负数，所以在 y 轴左侧。' : '是正数，所以在 y 轴右侧。')];
    } else if (v === 1) {
      var pos = c > 0 ? 0 : (c < 0 ? 1 : 2);
      prompt = '抛物线 y = ' + poly2(a, b, c) + ' 与 y 轴的交点在（　）';
      fields = [{ type: 'choice', label: '', ans: pos, options: ['正半轴', '负半轴', '原点'] }];
      explain = ['与 y 轴交点：令 x = 0，y 就等于常数项 c。',
        '令 x = 0，得 y = ' + d(c) + '，' + (pos === 0 ? '所以交点在 y 轴正半轴。' : pos === 1 ? '所以交点在 y 轴负半轴。' : '所以交点就是原点。')];
    } else {
      var up = a > 0;
      prompt = '抛物线 y = ' + poly2(a, b, c) + ' 的开口方向是（　）';
      fields = [{ type: 'choice', label: '', ans: up ? 0 : 1, options: ['向上', '向下'] }];
      explain = ['a 是二次项系数，正负决定开口方向（a > 0 向上，a < 0 向下）。',
        'a = ' + d(a) + (up ? ' > 0，所以开口向上。' : ' < 0，所以开口向下。')];
    }
    return {
      id: 'drill.coef', kind: 'coef', title: '二次函数系数',
      prompt: prompt,
      fields: fields,
      tip: '开口看 a；与 y 轴交点看 c；对称轴 x = −b/(2a)（a、b 同号在左，异号在右）。',
      explain: explain,
      fig: { type: 'parabola', a: a, h: h, k: k, dots: [[0, c, 'y 轴交点'], [h, k, '顶点']] },
      kp: ['二次函数', '系数与图象']
    };
  }

  function genPlug(r) {
    var a = pick(r, [-2, -1, 1, 2]);
    var b = pick(r, [-4, -3, -2, -1, 0, 1, 2, 3, 4]);
    var c = pick(r, [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]);
    var x0 = pick(r, [-3, -2, -1, 1, 2, 3]);
    var y0 = a * x0 * x0 + b * x0 + c;
    return {
      id: 'drill.plug', kind: 'plug', title: '二次函数代值',
      prompt: '二次函数 y = ' + poly2(a, b, c) + ' 的图象经过点 (' + d(x0) + ', t)，求 t。',
      fields: [{ type: 'num', label: 't =', ans: y0 }],
      tip: '点在图象上 → 把点的坐标代进解析式。',
      explain: ['点在图象上，就把它的横坐标代进解析式求纵坐标。',
        'x = ' + d(x0) + ' 时 y = ' + poly2(a, b, c) + ' = ' + d(y0) + '，所以 t = ' + d(y0) + '。'],
      fig: { type: 'parabola', a: a, h: -b / (2 * a), k: c - b * b / (4 * a), dots: [[x0, y0, '该点']] },
      kp: ['二次函数', '代入求值']
    };
  }

  function genEqDef(r) {
    var a = pick(r, [1, 2, 3]), b = ri(r, -5, 5), c = ri(r, -6, 6);
    var correct = poly2(a, b, c) + ' = 0';
    var pool = ['2x = 7', 'x² + 1 = 1/x', 'y = x² + x − 5', 'x³ + x = 0', 'x + 1/x = 3', '3x − 1 = 0'];
    var opts = [correct], guard = 0;
    while (opts.length < 4 && guard++ < 200) {
      var p = pick(r, pool);
      if (opts.indexOf(p) < 0) opts.push(p);
    }
    for (var i = opts.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1)), t = opts[i]; opts[i] = opts[j]; opts[j] = t;
    }
    return {
      id: 'drill.eqdef', kind: 'eqdef', title: '一元二次方程识别',
      prompt: '下列方程中，是关于 x 的一元二次方程的是（　）',
      fields: [{ type: 'choice', label: '', ans: opts.indexOf(correct), options: opts }],
      tip: '一元二次方程：只含一个未知数、整式方程、未知数最高次是 2（a ≠ 0）。',
      explain: ['一元二次方程要同时满足三条：只含一个未知数、整式方程、最高次是 2。',
        correct + ' 三条都满足；另外三个选项分别是一次、分式、三次或含两个未知数。'],
      kp: ['一元二次方程', '定义']
    };
  }

  function genPath(r) {
    var x1 = ri(r, -4, 1);
    var x2 = x1 + pick(r, [2, 3, 4]);
    var y1 = pick(r, [1, 2, 3]), y2 = pick(r, [1, 2, 3]);
    var px = (x1 * y2 + x2 * y1) / (y1 + y2);
    var guard = 0;
    while (!Number.isInteger(px) && guard++ < 60) {
      y1 = pick(r, [1, 2, 3]); y2 = pick(r, [1, 2, 3]);
      px = (x1 * y2 + x2 * y1) / (y1 + y2);
    }
    if (!Number.isInteger(px)) { y2 = y1; px = (x1 + x2) / 2; }
    return {
      id: 'drill.path', kind: 'path', title: '最短路径',
      prompt: '点 A(' + d(x1) + ', ' + d(y1) + ')、B(' + d(x2) + ', ' + d(y2) + ') 在 x 轴同侧，P 是 x 轴上的动点。当 AP + BP 最小时，P 的横坐标是多少？',
      fields: [{ type: 'num', label: 'P 的横坐标 =', ans: px }],
      tip: '作 A 关于 x 轴的对称点 A′，AP + BP 最小 ⟺ A′、P、B 三点共线。',
      explain: ['作 A 关于 x 轴的对称点 A′(' + d(x1) + ', ' + d(-y1) + ')。',
        'AP + BP 最小 ⟺ A′、P、B 共线，直线 A′B 与 x 轴的交点横坐标 = ' + frac(px) + '。'],
      fig: {
        type: 'points', dots: [[x1, y1, 'A'], [x2, y2, 'B'], [px, 0, 'P'], [x1, -y1, 'A′']],
        dashes: [[[x1, y1], [px, 0]], [[x2, y2], [px, 0]], [[x1, y1], [x1, -y1]]]
      },
      kp: ['图形的变换', '最短路径']
    };
  }

  /* ---------- 圆与二次函数的「基础考点」（取自第 11 周周练卷 11.11 的选择 1/3/6/10 与填空 9/12、解答 13） ----------
     这些题只考一条定义或一条公式，正好补「概念记混」这一档：点与圆的位置关系、
     弦/弧/直径、直角三角形外接圆、反证法第一步、顶点式最值、平移、闭区间最值。 */
  /* 每条判断都带一句「为什么对/为什么错」，解析里只讲这道题真正出现的四句话 */
  var CIRCLE_RIGHT = [
    { s: '直径是弦，弦不一定是直径', why: '直径过圆心，当然属于弦；弦不一定过圆心，所以不一定是直径' },
    { s: '圆中最长的弦是直径', why: '任何弦 ≤ 直径（2r），等号只在弦过圆心时成立' },
    { s: '过圆心的弦是直径', why: '这就是直径的定义（还要两端都在圆上，弦本身就满足）' },
    { s: '半圆是弧', why: '直径把圆分成两段弧，每段就叫半圆' },
    { s: '不在同一直线上的三点确定一个圆', why: '两边的中垂线交于唯一一点，那个点就是圆心' },
    { s: '同圆或等圆的半径相等', why: '同一个圆里所有半径都等于 r；等圆半径也相等' },
    { s: '弦的两端都在圆上', why: '弦的定义：圆上任意两点间的线段' },
    { s: '等弧的长度相等', why: '等弧能完全重合，长度自然相等（反过来不成立）' },
    { s: '直径所对的圆周角是直角', why: '直径的两端和圆上任一点构成直角三角形，斜边是直径' },
    { s: '半圆所对的圆周角是 90°', why: '就是「直径所对的圆周角是直角」，半圆的两端连起来就是直径' },
    { s: '圆内接四边形的对角互补', why: '一组对角所对的两段弧合起来是整个圆，两角和 = 360° ÷ 2 = 180°' },
    { s: '在同心圆中，同一圆心角所对的两条弧的度数相等', why: '弧的度数只由圆心角决定，与半径无关；半径不同只影响弧长' },
    { s: '平分弦（不是直径）的直径垂直于这条弦', why: '垂径定理的推论；被平分的弦若是直径则结论不成立' }
  ];
  var CIRCLE_WRONG = [
    { s: '弧是半圆，半圆是弧', why: '半圆是弧，但弧不一定是半圆——还有优弧、劣弧' },
    { s: '长度相等的弧是等弧', why: '等弧要求「能完全重合」，只在同圆或等圆中才谈；长度相等不够' },
    { s: '圆的任意一条弦都等于直径的一半', why: '弦长最大才是直径，一般弦比直径短，不是等于半径' },
    { s: '过圆心的线段是直径', why: '直径要求两端都在圆上，光过圆心不够' },
    { s: '半圆是弧，所以弧都是半圆', why: '前半句对、后半句错，弧还有优弧和劣弧' },
    { s: '三点确定一个圆', why: '要「不在同一直线上」的三点才确定一个圆' },
    { s: '弦是直径', why: '弦不一定过圆心，所以不一定是直径' },
    { s: '直径是圆中最短的弦', why: '反了：直径是最长的弦' },
    { s: '同圆中，弦越长，它到圆心的距离越大', why: '反了：弦越长离圆心越近，直径（最长）到圆心距离为 0' },
    { s: '圆上任意两点间的线段叫弧', why: '两点间的线段叫弦，两点间的「部分」才叫弧' },
    { s: '圆内接四边形的邻角互补', why: '互补的是对角（∠A + ∠C、∠B + ∠D），邻角不一定；这是最常见的记混' },
    { s: '圆内接四边形的对角相等', why: '对角是互补（和 180°），不是相等；只有矩形这种特殊情况才相等' },
    { s: '同一条弦所对的圆周角都相等', why: '要「同弧」所对的圆周角才相等；弦的两侧所对的圆周角互补' },
    { s: '直径所对的圆周角是 180°', why: '是 90°：直径当斜边，直角在圆上那一点' },
    { s: '相等的弦所对的弧相等', why: '缺少「在同圆或等圆中」的前提；同圆内一条弦还对着优弧、劣弧两条弧' },
    { s: '平分弦的直径平分弦所对的两条弧', why: '被平分的弦若是直径则不一定成立；要注明弦不是直径' }
  ];
  var ABSURD_CASES = [
    { concl: '一个三角形中不能有两个角是直角', ans: '三角形中有两个角是直角',
      bad: ['三角形中三个角都是直角', '三角形中没有直角', '三角形中只有一个直角'] },
    { concl: '在一个三角形中，至少有一个内角小于或等于 60°', ans: '三角形的三个内角都大于 60°',
      bad: ['三角形的三个内角都小于 60°', '三角形中有一个内角大于 60°', '三角形的三个内角都等于 60°'] },
    { concl: '若 a ≠ 0，则一元二次方程 ax² + bx + c = 0 至多有两个实数根', ans: '方程有三个或更多个实数根',
      bad: ['方程没有实数根', '方程恰好有两个实数根', '方程只有一个实数根'] },
    { concl: '两条直线被第三条直线所截，若同位角相等，则两直线平行', ans: '两直线不平行（相交）',
      bad: ['两直线平行', '同位角不相等', '两直线重合'] },
    { concl: '若 x² + y² = 0，则 x = y = 0', ans: 'x、y 不全为 0',
      bad: ['x = y = 0', 'x、y 都不为 0', 'x = 0 且 y ≠ 0'] },
    { concl: '一个数不是正数就是负数', ans: '一个数既不是正数也不是负数',
      bad: ['一个数是正数', '一个数是负数', '一个数既是正数又是负数'] }
  ];
  var RIGHT_TRI = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17],
    [7, 24, 25], [12, 16, 20], [20, 21, 29], [9, 40, 41], [10, 24, 26]];

  function shuffle(r, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  /* 静态题（ENTRY）的选项位置也要打散：写死 ans:0 时「依据」类选择题一路点 A 就能拿 90% */
  function shuffleChoices(q, r) {
    (q.fields || []).forEach(function (f) {
      if (f.type !== 'choice' || !f.options || f.options.length < 2) return;
      var right = f.options[f.ans];
      var opts = shuffle(r, f.options);
      f.options = opts;
      f.ans = opts.indexOf(right);
    });
    return q;
  }

  /* 点与圆的位置关系：d 和 r 比大小 */
  function genPtCirc(r) {
    var rad = ri(r, 2, 9);
    var kind = ri(r, 0, 2);                 /* 0 圆内 / 1 圆上 / 2 圆外 */
    var dist = kind === 0 ? Math.max(1, rad - ri(r, 1, rad - 1))
      : (kind === 1 ? rad : rad + ri(r, 1, 5));
    var word = ['在 ⊙O 内', '在 ⊙O 上', '在 ⊙O 外'][kind];
    var cmp = kind === 0 ? 'd < r' : (kind === 1 ? 'd = r' : 'd > r');
    return {
      id: 'drill.ptcirc', kind: 'ptcirc', title: '点与圆的位置关系',
      prompt: '⊙O 的半径为 ' + rad + '，点 P 到圆心 O 的距离为 ' + dist + '，则点 P（　）',
      fields: [{ type: 'choice', label: '', ans: kind, options: ['在 ⊙O 内', '在 ⊙O 上', '在 ⊙O 外'] }],
      tip: '只比一个量：点到圆心的距离 d 与半径 r。d 小在内、d 大在外、相等在圆上。',
      explain: ['d = ' + dist + '，r = ' + rad + '，所以 ' + cmp + '，点 P ' + word + '。',
        '注意：比的是半径 r，不是直径 2r = ' + (2 * rad) + '。'],
      kp: ['圆的基本性质', '点与圆的位置关系']
    };
  }

  /* 圆的基本概念：一句话判断对错 */
  function genCircleDef(r) {
    var right = pick(r, CIRCLE_RIGHT);
    var picked = [right], guard = 0;
    while (picked.length < 4 && guard++ < 100) {
      var w = pick(r, CIRCLE_WRONG);
      if (picked.indexOf(w) < 0) picked.push(w);
    }
    var opts = shuffle(r, picked.map(function (o) { return o.s; }));
    return {
      id: 'drill.circledef', kind: 'circledef', title: '圆的基本概念',
      prompt: '下列说法中，正确的是（　）',
      fields: [{ type: 'choice', label: '', ans: opts.indexOf(right.s), options: opts }],
      tip: '逐条卡定义：弦要「两端在圆上」，直径要「再过圆心」，等弧要「能完全重合」，三点定圆要「不共线」。',
      explain: [right.s + '：对，' + right.why + '。'].concat(
        picked.slice(1).map(function (w) { return w.s + '：错，' + w.why + '。'; })),
      kp: ['圆的基本性质', '弦·弧·直径']
    };
  }

  /* 直角三角形外接圆：斜边就是直径 */
  function genCircum(r) {
    var t = pick(r, RIGHT_TRI);
    var swap = r() < 0.5;
    var a = swap ? t[1] : t[0], b = swap ? t[0] : t[1], c = t[2];
    return {
      id: 'drill.circum', kind: 'circum', title: '直角三角形外接圆',
      prompt: '直角三角形的两条直角边分别是 ' + a + ' 和 ' + b + '，它的斜边和外接圆半径分别是多少？',
      fields: [
        { type: 'num', label: '斜边 =', ans: c },
        { type: 'num', label: '外接圆半径 =', ans: c / 2 }
      ],
      tip: '直角三角形的外接圆以斜边为直径 ⟹ 半径 = 斜边 ÷ 2。',
      explain: ['斜边 = √(' + a + '² + ' + b + '²) = √' + (a * a + b * b) + ' = ' + c + '。',
        '90° 的圆周角对着直径，所以斜边就是外接圆的直径，半径 = ' + c + ' ÷ 2 = ' + frac(c / 2) + '。',
        '坑：把两条直角边的平均数当半径，或者把斜边直接当半径。'],
      kp: ['圆的基本性质', '三角形外接圆']
    };
  }

  /* ---------- 圆的「三条辅助线 + 两个易忘推论」专项（2026-11-14 老师反馈） ----------
     老师原话：①连半径得等腰 ②见弦作弦心距 + 连半径用垂径 ③见直径得 90° 圆周角；
     两个推论容易忘：直径得 90° 圆周角、圆内接四边形对角互补。
     这里的每一题都强制带一个「依据」选择：孩子漏结论，是因为下笔时不写依据——
     先选依据、再算值，把「漏写」变成「选错就判错」。 */
  var CIRCLE_BASIS = {
    radius: 'OA = OB（同圆半径相等），等边对等角',
    perp: '垂直于弦的直径平分这条弦（垂径定理）',
    diam: '直径所对的圆周角是直角',
    cyc: '圆内接四边形对角互补',
    arc: '同弧所对的圆周角等于圆心角的一半',
    tan: '圆的切线垂直于过切点的半径',
    chordtan: '弦切角等于它所夹弧所对的圆周角（即圆心角的一半）'
  };
  /* 每个考点的干扰项单独列：只放「明显不是这条依据」的，
     别放「能推出它的上位定理」（把「圆周角＝圆心角一半」当 90° 的错项，学生有理由争）。 */
  var CIRCLE_BASIS_BAD = {
    radius: ['同弧所对的圆周角等于圆心角的一半', '直径所对的圆周角是直角', '圆内接四边形对角互补', '垂直于弦的直径平分这条弦（垂径定理）'],
    perp: ['同弧所对的圆周角等于圆心角的一半', '直径所对的圆周角是直角', '圆内接四边形对角互补', '等腰三角形的两底角相等'],
    diam: ['圆内接四边形对角互补', '等腰三角形的两底角相等', '垂直于弦的直径平分这条弦（垂径定理）', '等弧所对的弦相等'],
    cyc: ['圆内接四边形邻角互补（∠A + ∠B = 180°）', '圆内接四边形的对角相等', '直径所对的圆周角是直角', '垂直于弦的直径平分这条弦（垂径定理）'],
    arc: ['同弧所对的圆周角是圆心角的两倍', '直径所对的圆周角是直角', '圆内接四边形对角互补', '同圆中半径相等，等边对等角'],
    tan: ['直径所对的圆周角是直角', '同弧所对的圆周角等于圆心角的一半', '圆内接四边形对角互补', '等腰三角形的两底角相等'],
    chordtan: ['切线垂直于过切点的半径', '圆内接四边形对角互补', '直径所对的圆周角是直角']
  };
  /* 依据选择：正确项 + 3 个干扰项，位置随机 */
  function basisField(r, key, label) {
    var right = CIRCLE_BASIS[key];
    var bad = CIRCLE_BASIS_BAD[key];
    var picked = [right], guard = 0;
    while (picked.length < 4 && guard++ < 60) {
      var w = pick(r, bad);
      if (picked.indexOf(w) < 0) picked.push(w);
    }
    var opts = shuffle(r, picked);
    return { type: 'choice', label: label || '依据', ans: opts.indexOf(right), options: opts };
  }

  /* ① 连半径得等腰：同圆的两条半径相等 ⟹ 等腰 ⟹ 两底角相等 */
  function genRadiusIso(r) {
    var theta = 2 * ri(r, 20, 60);        /* 圆心角取偶数，底角一定是整数 */
    var half = (180 - theta) / 2;
    var askTheta = r() < 0.4;             /* 四成的题反过来：给底角求圆心角 */
    return {
      id: 'drill.radiusiso', kind: 'radiusiso', title: '连半径得等腰',
      prompt: askTheta
        ? '⊙O 中，A、B 在圆上，∠OAB = ' + half + '°。<br><span class="muted small">先连半径，再求圆心角 ∠AOB。</span>'
        : '⊙O 中，A、B 在圆上，∠AOB = ' + theta + '°。<br><span class="muted small">连半径 OA、OB 后，∠OAB 是多少？</span>',
      fields: [
        basisField(r, 'radius', '依据'),
        { type: 'num', label: askTheta ? '∠AOB =' : '∠OAB =', ans: askTheta ? theta : half, unit: '°' }
      ],
      tip: '圆里见到两条半径，先写「OA = OB」：同圆半径相等 ⟹ △OAB 是等腰三角形 ⟹ 两个底角相等，再接三角形内角和。',
      explain: ['OA = OB（同圆半径相等）⟹ △OAB 是等腰三角形，∠OAB = ∠OBA。',
        askTheta
          ? '∠OAB = ∠OBA = ' + half + '°，所以 ∠AOB = 180° − 2×' + half + '° = ' + theta + '°。'
          : '∠OAB = (180° − ' + theta + '°) ÷ 2 = ' + half + '°。',
        '「连半径」这条辅助线唯一的作用：把「半径相等」变成「等腰三角形」，后面的角和线段才有地方接。'],
      kp: ['圆的基本性质', '连半径得等腰']
    };
  }

  /* ② 见弦作弦心距 + 连半径，用垂径定理：弦长、弦心距、半径三者知二求一 */
  var CHORD_TRI = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17], [12, 16, 20]];
  function genPerpChord(r) {
    var t = pick(r, CHORD_TRI);           /* [半弦, 弦心距, 半径]，已经满足勾股 */
    var half = t[0], dist = t[1], rad = t[2];
    var ask = ri(r, 0, 2);                /* 0 求半径 / 1 求弦长 / 2 求弦心距 */
    var prompt, label, ans, chain;
    if (ask === 0) {
      prompt = '⊙O 的弦 AB = ' + (2 * half) + '，圆心 O 到 AB 的距离 OM = ' + dist + '。求 ⊙O 的半径。';
      label = '半径 OA ='; ans = rad;
      chain = 'OA = √(' + dist + '² + ' + half + '²) = √' + (rad * rad) + ' = ' + rad + '。';
    } else if (ask === 1) {
      prompt = '⊙O 的半径是 ' + rad + '，圆心 O 到弦 AB 的距离 OM = ' + dist + '。求弦 AB 的长。';
      label = 'AB ='; ans = 2 * half;
      chain = 'AM = √(' + rad + '² − ' + dist + '²) = √' + (half * half) + ' = ' + half + '，AB = 2AM = ' + (2 * half) + '。';
    } else {
      prompt = '⊙O 的半径是 ' + rad + '，弦 AB = ' + (2 * half) + '。求圆心 O 到 AB 的距离。';
      label = 'OM ='; ans = dist;
      chain = 'AM = ½AB = ' + half + '，OM = √(' + rad + '² − ' + half + '²) = √' + (dist * dist) + ' = ' + dist + '。';
    }
    var q = {
      id: 'drill.perpchord', kind: 'perpchord', title: '垂径定理',
      prompt: prompt,
      fields: [basisField(r, 'perp', '依据'), { type: 'num', label: label, ans: ans }],
      tip: '见弦 → 先作弦心距 OM ⊥ AB，再连 OA：垂径定理给 AM = ½AB，勾股给 OA² = OM² + AM²。',
      explain: ['OM ⊥ AB ⟹ AM = MB = ½AB（垂径定理），连 OA 得到 Rt△OAM。',
        chain,
        '套路：弦长、弦心距、半径三个量，知二求一；漏了「连半径」就没有直角三角形，漏了「弦心距」就没有直角。'],
      kp: ['圆的基本性质', '垂径定理']
    };
    /* 讲题图：unknown 决定底图画什么 —— 要问的那个量底图里既不画也不标。 */
    var unknown = ask === 0 ? 'rad' : (ask === 1 ? 'chord' : 'dist');
    var capOf = ask === 0 ? '题图：弦 AB = ' + (2 * half) + '，OM = ' + dist
      : (ask === 1 ? '题图：半径 ' + rad + '，OM = ' + dist : '题图：半径 ' + rad + '，弦 AB = ' + (2 * half));
    var expOf = ask === 0 ? ['中点：AM = MB', '斜边（对着直角 M）', String(rad)]
      : (ask === 1 ? ['中点：AM = MB', '斜边（对着直角 M）', String(half), String(2 * half)]
        : ['中点：AM = MB', '斜边（对着直角 M）', String(dist)]);
    attachTeachFig(q, 'circleChord', { half: half, dist: dist, rad: rad, unknown: unknown }, capOf, expOf);
    return q;
  }

  /* ③ 见直径得 90° 圆周角：AB 是直径 ⟹ ∠ACB = 90°，再算另一个锐角 */
  function genDiam90(r) {
    var a = ri(r, 25, 65);
    var b = 90 - a;
    return {
      id: 'drill.diam90', kind: 'diam90', title: '直径所对圆周角',
      prompt: 'AB 是 ⊙O 的直径，点 C 在 ⊙O 上，∠CAB = ' + a + '°。<br><span class="muted small">先由「AB 是直径」得 ∠ACB，再求 ∠ABC。</span>',
      fields: [
        basisField(r, 'diam', '∠ACB = 90° 的依据'),
        { type: 'num', label: '∠ACB =', ans: 90, unit: '°' },
        { type: 'num', label: '∠ABC =', ans: b, unit: '°' }
      ],
      tip: '见直径，先在图上标一个 90°：直径所对的圆周角是直角。再在直角三角形里用两锐角互余。',
      explain: ['AB 是直径，点 C 在圆上 ⟹ ∠ACB = 90°（直径所对的圆周角是直角）。',
        'Rt△ABC 中两锐角互余：∠ABC = 90° − ' + a + '° = ' + b + '°。',
        '坑：一看到圆就去算圆周角＝圆心角的一半，忘了直径这个 90° 是免费的。'],
      kp: ['圆的基本性质', '直径所对的圆周角']
    };
  }

  /* ④ 圆内接四边形对角互补：∠A + ∠C = 180°，∠B + ∠D = 180°（不是邻角互补） */
  function genCycQuad(r) {
    var A = ri(r, 45, 135), B = ri(r, 45, 135);
    return {
      id: 'drill.cycquad', kind: 'cycquad', title: '圆内接四边形',
      prompt: '四边形 ABCD 内接于 ⊙O，∠A = ' + A + '°，∠B = ' + B + '°。<br><span class="muted small">求 ∠C 和 ∠D。</span>',
      fields: [
        basisField(r, 'cyc', '依据'),
        { type: 'num', label: '∠C =', ans: 180 - A, unit: '°' },
        { type: 'num', label: '∠D =', ans: 180 - B, unit: '°' }
      ],
      tip: '圆内接四边形：对角互补（∠A + ∠C = 180°，∠B + ∠D = 180°），不是邻角互补。',
      explain: ['四边形 ABCD 内接于 ⊙O ⟹ 对角互补：∠A + ∠C = 180°，∠B + ∠D = 180°。',
        '∠C = 180° − ' + A + '° = ' + (180 - A) + '°；∠D = 180° − ' + B + '° = ' + (180 - B) + '°。',
        '坑：记成「邻角互补」就会拿 ∠A + ∠B 去凑 180°；对角是隔着一条对角线的那两个角。'],
      kp: ['圆的基本性质', '圆内接四边形']
    };
  }

  /* ---------- 25.3 / 26.3 / 29.2–30.3 的缺项（2026-11-19 按知识图谱补） ----------
     知识图谱（做题思维训练/知识图谱_诊断知识漏洞）九上第 25–30 章对照：
     原有题型只覆盖 29.1–29.2 的概念、垂径、直径所对圆周角、圆内接四边形。
     下面按「一条公式 / 一条判定」拆成题型，每个都带公式的来历和一条易错点。 */

  /* 弧长：l = n/360 × 2πr = nπr/180。答案问「kπ 里的 k」，先算占周角的几分之几。 */
  var ARC_PAIRS = [[30, 6], [30, 12], [45, 4], [45, 8], [45, 12], [60, 3], [60, 6], [60, 9], [60, 12],
    [90, 2], [90, 4], [90, 6], [90, 8], [90, 10], [90, 12], [120, 3], [120, 6], [120, 9], [120, 12],
    [135, 4], [135, 8], [135, 12], [150, 6], [150, 12], [180, 2], [180, 3], [180, 5], [180, 8], [180, 12],
    [270, 2], [270, 4], [270, 6], [270, 8], [270, 10]];
  function genArcLen(r) {
    var p = pick(r, ARC_PAIRS), n = p[0], rad = p[1];
    var k = n * rad / 180;
    var askN = r() < 0.4;                 /* 四成反过来：给弧长求圆心角 */
    var q = {
      id: 'drill.arclen', kind: 'arclen', title: '弧长',
      prompt: askN
        ? '一条弧的长为 ' + piText(k) + '，所在圆的半径为 ' + rad + '。这条弧所对的圆心角是多少度？'
        : '半径为 ' + rad + ' 的圆中，圆心角为 ' + n + '° 的弧长为 kπ。求 k。',
      fields: [{ type: 'num', label: askN ? '圆心角 =' : 'k =', ans: askN ? n : k, unit: askN ? '°' : '' }],
      tip: '弧长 = 圆心角占 360° 的几分之几 × 圆周长：l = n/360 × 2πr = nπr/180。分母是 180，不是 360。',
      explain: askN
        ? ['弧长公式：l = nπr/180，反过来 n = 180l/(πr)。',
          n + '° 由 ' + piText(k) + ' = nπ × ' + rad + '/180 解出：n = ' + frac(k) + ' × 180 ÷ ' + rad + ' = ' + n + '。',
          '核对：n = ' + n + '° 是周角的 ' + frac(n / 360) + '，圆周长 2πr = ' + 2 * rad + 'π，弧长 = ' + frac(n / 360) + ' × ' + 2 * rad + 'π = ' + piText(k) + '。']
        : ['弧长公式：l = n/360 × 2πr = nπr/180。',
          'l = ' + n + '/360 × 2π × ' + rad + ' = ' + piText(k) + '，所以 k = ' + frac(k) + '。',
          '核对：n = ' + n + '° 是周角的 ' + frac(n / 360) + '，圆周长 2πr = ' + 2 * rad + 'π，乘起来就是 ' + piText(k) + '。'],
      kp: ['圆的基本性质', '弧长']
    };
    /* askN（给弧长反求圆心角）不挂讲题图：底图必须画出圆心角，那正是要问的答案。 */
    if (!askN) {
      attachTeachFig(q, 'arcLen', { r: rad, angle: n },
        '题图：半径 ' + rad + '，圆心角 ' + n + '°',
        [frac(n / 360), piText(2 * rad), frac(k)]);
    }
    return q;
  }

  /* 扇形面积：S = n/360 × πr² = nπr²/360；已知弧长时 S = ½lr（两个公式互推）。 */
  var SECTOR_PAIRS = [[30, 6], [30, 12], [45, 4], [45, 8], [45, 12], [60, 6], [60, 12],
    [90, 2], [90, 4], [90, 6], [90, 8], [90, 10], [90, 12], [120, 3], [120, 6], [120, 9], [120, 12],
    [135, 4], [135, 8], [180, 2], [180, 4], [180, 6], [180, 8], [180, 10], [180, 12],
    [270, 2], [270, 4], [270, 6], [270, 8]];
  function genSector(r) {
    var p = pick(r, SECTOR_PAIRS), n = p[0], rad = p[1];
    var k = n * rad * rad / 360;
    var lk = n * rad / 180;               /* 弧长 = lk π；只有整除时才出「给弧长求面积」 */
    var variant = ri(r, 0, 2);
    if (variant === 2 && !Number.isInteger(lk)) variant = 0;
    var prompt, label, ans, unit, chain, check;
    if (variant === 0) {
      prompt = '半径为 ' + rad + '、圆心角为 ' + n + '° 的扇形面积为 kπ。求 k。';
      label = 'k ='; ans = k; unit = '';
      chain = 'S = ' + n + '/360 × π × ' + rad + '² = ' + frac(k) + 'π。';
      check = '对照：同样半径的整个圆面积是 ' + (rad * rad) + 'π，扇形占其中的 ' + frac(n / 360) + '。';
    } else if (variant === 1) {
      prompt = '一个扇形的面积为 ' + piText(k) + '，半径为 ' + rad + '。它的圆心角是多少度？';
      label = '圆心角 ='; ans = n; unit = '°';
      chain = piText(k) + ' = nπ × ' + rad + '²/360 ⟹ n = ' + frac(k) + ' × 360 ÷ ' + (rad * rad) + ' = ' + n + '。';
      check = '核对：n = ' + n + '° 是周角的 ' + frac(n / 360) + '，圆面积 ' + (rad * rad) + 'π，乘起来是 ' + piText(k) + '。';
    } else {
      prompt = '一个扇形的弧长为 ' + piText(lk) + '，半径为 ' + rad + '。它的面积为 kπ，求 k。';
      label = 'k ='; ans = k; unit = '';
      chain = 'S = ½ × 弧长 × 半径 = ½ × ' + piText(lk) + ' × ' + rad + ' = ' + piText(k) + '。';
      check = '也可以先求圆心角：n = ' + frac(lk) + ' × 180 ÷ ' + rad + ' = ' + n + '°，再代 S = nπr²/360，结果相同。';
    }
    var q = {
      id: 'drill.sector', kind: 'sector', title: '扇形面积',
      prompt: prompt,
      fields: [{ type: 'num', label: label, ans: ans, unit: unit }],
      tip: '扇形面积 = 圆心角占 360° 的几分之几 × 圆面积：S = nπr²/360；已知弧长时用 S = ½lr 更快。',
      explain: ['公式：S = n/360 × πr² = nπr²/360；由 l = nπr/180 可得 S = ½lr。', chain, check],
      kp: ['圆的基本性质', '扇形面积']
    };
    /* 只有 variant 0（给 n、r 求 k）挂讲题图：v1 要问的正是圆心角，v2 的圆心角不是题设，
       底图把它画出来等于提前给答案 —— 这两种变式不挂 fig，teachOf 自动退回 B1。 */
    if (variant === 0) {
      attachTeachFig(q, 'sectorArea', { r: rad, angle: n },
        '题图：半径 ' + rad + '，圆心角 ' + n + '°',
        [frac(n / 360), piText(rad * rad), frac(k)]);
    }
    return q;
  }

  /* 圆锥：侧面展开图是扇形——扇形半径 = 母线 l，扇形弧长 = 底面周长 2πr。
     S侧 = πrl，S全 = πr(l+r)，展开图圆心角 θ = 360r/l。 */
  var CONE_PAIRS = [[2, 6], [2, 8], [3, 4], [3, 5], [3, 6], [4, 6], [4, 8], [5, 6], [5, 10], [5, 12],
    [6, 8], [6, 10], [8, 10], [9, 12], [10, 12], [12, 15]];
  function genCone(r) {
    var p = pick(r, CONE_PAIRS), r0 = p[0], l0 = p[1];
    var variant = ri(r, 0, 2);
    if (variant === 2 && (360 * r0) % l0 !== 0) variant = r() < 0.5 ? 0 : 1;
    if (variant === 1) {
      var tri = pick(r, RIGHT_TRI);
      var rr = tri[0], hh = tri[1], ll = tri[2];
      return {
        id: 'drill.cone', kind: 'cone', title: '圆锥的侧面积',
        prompt: '圆锥的底面半径为 ' + rr + '，高为 ' + hh + '。求它的母线长，以及侧面积 kπ 里的 k。',
        fields: [
          { type: 'num', label: '母线 l =', ans: ll },
          { type: 'num', label: '侧面积 k =', ans: rr * ll }
        ],
        tip: '母线、底面半径、高构成直角三角形：l² = r² + h²；侧面积 S侧 = πrl（l 是母线，不是高）。',
        explain: ['在轴截面里，母线 l、底面半径 r、高 h 构成直角三角形：l = √(r² + h²)。',
          'l = √(' + rr + '² + ' + hh + '²) = ' + ll + '。',
          'S侧 = πrl = π × ' + rr + ' × ' + ll + ' = ' + (rr * ll) + 'π，所以 k = ' + (rr * ll) + '。'],
        kp: ['圆的基本性质', '圆锥的侧面积']
      };
    }
    if (variant === 2) {
      var theta = 360 * r0 / l0;
      return {
        id: 'drill.cone', kind: 'cone', title: '圆锥的侧面积',
        prompt: '把底面半径为 ' + r0 + '、母线长为 ' + l0 + ' 的圆锥侧面展开，得到一个扇形。求这个扇形的圆心角，以及它的弧长 kπ 里的 k。',
        fields: [
          { type: 'num', label: '圆心角 =', ans: theta, unit: '°' },
          { type: 'num', label: '弧长 k =', ans: 2 * r0 }
        ],
        tip: '侧面展开图的扇形：半径 = 母线 l，弧长 = 底面周长 2πr；圆心角 θ = 360r/l。',
        explain: ['展开后扇形的半径就是母线 l = ' + l0 + '，弧长就是底面圆的周长 2πr = ' + 2 * r0 + 'π，所以 k = ' + 2 * r0 + '。',
          '由弧长公式 ' + 2 * r0 + 'π = θπ × ' + l0 + '/180，得 θ = 360 × ' + r0 + ' ÷ ' + l0 + ' = ' + theta + '°。',
          '记住关系式：θ/360 = r/l（弧长占展开圆的比 = 底面半径占母线的比）。'],
        kp: ['圆的基本性质', '圆锥的侧面积']
      };
    }
    var sSide = r0 * l0, sAll = r0 * (l0 + r0);
    return {
      id: 'drill.cone', kind: 'cone', title: '圆锥的侧面积',
      prompt: '圆锥的底面半径为 ' + r0 + '，母线长为 ' + l0 + '。它的侧面积和全面积分别为 kπ、mπ，求 k 和 m。',
      fields: [
        { type: 'num', label: '侧面积 k =', ans: sSide },
        { type: 'num', label: '全面积 m =', ans: sAll }
      ],
      tip: 'S侧 = πrl（扇形面积），S全 = S侧 + 底面积 πr² = πr(l + r)。别把「全面积」漏掉底面。',
      explain: ['侧面积是展开扇形的面积：S侧 = πrl = π × ' + r0 + ' × ' + l0 + ' = ' + sSide + 'π。',
        '底面积 = πr² = ' + (r0 * r0) + 'π，所以 S全 = ' + sSide + 'π + ' + (r0 * r0) + 'π = ' + sAll + 'π。',
        '所以 k = ' + sSide + '，m = ' + sAll + '。'],
      kp: ['圆的基本性质', '圆锥的侧面积']
    };
  }

  /* 圆周角定理：同弧所对的圆周角 = 圆心角的一半；同弧的圆周角相等；
     同弦两侧的圆周角互补（它们所对的圆心角合起来 360°）。 */
  function genCircAngle(r) {
    var alpha = ri(r, 20, 80), theta = 2 * alpha;
    var variant = ri(r, 0, 3);
    var fields, prompt, explain, tip;
    if (variant === 0) {
      prompt = 'AB 是 ⊙O 的弦，点 C 在优弧 AB 上，圆心角 ∠AOB = ' + theta + '°。求圆周角 ∠ACB。';
      fields = [basisField(r, 'arc', '依据'), { type: 'num', label: '∠ACB =', ans: alpha, unit: '°' }];
      explain = ['∠AOB 与 ∠ACB 对着同一段弧 AB，同弧所对的圆周角 = 圆心角的一半。',
        '∠ACB = ½ × ' + theta + '° = ' + alpha + '°。',
        '坑：圆心角换成圆周角要除以 2，反过来才乘 2；题目问哪个角先圈出来。'];
      tip = '同弧：先找圆心角和圆周角是否对着同一段弧，再决定 ÷2 还是 ×2。';
    } else if (variant === 1) {
      prompt = '点 C 在 ⊙O 的优弧 AB 上，∠ACB = ' + alpha + '°。求圆心角 ∠AOB。';
      fields = [basisField(r, 'arc', '依据'), { type: 'num', label: '∠AOB =', ans: theta, unit: '°' }];
      explain = ['∠ACB 是圆周角，∠AOB 是它同弧所对的圆心角，圆周角 = 圆心角的一半。',
        '∠AOB = 2 × ' + alpha + '° = ' + theta + '°。',
        '坑：反过来求圆心角要乘 2，别也除以 2。'];
      tip = '已知圆周角求圆心角：×2；已知圆心角求圆周角：÷2。先写「同弧」再动笔。';
    } else if (variant === 2) {
      prompt = '点 C、D 都在 ⊙O 的优弧 AB 上，∠ACB = ' + alpha + '°。求 ∠ADB 和圆心角 ∠AOB。';
      fields = [basisField(r, 'arc', '依据'),
        { type: 'num', label: '∠ADB =', ans: alpha, unit: '°' },
        { type: 'num', label: '∠AOB =', ans: theta, unit: '°' }];
      explain = ['∠ACB 与 ∠ADB 对着同一段弧 AB，同弧所对的圆周角相等：∠ADB = ∠ACB = ' + alpha + '°。',
        '圆心角 = 圆周角 × 2：∠AOB = 2 × ' + alpha + '° = ' + theta + '°。',
        '这两个结论都要求「同弧」，而且点 C、D 要在同一侧的弧上（都在优弧）。'];
      tip = '同弧的两个圆周角相等；但它们对应的圆心角只有一个，别把 ∠AOB 也算成 ' + alpha + '°。';
    } else {
      prompt = '弦 AB 把 ⊙O 分成两段弧，点 C 在优弧 AB 上、点 D 在劣弧 AB 上，∠ACB = ' + alpha + '°。求 ∠ADB。';
      fields = [basisField(r, 'cyc', '依据'), { type: 'num', label: '∠ADB =', ans: 180 - alpha, unit: '°' }];
      explain = ['A、C、B、D 四点都在 ⊙O 上，顺次连成圆内接四边形 ACBD，对角互补。',
        '∠ACB + ∠ADB = 180°，所以 ∠ADB = 180° − ' + alpha + '° = ' + (180 - alpha) + '°。',
        '换个看法：C、D 在弦 AB 两侧，两个圆周角所对的圆心角合起来是 360°，各自一半加起来就是 180°。'];
      tip = '同弦两侧的圆周角互补（和 180°），不是相等；「同弧」才相等。';
    }
    return {
      id: 'drill.circangle', kind: 'circangle', title: '圆周角定理',
      prompt: prompt, fields: fields, tip: tip, explain: explain,
      kp: ['圆的基本性质', '圆周角定理']
    };
  }

  /* 弧、弦、圆心角：同圆或等圆中，圆心角相等 ⟺ 弧相等 ⟺ 弦相等（任一条成立，另两条也成立）。 */
  var ARC_CHORD_RIGHT = [
    { s: '在同圆或等圆中，相等的圆心角所对的弦相等', why: '圆心角相等 ⟹ 弧相等 ⟹ 弦相等，这是「三量相等」定理的一半' },
    { s: '在同圆中，等弧所对的圆心角相等', why: '等弧能完全重合，所对的圆心角自然相等' },
    { s: '在同圆中，相等的弦所对的劣弧相等', why: '圆心角、弦、劣弧三者一一对应，等弦可得等劣弧' }
  ];
  var ARC_CHORD_WRONG = [
    { s: '相等的圆心角所对的弧相等', why: '缺「在同圆或等圆中」这个前提；两个不同大小的圆里，相等的圆心角所对的弧长不一样' },
    { s: '相等的弦所对的弧相等', why: '一条弦对着两条弧（优弧、劣弧）；而且不同圆里的等弦也不保证弧相等' },
    { s: '长度相等的两条弧是等弧', why: '等弧要求能完全重合，半径不同时长度相等的弧并不重合' },
    { s: '圆心角越大，所对的弦一定越长', why: '离开「同圆或等圆」就不成立；缺前提的命题不能算对' }
  ];
  function genArcChord(r) {
    var variant = ri(r, 0, 2);
    if (variant === 0) {
      var n = pick(r, [40, 50, 60, 72, 80, 100]), ab = ri(r, 3, 12);
      return {
        id: 'drill.arcchord', kind: 'arcchord', title: '弧、弦、圆心角',
        prompt: '⊙O 中，∠AOB = ∠COD = ' + n + '°，弦 AB = ' + ab + '。求弦 CD。',
        fields: [{ type: 'num', label: 'CD =', ans: ab }],
        tip: '同圆中圆心角相等 ⟹ 所对的弦相等；看到「∠AOB = ∠COD」先写这条，再找弦。',
        explain: ['∠AOB = ∠COD，且在同一圆中，所以两段弧相等、两条弦相等。',
          'CD = AB = ' + ab + '。',
          '注意前提：必须「在同圆或等圆中」；不同圆里相等的圆心角所对的弦不一定相等。'],
        kp: ['圆的基本性质', '弧、弦、圆心角']
      };
    }
    if (variant === 1) {
      var m = pick(r, [2, 3, 4, 5, 7, 8, 11]);
      var minor = 360 / (m + 1), major = 360 - minor;
      return {
        id: 'drill.arcchord', kind: 'arcchord', title: '弧、弦、圆心角',
        prompt: '⊙O 的一条弦把圆周分成 1 : ' + m + ' 两段弧。求劣弧与优弧所对的圆心角。',
        fields: [
          { type: 'num', label: '劣弧圆心角 =', ans: minor, unit: '°' },
          { type: 'num', label: '优弧圆心角 =', ans: major, unit: '°' }
        ],
        tip: '两段弧的度数比 = 所对圆心角的比；两段弧合起来是整个圆 360°。',
        explain: ['两条弧一共 360°，比是 1 : ' + m + '，总份数 ' + (m + 1) + ' 份。',
          '劣弧圆心角 = 360° ÷ ' + (m + 1) + ' = ' + minor + '°，优弧圆心角 = ' + major + '°。',
          '核对：' + minor + '° + ' + major + '° = 360°。'],
        kp: ['圆的基本性质', '弧、弦、圆心角']
      };
    }
    var right = pick(r, ARC_CHORD_RIGHT);
    var picked = [right.s], guard = 0;
    while (picked.length < 4 && guard++ < 80) {
      var w = pick(r, ARC_CHORD_WRONG).s;
      if (picked.indexOf(w) < 0) picked.push(w);
    }
    var opts = shuffle(r, picked);
    return {
      id: 'drill.arcchord', kind: 'arcchord', title: '弧、弦、圆心角',
      prompt: '下列说法中，正确的是（　）',
      fields: [{ type: 'choice', label: '', ans: opts.indexOf(right.s), options: opts }],
      tip: '「圆心角、弧、弦三量相等」的共同前提是「在同圆或等圆中」；缺前提的命题一律当错。',
      explain: [right.s + '：对，' + right.why + '。'].concat(
        picked.slice(1).map(function (s) {
          var item = ARC_CHORD_WRONG.filter(function (x) { return x.s === s; })[0];
          return s + '：错，' + (item ? item.why : '缺少同圆或等圆的前提') + '。';
        })),
      kp: ['圆的基本性质', '弧、弦、圆心角']
    };
  }

  /* 直线与圆的位置关系：d < r 相交（2 个公共点）、d = r 相切（1 个）、d > r 相离（0 个）。 */
  function genLineCircle(r) {
    var rad = ri(r, 2, 10);
    var kind = ri(r, 0, 2);
    var dist = kind === 0 ? Math.max(1, rad - ri(r, 1, 4)) : (kind === 1 ? rad : rad + ri(r, 1, 4));
    var word = ['相交', '相切', '相离'][kind];
    var points = [2, 1, 0][kind];
    if (r() < 0.65) {
      return {
        id: 'drill.linecircle', kind: 'linecircle', title: '直线与圆的位置关系',
        prompt: '⊙O 的半径为 ' + rad + '，圆心 O 到直线 l 的距离 d = ' + dist + '。判断 l 与 ⊙O 的位置关系，并写出公共点个数。',
        fields: [
          { type: 'choice', label: '位置关系', ans: kind, options: ['相交', '相切', '相离'] },
          { type: 'num', label: '公共点个数 =', ans: points }
        ],
        tip: '只比 d 和 r：d < r 相交、d = r 相切、d > r 相离；公共点个数跟着是 2 / 1 / 0。',
        explain: ['d = ' + dist + '，r = ' + rad + '，所以 d ' + (kind === 0 ? '<' : kind === 1 ? '=' : '>') + ' r。',
          '直线与圆' + word + '，公共点有 ' + points + ' 个。',
          '坑：把 d 和直径 2r = ' + (2 * rad) + ' 比；要比半径 r。'],
        kp: ['直线与圆', '位置关系']
      };
    }
    return {
      id: 'drill.linecircle', kind: 'linecircle', title: '直线与圆的位置关系',
      prompt: '⊙O 的半径为 ' + rad + '，直线 l 与 ⊙O 相切。求圆心 O 到 l 的距离 d。',
      fields: [{ type: 'num', label: 'd =', ans: rad }],
      tip: '相切 ⟺ d = r：切线到圆心的距离等于半径。',
      explain: ['直线与圆相切 ⟺ 圆心到直线的距离 d = r。', '所以 d = ' + rad + '。',
        '这条等价关系也是「作垂直、证半径」判定切线的依据。'],
      kp: ['直线与圆', '位置关系']
    };
  }

  /* 切线的性质：切线垂直于过切点的半径；连 OA 得 Rt△，再用勾股/互余。 */
  function genTanProp(r) {
    var tri = pick(r, RIGHT_TRI);
    var rad = tri[0], pa = tri[1], op = tri[2];
    if (r() < 0.35) {
      var beta = ri(r, 20, 70);
      return {
        id: 'drill.tanprop', kind: 'tanprop', title: '切线的性质',
        prompt: 'PA 切 ⊙O 于点 A，∠AOP = ' + beta + '°。求 ∠P。',
        fields: [basisField(r, 'tan', '∠OAP = 90° 的依据'), { type: 'num', label: '∠P =', ans: 90 - beta, unit: '°' }],
        tip: '切线 ⟹ 半径 OA ⊥ PA，∠OAP = 90°；再在 Rt△OAP 里用两锐角互余。',
        explain: ['PA 是切线，A 是切点，所以 OA ⊥ PA，∠OAP = 90°。',
          'Rt△OAP 中两锐角互余：∠P = 90° − ' + beta + '° = ' + (90 - beta) + '°。',
          '坑：把 ∠AOP 当成 ∠P；∠AOP 是圆心处的角，∠P 在圆外。'],
        kp: ['直线与圆', '切线的性质']
      };
    }
    return {
      id: 'drill.tanprop', kind: 'tanprop', title: '切线的性质',
      prompt: 'PA 切 ⊙O 于点 A，OA = ' + rad + '，PA = ' + pa + '。求 OP。',
      fields: [basisField(r, 'tan', '∠OAP = 90° 的依据'), { type: 'num', label: 'OP =', ans: op }],
      tip: '切线 ⟹ OA ⊥ PA；把 OA、PA、OP 放进 Rt△OAP，用勾股定理。',
      explain: ['PA 切 ⊙O 于 A ⟹ OA ⊥ PA，∠OAP = 90°。',
        'OP = √(OA² + PA²) = √(' + rad + '² + ' + pa + '²) = √' + (op * op) + ' = ' + op + '。',
        '坑：把 OP 当直角边；直角在切点 A，OP 一定是斜边。'],
      kp: ['直线与圆', '切线的性质']
    };
  }

  /* 切线的判定：经过半径外端且垂直于这条半径的直线是切线。
     给三边满足勾股 ⟹ 角是 90° ⟹ 垂直 ⟹ 切线；没给公共点时用「作垂直、证 d = r」。 */
  function genTanJudge(r) {
    var tri = pick(r, RIGHT_TRI);
    var rad = tri[0], ab = tri[1], ob = tri[2];
    var rightOpt = 'OA² + AB² = OB² ⟹ ∠OAB = 90°，AB 过半径外端 A 且垂直于 OA';
    var opts = shuffle(r, [rightOpt, 'OB 是 ⊙O 的直径', 'AB = OA，△OAB 是等边三角形', '∠AOB = 90°']);
    var relOpts = shuffle(r, ['相交', '相切', '相离']);
    return {
      id: 'drill.tanjudge', kind: 'tanjudge', title: '切线的判定',
      prompt: 'OA 是 ⊙O 的半径，OA = ' + rad + '，AB = ' + ab + '，OB = ' + ob + '。判断直线 AB 与 ⊙O 的位置关系，并选出判定的依据。',
      fields: [
        { type: 'choice', label: '位置关系', ans: relOpts.indexOf('相切'), options: relOpts },
        { type: 'choice', label: '依据', ans: opts.indexOf(rightOpt), options: opts }
      ],
      tip: '判定切线两条路：已知公共点 → 连半径、证垂直；没有公共点 → 作垂直、证 d = r。这题 A 是公共点。',
      explain: ['OA² + AB² = ' + (rad * rad) + ' + ' + (ab * ab) + ' = ' + (ob * ob) + ' = OB²，所以 ∠OAB = 90°，AB ⊥ OA。',
        'AB 经过半径 OA 的外端 A，且垂直于 OA，所以 AB 是 ⊙O 的切线。',
        '坑：只看到「AB 过圆上一点」就说相切——还必须垂直；两个条件缺一不可。'],
      kp: ['直线与圆', '切线的判定']
    };
  }

  /* 切线长定理：从圆外一点引两条切线，切线长相等，OP 平分两切线的夹角。 */
  function genTanLen(r) {
    var variant = ri(r, 0, 2);
    var pa = ri(r, 4, 12);
    if (variant === 0) {
      return {
        id: 'drill.tanlen', kind: 'tanlen', title: '切线长定理',
        prompt: 'PA、PB 分别切 ⊙O 于 A、B，PA = ' + pa + '。求 PB。',
        fields: [{ type: 'num', label: 'PB =', ans: pa }],
        tip: '从圆外一点引两条切线，切线长相等：PA = PB。',
        explain: ['由切线长定理，PA = PB。', '所以 PB = ' + pa + '。',
          '坑：把切线与割线混了；从圆外一点引两条「切线」，切线长才相等。'],
        kp: ['直线与圆', '切线长定理']
      };
    }
    if (variant === 1) {
      var gamma = 2 * ri(r, 15, 35);
      return {
        id: 'drill.tanlen', kind: 'tanlen', title: '切线长定理',
        prompt: 'PA、PB 分别切 ⊙O 于 A、B，∠APB = ' + gamma + '°。求 ∠APO 和 ∠AOB。',
        fields: [
          { type: 'num', label: '∠APO =', ans: gamma / 2, unit: '°' },
          { type: 'num', label: '∠AOB =', ans: 180 - gamma, unit: '°' }
        ],
        tip: 'OP 平分 ∠APB；四边形 PAOB 中 ∠PAO = ∠PBO = 90°，所以 ∠AOB = 180° − ∠APB。',
        explain: ['PA = PB，OP = OP，OA = OB，所以 △OAP ≌ △OBP，OP 平分 ∠APB：∠APO = ' + gamma + '° ÷ 2 = ' + (gamma / 2) + '°。',
          '四边形 PAOB 中，∠PAO = ∠PBO = 90°，内角和 360°：∠AOB = 360° − 90° − 90° − ' + gamma + '° = ' + (180 - gamma) + '°。',
          '坑：把 ∠AOB 算成 180° − ' + (gamma / 2) + '°；两个直角已经占掉 180°。'],
        kp: ['直线与圆', '切线长定理']
      };
    }
    return {
      id: 'drill.tanlen', kind: 'tanlen', title: '切线长定理',
      prompt: 'PA、PB 分别切 ⊙O 于 A、B，∠APB = 60°，PA = ' + pa + '。求 AB。',
      fields: [{ type: 'num', label: 'AB =', ans: pa }],
      tip: 'PA = PB 且夹角 60° ⟹ △PAB 是等边三角形。',
      explain: ['PA = PB（切线长相等），又 ∠APB = 60°，所以 △PAB 是等边三角形。',
        'AB = PA = ' + pa + '。',
        '坑：只想到「等腰」就停；顶角 60° 的等腰三角形就是等边三角形。'],
      kp: ['直线与圆', '切线长定理']
    };
  }

  /* 三角形的内切圆：内心 = 三条角平分线交点；直角三角形 r = (a + b − c)/2；
     任意三角形 ∠AIB = 90° + ∠C/2。 */
  function genIncircle(r) {
    if (r() < 0.55) {
      var tri = pick(r, RIGHT_TRI);
      var a = tri[0], b = tri[1], c = tri[2];
      var rin = (a + b - c) / 2;
      return {
        id: 'drill.incircle', kind: 'incircle', title: '三角形的内切圆',
        prompt: '直角三角形的两条直角边分别为 ' + a + '、' + b + '，求它的内切圆半径。',
        fields: [{ type: 'num', label: 'r =', ans: rin }],
        tip: '直角三角形内切圆半径 r = (a + b − c)/2（c 是斜边）；也可以 r = 面积 ÷ 半周长。',
        explain: ['斜边 c = √(' + a + '² + ' + b + '²) = ' + c + '。',
          'r = (a + b − c)/2 = (' + a + ' + ' + b + ' − ' + c + ')/2 = ' + frac(rin) + '。',
          '记住：内切圆半径是「面积 = ½ × 周长 × r」里的 r，面积法对任意三角形都成立。'],
        kp: ['直线与圆', '三角形的内切圆']
      };
    }
    var capC = 2 * ri(r, 15, 45);            /* 取偶数，保证 ∠AIB 是整数 */
    var capA = ri(r, 40, 150 - capC), capB = 180 - capC - capA;
    var aib = 90 + capC / 2;
    return {
      id: 'drill.incircle', kind: 'incircle', title: '三角形的内切圆',
      prompt: '△ABC 的内切圆圆心为 I，∠A = ' + capA + '°，∠B = ' + capB + '°。求 ∠AIB。',
      fields: [{ type: 'num', label: '∠AIB =', ans: aib, unit: '°' }],
      tip: '内心在角平分线上：∠IAB = ½∠A，∠IBA = ½∠B，再在 △AIB 里用内角和。',
      explain: ['I 是内心，AI、BI 分别平分 ∠A、∠B。',
        '∠IAB + ∠IBA = ½ × (' + capA + '° + ' + capB + '°) = ' + ((capA + capB) / 2) + '°。',
        '∠AIB = 180° − ' + ((capA + capB) / 2) + '° = ' + aib + '°（也等于 90° + ½∠C，∠C = ' + capC + '°）。'],
      kp: ['直线与圆', '三角形的内切圆']
    };
  }

  /* 正多边形与圆：中心角 = 360/n；正 n 边形内角 = 180 − 360/n；正六边形半径 = 边长；
     正三角形边心距 = 外接圆半径的一半。 */
  var REGULAR_INNER = [[120, 6], [135, 8], [140, 9], [144, 10], [150, 12], [156, 15], [108, 5]];
  function genRegular(r) {
    var variant = ri(r, 0, 3);
    if (variant === 0) {
      var n = pick(r, [3, 4, 6, 8, 12]);
      return {
        id: 'drill.regular', kind: 'regular', title: '正多边形与圆',
        prompt: '正 ' + n + ' 边形的中心角是多少度？',
        fields: [{ type: 'num', label: '中心角 =', ans: 360 / n, unit: '°' }],
        tip: '中心角 = 360° ÷ 边数；它和每个内角加起来等于 180°。',
        explain: ['正 n 边形的 n 个中心角合起来是整个周角 360°。',
          '中心角 = 360° ÷ ' + n + ' = ' + (360 / n) + '°。',
          '别和「内角」混：内角 = 180° − 中心角 = ' + (180 - 360 / n) + '°。'],
        kp: ['直线与圆', '正多边形与圆']
      };
    }
    if (variant === 1) {
      var pair = pick(r, REGULAR_INNER), inner = pair[0], sides = pair[1];
      return {
        id: 'drill.regular', kind: 'regular', title: '正多边形与圆',
        prompt: '一个正 n 边形的每个内角都是 ' + inner + '°，求 n。',
        fields: [{ type: 'num', label: 'n =', ans: sides }],
        tip: '内角 = 180° − 360°/n；先求外角 360°/n = 180° − 内角，再求 n。',
        explain: ['外角 = 180° − ' + inner + '° = ' + (180 - inner) + '°。',
          '正多边形外角和是 360°：n = 360° ÷ ' + (180 - inner) + '° = ' + sides + '。',
          '核对：内角 = 180° − 360°/' + sides + ' = ' + inner + '°。'],
        kp: ['直线与圆', '正多边形与圆']
      };
    }
    if (variant === 2) {
      var side = ri(r, 2, 10);
      return {
        id: 'drill.regular', kind: 'regular', title: '正多边形与圆',
        prompt: '正六边形的边长为 ' + side + '，求它的外接圆半径。',
        fields: [{ type: 'num', label: '外接圆半径 =', ans: side }],
        tip: '正六边形的中心角 60°，中心与相邻两顶点构成等边三角形，所以外接圆半径 = 边长。',
        explain: ['正六边形的中心角 = 360° ÷ 6 = 60°；半径 OA = OB，△OAB 是等边三角形。',
          '所以外接圆半径 = 边长 = ' + side + '。',
          '这条「正六边形半径 = 边长」在求弧长、扇形、圆锥时经常用到。'],
        kp: ['直线与圆', '正多边形与圆']
      };
    }
    var R = pick(r, [4, 6, 8, 10]);
    return {
      id: 'drill.regular', kind: 'regular', title: '正多边形与圆',
      prompt: '正三角形的外接圆半径为 ' + R + '，求它的边心距。',
      fields: [{ type: 'num', label: '边心距 =', ans: R / 2 }],
      tip: '正三角形边心距 = 外接圆半径的一半；也可以用 30° 的直角三角形算。',
      explain: ['正三角形中心角 120°，半径、边心距、半边长构成含 30° 的直角三角形。',
        '边心距 = R · sin 30° = ' + R + ' × ½ = ' + frac(R / 2) + '。',
        '记住比例：正三角形 R : r : 边 = 2 : 1 : 2√3。'],
      kp: ['直线与圆', '正多边形与圆']
    };
  }

  /* 增长率与传播：a(1+x)² = b（连续两轮同一百分率）；传播问题 (1+x)² = 总人数。 */
  var GROWTH_CASES = [
    { a: 100, x: 10, up: true }, { a: 100, x: 20, up: true }, { a: 200, x: 10, up: true }, { a: 200, x: 20, up: true },
    { a: 500, x: 10, up: true }, { a: 500, x: 20, up: true }, { a: 1000, x: 10, up: true },
    { a: 100, x: 10, up: false }, { a: 200, x: 10, up: false }, { a: 500, x: 10, up: false }, { a: 1000, x: 20, up: false }
  ];
  function genGrowth(r) {
    if (r() < 0.55) {
      var c = pick(r, GROWTH_CASES);
      var rate = c.up ? 1 + c.x / 100 : 1 - c.x / 100;
      var b = Math.round(c.a * rate * rate);
      return {
        id: 'drill.growth', kind: 'growth', title: '增长率与传播',
        prompt: '某商品原价 ' + c.a + ' 元，连续两次' + (c.up ? '涨价' : '降价') + '，每次' + (c.up ? '涨价' : '降价') +
          '的百分率相同，现价为 ' + b + ' 元。求每次' + (c.up ? '涨价' : '降价') + '的百分率（填数字，如 10 表示 10%）。',
        fields: [{ type: 'num', label: '百分率 =', ans: c.x, unit: '%' }],
        tip: '连续两次同一百分率：a(1 ± x)² = b；先开方求 1 ± x，再解出 x。另一个根不合实际意义（百分率不能为负，降价率也不能 ≥ 100%），要舍去。',
        explain: ['设每次' + (c.up ? '涨价' : '降价') + '的百分率为 x，则 ' + c.a + '(1 ' + (c.up ? '+' : '−') + ' x)² = ' + b + '。',
          '(1 ' + (c.up ? '+' : '−') + ' x)² = ' + (b / c.a) + '，1 ' + (c.up ? '+' : '−') + ' x = ' + rate + '，x = ' + (c.x / 100) + ' = ' + c.x + '%。',
          '坑：把两轮当成「一共涨 2x」；两轮是乘法，不是加法。'],
        kp: ['一元二次方程', '实际问题（增长率）']
      };
    }
    var xx = pick(r, [4, 5, 6, 7, 8, 9]);
    var total = (1 + xx) * (1 + xx);
    return {
      id: 'drill.growth', kind: 'growth', title: '增长率与传播',
      prompt: '有 1 人患流感，经过两轮传染后共有 ' + total + ' 人患流感。每轮 1 人传染几人？',
      fields: [{ type: 'num', label: '每轮 1 人传染 =', ans: xx, unit: '人' }],
      tip: '传播问题：1 人第一轮传染 x 人，共 1 + x 人；第二轮这 1 + x 人每人再传染 x 人，总数 (1 + x)²。',
      explain: ['设每轮 1 人传染 x 人：第一轮后共 1 + x 人，第二轮后共 (1 + x) + (1 + x)x = (1 + x)² 人。',
        '(1 + x)² = ' + total + '，1 + x = ' + (1 + xx) + '，x = ' + xx + '（负数解舍去）。',
        '坑：第二轮只算新增的 x(1 + x) 人，忘了加上第一轮的 1 + x 人。'],
      kp: ['一元二次方程', '实际问题（传播）']
    };
  }

  /* 面积问题：设宽为 x，长用 x 表示，面积列方程；解出两个根后按「边长为正、长 ≥ 宽」取舍。 */
  var AREA_CASES = [{ w: 5, a: 3 }, { w: 6, a: 4 }, { w: 8, a: 5 }, { w: 4, a: 3 }, { w: 7, a: 2 }, { w: 6, a: 2 }];
  function genAreaEq(r) {
    if (r() < 0.55) {
      var c = pick(r, AREA_CASES), w = c.w, a = c.a, l = w + a, S = w * l;
      return {
        id: 'drill.areaeq', kind: 'areaeq', title: '面积问题',
        prompt: '一个长方形的长比宽多 ' + a + ' 米，面积是 ' + S + ' 平方米。求它的宽和长。',
        fields: [
          { type: 'num', label: '宽 =', ans: w, unit: '米' },
          { type: 'num', label: '长 =', ans: l, unit: '米' }
        ],
        tip: '设宽为 x 米，则长为 (x + ' + a + ') 米，面积列方程 x(x + ' + a + ') = ' + S + '；两根里舍去负根。',
        explain: ['设宽为 x 米，长为 (x + ' + a + ') 米：x(x + ' + a + ') = ' + S + '。',
          '整理得 x² + ' + a + 'x − ' + S + ' = 0，因式分解 (x − ' + w + ')(x + ' + l + ') = 0，x = ' + w + ' 或 x = −' + l + '。',
          '长度不能为负，舍去 −' + l + '，所以宽 ' + w + ' 米、长 ' + l + ' 米。'],
        kp: ['一元二次方程', '实际问题（面积）']
      };
    }
    var pair = pick(r, [[5, 8], [4, 6], [5, 12], [7, 10], [6, 9], [3, 8]]);
    var w2 = pair[0], l2 = pair[1];
    var C = 2 * (w2 + l2), S2 = w2 * l2;
    return {
      id: 'drill.areaeq', kind: 'areaeq', title: '面积问题',
      prompt: '一个长方形的周长是 ' + C + ' 米，面积是 ' + S2 + ' 平方米。求它的宽和长。',
      fields: [
        { type: 'num', label: '宽 =', ans: w2, unit: '米' },
        { type: 'num', label: '长 =', ans: l2, unit: '米' }
      ],
      tip: '周长给的是「长 + 宽」：设宽为 x，则长为 (' + (C / 2) + ' − x)，再列面积方程。',
      explain: ['长 + 宽 = ' + C + ' ÷ 2 = ' + (C / 2) + ' 米。设宽为 x，则长为 (' + (C / 2) + ' − x)。',
        'x(' + (C / 2) + ' − x) = ' + S2 + '，整理得 x² − ' + (C / 2) + 'x + ' + S2 + ' = 0，解得 x = ' + w2 + ' 或 ' + l2 + '。',
        '两个根分别对应宽和长（长 ≥ 宽），所以宽 ' + w2 + ' 米、长 ' + l2 + ' 米。'],
      kp: ['一元二次方程', '实际问题（面积）']
    };
  }

  /* 二次函数与一元二次方程：图象与 x 轴交点的横坐标就是方程的根；
     对称轴平分两根：x1 + x2 = 2h，b = −(x1 + x2)，c = x1x2（a = 1）。 */
  function genFxEq(r) {
    var x1 = pick(r, [-4, -3, -2, -1, 1, 2]);
    /* 避开两个退化样本：对称轴 x = 0（b = 0）和 B 落在原点（c = 0）——数学成立，但 0 容易被当成漏填 */
    var ks = [1, 2, 3, 4].filter(function (k) { return k !== -x1 && x1 + 2 * k !== 0; });
    var h = x1 + pick(r, ks);                /* 对称轴在两根之间，x2 = 2h − x1 */
    var x2 = 2 * h - x1;
    var b = -(x1 + x2), c = x1 * x2;
    return {
      id: 'drill.fxeq', kind: 'fxeq', title: '二次函数与一元二次方程',
      prompt: '二次函数 y = x² + bx + c 的图象与 x 轴交于点 A(' + d(x1) + ', 0)，对称轴是直线 x = ' + d(h) +
        '。求另一个交点 B 的横坐标，以及 b、c。',
      fields: [
        { type: 'num', label: 'B 的横坐标 =', ans: x2 },
        { type: 'num', label: 'b =', ans: b },
        { type: 'num', label: 'c =', ans: c }
      ],
      tip: '图象与 x 轴交点的横坐标 = 方程 x² + bx + c = 0 的根；对称轴在两根正中间，x1 + x2 = 2h。',
      explain: ['A(' + d(x1) + ', 0) 在 x 轴上，所以 x = ' + d(x1) + ' 是方程 x² + bx + c = 0 的一个根。',
        '对称轴 x = ' + d(h) + ' 在两根正中间：(x1 + x2)/2 = ' + d(h) + '，x2 = 2×' + d(h) + ' − (' + d(x1) + ') = ' + d(x2) + '，所以 B(' + d(x2) + ', 0)。',
        '由韦达定理：b = −(x1 + x2) = ' + d(b) + '，c = x1·x2 = ' + d(c) + '。'],
      kp: ['二次函数', '二次函数与一元二次方程']
    };
  }

  /* 反证法第一步：假设结论的反面 */
  function genAbsurd(r) {
    var it = pick(r, ABSURD_CASES);
    var opts = shuffle(r, [it.ans].concat(it.bad));
    return {
      id: 'drill.absurd', kind: 'absurd', title: '反证法第一步',
      prompt: '用反证法证明「' + it.concl + '」时，第一步应假设（　）',
      fields: [{ type: 'choice', label: '', ans: opts.indexOf(it.ans), options: opts }],
      tip: '反证法第一步 = 假设结论的反面成立：只否定结论本身，不加强、不减弱。',
      explain: ['结论「' + it.concl + '」的反面是「' + it.ans + '」，所以第一步假设它成立。',
        '坑：把「加强版」（更极端的说法）或「减弱版」当反面——反证法只认结论的精确否定。'],
      kp: ['推理与证明', '反证法']
    };
  }

  /* 顶点式最值：a 的符号定最大还是最小，最值是 k */
  function genVertexMax(r) {
    var a = pick(r, [-2, -1, 1, 2]);
    var h = ri(r, -4, 4), k = ri(r, -6, 6);
    var hasMin = a > 0;
    var coef = leadCoef(a);
    return {
      id: 'drill.vertexmax', kind: 'vertexmax', title: '顶点式最值',
      prompt: '二次函数 y = ' + coef + binom(h) + '²' + kterm(k) + ' 有最大值还是最小值？最值是多少？',
      fields: [
        { type: 'choice', label: '有', ans: hasMin ? 0 : 1, options: ['最小值', '最大值'] },
        { type: 'num', label: '最值 =', ans: k }
      ],
      tip: '顶点式 y = a(x − h)² + k：a > 0 开口向上有最小值，a < 0 开口向下有最大值，最值就是 k。',
      explain: ['a = ' + d(a) + (hasMin ? ' > 0，开口向上，所以有最小值' : ' < 0，开口向下，所以有最大值')
        + '，等于顶点的纵坐标 ' + d(k) + '。',
        '顶点是 (' + d(h) + ', ' + d(k) + ')：横坐标 ' + d(h) + ' 不是最值，别填错。'],
      fig: { type: 'parabola', a: a, h: h, k: k, dots: [[h, k, '顶点']] },
      kp: ['二次函数', '最值']
    };
  }

  /* 平移：左加右减、上加下减 */
  function genShift(r) {
    var a = pick(r, [-2, -1, 1, 2]);
    var h = ri(r, -3, 3), k = ri(r, -3, 3);
    var dirX = r() < 0.5 ? -1 : 1, dx = ri(r, 1, 3);
    var dirY = r() < 0.5 ? -1 : 1, dy = ri(r, 1, 3);
    var h2 = h + dirX * dx, k2 = k + dirY * dy;
    var b = -2 * a * h, c = a * h * h + k;
    var b2 = -2 * a * h2, c2 = a * h2 * h2 + k2;
    return {
      id: 'drill.shift', kind: 'shift', title: '抛物线平移',
      prompt: '把抛物线 y = ' + poly2(a, b, c) + ' 先' + (dirY < 0 ? '向下' : '向上') + '平移 ' + dy +
        ' 个单位，再' + (dirX < 0 ? '向左' : '向右') + '平移 ' + dx + ' 个单位。平移后的解析式是？',
      fields: [{ type: 'expr', form: 'general', tpl: 'y = {}x² + {}x + {}', label: '平移后的解析式', ans: [a, b2, c2] }],
      tip: '平移只动顶点，a 不变：左加右减（动横坐标）、上加下减（动纵坐标）。',
      explain: ['先配方找原顶点：y = ' + poly2(a, b, c) + ' = ' + leadCoef(a) + binom(h) + '²' + kterm(k) + '，顶点 (' + d(h) + ', ' + d(k) + ')。',
        '顶点平移后是 (' + d(h2) + ', ' + d(k2) + ')，开口不变，所以新解析式 y = ' + leadCoef(a) + binom(h2) + '²' + kterm(k2) + '。',
        '展开成一般式：y = ' + poly2(a, b2, c2) + '。缺哪一项就填 0。'],
      fig: { type: 'parabola', a: a, h: h2, k: k2, dots: [[h, k, '原顶点'], [h2, k2, '新顶点']], ghost: [{ a: a, h: h, k: k }] },
      kp: ['二次函数', '平移']
    };
  }

  /* 闭区间最值：先看顶点在不在区间里 */
  function genRangeMax(r) {
    var a = pick(r, [-2, -1, 1, 2]);
    var h = ri(r, -2, 2), k = ri(r, -3, 3);
    var mode = ri(r, 0, 2);
    var p, q;
    if (mode === 0) { p = h - ri(r, 1, 4); q = h + ri(r, 1, 4); }
    else if (mode === 1) { p = h + ri(r, 1, 3); q = p + ri(r, 1, 3); }
    else { q = h - ri(r, 1, 3); p = q - ri(r, 1, 3); }
    function val(x) { return a * (x - h) * (x - h) + k; }
    var yp = val(p), yq = val(q);
    var cand = [yp, yq];
    if (mode === 0) cand.push(k);
    var lo = Math.min.apply(null, cand), hi = Math.max.apply(null, cand);
    var inside = mode === 0;
    return {
      id: 'drill.rangemax', kind: 'rangemax', title: '闭区间最值',
      prompt: '二次函数 y = ' + poly2(a, -2 * a * h, a * h * h + k) + '，当 ' + d(p) + ' ≤ x ≤ ' + d(q) +
        ' 时，它的最小值和最大值分别是多少？',
      fields: [
        { type: 'num', label: '最小值 =', ans: lo },
        { type: 'num', label: '最大值 =', ans: hi }
      ],
      tip: '先看顶点横坐标在不在区间里：在，就有一个最值在顶点取；不在，两个最值都在端点取。',
      explain: ['对称轴 x = ' + d(h) + (inside ? '，落在区间 [' + d(p) + ', ' + d(q) + '] 内，所以顶点是其中一个最值：y(' + d(h) + ') = ' + d(k) + '。'
        : '，不在区间 [' + d(p) + ', ' + d(q) + '] 内，所以这段图象是单调的，两个最值都在端点取。'),
        '两个端点：y(' + d(p) + ') = ' + d(yp) + '，y(' + d(q) + ') = ' + d(yq) + '。',
        '比一比得：最小值 ' + d(lo) + '，最大值 ' + d(hi) + '。',
        '坑：不看顶点在不在区间里，直接写「最小值 = 顶点纵坐标」。'],
      fig: { type: 'parabola', a: a, h: h, k: k, dots: [[p, yp, 'x=' + d(p)], [q, yq, 'x=' + d(q)], [h, k, '顶点']] },
      kp: ['二次函数', '区间最值']
    };
  }

  /* ---------- 2026-12-22 按 12 月月考失分补 8 类（训练记录对照见 docs/数学训练记录重合面分析与冲刺导航评估-2026-12-22.md） ---------- */

  /* Q15：定圆 + 定点 + 中点轨迹 ⇒ 新圆半径 = 原半径/2，圆心 = 两圆心连线中点 */
  function genMidLocus(r) {
    var L = pick(r, [4, 6, 8, 10, 12]);
    var R = pick(r, [2, 4, 6]);
    if (R >= L) R = L - 2;
    var mx = L / 2, rad = R / 2;
    return {
      id: 'drill.midlocus', kind: 'midlocus', title: '中点轨迹求最值',
      prompt: '平面内 B(0,0) 为定点，⊙C 的圆心为 C(' + d(L) + ',0)、半径为 ' + d(R) + '。' +
        '点 D 在 ⊙C 上运动，E 是线段 BD 的中点。求 BE 的最大值和最小值。',
      fields: [
        { type: 'num', label: 'BE 最大值 =', ans: mx + rad },
        { type: 'num', label: 'BE 最小值 =', ans: mx - rad }
      ],
      tip: '中点轨迹：D 在定圆 ⊙C 上，E = BD 中点 ⟹ E 在以 BC 中点 M 为圆心、半径 = 原半径一半的新圆上；最值 = 圆心距 ± 新半径。',
      explain: ['设 M 为 BC 的中点，则 BM = ' + d(mx) + '；因 E 是 BD 中点，ME = ½CD = ' + d(rad) + '（中位线）。',
        '所以 E 在以 M 为圆心、' + d(rad) + ' 为半径的圆上运动。',
        'BE 最大 = BM + 新半径 = ' + d(mx) + ' + ' + d(rad) + ' = ' + d(mx + rad) + '。',
        'BE 最小 = BM − 新半径 = ' + d(mx) + ' − ' + d(rad) + ' = ' + d(mx - rad) + '。',
        '坑：把 E 的轨迹半径当成原半径 ' + d(R) + '，或忘记中点轨迹的圆心是两定点连线的中点。'],
      kp: ['圆', '中点轨迹', '最值']
    };
  }

  /* Q16：斜边固定、直角顶点运动 ⇒ 内心轨迹是一段 90° 圆弧，弧长可算 */
  function genIncenterLocus(r) {
    var a = ri(r, 2, 8);
    var ab = '2' + d(a) + '√2';
    return {
      id: 'drill.incenterlocus', kind: 'incenterlocus', title: '直角三角形内心轨迹',
      prompt: '线段 AB = ' + ab + '，点 C 在 AB 同侧运动且 ∠ACB = 90°，I 是 △ABC 的内心。' +
        '求 ∠AIB、I 的轨迹所在圆的半径，以及 I 的轨迹弧长（填 kπ 中的 k）。',
      fields: [
        { type: 'num', label: '∠AIB =', ans: 135 },
        { type: 'num', label: '轨迹圆半径 =', ans: 2 * a },
        { type: 'num', label: '弧长 = kπ，k =', ans: a }
      ],
      tip: '内心视角：∠AIB = 90° + ½∠C = 135°；定弦对定角 ⇒ 内心在定圆弧上，弧长 = (圆心角/360°)×2πR。',
      explain: ['内心性质：∠AIB = 90° + ½∠ACB = 90° + 45° = 135°。',
        'AB 为定弦、∠AIB 恒为 135°，故 I 在以 AB 为弦的一段圆弧上。该弧所对圆心角 = 2×(180° − 135°) = 90°。',
        '轨迹圆半径 R = AB ÷ (2 sin135°) = ' + ab + ' ÷ √2 = ' + d(2 * a) + '。',
        '弧长 = (90°/360°) × 2π × ' + d(2 * a) + ' = ' + d(a) + 'π，所以 k = ' + d(a) + '。',
        '坑：把 135° 直接当圆心角（圆心角应是 90°），或把内心轨迹误当成整个圆。'],
      kp: ['圆', '内心', '轨迹与弧长']
    };
  }

  /* Q20(2)：由开闭区间求 y 的取值范围，核心是「顶点在不在区间 + 端点取不取得到」 */
  function genRangeValue(r) {
    var h = ri(r, -1, 0), k = ri(r, 0, 2);
    var a = pick(r, [-1, -2]);
    var m = ri(r, 1, 2), n = ri(r, 1, 2);
    var p = h - m, q = h + n;
    var leftClosed = r() < 0.5, rightClosed = r() < 0.5;
    if (leftClosed && rightClosed) rightClosed = false;
    var yp = a * m * m + k, yq = a * n * n + k;
    var lo = Math.min(yp, yq), hi = k;
    var loClosed;
    if (m < n) loClosed = rightClosed;
    else if (n < m) loClosed = leftClosed;
    else loClosed = leftClosed || rightClosed;
    var lhs = (leftClosed ? '[' : '(') + d(p), rhs = d(q) + (rightClosed ? ']' : ')');
    return {
      id: 'drill.rangevalue', kind: 'rangevalue', title: '开闭区间值域',
      prompt: '二次函数 y = ' + (a === -1 ? '−' : '−2') + '(x ' + (h >= 0 ? '− ' + d(h) : '+ ' + d(-h)) + ')² ' +
        (k >= 0 ? '+ ' + d(k) : '− ' + d(-k)) + '，当 x ∈ ' + lhs + ', ' + rhs + ' 时，求 y 的取值范围：' +
        '下界与上界分别是多少？下界能否取到？',
      fields: [
        { type: 'num', label: 'y 的下界 =', ans: lo },
        { type: 'choice', label: '下界能取到吗？', options: ['能取到', '取不到'], ans: loClosed ? 0 : 1 },
        { type: 'num', label: 'y 的上界 =', ans: hi },
        { type: 'choice', label: '上界能取到吗？', options: ['能取到', '取不到'], ans: 0 }
      ],
      tip: '值域写法：先判断顶点横坐标在不在 x 区间内（在内则顶点值是一个界），再算两个端点值比较另一个界；端点开就取不到、闭就能取到。',
      explain: ['对称轴 x = ' + d(h) + '，落在 ' + lhs + ', ' + rhs + ' 内部，且开口向下，所以上界是顶点纵坐标 ' + d(k) + '（能取到）。',
        '左端点 y(' + d(p) + ') = ' + d(yp) + '，右端点 y(' + d(q) + ') = ' + d(yq) + '，较小的是下界 ' + d(lo) + '。',
        '下界对应的端点' + (m < n ? '是右端点 x = ' + d(q) + '（' + (rightClosed ? '闭，能取到' : '开，取不到') + '）'
          : (n < m ? '是左端点 x = ' + d(p) + '（' + (leftClosed ? '闭，能取到' : '开，取不到') + '）'
            : '两端都达到，' + (loClosed ? '至少一端闭，能取到' : '两端都开，取不到'))) + '。',
        '所以取值范围应写成' + (loClosed ? ' [' : ' (') + d(lo) + ', ' + d(hi) + ']（上界由顶点取到，总是闭的）。',
        '坑：把开区间端点值直接写成「最小值」，漏掉「取不到」；或忘记顶点在区间内部。'],
      kp: ['二次函数', '值域', '开闭区间']
    };
  }

  /* Q22(3)：弧中点连圆心得垂径（勾股数保证整数），再求弓形高与半弦长 */
  function genArcChordMid(r) {
    var t = pick(r, [[5, 4, 3], [13, 12, 5], [13, 5, 12], [10, 8, 6], [17, 15, 8], [17, 8, 15], [25, 24, 7], [25, 7, 24]]);
    var R = t[0], half = t[1], of = t[2];
    return {
      id: 'drill.arcchordmid', kind: 'arcchordmid', title: '弧中点与垂径求线段',
      prompt: '⊙O 的半径为 ' + d(R) + '，弦 AB = ' + d(2 * half) + '。P 是劣弧 AB 的中点，连接 OP 交 AB 于 F。' +
        '求 OF、弓形高 PF 和半弦 AF 的长。',
      fields: [
        { type: 'num', label: 'OF =', ans: of },
        { type: 'num', label: 'PF =', ans: R - of },
        { type: 'num', label: 'AF =', ans: half }
      ],
      tip: '弧中点 ⇒ 连圆心：P 是劣弧 AB 中点 ⟹ OP 过圆心且垂直平分 AB，于是 OF = √(R² − AF²)，PF = R − OF。',
      explain: ['P 平分劣弧 AB ⟹ OP ⊥ AB 且 AF = FB = ' + d(2 * half) + ' ÷ 2 = ' + d(half) + '（垂径定理）。',
        '在 Rt△OFA 中：OF = √(OA² − AF²) = √(' + d(R) + '² − ' + d(half) + '²) = ' + d(of) + '。',
        '劣弧中点 P 在 O、F 同向延长线上，所以 PF = OP − OF = ' + d(R) + ' − ' + d(of) + ' = ' + d(R - of) + '。',
        '坑：只写「弧中点 ⇒ BP = AP」就停笔，不连 OP、不用垂径定理，后续线段长无从算起。'],
      kp: ['圆', '垂径定理', '弧中点']
    };
  }

  /* Q23(2)(3)：文字约束 → y 下界 → 解不等式 → 对称等距整数方案 */
  function genWordBudget(r) {
    var L = pick(r, [8, 10, 12, 14]);
    var H = L * L / 4;
    var kmax = L / 2 - 1;
    var kk = ri(r, 1, kmax);
    var xmax = 2 * kk;
    var y0 = H - kk * kk;
    var s = ri(r, 1, Math.min(4, y0 - 1));
    var gap = y0 - s;
    return {
      id: 'drill.wordbudget', kind: 'wordbudget', title: '文字约束与整数方案',
      prompt: '一座拱桥的桥拱近似为抛物线 y = ' + d(H) + ' − x²/4（x 为距桥拱正下方中点的水平距离，y 为桥拱离水面的高度，单位：米）。' +
        '要在桥下对称挂彩灯，每盏灯高 ' + d(s) + ' 米，要求灯顶与桥拱之间至少留 ' + d(gap) + ' 米安全距离。' +
        '求：(1) 悬挂点纵坐标 y 的下界；(2) 满足要求的 |x| 最大值；(3) 以 x=0 为中心、每隔 1 米对称挂一盏（含中心），最多能挂几盏？',
      fields: [
        { type: 'num', label: 'y 的下界 =', ans: y0 },
        { type: 'num', label: '|x| 最大值 =', ans: xmax },
        { type: 'num', label: '最多挂灯数 =', ans: 2 * xmax + 1 }
      ],
      tip: '文字约束先翻译成 y 的下界：灯高 + 安全距离；再代入抛物线解不等式；最后按「对称 + 间距」数整数解（别忘了 x=0 那一盏）。',
      explain: ['(1) 灯顶高度 = 悬挂点高度 ' + '+' + ' 灯高 ' + d(s) + '，安全距离 ≥ ' + d(gap) + ' ⟹ 桥拱高度 y ≥ ' + d(s) + ' + ' + d(gap) + ' = ' + d(y0) + '。',
        '(2) 代入抛物线：' + d(H) + ' − x²/4 ≥ ' + d(y0) + ' ⟹ x² ≤ 4 × ' + d(kk * kk) + ' = ' + d(4 * kk * kk) + ' ⟹ |x| ≤ ' + d(xmax) + '。',
        '(3) 整数横坐标可取 −' + d(xmax) + ', …, 0, …, ' + d(xmax) + '，共 2 × ' + d(xmax) + ' + 1 = ' + d(2 * xmax + 1) + ' 盏。',
        '坑：只算单侧灯数忘了对称；或把「安全距离」当成灯高直接代入，漏加灯高。'],
      kp: ['二次函数', '应用建模', '不等式与整数方案']
    };
  }

  /* Q24(2)①：铅垂高 —— 抛物线减直线 = −(x−x₁)(x−x₂)，顶点在两交点横坐标中点 */
  function genVerticalHeight(r) {
    var x1 = ri(r, -3, 0);
    var gap = pick(r, [2, 4, 6, 8]);
    var x2 = x1 + gap;
    var m = ri(r, -1, 1), n = ri(r, -2, 2);
    var y1 = m * x1 + n, y2 = m * x2 + n;
    var b = x1 + x2 + m, c = n - x1 * x2;
    var xm = (x1 + x2) / 2, hmax = gap * gap / 4;
    return {
      id: 'drill.verticalheight', kind: 'verticalheight', title: '二次函数铅垂高最大值',
      prompt: '抛物线 y = −x² ' + (b === 0 ? '' : (b > 0 ? '+ ' : '− ') + (Math.abs(b) === 1 ? '' : d(Math.abs(b))) + 'x') +
        (c === 0 ? '' : (c > 0 ? ' + ' + d(c) : ' − ' + d(-c))) +
        ' 与直线 y = ' + (m === 0 ? '0' : (m === 1 ? 'x' : (m === -1 ? '−x' : d(m) + 'x'))) +
        (n >= 0 ? ' + ' + d(n) : ' − ' + d(-n)) + ' 交于 A(' + d(x1) + ', ' + d(y1) + ')、B(' + d(x2) + ', ' + d(y2) + ')（' + d(x1) + ' < ' + d(x2) + '）。' +
        'P 是抛物线上 A、B 之间一动点，过 P 作竖直线交线段 AB 于 Q。求 PQ 最大时 P 的横坐标和 PQ 的最大值。',
      fields: [
        { type: 'num', label: 'PQ 最大时 x =', ans: xm },
        { type: 'num', label: 'PQ 最大值 =', ans: hmax }
      ],
      tip: '铅垂高：设 P 横坐标为 x，则 PQ = y抛 − y直，它是一个开口向下、以两交点横坐标为根的二次函数，最大值在两根中点取到。',
      explain: ['令 h(x) = y抛 − y直，由两交点的横坐标为 ' + d(x1) + '、' + d(x2) + ' 且二次项系数为 −1，得 h(x) = (x − ' + d(x1) + ')(' + d(x2) + ' − x)。',
        'h(x) 的对称轴（顶点横坐标）在两根中点：x = (' + d(x1) + ' + ' + d(x2) + ') ÷ 2 = ' + d(xm) + '。',
        '最大铅垂高 = (两根间距)² ÷ 4 = (' + d(gap) + ')² ÷ 4 = ' + d(hmax) + '。',
        '坑：把 PQ 当成斜线段用勾股硬算，或把「线段最长」与「竖直高度最大」混为一谈；同一底 AB 下，铅垂高最大 ⇔ 面积最大。'],
      kp: ['二次函数', '铅垂高', '面积最值']
    };
  }

  /* Q24(2)②：直角三角形存在性 —— 分「以 A / B / P 为直角顶点」三种情形 */
  function genRightTriExist(r) {
    var t = pick(r, [[5, 4, 3], [13, 12, 5], [13, 5, 12], [10, 8, 6], [17, 15, 8], [17, 8, 15]]);
    var a = t[0], h = t[1], b = t[2];
    return {
      id: 'drill.righttriexist', kind: 'righttriexist', title: '直角三角形存在性分类',
      prompt: 'A(−' + d(a) + ', 0)、B(' + d(a) + ', 0)，动点 P 在直线 y = ' + d(h) + ' 上。' +
        '若 △ABP 是直角三角形，求：(1) 以 A 为直角顶点时 P 的横坐标；(2) 以 B 为直角顶点时 P 的横坐标；' +
        '(3) 以 P 为直角顶点时 P 的横坐标中较大的一个；(4) 满足条件的 P 一共有几个？',
      fields: [
        { type: 'num', label: '以 A 为直角，x =', ans: -a },
        { type: 'num', label: '以 B 为直角，x =', ans: a },
        { type: 'num', label: '以 P 为直角，较大 x =', ans: b },
        { type: 'num', label: 'P 的总个数 =', ans: 4 }
      ],
      tip: '存在性分类：直角顶点可能是 A、B、P 三处，必须分三种情形讨论；以 P 为直角时用「斜边为直径的圆」或两斜率乘积 = −1。',
      explain: ['① 以 A 为直角顶点：AB 水平 ⟹ AP 竖直 ⟹ P 的横坐标 = −' + d(a) + '，得 P₁(−' + d(a) + ', ' + d(h) + ')。',
        '② 以 B 为直角顶点：同理 BP 竖直 ⟹ P 的横坐标 = ' + d(a) + '，得 P₂(' + d(a) + ', ' + d(h) + ')。',
        '③ 以 P 为直角顶点：AB 为斜边，P 在以 AB 为直径的圆 x² + y² = ' + d(a * a) + ' 上；代入 y = ' + d(h) +
          ' 得 x² = ' + d(a * a) + ' − ' + d(h * h) + ' = ' + d(b * b) + ' ⟹ x = ±' + d(b) + '，较大者为 ' + d(b) + '。',
        '三种情形互不重合，合计 2 + 2 = 4 个点。',
        '坑：只讨论「以 P 为直角」漏掉 A、B；或只取一个根，忘掉 ± 两解。'],
      kp: ['函数与几何综合', '直角三角形存在性', '分类讨论']
    };
  }

  /* Q25(2)：定角定长 + 外心 → 外接圆固定，最大高 = R + 圆心到弦的距离 */
  function genOuterCenterArea(r) {
    var c = pick(r, [4, 6, 8, 10, 12]);
    var p = c * c / 2, q = c * c / 4;
    return {
      id: 'drill.outercenterarea', kind: 'outercenterarea', title: '定角定长与外心最值',
      prompt: '△ABC 中，AB = ' + d(c) + '，∠ACB = 30°，点 C 在 AB 同侧运动。' +
        '当 C 到 AB 的距离最大时，△ABC 的面积可写成 p + q√3 的形式。求外接圆半径 R、p 和 q。',
      fields: [
        { type: 'num', label: '外接圆半径 R =', ans: c },
        { type: 'num', label: 'p =', ans: p },
        { type: 'num', label: 'q =', ans: q }
      ],
      tip: '定角定长 ⇒ 外接圆固定：R = AB ÷ (2 sin∠C)；C 在优弧上，到 AB 的最大距离 = 外心到 AB 的距离 + R，再用 S = ½·底·高。',
      explain: ['由正弦定理：R = AB ÷ (2 sin30°) = ' + d(c) + ' ÷ 1 = ' + d(c) + '（外接圆固定）。',
        '外心 O 到 AB 的距离 = R cos30° = ' + d(c) + ' × (√3/2) = (' + d(c / 2) + '√3)。',
        'C 在优弧 AB 上运动，到 AB 的最大高 = R + O 到 AB 的距离 = ' + d(c) + ' + (' + d(c / 2) + '√3)。',
        'S最大 = ½ × ' + d(c) + ' × [' + d(c) + ' + (' + d(c / 2) + '√3)] = ' + d(p) + ' + ' + d(q) + '√3，故 p = ' + d(p) + '、q = ' + d(q) + '。',
        '坑：把 AC 直接当高算，或把「外心到 AB 的距离」漏掉、只取半径做高。'],
      kp: ['圆', '外心与最值', '几何综合']
    };
  }

  /* ---------- 大题前两步：固定题（来自 2026-11 期中卷 20–25 的得分点） ---------- */
  /* ---------- 第 12 周限时练习（11.18）补的四个考点缺口 ---------- */

  /* 扇形周长 = 弧长 + 两条半径：l = nπr/180，C = l + 2r。答案问 kπ + c 里的 k、c。 */
  var SECPERIM_PAIRS = [[60, 3], [90, 4], [120, 6], [150, 3], [150, 6],
    [180, 4], [135, 4], [90, 6], [120, 3], [180, 6], [45, 8], [90, 12]];
  function genSecPerim(r) {
    var p = pick(r, SECPERIM_PAIRS), n = p[0], rad = p[1];
    var k = n * rad / 180, c = 2 * rad;
    var formula = '弧长 + 2×半径';
    var fopts = shuffle(r, ['弧长 + 2×半径', '弧长 + 半径', '圆周长 − 弧长', '弧长 × 半径']);
    return {
      id: 'drill.secperim', kind: 'secperim', title: '扇形周长',
      prompt: '扇形的圆心角是 ' + n + '°，半径是 ' + rad + '。它的周长写成 kπ + c 的形式，求 k 和 c。',
      fields: [
        { type: 'choice', label: '周长公式', options: fopts, ans: fopts.indexOf(formula) },
        { type: 'num', label: 'k =（可填分数）', ans: k },
        { type: 'num', label: 'c =', ans: c }
      ],
      tip: '扇形周长 = 弧长 + 两条半径：l = nπr/180，C = l + 2r。别只算弧长。',
      explain: ['弧长 l = ' + n + '/360 × 2π × ' + rad + ' = ' + piText(k) + '。',
        '扇形周长还要加两条半径：C = ' + piText(k) + ' + 2 × ' + rad + ' = ' + piText(k) + ' + ' + c + '。',
        '坑：把周长当弧长（漏加 2r），或只加一条半径。'],
      kp: ['圆的基本性质', '弧长', '扇形周长']
    };
  }

  /* 平行弦之间的距离：两弦可能在圆心同侧或异侧，答案有两个（弦心距之差 或 之和）。 */
  var PARALLEL_PAIRS = [
    { R: 10, a: 12, b: 16, d1: 8, d2: 6 },
    { R: 13, a: 10, b: 24, d1: 12, d2: 5 },
    { R: 15, a: 18, b: 24, d1: 12, d2: 9 },
    { R: 17, a: 16, b: 30, d1: 15, d2: 8 },
    { R: 25, a: 14, b: 48, d1: 24, d2: 7 },
    { R: 25, a: 30, b: 40, d1: 20, d2: 15 }
  ];
  function genParallelDist(r) {
    var t = pick(r, PARALLEL_PAIRS);
    var small = Math.abs(t.d1 - t.d2), big = t.d1 + t.d2;
    return {
      id: 'drill.paralleldist', kind: 'paralleldist', title: '平行弦之间的距离',
      prompt: '在半径为 ' + t.R + ' 的 ⊙O 中，弦 AB = ' + t.a + '，弦 CD = ' + t.b + '，且 AB ∥ CD。<br><span class="muted small">两条平行弦可能在圆心同侧，也可能在异侧——答案有两个。</span>',
      fields: [
        (function () {
          var right = '同侧、异侧两种';
          var opts = shuffle(r, [right, '只有同侧一种', '只有异侧一种', '三种']);
          return { type: 'choice', label: '分几种情况', options: opts, ans: opts.indexOf(right) };
        })(),
        { type: 'num', label: '同侧时距离（较小值）=', ans: small },
        { type: 'num', label: '异侧时距离（较大值）=', ans: big }
      ],
      tip: '先分别求两条弦的弦心距 d₁、d₂；同侧相距 |d₁−d₂|，异侧相距 d₁+d₂。漏一种就少一个答案。',
      explain: ['d₁ = √(' + t.R + '² − ' + (t.a / 2) + '²) = ' + t.d1 + '，d₂ = √(' + t.R + '² − ' + (t.b / 2) + '²) = ' + t.d2 + '。',
        '两弦在圆心同侧：距离 = |' + t.d1 + ' − ' + t.d2 + '| = ' + small + '。',
        '两弦在圆心异侧：距离 = ' + t.d1 + ' + ' + t.d2 + ' = ' + big + '。',
        '坑：只算一种情况；或把弦长的一半当弦心距。'],
      kp: ['圆的基本性质', '垂径定理', '弦心距', '平行弦']
    };
  }

  /* 三角形外心：三边垂直平分线的交点（到三顶点距离相等）；锐角在内、直角斜边中点、钝角在外。 */
  function genCircumCenter(r) {
    var t = pick(r, [
      { A: 50, B: 60, pos: 0, why: '锐角三角形，三条垂直平分线交于三角形内部' },
      { A: 90, B: 30, pos: 1, why: '直角三角形，外心是斜边中点' },
      { A: 110, B: 30, pos: 2, why: '钝角三角形，外心在三角形外部' },
      { A: 70, B: 70, pos: 0, why: '三个角都是锐角，外心在内部' },
      { A: 120, B: 25, pos: 2, why: '∠A 是钝角，外心在外部' }
    ]);
    return {
      id: 'drill.circumcenter', kind: 'circumcenter', title: '三角形外心',
      prompt: '△ABC 中 ∠A = ' + t.A + '°，∠B = ' + t.B + '°。它的外心位置在（　）',
      fields: [
        (function () {
          var right = '三边的垂直平分线';
          var opts = shuffle(r, [right, '三个角的角平分线', '三条中线', '三条高']);
          return { type: 'choice', label: '外心是哪三条线的交点', options: opts, ans: opts.indexOf(right) };
        })(),
        { type: 'choice', label: '外心位置', ans: t.pos,
          options: ['三角形内部', '斜边（最长边）中点', '三角形外部', '顶点上'] }
      ],
      tip: '外心 = 三边垂直平分线的交点，到三个顶点距离相等（OA=OB=OC）。锐角在内、直角在斜边中点、钝角在外。',
      explain: ['外心是三边垂直平分线的交点，它到三个顶点的距离相等：OA = OB = OC。',
        '∠C = 180° − ' + t.A + '° − ' + t.B + '° = ' + (180 - t.A - t.B) + '°；' + t.why + '。',
        '坑：把「角平分线交点（内心）」「中线交点（重心）」和外心混起来。'],
      kp: ['圆的基本性质', '三角形外接圆', '外心']
    };
  }

  /* 等边三角形的外接圆：三个顶点三等分圆周，中心角 120°，弧长 = 2πR/3。 */
  function genEquiArc(r) {
    var R = pick(r, [3, 6, 9, 12, 15, 18]);
    return {
      id: 'drill.equiarc', kind: 'equiarc', title: '等边三角形外接圆的弧长',
      prompt: '等边三角形 ABC 的外接圆半径为 ' + R + '，O 为外心。求弧 AB 的长（写成 kπ 的形式）。',
      fields: [
        { type: 'num', label: '圆心角 ∠AOB =', ans: 120, unit: '°' },
        { type: 'num', label: '弧 AB = kπ，k =', ans: 2 * R / 3 }
      ],
      tip: '等边三角形把外接圆三等分：每段弧所对圆心角 120°；弧长 = 120πR/180 = 2πR/3。',
      explain: ['等边三角形三个顶点把圆周三等分，每段弧所对的圆心角 = 360° ÷ 3 = 120°。',
        '弧 AB = 120 × π × ' + R + ' ÷ 180 = ' + frac(2 * R / 3) + 'π。',
        '顺带记住：等边三角形边长 a = √3 R，所以 R = 6 时边长 6√3——这是常见搭配。'],
      kp: ['圆的基本性质', '三角形外接圆', '弧长']
    };
  }

  /* ---------- 第 12 周限时练习（11.18）错题补的四个知识点（2026-11-20） ----------
     第 12 题「关联圆」、第 16 题圆弧拱桥、第 17 题等腰三角形存在性 / 开区间取值范围。
     本卷第 10、11 题的缺口（扇形周长、平行弦距离）11.18 已补，见上一段；这一段只补
     「本轮错题里还没有任何题型覆盖」的四块。题面把位置关系写全，不需要题设图。 */

  /* 关联圆：线段上所有点都在 ⊙E 内或圆上 ⟺ 半径 ≥ 两端点到 E 的距离的较大者。
     取 E 在 CD 的垂直平分线上（EC = ED），于是最小半径 = √(半长² + 到中点距离²)。 */
  var RELATE_TRIOS = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17]];
  function genRelateCircle(r) {
    var t = pick(r, RELATE_TRIOS), a = t[0], b = t[1], c = t[2];
    var why = '线段上离 E 最远的点必是端点';
    var whyOpts = shuffle(r, [why, '线段的中点离 E 最远', '圆心到中点的距离就等于半径', '只要中点在圆内，整条线段就在圆内']);
    return {
      id: 'drill.relatecircle', kind: 'relatecircle', title: '关联圆（线段与圆）',
      prompt: '在平面直角坐标系中，线段 CD 的两个端点为 C(−' + a + ', 0)、D(' + a + ', 0)，点 E 为 (0, ' + b + ')。' +
        '若线段 CD 上所有的点都在 ⊙E 内或圆上，就称 ⊙E 是线段 CD 的「关联圆」。<br>' +
        '<span class="muted small">来源：第 12 周限时练习（11.18）第 12 题的「关联圆」新定义。</span>',
      fields: [
        { type: 'choice', label: '线段 CD 上哪个点离 E 最远', options: whyOpts, ans: whyOpts.indexOf(why) },
        { type: 'num', label: '⊙E 半径的最小值 =', ans: c },
        { type: 'num', label: '半径取这个最小值时，E 到 CD 中点（原点）的距离 =', ans: b }
      ],
      tip: '新定义题先翻译成式子：线段上所有点在圆内或圆上 ⟺ 半径 ≥ 两端点到圆心的距离中较大的那个。找最远点只看端点。',
      explain: [
        '⊙E 是 CD 的关联圆 ⟺ 线段 CD 上每一点到 E 的距离都 ≤ 半径，即 半径 ≥ max(EC, ED)。',
        'C(−' + a + ', 0)、D(' + a + ', 0) 关于 y 轴对称，EC = ED = √(' + a + '² + ' + b + '²) = ' + c + '。所以半径的最小值就是 ' + c + '。',
        '反过来校验：半径取 ' + c + ' 时，E 到 CD 中点的距离 = √(' + c + '² − ' + a + '²) = ' + b + '，正好是给定高度。',
        '坑：只拿「E 到中点的距离」' + b + ' 当半径，线段两端就落在圆外了——这是第 12 题最容易错的一步。'
      ],
      kp: ['圆的基本性质', '点与圆的位置关系', '新定义', '勾股定理']
    };
  }

  /* 圆弧形拱桥：半径用垂径定理 + 勾股；水位上升后水面宽 = 2√(R² − OE²)，OE = R − 拱高 + 上升高度。 */
  var ARCH_CIRCLE = [
    { a: 8, h: 2, R: 5, rise: 1, OE: 4, EF: 3 },
    { a: 16, h: 4, R: 10, rise: 2, OE: 8, EF: 6 },
    { a: 24, h: 8, R: 13, rise: 7, OE: 12, EF: 5 },
    { a: 30, h: 9, R: 17, rise: 7, OE: 15, EF: 8 },
    { a: 40, h: 10, R: 25, rise: 5, OE: 20, EF: 15 }
  ];
  function genArchCircle(r) {
    var t = pick(r, ARCH_CIRCLE), half = t.a / 2;
    var right = 'R² = (跨度/2)² + (R − 拱高)²';
    var opts = shuffle(r, [right, 'R = 拱高 + 跨度/2', 'R² = 跨度² − 拱高²', 'R = 跨度/2']);
    return {
      id: 'drill.archcircle', kind: 'archcircle', title: '圆弧形拱桥：半径与水面宽',
      prompt: '某桥的主桥拱是圆弧形，跨度 AC = ' + t.a + ' m，拱高 BD = ' + t.h + ' m。' +
        '<br><span class="muted small">来源：第 12 周限时练习（11.18）第 16 题的圆弧桥 A。</span>',
      fields: [
        { type: 'choice', label: '求半径用哪个关系', options: opts, ans: opts.indexOf(right) },
        { type: 'num', label: '半径 R =', ans: t.R, unit: ' m' },
        { type: 'num', label: '水位上升 ' + t.rise + ' m 后，水面宽 =', ans: 2 * t.EF, unit: ' m' }
      ],
      tip: '设半径 R，圆心在拱高的延长线上：R² = (跨度/2)² + (R − 拱高)²。水位上升后水面宽 = 2√(R² − OE²)，其中 OE = R − 拱高 + 上升高度。',
      explain: [
        '设圆心 O 在 BD 的延长线上，半径 R = OA = OB，则 OD = R − ' + t.h + '，AD = ' + t.a + '/2 = ' + half + '。',
        'Rt△ODA：R² = ' + half + '² + (R − ' + t.h + ')²，化简得 ' + (2 * t.h) + 'R = ' + (half * half + t.h * t.h) + '，所以 R = ' + t.R + '（m）。',
        '水位上升 ' + t.rise + ' m 后 OE = ' + t.R + ' − ' + t.h + ' + ' + t.rise + ' = ' + t.OE + '，EF = √(' + t.R + '² − ' + t.OE + '²) = ' + t.EF + '，水面宽 = 2EF = ' + (2 * t.EF) + '（m）。',
        '坑：把拱高当半径；或水位上升时忘了 OE 是在 R − 拱高 的基础上再往上加。'
      ],
      kp: ['圆的基本性质', '垂径定理', '勾股定理', '拱桥建模']
    };
  }

  /* 对称轴上的点构成等腰三角形：三种分类（CP = DP / CP = CD / DP = CD），漏一种就少解。
     抛物线 y = (x − h)² + k：顶点 D(h, k)、与 y 轴交点 C(0, h² + k)、P(h, p)。 */
  var ISO_CASES = [
    { h: 3, k: 0 },    /* 原卷附加题数据：C(0,9)、D(3,0) → p = 5 / 18 */
    { h: 2, k: 0 },    /* C(0,4)、D(2,0) → p = 5/2 / 8 */
    { h: 4, k: 0 },    /* C(0,16)、D(4,0) → p = 17/2 / 32 */
    { h: 2, k: -1 }    /* C(0,3)、D(2,−1) → p = 3/2 / 7 */
  ];
  function genIsoPoint(r) {
    var t = pick(r, ISO_CASES), h = t.h, k = t.k;
    var c = h * h + k;                       /* C(0, c) */
    var p1 = (h * h + 1) / 2 + k;            /* CP = DP */
    var p2 = 2 * c - k;                      /* CP = CD（P 与 D 不重合） */
    var cdTxt = h + '√' + (h * h + 1);       /* CD = h√(h²+1) */
    var cnt = '4 个';
    var cntOpts = shuffle(r, [cnt, '2 个', '3 个', '6 个']);
    var polyTxt = 'y = (x − ' + h + ')²' + (k === 0 ? '' : (k > 0 ? ' + ' + k : ' − ' + (-k)));
    return {
      id: 'drill.isopoint', kind: 'isopoint', title: '对称轴上的点构等腰三角形',
      prompt: '抛物线 ' + polyTxt + ' 的顶点为 D，与 y 轴交于点 C，点 P 是抛物线对称轴上的一点。当 △CDP 是等腰三角形时——' +
        '<br><span class="muted small">来源：第 12 周限时练习（11.18）附加题第 (2) 问。</span>',
      fields: [
        { type: 'choice', label: '满足条件的 P 有几个', options: cntOpts, ans: cntOpts.indexOf(cnt) },
        { type: 'num', label: '当 CP = DP 时，P 的纵坐标 p =', ans: p1 },
        { type: 'num', label: '当 CP = CD 时（P 与 D 不重合），p =', ans: p2 }
      ],
      tip: '等腰三角形要分三种：CP = DP、CP = CD、DP = CD。P 在对称轴上，先设坐标再两点距离平方列方程，别只算一种。',
      explain: [
        polyTxt + '：顶点 D(' + h + ', ' + k + ')，令 x = 0 得 C(0, ' + c + ')。P 在对称轴 x = ' + h + ' 上，设 P(' + h + ', p)。',
        '① CP = DP：' + h + '² + (p − ' + c + ')² = (p − ' + k + ')²，解得 p = ' + frac(p1) + '。',
        '② CP = CD：' + h + '² + (p − ' + c + ')² = ' + h + '² + ' + (h * h) + '²，即 (p − ' + c + ')² = ' + (h * h * h * h) + '，所以 p = ' + c + ' ± ' + (h * h) + '，取 ' + frac(p2) + '（另一个 p = ' + k + ' 就是点 D，舍去）。',
        '③ DP = CD：|p − ' + k + '| = ' + cdTxt + '，得 p = ' + k + ' ± ' + cdTxt + '，两个点（含根号也算两个）。',
        '所以共 1 + 1 + 2 = 4 个点。坑：只写 CP = DP 一种；或把 p = ' + k + '（即点 D）也当作解。'
      ],
      kp: ['二次函数', '对称轴', '等腰三角形存在性', '分类讨论']
    };
  }

  /* 开区间取值范围：顶点在区间内 → 最小值取得到；最大值在较远端点，而端点不在开区间内 → 只能「<」。 */
  var OPEN_CASES = [
    { a: 1, h: 3, k: 2, p: 0, q: 5 },
    { a: 1, h: 1, k: -1, p: 0, q: 4 },
    { a: 2, h: 2, k: 1, p: 0, q: 5 },
    { a: 1, h: 4, k: 1, p: 0, q: 6 },
    { a: 0.5, h: 2, k: 3, p: 0, q: 6 }
  ];
  function genRangeOpen(r) {
    var t = pick(r, OPEN_CASES), a = t.a, h = t.h, k = t.k, p = t.p, q = t.q;
    var yp = a * (p - h) * (p - h) + k, yq = a * (q - h) * (q - h) + k;
    var hi = Math.max(yp, yq), farIsP = yp > yq;
    var polyTxt = 'y = ' + (a === 1 ? '' : (a === 0.5 ? '½' : a)) + '(x − ' + h + ')²' + (k >= 0 ? ' + ' + k : ' − ' + (-k));
    var canTxt = '取不到：x = ' + p + '、' + q + ' 都不在开区间内';
    var canOpts = shuffle(r, [canTxt, '取得到（顶点处）', '取得到（端点处）', '要看 a 的正负']);
    return {
      id: 'drill.rangeopen', kind: 'rangeopen', title: '开区间取值范围',
      prompt: '二次函数 ' + polyTxt + '，当 ' + p + ' < x < ' + q + ' 时，求 y 的取值范围。' +
        '<br><span class="muted small">来源：第 12 周限时练习（11.18）附加题第 (3) 问（原题含参数 a，这里先练不含参数的版本）。</span>',
      fields: [
        { type: 'num', label: '最小值 =', ans: k },
        { type: 'num', label: '最大值（边界值）=', ans: hi },
        { type: 'choice', label: '这个最大值能不能取到', options: canOpts, ans: canOpts.indexOf(canTxt) },
        { type: 'choice', label: '离对称轴更远的是哪个端点', options: ['x = ' + p, 'x = ' + q], ans: farIsP ? 0 : 1 }
      ],
      tip: '先看顶点横坐标在不在 (p, q) 内：在，最小值就是顶点纵坐标；最大值落在离对称轴较远的那个端点上，但端点取不到，所以写成「<」。',
      explain: [
        '对称轴 x = ' + h + '。因为 ' + p + ' < ' + h + ' < ' + q + '，顶点在区间内，所以最小值 = ' + k + '（在 x = ' + h + ' 处取到）。',
        '再把两个端点代进去：y(' + p + ') = ' + yp + '，y(' + q + ') = ' + yq + '，所以最大值只能趋近 ' + hi + '。',
        '但 x = ' + p + ' 和 x = ' + q + ' 都不在开区间 ' + p + ' < x < ' + q + ' 里，' + hi + ' 取不到。',
        '所以取值范围是 ' + k + ' ≤ y < ' + hi + '。坑：右端写成 ≤；或没比较两个端点，直接把顶点当最大值。'
      ],
      kp: ['二次函数', '区间最值', '开区间', '取值范围']
    };
  }

  /* ---------- 第二十九章《圆》单元测试卷（2026-11-21）补的六个考点 ----------
     对照《第二十九章《圆》单元测试卷》（23 题 / 120 分）逐题过了一遍，闪练卡缺这六块：
     ① 弦 = 半径 ⟹ 等边三角形（卷 1、7 题）；② 圆内接四边形外角 = 内对角（19 题）；
     ③ 同心圆被一条弦截出四条线段（16 题）；④ 弓形面积 = 扇形 − 三角形（14、22 题）；
     ⑤ 已知两点和半径，确定圆的个数（6 题）；⑥ 尺规作图找圆心 = 两条轨迹的交点（20 题）。
     每一块都写成「先算哪一步 + 一条易错点」，和前面几批补缺口的写法一致。 */

  /* ① 弦长等于半径：△OAB 三边都是半径 ⟹ 等边 ⟹ 圆心角 60°，圆周角 30°。 */
  function genChordRadius(r) {
    var rad = pick(r, [4, 5, 6, 8, 9, 10, 12, 15, 18]);
    return {
      id: 'drill.chordradius', kind: 'chordradius', title: '弦等于半径（等边三角形）',
      prompt: '⊙O 的半径为 ' + rad + '，弦 AB = ' + rad + '。<br><span class="muted small">先连 OA、OB，判断 △OAB 是什么三角形。</span>',
      fields: [
        { type: 'num', label: '圆心角 ∠AOB =', ans: 60, unit: '°' },
        { type: 'num', label: '圆周角 ∠ACB =', ans: 30, unit: '°' }
      ],
      tip: '连 OA、OB：三条边都等于半径 ⟹ 等边三角形 ⟹ 圆心角 60°；同弧的圆周角再除以 2。',
      explain: ['OA = OB = ' + rad + '（半径），又弦 AB = ' + rad + '，所以 OA = OB = AB，△OAB 是等边三角形。',
        '圆心角 ∠AOB = 60°。',
        '点 C 在优弧上时，∠ACB 与 ∠AOB 对着同一段弧 AB，∠ACB = ½ × 60° = 30°。',
        '记结论：弦 = 半径 ⟺ 圆心角 60°；这条比套弧长公式还省事（卷面第 7 题就是这么出的）。'],
      kp: ['圆的基本性质', '连半径得等腰', '圆周角定理']
    };
  }

  /* ② 圆内接四边形的外角等于内对角：∠EAD + ∠DAB = 180°，∠DAB + ∠BCD = 180° ⟹ ∠EAD = ∠BCD。 */
  var CYCQ_EXT = [95, 100, 105, 110, 115, 120, 130, 85];
  function genCycQuadExt(r) {
    var D = pick(r, CYCQ_EXT);
    return {
      id: 'drill.cycqext', kind: 'cycqext', title: '圆内接四边形·外角',
      prompt: '四边形 ABCD 内接于 ⊙O，E 在 BA 的延长线上，∠BCD = ' + D + '°。<br><span class="muted small">求外角 ∠EAD，以及 ∠BAD。</span>',
      fields: [
        basisField(r, 'cyc', '依据'),
        { type: 'num', label: '外角 ∠EAD =', ans: D, unit: '°' },
        { type: 'num', label: '∠BAD =', ans: 180 - D, unit: '°' }
      ],
      tip: '外角 = 内对角：∠EAD = ∠BCD。∠BAD 与它邻补，所以是 180° − ∠BCD。',
      explain: ['因为 E 在 BA 的延长线上，∠EAD 与 ∠DAB 邻补：∠EAD + ∠DAB = 180°。',
        '四边形 ABCD 内接于 ⊙O，对角互补：∠DAB + ∠BCD = 180°。',
        '两式相减得 ∠EAD = ∠BCD = ' + D + '°（这就是「圆内接四边形外角等于内对角」）。',
        '∠BAD = 180° − ' + D + '° = ' + (180 - D) + '°。坑：把外角算成 ∠BAD 的补角反过来，或者把 ∠EAD 和内角 ∠DAB 搞混。'],
      kp: ['圆的基本性质', '圆内接四边形', '外角等于内对角']
    };
  }

  /* ③ 同心圆：大圆的一条弦交小圆于 C、D，垂径定理对大圆、小圆各用一次 ⟹ AC = BD。 */
  var CONCENTRIC = [[20, 12], [16, 8], [24, 16], [30, 18], [14, 6], [18, 10], [22, 14], [26, 10]];
  function genConcentric(r) {
    var p = pick(r, CONCENTRIC), AB = p[0], CD = p[1];
    var ac = (AB - CD) / 2;
    return {
      id: 'drill.concentric', kind: 'concentric', title: '同心圆·一条弦截两圆',
      prompt: '两个圆的圆心都是 O，大圆的弦 AB 交小圆于 C、D 两点（顺序 A、C、D、B）。AB = ' + AB + '，CD = ' + CD + '。<br><span class="muted small">求 AC 和 BD。</span>',
      fields: [
        { type: 'num', label: 'AC =', ans: ac },
        { type: 'num', label: 'BD =', ans: ac }
      ],
      tip: '过 O 作 AB 的垂线，交 AB 于 M：M 同时是大圆中点和 CD 中点，两次垂径定理一减就出结果。',
      explain: ['作 OM ⊥ AB 于 M。在大圆中，OM 过圆心且垂直于弦，所以 AM = MB = ½ × ' + AB + ' = ' + (AB / 2) + '。',
        '在小圆中，C、D 在小圆上，OM ⊥ CD，所以 CM = MD = ½ × ' + CD + ' = ' + (CD / 2) + '。',
        'AC = AM − CM = ' + (AB / 2) + ' − ' + (CD / 2) + ' = ' + ac + '；BD = MB − MD 同样等于 ' + ac + '。',
        '结论可以直接记：同心圆被一条直线截出 A、C、D、B，必有 AC = BD。坑：把 AC 当成 (AB − CD)，忘了要除 2。'],
      kp: ['圆的基本性质', '垂径定理', '同心圆']
    };
  }

  /* ④ 弓形面积 = 扇形 − 三角形（90° 的情形，数字好算）：S弓 = ¼πr² − ½r²。 */
  var BOW_R = [4, 6, 8, 10, 12, 16, 20];
  /* C 档讲题图挂载（第 2 期 6 个题型复用）。与 genBowArea 同一套「安全取 geo」：
     check-training.mjs 只抽 core 段在 vm 里跑，那里没有 MT.geo —— 直接调用会让 gen 抛错，
     pools 的 catch 会把整类跳过、POOLS 实测变 0、验收第 2 条红。取不到就不挂 fig，
     teachOf 已有 fig.layers 判空，自动退回 B1。
     expect 由 core 用自己的数算，geo 的 opts 用 geo 自己的数算 —— 两处漂移由 check-figs 抓。
     fig 里只放固定顺序（选项打散在 renderWalk 渲染期做）：sigOf 会哈希整份 fig。
     probe 不挂进 fig：错题快照会把整份 fig 写进 localStorage。 */
  function attachTeachFig(q, fname, args, cap, expect, need) {
    var G = (typeof MT !== 'undefined' && MT.geo) ? MT.geo : null;
    if (!G || typeof G[fname] !== 'function') return q;
    var g = G[fname](args);
    if (!g || !g.layers || g.layers.length < 2) return q;
    q.fig = { w: g.w, h: g.h, cap: cap, layers: g.layers };
    if (need) q.fig.need = need;
    q.probe = g.probe;
    if (expect) q.probe.expect = expect;
    return q;
  }
  function genBowArea(r) {
    var rad = pick(r, BOW_R);
    var kS = rad * rad / 4, tri = rad * rad / 2;
    var right = frac(kS) + 'π − ' + tri;
    var opts = shuffle(r, [right, frac(kS) + 'π + ' + tri, frac(kS) + 'π', frac(kS) + 'π − ' + (2 * tri)]);
    var q = {
      id: 'drill.bowarea', kind: 'bowarea', title: '弓形面积（扇形 − 三角形）',
      prompt: '在半径为 ' + rad + ' 的 ⊙O 中，圆心角 ∠AOB = 90°，弦 AB 与弧 AB 围成弓形。<br><span class="muted small">先算扇形，再算 △OAB，最后相减。</span>',
      fields: [
        { type: 'num', label: '扇形面积 = kπ，k =', ans: kS },
        { type: 'num', label: '△OAB 面积 =', ans: tri },
        { type: 'choice', label: '弓形面积 =', options: opts, ans: opts.indexOf(right) }
      ],
      tip: '弓形 = 扇形 − 三角形。扇形用 nπr²/360，三角形用 ½r²sin∠AOB（90° 时就是 ½r²）。',
      explain: ['扇形面积 = 90/360 × π × ' + rad + '² = ' + frac(kS) + 'π。',
        '△OAB 中 OA = OB = ' + rad + '，∠AOB = 90°，面积 = ½ × ' + rad + ' × ' + rad + ' = ' + tri + '。',
        '弓形面积 = ' + frac(kS) + 'π − ' + tri + '。',
        '坑：把弓形当成扇形（漏减三角形）；或者用三角形的斜边 AB 去算面积。'],
      kp: ['圆的基本性质', '扇形面积', '弓形面积']
    };
    /* C 档讲题图：构图工厂在独立的 geo 脚本段（core 之后、ui 之前）。
       安全取 geo —— check-training.mjs 只抽 core 段在 vm 里跑，
       那里没有 MT.geo：直接调用会让 gen 抛错，pools 的 catch 会把 bowarea 整类跳过，
       POOLS 实测变 0、验收第 2 条红。取不到就不挂 fig，teachOf 已有 fig.layers 判空，
       自动退回 B1，行为可接受。
       fig 里只放固定顺序（选项打散在 renderWalk 渲染期做）：sigOf 会哈希整份 fig，
       数据期打散会让 POOLS 按「题干 × 排列」膨胀。
       不写 need —— 题干已把位置关系写全，图只在讲题里出现（kickoff 硬规则 7）。
       probe 只给 check-figs 用，**不挂进 fig**：错题快照会把整份 fig 写进 localStorage
       （train.ui.js reviewAnswer 的 `fig: q.cropKey ? null : q.fig`），probe 是检查期数据，
       不该跟着题目进存储，也不该进 sigOf 的哈希范围。 */
    var G = (typeof MT !== 'undefined' && MT.geo) ? MT.geo : null;
    if (G && typeof G.sectorBow === 'function') {
      var g = G.sectorBow({ r: rad, angle: 90 });
      if (g && g.layers && g.layers.length > 1) {
        q.fig = {
          w: g.w, h: g.h,
          cap: '题图：半径 ' + rad + '，∠AOB = 90°',
          layers: g.layers
        };
        q.probe = g.probe;
        /* expect：core 用自己的数算每一步的正确项，geo 的 opts 用 geo 自己的数算。
           两处算术一旦漂移，讲题会「讲对、判错」—— 由 check-figs 逐字比对。 */
        if (q.probe) q.probe.expect = [frac(kS), frac(tri), right];
      }
    }
    return q;
  }

  /* ⑤ 已知两点和半径：圆心在 AB 的垂直平分线上，到中点距离 h = √(r² − (d/2)²)。
     h > 0 两个圆、h = 0 一个、无实数解 0 个 —— 等价于比较 2r 与 AB。 */
  var CIRC_NUM = [[7, 5], [6, 5], [10, 5], [12, 5], [14, 8], [8, 4], [16, 6], [9, 5], [5, 3], [18, 10]];
  function genCircNum(r) {
    var p = pick(r, CIRC_NUM), d0 = p[0], rad = p[1];
    var cnt = 2 * rad > d0 ? 2 : (2 * rad === d0 ? 1 : 0);
    var opts = ['0 个', '1 个', '2 个', '无数个'];
    var why = cnt === 2 ? '2r = ' + (2 * rad) + ' > AB = ' + d0 + '，圆心到 AB 中点有两个对称位置'
      : (cnt === 1 ? '2r = ' + (2 * rad) + ' = AB，圆心正好离 AB 中点 0，只有一个位置'
        : '2r = ' + (2 * rad) + ' < AB = ' + d0 + '，到 A、B 都是 ' + rad + ' 的点不存在');
    return {
      id: 'drill.circnum', kind: 'circnum', title: '确定圆的个数',
      prompt: '已知线段 AB = ' + d0 + '，经过 A、B 两点且半径为 ' + rad + ' 的圆有几个？',
      fields: [{ type: 'choice', label: '', options: opts, ans: cnt }],
      tip: '先看 2r 与 AB：2r > AB 有 2 个，2r = AB 有 1 个，2r < AB 一个也没有。',
      explain: ['圆心到 A、B 的距离都是 ' + rad + '，所以圆心在 AB 的垂直平分线上。',
        '设 AB 中点为 M，则圆心到 M 的距离 h 满足 h² = ' + rad + '² − (' + d0 + '/2)² = ' + (rad * rad - d0 * d0 / 4) + '。',
        why + '，所以有 ' + cnt + ' 个。',
        '坑：以为「过两点」就能确定一个圆——过两点能作无数个圆，半径给定才有限。'],
      kp: ['圆的基本概念', '确定圆的条件']
    };
  }

  /* ⑥ 尺规作图找圆心：两个条件各对应一条轨迹（角平分线 / 垂直平分线），交点就是圆心。 */
  var CONSTR_CASES = [
    { ask: '⊙P 经过 A、B 两点，且圆心 P 到 AB、AC 两边的距离相等',
      right: '∠BAC 的平分线与 AB 的垂直平分线的交点',
      why: '到两边距离相等 ⟹ 在角平分线上；到 A、B 距离相等 ⟹ 在 AB 的垂直平分线上。' },
    { ask: '⊙P 经过 △ABC 的三个顶点',
      right: 'AB 与 AC 两条边的垂直平分线的交点',
      why: '到三个顶点距离相等 ⟹ 三边垂直平分线交于一点（外心）。' },
    { ask: '⊙P 经过 A、B 两点，且圆心 P 在直线 BC 上',
      right: 'AB 的垂直平分线与直线 BC 的交点',
      why: '到 A、B 距离相等 ⟹ 在 AB 的垂直平分线上；再落到 BC 上就唯一确定。' },
    { ask: '⊙P 与 ∠BAC 的两边都相切，且 ⊙P 经过点 A 以外的 BC 边上一点 D',
      right: '∠BAC 的平分线与 AD 的垂直平分线的交点',
      why: '与两边相切 ⟹ 圆心在角平分线上；过 D 且半径等于 PA ⟹ 还要 PA = PD，即 P 在 AD 的垂直平分线上。' }
  ];
  var CONSTR_BAD = [
    '∠BAC 的平分线与 BC 的交点',
    'AB 与 AC 两条边的中线的交点',
    '过 A 作 BC 的垂线与 BC 的交点',
    '∠ABC 的平分线与 AB 的垂直平分线的交点',
    'AB 的中点',
    '三条高的交点'
  ];
  function genConstrCenter(r) {
    var t = pick(r, CONSTR_CASES);
    var picked = [t.right], guard = 0;
    while (picked.length < 4 && guard++ < 80) {
      var w = pick(r, CONSTR_BAD);
      if (picked.indexOf(w) < 0) picked.push(w);
    }
    var opts = shuffle(r, picked);
    return {
      id: 'drill.constrcenter', kind: 'constrcenter', title: '尺规作图·找圆心',
      prompt: t.ask + '。圆心 P 应该这样作（　）',
      fields: [{ type: 'choice', label: '', options: opts, ans: opts.indexOf(t.right) }],
      tip: '每个条件翻成一条轨迹：距离相等→垂直平分线，到两边距离相等→角平分线；两条轨迹的交点就是圆心。',
      explain: [t.why,
        '所以圆心 P 是「' + t.right + '」，再以 P 到已知点的距离为半径画圆即可。',
        '坑：把「到两边距离相等」画成垂直平分线（那是到两点距离相等）；作图题要把两条轨迹都留下痕迹。'],
      kp: ['圆的基本概念', '尺规作图', '外心']
    };
  }

  /* =====================================================================
     2026-12-02 周三练习暴露的七个基础考点缺口：
       第 1 题 最长弦就是直径 / 第 4 题 弦切角 / 第 9 题 圆心角求弦 /
       第 10 题 直线上一点定位置关系 / 第 11 题 旋转路径长 /
       第 13 题 隐圆轨迹与最短距离 / 第 14(1) 题 配方后出现根号
     题型契约不变；π 和根号一律问「系数」，引擎只判数值。
     每类都带 learn，点「不会」能看到考点、易错点和公式模型。
     ===================================================================== */

  /* 1 最长弦 = 直径：给最长弦求半径，或给半径求最长弦 */
  function genLongChord(r) {
    var D = pick(r, [4, 6, 8, 10, 12, 16, 20]), R = D / 2;
    var askR = r() < 0.5;
    var opts = shuffle(r, ['直径', '半径', '弦心距', '任意一条弦']);
    return {
      id: 'drill.longchord', kind: 'longchord', title: '最长弦与半径',
      prompt: askR
        ? '⊙O 中最长的弦长为 ' + D + '，则 ⊙O 的半径是多少？'
        : '⊙O 的半径为 ' + R + '，则圆中最长的弦长是多少？',
      fields: [
        { type: 'num', label: askR ? '半径 =' : '最长弦 =', ans: askR ? R : D },
        { type: 'choice', label: '圆中最长的弦是', options: opts, ans: opts.indexOf('直径') }
      ],
      tip: '弦是两端都在圆上的线段；过圆心的弦叫直径，直径是最长的弦。半径是直径的一半，别混。',
      explain: ['直径 = 2 × 半径，且直径是圆中最长的弦。',
        askR ? '最长弦 ' + D + ' 就是直径，所以半径 = ' + D + ' ÷ 2 = ' + R + '。'
          : '半径 ' + R + '，直径 = 2 × ' + R + ' = ' + D + '，它就是最长的弦。',
        '坑：题目给「最长的弦」时，先认出它是直径，再除以 2 才是半径。'],
      kp: ['圆的基本性质', '弦·弧·直径']
    };
  }

  /* 2 弦切角：切线与弦的夹角 = 所夹弧所对的圆周角 = 圆心角的一半 */
  function genTanChord(r) {
    var half = ri(r, 20, 80), theta = 2 * half;
    var mode = ri(r, 0, 2);
    var prompt, label, ans, chain;
    if (mode === 0) {
      prompt = 'AT 切 ⊙O 于点 A，弦 AB 与切线 AT 的夹角是弦切角。若弦 AB 所对的圆心角 ∠AOB = ' + theta + '°，求这个弦切角。';
      label = '弦切角 ='; ans = half;
      chain = '弦切角 = ½∠AOB = ' + theta + '° ÷ 2 = ' + half + '°。';
    } else if (mode === 1) {
      prompt = 'AT 切 ⊙O 于点 A，弦 AB 与切线 AT 的夹角是弦切角。点 C 在优弧 AB 上，∠ACB = ' + half + '°，求这个弦切角。';
      label = '弦切角 ='; ans = half;
      chain = '弦切角与 ∠ACB 都对着弧 AB，所以弦切角 = ∠ACB = ' + half + '°。';
    } else {
      prompt = 'AT 切 ⊙O 于点 A，弦 AB 与切线 AT 的夹角（弦切角）为 ' + half + '°，求弦 AB 所对的圆心角 ∠AOB。';
      label = '∠AOB ='; ans = theta;
      chain = '弦切角 = ½∠AOB，所以 ∠AOB = 2 × ' + half + '° = ' + theta + '°。';
    }
    var q = {
      id: 'drill.tanchord', kind: 'tanchord', title: '弦切角（切线与弦的夹角）',
      prompt: prompt,
      fields: [basisField(r, 'chordtan', '依据'), { type: 'num', label: label, ans: ans, unit: '°' }],
      tip: '见切线 + 弦，先找它们夹住的那段弧：弦切角 = 这段弧所对的圆周角 = 圆心角的一半。',
      explain: ['弦切角定理：切线与弦的夹角等于它所夹弧所对的圆周角。', chain,
        '也能只用课本里的两条：连 OA、OC，切线 ⟹ OA ⊥ 切线，OA = OC ⟹ 等腰三角形，两个锐角互余，结果相同。',
        '坑：把弦切角当成 90°——90° 是「切线与过切点的半径」的夹角，不是与任意弦的夹角。'],
      kp: ['直线与圆', '弦切角', '圆周角定理']
    };
    var expTan = mode === 2 ? ['弧 AB', '圆周角', theta + '°'] : ['弧 AB', '圆周角', half + '°'];
    attachTeachFig(q, 'circleAngle', { kind: 'tanchord', r: 1, half: half, mode: mode },
      '题图：切线 AT 与弦 AB', expTan);
    return q;
  }

  /* 3 圆心角求弦：弦 = √k·R（60°→R，90°→√2R，120°→√3R），引擎问 k */
  function chordFacText(k) { return k === 1 ? 'R' : '√' + k + '·R'; }
  function genChordFac(r) {
    var theta = pick(r, [60, 90, 120]);
    var k = theta === 60 ? 1 : (theta === 90 ? 2 : 3);
    var R = ri(r, 2, 12);
    if (r() < 0.6) {
      return {
        id: 'drill.chordfac', kind: 'chordfac', title: '圆心角求弦长',
        prompt: '半径为 ' + R + ' 的圆中，弦 AB 所对的圆心角为 ' + theta + '°。弦长 AB = √k·R，求 k 和半个圆心角。',
        fields: [
          { type: 'num', label: 'k =', ans: k },
          { type: 'num', label: '∠AOM =', ans: theta / 2, unit: '°' }
        ],
        tip: '作弦心距 OM ⟹ M 是弦中点，∠AOM = 半圆心角；AM = R·sin(半圆心角)，弦长 = 2AM。',
        explain: ['作 OM ⊥ AB，由垂径定理 AM = MB，且 ∠AOM = ' + theta + '° ÷ 2 = ' + (theta / 2) + '°。',
          'AM = R·sin(' + (theta / 2) + '°) = ' + chordFacText(k) + ' ÷ 2，所以 AB = ' + chordFacText(k) + '，k = ' + k + '。',
          '记三个常用值：60° 对弦 = R，90° 对弦 = √2R，120° 对弦 = √3R。'],
        kp: ['圆的基本性质', '弦·弧·圆心角', '垂径定理']
      };
    }
    var opts = shuffle(r, ['60°', '90°', '120°']);
    return {
      id: 'drill.chordfac', kind: 'chordfac', title: '圆心角求弦长',
      prompt: '半径为 ' + R + ' 的圆中，弦 AB = ' + chordFacText(k) + '。求弦 AB 所对的圆心角。',
      fields: [{ type: 'choice', label: '圆心角 =', options: opts, ans: opts.indexOf(theta + '°') }],
      tip: '反着用常用值：弦 = R → 60°；弦 = √2R → 90°；弦 = √3R → 120°。',
      explain: ['作弦心距后，半弦 : 半径 = ' + chordFacText(k) + ' ÷ 2 : R。',
        theta === 60 ? '半弦 = R/2 ⟹ 半圆心角 = 30°，圆心角 = 60°。'
          : (theta === 90 ? '半弦 = √2R/2 ⟹ 半圆心角 = 45°，圆心角 = 90°。'
            : '半弦 = √3R/2 ⟹ 半圆心角 = 60°，圆心角 = 120°。'),
        '坑：弦长公式里的系数是 √k，问 k 时只填根号里面的数。'],
      kp: ['圆的基本性质', '弦·弧·圆心角', '垂径定理']
    };
  }

  /* 4 旋转路径长：点 C 绕 A 转 θ°，走过的是圆弧，弧长 = θπR/180 */
  function genRotPath(r) {
    var p = pick(r, ARC_PAIRS), theta = p[0], R = p[1];
    var k = theta * R / 180;
    /* 12.02 第 11 题：AC = 3√3、旋转 60° ⟹ 路径 √3π。半径带 √3 时 k 不是整数，改问 √K 里的 K。 */
    if (r() < 0.2) {
      var m = pick(r, [1, 2, 3]), K = 3 * m * m;
      return {
        id: 'drill.rotpath', kind: 'rotpath', title: '旋转路径长',
        prompt: '把 △ABC 绕点 A 旋转 60°，AC = ' + (3 * m) + '√3。点 C 的运动路径长是 √K·π，求 K。',
        fields: [{ type: 'num', label: 'K =', ans: K }],
        tip: '半径含根号时照样用弧长公式；把结果写成 √K·π 后，K 是根号里面那个整数。',
        explain: ['半径 R = ' + (3 * m) + '√3，旋转角 60°，弧长 = 60πR/180 = Rπ/3 = ' + m + '√3π。',
          m + '√3π = √(3 × ' + m + '²)π = √' + K + 'π，所以 K = ' + K + '。',
          '坑：别把 √3π 直接写成 3π；系数平方后才是根号里的数。'],
        kp: ['图形的变换', '旋转', '弧长']
      };
    }
    if (r() < 0.65) {
      var shape = shuffle(r, ['圆弧', '线段', '抛物线', '折线']);
      return {
        id: 'drill.rotpath', kind: 'rotpath', title: '旋转路径长',
        prompt: '把 △ABC 绕点 A 逆时针旋转 ' + theta + '°，点 C 到 A 的距离 AC = ' + R + '。点 C 的运动路径长是 kπ，求 k 与路径形状。',
        fields: [
          { type: 'num', label: 'k =', ans: k },
          { type: 'choice', label: '路径形状', options: shape, ans: shape.indexOf('圆弧') }
        ],
        tip: '旋转时每个点绕旋转中心做圆弧运动：半径是它到中心的距离，圆心角是旋转角。',
        explain: ['点 C 到旋转中心 A 的距离始终是 AC = ' + R + '，所以路径是以 A 为圆心、半径 ' + R + ' 的圆弧。',
          '弧长 = θπR/180 = ' + theta + ' × π × ' + R + ' ÷ 180 = ' + piText(k) + '，所以 k = ' + frac(k) + '。',
          '坑：把路径当直线段算成 θR；或把旋转角与「转过的圈数」混了。'],
        kp: ['图形的变换', '旋转', '弧长']
      };
    }
    return {
      id: 'drill.rotpath', kind: 'rotpath', title: '旋转路径长',
      prompt: '把 △ABC 绕点 A 旋转，点 C 走过一段长为 ' + piText(k) + ' 的圆弧，AC = ' + R + '。旋转角是多少度？',
      fields: [{ type: 'num', label: '旋转角 =', ans: theta, unit: '°' }],
      tip: '弧长公式倒着用：θ = 180 × 弧长 ÷ (πR)。',
      explain: ['弧长 = θπR/180 ⟹ θ = 180 × ' + piText(k) + ' ÷ (π × ' + R + ') = 180 × ' + frac(k) + ' ÷ ' + R + ' = ' + theta + '°。',
        '核对：半径 ' + R + '、圆心角 ' + theta + '° 的弧长正是 ' + piText(k) + '。'],
      kp: ['图形的变换', '旋转', '弧长']
    };
  }

  /* 5 线上一点到圆心的距离：d ≤ OP，OP = r 时只能「相切或相交」 */
  function genLinePoint(r) {
    var rad = ri(r, 3, 10), mode = ri(r, 0, 2);
    var dist = mode === 0 ? rad : (mode === 1 ? rad - ri(r, 1, 2) : rad + ri(r, 1, 3));
    var relOpts, dOpts, rightRel, rightD, why;
    if (mode === 0) {
      relOpts = shuffle(r, ['相切或相交', '相离', '只能相切', '只能相交']);
      dOpts = shuffle(r, ['d ≤ r', 'd = r', 'd > r', 'd ≥ r']);
      rightRel = '相切或相交'; rightD = 'd ≤ r';
      why = '直线上的点 P 到圆心距离等于半径，即 P 在圆上；圆心到直线的垂线段最短，所以 d ≤ OP = r。d = r 时相切，d < r 时相交，两种都可能。';
    } else if (mode === 1) {
      relOpts = shuffle(r, ['相交', '相切', '相离', '相切或相交']);
      dOpts = shuffle(r, ['d < r', 'd = r', 'd > r', 'd ≤ r']);
      rightRel = '相交'; rightD = 'd < r';
      why = 'P 在圆内，而 d ≤ OP = ' + dist + ' < r = ' + rad + '，所以 d < r，直线必与圆相交（2 个公共点）。';
    } else {
      relOpts = shuffle(r, ['不能确定', '相交', '相切', '相离']);
      dOpts = shuffle(r, ['无法确定', 'd < r', 'd = r', 'd > r']);
      rightRel = '不能确定'; rightD = '无法确定';
      why = 'P 在圆外只说明 OP > r；圆心到直线的距离 d ≤ OP，可能小于、等于或大于 r，三种位置关系都有可能。';
    }
    return {
      id: 'drill.linepoint', kind: 'linepoint', title: '线上一点定直线与圆的位置关系',
      prompt: '⊙O 的半径为 ' + rad + '，直线 l 上有一点 P，OP = ' + dist + '。判断 l 与 ⊙O 的位置关系，并写出 d 与 r 的关系。',
      fields: [
        { type: 'choice', label: '位置关系', options: relOpts, ans: relOpts.indexOf(rightRel) },
        { type: 'choice', label: 'd 与 r', options: dOpts, ans: dOpts.indexOf(rightD) }
      ],
      tip: '圆心到直线的距离 d 是「点到直线的所有线段中最短的一条」，所以 d ≤ OP；再拿 d 和半径 r 比大小。',
      explain: ['d 是垂线段的长度，对直线 l 上任意一点 P 都有 d ≤ OP = ' + dist + '。', why,
        '坑：拿直径 2r = ' + (2 * rad) + ' 去比；也别把「线上一点在圆上」直接当成「直线是切线」——还可能割圆。'],
      kp: ['直线与圆', '位置关系', '垂线段最短']
    };
  }

  /* 6 隐圆轨迹：∠PAB = ∠PBC ⟹ P 在以 AB 为直径的圆上，CP 最小 = CM − r */
  function genHiddenArc(r) {
    var a = pick(r, [4, 6, 8, 10, 12]);
    var K = 5 * a * a / 4, rad = a / 2;
    var right = '以 AB 为直径的圆（去掉端点）';
    var opts = shuffle(r, [right, '以 BC 为直径的圆', '线段 AB 的垂直平分线', '以 C 为圆心、CB 为半径的圆']);
    return {
      id: 'drill.hiddenarc', kind: 'hiddenarc', title: '隐圆轨迹与最短距离',
      prompt: '在 Rt△ABC 中，∠ABC = 90°，AB = BC = ' + a + '。点 P 在三角形内部，且 ∠PAB = ∠PBC。' +
        '<br><span class="muted small">先认出 P 的轨迹，再把 CP 的最小值写成 √K − m 的形式（K、m 为正整数）。</span>',
      fields: [
        { type: 'choice', label: 'P 的轨迹是', options: opts, ans: opts.indexOf(right) },
        { type: 'num', label: 'K =', ans: K },
        { type: 'num', label: 'm =', ans: rad }
      ],
      tip: '把角相等翻成斜率：tan∠PAB = y/(a−x)，tan∠PBC = x/y，相等即得 x² + y² = ax——以 AB 为直径的圆。',
      explain: ['设 B(0,0)、A(' + a + ',0)、C(0,' + a + ')、P(x,y)。由 ∠PAB = ∠PBC 得 y/(a−x) = x/y，即 (x − ' + rad + ')² + y² = ' + rad + '²。',
        '所以 P 在以 AB 为直径的圆上：圆心 M(' + rad + ', 0)，半径 ' + rad + '。',
        'CM = √(' + rad + '² + ' + a + '²) = √' + K + '，CP 的最小值 = CM − 半径 = √' + K + ' − ' + rad + '，所以 K = ' + K + '，m = ' + rad + '。',
        '坑：只求 CM 忘了减半径；或把轨迹认成中垂线——角相等给的是「对直径的圆周角是直角」。'],
      kp: ['圆的基本性质', '隐圆（辅助圆）', '最短路径']
    };
  }

  /* 7 配方后出现根号：x² − 2hx + (h² − K) = 0 ⟹ (x − h)² = K，根 = h ± √K。
     h 就是 (x − h)² 里的 h，与顶点式 y = a(x − h)² + k 同一套口径；
     题面必须把 h 写进括号里，不能只给 (x − 5)² 却问 h 是谁。
     12.02 第 14(1) 题 x² − 6x + 1 = 0 对应 h = 3、K = 8。 */
  var RAD_K = [2, 3, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20];
  function genRadRoot(r) {
    var h = ri(r, -6, 6);
    if (h === 0) h = pick(r, [-3, -2, 2, 3]);
    var K = pick(r, RAD_K);
    var b = -2 * h, c = h * h - K, sq = binom(h);
    return {
      id: 'drill.radroot', kind: 'radroot', title: '配方后的根号解',
      prompt: '解方程 ' + poly2(1, b, c) + ' = 0。配方得 (x − h)² = K，也就是 ' + sq + '² = K；两根写成 h ± √K，也就是 ' + d(h) + ' ± √K。求 h 和 K。',
      fields: [
        { type: 'num', label: 'h =', ans: h },
        { type: 'num', label: 'K =', ans: K }
      ],
      tip: '一次项是 −2h x：配方时两边加 h²，右边就是 K。K 不是完全平方数时保留根号。',
      explain: ['移项：' + poly2(1, b, 0) + ' = ' + d(-c) + '。',
        '两边加 h² = ' + (h * h) + '：' + poly2(1, b, h * h) + ' = ' + d(-c) + ' + ' + (h * h) + ' = ' + K + '。',
        '写成 ' + sq + '² = ' + K + '，所以 h = ' + d(h) + '、K = ' + K + '，两根是 x = ' + d(h) + ' ± √' + K + '。',
        '坑：K 不是完全平方数时别硬开方；也别把两根写成 ' + d(h) + ' ± K。'],
      kp: ['一元二次方程', '配方法', '二次根式']
    };
  }

  /* 8 二次项系数不是 1：先用十字相乘拆成 (ax − p)(x − q)，别两边同除以 a。
     12.02 第 14(2) 题 2x² − 3x + 1 = 0 就是这一类；原 factor 只出 a = 1。 */
  function genLeadFactor(r) {
    var a = pick(r, [2, 3, 4]), p = ri(r, 1, 6), q = ri(r, -4, 4);
    while (near(p / a, q)) q = ri(r, -4, 4);
    var b = -(p + a * q), c = p * q;
    return {
      id: 'drill.leadfactor', kind: 'leadfactor', title: '首项系数不为 1 的因式分解',
      prompt: '解方程 ' + poly2(a, b, c) + ' = 0（两个根都填，顺序不限）。',
      fields: [{ type: 'set', n: 2, label: '两个根', ans: [p / a, q], names: ['x₁', 'x₂'] }],
      tip: '先拆首项系数：(' + a + 'x − ' + p + ')(x ' + (q >= 0 ? '− ' + q : '+ ' + (-q)) + ') = 0；根是 ' + frac(p / a) + ' 和 ' + d(q) + '，别漏掉分数根。',
      explain: ['把首项 ' + a + 'x² 拆成 ' + a + 'x × x，常数项 ' + c + ' 拆成 (−' + p + ') × (' + d(-q) + ')。',
        '交叉相乘之和：' + a + '×(' + d(-q) + ') + ' + d(-p) + ' = ' + d(b) + '，正好是一次项，所以 ' + poly2(a, b, c) + ' = (' + a + 'x − ' + p + ')(' + (q >= 0 ? 'x − ' + q : 'x + ' + (-q)) + ')。',
        '两个根：' + a + 'x − ' + p + ' = 0 ⟹ x = ' + frac(p / a) + '；x ' + (q >= 0 ? '− ' + q : '+ ' + (-q)) + ' = 0 ⟹ x = ' + d(q) + '。',
        '坑：把 ' + frac(p / a) + ' 写成 ' + d(p) + '——首项系数 a 要除回去；也别两边同除以 x 丢根。'],
      kp: ['一元二次方程', '因式分解法', '首项系数不为 1']
    };
  }

  /* =====================================================================
     相似三角形（2026-12-19，周末作业第 14–17 页）：整章此前无可作答题型，
     补 6 类可参数化性质题。相似比用互素小整数对，保证有限池可饱和。
     ===================================================================== */
  var SIMRATIO = [[1, 2], [1, 3], [2, 3], [2, 5], [3, 4], [3, 5], [4, 5],
                  [1, 4], [2, 7], [3, 7], [4, 7], [5, 6], [5, 7], [6, 7]];
  /* simlin 的池子要两套 seed 口径（s*7919+13 与 s）都饱和一致，案例空间压到 <150：
     5 组比 × k=1..4 × 3 种线段 × 2 方向 = 120 + 反求 5×3 = 15 → 135。 */
  var SIMLIN_RATIO = [[1, 2], [2, 3], [3, 4], [2, 5], [3, 5]];

  /* ① 相似对应线段比 = 相似比；面积比反求对应高（比开方）。14 页易错点睛、14-1/2/4。 */
  function genSimLin(r) {
    var t = pick(r, SIMLIN_RATIO), a = t[0], b = t[1];
    var mode = ri(r, 0, 1);
    if (mode === 0) {
      var k = ri(r, 1, 4), seg = pick(r, ['高', '中线', '角平分线']);
      var rev = r() < 0.5, small = a * k, big = b * k;
      var given = rev ? big : small, ans = rev ? small : big;
      return {
        id: 'drill.simlin', kind: 'simlin', title: '相似对应线段比=相似比',
        prompt: '△ABC∽△A′B′C′，相似比为 ' + a + ':' + b + '。BD、B′D′ 是对应' + seg + '，' +
          (rev ? 'B′D′' : 'BD') + ' = ' + given + '。求 ' + (rev ? 'BD' : 'B′D′') + '。',
        fields: [{ type: 'num', label: (rev ? 'BD' : 'B′D′') + ' =', ans: ans }],
        tip: '相似三角形的对应线段（对应高、对应中线、对应角平分线）的比都等于相似比。先把相似比的方向看清：小:大 = ' + a + ':' + b + '。',
        explain: ['相似比为 ' + a + ':' + b + '，对应' + seg + '之比也为 ' + a + ':' + b + '。',
          (rev ? '大三角' : '小三角') + '对应' + seg + ' = ' + given + '，所以另一条 = ' + given + ' × ' + (rev ? frac(a / b) : frac(b / a)) + ' = ' + ans + '。',
          '坑：别用面积比去开方求线段——只有「面积比 → 相似比」才开方；线段之间直接用相似比。'],
        kp: ['相似三角形', '相似比', '对应线段']
      };
    }
    var mul = ri(r, 1, 3);
    return {
      id: 'drill.simlin', kind: 'simlin', title: '相似对应线段比=相似比',
      prompt: '两个相似三角形的面积之比是 ' + (a * a * mul) + ':' + (b * b * mul) + '，则它们的对应高之比是（填前项与后项）',

      fields: [{ type: 'num', label: '前项 =', ans: a }, { type: 'num', label: '后项 =', ans: b }],
      tip: '面积比 = 相似比²，所以相似比（也就是对应高之比）= 面积比开方。先把 ' + (a * a * mul) + ':' + (b * b * mul) + ' 约成 ' + (a * a) + ':' + (b * b) + ' 再开方。',
      explain: ['面积比约分：' + (a * a * mul) + ':' + (b * b * mul) + ' = ' + (a * a) + ':' + (b * b) + '。',
        '相似比 k = √(' + (a * a) + ') : √(' + (b * b) + ') = ' + a + ':' + b + '。',
        '对应高、对应中线、对应角平分线的比都 = k = ' + a + ':' + b + '。'],
      kp: ['相似三角形', '面积比', '相似比']
    };
  }

  /* ② X 型相似周长比 = 相似比。14 页 14-3。 */
  function genSimPerim(r) {
    var t = pick(r, SIMRATIO), a = t[0], b = t[1], k = ri(r, 1, 8);
    var p1 = a * k, p2 = b * k, ask = r() < 0.5;
    return {
      id: 'drill.simperim', kind: 'simperim', title: 'X 型相似周长比=相似比',
      prompt: '线段 AB 与 CD 交于点 O，AC∥BD（X 型）。△OAC 的周长为 ' + p1 + '，△OBD 的周长为 ' + p2 + '。求 ' + (ask ? 'AC/BD' : 'BD/AC') + '（写成分数）。',
      fields: [{ type: 'num', label: '比值 =', ans: ask ? a / b : b / a }],
      tip: 'AC∥BD ⟹ △OAC∽△OBD；相似三角形周长比 = 相似比 = 对应边比。X 型的对应边是 AC 与 BD，别错配成 AB 与 CD。',
      explain: ['AC∥BD，且 ∠AOC = ∠BOD（对顶角），所以 △OAC∽△OBD。',
        '相似三角形周长比 = 相似比：' + p1 + ':' + p2 + ' = ' + a + ':' + b + '。',
        '对应边 AC 与 BD 的比也 = ' + a + ':' + b + '，所以 ' + (ask ? 'AC/BD' : 'BD/AC') + ' = ' + frac(ask ? a / b : b / a) + '。'],
      kp: ['相似三角形', 'X 型', '周长比']
    };
  }

  /* ③ A 型相似面积比 = 相似比²。14 页 14-5。 */
  function genSimAreaA(r) {
    var t = pick(r, SIMRATIO), a = t[0], b = t[1], mode = ri(r, 0, 1);
    if (mode === 0) {
      return {
        id: 'drill.simareaA', kind: 'simareaA', title: 'A 型相似面积比=相似比²',
        prompt: '在△ABC 中，点 D、E 分别在 AB、AC 上，DE∥BC。若 DE/BC = ' + a + '/' + b + '，则 S△ADE/S△ABC = （写成分数）',
        fields: [{ type: 'num', label: '面积比 =', ans: (a * a) / (b * b) }],
        tip: 'DE∥BC ⟹ △ADE∽△ABC，相似比 = DE/BC；面积比 = 相似比²。A 型（一个小三角套在大三角顶上）别和 X 型混。',
        explain: ['DE∥BC ⟹ △ADE∽△ABC，相似比 k = DE/BC = ' + frac(a / b) + '。',
          '面积比 = k² = (' + a + '/' + b + ')² = ' + (a * a) + '/' + (b * b) + '。',
          '坑：面积比要平方，别直接填 ' + frac(a / b) + '。'],
        kp: ['相似三角形', 'A 型', '面积比']
      };
    }
    return {
      id: 'drill.simareaA', kind: 'simareaA', title: 'A 型相似面积比=相似比²',
      prompt: '在△ABC 中，DE∥BC（D 在 AB 上、E 在 AC 上）。若 S△ADE/S△ABC = ' + (a * a) + '/' + (b * b) + '，则 DE/BC = （写成分数）',
      fields: [{ type: 'num', label: 'DE/BC =', ans: a / b }],
      tip: '已知面积比反求线段比：相似比 = 面积比开方。',
      explain: ['面积比 = 相似比² = ' + (a * a) + '/' + (b * b) + '。',
        '相似比 k = √(' + (a * a) + '/' + (b * b) + ') = ' + a + '/' + b + '。',
        'DE/BC = k = ' + frac(a / b) + '。'],
      kp: ['相似三角形', 'A 型', '面积比']
    };
  }

  /* ④ X 型相似面积比 = 相似比²。14 页 14-6。 */
  function genSimAreaX(r) {
    var t = pick(r, SIMRATIO), a = t[0], b = t[1], mode = ri(r, 0, 1);
    if (mode === 0) {
      return {
        id: 'drill.simareaX', kind: 'simareaX', title: 'X 型相似面积比=相似比²',
        prompt: 'AB∥CD，AC 与 BD 交于点 O。若 CD/AB = ' + a + '/' + b + '，则 S△COD/S△AOB = （写成分数）',
        fields: [{ type: 'num', label: '面积比 =', ans: (a * a) / (b * b) }],
        tip: 'AB∥CD ⟹ △AOB∽△COD，相似比 = CD/AB；面积比 = 相似比²。注意 X 型里对应的是 CD 与 AB 这两条平行边。',
        explain: ['AB∥CD，∠AOB = ∠COD（对顶角），所以 △AOB∽△COD。',
          '相似比 k = CD/AB = ' + frac(a / b) + '。',
          '面积比 = k² = (' + a + '/' + b + ')² = ' + (a * a) + '/' + (b * b) + '。'],
        kp: ['相似三角形', 'X 型', '面积比']
      };
    }
    return {
      id: 'drill.simareaX', kind: 'simareaX', title: 'X 型相似面积比=相似比²',
      prompt: 'AB∥CD，AC 与 BD 交于点 O。若 S△COD/S△AOB = ' + (a * a) + '/' + (b * b) + '，则 CD/AB = （写成分数）',
      fields: [{ type: 'num', label: 'CD/AB =', ans: a / b }],
      tip: '已知面积比反求线段比：相似比 = 面积比开方。',
      explain: ['面积比 = 相似比² = ' + (a * a) + '/' + (b * b) + '。',
        '相似比 k = CD/AB = √(' + (a * a) + '/' + (b * b) + ') = ' + a + '/' + b + '。'],
      kp: ['相似三角形', 'X 型', '面积比']
    };
  }

  /* ⑤ 组合图形相似面积比：共角型 / A 型嵌套 / 梯形中位线 + X 型。14-7/8、15-9/10(2)。 */
  function genSimAreaComb(r) {
    var mode = ri(r, 0, 2);
    if (mode === 0) {
      /* 共角型：∠ACD=∠B ⟹ △ACD∽△ABC；面积比=(CD/BC)²；由部分面积反求差 */
      var t = pick(r, SIMRATIO), a = t[0], b = t[1], k = ri(r, 1, 4);
      return {
        id: 'drill.simareacomb', kind: 'simareacomb', title: '组合图形相似面积比·共角型',
        prompt: '在△ABC 中，点 D 在 AB 上，∠ACD = ∠B，CD/BC = ' + a + '/' + b + '。若 S△ADC = ' + (a * a * k) + '，求 S△BCD。',
        fields: [{ type: 'num', label: 'S△BCD =', ans: (b * b - a * a) * k }],
        tip: '∠A 公共 + ∠ACD=∠B ⟹ △ACD∽△ABC，相似比 = CD/BC。面积比 = 相似比²；先求 S△ABC，再减去 S△ADC。',
        explain: ['∠A = ∠A，∠ACD = ∠B ⟹ △ACD∽△ABC，相似比 k = CD/BC = ' + frac(a / b) + '。',
          'S△ADC/S△ABC = k² = ' + (a * a) + '/' + (b * b) + '；S△ADC = ' + (a * a * k) + ' ⟹ S△ABC = ' + (b * b * k) + '。',
          'S△BCD = S△ABC − S△ADC = ' + (b * b * k) + ' − ' + (a * a * k) + ' = ' + ((b * b - a * a) * k) + '。'],
        kp: ['相似三角形', '共角型', '面积比']
      };
    }
    if (mode === 1) {
      /* A 型嵌套：DE∥BC，由小三角面积求梯形（下方四边形）面积 */
      var t1 = pick(r, SIMRATIO), c = t1[0], e = t1[1], k1 = ri(r, 1, 4);
      return {
        id: 'drill.simareacomb', kind: 'simareacomb', title: '组合图形相似面积比·A 型嵌套',
        prompt: '在△ABC 中，DE∥BC（D 在 AB 上、E 在 AC 上），DE/BC = ' + c + '/' + e + '。若 S△ADE = ' + (c * c * k1) + '，求四边形 DBCE 的面积。',
        fields: [{ type: 'num', label: 'S 四边形DBCE =', ans: (e * e - c * c) * k1 }],
        tip: '△ADE∽△ABC，面积比 = (DE/BC)²；用大三角减去小三角就是下方四边形。',
        explain: ['△ADE∽△ABC，相似比 = DE/BC = ' + frac(c / e) + '，面积比 = ' + (c * c) + '/' + (e * e) + '。',
          'S△ADE = ' + (c * c * k1) + ' ⟹ S△ABC = ' + (e * e * k1) + '。',
          'S 四边形DBCE = ' + (e * e * k1) + ' − ' + (c * c * k1) + ' = ' + ((e * e - c * c) * k1) + '。'],
        kp: ['相似三角形', 'A 型', '面积比']
      };
    }
    /* 梯形中位线 + X 型：EF 是中位线 ⟹ △PMN∽△PAD 比 1/2；高比 1:2，面积比 1:4 */
    var m = ri(r, 2, 3), s = ri(r, 1, 4);
    return {
      id: 'drill.simareacomb', kind: 'simareacomb', title: '组合图形相似面积比·梯形中位线',
      prompt: '梯形 ABCD 中 AD∥BC，E、F 分别是 AB、CD 的中点，P 在 BC 上，PA、PD 分别交 EF 于 M、N。若 BC = ' + m + '·AD，S△PMN = ' + s + '，求四边形 ABCD 的面积。',
      fields: [{ type: 'num', label: 'S 四边形ABCD =', ans: 4 * s * (m + 1) }],
      tip: 'EF 是中位线，EF∥AD∥BC 且在正中间；△PMN∽△PAD，相似比 = PM/PA = 1/2（P 到 EF 与 P 到 AD 的高之比），面积比 = 1/4。',
      explain: ['EF 是中位线，EF∥AD，且 EF 到 BC、AD 的距离相等 ⟹ △PMN∽△PAD，相似比 = 1/2。',
        '面积比 = (1/2)² = 1/4；S△PMN = ' + s + ' ⟹ S△PAD = ' + (4 * s) + '。',
        '设 AD = a，高 = h：S△PAD = a·h/2 = ' + (4 * s) + ' ⟹ a·h = ' + (8 * s) + '。',
        'S 梯形 = (AD+BC)·h/2 = (' + (m + 1) + ')a·h/2 = ' + (4 * s * (m + 1)) + '。'],
      kp: ['相似三角形', '梯形中位线', '面积比']
    };
  }

  /* ⑥ 平行四边形内嵌相似面积比与最值：S▱/S△ = 2t(1−t)，t = EA/EF。15-12。 */
  function genSimMaxArea(r) {
    var m = ri(r, 1, 4), n = ri(r, 1, 4);
    var mode = ri(r, 0, 1);
    if (mode === 0) {
      return {
        id: 'drill.simmaxarea', kind: 'simmaxarea', title: '平行四边形内嵌相似面积比',
        prompt: '▱ABCD 的顶点 A、D 分别在△EFG 的边 EF、EG 上，B、C 在 FG 上，且 AD∥FG。若 EA:AF = ' + m + ':' + n + '，求 S▱ABCD/S△EFG（写成分数）。',
        fields: [{ type: 'num', label: '面积比 =', ans: (2 * m * n) / ((m + n) * (m + n)) }],
        tip: '设 t = EA/EF = m/(m+n)。△EAD∽△EFG，AD = t·FG，▱ 的高 = (1−t)·△的高；S▱/S△ = 2t(1−t)。',
        explain: ['t = EA/EF = ' + m + '/(' + m + '+' + n + ') = ' + frac(m / (m + n)) + '。',
          '△EAD∽△EFG ⟹ AD = t·FG；▱ 的高 = (1−t)·H。',
          'S▱/S△ = [t·FG·(1−t)H] / [FG·H/2] = 2t(1−t) = ' + frac((2 * m * n) / ((m + n) * (m + n))) + '。'],
        kp: ['相似三角形', '平行四边形', '面积比']
      };
    }
    return {
      id: 'drill.simmaxarea', kind: 'simmaxarea', title: '平行四边形内嵌面积最值',
      prompt: '▱ABCD 内接于△EFG：A、D 在 EF、EG 上，B、C 在 FG 上，AD∥FG。当 A 在 EF 上滑动时，S▱ABCD/S△EFG 的最大值是（写成分数）',
      fields: [{ type: 'num', label: '最大值 =', ans: 0.5 }],
      tip: '设 t = EA/EF，则 S▱/S△ = 2t(1−t)。这是开口向下的二次函数，t = 1/2 时取最大 1/2。',
      explain: ['设 t = EA/EF（0<t<1），由相似得 S▱/S△ = 2t(1−t) = −2t² + 2t。',
        '二次函数开口向下，顶点 t = −2/(2×(−2)) = 1/2。',
        '最大值 = 2×(1/2)×(1/2) = 1/2（此时 A、D 分别是 EF、EG 的中点）。'],
      kp: ['相似三角形', '二次函数最值', '面积比']
    };
  }

  /* =====================================================================
     2026-12-20 按 12.19 数学思维课堂反馈补 5 类（四个难点 + 课堂重点「判定对比」）：
       ① 对应边找反 → 长边对长边、短边对短边一一对应；
       ② 圆中相似被隐藏 → 审题先标「一级结论」，用圆定理导角；
       ③ 看不到隐藏等角 → 在图中标等角，提取 A / 反A / X / 三垂直 / 8字 / 旋转模型；
       ④ 列比例式后解方程易错、分不清相似还是勾股 → 从所求结论倒推比例式。
     ===================================================================== */

  /* ① 对应边配对：把两个相似三角形的边打乱贴字母，逼着按长短一一对应 */
  var SIMCORR_TRI = [[3, 4, 5], [5, 12, 13], [8, 15, 17]];
  var SIMCORR_PERM = [[0, 1, 2], [2, 0, 1], [1, 2, 0]];
  function genSimCorr(r) {
    var tri = pick(r, SIMCORR_TRI), t = pick(r, SIMLIN_RATIO), a = t[0], b = t[1];
    var s1 = [tri[0] * a, tri[1] * a, tri[2] * a];
    var s2 = [tri[0] * b, tri[1] * b, tri[2] * b];
    var perm = pick(r, SIMCORR_PERM);              /* DE/EF/FD 分别贴 s2[perm[0/1/2]] */
    var qIdx = r() < 0.5 ? 0 : 2;                  /* 问最短边 AB 或最长边 AC */
    var name1 = ['AB', 'BC', 'AC'][qIdx];
    var labels = ['DE', 'EF', 'FD'];
    var want = labels[perm.indexOf(qIdx)];
    var opts = shuffle(r, labels.concat(['无法确定']));
    return {
      id: 'drill.simcorr', kind: 'simcorr', title: '相似对应边配对·长对长/短对短',
      prompt: '△ABC 与 △DEF 相似，但字母顺序不一定是对应顺序。△ABC 三边：AB=' + s1[0] + '，BC=' + s1[1] + '，AC=' + s1[2] +
        '；△DEF 三边：DE=' + s2[perm[0]] + '，EF=' + s2[perm[1]] + '，FD=' + s2[perm[2]] +
        '。按「长边对长边、短边对短边」，与 ' + name1 + ' 对应的是哪条边？',
      fields: [
        { type: 'choice', label: '对应边 =', options: opts, ans: opts.indexOf(want) },
        { type: 'num', label: '△ABC : △DEF 的相似比（写成分数）=', ans: a / b }
      ],
      tip: '相似三角形对应边按大小一一对应：最短边对最短边、最长边对最长边。别按字母位置硬配，先把两个三角形的边各自从小到大排一遍。',
      explain: [
        '△ABC 三边从小到大：' + s1.slice().sort(function (x, y) { return x - y; }).join(' < ') + '；' + name1 + ' = ' + s1[qIdx] + '。',
        '△DEF 三边从小到大：' + s2.slice().sort(function (x, y) { return x - y; }).join(' < ') + '；' + want + ' = ' + s2[qIdx] + '。',
        '所以 ' + name1 + ' ↔ ' + want + '，相似比 = ' + a + ':' + b + ' = ' + frac(a / b) + '。',
        '坑：字母顺序未必是对应顺序——先按长短排序、再对应，别想当然按 AB↔DE 硬配。'
      ],
      kp: ['相似三角形', '对应边', '相似比']
    };
  }

  /* ② 圆中隐藏相似：先标一级结论，再用圆定理导角 */
  var CIRC_SIM_CASES = [
    {
      key: 'diam', desc: 'AB 是 ⊙O 的直径，点 C 在圆上，CD ⊥ AB 于 D',
      first: '∠ACB = 90°（直径所对的圆周角是直角）',
      badFirst: ['∠AOB = 90°（图中没给圆心角是直角）', 'OA = OC（半径相等，导不出直角）', 'AD = BD（缺 AC = BC 条件）'],
      pair: '△ACD ∽ △CBD',
      badPair: ['△ADC ∽ △CBD', '△ACD ∽ △BDC', '△CAD ∽ △CBD'],
      angle: '∠ABC', equal: '∠ACD'
    },
    {
      key: 'bow', desc: '四边形 ABCD 内接于 ⊙O，对角线 AC、BD 交于点 P',
      first: '∠BAC = ∠BDC（同弧 BC 所对的圆周角相等）',
      badFirst: ['∠BAC = ∠BAD（邻角相等）', '∠APB = 90°（对角线必垂直）', 'AB = CD（弧相等才对）'],
      pair: '△PAB ∽ △PDC',
      badPair: ['△PAB ∽ △PCD', '△PBA ∽ △PDC', '△PAB ∽ △PBD'],
      angle: '∠BAC', equal: '∠BDC'
    },
    {
      key: 'chord', desc: '弦 AB 与弦 CD 交于圆内一点 P',
      first: '∠BAC = ∠BDC（同弧 BC 所对的圆周角相等）',
      badFirst: ['∠BAC = ∠ACD（两个角没共弧）', 'PA = PC（相交弦未必平分）', '∠APC = 90°（两弦未必垂直）'],
      pair: '△PAC ∽ △PDB',
      badPair: ['△PAC ∽ △PBD', '△PCA ∽ △PDB', '△PAC ∽ △PCD'],
      angle: '∠BAC', equal: '∠BDC'
    }
  ];
  /* 45° 会让直径/三垂直题变成等腰直角（干扰项同时成立）；旋转型 60° 顶点重合退化、30° 顺时针干扰项为真 */
  var SIM_ALPHA = [30, 35, 40, 50, 55, 60, 65, 70];
  var SIM_ROT_ALPHA = [35, 40, 45, 50, 55, 65, 70];
  function genSimCircle(r) {
    var c = pick(r, CIRC_SIM_CASES), alpha = pick(r, SIM_ALPHA);
    var fo = shuffle(r, [c.first].concat(c.badFirst));
    var po = shuffle(r, [c.pair].concat(c.badPair));
    return {
      id: 'drill.simcircle', kind: 'simcircle', title: '圆中隐藏相似·先标一级结论',
      prompt: c.desc + '。已知 ' + c.angle + ' = ' + alpha + '°。<br><span class="muted small">相似藏在圆里：先想「一级结论」是什么，再导角找相似。</span>',
      fields: [
        { type: 'choice', label: '第一步该标的一级结论 =', options: fo, ans: fo.indexOf(c.first) },
        { type: 'choice', label: '由等角一定能得到哪对三角形相似 =', options: po, ans: po.indexOf(c.pair) },
        { type: 'num', label: c.equal + ' = （填度数）', ans: alpha }
      ],
      tip: '圆里找相似，先画一级结论：见直径标 90°；见同弧标圆周角相等。再用「两角对应相等」锁定相似三角形，按对应顶点顺序写。',
      explain: [
        '一级结论：' + c.first + '。',
        '由它导角：' + c.angle + ' = ' + c.equal + ' = ' + alpha + '°；再配一个等角即得 ' + c.pair + '。',
        '坑：相似三角形在圆里常被弧和半径盖住，不先标一级结论就找不到等角。'
      ],
      kp: ['相似三角形', '圆', '一级结论', '圆周角']
    };
  }

  /* ③ 隐藏等角 → 基础模型识别（A / 反A / X / 三垂直 / 8字 / 旋转） */
  var SIMMODEL_CASES = [
    { name: 'A 型', desc: 'DE∥BC，D 在 AB 上、E 在 AC 上', eq: '∠A = ∠A（公共角）',
      badEq: ['∠ADE = ∠ACB（这是反 A 型）', '∠AED = ∠ABC（对应顶点错配）', '∠ADE = ∠AED（等腰才对）'],
      angle: '∠ADE', equal: '∠ABC' },
    { name: '反 A 型', desc: 'D 在 AB 上、E 在 AC 上，且 ∠ADE = ∠ACB（DE 不平行 BC）', eq: '∠A = ∠A（公共角）',
      badEq: ['∠ADE = ∠ABC（这是 A 型）', '∠AED = ∠ACB（公共角不是它）', '∠ADE = ∠AED（等腰才对）'],
      angle: '∠ADE', equal: '∠ACB' },
    { name: 'X 型', desc: 'AB 与 CD 交于 O，且 AC∥BD', eq: '∠AOC = ∠BOD（对顶角）',
      badEq: ['∠OAC = ∠OCA（等腰才对）', '∠AOC = ∠AOD（邻补角）', '∠OAC = ∠ODB（同弧圆周角，这里没有圆）'],
      angle: '∠OAC', equal: '∠OBD' },
    { name: '8 字型', desc: '圆内接四边形 ABCD 的对角线 AC、BD 交于 P', eq: '∠BAC = ∠BDC（同弧圆周角）',
      badEq: ['∠BAC = ∠BCA（等腰才对）', '∠APB = ∠BPC（邻补角相等）', '∠BAD = ∠BCD（互补不是相等）'],
      angle: '∠PAB', equal: '∠PDC' },
    { name: '三垂直', desc: '直线 l 经过 Rt△ABC 的直角顶点 A（∠BAC = 90°），BD ⊥ l 于 D，CE ⊥ l 于 E', eq: '∠ABD = ∠CAE（同角的余角相等）',
      badEq: ['∠ABD = ∠BAD（等腰才对）', '∠ABD = ∠ACE（对顶角）', '∠BAD = ∠CAE（公共角）'],
      angle: '∠ABD', equal: '∠CAE' },
    { name: '旋转型', desc: '△ABC 与 △ADE 都是等边三角形，绕点 A 旋转得到', eq: '∠DAB = ∠EAC（旋转角相等）',
      badEq: ['∠DAB = ∠DAE（旋转角相等）', '∠DAB = ∠EAB（不对）', '∠DAB = ∠BAC（旋转角相等）'],
      angle: '∠DAB', equal: '∠EAC' }
  ];
  function genSimModel(r) {
    var c = pick(r, SIMMODEL_CASES), alpha = pick(r, c.name === '旋转型' ? SIM_ROT_ALPHA : SIM_ALPHA);
    var names = SIMMODEL_CASES.map(function (x) { return x.name; });
    var mo = shuffle(r, names), eqo = shuffle(r, [c.eq].concat(c.badEq));
    return {
      id: 'drill.simmodel', kind: 'simmodel', title: '隐藏等角·认基础模型',
      prompt: c.desc + '。已知 ' + c.angle + ' = ' + alpha + '°。<br><span class="muted small">先画出图形，标出隐藏的相等角，再提取模型。</span>',
      fields: [
        { type: 'choice', label: '属于哪个基础模型 =', options: mo, ans: mo.indexOf(c.name) },
        { type: 'choice', label: '要标记的隐藏等角（一定相等） =', options: eqo, ans: eqo.indexOf(c.eq) },
        { type: 'num', label: c.equal + ' = （填度数）', ans: alpha }
      ],
      tip: '先标等角再认模型：A 型、反 A 型靠公共角；X 型靠对顶角；8 字型靠同弧圆周角；三垂直靠同角的余角；旋转型靠旋转角相等。',
      explain: [
        '模型：' + c.name + '——' + c.desc + '。',
        '隐藏等角：' + c.eq + '，所以 ' + c.angle + ' = ' + c.equal + ' = ' + alpha + '°。',
        '坑：老师列的六个模型等角来源不同，别把 A 型和反 A 型的对应角、X 型和 8 字型的等角混起来。'
      ],
      kp: ['相似三角形', '隐藏等角', '基础模型']
    };
  }

  /* ④ 从结论倒推比例式：相似求边 vs 勾股定理 */
  var SIMSOLVE_PROJ = [[1, 4], [4, 9], [9, 16], [4, 16], [1, 9], [9, 25], [16, 25], [1, 16]];
  var SIMSOLVE_PYTH = [[3, 4], [6, 8], [5, 12], [9, 12], [8, 15], [12, 16], [7, 24]];
  function genSimSolve(r) {
    var mode = ri(r, 0, 2);
    if (mode === 0) {
      var a = ri(r, 1, 4), bs = [1, 2, 3, 4].filter(function (v) { return v !== a; });
      var b = pick(r, bs), k = ri(r, 1, 4), ae = a * k, ec = b * k;
      var right = 'AD/DB = AE/EC';
      var opts = shuffle(r, [right, 'AD/AB = EC/AE', 'DB/AD = AE/EC', 'AD/DB = EC/AE']);
      return {
        id: 'drill.simsolve', kind: 'simsolve', title: '从结论倒推·列比例式求线段',
        prompt: '△ABC 中 DE∥BC（D 在 AB 上、E 在 AC 上），AD = ' + a + '，DB = ' + b + '，AE = ' + ae + '。要求 EC，倒推应先列哪个比例式？',
        fields: [
          { type: 'choice', label: '先列 =', options: opts, ans: opts.indexOf(right) },
          { type: 'num', label: 'EC =', ans: ec }
        ],
        tip: '要求 EC，就把 EC 放进比例式的一端：由 △ADE∽△ABC 得 AD/AB = AE/AC，等价于 AD/DB = AE/EC。EC 要和 AE 在同一个比里且顺序一致：AE/EC = AD/DB，别写成 EC/AE。',
        explain: [
          'DE∥BC ⟹ △ADE∽△ABC ⟹ AD/AB = AE/AC。',
          '平行线分线段成比例：AD/DB = AE/EC = ' + a + '/' + b + '。',
          'AE = ' + ae + ' = ' + a + '×' + k + '，所以 EC = ' + b + '×' + k + ' = ' + ec + '。',
          '坑：列完比例式要代对对应边；解比例时交叉相乘别算错。'
        ],
        kp: ['相似三角形', '比例式', '倒推']
      };
    }
    if (mode === 1) {
      var t = pick(r, SIMSOLVE_PROJ), m = t[0], n = t[1];
      var right1 = '由 △ACD∽△CBD 列 CD/AD = BD/CD';
      var opts1 = shuffle(r, [right1, '直接在 Rt△ACD 里用勾股定理求 CD', '作 CD 的垂线再证全等', '条件不够，求不出']);
      return {
        id: 'drill.simsolve', kind: 'simsolve', title: '相似求边还是勾股·斜边上的高',
        prompt: 'Rt△ABC 中 ∠ACB = 90°，CD ⊥ AB 于 D，AD = ' + m + '，BD = ' + n + '。求 CD 的第一步应该？',
        fields: [
          { type: 'choice', label: '第一步 =', options: opts1, ans: opts1.indexOf(right1) },
          { type: 'num', label: 'CD =', ans: Math.sqrt(m * n) }
        ],
        tip: '求斜边上的高：用相似（射影定理）CD² = AD·BD。已知 AD、BD 时勾股定理不够用（AC、BC 都不知道），别硬套。',
        explain: [
          'CD⊥AB ⟹ ∠ADC = ∠CDB = 90°；∠ACD = ∠ABC ⟹ △ACD∽△CBD。',
          '对应边成比例：CD/AD = BD/CD ⟹ CD² = AD·BD = ' + m + '×' + n + ' = ' + (m * n) + '。',
          'CD = √' + (m * n) + ' = ' + Math.sqrt(m * n) + '。',
          '坑：此时勾股定理里有三个未知边，先用相似列比例式。'
        ],
        kp: ['相似三角形', '勾股定理', '射影定理']
      };
    }
    var p = pick(r, SIMSOLVE_PYTH), x = p[0], y = p[1];
    var right2 = '直接用勾股定理 AB² = AC² + BC²';
    var opts2 = shuffle(r, [right2, '先作斜边上的高，再证相似列比例式', '用勾股定理 AC² = AB² + BC²', '条件不够，求不出']);
    return {
      id: 'drill.simsolve', kind: 'simsolve', title: '相似求边还是勾股·辨析',
      prompt: 'Rt△ABC 中 ∠ACB = 90°，AC = ' + x + '，BC = ' + y + '。求 AB 的第一步应该？',
      fields: [
        { type: 'choice', label: '第一步 =', options: opts2, ans: opts2.indexOf(right2) },
        { type: 'num', label: 'AB =', ans: Math.sqrt(x * x + y * y) }
      ],
      tip: '已知两条直角边求斜边，直接用勾股定理；只有出现「斜边上的高 / 分段」或「平行线截边」这类等角结构时，才先证相似列比例式。',
      explain: [
        '∠C = 90°，AC 与 BC 是两条直角边，求斜边 AB 用勾股定理。',
        'AB = √(' + x + '² + ' + y + '²) = √' + (x * x + y * y) + ' = ' + Math.sqrt(x * x + y * y) + '。',
        '坑：别一看到直角三角形就先找相似；先看已知量和所求量之间有没有比例关系。'
      ],
      kp: ['勾股定理', '相似三角形', '方法辨析']
    };
  }

  /* ⑤ 相似判定 vs 全等判定对比（12.19 课堂重点）：
     条件只有「相等」与「成比例」之别；全等是相似比为 1 的特例。 */
  var SIMCONG_CASES = [
    { v: '相似（不全等）', b: 'AA：两角对应相等',
      bad: ['SSS：三边对应相等', 'SAS：两边及夹角对应相等', 'HL：斜边与直角边'],
      txt: function (a, b, k) { return '∠A = ∠A′，∠B = ∠B′，AB = ' + (a * k) + '，A′B′ = ' + (b * k) + '。'; } },
    { v: '相似（不全等）', b: 'SSS：三边对应成比例',
      bad: ['AA：两角对应相等', 'SSS：三边对应相等', 'SAS：两边及夹角对应相等'],
      txt: function (a, b) { return 'AB:A′B′ = BC:B′C′ = AC:A′C′ = ' + a + ':' + b + '。'; } },
    { v: '相似（不全等）', b: 'SAS：两边成比例且夹角相等',
      bad: ['AA：两角对应相等', 'SSS：三边对应相等', 'SSA：两边及其中一边的对角'],
      txt: function (a, b) { return 'AB/A′B′ = AC/A′C′ = ' + a + '/' + b + '，∠A = ∠A′。'; } },
    { v: '全等', b: 'SSS：三边对应相等',
      bad: ['AA：两角对应相等', 'SAS：两边成比例且夹角相等', 'HL：斜边与直角边'],
      txt: function (a, b, k) { return 'AB = A′B′ = ' + (b * k) + '，BC = B′C′ = ' + (a * k) + '，AC = A′C′ = ' + (b * k) + '。'; } },
    { v: '全等', b: 'SAS：两边及夹角对应相等',
      bad: ['AA：两角对应相等', 'SAS：两边成比例且夹角相等', 'SSA：两边及其中一边的对角'],
      txt: function (a, b, k) { return 'AB = A′B′ = ' + (a * k) + '，AC = A′C′ = ' + (b * k) + '，∠A = ∠A′。'; } },
    { v: '全等', b: 'ASA：两角及夹边对应相等',
      bad: ['AA：两角对应相等', 'SAS：两边成比例且夹角相等', 'SSS：三边对应相等'],
      txt: function (a, b, k) { return '∠A = ∠A′，∠B = ∠B′，AB = A′B′ = ' + (b * k) + '。'; } },
    { v: '全等', b: 'AAS：两角及其中一角的对边对应相等',
      bad: ['AA：两角对应相等', 'SAS：两边成比例且夹角相等', 'SSS：三边对应相等'],
      txt: function (a, b, k) { return '∠A = ∠A′，∠B = ∠B′，BC = B′C′ = ' + (b * k) + '（BC 是 ∠A 的对边）。'; } },
    { v: '全等', b: 'HL：斜边与一条直角边对应相等',
      bad: ['AA：两角对应相等', 'SAS：两边成比例且夹角相等', 'SSS：三边对应相等'],
      txt: function (a, b, k) { return '两个直角三角形，斜边 AB = A′B′ = ' + (b * k) + '，直角边 AC = A′C′ = ' + (a * k) + '。'; } },
    { v: '条件不足，不能判定', b: '两边成比例但夹角不等，SAS 不成立，不能据此判定相似或全等',
      bad: ['AA：两角对应相等', 'SAS：两边成比例且夹角相等', 'SSS：三边对应相等'],
      txt: function (a, b) { return 'AB/A′B′ = AC/A′C′ = ' + a + '/' + b + '，但 ∠A ≠ ∠A′。'; } }
  ];
  function genSimVsCong(r) {
    var c = pick(r, SIMCONG_CASES), t = pick(r, SIMRATIO), a = t[0], b = t[1], k = ri(r, 1, 3);
    var verdicts = shuffle(r, ['相似（不全等）', '全等', '条件不足，不能判定']);
    var bases = shuffle(r, [c.b].concat(c.bad));
    return {
      id: 'drill.simvscong', kind: 'simvscong', title: '相似判定 vs 全等判定·对比',
      prompt: '判断 △ABC 与 △A′B′C′ 的关系：' + c.txt(a, b, k) +
        '<br><span class="muted small">相似 vs 全等：边成比例 → 相似；边相等且满足全等条件 → 全等；只有两角相等时只能证相似。</span>',
      fields: [
        { type: 'choice', label: '结论 =', options: verdicts, ans: verdicts.indexOf(c.v) },
        { type: 'choice', label: '依据 =', options: bases, ans: bases.indexOf(c.b) }
      ],
      tip: '全等判定：SSS / SAS / ASA / AAS / HL（边要相等）；相似判定：AA / SSS / SAS（边成比例即可）。角相等只能证相似，证全等还要一组对应边相等。',
      explain: [
        '条件：' + c.txt(a, b, k),
        '对应判定：' + c.b + '，所以结论是「' + c.v + '」。',
        '坑：把「两边成比例 + 夹角相等」当成全等的 SAS；把「两角相等」当成全等——这两个都只能证相似。'
      ],
      kp: ['相似三角形', '全等三角形', '判定对比']
    };
  }

  /* =====================================================================
     2026-12-22 请假三天（12.20–12.22）学习内容补录 4 类基础题型：
       ① 圆中射影型相似（垂径+射影 / 切线-割线）—— 图形研究5 类型一、教材 31 章 Q11；
       ② 位似（两种画法 / 坐标位似 / 对应边）—— 教材 Q12；
       ③ 直角三角形内接矩形最大面积 —— 教材 Q13；
       ④ 正五边形对角线（黄金分割）—— 教材 Q14。
     教材 Q15 题干图片不完整，暂不录入；图形研究5 类型二/三与综合题探究 Q11/Q12
     属综合解答题，收进「请假三天补学-圆与相似.html」精讲。
     ===================================================================== */
  /* ① 射影型相似：PA·PB = PC²（a·b 为完全平方）；切线-割线：BD² = CD·(CD+2R) */
  var SIMPROJ_LEG = [[1, 4], [1, 9], [1, 16], [1, 25], [4, 9], [4, 16],
                     [4, 25], [9, 16], [9, 25], [2, 8], [2, 18], [3, 12],
                     [3, 27], [5, 20], [8, 18], [16, 25]];
  /* [CD, 直径 2R, 切线 BD]，满足 BD² = CD·(CD+2R) */
  var SIMPROJ_TAN = [[4, 5, 6], [2, 6, 4], [1, 8, 3], [4, 12, 8], [9, 16, 15],
                     [8, 10, 12], [16, 9, 20], [1, 3, 2], [1, 15, 4], [9, 7, 12],
                     [4, 21, 10], [16, 20, 24], [25, 11, 30]];
  function genSimProj(r) {
    var mode = ri(r, 0, 3);
    if (mode <= 1) {
      var t = pick(r, SIMPROJ_LEG), pa = t[0], pb = t[1], pc = Math.sqrt(pa * pb);
      if (mode === 0) {
        return {
          id: 'drill.simproj', kind: 'simproj', title: '圆中射影型相似·垂径与射影定理',
          prompt: 'AB 是 ⊙O 的直径，弦 CD ⊥ AB 于点 P。若 PA = ' + pa + '，PB = ' + pb + '，求 PC 的长。',
          fields: [{ type: 'num', label: 'PC =', ans: pc }],
          tip: 'AB 是直径 ⟹ ∠ACB = 90°；CD ⊥ AB ⟹ △APC ∽ △CPB（射影型相似），所以 PC² = PA·PB。也可由垂径定理 PC = PD 与相交弦定理 PA·PB = PC·PD 得到。',
          explain: ['直径所对圆周角为直角：∠ACB = 90°，CP 是斜边 AB 上的高。',
            '射影型相似：△APC ∽ △CPB ⟹ PC² = PA·PB = ' + pa + '×' + pb + ' = ' + (pa * pb) + '。',
            '所以 PC = √' + (pa * pb) + ' = ' + pc + '。',
            '坑：别写成 PC² = PA + PB，也别把 PC 与弦长 CD 混（CD = 2PC）。'],
          kp: ['相似三角形', '射影定理', '垂径定理']
        };
      }
      return {
        id: 'drill.simproj', kind: 'simproj', title: '圆中射影型相似·反求分段',
        prompt: 'AB 是 ⊙O 的直径，弦 CD ⊥ AB 于点 P。若 PC = ' + pc + '，PA = ' + pa + '，求 PB 的长。',
        fields: [{ type: 'num', label: 'PB =', ans: pb }],
        tip: '由射影型相似得 PC² = PA·PB；已知 PC 与 PA 时，PB = PC² ÷ PA。',
        explain: ['△APC ∽ △CPB ⟹ PC² = PA·PB。',
          'PB = PC² / PA = ' + (pc * pc) + ' ÷ ' + pa + ' = ' + pb + '。',
          '坑：别用勾股定理直接算——AC、BC 都不知道，先用相似列比例式。'],
        kp: ['相似三角形', '射影定理', '垂径定理']
      };
    }
    var c = pick(r, SIMPROJ_TAN), cd = c[0], dia = c[1], bd = c[2], rad = dia / 2;
    if (mode === 2) {
      return {
        id: 'drill.simproj', kind: 'simproj', title: '圆中射影型相似·切线与割线',
        prompt: '从 ⊙O 外一点 D 引切线 DB（B 为切点），割线 DCO 经过圆心 O，交 ⊙O 于 C、E 两点（C 在 D、E 之间，E 是 C 的对径点）。若 CD = ' + cd + '，⊙O 的半径为 ' + d(rad) + '，求切线 BD 的长。',
        fields: [{ type: 'num', label: 'BD =', ans: bd }],
        tip: '连 OB：切线 ⟹ OB ⊥ BD，Rt△OBD 中 OD = R + CD，由勾股得 BD² = (R+CD)² − R² = CD·(CD+2R)（切割线定理）。',
        explain: ['连半径 OB，BD 是切线 ⟹ ∠OBD = 90°；OD = OC + CD = ' + d(rad) + ' + ' + cd + ' = ' + d(rad + cd) + '。',
          '勾股：BD² = OD² − OB² = ' + d(rad + cd) + '² − ' + d(rad) + '² = CD·(CD + 2R) = ' + cd + '×' + (cd + dia) + ' = ' + (bd * bd) + '。',
          '所以 BD = ' + bd + '。（即切割线定理 BD² = DC·DE）',
          '坑：割线经过圆心时 DE = CD + 2R，别只乘 CD 或用 OD 当 DE。'],
        kp: ['相似三角形', '切割线定理', '切线性质']
      };
    }
    return {
      id: 'drill.simproj', kind: 'simproj', title: '圆中射影型相似·切线反求半径',
      prompt: '从 ⊙O 外一点 D 引切线 DB（B 为切点），割线 DCO 经过圆心 O，交 ⊙O 于 C、E 两点（E 是 C 的对径点）。若 CD = ' + cd + '，BD = ' + bd + '，求 ⊙O 的半径 R。',
      fields: [{ type: 'num', label: 'R =', ans: rad }],
      tip: '切割线定理 BD² = CD·DE，而 DE = CD + 2R，所以 R = (BD² ÷ CD − CD) ÷ 2。',
      explain: ['BD² = CD·DE ⟹ DE = ' + (bd * bd) + ' ÷ ' + cd + ' = ' + (cd + dia) + '。',
        'DE = CD + 2R ⟹ 2R = ' + (cd + dia) + ' − ' + cd + ' = ' + dia + '，所以 R = ' + d(rad) + '。',
        '坑：把 DE 当成半径或弦长；DE 是从圆外点 D 到远端交点 E 的整条割线。'],
      kp: ['相似三角形', '切割线定理', '切线性质']
    };
  }

  /* ② 位似：位似中心同侧/异侧两种画法；以原点为中心 (x,y)→(kx,ky)
     案例空间压到 <300，保证 3000 个 seed 的两套扫法都能饱和一致（POOLS == enumerateKind）。 */
  var SIMHOMO_K = [2, 3, 4, 5];
  var SIMHOMO_COORD = [[2, 3], [-2, 3], [3, -4], [-3, -2], [4, 6], [-4, 5], [5, -2], [-5, -6], [6, -3], [-6, 6]];
  var SIMHOMO_SCALE = [[1, 2], [1, 3], [1, 4], [2, 3], [3, 4], [2, 5]];
  var SIMHOMO_SIDE = [6, 12, 18, 24, 30, 36];
  /* 2026-12-22 教案第 10–11 课时补：面积比、概念辨析、坐标位似两解 */
  var SIMHOMO_RATIO = [[2, 3], [3, 4], [2, 5], [1, 2], [3, 5], [4, 5]];
  var SIMHOMO_CONCEPT = [
    { q: '两个图形相似，它们就一定是位似图形。', ans: '不对',
      why: '位似还要求「每组对应点的连线都过同一个点，且到该点的距离比相同」；相似图形不一定位似。' },
    { q: '两个图形位似，它们就一定相似。', ans: '对',
      why: '位似是特殊的相似：按同一比例放大或缩小（k<0 时再绕中心转 180°），形状不变。' },
    { q: '位似图形的每组对应点连线都经过同一个点。', ans: '对',
      why: '这个公共点就是位似中心，是位似与一般相似最本质的区别。' },
    { q: '位似图形的面积比等于相似比。', ans: '不对',
      why: '面积比等于相似比的平方，不是相似比本身。' }
  ];
  var SIMHOMO_TWO_N = [2, 3, 4];
  var SIMHOMO_TWO_PT = [[-12, 6], [-6, 12], [12, -6], [-24, -12], [6, -18]];
  function genSimHomothety(r) {
    var mode = ri(r, 0, 5);
    if (mode === 0) {
      var n = pick(r, SIMHOMO_K), oa = ri(r, 2, 12) * n;
      var ways = shuffle(r, ['1 种', '2 种', '3 种', '4 种']);
      return {
        id: 'drill.simhomothety', kind: 'simhomothety', title: '位似·两种画法与位似比',
        prompt: '以点 O 为位似中心，在方格纸中画四边形 A′B′C′D′，使它与四边形 ABCD 的相似比为 1:' + n + '（新图:原图 = 1:' + n + '）。若 OA = ' + oa + '，求画法种数与 OA′ 的长。',
        fields: [
          { type: 'choice', label: '画法种数 =', options: ways, ans: ways.indexOf('2 种') },
          { type: 'num', label: 'OA′ =', ans: oa / n }
        ],
        tip: '位似图形可在位似中心同侧（位似比 k = +1/' + n + '）或异侧（k = −1/' + n + '），所以有 2 种画法；对应点满足 OA′ = |k|·OA。',
        explain: ['同侧：A′ 在线段 OA 上，OA′ = OA/' + n + ' = ' + (oa / n) + '。',
          '异侧：A′ 在 AO 的反向延长线上，OA′ 仍为 ' + (oa / n) + '。',
          '所以共 2 种画法，OA′ = ' + (oa / n) + '。',
          '坑：相似比 1:' + n + ' 是新图:原图，别乘反；也别漏掉异侧那一种画法。'],
        kp: ['位似', '位似中心', '相似比']
      };
    }
    if (mode === 1) {
      var k = pick(r, [2, -2, 1, -1, 0.5, -0.5]);
      var pt = pick(r, SIMHOMO_COORD), x = pt[0], y = pt[1];
      return {
        id: 'drill.simhomothety', kind: 'simhomothety', title: '位似·以原点为中心的坐标变换',
        prompt: '以原点 O 为位似中心，位似比 k = ' + d(k) + '（k > 0 同侧，k < 0 异侧），点 P 的坐标为 (' + x + ', ' + y + ')。求它的对应点 P′ 的坐标。',
        fields: [
          { type: 'num', label: 'P′ 的横坐标 =', ans: k * x },
          { type: 'num', label: 'P′ 的纵坐标 =', ans: k * y }
        ],
        tip: '以原点为位似中心、位似比为 k 时，对应点坐标直接乘 k：(x, y) → (kx, ky)。k < 0 表示位于位似中心另一侧。',
        explain: ['x′ = k·x = ' + d(k) + '×(' + x + ') = ' + d(k * x) + '。',
          'y′ = k·y = ' + d(k) + '×(' + y + ') = ' + d(k * y) + '。',
          '所以 P′(' + d(k * x) + ', ' + d(k * y) + ')。',
          '坑：k 为负时两个坐标都要变号，不是只变横坐标；也别把 |k| 当成 k 漏掉负号。'],
        kp: ['位似', '坐标变换', '相似比']
      };
    }
    if (mode === 3) {
      var rr = pick(r, SIMHOMO_RATIO), m3 = rr[0], n3 = rr[1];
      var area = (m3 * m3) / (n3 * n3);
      return {
        id: 'drill.simhomothety', kind: 'simhomothety', title: '位似·面积比等于相似比的平方',
        prompt: '四边形 ABCD 与 A′B′C′D′ 以点 O 为位似中心，若 OA : OA′ = ' + m3 + ' : ' + n3 +
          '，求面积比 S(ABCD) : S(A′B′C′D′)（写分数如 4/9）。',
        fields: [{ type: 'num', label: '面积比 =', ans: area }],
        tip: '位似图形必相似，相似比 = OA : OA′ = ' + m3 + ' : ' + n3 + '，所以面积比 = 相似比的平方 = (' + m3 + '/' + n3 + ')²。',
        explain: ['位似中心到对应点的距离比就是相似比：OA : OA′ = ' + m3 + ' : ' + n3 + '。',
          '面积比 = (相似比)² = (' + m3 + '/' + n3 + ')² = ' + (m3 * m3) + '/' + (n3 * n3) + ' = ' + frac(area) + '。',
          '坑：位似图形的「面积比」要平方，别直接写 ' + m3 + '/' + n3 + '；也要看清问的是原图:新图还是新图:原图。'],
        kp: ['位似', '面积比', '相似比的平方']
      };
    }
    if (mode === 4) {
      var cp = pick(r, SIMHOMO_CONCEPT), opts = shuffle(r, ['对', '不对']);
      return {
        id: 'drill.simhomothety', kind: 'simhomothety', title: '位似·概念辨析（相似 ≠ 位似）',
        prompt: '判断这句话对不对：「' + cp.q + '」',
        fields: [{ type: 'choice', label: '判断 =', options: opts, ans: opts.indexOf(cp.ans) }],
        tip: '位似 = 相似 + 对应点连线共点（位似中心）+ 到中心的距离比相等。相似图形不一定位似，位似图形一定相似。',
        explain: ['答案：' + cp.ans + '。', cp.why,
          '坑：别把「相似」和「位似」画等号；也别把面积比当成相似比。'],
        kp: ['位似', '概念辨析', '位似中心']
      };
    }
    if (mode === 5) {
      var tn = pick(r, SIMHOMO_TWO_N), tp = pick(r, SIMHOMO_TWO_PT), tx = tp[0], ty = tp[1];
      var p1 = '(' + frac(tx / tn) + ', ' + frac(ty / tn) + ')';
      var p2 = '(' + frac(-tx / tn) + ', ' + frac(-ty / tn) + ')';
      var good = p1 + ' 或 ' + p2;
      var badA = '(' + frac(-tx / tn) + ', ' + frac(ty / tn) + ') 或 (' + frac(tx / tn) + ', ' + frac(-ty / tn) + ')';
      var twoOpts = shuffle(r, [good, badA, '只有 ' + p1, '只有 ' + p2]);
      return {
        id: 'drill.simhomothety', kind: 'simhomothety', title: '位似·坐标两解（未限同侧异侧）',
        prompt: '点 P 的坐标为 (' + d(tx) + ', ' + d(ty) + ')，以原点 O 为位似中心，按位似比 1:' + tn +
          ' 把图形缩小（题目未限定同侧还是异侧）。求点 P 的对应点 P′ 的所有可能坐标。',
        fields: [{ type: 'choice', label: 'P′ =', options: twoOpts, ans: twoOpts.indexOf(good) }],
        tip: '以原点为中心、位似比 1:' + tn + ' 时，同侧取 k = +1/' + tn + '、异侧取 k = −1/' + tn +
          '，两个坐标要同时乘 k；题目没限定时两个答案都要写。',
        explain: ['同侧（k = +1/' + tn + '）：P₁ = (' + frac(tx / tn) + ', ' + frac(ty / tn) + ')。',
          '异侧（k = −1/' + tn + '）：P₂ = (' + frac(-tx / tn) + ', ' + frac(-ty / tn) + ')。',
          '所以 P′ = ' + good + '；若题目额外限定「在第几象限」才只取其中一个。',
          '坑：k 为负时横、纵坐标都变号，不能只改一个；漏掉异侧会少一组解。'],
        kp: ['位似', '坐标变换', '分类讨论']
      };
    }
    var sc = pick(r, SIMHOMO_SCALE), m = sc[0], n2 = sc[1], side = pick(r, SIMHOMO_SIDE) * n2;
    return {
      id: 'drill.simhomothety', kind: 'simhomothety', title: '位似·对应边长与相似比',
      prompt: '两个图形以点 O 为位似中心，相似比（新图:原图）= ' + m + ':' + n2 + '。原图中线段 AB = ' + side + '，求新图中对应线段 A′B′ 的长。',
      fields: [{ type: 'num', label: 'A′B′ =', ans: side * m / n2 }],
      tip: '位似是特殊的相似：对应线段之比等于相似比（新:原）；位似图形对应边互相平行（或共线）。',
      explain: ['相似比 = 新:原 = ' + m + ':' + n2 + '。',
        'A′B′ = AB × ' + m + '/' + n2 + ' = ' + side + '×' + m + '/' + n2 + ' = ' + frac(side * m / n2) + '。',
        '坑：位似比的方向别写反（新:原 还是 原:新）。'],
      kp: ['位似', '相似比', '对应线段']
    };
  }

  /* ③ 直角三角形内接矩形最大面积（一边在斜边上）：S_max = c·h/4 = ab/4 */
  var SIMRECT_LEGS = [[30, 40], [60, 80], [90, 120], [15, 20], [9, 12], [12, 16], [18, 24], [7, 24], [5, 12]];
  /* 角卡直角顶点的摆法：a/b 分母都 ≤12，frac 能写精确分数 */
  var SIMRECT_CORNER = [[30, 40], [15, 20], [9, 12], [18, 24], [12, 18], [9, 15], [8, 10], [5, 12], [16, 20], [10, 15]];
  function genSimRectMax(r) {
    /* 2026-12-22 教案第 9 课时例 2：矩形一个角卡在直角顶点 C，与「一边贴斜边」对照 */
    if (r() < 0.34) {
      var tc = pick(r, SIMRECT_CORNER), a = tc[0], b = tc[1];
      var pn = '−' + frac(a / b) + 'x + ' + a, xMax = b / 2, sMax = a * b / 4;
      if (r() < 0.5) {
        return {
          id: 'drill.simrectmax', kind: 'simrectmax', title: '直角三角形内接矩形·角卡直角顶点（最大面积）',
          prompt: 'Rt△ABC 中 ∠C = 90°，AC = ' + a + ' cm，BC = ' + b + ' cm。矩形 PMCN 的一个角卡在直角顶点 C（M 在 AC 上、N 在 BC 上、P 在 AB 上），设 CN = x cm。当矩形面积最大时，求它的最大面积（cm²）。',
          fields: [{ type: 'num', label: '最大面积 =', ans: sMax }],
          tip: 'MP∥BC 且 MP = CN = x ⟹ △AMP∽△ACB，AM = AC·x/BC = ' + frac(a / b) + 'x，PN = MC = AC − AM = ' + pn + '；S = x·PN 在 x = BC/2 = ' + frac(xMax) + ' 时最大，S_max = ab/4。',
          explain: ['矩形 PMCN 中 MP∥BC、MP = CN = x，所以 △AMP∽△ACB。',
            'AM / ' + a + ' = MP / ' + b + ' = x / ' + b + ' ⟹ AM = ' + frac(a / b) + 'x，PN = MC = ' + a + ' − ' + frac(a / b) + 'x = ' + pn + '。',
            'S = x·PN = −' + frac(a / b) + 'x² + ' + a + 'x = −' + frac(a / b) + '(x − ' + frac(xMax) + ')² + ' + frac(sMax) + '。',
            '所以当 CN = ' + frac(xMax) + ' cm 时，最大面积 = ' + frac(sMax) + ' cm²（此时 PN = ' + frac(a / 2) + ' cm）。',
            '坑：这题是「角卡在直角顶点 C」，和「一边贴在斜边上」摆法不同，先看清 P、M、N 分别在哪条边上；两种摆法最大面积恰好都是 ab/4，但推导过程不同。'],
          kp: ['相似三角形', '二次函数最值', '面积最值']
        };
      }
      return {
        id: 'drill.simrectmax', kind: 'simrectmax', title: '直角三角形内接矩形·角卡直角顶点（取最值尺寸）',
        prompt: 'Rt△ABC 中 ∠C = 90°，AC = ' + a + ' cm，BC = ' + b + ' cm。矩形 PMCN 的一个角卡在直角顶点 C（M 在 AC 上、N 在 BC 上、P 在 AB 上），设 CN = x cm。当矩形面积最大时，求 x 的值（cm）。',
        fields: [{ type: 'num', label: 'CN =', ans: xMax }],
        tip: '由 △AMP∽△ACB 得 PN = ' + a + ' − ' + frac(a / b) + 'x，S = x·PN 的对称轴是 x = BC/2 = ' + frac(xMax) + '。',
        explain: ['MP∥BC、MP = CN = x ⟹ △AMP∽△ACB ⟹ AM = ' + frac(a / b) + 'x，PN = MC = ' + pn + '。',
          'S(x) = x(' + pn + ') = −' + frac(a / b) + 'x² + ' + a + 'x，对称轴 x = ' + a + ' ÷ (2×' + frac(a / b) + ') = ' + frac(xMax) + '。',
          '所以 CN = ' + frac(xMax) + ' cm 时矩形面积最大（最大面积 = ' + frac(sMax) + ' cm²）。',
          '坑：x = ' + frac(xMax) + ' 是 BC 的一半，不是 AC 的一半；别与「一边贴斜边」时「高 = 斜边高的一半」混了。'],
        kp: ['相似三角形', '二次函数最值', '面积最值']
      };
    }
    var t = pick(r, SIMRECT_LEGS), a = t[0], b = t[1];
    var c = Math.sqrt(a * a + b * b), h = a * b / c;
    if (r() < 0.5) {
      return {
        id: 'drill.simrectmax', kind: 'simrectmax', title: '直角三角形内接矩形·最大面积',
        prompt: '△ABC 是直角三角形木板，两条直角边 AC = ' + a + ' cm，BC = ' + b + ' cm。在木板上裁矩形 EFGH，使边 EF 在斜边 AB 上，G、H 分别在 BC、AC 上。求能裁出的矩形的最大面积（cm²）。',
        fields: [{ type: 'num', label: '最大面积 =', ans: a * b / 4 }],
        tip: '斜边上的高 h = ab/c；设矩形高 x，由 △CHG ∽ △CAB 得 HG = c(h−x)/h，S = x·HG = (c/h)·x(h−x)，x = h/2 时最大，S_max = ch/4 = ab/4。',
        explain: ['斜边 AB = √(' + a + '² + ' + b + '²) = ' + c + '，斜边上的高 h = ab/c = ' + d(h) + '。',
          '设矩形的高为 x，HG∥AB ⟹ △CHG ∽ △CAB，HG = c·(h−x)/h。',
          'S = x·HG = (c/h)·x(h−x) = −(c/h)(x − h/2)² + ch/4，当 x = h/2 = ' + d(h / 2) + ' 时最大。',
          'S_max = c·h/4 = ab/4 = ' + a + '×' + b + '/4 = ' + frac(a * b / 4) + ' cm²。',
          '坑：矩形一边在斜边上，最值不是把矩形贴直角顶点；先由相似把上边 HG 用 x 表示。'],
        kp: ['相似三角形', '二次函数最值', '面积最值']
      };
    }
    return {
      id: 'drill.simrectmax', kind: 'simrectmax', title: '直角三角形内接矩形·取最值时的尺寸',
      prompt: 'Rt△ABC 中 AC = ' + a + ' cm，BC = ' + b + ' cm。矩形 EFGH 的边 EF 在斜边 AB 上，G、H 分别在 BC、AC 上。当矩形面积最大时，求它的高（即 EF 与 HG 之间的距离，cm）。',
      fields: [{ type: 'num', label: '矩形的高 =', ans: h / 2 }],
      tip: 'S = (c/h)·x(h−x) 在 x = h/2 时最大，即矩形的高等于斜边高的一半，上边 HG 恰好等于斜边的一半 c/2。',
      explain: ['斜边 AB = ' + c + '，斜边高 h = ab/c = ' + a + '×' + b + '/' + c + ' = ' + d(h) + '。',
        'S = (c/h)·x(h−x)，对称轴 x = h/2，所以最大面积时矩形高 x = ' + d(h) + '/2 = ' + d(h / 2) + ' cm。',
        '此时 HG = c/2 = ' + d(c / 2) + ' cm，面积 = ' + d(c / 2) + '×' + d(h / 2) + ' = ' + frac(a * b / 4) + ' cm²。',
        '坑：别把「高的一半」算成「斜边的一半」。'],
      kp: ['相似三角形', '二次函数最值', '面积最值']
    };
  }

  /* ④ 正五边形对角线（黄金分割）：d² − a·d = a²，d = a(1+√5)/2 */
  function genPentaDiag(r) {
    var a = ri(r, 1, 8);
    var exact = a === 1 ? '(1+√5)/2' : a + '(1+√5)/2';
    var opts = shuffle(r, [exact,
      a === 1 ? '(√5−1)/2' : a + '(√5−1)/2',
      a === 1 ? '(3+√5)/2' : a + '(3+√5)/2',
      frac(1.5 * a),
      a === 1 ? '√5' : a + '√5',
      a === 1 ? '(1+√5)/3' : a + '(1+√5)/3']);
    return {
      id: 'drill.pentadiag', kind: 'pentadiag', title: '正五边形对角线·黄金分割',
      prompt: '正五边形 ABCDE 的边长为 ' + a + '（内角 108°），求它的一条对角线的长，并写出对角线长 d 满足的式子 d² − ' + a + 'd 的值。',
      fields: [
        { type: 'choice', label: '对角线长 =', options: opts, ans: opts.indexOf(exact) },
        { type: 'num', label: 'd² − ' + a + 'd =', ans: a * a }
      ],
      tip: '正五边形内接于圆，各条对角线所对圆心角都是 144°，故对角线相等。连 AC、BD 交于 P，由角度得 △ABP ∽ △CAB（或托勒密定理）得黄金方程 d² = a·d + a²，所以 d = a(1+√5)/2。',
      explain: ['正五边形每个内角 108°，等腰△ABC 中 ∠BAC = ∠BCA = 36°；同理 ∠ABD = 36°。',
        '设对角线 d，由相似（或托勒密定理 AC·BD = AB·CD + BC·AD）得 d² = a² + a·d。',
        '解方程 d² − a·d − a² = 0，取正根 d = a(1+√5)/2 ≈ ' + d(Math.round(1.61803398875 * a * 100) / 100) + '，所以 d² − ' + a + 'd = ' + (a * a) + '。',
        '坑：把黄金比 (1+√5)/2 与它的倒数 (√5−1)/2 搞混；对角线比边长长，必大于 ' + a + '。'],
      kp: ['正多边形', '相似三角形', '黄金分割']
    };
  }

  /* ⑤ 相似三角形应用·测量（教案第 8–9 课时）：影长测高 / 影落墙 / 测河宽 / 镜子测高 / 标杆测高
     案例空间压到 <100，保证 3000 个 seed 的两套扫法都能饱和一致（POOLS == enumerateKind）。 */
  var SIMAPP_ROD = [[1.2, 0.8], [1.5, 0.9], [1, 1.2], [2, 1.6]];    /* [标杆高, 标杆影长] */
  var SIMAPP_SHADOW = [3, 4.5, 6, 7.2];                             /* 物影长 */
  var SIMAPP_WALL = [[1.8, 0.8], [2.4, 1.1], [3.6, 1.5], [9.6, 2]];/* [地面影, 墙上影] */
  var SIMAPP_RIVER = [[20, 45, 60], [30, 40, 100], [45, 60, 90], [60, 45, 90], [15, 30, 60]]; /* [QS, QR, ST] */
  var SIMAPP_MIRROR = [[1.5, 1, 12], [1.6, 1.2, 15], [1.6, 2, 18]];/* [眼高, 人到镜, 楼到镜] */
  var SIMAPP_POLE = [[1.5, 1, 2, 12], [1.6, 1.2, 3, 15], [1.6, 0.8, 2, 10]]; /* [眼高, 杆高出眼高, 人到杆, 杆到树] */
  function genSimApp(r) {
    var mode = ri(r, 0, 4);
    if (mode === 0) {
      var rod = pick(r, SIMAPP_ROD), h = rod[0], s = rod[1], S = pick(r, SIMAPP_SHADOW);
      var H = Math.round(h * S / s * 1000) / 1000;
      return {
        id: 'drill.simapp', kind: 'simapp', title: '相似应用·影长测高',
        prompt: '同一时刻，竖直立一根长 ' + d(h) + ' m 的标杆，量得它的影长为 ' + d(s) + ' m；同时量得一根旗杆的影长为 ' + d(S) + ' m。求旗杆的高度（m）。',
        fields: [{ type: 'num', label: '旗杆高 =', ans: H }],
        tip: '同一时刻太阳光平行，标杆与旗杆都垂直地面 → 两个直角三角形相似：物高 : 影长 = 物高 : 影长。',
        explain: ['设旗杆高为 H。太阳光平行且两杆都垂直地面，所以 △DEF∽△ABC。',
          '列比例：H / ' + d(S) + ' = ' + d(h) + ' / ' + d(s) + '（物高配物高，影长配影长）。',
          'H = ' + d(h) + ' × ' + d(S) + ' ÷ ' + d(s) + ' = ' + d(H) + ' m。',
          '坑：影长必须是同一时刻测的；别把标杆影长和旗杆高配成一组。'],
        kp: ['相似三角形应用', '影长测高']
      };
    }
    if (mode === 1) {
      var rod2 = pick(r, SIMAPP_ROD), h2 = rod2[0], s2 = rod2[1], wl = pick(r, SIMAPP_WALL);
      var S2 = wl[0], w2 = wl[1], AE = Math.round(h2 * S2 / s2 * 1000) / 1000;
      var H2 = Math.round((AE + w2) * 1000) / 1000;
      return {
        id: 'drill.simapp', kind: 'simapp', title: '相似应用·影子落在墙上',
        prompt: '同一时刻，' + d(h2) + ' m 高的标杆影长为 ' + d(s2) + ' m。另一根旗杆的影子一部分在地面上、另一部分落在墙上：地面影长 ' + d(S2) + ' m，墙上影长 ' + d(w2) + ' m。求旗杆的高度（m）。',
        fields: [{ type: 'num', label: '旗杆高 =', ans: H2 }],
        tip: '过墙上影子顶端作水平线（平行于地面），把旗杆拆成「地面影 AE」+「墙上影 w」：AE 与标杆按物高:影长成正比例，墙上那段是竖直高度，直接加回。',
        explain: ['过墙上影顶作水平线，旗杆下段与墙组成矩形，所以墙上影长 ' + d(w2) + ' m 就是旗杆高度的一部分。',
          '地面影 ' + d(S2) + ' m 对应的上段高 AE 满足 AE / ' + d(S2) + ' = ' + d(h2) + ' / ' + d(s2) + '，AE = ' + d(AE) + ' m。',
          '所以旗杆高 = AE + 墙上影长 = ' + d(AE) + ' + ' + d(w2) + ' = ' + d(H2) + ' m。',
          '坑：别把墙上影长再除以标杆影长，也别丢掉墙上那段。'],
        kp: ['相似三角形应用', '影落墙']
      };
    }
    if (mode === 2) {
      var rv = pick(r, SIMAPP_RIVER), qs = rv[0], qr = rv[1], st = rv[2];
      var pq = qs * qr / (st - qr);
      return {
        id: 'drill.simapp', kind: 'simapp', title: '相似应用·测河宽',
        prompt: '为测河宽 PQ，在河对岸取点 P，在近岸取 Q、S 使 P、Q、S 共线且 PS ⊥ 河岸；过 S 作 ST ⊥ PS，过 Q 作 QR ⊥ PS，且 P、R、T 共线。量得 QS = ' + qs + ' m，QR = ' + qr + ' m，ST = ' + st + ' m。求河宽 PQ（m）。',
        fields: [{ type: 'num', label: 'PQ =', ans: pq }],
        tip: '∠PQR = ∠PST = 90°，∠P 是公共角 → △PQR∽△PST；注意大三角的底边是 PS = PQ + QS，不是 QS。',
        explain: ['由两个直角与公共角 ∠P 得 △PQR ∽ △PST。',
          '对应边成比例：PQ / PS = QR / ST。设 PQ = x，则 PS = x + ' + qs + '。',
          'x / (x + ' + qs + ') = ' + qr + ' / ' + st + ' ⟹ ' + st + 'x = ' + qr + 'x + ' + (qr * qs) + ' ⟹ x = ' + d(pq) + ' m。',
          '坑：分母是整条 PS = PQ + QS，别只写 QS；本质就是 A 型相似（小三角套大三角）。'],
        kp: ['相似三角形应用', '测河宽', 'A型相似']
      };
    }
    if (mode === 3) {
      var mi = pick(r, SIMAPP_MIRROR), eye = mi[0], d1 = mi[1], d2 = mi[2];
      var bh = Math.round(eye * d2 / d1 * 1000) / 1000;
      return {
        id: 'drill.simapp', kind: 'simapp', title: '相似应用·镜子测高',
        prompt: '把一面小镜子平放在水平地面上，人后退到离镜子 ' + d(d1) + ' m 处，眼睛离地 ' + d(eye) + ' m，恰好在镜中看到楼顶；量得楼到镜子的距离是 ' + d(d2) + ' m。求楼高（m）。',
        fields: [{ type: 'num', label: '楼高 =', ans: bh }],
        tip: '光的反射角等于入射角，加上人和楼都垂直地面 → 两个直角三角形相似：眼高 : 人到镜 = 楼高 : 楼到镜。',
        explain: ['反射角 = 入射角，且人与楼都垂直地面，所以「人眼—镜—脚」与「楼顶—镜—楼底」两个直角三角形相似。',
          '列比例：楼高 / ' + d(d2) + ' = ' + d(eye) + ' / ' + d(d1) + '。',
          '楼高 = ' + d(eye) + ' × ' + d(d2) + ' ÷ ' + d(d1) + ' = ' + d(bh) + ' m。',
          '坑：人到镜、楼到镜都是水平距离；别把「人后退的距离」当成「人到楼的距离」。'],
        kp: ['相似三角形应用', '镜子测高']
      };
    }
    var po = pick(r, SIMAPP_POLE), eye2 = po[0], above = po[1], p1 = po[2], p2 = po[3];
    var th = Math.round((eye2 + above * (p1 + p2) / p1) * 1000) / 1000;
    return {
      id: 'drill.simapp', kind: 'simapp', title: '相似应用·标杆测高（眼睛水平线）',
      prompt: '人眼离地 ' + d(eye2) + ' m，竖直立一根标杆，标杆高出眼睛水平线的部分为 ' + d(above) + ' m；人眼到标杆的水平距离为 ' + d(p1) + ' m，标杆到前方树的距离为 ' + d(p2) + ' m，且眼睛、标杆顶、树顶在同一直线上。求树高（m）。',
      fields: [{ type: 'num', label: '树高 =', ans: th }],
      tip: '只取「眼睛水平线以上」的两段列相似：树高出眼高的部分 / 标杆高出眼高的部分 = (人到杆 + 杆到树) / 人到杆；最后加回眼高。',
      explain: ['过眼睛作水平线，得到两个相似直角三角形，水平距离分别是 ' + d(p1) + ' m 与 ' + d(p1 + p2) + ' m。',
        '树高出眼高的部分 = ' + d(above) + ' × (' + d(p1) + ' + ' + d(p2) + ') ÷ ' + d(p1) + ' = ' + d(above * (p1 + p2) / p1) + ' m。',
        '所以树高 = 眼高 ' + d(eye2) + ' + ' + d(above * (p1 + p2) / p1) + ' = ' + d(th) + ' m。',
        '坑：相似比只能用「眼睛水平线以上」的高，别把眼高也算进比例，最后别忘加回眼高。'],
      kp: ['相似三角形应用', '标杆测高']
    };
  }

  /* =====================================================================
     2026-12-24 按第 17 周数学周练卷（2026.12.23）补 12 类基础题型。
     只按卷面知识点补，不依赖学生作答；全部为固定离散参数空间，POOLS/SKELS 由
     check-training.mjs pools 实测回填。
     ===================================================================== */

  /* 根的定义 + 整体代换：m 是 x² − px + q = 0 的根 ⇒ m² = pm − q，
     所以 A·m² − A·p·m + C = −A·q + C，不必解出无理根。 */
  function genRootValue(r) {
    var p = ri(r, 2, 5), q = ri(r, 1, 4), A = ri(r, 1, 3), C = pick(r, [-6, -4, 0, 2, 4, 6]);
    var expr = (A === 1 ? '' : A) + 'm² − ' + (A * p) + 'm ' + (C >= 0 ? '+ ' + C : '− ' + (-C));
    return {
      id: 'drill.rootvalue', kind: 'rootvalue', title: '根的定义·整体代换求值',
      prompt: '已知 m 是一元二次方程 x² − ' + p + 'x + ' + q + ' = 0 的一个根，则代数式 ' + expr + ' 的值为 。',
      fields: [{ type: 'num', label: '值 =', ans: C - A * q }],
      tip: '别硬解无理根：由「m 是根」得 m² − ' + p + 'm + ' + q + ' = 0，即 m² = ' + p + 'm − ' + q + '，再整体代入。',
      explain: ['m 是 x² − ' + p + 'x + ' + q + ' = 0 的根，所以 m² − ' + p + 'm = −' + q + '。',
        expr + ' = ' + (A === 1 ? '' : A) + '(m² − ' + p + 'm) ' + (C >= 0 ? '+ ' + C : '− ' + (-C)) +
        ' = ' + A + '× (−' + q + ') ' + (C >= 0 ? '+ ' + C : '− ' + (-C)) + ' = ' + d(C - A * q) + '。',
        '坑：把 m 当成一个具体数去解根（本题根往往带根号），或者只代一次方忘了降次。'],
      kp: ['一元二次方程', '根的定义', '整体代换']
    };
  }

  /* 增长率·两期总额：去年 a，今明两年「总额」S ⇒ a(1+x) + a(1+x)² = S，
     与「第 2 年达到 S ⇒ a(1+x)² = S」区分，且 x 是小数不是 x%。 */
  function genGrowthSum(r) {
    var a = pick(r, [1, 2, 3, 4, 5]), g = pick(r, [0.5, 1, 1.5]);
    var S = a * (1 + g) + a * (1 + g) * (1 + g);
    var Ss = String(S);
    return {
      id: 'drill.growthsum', kind: 'growthsum', title: '增长率·两期总额列式',
      prompt: '某校去年对实验器材的投资为 ' + a + ' 万元，预计今明两年的投资总额为 ' + Ss + ' 万元。若设今明两年在实验器材投资的年平均增长率是 x，则所列方程正确的是（　）',
      fields: [{ type: 'choice', label: '', ans: 0, options: [
        a + '(1+x) + ' + a + '(1+x)² = ' + Ss,
        a + '(1+x)² = ' + Ss,
        a + '(1+x%) + ' + a + '(1+x%)² = ' + Ss,
        a + '(1+2x) = ' + Ss
      ] }],
      tip: '「今明两年总额」= 今年 + 明年，两项相加；设增长率 x 时直接写 1 + x，不再写 x%。',
      explain: ['设年平均增长率为 x（x 是小数，不是百分数数字）：今年投资 ' + a + '(1+x)，明年投资 ' + a + '(1+x)²。',
        '两年投资「总额」= ' + a + '(1+x) + ' + a + '(1+x)² = ' + Ss + '。',
        '坑：只写明年那一项 a(1+x)² = S（那是「明年达到」不是「两年合计」）；把 x 写成 x%；把两期当成 a(1+2x)。'],
      kp: ['一元二次方程', '实际问题（增长率）']
    };
  }

  /* 单/双循环比赛：每两队赛 k 次（k = 1 或 2），总场次 = k·n(n−1)/2。 */
  function genDoubleLoop(r) {
    var dual = r() < 0.5, n = ri(r, 5, 15);
    var N = dual ? n * (n - 1) : n * (n - 1) / 2;
    return {
      id: 'drill.doubleloop', kind: 'doubleloop', title: '单/双循环比赛场次',
      prompt: '参加一次足球联赛的每两个球队之间都进行' + (dual ? '两．次．' : '一．次．') + '比赛，共赛了 ' + N + ' 场，共有多少队参加比赛？',
      fields: [{ type: 'num', label: '参赛队数 =', ans: n }],
      tip: 'n 个队两两配对共 n(n−1)/2 对；每对赛两次就再乘 2，得 n(n−1) 场。负根舍去。',
      explain: ['设共有 n 队。每队与其余 ' + 'n − 1 队各赛 ' + (dual ? '2' : '1') + ' 场，',
        '总场次 = ' + (dual ? 'n(n − 1) = ' : 'n(n − 1)/2 = ') + N + '，即 ' +
        (dual ? 'n² − n − ' + N + ' = 0' : 'n² − n − ' + (2 * N) + ' = 0') + '。',
        '解得 n = ' + n + ' 或负数（舍去），所以共有 ' + n + ' 队。',
        '坑：双循环别再除以 2；单循环别漏除以 2。'],
      kp: ['一元二次方程', '实际问题（循环比赛）']
    };
  }

  /* 二次函数三点函数值比较：开口方向与「离对称轴的距离」决定大小。 */
  var QUADCMP_OFF = [[-2, 0, 2], [-4, -2, 1], [-3, 1, 3], [-1, 2, 4]];
  var QUADCMP_REL = [
    'y₁ < y₂ < y₃', 'y₁ < y₃ < y₂', 'y₂ < y₁ < y₃', 'y₂ < y₃ < y₁', 'y₃ < y₁ < y₂', 'y₃ < y₂ < y₁',
    'y₁ = y₂ < y₃', 'y₁ = y₃ < y₂', 'y₂ = y₃ < y₁', 'y₃ < y₁ = y₂', 'y₂ < y₁ = y₃', 'y₁ < y₂ = y₃',
    'y₁ > y₂ > y₃', 'y₁ > y₃ > y₂', 'y₂ > y₁ > y₃', 'y₂ > y₃ > y₁', 'y₃ > y₁ > y₂', 'y₃ > y₂ > y₁',
    'y₁ = y₂ > y₃', 'y₁ = y₃ > y₂', 'y₂ = y₃ > y₁', 'y₃ > y₁ = y₂', 'y₂ > y₁ = y₃', 'y₁ > y₂ = y₃',
    'y₁ = y₂ = y₃'
  ];
  function genQuadCompare(r) {
    var a = pick(r, [-1, 1, -2]), h = ri(r, 0, 4), k = ri(r, -1, 2);
    var off = pick(r, QUADCMP_OFF);
    var xs = [h + off[0], h + off[1], h + off[2]];
    var ys = xs.map(function (x) { return a * (x - h) * (x - h) + k; });
    var right = 'y₁ < y₂ < y₃', IDX = { '₁': 0, '₂': 1, '₃': 2 };
    for (var i = 0; i < QUADCMP_REL.length; i++) {
      /* 形式：yA op1 yB op2 yC（含 y₁ = y₃ < y₂ 这类「点不按 1,2,3 顺序」的写法） */
      var parts = QUADCMP_REL[i].split(' ');
      var A = IDX[parts[0][1]], B = IDX[parts[2][1]], C = IDX[parts[4][1]];
      var o1 = parts[1], o2 = parts[3];
      var ok1 = o1 === '<' ? ys[A] < ys[B] : (o1 === '>' ? ys[A] > ys[B] : ys[A] === ys[B]);
      var ok2 = o2 === '<' ? ys[B] < ys[C] : (o2 === '>' ? ys[B] > ys[C] : ys[B] === ys[C]);
      if (ok1 && ok2) { right = QUADCMP_REL[i]; break; }
    }
    var opts = [right], pool = QUADCMP_REL.filter(function (x) { return x !== right; });
    while (opts.length < 4 && pool.length) {
      var t = pick(r, pool);
      if (opts.indexOf(t) < 0) opts.push(t);
      pool = pool.filter(function (x) { return x !== t; });
    }
    var b = -2 * a * h, c = k - a * h * h;
    return {
      id: 'drill.quadcompare', kind: 'quadcompare', title: '二次函数三点函数值比较',
      prompt: '如果三点 P₁(' + d(xs[0]) + ', y₁)、P₂(' + d(xs[1]) + ', y₂) 和 P₃(' + d(xs[2]) + ', y₃) 在抛物线 y = ' +
        poly2(a, b, c) + ' 的图象上，那么 y₁、y₂ 与 y₃ 的大小关系是（　）',
      fields: [{ type: 'choice', label: '', ans: 0, options: opts }],
      tip: '先求对称轴 x = ' + d(h) + '：开口向下时离轴越远 y 越小，开口向上时离轴越远 y 越大；离轴等距则 y 相等。',
      explain: ['抛物线 y = ' + poly2(a, b, c) + ' 的对称轴是 x = ' + d(h) + '，' + (a < 0 ? '开口向下' : '开口向上') + '。',
        '三点横坐标到对称轴的距离分别是 ' + Math.abs(off[0]) + '、' + Math.abs(off[1]) + '、' + Math.abs(off[2]) + '；',
        '代入得 y₁ = ' + d(ys[0]) + '、y₂ = ' + d(ys[1]) + '、y₃ = ' + d(ys[2]) + '，所以 ' + right + '。',
        '坑：三个点不一定在同一支上，不能只看「x 越大 y 越大/越小」，要结合对称轴。'],
      kp: ['二次函数', '函数值比较', '对称性']
    };
  }

  /* 反比例 k = xy 定值：已知一点，判断另一点是否在同一图象上。 */
  function genInvPoint(r) {
    var k = pick(r, [-12, -8, -6, -4, -3, -2, 2, 3, 4, 6, 8, 12]);
    var divs = [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6].filter(function (x) { return k % x === 0; });
    var x0 = pick(r, divs), y0 = k / x0;
    var others = divs.filter(function (x) { return x !== x0; });
    var xm = pick(r, others), ym = k / xm;
    var sRight = '(' + d(xm) + ', ' + d(ym) + ')';
    var wrongs = [
      '(' + d(xm) + ', ' + d(-ym) + ')',
      '(' + d(-xm) + ', ' + d(ym) + ')',
      '(' + d(y0) + ', ' + d(x0) + ')',
      '(' + d(x0) + ', ' + d(-y0) + ')',
      '(' + d(xm) + ', ' + d(ym + 1) + ')'
    ].filter(function (s) {
      var mm = s.match(/\(([^,]+), ([^)]+)\)/);
      var p = Number(mm[1].replace('−', '-')) * Number(mm[2].replace('−', '-'));
      return p !== k && s !== sRight;
    });
    var opts = [sRight];
    while (opts.length < 4 && wrongs.length) {
      var t = pick(r, wrongs);
      if (opts.indexOf(t) < 0) opts.push(t);
      wrongs = wrongs.filter(function (x) { return x !== t; });
    }
    return {
      id: 'drill.invpoint', kind: 'invpoint', title: '反比例·k=xy 判断点',
      prompt: '已知点 A(' + d(x0) + ', ' + d(y0) + ') 在反比例函数 y = k/x 的图象上，下列各点中也在该函数图象上的是（　）',
      fields: [{ type: 'choice', label: '', ans: 0, options: opts }],
      tip: '反比例函数 y = k/x 上每个点都满足 xy = k（定值），先算 k 再逐点验乘积。',
      explain: ['由 A(' + d(x0) + ', ' + d(y0) + ') 得 k = ' + d(x0) + ' × ' + d(y0) + ' = ' + d(k) + '。',
        '逐点验 xy：' + sRight + ' 的乘积 = ' + d(xm) + ' × ' + d(ym) + ' = ' + d(k) + '，所以它在图象上。',
        '坑：只比较横坐标或纵坐标，符号看反（k < 0 时 x、y 异号）；k 不是定值就说明点不在同一条双曲线上。'],
      kp: ['反比例函数', 'k=xy 定值']
    };
  }

  /* 坐标判断点与圆的位置关系：比较 OP² = x² + y² 与 r²。 */
  var COORDPT_PYTH = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [0, 5, 5], [0, 7, 7]];
  function genCoordPtCirc(r) {
    var t = pick(r, COORDPT_PYTH), x, y, rad = t[2], kind;
    if (r() < 0.45) {                       /* 圆上 */
      x = t[0]; y = t[1]; kind = 1;
    } else {
      var inner = [[0, 0], [1, 1], [rad - 1, 0], [0, rad - 1], [1, 2]]
        .filter(function (p) { return p[0] * p[0] + p[1] * p[1] < rad * rad; });
      var outer = [[rad, rad], [rad + 1, 0], [0, rad + 1], [rad - 1, rad], [rad + 2, rad + 2]]
        .filter(function (p) { return p[0] * p[0] + p[1] * p[1] > rad * rad; });
      var pool = r() < 0.5 ? inner : outer, pt = pick(r, pool);
      x = pt[0]; y = pt[1]; kind = (pool === inner) ? 0 : 2;
    }
    var dist2 = x * x + y * y;
    return {
      id: 'drill.coordptcirc', kind: 'coordptcirc', title: '坐标判断点与圆位置',
      prompt: '平面直角坐标系中，以原点 O 为圆心，' + rad + ' 为半径作圆，则点 (' + d(x) + ', ' + d(y) + ') 在______（圆内、圆上、圆外）。',
      fields: [{ type: 'choice', label: '', ans: kind, options: ['圆内', '圆上', '圆外'] }],
      tip: '不用开方：算 OP² = x² + y² 与 r² 比大小；OP² < r² 在内，= 在上，> 在外。',
      explain: ['OP² = ' + d(x) + '² + ' + d(y) + '² = ' + dist2 + '，r² = ' + rad + '² = ' + (rad * rad) + '。',
        '所以 OP ' + ['<', '=', '>'][kind] + ' r，点在' + ['圆内', '圆上', '圆外'][kind] + '。',
        '坑：把半径与直径混（要用 r²，不是 (2r)²）；负坐标平方后仍为正。'],
      kp: ['圆的基本性质', '点与圆的位置关系', '坐标']
    };
  }

  /* 直角三角形内切圆 + 连 OA、OB 求扇形阴影面积：∠AOB = 135°，r = (a+b−c)/2。 */
  var INC_AREA_TRIPLES = [[3, 4, 5], [5, 12, 13], [6, 8, 10], [8, 15, 17], [9, 12, 15], [12, 16, 20]];
  function genIncircleArea(r) {
    var t = pick(r, INC_AREA_TRIPLES), swap = r() < 0.5;
    var a = swap ? t[1] : t[0], b = swap ? t[0] : t[1], c = t[2];
    var rad = (a + b - c) / 2, k = 3 * rad * rad / 8; /* S = 135/360 · π r² = 3r²/8 · π */
    return {
      id: 'drill.incirclearea', kind: 'incirclearea', title: '内切圆与扇形阴影面积',
      prompt: '在 Rt△ABC 中，∠ACB = 90°，AC = ' + b + '，BC = ' + a + '，⊙O 是 △ABC 的内切圆，连接 OA、OB，则图中阴影部分（扇形 AOB）的面积是 kπ，求 k。',
      fields: [{ type: 'num', label: 'k =', ans: k }],
      tip: '直角三角形内切圆半径 r = (a + b − c)/2；OA、OB 平分 ∠A、∠B，所以 ∠AOB = 180° − (∠A+∠B)/2 = 135°。',
      explain: ['斜边 AB = ' + c + '，内切圆半径 r = (' + a + ' + ' + b + ' − ' + c + ') ÷ 2 = ' + rad + '（也可用面积法 r = ab/(a+b+c)）。',
        'OA、OB 分别平分 ∠A、∠B，∠A + ∠B = 90°，所以 ∠AOB = 180° − 45° = 135°。',
        '扇形 AOB 面积 = 135/360 × π × ' + rad + '² = ' + frac(k) + 'π，所以 k = ' + frac(k) + '。',
        '坑：把 ∠AOB 当成 90° 或 45°；把阴影当成「扇形 − 三角形」。'],
      kp: ['三角形的内切圆', '扇形面积', '直角三角形']
    };
  }

  /* 角平分线 + 等腰 ⇒ 平行 ⇒ 证切线：AE 平分 ∠BAC，F 在 AB 上且 FA = FE，∠C = 90°。 */
  function genTanBisect(r) {
    var th = pick(r, [20, 25, 30, 35, 40]), v = ri(r, 0, 2);
    if (v === 0) {
      return {
        id: 'drill.tanbisect', kind: 'tanbisect', title: '角平分线+等腰证切线',
        prompt: '在 △ABC 中，∠C = 90°，AE 平分 ∠BAC 交 BC 于 E，点 F 在 AB 上且 FA = FE，以 F 为圆心、FA 为半径作 ⊙F。若 ∠BAC = ' + (2 * th) + '°，则直线 BC 与 ⊙F 的位置关系及依据是（　）',
        fields: [{ type: 'choice', label: '', ans: 0, options: [
          '相切：由 FA=FE 与角平分线得 EF ∥ AC，从而 EF ⊥ BC',
          '相交：圆心 F 到 BC 的距离小于半径 FA',
          '相切：由勾股逆定理得 ∠FEB = 90°',
          '相离：F 在 △ABC 内部且不在 BC 上'
        ] }],
        tip: '连半径 FE：FA = FE 得等腰；再借角平分线把 ∠FAE 换成 ∠EAC，就得 EF ∥ AC。',
        explain: ['F 在 AB 上，所以 ∠FAE = ∠BAE = ' + th + '°（AE 平分 ∠BAC）。',
          'FA = FE ⇒ △FAE 等腰 ⇒ ∠FEA = ∠FAE = ' + th + '° = ∠EAC ⇒ EF ∥ AC。',
          '∠C = 90° ⇒ AC ⊥ BC ⇒ EF ⊥ BC，半径 FE 垂直于直线 BC，所以 BC 是 ⊙F 的切线。',
          '坑：只写「BC 是切线」不给「EF ∥ AC」这一步；或误用勾股逆定理（题中没给三边长度）。'],
        kp: ['切线的判定', '角平分线', '等腰三角形']
      };
    }
    if (v === 1) {
      return {
        id: 'drill.tanbisect', kind: 'tanbisect', title: '角平分线+等腰证切线',
        prompt: '在 △ABC 中，AE 平分 ∠BAC，点 F 在 AB 上且 FA = FE。若 ∠BAC = ' + (2 * th) + '°，求 ∠AEF 的度数。',
        fields: [{ type: 'num', label: '∠AEF =', ans: th, unit: '°' }],
        tip: 'F 在 AB 上 ⇒ ∠FAE 就是 ∠BAE = ½∠BAC；再用 FA = FE 得底角相等。',
        explain: ['AE 平分 ∠BAC = ' + (2 * th) + '°，F 在 AB 上，所以 ∠FAE = ∠BAE = ' + th + '°。',
          'FA = FE ⇒ ∠FEA = ∠FAE = ' + th + '°，所以 ∠AEF = ' + th + '°。',
          '这一步是「EF ∥ AC」的关键：∠AEF = ∠EAC = ' + th + '°（内错角相等）。'],
        kp: ['切线的判定', '角平分线', '等腰三角形']
      };
    }
    return {
      id: 'drill.tanbisect', kind: 'tanbisect', title: '角平分线+等腰证切线',
      prompt: '在 △ABC 中，AE 平分 ∠BAC，点 F 在 AB 上且 FA = FE。若 ∠BAC = ' + (2 * th) + '°，求 △AEF 的顶角 ∠EFA 的度数。',
      fields: [{ type: 'num', label: '∠EFA =', ans: 180 - 2 * th, unit: '°' }],
      tip: '两个底角都是 ½∠BAC，顶角 = 180° − 2 × ½∠BAC = 180° − ∠BAC。',
      explain: ['∠FAE = ∠FEA = ' + th + '°，所以 ∠EFA = 180° − ' + th + '° − ' + th + '° = ' + (180 - 2 * th) + '°。',
        '顺带得到 ∠BFE = 180° − ∠EFA = ' + (2 * th) + '°；配合 ∠ABC = ' + (90 - 2 * th) + '° 可验证 FE ⊥ BC。'],
      kp: ['切线的判定', '等腰三角形']
    };
  }

  /* 圆内角平分线型相似：BE 平分 ∠ABC ⇒ △AED ∽ △BEA ⇒ AE² = BE·DE ⇒ BD = BE − DE。
     另含尺规作角平分线的第一步辨析。 */
  function genAngBiSim(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      return {
        id: 'drill.angbisim', kind: 'angbisim', title: '圆内角平分线型相似',
        prompt: '尺规作 ∠ABC 的平分线 BD（交 AC 于 D，交 ⊙O 于 E）时，下列作法正确的是（　）',
        fields: [{ type: 'choice', label: '', ans: 0, options: [
          '以 B 为圆心画弧交 BA、BC 于 M、N，再分别以 M、N 为圆心、大于 ½MN 为半径画弧交于 P，作射线 BP',
          '以 B 为圆心画弧交 BA 于 M，再以 M 为圆心画弧交 BC 于 N，连接 MN',
          '用量角器量出 ∠ABC 的度数，再取一半作射线',
          '分别以 A、C 为圆心画弧交于 P，连接 BP'
        ] }],
        tip: '角平分线的尺规作图靠「等半径截两边 + 等半径画交弧」，依据是全等（SSS）；不能用带刻度量角器。',
        explain: ['以 B 为圆心任意长为半径画弧，在两边截得 BM = BN；',
          '再以 M、N 为圆心、相同且大于 ½MN 的半径画弧交于 P，则 MP = NP；',
          '由 SSS 得 △BMP ≌ △BNP，所以 ∠ABP = ∠PBC，射线 BP 即平分线。',
          '坑：第二次两弧半径必须相等且大于 ½MN，否则两弧不相交；尺规作图不带刻度。'],
        kp: ['尺规作图', '角平分线']
      };
    }
    var a = ri(r, 2, 7), b = a + ri(r, 1, 5), de = a * a / b;
    if (v === 1) {
      return {
        id: 'drill.angbisim', kind: 'angbisim', title: '圆内角平分线型相似',
        prompt: '△ABC 内接于 ⊙O，BE 平分 ∠ABC 交 AC 于点 D，交 ⊙O 于点 E，连接 AE。若 AE = ' + a + '，BE = ' + b + '，求 BD 的长。',
        fields: [{ type: 'num', label: 'BD =', ans: b - de }],
        tip: '先证 △AED ∽ △BEA 得 AE² = BE·DE，求出 DE，再用 BD = BE − DE（别把 BD 当成 DE）。',
        explain: ['∠EAC = ∠EBC（同弧 EC）= ∠ABE（BE 平分 ∠ABC），且 ∠AED = ∠BEA，所以 △AED ∽ △BEA。',
          '由 DE/AE = AE/BE 得 DE = AE²/BE = ' + a + '²/' + b + ' = ' + frac(de) + '。',
          'B、D、E 共线且 D 在 B、E 之间，所以 BD = BE − DE = ' + b + ' − ' + frac(de) + ' = ' + frac(b - de) + '。',
          '坑：直接把 BD 当成 DE；或相似对应边配反写成 AE² = BE·BD。'],
        kp: ['相似三角形', '圆周角', '角平分线']
      };
    }
    return {
      id: 'drill.angbisim', kind: 'angbisim', title: '圆内角平分线型相似',
      prompt: '△ABC 内接于 ⊙O，BE 平分 ∠ABC 交 AC 于点 D，交 ⊙O 于点 E，连接 AE。若 AE = ' + a + '，BE = ' + b + '，求 DE 的长。',
      fields: [{ type: 'num', label: 'DE =', ans: de }],
      tip: '角平分线 + 同弧等角 ⇒ △AED ∽ △BEA ⇒ AE² = BE·DE。',
      explain: ['∠EAC = ∠EBC = ∠ABE，∠AED = ∠BEA，所以 △AED ∽ △BEA。',
        '对应边成比例：DE/AE = AE/BE，所以 DE = AE²/BE = ' + a + '²/' + b + ' = ' + frac(de) + '。',
        '坑：把对应边配成 DE/BE = AE/AE；或忘记 D 在 BE 上。'],
      kp: ['相似三角形', '圆周角', '角平分线']
    };
  }

  /* 以竖直线段 CD 为直径的圆与 y 轴相切：圆心横坐标 = 半径 ⟺ |x_D| = CD/2。 */
  function genDiamTangent(r) {
    var T = ri(r, 1, 4), p = ri(r, -T - 2, -T - 1);
    var q = 2 - T * T - (p + 3) * T;       /* 使 y = −x + 2 与 y = x² + px + q 的竖直线段 CD 在 x=T 处满足相切 */
    var v = ri(r, 0, 2), yD = T * T + p * T + q, yC = -T + 2;
    var para = poly2(1, p, q);              /* 统一用 poly2 排版，避免出现「x² + −5x」 */
    function tpoly(b, c) { return 't² ' + (b >= 0 ? '+ ' : '− ') + Math.abs(b) + 't ' + (c >= 0 ? '+ ' : '− ') + Math.abs(c); }
    var head = '已知抛物线 y = ' + para + '，直线 l: y = −x + 2。点 D 是抛物线上在直线 l 下方、y 轴右侧的一动点，过 D 作 CD ∥ y 轴交 l 于 C，以 CD 为直径作 ⊙E。';
    var eqLine = '整理得 ' + tpoly(p + 3, q - 2) + ' = 0，解得 t = ' + T + ' 或 ' + d(-(p + 3) - T) + '（在 y 轴左侧，舍去）。';
    if (v === 0) {
      return {
        id: 'drill.diamtangent', kind: 'diamtangent', title: '坐标圆·直径与 y 轴相切',
        prompt: head + '当 ⊙E 与 y 轴相切时，求点 D 的横坐标。',
        fields: [{ type: 'num', label: 'D 的横坐标 =', ans: T }],
        tip: 'CD 竖直 ⇒ 圆心 E 的横坐标 = x_D，半径 = CD/2；与 y 轴相切 ⇒ x_D = CD/2（右侧取正）。',
        explain: ['设 D(t, ' + para + ')，则 C(t, −t + 2)。',
          'CD = y_C − y_D = (−t + 2) − (' + para + ')。',
          '圆心 E 横坐标为 t，半径 = CD/2；与 y 轴相切得 t = CD/2，即 2t = CD。',
          eqLine, '所以 D 的横坐标为 ' + T + '。'],
        kp: ['直线与圆的位置关系', '二次函数', '坐标']
      };
    }
    if (v === 1) {
      return {
        id: 'drill.diamtangent', kind: 'diamtangent', title: '坐标圆·直径与 y 轴相切',
        prompt: head + '当 ⊙E 与 y 轴相切时，求直径 CD 的长。',
        fields: [{ type: 'num', label: 'CD =', ans: 2 * T }],
        tip: '与 y 轴相切且圆心在 y 轴右侧 ⇒ 半径 = 圆心横坐标 = x_D，所以直径 CD = 2x_D。',
        explain: ['设 D 的横坐标为 t（t > 0）。竖直线段 CD 的中点（圆心 E）横坐标也是 t。',
          '⊙E 与 y 轴相切 ⇒ 半径 = t，即 CD/2 = t ⇒ CD = 2t。',
          '由 CD = y_C − y_D = ' + tpoly(-(p + 1), 2 - q) + ' = 2t，解得 t = ' + T + '（另一根为负舍去）。',
          '所以 CD = 2 × ' + T + ' = ' + (2 * T) + '。'],
        kp: ['直线与圆的位置关系', '二次函数', '坐标']
      };
    }
    return {
      id: 'drill.diamtangent', kind: 'diamtangent', title: '坐标圆·直径与 y 轴相切',
      prompt: head + '当 ⊙E 与 y 轴相切时，求点 D 的纵坐标。',
      fields: [{ type: 'num', label: 'D 的纵坐标 =', ans: yD }],
      tip: '先用「相切 ⇒ x_D = CD/2」求出 x_D，再代回抛物线解析式求纵坐标。',
      explain: ['设 D(t, y_D)，C(t, −t + 2)。圆心 E 横坐标为 t、半径为 CD/2，与 y 轴相切 ⇒ t = CD/2。',
        eqLine,
        '代回抛物线：y_D = ' + T + '² ' + (p >= 0 ? '+ ' : '− ') + Math.abs(p) + '×' + T + ' ' +
          (q >= 0 ? '+ ' : '− ') + Math.abs(q) + ' = ' + d(yD) + '。',
        '验算：y_C = ' + d(yC) + '，CD = ' + d(yC - yD) + ' = 2t ✓。'],
      kp: ['直线与圆的位置关系', '二次函数', '坐标']
    };
  }

  /* 圆上点到定直线距离最值 ⇒ 面积最大：底边 OF 固定，最大高 = d(E′,OF) + R。
     S_max = ½·OF·(d + R) = r·v/2 + (r/2)√(h² + v²)。 */
  function genCircleLineDist(r) {
    var h = ri(r, 1, 4), v = ri(r, 2, 5), K = h * h + v * v;
    var sq = Math.round(Math.sqrt(K));
    if (sq * sq === K) v = v + 1, K = h * h + v * v;  /* 避开完全平方，保留 p + q√K 形式 */
    var rad = pick(r, [2, 4, 6]);
    var P = rad * v / 2, Q = rad / 2;
    return {
      id: 'drill.circlelinedist', kind: 'circlelinedist', title: '圆上点到直线距离最值',
      prompt: 'O(0, 0)、H(' + d(-h) + ', 0)，过 H 作 HF ⊥ x 轴，F(' + d(-h) + ', ' + v + ')，连接 OF。⊙E′ 的圆心为 (' + rad + ', 0)，半径为 ' + rad + '（与 y 轴相切），P 是 ⊙E′ 上任意一点。当 △OFP 面积最大时，最大值可写成 p + q√' + K + ' 的形式，求 p 与 q。',
      fields: [{ type: 'num', label: 'p =', ans: P }, { type: 'num', label: 'q =', ans: Q }],
      tip: '底边 OF 固定，面积最大 ⟺ P 到直线 OF 的距离最大；圆上点到定直线的最大距离 = 圆心到直线的距离 + 半径。',
      explain: ['OF = √(' + h + '² + ' + v + '²) = √' + K + '；直线 OF 过 O 与 F，方程为 ' + v + 'x + ' + h + 'y = 0。',
        '圆心 E′(' + rad + ', 0) 到 OF 的距离 d = |' + v + '×' + rad + '|/√' + K + ' = ' + (v * rad) + '/√' + K + '。',
        'P 到 OF 的最大距离 = d + R = ' + (v * rad) + '/√' + K + ' + ' + rad + '。',
        'S_max = ½ × √' + K + ' × (' + (v * rad) + '/√' + K + ' + ' + rad + ') = ' + P + ' + ' + Q + '√' + K + '，即 p = ' + P + '、q = ' + Q + '。',
        '坑：用 d − R 求的是最小距离；别忘了面积还要乘 ½ × OF。'],
      kp: ['圆与直线', '点到直线距离', '面积最值']
    };
  }

  /* 一般三角形内接矩形（一边在底边 BC 上）：由 △APN ∽ △ABC 得 PN/BC = (AD−PQ)/AD。
     情境 A：PN = m·PQ 求周长；情境 B：面积最大时的 PQ 与 S_max；情境 C：给 PQ 求 PN。 */
  var TRIREC_L = [6, 8, 9, 10, 12], TRIREC_H = [4, 5, 6, 8, 9];
  function genTriRecMax(r) {
    var L = pick(r, TRIREC_L), H = pick(r, TRIREC_H), v = ri(r, 0, 2);
    if (v === 0) {
      var m = ri(r, 1, 3), x = L * H / (L + m * H), perim = 2 * (m + 1) * x;
      return {
        id: 'drill.trirecmax', kind: 'trirecmax', title: '一般三角形内接矩形',
        prompt: '在 △ABC 中，AD 是高，矩形 PQMN 的顶点 P、N 分别在边 AB、AC 上，Q、M 在边 BC 上。BC = ' + L + ' cm，AD = ' + H + ' cm。若 PN = ' + m + 'PQ，求矩形 PQMN 的周长（cm）。',
        fields: [{ type: 'num', label: '周长 =', ans: perim, unit: 'cm' }],
        tip: '由 PN ∥ BC 得 △APN ∽ △ABC，对应高之比 = 相似比：PN/BC = (AD − PQ)/AD。',
        explain: ['设 PQ = x，则 PN = ' + m + 'x，△APN 的高 AE = AD − PQ = ' + H + ' − x。',
          '△APN ∽ △ABC ⇒ PN/BC = AE/AD，即 ' + m + 'x/' + L + ' = (' + H + ' − x)/' + H + '。',
          '解得 x = ' + frac(x) + ' cm，PN = ' + m + 'x = ' + frac(m * x) + ' cm。',
          '周长 = 2(PQ + PN) = 2 × ' + frac(x + m * x) + ' = ' + frac(perim) + ' cm。',
          '坑：把高之比写成 PQ/AD；或求出 PQ 就停，忘了题目要周长。'],
        kp: ['相似三角形', 'A 型相似', '内接矩形']
      };
    }
    if (v === 1) {
      return {
        id: 'drill.trirecmax', kind: 'trirecmax', title: '一般三角形内接矩形',
        prompt: '在 △ABC 中，AD 是高，矩形 PQMN 的顶点 P、N 分别在边 AB、AC 上，Q、M 在边 BC 上。BC = ' + L + ' cm，AD = ' + H + ' cm。当 PQ 为多少时矩形 PQMN 的面积最大？最大面积是多少？（依次填 PQ 与最大面积）',
        fields: [{ type: 'num', label: 'PQ =', ans: H / 2, unit: 'cm' }, { type: 'num', label: '最大面积 =', ans: L * H / 4, unit: 'cm²' }],
        tip: '设 PQ = x，则 PN = ' + L + '(' + H + ' − x)/' + H + '，面积 S = x·PN = −(' + L + '/' + H + ')x² + ' + L + 'x，顶点在 x = H/2。',
        explain: ['由 △APN ∽ △ABC 得 PN/BC = (AD − PQ)/AD，设 PQ = x，则 PN = ' + L + '(' + H + ' − x)/' + H + '。',
          'S = x · ' + L + '(' + H + ' − x)/' + H + ' = −(' + d(L / H) + ')x² + ' + L + 'x。',
          '开口向下，顶点横坐标 x = ' + H + '/2 = ' + frac(H / 2) + ' cm 时取最大值。',
          'S_max = ' + L + ' × ' + H + ' ÷ 4 = ' + frac(L * H / 4) + ' cm²（恰为 △ABC 面积的一半）。'],
        kp: ['相似三角形', '二次函数最值', '内接矩形']
      };
    }
    var x0 = ri(r, 1, H - 1), pn = L * (H - x0) / H;
    return {
      id: 'drill.trirecmax', kind: 'trirecmax', title: '一般三角形内接矩形',
      prompt: '在 △ABC 中，AD 是高，矩形 PQMN 的顶点 P、N 分别在边 AB、AC 上，Q、M 在边 BC 上。BC = ' + L + ' cm，AD = ' + H + ' cm。若 PQ = ' + x0 + ' cm，求 PN 的长（cm）。',
      fields: [{ type: 'num', label: 'PN =', ans: pn, unit: 'cm' }],
      tip: '不要当成「平行线分线段成比例」瞎套：先用 PN ∥ BC 得 △APN ∽ △ABC，再用高之比 AE/AD。',
      explain: ['AE = AD − PQ = ' + H + ' − ' + x0 + ' = ' + (H - x0) + ' cm。',
        '△APN ∽ △ABC ⇒ PN/BC = AE/AD ⇒ PN = ' + L + ' × ' + (H - x0) + '/' + H + ' = ' + frac(pn) + ' cm。',
        '坑：误用 PQ/AD 当相似比（PQ 是矩形的高，不是小三角形的高 AE）。'],
      kp: ['相似三角形', 'A 型相似', '内接矩形']
    };
  }

  var ENTRY = [
    {
      id: 'entry.21.1', group: '函数与图象', no: '21', title: '21(1) 求交点',
      prompt: '直线 y = −x − 2 与 x 轴交于点 A，与 y 轴交于点 B。<br><span class="muted small">先求这两个点——这是 21 题的第一个得分点。</span>',
      fields: [{ type: 'num', label: 'A 的横坐标 =', ans: -2 }, { type: 'num', label: 'B 的纵坐标 =', ans: -2 }],
      tip: 'x 轴上的点 y = 0；y 轴上的点 x = 0。',
      explain: ['令 y = 0：0 = −x − 2，x = −2，所以 A(−2, 0)。', '令 x = 0：y = −2，所以 B(0, −2)。'],
      kp: ['一次函数']
    },
    {
      id: 'entry.21.2', group: '函数与解析式', no: '21', title: '21(1) 顶点式求 a',
      prompt: '抛物线顶点为 A(−2, 0)，且经过 B(0, −2)。设 y₂ = a(x + 2)²。',
      fields: [{ type: 'num', label: 'a =', ans: -0.5 }],
      tip: '顶点已知 → 设顶点式，只剩 a；代另一个点。',
      explain: ['把 B(0, −2) 代入：−2 = a(0 + 2)² = 4a，所以 a = −1/2。', '即 y₂ = −1/2(x + 2)²。'],
      fig: { type: 'parabola', a: -0.5, h: -2, k: 0, dots: [[-2, 0, 'A 顶点'], [0, -2, 'B']] },
      kp: ['二次函数', '待定系数法']
    },
    {
      id: 'entry.21.3', group: '函数与解析式', no: '21', title: '21(2) 图象比较',
      prompt: '已知 y₁ = −x − 2，y₂ = −1/2(x + 2)²。当 y₁ > y₂ 时，x 的取值范围是？',
      fields: [{ type: 'choice', label: '', ans: 0, options: ['x < −2 或 x > 0', '−2 < x < 0', 'x < 0 或 x > 2', '−2 < x < 2'] }],
      tip: '两图象交点横坐标是 −2 和 0；在交点之间、之外各试一个数。',
      explain: ['−x − 2 > −1/2(x + 2)²，两边乘 2 整理得 x² + 2x > 0，即 x(x + 2) > 0。', '所以 x < −2 或 x > 0。'],
      kp: ['二次函数', '图象']
    },
    {
      id: 'entry.22.1', group: '函数与图象', no: '22', title: '22(1) 求 k',
      prompt: '直线 y = −x + 6 与反比例函数 y = k/x 的图象在第一象限交于 A、B，B 的纵坐标为 2。',
      fields: [{ type: 'num', label: 'B 的横坐标 =', ans: 4 }, { type: 'num', label: 'k =', ans: 8 }],
      tip: 'B 同时在直线和反比例图象上：先代直线求坐标，再代反比例求 k。',
      explain: ['B 在 y = −x + 6 上且 y = 2：2 = −x + 6，x = 4，B(4, 2)。', 'k = x·y = 4 × 2 = 8。'],
      fig: { type: 'hyperbola', k: 8, xr: [-6, 6], dots: [[4, 2, 'B'], [2, 4, 'A']] },
      kp: ['反比例函数', '一次函数']
    },
    {
      id: 'entry.22.2', group: '函数与图象', no: '22', title: '22(2) 求另一交点',
      prompt: '已知 k = 8，直线 y = −x + 6 与 y = 8/x 交于 A、B，其中 B(4, 2)。求另一个交点 A 的坐标。',
      fields: [{ type: 'num', label: 'A 的横坐标 =', ans: 2 }, { type: 'num', label: 'A 的纵坐标 =', ans: 4 }],
      tip: '联立 y = −x + 6 与 y = 8/x，解一元二次方程。',
      explain: ['−x + 6 = 8/x → x² − 6x + 8 = 0 → (x − 2)(x − 4) = 0。', 'x = 4 是 B，所以 A 的横坐标 2，纵坐标 4，A(2, 4)。'],
      kp: ['反比例函数', '一次函数']
    },
    {
      id: 'entry.23.1', group: '建模与应用', no: '23', title: '23(1) 用 x 表示',
      prompt: '团扇每把盈利 60 元，每天卖 30 把；每降价 2 元，每天多卖 3 把。设每把降价 x 元。<br>每把盈利 = a − x，每天销量 = 30 + b·x。',
      fields: [{ type: 'num', label: 'a =', ans: 60 }, { type: 'num', label: 'b =', ans: 1.5 }],
      tip: '“每降 2 元多卖 3 把” → 降 1 元多卖 3/2 把。',
      explain: ['每把盈利 = 60 − x，所以 a = 60。', '每降 2 元多卖 3 把，降 x 元多卖 (x/2)×3 = 1.5x，所以 b = 1.5。'],
      kp: ['二次函数', '建模']
    },
    {
      id: 'entry.23.2', group: '建模与应用', no: '23', title: '23(2) 解出并取舍',
      prompt: '团扇日盈利 W = (60 − x)(30 + 1.5x)，其中 x 是降价元数。要 W = 2250，解得 x₁ = 10，x₂ = 30。<br>要让顾客得实惠，应降价多少元？',
      fields: [{ type: 'choice', label: '', ans: 1, options: ['10 元', '30 元'] }],
      tip: '“让顾客实惠”= 降得更多。',
      explain: ['解方程得 x₁ = 10、x₂ = 30，两个都落在 0 ≤ x ≤ 60 内。', '「让顾客得实惠」= 降得多，所以取 x = 30 元。'],
      kp: ['二次函数', '建模']
    },
    {
      id: 'entry.20.1', group: '建模与应用', no: '20', title: '20(1) 上升段解析式',
      prompt: '注意力指标 y 随时间 x 变化：上升段是直线，过 (0, 20) 和 (10, 45)。',
      fields: [{ type: 'num', label: 'y = kx + b 中，k =', ans: 2.5 }, { type: 'num', label: 'b =', ans: 20 }],
      tip: 'b 就是 x = 0 时的 y；k 用两点差算。',
      explain: ['k = (45 − 20)/(10 − 0) = 2.5；b = 20。', '上升段：y = 2.5x + 20（0 ≤ x ≤ 10）。'],
      kp: ['一次函数', '建模']
    },
    {
      id: 'entry.20.2', group: '函数与图象', no: '20', title: '20(1) 下降段反比例',
      prompt: '注意力指标的下降段是反比例函数 y = k/x，过点 (20, 45)。',
      fields: [{ type: 'num', label: 'k =', ans: 900 }],
      tip: '反比例段：k = x·y。',
      explain: ['反比例 y = k/x 过点 (x₀, y₀)，则 k = x₀·y₀。', 'k = 20 × 45 = 900，所以 y = 900/x（20 ≤ x ≤ 45）。'],
      kp: ['反比例函数', '分段函数']
    },
    {
      id: 'entry.24.1', group: '图形与变换', no: '24', title: '24(1) 求角度',
      prompt: '正方形 ABCD 中，BP 由 BA 绕 B 逆时针旋转 α 得到。当 △ABP 是等边三角形时，求 ∠BPC。',
      fields: [{ type: 'num', label: '∠BPC =', ans: 15, unit: '°' }],
      fig: { w: 320, h: 240, need: 1, svg: '<rect x="110" y="48" width="90" height="90" fill="none" stroke="#1b2430" stroke-width="1.5"/><path d="M 110 138 L 155 215.9 L 200 138 Z" fill="none" stroke="#1b2430" stroke-width="1.5"/><path d="M 155 138 A 45 45 0 0 0 177.5 177" fill="none" stroke="#e37400" stroke-width="1.2"/><circle cx="200" cy="138" r="2.6" fill="#1b2430"/><text x="96" y="154" font-size="14" font-family="serif">A</text><text x="206" y="154" font-size="14" font-family="serif">B</text><text x="206" y="44" font-size="14" font-family="serif">C</text><text x="96" y="44" font-size="14" font-family="serif">D</text><text x="146" y="234" font-size="14" font-family="serif">P</text><text x="140" y="172" font-size="12" font-family="serif" fill="#a15c00">α</text>' },
      tip: '等边三角形 → α = 60°；BP = BA = BC，△PBC 是等腰三角形。',
      explain: ['α = 60°，∠PBC = ∠PBA + ∠ABC = 60° + 90° = 150°。', 'BP = BC，所以 ∠BPC = (180° − 150°) ÷ 2 = 15°。'],
      kp: ['几何综合', '旋转']
    },
    {
      id: 'entry.25.1', group: '函数与解析式', no: '25', title: '25(1) 代值',
      prompt: '抛物线 y = x² + 2ax + 2a − 5。当 a = −1、x = 2 时，y = ?',
      fields: [{ type: 'num', label: 'y =', ans: -7 }],
      tip: '先把 a 代进去，再把 x 代进去。',
      explain: ['a = −1：y = x² − 2x − 7。', 'x = 2：y = 4 − 4 − 7 = −7。'],
      fig: { type: 'parabola', a: 1, h: 1, k: -8, dots: [[2, -7, 'x=2']] },
      kp: ['二次函数', '含参']
    },
    {
      id: 'entry.25.2', group: '函数与解析式', no: '25', title: '25(1) 判断点',
      prompt: '已知 a = −1 时抛物线为 y = x² − 2x − 7。点 (2, −6) 在图象上吗？',
      fields: [{ type: 'choice', label: '', ans: 1, options: ['在', '不在'] }],
      tip: '把 x = 2 代进去，看 y 等不等于 −6。',
      explain: ['判断点在不在图象上：把横坐标代入算 y，再和点的纵坐标比。', 'x = 2 时 y = 4 − 4 − 7 = −7 ≠ −6，所以不在。'],
      kp: ['二次函数', '含参']
    },
    /* ---- 第 11 周周练卷（11.11）的解答题前两步 ---- */
    {
      id: 'entry.13.1', group: '函数与解析式', no: '13', title: '13(1) 对称轴与顶点',
      prompt: '已知二次函数 y₁ = −x² + 2x + 3。<br><span class="muted small">求对称轴和顶点——这是 13 题的第一个得分点（4 分里先拿 2 分）。</span>',
      fields: [
        { type: 'num', label: '对称轴 直线 x =', ans: 1 },
        { type: 'num', label: '顶点的纵坐标 =', ans: 4 }
      ],
      tip: '对称轴 x = −b/(2a)；顶点把横坐标代回去算 y。',
      explain: ['a = −1、b = 2：x = −b/(2a) = −2/(−2) = 1。', '代 x = 1：y = −1 + 2 + 3 = 4，顶点 (1, 4)。'],
      fig: { type: 'parabola', a: -1, h: 1, k: 4, dots: [[1, 4, '顶点']] },
      kp: ['二次函数', '顶点']
    },
    {
      id: 'entry.13.3', group: '函数与解析式', no: '13', title: '13(3) 平移后解析式',
      prompt: '把抛物线 y = −x² + 2x + 3 向下平移 3 个单位，再向左平移 2 个单位。<br>写出平移后的解析式（13(3) 的 3 分）。',
      fields: [{ type: 'expr', form: 'general', tpl: 'y = {}x² + {}x', label: '平移后的解析式', ans: [-1, -2] }],
      tip: '「上加下减」改常数项，「左加右减」把 x 换成 (x + 2)。',
      explain: ['先向下 3 个：y = −x² + 2x + 3 − 3 = −x² + 2x。', '再向左 2 个（x 换成 x + 2）：y = −(x + 2)² + 2(x + 2) = −x² − 2x。'],
      kp: ['二次函数', '平移']
    },
    {
      id: 'entry.13.5', group: '函数与解析式', no: '13', title: '13(5) 面积怎么设',
      prompt: 'A(0, 3)、B(3, 0)，P 在线段 AB 上方的抛物线上。设 P(t, −t² + 2t + 3)，过 P 作 PQ ∥ y 轴交 AB 于 Q。<br><span class="muted small">先写出 PQ 的长度——这是 13(5) 的关键一步。</span>',
      fields: [{
        type: 'choice', label: 'PQ =', ans: 0,
        options: ['−t² + 3t', 't² − 3t', '−t² + 3t + 6', '−t² + t']
      }],
      tip: 'Q 和 P 横坐标相同；Q 在直线 AB 上，而 AB 的解析式是 y = −x + 3。',
      explain: ['Q(t, −t + 3)，P(t, −t² + 2t + 3)。', 'PQ = y_P − y_Q = (−t² + 2t + 3) − (−t + 3) = −t² + 3t。'],
      kp: ['二次函数', '面积最值']
    },
    {
      id: 'entry.14.1', group: '圆与扇形', no: '14', title: '14 第一步：平行得角',
      prompt: 'AB 为 ⊙O 的直径，∠BOC = 80°，AD ∥ OC。<br><span class="muted small">第一步：∠DAB 是多少度？依据是哪条？</span>',
      fields: [
        { type: 'num', label: '∠DAB =', ans: 80, unit: '°' },
        {
          type: 'choice', label: '依据', ans: 0,
          options: ['AD ∥ OC，两直线平行、同位角相等', '同弧所对的圆周角等于圆心角的一半', 'OA = OD，等边对等角', '直径所对的圆周角是直角']
        }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="160" cy="108" r="85" fill="none" stroke="#1b2430" stroke-width="1.5"/><line x1="75" y1="108" x2="245" y2="108" stroke="#1b2430" stroke-width="1.5"/><line x1="160" y1="108" x2="174.8" y2="24.3" stroke="#1b2430" stroke-width="1.5"/><line x1="75" y1="108" x2="80.1" y2="78.9" stroke="#1b2430" stroke-width="1.5"/><circle cx="160" cy="108" r="2.6" fill="#1b2430"/><path d="M 190 108 A 30 30 0 0 0 165.2 78.5" fill="none" stroke="#e37400" stroke-width="1.2"/><text x="63" y="124" font-size="14" font-family="serif">A</text><text x="247" y="124" font-size="14" font-family="serif">B</text><text x="152" y="124" font-size="14" font-family="serif">O</text><text x="179" y="20" font-size="14" font-family="serif">C</text><text x="64" y="74" font-size="14" font-family="serif">D</text><text x="187" y="78" font-size="11" font-family="serif" fill="#a15c00">80</text>' },
      tip: 'AD ∥ OC，AB 是截线 → ∠DAB 与 ∠BOC 是同位角。',
      explain: ['AD ∥ OC，AB 截两条平行线，∠DAB 与 ∠BOC 是同位角，所以 ∠DAB = ∠BOC = 80°。', '接下来由 OA = OD 得 ∠D = ∠DAB = 80°。'],
      kp: ['圆的基本性质', '平行线与角']
    },
    {
      id: 'entry.15.1', group: '建模与应用', no: '15', title: '15(1) 建系设式求 a',
      prompt: '三孔桥：以水面为 x 轴、大孔抛物线对称轴为 y 轴。大孔水面宽 20 m，顶点距水面 8 m。<br>设 y = ax² + k，求 k 和 a。',
      fields: [
        { type: 'num', label: 'k =', ans: 8 },
        { type: 'num', label: 'a =（可填分数）', ans: -0.08 }
      ],
      tip: '顶点在 y 轴上 → k 就是拱高；水面宽 20 m 意味着过 (±10, 0)。',
      explain: ['顶点 (0, 8)，所以 k = 8。', '过 (10, 0)：0 = a×100 + 8，a = −8/100 = −2/25。', '解析式 y = −2/25 x² + 8。'],
      fig: { type: 'parabola', a: -0.08, h: 0, k: 8, xr: [-10.6, 10.6], dots: [[0, 8, '拱顶'], [-10, 0, '水面'], [10, 0, '水面']] },
      kp: ['二次函数', '建模', '待定系数法']
    },
    {
      id: 'entry.16.1', group: '建模与应用', no: '16', title: '16(1) 销量用 x 表示',
      prompt: '进价 40 元、售价 50 元，每月可卖 150 件；每涨价 2 元就少卖 5 件。设每件涨价 x 元。<br>每月可卖 = 150 − b·x。',
      fields: [
        { type: 'num', label: 'b =', ans: 2.5 },
        { type: 'num', label: '涨价 4 元时，每月可卖 =', ans: 140, unit: '件' }
      ],
      tip: '「每涨 2 元少卖 5 件」→ 涨 1 元少卖 5/2 件。',
      explain: ['每涨 2 元少卖 5 件，涨 x 元少卖 (5/2)x = 2.5x 件，所以 b = 2.5。', 'x = 4：150 − 2.5×4 = 140（件）。'],
      kp: ['二次函数', '建模']
    },
    {
      id: 'entry.16.2', group: '函数与解析式', no: '16', title: '16(2) 取值范围',
      prompt: '某商品售价 50 元，每件涨价 x 元（x 为偶数），售价不能超过 70 元。<br>自变量 x 的取值范围是？',
      fields: [{
        type: 'choice', label: '', ans: 0,
        options: ['0 ≤ x ≤ 20 且 x 为偶数', '0 ≤ x ≤ 20', '0 ≤ x ≤ 25 且 x 为偶数', '0 ≤ x ≤ 30 且 x 为偶数']
      }],
      tip: '两条约束：x ≥ 0（只能涨不能降，题目说"上涨"）、售价 50 + x ≤ 70；别忘了"x 为偶数"。',
      explain: ['售价 50 + x ≤ 70 ⟹ x ≤ 20。', '又 x ≥ 0 且 x 为偶数，所以 0 ≤ x ≤ 20 且 x 为偶数。', '坑：漏掉"偶数"（选 B），或把 70 当成涨价幅度（选 C/D）。'],
      kp: ['二次函数', '取值范围']
    },
    {
      id: 'entry.17.1', group: '函数与解析式', no: '附加', title: '附加(1) 对称轴求 b、c',
      prompt: '抛物线 y = −x² + bx + c 的对称轴是直线 x = 1，且经过点 A(−1, 0)。<br>求 b 和 c（附加题第一个得分点）。',
      fields: [
        { type: 'num', label: 'b =', ans: 2 },
        { type: 'num', label: 'c =', ans: 3 }
      ],
      tip: '对称轴 x = −b/(2a) 先定 b；再把 A 代进去定 c。',
      explain: ['−b/(2×(−1)) = 1 ⟹ b = 2。', '代 A(−1, 0)：−1 − 2 + c = 0 ⟹ c = 3。', '所以 y = −x² + 2x + 3。'],
      fig: { type: 'parabola', a: -1, h: 1, k: 4, dots: [[1, 4, '顶点'], [-1, 0, 'A']] },
      kp: ['二次函数', '待定系数法']
    },
    /* ---- 错题本（数学/错题本.html）里那批错题的「第一步」----
       只收「第一步就是下笔障碍」的：辅助线 / 等半径 / 垂径定理 / 建模 / 待定系数。
       纯概念选择（点与圆的位置关系、k 的几何意义、三次方程）已经有基础快练的题型覆盖，不在这里重复。 */
    {
      id: 'entry.t01', group: '圆与扇形', title: '错题本 p01 · 垂径定理第一步',
      prompt: 'CD 是 ⊙O 的直径，AB 是 ⊙O 的弦，AB⊥CD 于 M。若 AB=8，OM∶OC=3∶5。<br><span class="muted small">第一步：垂径定理得 AM，再设 k 求半径。</span>',
      fields: [
        { type: 'num', label: 'AM =', ans: 4 },
        { type: 'num', label: '设 OM=3k、OC=5k，则 k =', ans: 1 }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="160" cy="110" r="80" fill="none" stroke="#1b2430" stroke-width="1.5"/><line x1="80" y1="110" x2="240" y2="110" stroke="#1b2430" stroke-width="1.5"/><line x1="208" y1="46" x2="208" y2="174" stroke="#1b2430" stroke-width="1.5"/><circle cx="160" cy="110" r="2.6" fill="#1b2430"/><circle cx="208" cy="110" r="2.6" fill="#1b2430"/><path d="M 208 110 L 218 110 L 218 100" fill="none" stroke="#e37400" stroke-width="1.2"/><text x="68" y="126" font-size="13" font-family="serif">C</text><text x="243" y="126" font-size="13" font-family="serif">D</text><text x="212" y="42" font-size="13" font-family="serif">A</text><text x="212" y="184" font-size="13" font-family="serif">B</text><text x="214" y="106" font-size="13" font-family="serif">M</text><text x="150" y="126" font-size="13" font-family="serif">O</text>' },
      tip: '直径垂直于弦 → 平分弦；半径 OA=OC=5k，在 Rt△AOM 里列勾股。',
      explain: ['CD 过圆心且 AB⊥CD ⟹ AM=BM=½AB=4。', 'OM=3k、OC=5k ⟹ OA=5k；Rt△AOM：25k²=9k²+16 ⟹ k=1（OM=3、半径 5）。'],
      kp: ['圆的基本性质', '垂径定理']
    },
    {
      id: 'entry.t02', group: '圆与扇形', title: '错题本 p02 · 半圆里的角度链',
      prompt: '以 △ABC 的边 AB 为直径作半圆 O，分别交 AC、BC 于 D、E。若 AC=BC，∠C=70°。<br><span class="muted small">第一步：先求 ∠A，再求 ∠CAE。</span>',
      fields: [
        { type: 'num', label: '∠A =', ans: 55, unit: '°' },
        { type: 'num', label: '∠CAE =', ans: 20, unit: '°' }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<path d="M 70 170 A 90 90 0 0 1 250 170" fill="none" stroke="#1b2430" stroke-width="1.5"/><line x1="70" y1="170" x2="250" y2="170" stroke="#1b2430" stroke-width="1.5"/><path d="M 70 170 L 160 35 L 250 170" fill="none" stroke="#1b2430" stroke-width="1.5"/><circle cx="125" cy="87" r="2.6" fill="#e37400"/><circle cx="195" cy="87" r="2.6" fill="#e37400"/><text x="58" y="186" font-size="14" font-family="serif">A</text><text x="252" y="186" font-size="14" font-family="serif">B</text><text x="153" y="29" font-size="14" font-family="serif">C</text><text x="112" y="82" font-size="13" font-family="serif">D</text><text x="199" y="82" font-size="13" font-family="serif">E</text><text x="146" y="60" font-size="11" fill="#a15c00">70</text>' },
      tip: '等腰三角形先算 ∠A；AB 是直径 ⟹ ∠AEB=90°，再在 Rt△ACE 里算 ∠CAE。',
      explain: ['AC=BC、∠C=70° ⟹ ∠A=∠B=(180°−70°)/2=55°。', 'AB 为直径 ⟹ ∠AEB=90°；Rt△ACE 中 ∠CAE=90°−∠C=20°。', '再往下一步：∠DOE=2∠DAE=40°。'],
      kp: ['圆的基本性质', '直径所对的圆周角']
    },
    {
      id: 'entry.t03', group: '圆与扇形', title: '错题本 p03 · 扇形里的等腰直角',
      prompt: '扇形 AOB 中 ∠AOB=90°，P 为弧 AB 上一点，PC⊥OA 于 C，交 AB 于 D，PD=3，CD=2。求半径。<br><span class="muted small">第一步：先判断 △ACD 的形状。</span>',
      fields: [
        { type: 'choice', label: '△ACD 是', ans: 0, options: ['等腰直角三角形', '等边三角形', '含 30° 的直角三角形', '普通直角三角形'] },
        { type: 'num', label: 'AC =', ans: 2 }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="90" cy="180" r="90" fill="none" stroke="#1b2430" stroke-width="1.5"/><path d="M 90 180 L 90 90 A 90 90 0 0 1 180 180 Z" fill="none" stroke="#1b2430" stroke-width="1.5"/><line x1="180" y1="180" x2="90" y2="90" stroke="#e37400" stroke-width="1.2" stroke-dasharray="4 4"/><line x1="154" y1="116" x2="154" y2="180" stroke="#1b2430" stroke-width="1.5"/><path d="M 154 180 L 164 180 L 164 170" fill="none" stroke="#e37400" stroke-width="1.2"/><text x="80" y="193" font-size="14" font-family="serif">O</text><text x="184" y="186" font-size="14" font-family="serif">A</text><text x="80" y="84" font-size="14" font-family="serif">B</text><text x="158" y="110" font-size="14" font-family="serif">P</text><text x="158" y="178" font-size="13" font-family="serif">C</text><text x="158" y="158" font-size="13" font-family="serif">D</text>' },
      tip: 'OA=OB、∠AOB=90° ⟹ ∠OAB=45°；PC⊥OA ⟹ ∠ACD=90°，所以 △ACD 也是等腰直角。',
      explain: ['OA=OB、∠AOB=90° ⟹ ∠OAB=45°。', 'PC⊥OA ⟹ ∠ACD=90°，∠CAD=45° ⟹ △ACD 等腰直角，AC=CD=2。', '于是 PC=PD+DC=5、OC=R−2，在 Rt△OCP 列勾股：R²=(R−2)²+25 ⟹ R=29/4。'],
      kp: ['圆的基本性质', '等腰直角三角形']
    },
    {
      id: 'entry.t05', group: '圆与扇形', title: '错题本 p05 · 圆内证角平分线',
      prompt: 'AB 是 ⊙O 的直径，C、D 在 ⊙O 上，BC∥OD。求证：BD 平分 ∠ABC。<br><span class="muted small">第一步：两条依据先写出来。</span>',
      fields: [
        {
          type: 'choice', label: '∠ODB = ∠OBD 的依据', ans: 0,
          options: ['OD = OB，等边对等角', '同弧所对的圆周角相等', '直径所对的圆周角是直角', '平行线的同位角相等']
        },
        {
          type: 'choice', label: '∠ODB = ∠CBD 的依据', ans: 0,
          options: ['BC ∥ OD，内错角相等', 'BC ∥ OD，同位角相等', '同弧所对的圆周角相等', '等边对等角']
        }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="160" cy="110" r="80" fill="none" stroke="#1b2430" stroke-width="1.5"/><line x1="80" y1="110" x2="240" y2="110" stroke="#1b2430" stroke-width="1.5"/><line x1="240" y1="110" x2="221.3" y2="58.6" stroke="#1b2430" stroke-width="1.5"/><line x1="160" y1="110" x2="132.6" y2="34.8" stroke="#1b2430" stroke-width="1.5"/><line x1="240" y1="110" x2="132.6" y2="34.8" stroke="#1b2430" stroke-width="1.5"/><circle cx="160" cy="110" r="2.6" fill="#1b2430"/><text x="68" y="126" font-size="14" font-family="serif">A</text><text x="242" y="126" font-size="14" font-family="serif">B</text><text x="226" y="54" font-size="14" font-family="serif">C</text><text x="120" y="30" font-size="14" font-family="serif">D</text><text x="151" y="126" font-size="14" font-family="serif">O</text><path d="M 140.2 55.5 A 22 22 0 0 0 150.7 47.4" fill="none" stroke="#e37400" stroke-width="1.5"/><path d="M 214 110 A 26 26 0 0 1 218.7 95.1" fill="none" stroke="#e37400" stroke-width="1.5"/>' },
      tip: '先抓半径相等（等腰），再用平行线的内错角把角接起来。',
      explain: ['OD=OB ⟹ ∠ODB=∠OBD。', 'BC∥OD ⟹ ∠ODB=∠CBD（内错角）。', '所以 ∠OBD=∠CBD；O 在 AB 上，∠OBD 就是 ∠ABD，所以 BD 平分 ∠ABC。'],
      kp: ['圆的基本性质', '平行线与角']
    },
    {
      id: 'entry.t06', group: '圆与扇形', title: '错题本 p06 · 灯罩轴截面建模',
      prompt: '球形灯罩的轴截面：HF 过圆心且垂直底座 CD 于 F，AC=BD=1，CD=12，HF=31。<br><span class="muted small">第一步：垂径定理求 CF，再写 R 与 OF 的关系。</span>',
      fields: [
        { type: 'num', label: 'CF =', ans: 6 },
        {
          type: 'choice', label: '设半径 R、OF=d，则', ans: 0,
          options: ['R + d = 31', 'R − d = 31', '2R + d = 31', 'R + 2d = 31']
        }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<path d="M 127 194.5 A 85.8 85.8 0 1 1 193 194.5" fill="none" stroke="#1b2430" stroke-width="1.5"/><line x1="127" y1="200" x2="193" y2="200" stroke="#1b2430" stroke-width="1.5"/><line x1="127" y1="200" x2="127" y2="194.5" stroke="#1b2430" stroke-width="1.5"/><line x1="193" y1="200" x2="193" y2="194.5" stroke="#1b2430" stroke-width="1.5"/><line x1="160" y1="29.5" x2="160" y2="200" stroke="#1b2430" stroke-width="1.5"/><circle cx="160" cy="115.3" r="2.6" fill="#1b2430"/><path d="M 160 200 L 168 200 L 168 192" fill="none" stroke="#e37400" stroke-width="1.2"/><text x="154" y="24" font-size="14" font-family="serif">H</text><text x="166" y="111" font-size="14" font-family="serif">O</text><text x="152" y="216" font-size="14" font-family="serif">F</text><text x="106" y="191" font-size="13" font-family="serif">A</text><text x="198" y="191" font-size="13" font-family="serif">B</text><text x="114" y="215" font-size="13" font-family="serif">C</text><text x="198" y="215" font-size="13" font-family="serif">D</text>' },
      tip: 'HF 过圆心且垂直 CD → 垂径定理平分 CD；注意 HF 不是直径，是 R + d。',
      explain: ['垂径定理：CF=FD=½×12=6。', 'H、O、F 共线，HF=HO+OF=R+d=31。', '下一步：以 F 为原点，A(−6, 1)、O(0, d)，6²+(d−1)²=R²，代 d=31−R 得 R=15.6。'],
      kp: ['圆的基本性质', '垂径定理', '建模']
    },
    {
      id: 'entry.t08', group: '函数与图象', title: '错题本 p08 · 反比例 + 一次函数',
      prompt: '双曲线 y=k/x（x>0）上有一点 A(1, 5)，过 A 的直线 y=−mx+n 与该双曲线交于点 B，且 B 的纵坐标为 1。<br><span class="muted small">第一步：求 k 和 B 的坐标。</span>',
      fields: [
        { type: 'num', label: 'k =', ans: 5 },
        { type: 'num', label: 'B 的横坐标 =', ans: 5 }
      ],
      tip: '点在图象上就代入；先求 k，再用 y=1 反求 B 的横坐标。',
      explain: ['A(1, 5) 在 y=k/x 上 ⟹ k=5，即 y=5/x。', 'B 的纵坐标为 1：1=5/x ⟹ x=5，B(5, 1)。', '下一步：代 A、B 求 m、n，得 y=−x+6。'],
      kp: ['反比例函数', '待定系数法']
    },
    {
      id: 'entry.t11', group: '图形与变换', title: '错题本 p11 · 旋转题的等腰直角',
      prompt: '平行四边形 ABCD 中 ∠DAB=45°，DE⊥AB 于 E，DE=2√2，AE=2EB。<br><span class="muted small">第一步：先看 △ADE 是什么三角形。</span>',
      fields: [
        { type: 'choice', label: 'AE =', ans: 0, options: ['2√2', '2', '4', '2√3'] },
        { type: 'num', label: 'AD =', ans: 4 }
      ],
      tip: '∠DAE=45° 且 DE⊥AB ⟹ △ADE 是等腰直角三角形，AE=DE。',
      explain: ['DE⊥AB、∠DAE=45° ⟹ △ADE 等腰直角，AE=DE=2√2。', 'AD=√2·AE=√2×2√2=4；由 AE=2EB 得 EB=√2。', '下一步才是旋转：AE′=AE、AF′=AF、∠F′AE′=45°。'],
      kp: ['几何综合', '等腰直角三角形']
    },
    /* ---- 2026-11-14 老师反馈补的两道「第一步」：圆内接四边形对角互补、弦心距 + 连半径 ---- */
    {
      id: 'entry.t12', group: '圆与扇形', title: '圆内接四边形 · 对角互补第一步',
      prompt: '四边形 ABCD 内接于 ⊙O，∠A = 70°，∠B = 95°。<br><span class="muted small">第一步：先写哪条结论，再算 ∠C。</span>',
      fields: [
        {
          type: 'choice', label: '依据', ans: 0,
          options: ['圆内接四边形对角互补：∠A + ∠C = 180°', '圆内接四边形邻角互补：∠A + ∠B = 180°', '同弧所对的圆周角相等', '直径所对的圆周角是直角']
        },
        { type: 'num', label: '∠C =', ans: 110, unit: '°' }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="160" cy="110" r="82" fill="none" stroke="#1b2430" stroke-width="1.5"/><path d="M 160 192 L 82.9 82 L 145.8 29.2 L 237.1 82 Z" fill="none" stroke="#1b2430" stroke-width="1.5"/><circle cx="160" cy="110" r="2.6" fill="#1b2430"/><text x="153" y="208" font-size="14" font-family="serif">A</text><text x="66" y="86" font-size="14" font-family="serif">B</text><text x="139" y="21" font-size="14" font-family="serif">C</text><text x="242" y="86" font-size="14" font-family="serif">D</text><text x="152" y="126" font-size="13" font-family="serif">O</text><text x="150" y="166" font-size="11" font-family="serif" fill="#a15c00">70</text><text x="104" y="92" font-size="11" font-family="serif" fill="#a15c00">95</text>' },
      tip: '圆内接四边形：对角互补（∠A + ∠C、∠B + ∠D），不是邻角互补——这是最容易记混的一条。',
      explain: ['四边形 ABCD 内接于 ⊙O ⟹ 对角互补：∠A + ∠C = 180°。', '∠C = 180° − 70° = 110°。', '下一步同理：∠D = 180° − ∠B = 85°。'],
      kp: ['圆的基本性质', '圆内接四边形']
    },
    {
      id: 'entry.t13', group: '圆与扇形', title: '弦心距 + 连半径 · 垂径第一步',
      prompt: 'AB 是 ⊙O 的弦，AB = 16，圆心 O 到 AB 的距离 OM = 6。<br><span class="muted small">第一步：作什么辅助线？先求哪条线段？</span>',
      fields: [
        {
          type: 'choice', label: '第一步辅助线', ans: 0,
          options: ['过 O 作 OM ⊥ AB 于 M（弦心距），再连 OA', '连 OA、OB 构造等边三角形', '过 A 作 AB 的垂线', '延长 OM 交圆于 C，得直径']
        },
        { type: 'num', label: 'AM =', ans: 8 },
        { type: 'num', label: '半径 OA =', ans: 10 }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="160" cy="110" r="80" fill="none" stroke="#1b2430" stroke-width="1.5"/><line x1="91" y1="150" x2="229" y2="150" stroke="#1b2430" stroke-width="1.5"/><line x1="160" y1="110" x2="160" y2="150" stroke="#1b2430" stroke-width="1.5"/><line x1="160" y1="110" x2="91" y2="150" stroke="#e37400" stroke-width="1.2" stroke-dasharray="4 4"/><path d="M 160 150 L 170 150 L 170 140" fill="none" stroke="#e37400" stroke-width="1.2"/><circle cx="160" cy="110" r="2.6" fill="#1b2430"/><text x="80" y="166" font-size="14" font-family="serif">A</text><text x="232" y="166" font-size="14" font-family="serif">B</text><text x="152" y="103" font-size="14" font-family="serif">O</text><text x="153" y="166" font-size="13" font-family="serif">M</text>' },
      tip: '见弦 → 作弦心距 + 连半径，凑出直角三角形：OA² = OM² + AM²。',
      explain: ['OM ⊥ AB ⟹ AM = MB = ½AB = 8（垂径定理）。', '连 OA 得 Rt△OAM：OA = √(6² + 8²) = 10。', '套路：弦长、弦心距、半径三个量，知二求一。'],
      kp: ['圆的基本性质', '垂径定理']
    },
    /* ---- 2026-11-19 补：孩子反馈「扇形、弧、圆锥有点难」，把展开图和公式选择做成第一步 ---- */
    {
      id: 'entry.t21', group: '圆与扇形', title: '圆锥展开图 · 第一步',
      prompt: '圆锥的底面半径为 3，母线长为 5。<br><span class="muted small">第一步：侧面展开图是扇形——先写它的半径和弧长。</span>',
      fields: [
        { type: 'num', label: '扇形半径（母线）=', ans: 5 },
        { type: 'num', label: '扇形弧长 = kπ，k =', ans: 6 }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<line x1="72" y1="108" x2="27" y2="168" stroke="#1b2430" stroke-width="1.5"/><line x1="72" y1="108" x2="117" y2="168" stroke="#1b2430" stroke-width="1.5"/><ellipse cx="72" cy="168" rx="45" ry="10" fill="none" stroke="#1b2430" stroke-width="1.2"/><path d="M 232 166 L 160.7 189.2 A 75 75 0 1 1 303.3 189.2 Z" fill="none" stroke="#1b2430" stroke-width="1.5"/><circle cx="72" cy="108" r="2.6" fill="#1b2430"/><circle cx="232" cy="166" r="2.6" fill="#1b2430"/><text x="62" y="102" font-size="13" font-family="serif">A</text><text x="24" y="132" font-size="12" font-family="serif" fill="#a15c00">l = 5</text><text x="74" y="188" font-size="12" font-family="serif" fill="#a15c00">r = 3</text><text x="238" y="162" font-size="13" font-family="serif">O</text>' },
      tip: '圆锥侧面展开：扇形半径 = 母线 l，扇形弧长 = 底面周长 2πr。',
      explain: ['展开图是扇形：半径就是母线 5；弧长等于底面圆的周长 2πr = 6π。',
        '所以 k = 6；下一步用 θ = 360r/l 求圆心角：360×3÷5 = 216°。'],
      kp: ['圆的基本性质', '圆锥的侧面积']
    },
    {
      id: 'entry.t22', group: '圆与扇形', title: '扇形面积 · 用哪个公式',
      prompt: '扇形 AOB 中，∠AOB = 120°，半径 OA = 6。<br><span class="muted small">第一步：选面积公式，再算。</span>',
      fields: [
        { type: 'choice', label: '用哪个公式', ans: 0, options: ['S = nπr²/360', 'S = πrl', 'S = πr²', 'S = 2πr'] },
        { type: 'num', label: '面积 = kπ，k =', ans: 12 }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="160" cy="170" r="95" fill="none" stroke="#1b2430" stroke-width="1.5"/><path d="M 160 170 L 78 122 A 95 95 0 0 1 242 122 Z" fill="none" stroke="#1b2430" stroke-width="1.5"/><circle cx="160" cy="170" r="2.6" fill="#1b2430"/><path d="M 160 170 L 190 140 A 38 38 0 0 1 205 150" fill="none" stroke="#e37400" stroke-width="1.2"/><text x="152" y="186" font-size="13" font-family="serif">O</text><text x="66" y="118" font-size="14" font-family="serif">A</text><text x="246" y="118" font-size="14" font-family="serif">B</text><text x="190" y="152" font-size="11" fill="#a15c00">120</text><text x="118" y="150" font-size="12" fill="#a15c00">6</text>' },
      tip: '给圆心角用 S = nπr²/360；给弧长用 S = ½lr；两个公式可以互相推。',
      explain: ['已知圆心角 120°、半径 6，用 S = nπr²/360。',
        'S = 120 × π × 36 ÷ 360 = 12π，所以 k = 12。',
        '同一题的弧长 l = 120π×6/180 = 4π，用 S = ½lr = ½×4π×6 = 12π，两个公式结果一致。'],
      kp: ['圆的基本性质', '扇形面积']
    },
    {
      id: 'entry.w12q7', group: '圆与扇形', no: '7', title: '7 网格弧长 · 第一步',
      prompt: '5×4 网格中每格边长 1，经过格点 A、B、E 的圆弧与线段 BC 交于 D，AB² = 1²+4²，AC² = 1²+4²，BC² = 5²+3²。<br><span class="muted small">第一步：判断 △ABC 的形状，再看弧所对的圆周角。</span>',
      fields: [
        { type: 'num', label: 'AB² =', ans: 17 },
        { type: 'choice', label: '△ABC 是', ans: 0, options: ['等腰直角三角形', '等边三角形', '直角但非等腰', '钝角三角形'] }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<g stroke="#c9d2dd" stroke-width="0.9"><line x1="50" y1="20" x2="50" y2="180"/><line x1="90" y1="20" x2="90" y2="180"/><line x1="130" y1="20" x2="130" y2="180"/><line x1="170" y1="20" x2="170" y2="180"/><line x1="210" y1="20" x2="210" y2="180"/><line x1="250" y1="20" x2="250" y2="180"/><line x1="50" y1="20" x2="250" y2="20"/><line x1="50" y1="60" x2="250" y2="60"/><line x1="50" y1="100" x2="250" y2="100"/><line x1="50" y1="140" x2="250" y2="140"/><line x1="50" y1="180" x2="250" y2="180"/></g><path d="M 90 20 A 82.46 82.46 0 0 0 250 60" fill="none" stroke="#1b2430" stroke-width="1.7"/><line x1="50" y1="180" x2="250" y2="60" stroke="#1b2430" stroke-width="1.4"/><circle cx="90" cy="20" r="3" fill="#e37400"/><circle cx="250" cy="60" r="3" fill="#e37400"/><circle cx="50" cy="180" r="3" fill="#e37400"/><circle cx="90" cy="60" r="3" fill="#e37400"/><circle cx="150" cy="120" r="3" fill="#e37400"/><text x="80" y="14" font-size="14" font-family="serif">A</text><text x="254" y="56" font-size="14" font-family="serif">B</text><text x="32" y="196" font-size="14" font-family="serif">C</text><text x="76" y="56" font-size="14" font-family="serif">E</text><text x="142" y="138" font-size="14" font-family="serif">D</text>' },
      tip: '勾股定理算出三边平方，看 AB²+AC² 与 BC² 的关系；等腰 + 直角 ⟹ 底角 45°。',
      explain: ['AB² = 1 + 16 = 17，AC² = 1 + 16 = 17，BC² = 25 + 9 = 34。',
        'AB² + AC² = 34 = BC² 且 AB = AC ⟹ △ABC 是等腰直角三角形，∠ABC = 45°。',
        '弧 AD 所对圆周角 45° ⟹ 圆心角 90°；由网格 AE 竖直、EB 水平得 ∠AEB = 90°，所以 AB 是直径，R = √17/2，弧长 = √17π/4。'],
      kp: ['圆的基本性质', '弧长', '勾股定理']
    },
    {
      id: 'entry.w12q12', group: '图形与变换', no: '12', title: '12 关联圆 · 建系第一步',
      prompt: '若一条线段上所有的点都在某个圆的圆内或圆上，就称这个圆是这条线段的「关联圆」。如图，∠MON = 45°，OP = 3，OA = AB = 2√2，以点 P 为旋转中心把线段 AB 逆时针旋转 90° 得到线段 CD。<br><span class="muted small">第一步：以 O 为原点、ON 为 x 轴建系，写出 A、P 的坐标；第二步：旋转后定出 C 的位置。</span>',
      fields: [
        { type: 'num', label: 'A 的横坐标 = k√2，k =', ans: 2 },
        { type: 'choice', label: 'P 的坐标是', ans: 0,
          options: ['(3√2/2, 3√2/2)', '(3, 3)', '(3√2, 3√2)', '(3/2, 3/2)'] },
        { type: 'choice', label: '旋转后 C 的坐标是', ans: 0,
          options: ['(3√2, 2√2)', '(3√2, 4√2)', '(2√2, 3√2)', '(4√2, 3√2)'] }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<line x1="30" y1="200" x2="300" y2="200" stroke="#1b2430" stroke-width="1.3"/><line x1="30" y1="200" x2="210" y2="20" stroke="#1b2430" stroke-width="1.3"/><polygon points="190,200 184,204 188,196" fill="#1b2430"/><polygon points="218,28 212,38 210,28" fill="#1b2430"/><line x1="90" y1="200" x2="100" y2="200" stroke="#1b2430" stroke-width="4"/><line x1="100" y1="200" x2="110" y2="200" stroke="#1b2430" stroke-width="4"/><circle cx="165" cy="165" r="60" fill="none" stroke="#1b2430" stroke-width="1.3"/><circle cx="128" cy="128" r="3" fill="#1b2430"/><circle cx="106" cy="182" r="3" fill="#1b2430"/><circle cx="145" cy="106" r="3" fill="#1b2430"/><circle cx="193" cy="146" r="3" fill="#1b2430"/><text x="20" y="216" font-size="15" font-family="serif">O</text><text x="90" y="218" font-size="15" font-family="serif">A</text><text x="106" y="218" font-size="15" font-family="serif">B</text><text x="118" y="132" font-size="15" font-family="serif">P</text><text x="196" y="110" font-size="15" font-family="serif">D</text><text x="140" y="102" font-size="15" font-family="serif">C</text><text x="150" y="172" font-size="15" font-family="serif">E</text><text x="214" y="32" font-size="15" font-family="serif">M</text><text x="292" y="218" font-size="15" font-family="serif">N</text>' },
      tip: 'ON 当 x 轴、OM 当 45° 线：A 在 x 轴上所以纵坐标 0；P 在 45° 线上所以横纵坐标相等，2t² = 3²。',
      explain: ['以 O 为原点、ON 为 x 轴建系：A(2√2, 0)，B(4√2, 0)，中点 T(3√2, 0)。',
        'P 在射线 OM 上（∠PON = 45°）⟹ 横纵坐标相等，设 P(t, t)，2t² = 3² ⟹ P(3√2/2, 3√2/2)。',
        '绕 P 逆时针旋转 90°：T(3√2, 0) → Q(3√2, 3√2)；又 AT = TB = √2，故 QC = QD = √2，得 C(3√2, 2√2)、D(3√2, 4√2)。',
        '下一步：E 在射线 OM 上设 E(m, m)，令 ED = 2、EC = 2 求两个临界点，即得 7−√3 ≤ OE ≤ 5+√3。'],
      kp: ['图形的变换', '旋转', '新定义']
    },
    {
      id: 'entry.w12q16', group: '圆与扇形', no: '16', title: '16(1) 圆弧拱桥 · 求半径第一步',
      prompt: '圆弧形桥拱跨度 AC = 40 m，拱高 BD = 10 m。设所在圆半径为 R。<br><span class="muted small">第一步：由垂径定理写出半跨度与圆心到弦的距离，再列勾股。</span>',
      fields: [
        { type: 'num', label: '半跨度 AD =', ans: 20, unit: 'm' },
        { type: 'choice', label: '圆心到弦的距离 OD =', ans: 0, options: ['R − 10', 'R + 10', '10 − R', '20'] },
        { type: 'num', label: '由 R² = 20² + (R−10)² 解得 R =', ans: 25 }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<path d="M 40 170 A 150 150 0 0 1 280 170" fill="none" stroke="#1b2430" stroke-width="1.8"/><line x1="40" y1="170" x2="280" y2="170" stroke="#1b2430" stroke-width="1.2"/><line x1="160" y1="110" x2="160" y2="170" stroke="#e37400" stroke-width="1.3" stroke-dasharray="4 4"/><circle cx="160" cy="260" r="2.6" fill="#1b2430"/><text x="32" y="188" font-size="13" font-family="serif">A</text><text x="282" y="188" font-size="13" font-family="serif">C</text><text x="153" y="104" font-size="13" font-family="serif">B</text><text x="153" y="186" font-size="13" font-family="serif">D</text><text x="151" y="278" font-size="13" font-family="serif">O</text><text x="92" y="186" font-size="11" fill="#a15c00">40</text><text x="168" y="145" font-size="11" fill="#a15c00">10</text>' },
      tip: '跨度的一半是 20；圆心在拱顶下方，弦心距 = R − 拱高 = R − 10。',
      explain: ['垂径定理：D 是 AC 中点，AD = 40/2 = 20。',
        '圆心 O 在 BD 所在直线上，OD = OB − BD = R − 10。',
        'Rt△ODA：OA² = OD² + AD² ⟹ R² = (R−10)² + 20² ⟹ 20R = 500 ⟹ R = 25。'],
      kp: ['圆的基本性质', '垂径定理', '拱桥建模']
    },
    {
      id: 'entry.w12q17a', group: '函数与解析式', no: '附加', title: '附加(2) 等腰三角形 · 分类第一步',
      prompt: 'a=1、c=9 时抛物线为 y=(x−3)²，顶点 D(3,0)，与 y 轴交于 C(0,9)。点 P 在对称轴 x=3 上，设 P(3,p)。<br><span class="muted small">第一步：写出 CD²，并判断要分几种情况。</span>',
      fields: [
        { type: 'num', label: 'CD² =', ans: 90 },
        { type: 'choice', label: '△CDP 等腰要分几种情况', ans: 0,
          options: ['3 种：CP=DP、CP=CD、DP=CD', '2 种', '1 种', '4 种'] }
      ],
      tip: '等腰三角形任意两边都可能相等，三条边两两组合共 3 种；别漏掉「CD 作腰」的情况。',
      explain: ['C(0,9)、D(3,0) ⟹ CD² = 3² + 9² = 90。',
        '设 P(3,p)：CP² = 3² + (p−9)² = p²−18p+90，DP² = p²。',
        '① CP=DP ⟹ p=5；② CP=CD ⟹ p=18（p=0 舍）；③ DP=CD ⟹ p=±3√10。'],
      kp: ['二次函数', '等腰三角形存在性']
    },
    {
      id: 'entry.w12q17b', group: '函数与解析式', no: '附加', title: '附加(3) 含参取值范围 · 第一步',
      prompt: '由对称轴 x=3 得 b=−6a；由交点条件得 c=9a+6，于是 y = ax²−6ax+9a+6 = a(x−3)²+6（a>0）。<br><span class="muted small">第一步：写出顶点纵坐标，判断 0<x<5 上离对称轴最远的是哪一端。</span>',
      fields: [
        { type: 'num', label: '顶点纵坐标（最小值）=', ans: 6 },
        { type: 'choice', label: '0<x<5 上 y 最大出现在', ans: 0,
          options: ['x→0（离对称轴 3 个单位，取不到）', 'x=5', 'x=3', 'x→5（取不到）'] }
      ],
      tip: '开口向上，顶点取最小值；离对称轴越远函数值越大。x=0 距 3、x=5 距 2，所以 x→0 最大但取不到。',
      explain: ['y = a(x−3)²+6，顶点 (3,6)，最小值 6（x=3 在区间内）。',
        'x∈(0,5) 时 x=0 离对称轴 3 个单位、x=5 离 2 个单位，故 x→0 时 y→9a+6 但取不到。',
        '所以 6 ≤ y < 9a+6：左端闭（顶点取得到）、右端开（x=0 取不到）。'],
      kp: ['二次函数', '取值范围']
    },
    {
      id: 'entry.w12q15', group: '圆与扇形', no: '15', title: '15(2) 等边三角形外接圆 · 半径第一步',
      prompt: '△ABC 为等边三角形，边长 AB = 6√3，⊙O 是它的外接圆。<br><span class="muted small">第一步：先定圆心角，再求半径 R——这是 15(2) 的前两个得分点。</span>',
      fields: [
        {
          type: 'choice', label: '圆心角 ∠AOB =', ans: 0,
          options: ['120°', '60°', '90°', '180°']
        },
        { type: 'num', label: '外接圆半径 R =', ans: 6 }
      ],
      fig: { w: 320, h: 220, need: 1, svg: '<circle cx="160" cy="131" r="98" fill="none" stroke="#1b2430" stroke-width="1.5"/><path d="M 160 35 L 75 180 L 245 180 Z" fill="none" stroke="#1b2430" stroke-width="1.5"/><circle cx="160" cy="131" r="2.6" fill="#e37400"/><text x="153" y="28" font-size="14" font-family="serif">A</text><text x="60" y="197" font-size="14" font-family="serif">B</text><text x="249" y="197" font-size="14" font-family="serif">C</text><text x="166" y="128" font-size="13" font-family="serif">O</text><text x="100" y="118" font-size="12" fill="#a15c00">6sqrt(3)</text>' },
      tip: '外心是两条边垂直平分线的交点；等边三角形把圆周三等分，所以 ∠AOB = 360°/3 = 120°。',
      explain: ['作 OD ⊥ AB 于 D：垂径定理得 BD = ½AB = 3√3；外心角 ∠AOB = 2∠C = 120°，所以 ∠BOD = 60°。',
        '在 Rt△BOD 中，OB = BD/sin60° = 3√3 ÷ (√3/2) = 6，即外接圆半径 R = 6。',
        '下一步：弧 AB = 120π×6/180 = 4π；别把圆心角写成 60°（那是圆周角 ∠C）。'],
      kp: ['圆的基本性质', '三角形外接圆', '弧长']
    },
    /* —— 11.25 圆2 周三练习卷的三道解答题：各取前 1–2 个得分点（2026-11-27） —— */
    {
      id: 'entry.w13q16', group: '圆与扇形', no: '16', title: '16 平行四边形 + 圆 · 等弧与半径',
      prompt: '以平行四边形 ABCD 的顶点 A 为圆心、AB 为半径作圆，分别交 AD、BC 于点 E、F，延长 BA 交 ⊙A 于点 G。' +
        '<br>四边形 ABFE 是菱形，BG = 8。<span class="muted small">第一步：证 弧GE = 弧EF 靠哪两个角？半径是多少？</span>',
      fields: [
        {
          type: 'choice', label: '证 弧GE = 弧EF，关键是证', ans: 0,
          options: ['∠GAE = ∠EAF', 'GA = AF', '∠AGE = ∠AFE', 'AE ⊥ BF']
        },
        { type: 'num', label: '半径 AB =', ans: 4 }
      ],
      tip: '弧等要靠圆心角等：AB = AF ⟹ 等腰；AD ∥ BC ⟹ 内错角/同位角；菱形 + BG = 8 ⟹ BG = 2AB。',
      explain: ['AB = AF（同圆半径）⟹ ∠ABF = ∠AFB；AD ∥ BC ⟹ ∠GAE = ∠ABF、∠EAF = ∠AFB。',
        '所以 ∠GAE = ∠EAF ⟹ 弧GE = 弧EF。',
        '菱形 ABFE ⟹ AB = AF = BF；G、A、B 共线且 AG = AB，BG = 2AB = 8 ⟹ 半径 4。'],
      kp: ['弧、弦、圆心角', '平行四边形与菱形', '等腰三角形']
    },
    {
      id: 'entry.w13q17', group: '圆与扇形', no: '17', title: '17 BC 为直径 · 90° 与 30°',
      prompt: '△ABC 中 ∠A = 60°，以 BC 为直径的 ⊙O 交边 AB、AC 于 D、E。' +
        '<br><span class="muted small">第一步：连 CD，先把直径给出的直角和 30° 写出来。</span>',
      fields: [
        { type: 'num', label: '∠ADC =', ans: 90, unit: '°' },
        { type: 'num', label: '∠ACD =', ans: 30, unit: '°' },
        {
          type: 'choice', label: '圆心角 ∠DOE =', ans: 0,
          options: ['60°（= 2∠DCE）', '30°（= ∠DCE）', '120°', '90°']
        }
      ],
      tip: '见直径先连出 90°：∠BDC = 90° ⟹ ∠ADC = 90°；再用 ∠A = 60° 得 30°；圆心角是同弧圆周角的两倍。',
      explain: ['BC 是直径 ⟹ ∠BDC = 90°，所以 ∠ADC = 90°。',
        'Rt△ADC 中 ∠A = 60° ⟹ ∠ACD = 30°。',
        '同弧 DE：∠DOE = 2∠DCE = 2∠ACD = 60° ⟹ △ODE 等边。'],
      kp: ['直径所对的圆周角', '圆心角与圆周角', '三角形内角和']
    },
    {
      id: 'entry.w13q18', group: '圆与扇形', no: '18', title: '附加题 18 · 直角与 45°',
      prompt: 'AB 是 ⊙O 的直径，点 C 在 ⊙O 上（不与 A、B 重合），CD 平分 ∠ACB 交 ⊙O 于 D。' +
        '<br><span class="muted small">第一步：直径给 90°、角平分线给 45°，再定 AD 与 BD 的关系——这是附加题白送的 4 分。</span>',
      fields: [
        { type: 'num', label: '∠ACB =', ans: 90, unit: '°' },
        { type: 'num', label: '∠ACD =', ans: 45, unit: '°' },
        {
          type: 'choice', label: 'AD 与 BD 的关系是', ans: 0,
          options: ['AD = BD', 'AD = 2BD', 'BD = 2AD', '不能确定']
        }
      ],
      tip: 'AB 是直径 ⟹ ∠ACB = 90°；CD 平分 ⟹ 两个 45°；同弧（或等角对等弦）得 AD = BD。',
      explain: ['AB 是直径 ⟹ ∠ACB = 90°（直径所对的圆周角是直角）。',
        'CD 平分 ∠ACB ⟹ ∠ACD = ∠BCD = 45°。',
        '等角对等弦（或同弧所对的弦相等）⟹ AD = BD。',
        '顺带：∠ADB = 90°，所以 △ADB 是等腰直角三角形，AB = √2·AD。'],
      kp: ['直径所对的圆周角', '角平分线', '等角对等弦']
    },
    /* ---- 2026-12-02 周三练习的大题前两步（隐圆 / 尺规 / 切线证明 / 旋转全等 / 分类讨论） ---- */
    {
      id: 'entry.m1202q13', group: '圆与扇形', no: '13', title: '13 隐圆轨迹 · 最短距离',
      prompt: 'Rt△ABC 中 ∠ABC = 90°，AB = BC = 6，P 在三角形内部且 ∠PAB = ∠PBC。' +
        '<br><span class="muted small">第一步：认出 P 的轨迹；再求 CP 最小值 √K − m 里的 K。</span>',
      fields: [
        {
          type: 'choice', label: 'P 的轨迹是', ans: 0,
          options: ['以 AB 为直径的圆（去掉端点）', '以 BC 为直径的圆', 'AB 的垂直平分线', '以 C 为圆心、CB 为半径的圆']
        },
        { type: 'num', label: 'K =', ans: 45 }
      ],
      tip: '∠PAB = ∠PBC 且 ∠ABC = 90° ⟹ ∠APB = 90° ⟹ P 在以 AB 为直径的圆上。',
      explain: ['∠PAB = ∠PBC = 90° − ∠PBA，所以 ∠APB = 90°，P 在以 AB 为直径的圆上（圆心 M 是 AB 中点，半径 3）。',
        'CM = √(3² + 6²) = √45 = 3√5，CP 最小 = CM − 半径 = √45 − 3，所以 K = 45。',
        '下一步：m = 3，最小值 3√5 − 3。'],
      kp: ['隐圆（辅助圆）', '最短路径', '圆周角定理']
    },
    {
      id: 'entry.m1202q15', group: '圆与扇形', no: '15', title: '15 尺规作圆 · 切线判定',
      prompt: 'Rt△ABC 中 ∠C = 90°，AD 平分 ∠BAC 交 BC 于 D。要作一个 ⊙O 经过 A、D，且圆心 O 在 AB 上。' +
        '<br><span class="muted small">不写作法，但先说清圆心怎么找、BC 与圆是什么关系。</span>',
      fields: [
        {
          type: 'choice', label: '圆心 O 的找法', ans: 0,
          options: ['作 AD 的垂直平分线，与 AB 的交点', '作 ∠A 的平分线与 AB 的交点', '过 D 作 BC 的垂线与 AB 的交点', '直接取 AB 的中点']
        },
        {
          type: 'choice', label: 'BC 与 ⊙O 的位置关系', ans: 0,
          options: ['相切', '相交', '相离', '不能确定']
        }
      ],
      tip: '圆过 A、D ⟹ OA = OD ⟹ O 在 AD 的垂直平分线上；又 O 在 AB 上，两线交点就是圆心。',
      explain: ['O 同时满足 OA = OD（在 AD 中垂线上）与 O ∈ AB，作图痕迹保留这两条线即可。',
        'OA = OD ⟹ ∠ODA = ∠OAD = ∠DAC ⟹ OD ∥ AC；又 AC ⊥ BC，所以 OD ⊥ BC。',
        'OD 是半径且垂直于 BC 于 D，所以 BC 是 ⊙O 的切线。'],
      kp: ['尺规作图', '切线的判定', '角平分线']
    },
    {
      id: 'entry.m1202q16a', group: '圆与扇形', no: '16', title: '16(1) 切线证明第一步',
      prompt: 'AB 是 ⊙O 的直径，C 是弧 EB 的中点，CD ⊥ AE 于 D，延长 DC 交 AB 延长线于 F。' +
        '<br><span class="muted small">要证 CD 是切线，连 OC 以后先证什么？弧中点又能给出什么？</span>',
      fields: [
        {
          type: 'choice', label: '连 OC 后要证', ans: 0,
          options: ['OC ⊥ CD（即 OC ⊥ DF）', 'OC ∥ CD', 'OC = CD', '∠OCD = 45°']
        },
        {
          type: 'choice', label: 'C 是弧 EB 中点 ⟹', ans: 0,
          options: ['∠EAC = ∠BAC', 'AE = EB', 'AC = CB', '∠EAB = 90°']
        }
      ],
      tip: '弧中点给等弧 ⟹ 等圆周角；再用 OA = OC 得等腰，把两条角相等接成 AE ∥ OC。',
      explain: ['弧 EC = 弧 BC ⟹ ∠EAC = ∠BAC；OA = OC ⟹ ∠BAC = ∠OCA，所以 ∠EAC = ∠OCA ⟹ AE ∥ OC。',
        'CD ⊥ AE ⟹ ∠ADC = 90°；由 AE ∥ OC 得 ∠OCF = ∠ADC = 90°，即 OC ⊥ DF。',
        'OC 是半径且垂直于 CD，所以 CD 是 ⊙O 的切线。'],
      kp: ['切线的判定', '弧、弦、圆心角', '平行线的判定']
    },
    {
      id: 'entry.m1202q16b', group: '圆与扇形', no: '16', title: '16(2) 矩形取线段',
      prompt: '承接上题，DE = 1，DC = 2。连接 BE 交 OC 于 H，四边形 DEHC 是矩形。' +
        '<br><span class="muted small">先把矩形给的相等线段写出来——半径方程就靠它们。</span>',
      fields: [
        { type: 'num', label: 'CH =', ans: 1 },
        { type: 'num', label: 'BH =', ans: 2 }
      ],
      tip: '矩形对边相等：CH = DE，EH = DC；又 AB 是直径，∠AEB = 90°，配合 OC ⊥ DF 可证 EH = BH。',
      explain: ['矩形 DEHC ⟹ CH = DE = 1，EH = DC = 2。',
        'AB 是直径 ⟹ ∠AEB = 90° ⟹ BE ⊥ AE；又 CD ⊥ AE ⟹ BE ∥ CD。OC ⊥ CD ⟹ OC ⊥ BE，H 是垂足，由垂径定理 BH = EH = 2。',
        '下一步：设半径 r，则 OH = r − CH = r − 1，在 Rt△OBH 中 r² = (r − 1)² + 2²，解得 r = 2.5。'],
      kp: ['矩形', '勾股定理', '圆的半径']
    },
    {
      id: 'entry.m1202q17', group: '圆与扇形', no: '17', title: '17(1) 垂直平分 + 矩形',
      prompt: 'A、B、C、D 在 ⊙O 上，AC 是直径，AB = BD，切线 BE 交 DC 延长线于 E。' +
        '<br><span class="muted small">连接 BO 并延长交 AD 于 H：BO 与 AD 什么关系？矩形又给出哪条线段？</span>',
      fields: [
        {
          type: 'choice', label: 'BO 与 AD 的关系', ans: 0,
          options: ['BO 垂直平分 AD', 'BO ∥ AD', 'BO = AD', 'BO 平分 ∠ABD']
        },
        { type: 'num', label: 'DH = BE =', ans: 5, unit: '' }
      ],
      tip: 'AB = BD 说明 B 在 AD 中垂线上；OA = OD 说明 O 也在 AD 中垂线上，两点定直线。',
      explain: ['AB = BD 且 OA = OD ⟹ BO 是 AD 的垂直平分线，∠BHD = 90°。',
        'BE 是切线 ⟹ OB ⊥ BE；AC 是直径 ⟹ ∠ADC = 90°。三个直角凑出矩形 BEDH，所以 ∠E = 90°（BE ⊥ DE）且 DH = BE = 5。',
        '下一步：BD = 5√6，Rt△BDH 中 BH = √125 = 5√5，再用 OD = OB 解出半径 3√5。'],
      kp: ['垂直平分线', '切线的性质', '矩形']
    },
    {
      id: 'entry.m1202q18a', group: '圆与扇形', no: '18', title: '18(1) 旋转 90° 构造全等',
      prompt: 'BC 是 ⊙O 的直径，A 在圆上且 AB = AC。D 在直径 BC 上，AD 绕 A 顺时针旋转 90° 得 AE。' +
        '<br><span class="muted small">要证 BD² + CD² = DE²，第一步证 △EAB ≌ △DAC：依据是什么？</span>',
      fields: [
        {
          type: 'choice', label: '全等的依据', ans: 0,
          options: ['SAS', 'ASA', 'AAS', 'SSS']
        },
        { type: 'num', label: '∠EBD =', ans: 90, unit: '°' }
      ],
      tip: '∠EAD = ∠BAC = 90° ⟹ ∠EAB = ∠DAC；再配 AE = AD、AB = AC，就是 SAS。',
      explain: ['旋转给 AE = AD、∠EAD = 90°；直径给 ∠BAC = 90°，所以 ∠EAB = ∠DAC。',
        'AE = AD、AB = AC、∠EAB = ∠DAC ⟹ △EAB ≌ △DAC（SAS），得 BE = CD、∠ABE = ∠C = 45°。',
        '∠EBD = ∠EBA + ∠ABD = 45° + 45° = 90°，Rt△EBD 中 DE² = BE² + BD² = CD² + BD²。'],
      kp: ['旋转', '全等三角形', '勾股定理']
    },
    {
      id: 'entry.m1202q18b', group: '圆与扇形', no: '18', title: '18(2)(3) 分类讨论结论',
      prompt: '同样是 AB = AC、∠ADB = 45°，D 的位置不同，结论完全不同。' +
        '<br><span class="muted small">① D 在直径 BC 上；② D 在圆外；③ D 在圆上。三组结论选正确的一组。</span>',
      fields: [
        {
          type: 'choice', label: '正确的三组结论', ans: 0,
          options: [
            'BD²+CD²=DE²；CD²=2AD²+BD²；BD±CD=√2AD',
            'BD²+CD²=AD²；CD²=2BD²+AD²；BD±CD=2AD',
            'BD²+CD²=DE²；CD²=2AD²−BD²；BD+CD=AD',
            'BD+CD=DE；CD²=BD²−2AD²；BD±CD=√2AD'
          ]
        },
        {
          type: 'choice', label: '第②种情形 △ADE 是', ans: 0,
          options: ['等腰直角三角形', '等边三角形', '等腰但非直角', '直角但非等腰']
        }
      ],
      tip: '三种位置画三张图：①旋转构造全等；②延长 DB 交圆于 E；③过 A 作 AE ⊥ AD。核心都是「45° + 等腰直角 + 全等」。',
      explain: ['① D 在线段 BC 上：△EAB ≌ △DAC，BE = CD，∠EBD = 90° ⟹ BD² + CD² = DE²。',
        '② D 在圆外：延长 DB 交圆于 E，△DAB ≌ △EAC ⟹ BD = CE；△ADE 等腰直角，DE² = 2AD²；Rt△BEC 中 CD² = DE² + CE² = 2AD² + BD²。',
        '③ D 在圆上：过 A 作 AE ⊥ AD，△AED 等腰直角，DE = √2AD，EB = CD；D 在两端弧上分别得 BD + CD = √2AD 或 BD − CD = √2AD。'],
      kp: ['分类讨论', '全等三角形', '勾股定理']
    },
    /* ---- 2026-12-12 九上期末卷 + 第15周练习：3 个新得分点 ---- */
    {
      id: 'entry.q122a', group: '圆与扇形', no: '22', title: '22(1) 斜边中线启动旋转探究',
      prompt: '在 Rt△ABC 中 ∠ACB = 90°，∠ABC = 30°，CE 是斜边 AB 上的中线。<br><span class="muted small">第一步：用「直角三角形斜边中线 = 斜边一半」把 CE 和 AC 连起来。</span>',
      fields: [
        { type: 'choice', label: 'CE 与 AC 的关系是', options: ['CE = AC', 'CE = ½AC', 'CE = 2AC', '无法判断'], ans: 0 },
        { type: 'num', label: '填：CE = AB ×', ans: 0.5 }
      ],
      tip: '30° 直角三角形里 AB = 2AC，而斜边中线 CE = AB/2，两式一比就得到 CE = AC——这是后面旋转探究的起点。',
      explain: ['30° 所对的直角边是斜边的一半：AC = AB/2。',
        '直角三角形斜边上的中线等于斜边的一半：CE = AB/2。',
        '所以 CE = AC。后面把 △ACE 看成等边三角形，才接得上旋转 60° 的全等。'],
      kp: ['直角三角形', '斜边中线', '旋转探究']
    },
    {
      id: 'entry.q123a', group: '函数与解析式', no: '23', title: '23(1) 抛物线待定系数',
      prompt: '抛物线 y = ax² + bx + 3 与 x 轴交于 A(−2, 0)、B(6, 0)。<br><span class="muted small">第一步：把两个交点代进去，得关于 a、b 的方程组。</span>',
      fields: [
        { type: 'num', label: 'a =', ans: -0.25 },
        { type: 'num', label: 'b =', ans: 1 }
      ],
      tip: '与 x 轴的两个交点就是方程 ax²+bx+3=0 的两根；代点比列韦达更快，别漏掉常数项 3。',
      explain: ['代 x = −2：4a − 2b + 3 = 0。', '代 x = 6：36a + 6b + 3 = 0。',
        '解方程组：a = −1/4，b = 1。所以抛物线是 y = −¼x² + x + 3。'],
      fig: { type: 'parabola', a: -0.25, h: 2, k: 4,
             dots: [[-2, 0, 'A'], [6, 0, 'B'], [0, 3, 'C']] },
      kp: ['二次函数', '待定系数法']
    },
    {
      id: 'entry.w15q15a', group: '圆与扇形', no: '15', title: '15(2) 三点定圆启动',
      prompt: '抛物线 y = −x² + 2x + 3 与 x 轴交于 A、B（A 在左），与 y 轴交于 C。<br><span class="muted small">第一步：写出 A、B、C 三点坐标；圆心在 AB 的中垂线上。</span>',
      fields: [
        { type: 'num', label: 'A 的横坐标 =', ans: -1 },
        { type: 'num', label: 'B 的横坐标 =', ans: 3 },
        { type: 'num', label: 'C 的纵坐标 =', ans: 3 }
      ],
      tip: '三点定圆先找两条边的中垂线：AB 在 x 轴上，其中垂线就是 x = 1；再让圆心到 C 的距离等于到 A 的距离。',
      explain: ['令 y = 0：−x² + 2x + 3 = 0 ⟹ x = −1 或 3，所以 A(−1, 0)、B(3, 0)。',
        '令 x = 0：y = 3，所以 C(0, 3)。',
        'AB 中垂线是 x = 1，设圆心 (1, t)：到 A 的距离² = 4 + t²，到 C 的距离² = 1 + (t − 3)²。',
        '令两式相等得 t = 1，圆心 (1, 1)、半径 √5——后面「以 BP 为直径的圆与 y 轴相切」就从这个圆心出发。'],
      kp: ['二次函数', '三点定圆', '中垂线']
    },
    {
      id: 'entry.simthreepoint', group: '相似与比例线段', no: '16', title: '三点定形·写第一组比例式',
      prompt: '在▱ABCD 中，E 是 AB 延长线上的一点，DE 交 BC 于点 F。<br><span class="muted small">三点定形：先找出相似三角形，再写出第一组比例式。</span>',
      fields: [
        { type: 'choice', label: '由 AB∥CD 得哪两个三角形相似？', ans: 0,
          options: ['△DCF ∽ △EAD', '△DCF ∽ △EDA', '△DFC ∽ △EAD', '不相似'] }
      ],
      tip: '▱ 中 AB∥CD，E 在 AB 延长线上，所以 AE∥DC；又 AD∥BC 给出 ∠ADE = ∠CDF。两个角对应相等即相似。',
      explain: ['E 在 AB 延长线上，所以 AE∥DC；AB∥CD 是 ▱ 的对边。',
        '∠DCF = ∠EAD（DC∥AE 的同位角），∠DFC = ∠EDA（DC∥AE 的内错角，或 AD∥BC 转化）。',
        '所以 △DCF ∽ △EAD（对应顶点 D↔E、C↔A、F↔D），第一组比例式 DC/AE = CF/AD = DF/ED。',
        '写比例式务必按对应顶点顺序，别把 DC/AE 写成 DC/ED。'],
      kp: ['相似三角形', '三点定形', '比例式']
    },
    {
      id: 'entry.simequiv', group: '相似与比例线段', no: '17', title: '等线段代换·写相似',
      prompt: '△ABC 和 △ADE 都是等边三角形，点 D 在 BC 上，DE 交 AC 于点 F。<br><span class="muted small">要证 AD² = AF·AC。第一步：用等边三角形的等线段把 AD 换成 AE，再找相似。</span>',
      fields: [
        { type: 'choice', label: '用等线段替换后，应证哪两个三角形相似？', ans: 0,
          options: ['△AEF ∽ △ACE', '△AEF ∽ △ACF', '△ADF ∽ △ABC', '△AEF ∽ △ABC'] }
      ],
      tip: '等边 △ADE 给出 AD = AE = DE、∠ADE = 60°；等边 △ABC 给出 ∠C = 60°。用 AE 替换 AD 后，找含 AE、AF、AC 的两个三角形。',
      explain: ['等边 △ADE：AD = AE，∠ADE = 60°；等边 △ABC：AC = AB，∠C = ∠ACB = 60°。',
        '用 AE 替换 AD，待证 AD² = AF·AC 变成 AE² = AF·AC，即 AE/AF = AC/AE。',
        '∠EAF = ∠CAE（同一个角，F 在 AC 上），∠AEF = 60° = ∠ACE ⟹ △AEF ∽ △ACE。',
        '由相似 AE/AC = AF/AE ⟹ AE² = AF·AC ⟹ AD² = AF·AC。'],
      kp: ['相似三角形', '等线段代换', '等边三角形']
    }
  ];

  /* =====================================================================
     小测错题（2026-11-27）：两周错题合并 + 「不会」详解
     来源：第 12 周限时练习（11.18，7 题）+ 11.25 圆2 周三练习卷（10 题）。
     每题除题干/判分外，还挂一份 learn = {kp, why, steps, traps, model}：
       kp    具体考点（一句话说清考什么）
       why   这次为什么错（对着卷面判卷写的，不是通用套话）
       steps 正确解法的分步思路（点「不会」先看这个）
       traps 易错步骤（哪一步最容易翻车）
       model 涉及的公式/模型 + 使用条件
     UI 在练习页给「不会」按钮，展开就是这份 learn + 原题裁切图；
     注意：「不会」等同「看提示」，计入 hint，不算有效答对（回炉规范）。
     ===================================================================== */
  var QZ = {};

  /* 依据/结论类选择题：正确项 + 干扰项，位置随机（静态题也要打散，否则一路点 A） */
  function qzPick(r, label, right, bad) {
    var opts = shuffle(r, [right].concat(bad));
    return { type: 'choice', label: label, options: opts, ans: opts.indexOf(right) };
  }

  /* ---- 基础 1：垂径定理（弦垂直平分半径）11.25 第 3 题 ----
     原卷是符号选择题。同考点出 5 种变式，避免「三题一模一样背下来」：
       ① 半径 mR，问弦长；② 问半弦；③ 问弦心距；④ 给半弦求半径；⑤ 给弦心距求弦长。
     注意别出成「半径 r，弦长 = k√3，求 k」——那样 k 正好等于题干给的 r，孩子抄数字就能对。
     这里数值题的问数一律不等于已知数（给半弦 k√3 求半径 = 2k；给弦心距 d 求 k = 2d）。 */
  function qzSqrt3R(k) {                     /* k√3R 的写法：k=1 写 √3R，k=½ 写 √3R/2 */
    if (k === 1) return '√3R';
    if (k === 0.5) return '√3R/2';
    return k + '√3R';
  }
  /* ===== 2026-12-12 九上期末卷 + 第15周练习补题：5 类新题型 ===== */
  /* ① 正六边形边心距：R = a，d = √3R/2。第15周第 5/10 题。 */
  function genHexaPothem(r) {
    var R = pick(r, [2, 4, 6, 8, 10]);
    var askD = r() < 0.6;               /* askD：问 d 的系数 k（d = k√3），否则问边长 */
    var fields = askD
      ? [{ type: 'num', label: '边心距 = k√3，k =', ans: R / 2 }]
      : [{ type: 'num', label: '外接圆半径 =', ans: R }];
    return {
      id: 'drill.hexapothem', kind: 'hexapothem', title: '正六边形边心距',
      prompt: '正六边形 ABCDEF 内接于 ⊙O，⊙O 的半径是 ' + R + '。' +
        (askD ? '求它的边心距，写成 k√3 的形式，求 k。' : '求它的边长。'),
      fields: fields,
      tip: '正六边形中心角 60°，中心与相邻两顶点构成等边三角形：半径 = 边长；边心距 = R·cos30° = (√3/2)R。别和正三角形的「边心距 = R/2」混。',
      explain: ['中心角 = 360° ÷ 6 = 60°，OA = OB = R，所以 △OAB 是等边三角形，边长 AB = R = ' + R + '。',
        '边心距是中心到边的垂线段：d = R·cos30° = ' + R + ' × √3/2 = ' + (R / 2) + '√3。',
        '坑：把正六边形当正三角形算成 R/2；正六边形边心距是 √3R/2。'],
      kp: ['圆的基本性质', '正多边形与圆', '边心距']
    };
  }

  /* ② 内切圆切线长求周长：小三角形周长 = 2(p − a) = b + c − a。
     第15周第 6 题：6-8-10 直角三角形，p−BC=6，剪下的小三角形周长 12。 */
  function genTanPerim(r) {
    var tri = pick(r, [[6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17], [3, 4, 5]]);
    var bc = tri[0], ac = tri[1], ab = tri[2];
    var p = (bc + ac + ab) / 2;
    var peri = 2 * (p - bc);      /* 顶点 A 的对边是 BC */
    /* 干扰项要与真值「真正不同」：真值 peri = ac+ab−bc；
       旧写法 ab+ac−bc 与真值恒等、2p−bc 与 peri+bc 恒等，4 选只剩 2 个不同值。 */
    var opts = shuffle(r, [String(peri), String(2 * p), String(p - bc), String(ac + bc - ab)]);
    return {
      id: 'drill.tanperim', kind: 'tanperim', title: '内切圆切线长求周长',
      prompt: 'Rt△ABC 中 ∠C = 90°，BC = ' + bc + '，AC = ' + ac + '，⊙O 是它的内切圆。' +
        '沿一条切线 DE 剪下一个小三角形 ADE（D 在 AB 上、E 在 AC 上）。求 △ADE 的周长。',
      fields: [{ type: 'choice', label: '周长 =', options: opts, ans: opts.indexOf(String(peri)) }],
      tip: '顶点 A 引出的两条切线长 = 半周长 p − 对边 BC；DE 也是切线，转移后小三角形周长 = 2(p − BC) = AC + AB − BC。',
      explain: ['AB = √(' + bc + '² + ' + ac + '²) = ' + ab + '，半周长 p = (' + bc + ' + ' + ac + ' + ' + ab + ')/2 = ' + p + '。',
        'A 点的两条切线长 = p − 对边 BC = ' + p + ' − ' + bc + ' = ' + (p - bc) + '。',
        'DE 切圆，把 AD、AE、DE 上的切线段互转：AD + AE + DE = 2 × ' + (p - bc) + ' = ' + peri + '。',
        '坑：想逐段求 AD、AE，其实根本不用；只用「同一点引两条切线相等」。'],
      kp: ['直线与圆', '切线长定理', '三角形的内切圆']
    };
  }

  /* ③ 圆锥侧面最短路径：展开扇形，θ = 360r/l，底圆上 A 与母线 PB 上的 C。
     第15周第 11 题：r=3、l=9、C 为 PB 中点 ⟹ 最短 = 9√3/2。 */
  function genConePath(r) {
    var l = pick(r, [6, 9, 12, 15]), rr = l / 3;    /* θ = 120°，cos60 = 1/2 */
    /* A、B 是底圆直径两端：展开后 A 与 B 在扇形弧上相隔半周 ⟹ 展开圆心角 = θ/2 = 60° */
    var theta = 120, half = 60;
    var cm = l / 2;                                  /* C 为母线 PB 中点 */
    /* AC² = l² + (l/2)² − 2·l·(l/2)·cos60° = 3l²/4 ⟹ 最短 = (l/2)√3 */
    var k = l / 2;
    return {
      id: 'drill.conepath', kind: 'conepath', title: '圆锥侧面最短路径',
      prompt: '圆锥的底面直径 AB = ' + (2 * rr) + '，母线 PB = ' + l + '。C 是 PB 的中点。' +
        '一只蚂蚁从 A 点出发沿圆锥侧面爬到 C 点，最短路程写成 k√3 的形式，求 k。',
      fields: [{ type: 'num', label: 'k =', ans: k }],
      tip: '侧面展开成扇形：半径 = 母线 l，弧长 = 底圆周长 2πr，圆心角 θ = 360r/l。A、B 是直径两端，展开后夹角 θ/2；把 A 和 C 连成直线段就是最短路。',
      explain: ['展开后扇形圆心角 θ = 360 × ' + rr + ' ÷ ' + l + ' = ' + theta + '°；A 与 B 是底圆直径两端，所以展开图上 ∠AOB = θ/2 = ' + half + '°。',
        'C 在母线 PB 上且是中点：OC = ' + l + '/2 = ' + cm + '，OA = ' + l + '。',
        '由余弦定理：AC² = ' + l + '² + ' + cm + '² − 2×' + l + '×' + cm + '×cos60° = 3×' + l + '²/4，所以 AC = ' + k + '√3。',
        '坑：别拿轴截面里的直线当最短——轴截面不在侧面上；必须展开。'],
      kp: ['圆的基本性质', '圆锥的侧面积', '最短路径']
    };
  }

  /* ④ 绕任意点旋转 90° 求坐标：向量旋转 + 加回中心。期末第 8 题。 */
  function genRotAbout(r) {
    /* 固定案例表：两套枚举（check 的 s*7919+13 与页面的 s）都从这张表 pick，必然同饱和 */
    var CASE = [
      [0,0,3,4],[1,0,-3,4],[1,0,-2,3],[-2,1,4,-2],[0,2,3,-3],
      [2,-1,-4,-3],[1,0,4,3],[-1,-2,-3,2],[0,0,-4,3],[2,2,2,-4]
    ];
    var t = pick(r, CASE);
    var ax = t[0], ay = t[1], ux = t[2], uy = t[3];
    var bx = ax + ux, by = ay + uy;
    var cw = r() < 0.5;
    var vx = cw ? uy : -uy, vy = cw ? -ux : ux;   /* 顺时针 (u,v)→(v,−u)；逆时针 (−v,u) */
    var cx = ax + vx, cy = ay + vy;
    return {
      id: 'drill.rotabout', kind: 'rotabout', title: '绕任意点旋转 90° 求坐标',
      prompt: '点 A(' + d(ax) + ', ' + d(ay) + ')、B(' + d(bx) + ', ' + d(by) + ')。' +
        '把线段 AB 绕点 A ' + (cw ? '顺时针' : '逆时针') + '旋转 90° 得到 AC，求点 C 的坐标。',
      fields: [
        { type: 'num', label: 'C 的横坐标 =', ans: cx },
        { type: 'num', label: 'C 的纵坐标 =', ans: cy }
      ],
      tip: '绕任意点旋转三步：① 向量 AB = B − A；② 向量转 90°（顺 (u,v)→(v,−u)，逆 (−v,u)）；③ 加回 A。绕原点时才可直接转坐标。',
      explain: ['向量 AB = (' + d(bx) + ' − (' + d(ax) + '), ' + d(by) + ' − (' + d(ay) + ')) = (' + d(ux) + ', ' + d(uy) + ')。',
        (cw ? '顺时针' : '逆时针') + ' 90° 后向量变成 (' + d(vx) + ', ' + d(vy) + ')。',
        '再把 A 的坐标加回去：C = (' + d(ax) + ' + ' + d(vx) + ', ' + d(ay) + ' + ' + d(vy) + ') = (' + d(cx) + ', ' + d(cy) + ')。'],
      kp: ['图形的变换', '旋转', '坐标']
    };
  }

  /* ⑤ 反比例 + 一次图象解不等式：交点横坐标 p<0<q，k/x ≤ mx+n 的解集。
     期末第 19 题：交点 x = −2、4 ⟹ −2 ≤ x < 0 或 x ≥ 4。 */
  function genInverseIneq(r) {
    var p = -ri(r, 1, 4), q = ri(r, 1, 4), k = ri(r, 2, 6);
    var m = -k / (p * q), n = k * (p + q) / (p * q);   /* 直线过 (p,k/p)、(q,k/q) */
    var dir = r() < 0.5;                                /* true：k/x ≤ mx+n */
    return {
      id: 'drill.inverseineq', kind: 'inverseineq', title: '反比例 + 一次图象解不等式',
      prompt: '一次函数 y = ' + frac(m) + 'x ' + (n >= 0 ? '+ ' : '− ') + frac(Math.abs(n)) +
        ' 与反比例函数 y = ' + k + '/x 的图象交于两点，它们的横坐标分别是 ' + d(p) + ' 和 ' + q + '。' +
        '根据图象，' + (dir ? 'k/x ≤ mx + n' : 'k/x ≥ mx + n') + ' 的解集是（　）',
      fields: [{ type: 'choice', label: '', options: shuffle(r, [
        dir ? (p + ' ≤ x < 0 或 x ≥ ' + q) : ('x ≤ ' + p + ' 或 0 < x ≤ ' + q),
        dir ? ('x ≤ ' + p + ' 或 0 < x ≤ ' + q) : (p + ' ≤ x < 0 或 x ≥ ' + q),
        (p + ' ≤ x ≤ ' + q),
        ('x < ' + p + ' 或 x > ' + q)
      ]), ans: 0 }],
      tip: '先按交点横坐标把 x 轴分成几段，再看每段上哪条图象在上；x = 0 是反比例的断点，永远不能取。有等号就看端点是不是交点（是就取）。',
      explain: ['两图象交点的横坐标是 ' + d(p) + ' 和 ' + q + '，x = 0 是反比例函数的断点。',
        dir ? '要 k/x ≤ mx+n，就是在图上「双曲线不高于直线」的那几段。' : '要 k/x ≥ mx+n，就是在图上「双曲线不低于直线」的那几段。',
        '在负半轴与正半轴分别比较，别忘了 0 处断开；交点处有等号，取到端点。',
        '结论：' + (dir ? (p + ' ≤ x < 0 或 x ≥ ' + q) : ('x ≤ ' + p + ' 或 0 < x ≤ ' + q)) + '。'],
      kp: ['反比例函数', '一次函数', '图象解不等式']
    };
  }

  function qzRTxt(k) { return k === 1 ? 'R' : k + 'R'; }
  function genQuizPerpChord(r) {
    var m = pick(r, [2, 4, 8]);              /* 半径 = mR；m/2、m/4 都是整数或 ½ */
    var ask = pick(r, [0, 1, 2, 3, 4]);
    var prompt, fields, explain;
    if (ask === 0) {
      prompt = '在半径为 ' + m + 'R 的圆中，垂直平分半径的弦长等于（　）';
      var right0 = qzSqrt3R(m);
      /* 三个选项与原卷同构：正确 = m√3R，另两项分别是它的 ½（半弦）与 ¼ */
      var opts0 = shuffle(r, [right0, qzSqrt3R(m / 2), qzSqrt3R(m / 4)]);
      fields = [{ type: 'choice', label: '', options: opts0, ans: opts0.indexOf(right0) }];
      explain = ['弦垂直平分半径 ⟹ 弦心距 OM = ½ × ' + m + 'R = ' + qzRTxt(m / 2) + '。',
        '连半径 OA：AM = √((' + m + 'R)² − (' + qzRTxt(m / 2) + ')²) = ' + qzSqrt3R(m / 2) + '（这是半弦）。',
        '弦长 = 2AM = ' + right0 + '。（' + qzSqrt3R(m / 2) + ' 是半弦——漏乘 2；' + qzSqrt3R(m / 4) + ' 是半弦再除以 2。）'];
    } else if (ask === 1) {
      prompt = '在半径为 ' + m + 'R 的圆中，一条弦垂直平分半径。这条弦的半弦长等于（　）';
      var right1 = qzSqrt3R(m / 2);
      var opts1 = shuffle(r, [right1, qzSqrt3R(m), qzSqrt3R(m / 4)]);
      fields = [{ type: 'choice', label: '', options: opts1, ans: opts1.indexOf(right1) }];
      explain = ['弦心距 OM = ' + qzRTxt(m / 2) + '，半径 OA = ' + m + 'R。',
        '半弦 AM = √(OA² − OM²) = √(' + (m * m) + 'R² − ' + (m * m / 4) + 'R²) = ' + right1 + '。',
        '（' + qzSqrt3R(m) + ' 是整条弦，' + qzSqrt3R(m / 4) + ' 是多除了一次 2。）'];
    } else if (ask === 2) {
      prompt = '在半径为 ' + m + 'R 的圆中，一条弦垂直平分这条半径。圆心到这条弦的距离等于（　）';
      var right2 = qzRTxt(m / 2);
      var opts2 = shuffle(r, [right2, qzRTxt(m), qzSqrt3R(m / 2)]);
      fields = [{ type: 'choice', label: '', options: opts2, ans: opts2.indexOf(right2) }];
      explain = ['「弦垂直平分半径」= 弦经过半径的中点且垂直于它，所以弦心距 = 半径的一半 = ' + right2 + '。',
        '（' + qzRTxt(m) + ' 是整个半径；' + qzSqrt3R(m / 2) + ' 是半弦，都是典型错项。）'];
    } else if (ask === 3) {
      var k = pick(r, [2, 3, 4]);
      prompt = '⊙O 中，一条弦垂直平分半径，这条弦的半弦长为 ' + k + '√3。⊙O 的半径是多少？';
      fields = [{ type: 'num', label: '半径 =', ans: 2 * k }];
      explain = ['设半径为 r，则弦心距 = r/2，半弦 = √(r² − (r/2)²) = (√3/2)r。',
        '(√3/2)r = ' + k + '√3 ⟹ r = 2 × ' + k + ' = ' + (2 * k) + '。',
        '（半弦是「半径 × √3/2」，反过来半径 = 半弦系数 × 2。）'];
    } else {
      var d = pick(r, [2, 3, 4]);
      prompt = '⊙O 中，一条弦垂直平分半径，圆心到这条弦的距离为 ' + d + '。这条弦的长为 k√3，求 k。';
      fields = [{ type: 'num', label: 'k =', ans: 2 * d }];
      explain = ['弦心距 = 半径的一半 ⟹ 半径 r = 2 × ' + d + ' = ' + (2 * d) + '。',
        '弦长 = √3 × r = ' + (2 * d) + '√3，所以 k = ' + (2 * d) + '。',
        '（注意 k 不是弦心距 ' + d + '：弦长 = √3 × 半径 = 2√3 × 弦心距。）'];
    }
    return {
      id: 'quiz.b3', kind: 'b3', title: '垂径定理：弦垂直平分半径',
      prompt: prompt,
      fields: fields,
      tip: '弦「垂直平分半径」⟹ 弦心距 = 半径的一半；半弦、弦心距、半径凑成直角三角形（三边比 1 : √3 : 2 的变形）。',
      explain: explain,
      kp: ['垂径定理', '勾股定理']
    };
  }
  QZ.b3 = {
    tryIt: '「基础快练」→ 垂径定理（弦长/弦心距/半径知二求一），再回来看符号题',
    kp: '垂径定理 + 勾股：弦长、弦心距、半径三个量知二求一',
    why: '把「弦垂直平分半径」当成「弦心距 = 半径」，于是算出 4R 一档；或只算了半弦 √3R，忘了乘 2。',
    steps: ['先把条件翻成距离：弦过半径的中点且垂直于它 ⟹ 弦心距 d = 半径的一半。',
      '连半径 OA，在 Rt△OAM 里用勾股：半弦 = √(r² − d²) = (√3/2)r。',
      '弦长 = 2 × 半弦 = √3 r；反过来，半径 = 半弦 ÷ (√3/2)，弦心距 = r/2。'],
    traps: ['半弦算完一定要乘 2——√3R 是半弦，不是弦。',
      '弦心距是「半径的一半」，不是整个半径。',
      '逆问题里 k 不是弦心距：弦长 = 2√3 × 弦心距。'],
    model: '垂径定理：垂直于弦的直径平分弦，并且平分弦所对的两条弧。常用勾股式 r² = d² + (弦长/2)²，条件：d 是圆心到弦的距离（弦心距）。'
  };

  /* ---- 基础 2：圆的概念辨析 11.25 第 5 题 ----
     变式：从 13 条正确判断 + 16 条错误判断里抽 1 正 3 误（问「正确的是」）或 3 正 1 误（问「错误的是」），
     选项打散。原卷四句话仍在库里（问「正确的是」时大概率抽到），但不再固定一问一答背答案。 */
  var QZ_CONCEPT_RIGHT = CIRCLE_RIGHT.concat([
    { s: '三角形的外心到三角形三个顶点的距离相等', why: '外心是三边垂直平分线的交点，OA = OB = OC' }
  ]);
  function genQuizConcept(r) {
    var askRight = r() < 0.65;
    var picks = [], guard = 0, pool = askRight ? CIRCLE_WRONG : QZ_CONCEPT_RIGHT;
    var main = pick(r, askRight ? QZ_CONCEPT_RIGHT : CIRCLE_WRONG);
    picks.push(main);
    while (picks.length < 4 && guard++ < 200) {
      var w = pick(r, pool);
      if (!picks.some(function (x) { return x.s === w.s; })) picks.push(w);
    }
    var opts = shuffle(r, picks.map(function (x) { return x.s; }));
    return {
      id: 'quiz.b5', kind: 'b5', title: '圆的概念辨析',
      prompt: '下列说法' + (askRight ? '正确' : '错误') + '的是（　）',
      fields: [{ type: 'choice', label: '', options: opts, ans: opts.indexOf(main.s) }],
      tip: '逐条补条件：平分弦的直径要「弦不是直径」；等弧要「同圆或等圆」；三点定圆要「不共线」；外心到三顶点距离相等（内心才到三边等距）。',
      explain: picks.map(function (x) { return x.s + '：' + x.why + '。'; }),
      kp: ['圆的基本概念', '确定圆的条件', '等弧与垂径定理的条件']
    };
  }
  QZ.b5 = {
    tryIt: '「基础快练」→ 圆的基本概念（一句话判断对错，练条件）',
    kp: '圆的概念辨析：垂径定理的条件、等弧的定义、三点定圆、外心的性质',
    why: '四条都「好像对」时凭印象选，没有回到定义去补条件——原卷选了「三个点确定一个圆」，漏了「不共线」。',
    steps: ['逐条把结论还原成定义，看条件缺不缺。',
      '垂径定理：垂直于弦的直径平分弦 → 反过来「平分弦的直径垂直于弦」在弦是直径时不成立。',
      '等弧：在同圆或等圆中能完全重合的弧；只有长度相等不够。',
      '三点定圆：不共线的三点确定一个圆（共线时无解）。',
      '外心：三边垂直平分线交点，到三个顶点距离相等（内心是角平分线交点、到三边距离相等，别混）。'],
    traps: ['「平分弦」漏写「弦不是直径」是这类题的标准错项。',
      '「长度相等的弧」≠「等弧」，等弧必须同圆或等圆。'],
    model: '垂径定理（条件：直径垂直于弦）；等弧定义（条件：同圆或等圆、能重合）；确定圆的条件（不共线三点）；外心 = 三边垂直平分线交点。'
  };

  /* ---- 基础 3：弦对圆周角的两解 11.25 第 11 题 ---- */
  /* 两解题的两张数据表已合并到 drill 的 TWO_SOL（genQuizTwoAns 直接复用 genTwoAns） */
  function genQuizTwoAns(r) {
    /* 复用「基础快练」的 genTwoAns：同一生成器、两个模块各有自己的 id/title，
       题干与判分只有一处，避免两边各写一份、改一处忘另一处 */
    var q = genTwoAns(r);
    q.id = 'quiz.b11'; q.kind = 'b11'; q.title = '已知弦和半径求圆周角（两解）';
    return q;
  }
  QZ.b11 = {
    tryIt: '「基础快练」→ 圆周角定理（专项 3 题；再自己画一次 A 在劣弧的图）',
    kp: '圆周角定理 + 两解讨论（点在优弧/劣弧）',
    why: '只画了 A 在优弧上的一种图，答案只写 45°；红笔补的 135° 就是漏掉的第二种情况。',
    steps: ['连 OB、OC，作弦心距 OD：Rt△OBD 中 sin∠BOD = (BC/2)/R。',
      '算出圆心角 ∠BOC = 2∠BOD。',
      'A 在优弧上：∠A = ½∠BOC（圆周角定理）。',
      'A 在劣弧上：∠A = 180° − ½∠BOC（圆内接四边形对角互补，或同弧的圆周角与它对顶的角互补）。',
      '两个答案一起写，缺一不给分。'],
    traps: ['「弦对两个圆周角」是这类题唯一的坑：题目没给图时，先问「A 在哪段弧上」。',
      '别把 180° − ∠A 写成 90° − ∠A。'],
    model: '圆周角定理：同弧所对的圆周角等于圆心角的一半；圆内接四边形对角互补。使用条件：角和弧必须对应「同一条弧」。'
  };

  /* ---- 基础 4：直径 + 角平分线求弦 11.25 第 12 题 ---- */
  var QUIZ_DIAM_TRI = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17], [12, 16, 20]];
  function genQuizDiamBisector(r) {
    var t = pick(r, QUIZ_DIAM_TRI), a = t[0], b = t[1], c = t[2];
    var q = {
      id: 'quiz.b12', kind: 'b12', title: '直径 + 角平分线求弦长',
      prompt: 'AB 是 ⊙O 的直径，弦 AC = ' + a + '，弦 BC = ' + b + '，∠ACB 的平分线 CD 交 ⊙O 于点 D。' +
        '<br><span class="muted small">求 ∠DCB，以及 BD、CD 的长（都写成 k√2 的形式）。</span>',
      fields: [
        basisField(r, 'diam', '∠ACB = 90° 的依据'),
        { type: 'num', label: '∠DCB =', ans: 45, unit: '°' },
        { type: 'num', label: 'BD = k√2，k =', ans: c / 2 },
        { type: 'num', label: 'CD = m√2，m =', ans: (a + b) / 2 }
      ],
      tip: '见直径先标 90°；角平分线给 45°；同弧 BD 的圆周角相等 ⟹ ∠DAB = 45° ⟹ △ADB 是等腰直角三角形。',
      explain: ['AB 是直径 ⟹ ∠ACB = 90°，∠ADB = 90°。',
        'CD 平分 ∠ACB ⟹ ∠DCB = 45°。',
        '同弧 BD：∠DAB = ∠DCB = 45°；Rt△ADB 中 ∠ADB = 90°、∠DAB = 45° ⟹ AD = DB = AB/√2 = ' + frac(c / 2) + '√2。',
        'CD：由「AC + BC = √2 CD」（第 18(2) 的结论，可用延长 CB 构造全等证明）得 CD = (' + a + ' + ' + b + ')/√2 = ' + frac((a + b) / 2) + '√2。'],
      kp: ['直径所对的圆周角', '同弧所对的圆周角', '等腰直角三角形']
    };
    /* 把勾股三元组留给 genDiam45 画讲题图用。**不可枚举**：不进 JSON.stringify、
       不进 Object.keys、也不进 sigOf（它只哈希 prompt / cropKey / fig）。 */
    Object.defineProperty(q, '_tri', { value: [a, b, c], enumerable: false });
    return q;
  }
  QZ.b12 = {
    tryIt: '「基础快练」→ 直径所对圆周角 + 弦、弧、圆心角（各 3 题）',
    kp: '直径所对圆周角 90° + 角平分线 + 同弧圆周角相等 + 等腰直角三角形',
    why: '两条弦只算出勾股数（5）就停手，没把「45°」接到 △ADB 上；BD 写成 AB/2 而不是 AB/√2。',
    steps: ['AB 是直径 ⟹ ∠ACB = 90°、∠ADB = 90°（两个直角先标上）。',
      'CD 平分 ∠ACB ⟹ ∠DCB = 45°。',
      '同弧 BD 所对的两个圆周角相等：∠DAB = ∠DCB = 45°。',
      'Rt△ADB 中两锐角都是 45° ⟹ AD = DB = AB/√2 = (AB/2)√2。',
      'CD 用结论 AC + BC = √2 CD ⟹ CD = (AC + BC)/√2。'],
    traps: ['BD = AB/√2，不是 AB/2：斜边是直角边的 √2 倍，反过来要除 √2。',
      '∠DAB = ∠DCB 的依据是「同弧 BD」，不是「角平分线」。'],
    model: '直径所对的圆周角是直角；同弧所对的圆周角相等；等腰直角三角形斜边 = 直角边 × √2；结论 BC + AC = √2 CD（第 18(2) 可证）。'
  };

  /* ---- 基础 5：网格里三点定圆 11.25 第 10 题 ----
     复用「基础快练」的 genGridCircle（点位、题图、判分同一份），这里只换 id/title/图注；
     卷面原题截图仍由 quiz 模块的 crop 提供，生成器自带的网格图会被 gen() 挪到 q.fig2。 */
  function genQuizGrid(r) {
    var q = genGridCircle(r);
    q.id = 'quiz.b10'; q.kind = 'b10'; q.title = '网格中三点定圆求半径';
    if (q.fig) q.fig.cap = '变式网格（每小格边长 1）';
    return q;
  }
  QZ.b10 = {
    tryIt: '「基础快练」→ 垂径定理（弦心距与半弦的勾股）',
    kp: '三点定圆（圆心 = 两条弦中垂线交点）+ 网格坐标 + 勾股',
    why: '凭感觉量半径，答了 13；没有把「圆弧」补成整圆、也没有找圆心。',
    steps: ['把网格当坐标系，读出 A、B、C 三个格点坐标。',
      '作 AB、BC 的中垂线，交点就是圆心 O（三点定圆）。',
      '数出 O 到 A 的横向、纵向格数（1 和 2），用勾股：r² = 1² + 2² = 5。',
      'r = √5，所以 k = 5。'],
    traps: ['半径是 √5 不是 5：k 是根号里的数，答 13 是「量了另一个三角形」。',
      '别用「AB 的一半」当半径：AB 是弦不是直径。'],
    model: '不共线三点确定一个圆，圆心是任意两条弦的垂直平分线交点；网格题把长度换成坐标差再用勾股。'
  };

  /* ---- 进阶 1：射门角度比较 11.25 第 8 题 ----
     复用「基础快练」的 genShoot（问最大或最小，同一套外角论证），只换 id/title。 */
  function genQuizGoal(r) {
    var q = genShoot(r);
    q.id = 'quiz.a8'; q.kind = 'a8'; q.title = '射门角度比较（圆周角比较）';
    return q;
  }
  QZ.a8 = {
    tryIt: '「基础快练」→ 圆周角定理（把「圆内 > 圆上 > 圆外」的图自己画一遍）',
    kp: '圆周角定理 + 三角形外角（比较不同位置的张角）',
    why: '选了 C，凭「站在圆上角度最大」的直觉；没有把「圆内、圆上、圆外」和张角大小联系起来。',
    steps: ['先认出 B、C 在同一段弧上 ⟹ 两点张角相等（同弧圆周角相等）。',
      '圆内的点 D：延长 PD 交圆于 M，∠PDQ 是 △DMQ 的外角 ⟹ 比 ∠PMQ（= ∠PBQ）大。',
      '圆外的点 A：QA 交圆于 N，∠PAQ 比圆上 N 处的 ∠PNQ 小 ⟹ 比 ∠PBQ 小。',
      '结论：圆内 > 圆上（相等）> 圆外。'],
    traps: ['同弧上的点张角一样大，不是「离球门近就大」。',
      '比较角的大小要用外角定理，不能只靠看图。'],
    model: '圆周角定理：同弧所对的圆周角相等；三角形外角等于不相邻两内角之和。'
  };

  /* ---- 进阶 2：等弦 → 等弧 → 等弦 11.25 第 15 题 ---- */
  function genQuizEqArc(r) {
    return {
      id: 'quiz.a15', kind: 'a15', title: '等弦→等弧→等弦（证明思路）',
      prompt: 'AD、BC 是 ⊙O 上的两条弦，AD = BC。判断 AB 和 CD 的长是否相等，并说明证明思路。' +
        '<br><span class="muted small">不需要写完整过程，但要选对每一步的依据。</span>',
      fields: [
        qzPick(r, '第一步：由 AD = BC 得到', '弧AD = 弧BC',
          ['∠A = ∠C', 'AD ∥ BC', 'AB = CD']),
        qzPick(r, '最后一步：由「弧CD = 弧AB」得 AB = CD，依据是', '等弧所对的弦相等',
          ['全等三角形对应边相等', '垂径定理', '同弧所对的圆周角相等'])
      ],
      tip: '在同圆中，等弦 ⟹ 等弧；弧是「可加的」——两边同加弧 AC，就得到弧 CD = 弧 AB，再推 AB = CD。',
      explain: ['AD = BC（同圆中的两条弦）⟹ 弧AD = 弧BC。',
        '两边同时加上弧 AC：弧AD + 弧AC = 弧BC + 弧AC。',
        '即弧CD = 弧AB（图中 D、A、C、B 依次排列，弧 CD 由弧 AD + 弧 AC 组成）。',
        '在同圆中，等弧所对的弦相等 ⟹ AB = CD。'],
      kp: ['弦、弧、圆心角的关系', '弧的和差']
    };
  }
  QZ.a15 = {
    tryIt: '「基础快练」→ 弧、弦、圆心角（专项 3 题）',
    kp: '在同圆中「等弦 ⟺ 等弧 ⟺ 等圆心角」，以及弧的加减',
    why: '卷面直接写「AD = BC ⟹ AB = CD」，跳过了弧的推理；全等的三个条件里对应角写错，被判「证明过程有误」。',
    steps: ['先翻译：在同圆中 AD = BC ⟹ 弧AD = 弧BC（等弦对等弧）。',
      '把弧看成长度可加的线段：两边同加弧 AC ⟹ 弧CD = 弧AB。',
      '再翻回去：等弧所对的弦相等 ⟹ AB = CD。',
      '要写完整过程，就把这三句按「因为…所以…」写清，别跳步。'],
    traps: ['「等弦推等弧」必须写明「在同圆（或等圆）中」，否则不成立。',
      '弧相加要看清字母顺序（弧 CD = 弧 AD + 弧 AC），画图标清楚再写。'],
    model: '在同圆或等圆中：圆心角相等 ⟺ 弧相等 ⟺ 弦相等（三组量可互相推出）；弧可以像线段一样相加。'
  };

  /* ---- 进阶 3：平行四边形的圆与阴影面积 11.25 第 16 题 ---- */
  function genQuizParaCircle(r) {
    return {
      id: 'quiz.a16', kind: 'a16', title: '平行四边形 + 圆：等弧与阴影面积',
      prompt: '以平行四边形 ABCD 的顶点 A 为圆心、AB 为半径作圆，分别交 AD、BC 于点 E、F，延长 BA 交 ⊙A 于点 G。' +
        '<br>(1) 求证：弧GE = 弧EF；(2) 连接 EF，若四边形 ABFE 是菱形，BG = 8，求阴影部分（扇形与三角形之间那块）的面积。' +
        '<br><span class="muted small">先选对第 (1) 问的关键一步，再算第 (2) 问的面积。</span>',
      fields: [
        qzPick(r, '第(1)问：要证 弧GE = 弧EF，关键是证', '∠GAE = ∠EAF',
          ['GA = AF', '∠AGE = ∠AFE', 'AE ⊥ BF']),
        qzPick(r, '第(2)问：阴影部分的面积是', '扇形 BAF 的面积 − △ABF 的面积',
          ['扇形 BAF 的面积 + △ABF 的面积', '半圆的面积 − △ABF 的面积', '⊙A 的面积 − 菱形 ABFE 的面积']),
        { type: 'num', label: '扇形 BAF 的圆心角 =', ans: 60, unit: '°' },
        { type: 'num', label: '阴影面积 S = kπ − m√3，k =', ans: 8 / 3 },
        { type: 'num', label: 'm =', ans: 4 }
      ],
      tip: '弧等要靠圆心角等：AB = AF ⟹ 等腰；AD ∥ BC ⟹ 内错角/同位角，两步接起来。面积算「扇形减三角形」，先由菱形把半径定出来。',
      explain: ['(1) 连 AF。AB = AF（同圆半径）⟹ ∠ABF = ∠AFB。',
        'AD ∥ BC ⟹ ∠GAE = ∠ABF（同位角）、∠EAF = ∠AFB（内错角），所以 ∠GAE = ∠EAF。',
        '同圆中圆心角相等 ⟹ 弧GE = 弧EF。',
        '(2) 菱形 ABFE ⟹ AB = AF = BF，又 G、A、B 共线且 AG = AB，BG = 2AB = 8 ⟹ AB = 4。',
        '△ABF 三边相等 ⟹ 等边三角形 ⟹ ∠BAF = 60°。',
        'S阴影 = S扇形BAF − S△ABF = 60/360 × π × 4² − (√3/4) × 4² = 8π/3 − 4√3，即 k = 8/3、m = 4。'],
      kp: ['弧、弦、圆心角的关系', '平行四边形与菱形', '扇形面积', '等边三角形面积']
    };
  }
  QZ.a16 = {
    tryIt: '「基础快练」→ 弓形面积 + 扇形面积（各 3 题；都是「扇形减三角形」）',
    kp: '弧等 ⟸ 圆心角等；扇形面积减三角形面积；菱形的性质定半径',
    why: '(1) 角的关系没接上：知道 AB=AF 却没写 AD∥BC 给出的同位角/内错角，过程被判乱；(2) 没有先用菱形 + BG=8 定出半径，扇形和三角形都用错数。',
    steps: ['第(1)问：连 AF，先由 AB = AF 得 ∠ABF = ∠AFB。',
      '再用 AD ∥ BC：∠GAE = ∠ABF（同位角），∠EAF = ∠AFB（内错角）⟹ ∠GAE = ∠EAF。',
      '圆心角相等 ⟹ 弧GE = 弧EF。',
      '第(2)问：菱形 ABFE ⟹ AB = AF = BF；G、A、B 共线，BG = 2AB = 8 ⟹ 半径 R = 4。',
      '△ABF 等边 ⟹ ∠BAF = 60°，扇形面积 = 60πR²/360 = πR²/6。',
      '△ABF 面积 = (√3/4)R²；阴影 = 两者相减 = 8π/3 − 4√3。'],
    traps: ['第(1)问的角必须写清「哪两条平行线、哪条截线」，否则依据不成立。',
      'BG = BA + AG = 2R，别把 BG 直接当半径。',
      '扇形圆心角是 ∠BAF = 60°，不是 90° 或 120°。'],
    model: 'S扇形 = nπR²/360；正三角形面积 = (√3/4)a²；在同圆中圆心角相等 ⟺ 弧相等。'
  };

  /* ---- 进阶 4：BC 为直径 + 等边三角形 11.25 第 17 题 ---- */
  function genQuizDiamEqui(r) {
    return {
      id: 'quiz.a17', kind: 'a17', title: 'BC 为直径：判断三角形形状 + 求长',
      prompt: '在 △ABC 中，∠A = 60°，以 BC 为直径的 ⊙O 交 △ABC 的边 AB、AC 于 D、E 两点。' +
        '<br>(1) 判断 △ODE 的形状；(2) 若 BD = √2·AD，DE = √5/2，求 AD 的长。',
      fields: [
        qzPick(r, '(1) △ODE 是', '等边三角形',
          ['等腰直角三角形', '等腰三角形（不一定是等边）', '直角三角形']),
        { type: 'num', label: '(2) AD =', ans: 1 }
      ],
      tip: '见直径先连出 90°：∠BDC = 90° ⟹ ∠ADC = 90°；∠A = 60° 给出 30°；圆心角是圆周角的两倍。',
      explain: ['(1) 连 CD。BC 是直径 ⟹ ∠BDC = 90°，所以 ∠ADC = 90°；又 ∠A = 60° ⟹ ∠ACD = 30°。',
        '同弧 DE：圆心角 ∠DOE = 2∠DCE = 2∠ACD = 60°；OD = OE（半径）⟹ △ODE 是等边三角形。',
        '(2) 设 AD = x，则 BD = √2x。Rt△ADC 中 ∠ACD = 30° ⟹ AC = 2x，DC = √3x。',
        '△ODE 等边且 OD = DE ⟹ 半径 OD = √5/2，直径 BC = 2OD = √5。',
        'Rt△BDC：BD² + DC² = BC² ⟹ 2x² + 3x² = 5 ⟹ x = 1（负值舍去），AD = 1。'],
      kp: ['直径所对的圆周角', '三角形内角和', '圆心角与圆周角', '勾股定理']
    };
  }
  QZ.a17 = {
    tryIt: '「基础快练」→ 弦等于半径（等边三角形）+ 直径所对圆周角',
    kp: '直径所对圆周角 90° + 圆心角是圆周角两倍 + 30° 直角三角形 + 勾股',
    why: '第(1)问几乎没写；第(2)问没设元，也没把「DE 就是半径」这一步用上，勾股列不出来。',
    steps: ['第(1)问先连 CD：BC 是直径 ⟹ ∠BDC = 90°，于是 ∠ADC = 90°。',
      '∠A = 60° ⟹ ∠ACD = 30°；同弧 DE ⟹ ∠DOE = 2∠ACD = 60°。',
      'OD = OE 且夹角 60° ⟹ 等边三角形。',
      '第(2)问设 AD = x：BD = √2x；30° 直角三角形里 AC = 2x、DC = √3x。',
      '等边 △ODE ⟹ 半径 = DE = √5/2 ⟹ BC = √5。',
      'Rt△BDC 勾股：2x² + 3x² = 5 ⟹ x = 1。'],
    traps: ['∠DOE = 2∠DCE 才是圆心角与圆周角的关系，别写成 ∠DOE = ∠A = 60°（碰巧相等，理由不同）。',
      'BC = 2OD = 2DE，别把 DE 当直径。',
      '设元后要把 BD、DC、BC 三条边都用 x 表示，再勾股。'],
    model: '直径所对的圆周角是直角；同弧所对的圆心角 = 2 倍圆周角；含 30° 的直角三角形三边比 1 : √3 : 2；勾股定理。'
  };

  /* ---- 进阶 5：附加题 18 综合 ---- */
  function genQuizBonus(r) {
    return {
      id: 'quiz.a18', kind: 'a18', title: '附加题：直径 + 角平分线的探究',
      prompt: 'AB 是 ⊙O 的直径，点 C 是 ⊙O 上一点（不与 A、B 重合），连接 CA、CB，∠ACB 的平分线 CD 与 ⊙O 交于点 D。' +
        '<br>(1) 求 ∠ACD 的度数；(2) 探究 CA、CB、CD 三者的等量关系；(3) E 为 ⊙O 外一点，满足 ED = BD，AB = 3√2，AE = 2，' +
        '若点 P 为 AE 中点，求 PO² 的长（写成 a + b√2 的形式）。',
      fields: [
        { type: 'num', label: '(1) ∠ACD =', ans: 45, unit: '°' },
        qzPick(r, '(2) CA、CB、CD 的关系是', 'CB + CA = √2·CD',
          ['CB + CA = CD', 'CB + CA = 2CD', 'CB² + CA² = CD²']),
        { type: 'num', label: '(3) PO² = a + b√2，a =', ans: 4.5 },
        { type: 'num', label: 'b =', ans: 2 }
      ],
      tip: '附加题先抢第一问：直径 ⟹ ∠ACB = 90°，角平分线 ⟹ 45°。第二问构造全等（延长 CB 到 E 使 BE = AC）。第三问用中位线 PO = ½BE。',
      explain: ['(1) AB 是直径 ⟹ ∠ACB = 90°；CD 平分 ∠ACB ⟹ ∠ACD = ∠BCD = 45°。',
        '(2) 延长 CB 到 E，使 BE = AC，连 DE。圆内接四边形 ADBC ⟹ ∠DAC + ∠DBC = 180°；又 ∠DBE + ∠DBC = 180° ⟹ ∠DBE = ∠DAC。',
        'AD = BD（同弧 CD 上的圆周角 ∠ACD = ∠BCD = 45° 所对的弦相等），于是 △DAC ≌ △DBE（SAS）⟹ CD = DE，∠ADC = ∠BDE。',
        '∠CDE = ∠BDE + ∠CDB = ∠ADC + ∠CDB = 90°，所以 CE = √2 CD，即 CB + AC = √2 CD。',
        '(3) ∠ADB = 90° 且 ∠ABD = ∠ACD = 45° ⟹ △ADB 等腰直角 ⟹ DA = DB = AB/√2 = 3。ED = BD = 3，AE = 2。',
        '作 AM ⊥ DE 于 M、BN ⊥ DE 于 N，可证 △AMD ≌ △DNB，得 AM = DN、MD = BN；设 EM = t 解出 t = 2/3，进而 BE² = 18 + 8√2。',
        'O 是 AB 中点、P 是 AE 中点 ⟹ PO 是 △ABE 的中位线，PO = ½BE，所以 PO² = ¼BE² = 9/2 + 2√2。'],
      kp: ['直径所对的圆周角', '角平分线', '全等三角形构造', '中位线定理', '勾股定理']
    };
  }
  QZ.a18 = {
    tryIt: '「基础快练」→ 圆内接四边形·外角 + 直径所对圆周角（构造全等的两块底子）',
    kp: '直径 ⟹ 90°；角平分线 ⟹ 45°；构造全等证 BC + AC = √2CD；中位线求 PO',
    why: '整题空白（0 分）——不是算不出来，是没写第一步：没有把「AB 是直径」翻译成 ∠ACB = 90°。',
    steps: ['第(1)问：直径 ⟹ ∠ACB = 90°；角平分线 ⟹ 45°。',
      '第(2)问：延长 CB 到 E 使 BE = AC，用圆内接四边形外角证 ∠DBE = ∠DAC，再 SAS 全等。',
      '由全等得 CD = DE 且 ∠CDE = 90° ⟹ CE = √2CD，即 CB + AC = √2CD。',
      '第(3)问：△ADB 是等腰直角三角形 ⟹ DA = DB = 3；再在 DE 两侧作垂线构造全等，求出 BE² = 18 + 8√2。',
      'P、O 都是中点 ⟹ PO 是 △ABE 的中位线 ⟹ PO² = ¼BE²。'],
    traps: ['附加题也要写第一问：45° 是白送的分。',
      '第(2)问不能硬算，必须构造（延长 CB）或旋转；不构造就只能猜。',
      '第(3)问的 PO 是中位线，别去解 △AOP。'],
    model: '直径所对的圆周角是直角；圆内接四边形对角互补（外角 = 内对角）；SAS 全等；三角形中位线平行且等于第三边的一半。'
  };

  /* =====================================================================
     11.25 卷暴露的考点缺口（2026-11-27）→ 补进「基础快练」
     上一轮（11.20）的规矩：小测错题模块只放「这次做错的题」，可复用的考点还要
     单独进基础快练，否则换个数字又不会。这里补 5 个：
       ① 两条ans  已知弦长与半径求圆周角（两解）——11 题漏解
       ② diam45   直径 + 角平分线求 BD/CD —— 12 题
       ③ gridcircle 网格三点定圆 —— 10 题
       ④ shoot    射门角度比较（圆内/圆上/圆外）—— 8 题
       ⑤ eqarc    等弦→等弧→等弦的依据 —— 15 题
     16/17/18 是解答题，第一两步归「大题前两步」（见 ENTRY 里 entry.w13q*）。
     ===================================================================== */
  var TWO_SOL = [
    { txt: '', a: 30, b: 150 },
    { txt: '√2', a: 45, b: 135 },
    { txt: '√3', a: 60, b: 120 }
  ];
  /* ① 弦 BC 与半径 R 定圆心角，A 在优弧/劣弧上各得一个圆周角 */
  function genTwoAns(r) {
    var t = pick(r, TWO_SOL), R = pick(r, [2, 3, 4, 5, 6, 8]);
    var bcTxt = t.txt ? R + t.txt : String(R);
    var q = {
      id: 'drill.twoans', kind: 'twoans', title: '弦与半径求圆周角（两解）',
      prompt: '已知 △ABC 的边 BC = ' + bcTxt + '，△ABC 内接于半径为 ' + R + ' 的 ⊙O。∠A 的度数是多少？' +
        '<br><span class="muted small">点 A 可能在优弧上，也可能在劣弧上——两个答案都写。</span>',
      fields: [
        { type: 'set', n: 2, label: '∠A =', names: ['∠A₁', '∠A₂'], ans: [t.a, t.b] },
        { type: 'choice', label: '为什么有两个答案', ans: 0,
          options: ['点 A 在优弧、劣弧上各有一种情况', '圆心可能在三角形外部', '弦 BC 可能不是直径', '∠A 可能是钝角'] }
      ],
      tip: '先由弦长求圆心角：sin(∠BOC/2) = BC/(2R)；圆周角是一半，A 在另一段弧上时补成 180° 减它。',
      explain: ['连 OB、OC，作 OD ⊥ BC：BD = BC/2，sin∠BOD = BD/OB。',
        '∠BOC = ' + (2 * t.a) + '°。',
        'A 在优弧 BC 上：∠A = ½∠BOC = ' + t.a + '°。',
        'A 在劣弧 BC 上：∠A = 180° − ' + t.a + '° = ' + t.b + '°。'],
      kp: ['圆周角定理', '分类讨论']
    };
    /* 题干没把位置关系写全（两解靠图才看得清）→ 按《题图显示规范》写 need:1，答题前就见图。 */
    attachTeachFig(q, 'circleAngle', { kind: 'twoans', r: R, half: t.a, bcTxt: bcTxt },
      '题图：BC = ' + bcTxt + '，半径 ' + R,
      ['½BC', (2 * t.a) + '°', t.a + '°', t.b + '°'], 1);
    return q;
  }
  /* ② 直径 + 角平分线：45° 等腰直角，BD = AB/√2，CD = (AC+BC)/√2 */
  function genDiam45(r) {
    var q = genQuizDiamBisector(r);
    q.id = 'drill.diam45'; q.kind = 'diam45'; q.title = '直径 + 角平分线求弦';
    /* 讲题图只加在 drill.diam45 上；quiz.b12 共用同一个生成器，不能被顺带改成 C 档。 */
    var tri = q._tri;
    if (tri) {
      var da = tri[0], db = tri[1], dc = tri[2];
      attachTeachFig(q, 'diamBisector', { a: da, b: db, c: dc },
        '题图：AB 是直径，AC = ' + da + '，BC = ' + db,
        ['90°', '45°', '等腰直角三角形', frac(dc / 2), frac((da + db) / 2)], 1);
    }
    return q;
  }
  /* ③ 网格三点定圆：给三个格点坐标，求 √k 里的 k（圆的半径平方） */
  var GRID_TRIPLE = [[1, 2], [1, 3], [2, 3], [3, 4], [2, 5], [1, 4]];
  /* 网格题设图：按点的最大坐标自动定格数（10 格装不下 11 格的点），只画格线与点，不画圆 */
  function gridFigSvg(pts) {
    var maxX = 0, maxY = 0;
    pts.forEach(function (p) { if (p[0] > maxX) maxX = p[0]; if (p[1] > maxY) maxY = p[1]; });
    var n = Math.max(6, Math.min(14, Math.max(maxX, maxY) + 1));
    var pad = 22, side = 320, U = side / n;
    function gx(x) { return pad + x * U; }
    function gy(y) { return pad + (n - y) * U; }
    var lg = [];
    for (var i = 0; i <= n; i++) {
      lg.push('<line x1="' + gx(i) + '" y1="' + gy(0) + '" x2="' + gx(i) + '" y2="' + gy(n) + '" stroke="#cfd6e3" stroke-width="1" stroke-dasharray="3 3"/>');
      lg.push('<line x1="' + gx(0) + '" y1="' + gy(i) + '" x2="' + gx(n) + '" y2="' + gy(i) + '" stroke="#cfd6e3" stroke-width="1" stroke-dasharray="3 3"/>');
    }
    pts.forEach(function (p) {
      var lx = gx(p[0]), ly = gy(p[1]);
      lg.push('<circle cx="' + lx + '" cy="' + ly + '" r="3.4" fill="#e37400"/>');
      /* 标签往「离边框远」的一侧放，右边界的点不要把字母顶出图外 */
      var tx = lx + (p[0] >= n - 1 ? -20 : 6), ty = ly - 6;
      lg.push('<text x="' + tx + '" y="' + ty + '" font-size="13" font-family="serif">' + p[2] + '</text>');
    });
    return { w: side + pad * 2, h: side + pad * 2, svg: lg.join('') };
  }
  function genGridCircle(r) {
    var t = pick(r, GRID_TRIPLE), a = t[0], b = t[1], k = a * a + b * b;
    var cx = b + 1, cy = a + 1;               /* 圆心移到正坐标区，点不越界 */
    function pt(dx, dy) { return '(' + (cx + dx) + ', ' + (cy + dy) + ')'; }
    var pA = [cx + a, cy + b, 'A'], pB = [cx + b, cy - a, 'B'], pC = [cx - b, cy + a, 'C'];
    var A = pt(a, b), B = pt(b, -a), C = pt(-b, a);
    var g = gridFigSvg([pA, pB, pC]);
    return {
      id: 'drill.gridcircle', kind: 'gridcircle', title: '网格里三点定圆',
      prompt: '网格中每个小正方形的边长都是 1，一条圆弧经过格点 A' + A + '、B' + B + '、C' + C + '。' +
        '<br>这条圆弧所在圆的半径长为 √k，求 k。',
      fields: [{ type: 'num', label: 'k =', ans: k }],
      fig: { w: g.w, h: g.h, need: 1, cap: '网格图（每小格边长 1）', svg: g.svg },
      tip: '三点定圆：圆心在 AB、BC 的中垂线交点上；也可以设圆心 (x, y)，用「到三点距离相等」列两个方程。',
      explain: ['设圆心 O(x, y)。由 OA² = OB² = OC² 列出两个方程，解得圆心坐标。',
        '圆心到 A 的横向、纵向差分别是 ' + a + ' 和 ' + b + '（交换次序也一样）。',
        'r² = ' + a + '² + ' + b + '² = ' + k + '，所以 r = √' + k + '，k = ' + k + '。'],
      kp: ['三点定圆', '勾股定理']
    };
  }
  /* ④ 射门角度：圆内 > 圆上（相等）> 圆外；问最大或最小都要会说 */
  function genShoot(r) {
    var askMax = r() < 0.6;
    return {
      id: 'drill.shoot', kind: 'shoot', title: '射门角度比较（圆内/圆上/圆外）',
      prompt: '足球比赛中，从 A、B、C、D 四个位置向球门 PQ 射门，其中 P、Q、B、C 在 ⊙O 上，点 A 在 ⊙O 外，点 D 在 ⊙O 内。' +
        '射门角度是射门位置与球门两端 P、Q 所连线段的夹角。射门角度' + (askMax ? '最大' : '最小') + '的位置是（　）',
      fields: [{
        type: 'choice', label: '', ans: askMax ? 3 : 0,
        options: ['点 A 处', '点 B 处', '点 C 处', '点 D 处']
      }],
      tip: '同弧上的圆周角相等（B、C 一样大）；圆内点张角更大、圆外点更小——用外角定理比。',
      explain: ['B、C 都在圆上对着同一段弧 PQ ⟹ ∠PBQ = ∠PCQ。',
        'D 在圆内：延长 PD 交圆于 M，∠PDQ 是 △DMQ 的外角 ⟹ ∠PDQ > ∠PMQ = ∠PBQ。',
        'A 在圆外：QA 交圆于 N，∠PAQ < ∠PNQ = ∠PBQ。',
        '所以 圆外 < 圆上（相等）< 圆内：' + (askMax ? '最大在 D，最小在 A。' : '最小在 A，最大在 D。')],
      kp: ['圆周角定理', '点与圆的位置关系']
    };
  }
  /* ⑤ 等弦→等弧→等弦（依据） */
  function genEqArc(r) {
    var q = genQuizEqArc(r);
    q.id = 'drill.eqarc'; q.kind = 'eqarc'; q.title = '等弦→等弧→等弦';
    return q;
  }

  /* ---- 上周（11.18）七题的「不会」详解，与已有生成器配套 ---- */
  QZ.bsec = {
    tryIt: '「基础快练」→ 扇形周长（专项 3 题，别只算弧长）',
    kp: '弧长公式 + 扇形周长的组成（弧长 + 两条半径）',
    why: '把「周长」当成「弧长」，只算了 nπr/180，漏掉两条半径。',
    steps: ['先算弧长 l = nπr/180。', '扇形周长 = 弧长 + 2 × 半径。', '把结果拆成 kπ + c，k、c 分别填。'],
    traps: ['公式分母是 180，不是 360。', '要加两条半径，不是一条。'],
    model: 'l = nπr/180；C扇形 = l + 2r。条件：n 是圆心角的度数。'
  };
  QZ.bmiss = {
    tryIt: '「基础快练」→ 缺常数项：提公因式（专项 3 题）',
    kp: '提公因式法解缺常数项的一元二次方程',
    why: '习惯性两边同除 x，把 x = 0 这个根除没了；或者直接开平方，形式对不上。',
    steps: ['移项让右边为 0。', '左边提公因式 x。', '由 ab = 0 ⟹ a = 0 或 b = 0，得两个根（其中一个必为 0）。'],
    traps: ['两边同除 x 会丢根：方程有两个根时不能随便除。'],
    model: 'ab = 0 ⟺ a = 0 或 b = 0；缺常数项 ax² + bx = 0 必有一根为 0。'
  };
  QZ.apar = {
    tryIt: '「基础快练」→ 垂径定理（先练熟弦心距，再回来看两解）',
    kp: '垂径定理求弦心距 + 分类讨论（平行弦在圆心同侧/异侧）',
    why: '只画了两条弦在圆心同侧的一种图，答案少一个；或者把弦长的一半当弦心距。',
    steps: ['分别求两条弦的弦心距 d₁、d₂（勾股：d = √(r² − (弦长/2)²)）。', '同侧：距离 = |d₁ − d₂|。', '异侧：距离 = d₁ + d₂。', '两个答案都写。'],
    traps: ['「两弦平行」没给位置关系，必须分同侧、异侧。', '弦心距对应的是「弦长的一半」，不是整条弦。'],
    model: 'r² = d² + (a/2)²；平行弦距离 = |d₁ ± d₂|，取「+」是异侧、取「−」是同侧。'
  };
  QZ.arel = {
    tryIt: '「基础快练」→ 点与圆的位置关系（把「最远点是端点」练成条件反射）',
    kp: '新定义翻译 + 点与圆的位置关系（线段上最远的点必是端点）',
    why: '把「E 到线段中点的距离」当半径，端点就跑到圆外了——新定义题没翻译成「半径 ≥ max(EC, ED)」。',
    steps: ['先把新定义翻成式子：线段上所有点在圆内或圆上 ⟺ 半径 ≥ 线段上最远点到圆心的距离。', '线段上离圆心最远的点一定是端点（端点比内部点更远）。', '算出 EC、ED，取较大者当最小半径。'],
    traps: ['中点在圆内不代表整条线段在圆内。', '新定义题先逐字翻译，再算。'],
    model: '点与圆：d < r 在圆内、d = r 在圆上、d > r 在圆外；线段上到定点距离的最大值在端点取到。'
  };
  QZ.aarch = {
    tryIt: '「基础快练」→ 垂径定理（拱桥就是「连半径 + 弦心距」的建模）',
    kp: '垂径定理建模 + 勾股（拱桥半径、水位上升后的水面宽）',
    why: '把拱高当半径；水位上升时忘了 OE 要在「R − 拱高」的基础上再加。',
    steps: ['设半径 R，圆心在拱高延长线上：R² = (跨度/2)² + (R − 拱高)²。', '解出 R。', '水位上升 h 后 OE = R − 拱高 + h，水面宽 = 2√(R² − OE²)。'],
    traps: ['拱高不是半径；R − 拱高 才是弦心距。', '上升是「加在弦心距上」，不是加在半径上。'],
    model: 'r² = d² + (a/2)²；弦长 = 2√(r² − d²)。'
  };
  QZ.aiso = {
    tryIt: '「基础快练」→ 对称轴上的点构等腰三角形（专项 3 题，三种情况都要写）',
    kp: '等腰三角形存在性：三种分类 + 两点间距离公式',
    why: '只写了 CP = DP 一种情况，漏掉「以 CD 为腰」的两种，答案少一半。',
    steps: ['等腰三角形按「哪两条边相等」分三种：CP = DP、CP = CD、DP = CD。', '设 P 的坐标，用两点距离平方列方程。', '每种解完检查是否与已知点重合（重合要舍去）。'],
    traps: ['三种情况缺一不可；解出的点若正好是 D 要舍去。', '含根号的两个点也算两个解。'],
    model: '两点距离公式；分类讨论要「不重不漏」，最后回代检验。'
  };
  QZ.arange = {
    tryIt: '「基础快练」→ 闭区间最值（先把「顶点 / 端点谁大」练稳，再回开区间）',
    kp: '二次函数在开区间上的取值范围（顶点最值 + 端点比较）',
    why: '右端写成「≤」；或者没比较两个端点，直接把顶点当最大值。',
    steps: ['先看对称轴在不在区间内：在，顶点处取最小值。', '比较两个端点离对称轴的远近，远的那个更大。', '端点不在开区间内 ⟹ 最大值只能「<」，不能取等。'],
    traps: ['开区间两端都取不到，所以最值符号是「≤ y <」不是「≤ y ≤」。', '开口向上的抛物线，最大值在离对称轴较远的端点。'],
    model: 'y = a(x − h)² + k（a > 0）：最小值 k；区间最值看「顶点在不在区间内」和「端点离对称轴远近」。'
  };

  /* ---------- 模块注册表：加新训练 = 加一个模块 ----------
     数组顺序 = 每天的练习顺序 = 页签顺序 = 卡片顺序：基础快练（热身）→ 写解析式 → 大题前两步。
     改顺序只改这里；不要在别处硬编码顺序。
     题型上的 group 只影响模块页的分组标题（同 group 的卡片排在一起）；不写 group 就不分组。 */
  var MODULES = [
    {
      id: 'drill', name: '基础快练', icon: '⚡',
      desc: '九个板块、多个题型，限时一次就对：方程与代数 / 二次函数 / 反比例函数 / 圆·概念与角 / 圆·圆周角与张角 / 圆·弦与垂径 / 圆·弧长面积与应用 / 直线与圆 / 图形与变换 / 推理与证明。' +
        '（2026-11-27 按 11.25 圆2 小测补了 5 类：弦与半径求圆周角两解、直径+角平分线求弦、网格里三点定圆、射门角度比较、等弦→等弧→等弦。）' +
        '（2026-12-04 按 12.02 周三练习补了 8 类：最长弦与半径、配方根号解、首项系数不为 1 的因式分解、弦切角、圆心角求弦长、旋转路径长、线上一点定位置关系、隐圆轨迹与最短距离。）' +
        '（2026-12-12 按九上期末卷 + 第 15 周练习补 5 类：正六边形边心距、内切圆切线长求周长、圆锥侧面最短路径、绕任意点旋转 90°、反比例 + 一次图象解不等式。）' +
        '（2026-12-19 按周末作业 14–17 页补 6 类：相似对应线段比、X 型周长比、A/X 型面积比、组合图形相似面积比、平行四边形内嵌面积最值。）' +
        '（2026-12-20 按 12.19 数学思维课堂反馈补 5 类：相似对应边配对、圆中隐藏相似·一级结论、隐藏等角·认基础模型、从结论倒推比例式/相似与勾股辨析、相似判定 vs 全等判定对比。）' +
        '（2026-12-22 按 12 月月考失分与训练记录重合面补 8 类：中点轨迹、直角三角形内心轨迹、定角定长外心最值、开闭区间值域、铅垂高最大值、直角三角形存在性分类、文字约束与整数方案、弧中点与垂径求线段。）' +
        '（2026-12-22 按请假三天〔12.20–12.22〕学习内容补 4 类：圆中射影型相似、位似、直角三角形内接矩形最大面积、正五边形对角线。）' +
        '（2026-12-24 按第 17 周数学周练卷〔12.23〕卷面知识点补 12 类：根的定义整体代换、两期总额列式、单双循环比赛、二次函数三点比大小、反比例 k=xy 判断点、坐标判点与圆、内切圆扇形阴影、角平分线+等腰证切线、坐标圆直径与 y 轴相切、圆上点到直线距离最值、圆内角平分线型相似、一般三角形内接矩形最值。）' +
        '【今日重点】12.19 老师反馈的 5 项与请假三天补录的 4 项全在「相似三角形」板块；配套写第一组比例式的两个启动点另见「大题前两步 → 相似与比例线段」16/17。' +
        '大题得分点（关联圆、拱桥、等腰存在性、开区间、等边外接圆弧长、平行弦、尺规找圆心、最短路径、11.25 的 16/17/18、12.02 的 13/15/16/17/18、期末 22/23、第 15 周 15、周末作业 16/17 前两步）归「大题前两步」。',
      newKp: ['最长弦与半径', '配方根号解', '首项系数≠1 因式分解', '弦切角', '圆心角求弦', '旋转路径长', '线上一点定位置', '隐圆最短距离',
        '正六边形边心距', '切线长求周长', '圆锥侧面最短路', '绕点旋转坐标', '反比例图象解不等式',
        '相似对应线段比', 'X 型周长比', 'A/X 型面积比', '组合图形相似面积', '平行四边形内嵌最值',
        '相似对应边配对', '圆中隐藏相似·一级结论', '隐藏等角·基础模型', '倒推比例式·相似与勾股辨析', '相似与全等判定对比',
        '圆中射影型相似', '位似·画法与坐标', '内接矩形最大面积', '正五边形对角线'],
      kinds: [
        /* group 只决定模块页怎么分组显示；数组顺序 = 「开始一轮」的混抽顺序 = 今日轮换顺序 */
        /* —— 方程与代数 —— */
        { id: 'factor', name: '因式分解（十字相乘）', group: '方程与代数', gen: genFactor },
        { id: 'eq', name: '解一元二次方程', group: '方程与代数', gen: genEq },
        { id: 'radroot', name: '配方后的根号解', group: '方程与代数', gen: genRadRoot,
          learn: {
            kp: '配方法：x² − 2hx + (h² − K) = 0 ⟹ (x − h)² = K，根为 h ± √K',
            why: '把 K 当成完全平方数硬开方，或把根写成 h ± K。',
            steps: ['移项：x² − 2hx = −c。', '两边同加 h²：(x − h)² = h² − c = K。', '开平方得 x = h ± √K；K 不是完全平方数就保留根号。'],
            traps: ['开平方必须写 ±，漏掉负根。', '问 K 时填根号里面的数，不是 √K 本身。'],
            model: '配方法的适用条件：二次项系数为 1 且一次项系数为偶数，配方最快。（12.02 第 14(1) 题 x² − 6x + 1 = 0 即 h = 3、K = 8。）',
            tryIt: '基础快练 → 配方法 / 直接开平方'
          } },
        { id: 'leadfactor', name: '首项系数不为 1 的因式分解', group: '方程与代数', gen: genLeadFactor,
          learn: {
            kp: 'ax² + bx + c 用十字相乘拆成 (ax − p)(x − q)，根要除以首项系数 a',
            why: '照搬 a = 1 的十字相乘，把 2x 当 x，漏掉分数根；或两边同除以 x 丢根。',
            steps: ['把 ax² 拆成 ax × x，常数项拆成两数相乘。', '交叉相乘之和要等于 bx。', '分别令两个因式为 0：一个根是 p/a（分数），另一个是 q。'],
            traps: ['p/a 别忘了除以 a。', '两个根都要求；只有 c = 0 时才有根 0，不能随便除以 x。'],
            model: '十字相乘对 ax² + bx + c 同样成立：找 m、n 使 mn = ac 且 m + n = b，再拆项分组。（12.02 第 14(2) 题 2x² − 3x + 1 = 0。）',
            tryIt: '基础快练 → 因式分解（十字相乘）'
          } },
        { id: 'complete', name: '配方法 / 直接开平方', group: '方程与代数', gen: genComplete },
        { id: 'missingconst', name: '缺常数项：提公因式', group: '方程与代数', gen: genMissingConst },
        { id: 'eqdef', name: '一元二次方程识别', group: '方程与代数', gen: genEqDef },
        { id: 'disc', name: '判别式', group: '方程与代数', gen: genDisc },
        { id: 'vieta', name: '韦达定理', group: '方程与代数', gen: genVieta },
        { id: 'growth', name: '增长率与传播', group: '方程与代数', gen: genGrowth },
        { id: 'areaeq', name: '面积问题', group: '方程与代数', gen: genAreaEq },
        /* —— 二次函数 —— */
        { id: 'vertexprop', name: '二次函数顶点', group: '二次函数', gen: genVertexProp },
        { id: 'vertexmax', name: '顶点式最值', group: '二次函数', gen: genVertexMax },
        { id: 'coef', name: '二次函数系数', group: '二次函数', gen: genCoef },
        { id: 'plug', name: '二次函数代值', group: '二次函数', gen: genPlug },
        { id: 'shift', name: '抛物线平移', group: '二次函数', gen: genShift },
        { id: 'rangemax', name: '闭区间最值', group: '二次函数', gen: genRangeMax },
        { id: 'rangevalue', name: '开闭区间值域', group: '二次函数', gen: genRangeValue },
        { id: 'verticalheight', name: '二次函数铅垂高最大值', group: '二次函数', gen: genVerticalHeight },
        { id: 'righttriexist', name: '直角三角形存在性分类', group: '二次函数', gen: genRightTriExist },
        { id: 'wordbudget', name: '文字约束与整数方案', group: '二次函数', gen: genWordBudget },
        { id: 'fxeq', name: '二次函数与一元二次方程', group: '二次函数', gen: genFxEq },
        /* —— 反比例函数 —— */
        { id: 'invprop', name: '反比例·性质', group: '反比例函数', gen: genInvProp },
        { id: 'invarea', name: '反比例·面积', group: '反比例函数', gen: genInvArea },
        /* —— 圆：概念 → 三条辅助线 → 两个易忘推论 → 29.2–29.3 的弧与扇形 —— */
        { id: 'circledef', name: '圆的基本概念', group: '圆·概念与角', gen: genCircleDef },
        { id: 'longchord', name: '最长弦与半径', group: '圆·概念与角', gen: genLongChord,
          learn: {
            kp: '直径是圆中最长的弦；半径 = 直径 ÷ 2',
            why: '把「最长的弦」当成普通弦，或直接把弦长当半径。',
            steps: ['先看题目给的是「最长的弦」还是「半径」。', '最长的弦 = 直径 = 2 × 半径。', '给直径求半径就除以 2；给半径求最长弦就乘 2。'],
            traps: ['弦要两端都在圆上；半径只有一端在圆上，不是弦。', '别拿直径 2r 去和半径 r 混。'],
            model: '直径是经过圆心的弦，也是同圆中最长的弦：d = 2r。（12.02 第 1 题：最长弦 8 ⟹ 半径 4。）',
            tryIt: '基础快练 → 圆的基本概念'
          } },
        { id: 'ptcirc', name: '点与圆的位置关系', group: '圆·概念与角', gen: genPtCirc },
        { id: 'circum', name: '直角三角形外接圆', group: '圆·概念与角', gen: genCircum },
        { id: 'midlocus', name: '中点轨迹求最值', group: '圆·概念与角', gen: genMidLocus },
        { id: 'incenterlocus', name: '直角三角形内心轨迹', group: '圆·概念与角', gen: genIncenterLocus },
        { id: 'outercenterarea', name: '定角定长与外心最值', group: '圆·概念与角', gen: genOuterCenterArea },
        { id: 'radiusiso', name: '连半径得等腰', group: '圆·弦与垂径', gen: genRadiusIso },
        { id: 'perpchord', name: '垂径定理', group: '圆·弦与垂径', gen: genPerpChord, teach: 'C' },
        { id: 'arcchordmid', name: '弧中点与垂径求线段', group: '圆·弦与垂径', gen: genArcChordMid },
        { id: 'gridcircle', name: '网格里三点定圆', group: '圆·弦与垂径', gen: genGridCircle },
        { id: 'diam90', name: '直径所对圆周角', group: '圆·圆周角与张角', gen: genDiam90 },
        { id: 'diam45', name: '直径 + 角平分线求弦', group: '圆·圆周角与张角', gen: genDiam45, teach: 'C' },
        { id: 'cycquad', name: '圆内接四边形', group: '圆·概念与角', gen: genCycQuad },
        { id: 'circangle', name: '圆周角定理', group: '圆·圆周角与张角', gen: genCircAngle },
        { id: 'twoans', name: '弦与半径求圆周角（两解）', group: '圆·圆周角与张角', gen: genTwoAns, teach: 'C' },
        { id: 'shoot', name: '射门角度比较', group: '圆·圆周角与张角', gen: genShoot },
        { id: 'arcchord', name: '弧、弦、圆心角', group: '圆·弦与垂径', gen: genArcChord },
        { id: 'chordfac', name: '圆心角求弦长', group: '圆·弦与垂径', gen: genChordFac,
          learn: {
            kp: '作弦心距后用垂径定理：弦长 = 2R·sin(圆心角/2)，60°→R、90°→√2R、120°→√3R',
            why: '不写「作弦心距」，直接猜弦长系数；或把 √k 的 k 与系数混。',
            steps: ['作 OM ⊥ AB，垂径定理给 AM = MB、∠AOM = 半圆心角。', '在 Rt△AOM 里 AM = R·sin(半圆心角)。', '弦长 = 2AM = √k·R，三个常用角直接记结论。'],
            traps: ['半弦忘了乘 2。', '题目问 k 时只填根号里的数：弦 = √2R 的 k 是 2。'],
            model: '弦长 = 2R·sin(θ/2)；使用条件是 θ 为该弦所对的圆心角，且作弦心距后得到直角三角形。（12.02 第 9 题。）',
            tryIt: '基础快练 → 垂径定理 / 弧、弦、圆心角'
          } },
        { id: 'eqarc', name: '等弦→等弧→等弦', group: '圆·弦与垂径', gen: genEqArc },
        { id: 'arclen', name: '弧长', group: '圆·弧长面积与应用', gen: genArcLen, teach: 'C' },
        { id: 'rotpath', name: '旋转路径长', group: '圆·弧长面积与应用', gen: genRotPath,
          learn: {
            kp: '旋转时点的路径是圆弧：半径 = 到旋转中心的距离，弧长 = θπR/180',
            why: '把路径当直线段算成 θR；或把「旋转角」与「转过几圈」混。',
            steps: ['确定旋转中心和这个点到中心的距离 R。', '确认路径是圆弧而不是线段。', '代弧长公式 l = θπR/180；问 kπ 时就填 k。'],
            traps: ['不要把弧长写成 θR（那是弧度制下的形式）。', '点 C 走的路和它扫过的面积不是一回事。'],
            model: '弧长 l = nπr/180 = (n/360)·2πr；n 是圆心角度数（这里是旋转角）。（12.02 第 11 题：旋转 60°、AC = 3√3。）',
            tryIt: '基础快练 → 弧长'
          } },
        { id: 'sector', name: '扇形面积', group: '圆·弧长面积与应用', gen: genSector, teach: 'C' },
        { id: 'cone', name: '圆锥的侧面积', group: '圆·弧长面积与应用', gen: genCone },
        /* —— 直线与圆（第 30 章） —— */
        { id: 'linecircle', name: '直线与圆的位置关系', group: '直线与圆', gen: genLineCircle },
        { id: 'linepoint', name: '线上一点定位置关系', group: '直线与圆', gen: genLinePoint,
          learn: {
            kp: '垂线段最短 ⟹ d ≤ OP；OP = r 时直线与圆「相切或相交」，不能只说相切',
            why: '把「直线上有一点在圆上」直接当成切线；或拿点与圆心距离和直径比。',
            steps: ['d 是圆心到直线的垂线段长度，对线上任意点 P 都有 d ≤ OP。', '拿 d 与半径 r 比：d < r 相交、d = r 相切、d > r 相离。', 'OP = r 时 d ≤ r，相切和相交都可能，答「相切或相交」。'],
            traps: ['相切只有一个公共点，割圆有两个——线上一点在圆上并不能排除割圆。', '比的是半径 r，不是直径 2r。'],
            model: '直线与圆的位置关系 ⟺ 圆心到直线的距离 d 与半径 r 的大小关系；垂线段最短给出 d ≤ OP。（12.02 第 10 题。）',
            tryIt: '基础快练 → 直线与圆的位置关系'
          } },
        { id: 'tanprop', name: '切线的性质', group: '直线与圆', gen: genTanProp },
        { id: 'tanjudge', name: '切线的判定', group: '直线与圆', gen: genTanJudge },
        { id: 'tanchord', name: '弦切角（切线与弦）', group: '直线与圆', gen: genTanChord, teach: 'C',
          learn: {
            kp: '弦切角 = 所夹弧所对的圆周角 = 圆心角的一半（不同于「切线⊥半径」的 90°）',
            why: '把切线与弦的夹角当成 90°；或把弦切角与圆心角相等。',
            steps: ['先找出切线与弦夹住的那段弧。', '写「弦切角 = 该弧所对的圆周角」。', '若给圆心角就除以 2；若给圆周角就直接相等。'],
            traps: ['90° 是切线与过切点的半径的夹角，不是与任意弦的夹角。', '同弧的圆周角与弦切角相等，圆心角是它们的 2 倍。'],
            model: '弦切角定理：切线与弦的夹角等于所夹弧所对的圆周角；条件是该弦过切点。（12.02 第 4 题。）',
            tryIt: '基础快练 → 圆周角定理 / 切线的性质'
          } },
        { id: 'tanlen', name: '切线长定理', group: '直线与圆', gen: genTanLen },
        { id: 'incircle', name: '三角形的内切圆', group: '直线与圆', gen: genIncircle },
        { id: 'regular', name: '正多边形与圆', group: '直线与圆', gen: genRegular },
        /* —— 图形与变换 —— */
        { id: 'rot', name: '旋转后坐标', group: '图形与变换', gen: genRot },
        { id: 'sym', name: '中心对称点', group: '图形与变换', gen: genSym },
        { id: 'symshape', name: '对称图形判断', group: '图形与变换', gen: genSymShape },
        /* —— 推理与证明 —— */
        { id: 'absurd', name: '反证法第一步', group: '推理与证明', gen: genAbsurd },
        /* —— 保留的一点圆计算基础（其余圆考点归大题前两步） —— */
        { id: 'secperim', name: '扇形周长', group: '圆·弧长面积与应用', gen: genSecPerim },
        { id: 'circumcenter', name: '三角形外心', group: '圆·弦与垂径', gen: genCircumCenter },
        /* —— 第二十九章《圆》单元测试卷补的五个基础考点（2026-11-21） —— */
        { id: 'chordradius', name: '弦等于半径（等边三角形）', group: '圆·弦与垂径', gen: genChordRadius },
        { id: 'cycqext', name: '圆内接四边形·外角', group: '圆·概念与角', gen: genCycQuadExt },
        { id: 'concentric', name: '同心圆·一条弦截两圆', group: '圆·弦与垂径', gen: genConcentric },
        { id: 'bowarea', name: '弓形面积（扇形 − 三角形）', group: '圆·弧长面积与应用', gen: genBowArea, teach: 'C' },
        { id: 'circnum', name: '确定圆的个数', group: '圆·概念与角', gen: genCircNum },
        /* —— 2026-12-02 周三练习补 —— */
        { id: 'hiddenarc', name: '隐圆轨迹与最短距离', group: '圆·弦与垂径', gen: genHiddenArc,
          learn: {
            kp: '两个角相等 + 直角 ⟹ 动点在「以某线段为直径」的隐圆上；圆外一点到圆上最短距离 = 圆心距 − 半径',
            why: '看不出轨迹是圆，硬设坐标求最值；或只算圆心距忘了减半径。',
            steps: ['把 ∠PAB = ∠PBC 结合 ∠ABC = 90° 改写：∠PAB = 90° − ∠PBA ⟹ ∠APB = 90°。', '由「对直径的圆周角是直角」反推 P 在以 AB 为直径的圆上。', '设 M 为 AB 中点，CP 最小 = CM − 半径。'],
            traps: ['轨迹要去掉端点（P 在三角形内部）。', '最短距离是 CM − r，不是 CM；若点在圆内才是 r − CM。'],
            model: '隐圆模型：定线段 AB 对定角 90° ⟹ 动点 P 在以 AB 为直径的圆上；最短路径 = |圆心距 − 半径|。（12.02 第 13 题。）',
            tryIt: '大题前两步 → 13 隐圆轨迹 · 最短距离'
          } },
        /* —— 2026-12-12 九上期末卷 + 第 15 周练习补 —— */
        { id: 'hexapothem', name: '正六边形边心距', group: '直线与圆', gen: genHexaPothem,
          learn: {
            kp: '正六边形中心角 60° ⟹ 半径 = 边长；边心距 = (√3/2)R',
            why: '把正六边形套成正三角形的「边心距 = R/2」，或忘记半径与边长相等。',
            steps: ['中心角 360°/6 = 60°，△OAB 等边 ⟹ 边长 = R。', '边心距 = R·cos30° = (√3/2)R。'],
            traps: ['正三角形边心距是 R/2，正六边形是 √3R/2，别混。'],
            model: '正 n 边形边心距 d = R·cos(180°/n)；n = 6 时 d = √3R/2。（第 15 周第 5 题。）',
            tryIt: ''
          } },
        { id: 'tanperim', name: '内切圆切线长求周长', group: '直线与圆', gen: genTanPerim,
          learn: {
            kp: '顶点切线长 = 半周长 − 对边；沿切线剪角的小三角形周长 = 2×切线长',
            why: '逐段去求 AD、AE、DE，绕远路；或把半周长当成切线长。',
            steps: ['用勾股或已知三边求半周长 p。', 'A 点切线长 = p − 对边 BC。', 'DE 也是切线，转移切线段 ⟹ 周长 = 2(p − BC)。'],
            traps: ['要减的是顶点 A 的对边 BC，不是邻边。'],
            model: '同一点引两条切线相等；剪下的小三角形周长 = AC + AB − BC。（第 15 周第 6 题。）',
            tryIt: ''
          } },
        { id: 'conepath', name: '圆锥侧面最短路径', group: '圆·弧长面积与应用', gen: genConePath,
          learn: {
            kp: '侧面展开扇形：半径 = 母线 l，圆心角 θ = 360r/l；展开图上两点连线最短',
            why: '直接拿轴截面里的线段当最短——那条线不在圆锥侧面上。',
            steps: ['求展开扇形圆心角 θ = 360r/l。', 'A、B 是底圆直径两端 ⟹ 展开夹角 θ/2。', '在展开图上用余弦定理求 AC。'],
            traps: ['展开后 A 与 B 的夹角是 θ/2 不是 θ；C 在母线中点，OC = l/2。'],
            model: '空间最短路径 ⟹ 展开成平面，两点之间线段最短。（第 15 周第 11 题。）',
            tryIt: ''
          } },
        { id: 'rotabout', name: '绕任意点旋转 90° 求坐标', group: '图形与变换', gen: genRotAbout,
          learn: {
            kp: '向量旋转 + 加回旋转中心：绕点 A 转，先把 B−A 成向量，转完再加回 A',
            why: '直接对 B 的坐标套「(x,y)→(y,−x)」——那只适用于绕原点。',
            steps: ['算向量 AB = B − A。', '顺时针 90°：(u,v)→(v,−u)；逆时针：(−v,u)。', '把 A 的坐标加回去得 C。'],
            traps: ['旋转中心不是原点时一定要「减、转、加」三步；别忘加回 A。'],
            model: '绕点 A 旋转 = 平移到原点 → 旋转 → 平移回去。（期末第 8 题。）',
            tryIt: ''
          } },
        { id: 'inverseineq', name: '反比例 + 一次图象解不等式', group: '反比例函数', gen: genInverseIneq,
          learn: {
            kp: '用交点横坐标分段，看哪条图象在上方；x = 0 是断点，取不到',
            why: '把两个交点之间整段当成解，跨过了 x = 0；或漏掉等号端点。',
            steps: ['标出两交点的横坐标 p < 0 < q。', '分 x≤p、p<x<0、0<x<q、x≥q 四段，看双曲线与直线谁高。', '有等号时交点取到；x = 0 永远不取。'],
            traps: ['负半轴和正半轴要分开写，中间用「或」；别写成 p ≤ x ≤ q 连通两段。'],
            model: '图象解不等式：找交点 → 分段 → 看高低 → 写端点。（期末第 19 题。）',
            tryIt: ''
          } },
        /* —— 相似三角形（2026-12-19 周末作业 14–17 页新增） —— */
        { id: 'simlin', name: '相似对应线段比=相似比', group: '相似三角形', gen: genSimLin,
          learn: {
            kp: '相似三角形对应高/中线/角平分线之比 = 相似比；面积比 → 相似比要开方',
            why: '把面积比直接当线段比；或把相似比方向搞反（小:大 写成 大:小）。',
            steps: ['先定相似比 k = 小:大。', '对应线段（高/中线/角平分线）比 = k，直接乘。', '若给的是面积比，先约分、再开方得 k。'],
            traps: ['面积比才开方；线段之间直接用相似比。'],
            model: '对应线段比 = k；面积比 = k²。（周末作业 14 页易错点睛 / 14-1、14-2、14-4。）',
            tryIt: ''
          } },
        { id: 'simperim', name: 'X 型相似周长比=相似比', group: '相似三角形', gen: genSimPerim,
          learn: {
            kp: '相似三角形周长比 = 相似比 = 对应边比；X 型对应边是两条平行边',
            why: '把 X 型里 AC 与 BD 的对应边错配成 AB 与 CD。',
            steps: ['由平行线 + 对顶角确认相似。', '写出周长比 = 相似比。', '对应边比 = 相似比，按对应顶点顺序写。'],
            traps: ['X 型两条交叉线不是对应边；平行边才是对应边。'],
            model: '周长比 = 相似比 = 对应边比。（周末作业 14 页 14-3。）',
            tryIt: ''
          } },
        { id: 'simareaA', name: 'A 型相似面积比=相似比²', group: '相似三角形', gen: genSimAreaA,
          learn: {
            kp: 'DE∥BC ⟹ △ADE∽△ABC；面积比 = (DE/BC)²',
            why: '面积比漏平方，直接填线段比；或反过来求线段比时忘了开方。',
            steps: ['由平行得相似、写出相似比 k。', '面积比 = k²；已知面积比求线段比就开方。'],
            traps: ['A 型小三角套在顶上，别和 X 型混。'],
            model: '面积比 = 相似比²。（周末作业 14 页 14-5。）',
            tryIt: ''
          } },
        { id: 'simareaX', name: 'X 型相似面积比=相似比²', group: '相似三角形', gen: genSimAreaX,
          learn: {
            kp: 'AB∥CD ⟹ △AOB∽△COD；面积比 = (CD/AB)²',
            why: '把 X 型对应边配错；或面积比漏平方。',
            steps: ['由平行 + 对顶角确认相似。', '相似比 = 平行边之比 CD/AB。', '面积比 = 相似比²。'],
            traps: ['对应的是两条平行边 CD 与 AB，不是交叉线。'],
            model: '面积比 = 相似比²。（周末作业 14 页 14-6，云南中考。）',
            tryIt: ''
          } },
        { id: 'simareacomb', name: '组合图形相似面积比', group: '相似三角形', gen: genSimAreaComb,
          learn: {
            kp: '先证相似 → 面积比 = k² → 由部分面积回代求整体或差',
            why: '只算出面积比就停手，忘了回代求具体面积；或把梯形中位线的相似比当成 1/3。',
            steps: ['找相似三角形（共角 / A 型 / 梯形中位线 X 型）。', '写出相似比 k，平方得面积比。', '设未知面积，按面积比列式，回代求解。'],
            traps: ['梯形中位线 EF 在正中间：△PMN∽△PAD 的相似比是 1/2（高比），不是边长比 1/3。'],
            model: '面积比 = 相似比²；中位线把高平分。（周末作业 14-7/8、15-9/10(2)。）',
            tryIt: ''
          } },
        { id: 'simmaxarea', name: '平行四边形内嵌相似面积比与最值', group: '相似三角形', gen: genSimMaxArea,
          learn: {
            kp: '设 t=EA/EF，由相似得 S▱/S△=2t(1−t)，二次函数最值在 t=1/2',
            why: '把面积比写成 t(1−t) 漏了系数 2；或最值点取错。',
            steps: ['设 t = EA/EF，由 △EAD∽△EFG 得 AD = t·FG、▱ 高 = (1−t)H。', 'S▱/S△ = 2t(1−t)。', '开口向下，t=1/2 取最大 1/2。'],
            traps: ['▱ 面积 = 底×高，△ 面积带 ½，所以比值是 2t(1−t) 不是 t(1−t)。'],
            model: '相似 + 二次函数最值。（周末作业 15-12，广州模拟改编。）',
            tryIt: ''
          } },
        /* —— 2026-12-20 按 12.19 数学思维课堂反馈补 5 类 —— */
        { id: 'simcorr', name: '相似对应边配对·长对长/短对短', group: '相似三角形', gen: genSimCorr,
          learn: {
            kp: '相似三角形对应边按大小一一对应：最短边对最短边、最长边对最长边',
            why: '按字母位置硬配（AB↔DE），把对应边找反、相似比方向写反。',
            steps: ['把两个三角形的边各自从小到大排序。', '按长短一一对应，写出对应边。', '相似比 = △ABC 的边 : △DEF 的对应边（本题 ABC 较小，就是 小:大），按对应边取比值。'],
            traps: ['字母顺序未必是对应顺序，先排序再看。', '长边对长边、短边对短边，别混。'],
            model: '对应边按长短配对。（12.19 课堂反馈难点①：对应边容易找错和找反。）',
            tryIt: '本板块「相似对应边配对」；按对应顶点写比例式另见「大题前两步 → 三点定形·写第一组比例式」'
          } },
        { id: 'simcircle', name: '圆中隐藏相似·先标一级结论', group: '相似三角形', gen: genSimCircle,
          learn: {
            kp: '圆中藏相似：见直径标 90°，见同弧标圆周角相等，再导角证相似',
            why: '相似三角形被弧和半径盖住，审题时不标一级结论，找不到等角。',
            steps: ['审题时先在图上画一级结论（直径 ⟹ 90° / 同弧圆周角相等）。', '用圆定理导角，标出两组对应相等角。', '按对应顶点顺序写出相似三角形。'],
            traps: ['同弧才相等；同弦两侧互补。', '对应顶点顺序写反，比例式就错。'],
            model: '直径所对圆周角 = 90°；同弧圆周角相等；两角对应相等 ⟹ 相似。（12.19 课堂反馈难点②。）',
            tryIt: '本板块「圆中隐藏相似·先标一级结论」；配「圆·圆周角与张角」板块的圆周角定理一起练'
          } },
        { id: 'simmodel', name: '隐藏等角·认基础模型', group: '相似三角形', gen: genSimModel,
          learn: {
            kp: 'A / 反A / X / 三垂直 / 8字 / 旋转六类模型的隐藏等角来源',
            why: '看不到公共角、对顶角、同弧圆周角等隐藏等角，提取不出基础模型。',
            steps: ['先在图上标出隐藏的相等角。', '按等角来源判断属于哪个模型。', '写出对应顶点顺序与相似比。'],
            traps: ['A 型与反 A 型的对应角不同。', 'X 型靠对顶角，8 字型靠同弧圆周角，别混。'],
            model: '六类基础模型：A 型 / 反 A 型 / X 型 / 三垂直 / 8 字 / 旋转型。（12.19 课堂反馈难点③。）',
            tryIt: '本板块「隐藏等角·认基础模型」（六类各一组）；A/X 型计算接本板块前几张卡'
          } },
        { id: 'simsolve', name: '从结论倒推比例式·相似与勾股辨析', group: '相似三角形', gen: genSimSolve,
          learn: {
            kp: '从所求结论倒推应列哪组对应边比例；相似求边与勾股定理的分工',
            why: '比例式列错（对应边错位）、交叉相乘算错；看到直角三角形就硬套相似或勾股。',
            steps: ['从所求线段倒推：要把它放进比例式的哪一端。', '按对应顶点顺序写出比例式。', '交叉相乘解方程；已知两直角边求斜边直接用勾股。'],
            traps: ['斜边上的高用相似 CD²=AD·BD，不是勾股。', '已知 AD、BD 求 CD 时勾股有三个未知边，不够用。'],
            model: '平行线分线段成比例 / 射影定理 / 勾股定理。（12.19 课堂反馈难点④。）',
            tryIt: '本板块「从结论倒推比例式」；写第一组比例式另见「大题前两步 → 三点定形 / 等线段代换」'
          } },
        { id: 'simvscong', name: '相似判定 vs 全等判定·对比', group: '相似三角形', gen: genSimVsCong,
          learn: {
            kp: '相似判定 AA/SSS/SAS 与全等判定 SSS/SAS/ASA/AAS/HL 的对比',
            why: '把「两边成比例 + 夹角相等」当成全等 SAS；把「两角相等」当成全等；忘了全等是相似比为 1 的特例。',
            steps: ['先看条件给的是「边相等」还是「边成比例」。', '边成比例 → 相似判定（AA / SSS / SAS）；边相等且满足全等条件 → 全等（SSS / SAS / ASA / AAS / HL）。', '全等必相似，相似未必全等；只有两角相等时只能证相似。'],
            traps: ['两角相等只能证相似，证全等还要一组对应边相等。', 'SSA 不是全等也不是相似的判定。'],
            model: '相似判定 vs 全等判定。（12.19 课堂重点：相似与全等判定的对比。）',
            tryIt: '本板块「相似判定 vs 全等判定对比」；全等构造见「大题前两步 → 旋转全等」'
          } },
        /* —— 2026-12-22 请假三天学习内容补 4 类基础题型 —— */
        { id: 'simproj', name: '圆中射影型相似·垂径与切割线', group: '相似三角形', gen: genSimProj,
          learn: {
            kp: '直径所对圆周角 90° + 垂径 ⟹ △APC∽△CPB，PC²=PA·PB；切线-割线 BD²=CD·DE',
            why: '想直接用勾股定理求 PC 或 BD，但两条直角边都不知道；或把 DE 当成 CD、R。',
            steps: ['见直径标 90°；见弦⊥直径标 PC = PD（垂径定理）。', '射影型相似：PC² = PA·PB；切线型：连半径 OB 得 Rt△OBD，BD² = CD·(CD+2R) = CD·DE。', '按所求量代入列式。'],
            traps: ['PC 是半弦，弦长 CD = 2PC。', '割线经过圆心时 DE = CD + 2R（E 是 C 的对径点），不是 CD 也不是 OD。'],
            model: '射影型相似 / 切割线定理。（图形研究5 类型一「构射影型相似」、教材 31 章 Q11。）',
            tryIt: '本板块「圆中射影型相似」；找相似三角形另见「圆中隐藏相似·先标一级结论」'
          } },
        { id: 'simhomothety', name: '位似·两种画法与坐标变换', group: '相似三角形', gen: genSimHomothety,
          learn: {
            kp: '位似中心同侧/异侧两种画法；以原点为中心 (x,y)→(kx,ky)（未限定同侧/异侧时两组解）；对应边比 = 相似比，面积比 = 相似比²；位似必相似，相似不一定位似。',
            why: '只画同侧一种；把相似比方向乘反；k<0 时只给一个坐标变号；把面积比当成相似比；把「相似」和「位似」画等号。',
            steps: ['看清相似比是新图:原图还是原图:新图，以及是否限定同侧/异侧或象限。', '同侧取 +k，异侧取 −k，各画一个，共 2 种。', '坐标位似：两个坐标都乘 k；题目没限定方向时 (kx,ky) 与 (−kx,−ky) 两组都要写。', '面积比 = (OA:OA′)²；判断位似要看「对应点连线是否共点」。'],
            traps: ['相似比按「新图:原图」读，别把分子分母乘反。', 'k < 0 时横、纵坐标都变号；面积比要平方，不是相似比本身。'],
            model: '位似 = 特殊相似 + 对应点连线过同一点。（教材 31 章 Q12、教案第 10–11 课时。）',
            tryIt: '本板块「位似·两种画法与坐标变换」'
          } },
        { id: 'simrectmax', name: '直角三角形内接矩形最大面积', group: '相似三角形', gen: genSimRectMax,
          learn: {
            kp: '两种摆法：① 一边贴斜边——设高 x，由 △CHG∽△CAB 得 S=(c/h)·x(h−x)，x=h/2 时 S_max=ab/4；② 一角卡在直角顶点 C——设 CN=x，由 △AMP∽△ACB 得 PN=a−(a/b)x，x=b/2 时 S_max=ab/4。',
            why: '没看清矩形贴在哪条边上就硬套公式；或只设底不设高，没用相似把另一条边表示出来。',
            steps: ['先看清矩形是「一边贴斜边」还是「一角卡在直角顶点 C」，P、M、N 各在哪条边上。', '贴斜边：求斜边 c 与斜边高 h=ab/c，设高 x，HG = c(h−x)/h，S=(c/h)·x(h−x)，x=h/2 时最大。', '角卡 C：设 CN=x，MP∥BC ⟹ △AMP∽△ACB，PN = AC − (AC/BC)x，S=x·PN，x=BC/2 时最大。', '两种摆法最大面积都等于 ab/4，但推导过程不同，不能只记结论。'],
            traps: ['贴斜边时高是「斜边高的一半」，不是「斜边的一半」；角卡 C 时 x 是「BC 的一半」，不是「AC 的一半」。'],
            model: '相似 + 二次函数最值。（教材 31 章 Q13、教案第 9 课时例 2。）',
            tryIt: '本板块「直角三角形内接矩形最大面积」；平行四边形内嵌最值见「平行四边形内嵌相似面积比与最值」'
          } },
        { id: 'pentadiag', name: '正五边形对角线·黄金分割', group: '相似三角形', gen: genPentaDiag,
          learn: {
            kp: '正五边形各条对角线相等；边长 a 时对角线 d = a(1+√5)/2，满足 d² − a·d = a²',
            why: '把黄金比 (1+√5)/2 与倒数 (√5−1)/2 搞混；把「对角线相等」当成显然而不给理由。',
            steps: ['正五边形内角 108°，等腰△ABC 得 ∠BAC = 36°。', '连 AC、BD 交于 P，由角度得 △ABP∽△CAB（或用托勒密定理）。', '列 d² = a² + a·d，取正根 d = a(1+√5)/2。'],
            traps: ['对角线比边长长，答案必大于 a；各条对角线所对圆心角都是 144°，所以相等。'],
            model: '正多边形 + 相似 / 黄金分割。（教材 31 章 Q14。）',
            tryIt: '本板块「正五边形对角线·黄金分割」'
          } },
        /* —— 2026-12-22 教案第 8–11 课时补强：相似应用题 + 位似辨析/面积比/坐标两解 + 矩形另一摆法 —— */
        { id: 'simapp', name: '相似三角形应用·影长/影落墙/测河宽/镜子/标杆', group: '相似三角形', gen: genSimApp,
          learn: {
            kp: '生活里的测量题都翻译成两个相似直角三角形：影长测高用「物高:影长相等」；影落墙先作水平线，地面影算高再加墙上影；测河宽用 A 型（小三角套大三角，PS=PQ+QS）；镜子测高用反射角=入射角；标杆测高只取眼睛水平线以上的段。',
            why: '场景看着花，其实都是「找两个直角 + 一个公共角/平行光线」列一条比例式；最容易错在对应关系配反、墙上影长重复计算、分母只写 QS。',
            steps: ['先把场景画成两个直角三角形，标出已知与所求。', '同一时刻太阳光平行 → 物高:影长相等；影子落墙 → 过墙上影顶作水平线，先算地面影对应的高，再加墙上那段。', '测河宽：△PQR∽△PST，PQ/(PQ+QS)=QR/ST，解出 PQ。', '镜子测高：眼高:人到镜 = 楼高:楼到镜；标杆测高：只取眼睛水平线以上列相似，最后加回眼高。'],
            traps: ['影长必须是同一时刻测的；物高配物高、影长配影长。', '墙上影长是竖直高度，直接加回物高，不能除以影长再算一遍。', '测河宽分母是整条 PS = PQ + QS，不是 QS。'],
            model: '相似三角形应用举例（影长 / 影落墙 / 测河宽 / 镜子 / 标杆）。（教案《课程全策》第 8–9 课时。）',
            tryIt: '本板块「相似三角形应用」；A 型相似另见「隐藏等角·认基础模型」'
          } },
        /* —— 2026-12-24 按第 17 周数学周练卷（12.23）卷面知识点补 12 类 —— */
        { id: 'rootvalue', name: '根的定义·整体代换求值', group: '方程与代数', gen: genRootValue },
        { id: 'growthsum', name: '增长率·两期总额列式', group: '方程与代数', gen: genGrowthSum },
        { id: 'doubleloop', name: '单/双循环比赛场次', group: '方程与代数', gen: genDoubleLoop },
        { id: 'quadcompare', name: '二次函数三点函数值比较', group: '二次函数', gen: genQuadCompare },
        { id: 'invpoint', name: '反比例·k=xy 判断点', group: '反比例函数', gen: genInvPoint },
        { id: 'coordptcirc', name: '坐标判断点与圆位置', group: '圆·概念与角', gen: genCoordPtCirc },
        { id: 'incirclearea', name: '内切圆与扇形阴影面积', group: '圆·弧长面积与应用', gen: genIncircleArea },
        { id: 'tanbisect', name: '角平分线+等腰证切线', group: '直线与圆', gen: genTanBisect },
        { id: 'diamtangent', name: '坐标圆·直径与 y 轴相切', group: '直线与圆', gen: genDiamTangent },
        { id: 'circlelinedist', name: '圆上点到直线距离最值', group: '圆·弧长面积与应用', gen: genCircleLineDist },
        { id: 'angbisim', name: '圆内角平分线型相似', group: '相似三角形', gen: genAngBiSim },
        { id: 'trirecmax', name: '一般三角形内接矩形最值', group: '相似三角形', gen: genTriRecMax }
      ]
    },
    {
      id: 'write', name: '写解析式', icon: '✍️',
      desc: '从条件写出解析式：设 → 代 → 求。补的是「会读图、不会写式」这一断点；含拱桥建模与「对称轴 + 一点」求一般式。',
      kinds: [
        { id: 'vertex', name: '顶点式求 a', gen: genVertex },
        { id: 'intercept', name: '交点式写解析式', gen: genIntercept },
        { id: 'inverse', name: '反比例求 k', gen: genInverse },
        { id: 'profit', name: '利润建模（涨/降价）', gen: genProfit },
        { id: 'segment', name: '线段解析式', gen: genSegment },
        { id: 'piece', name: '分段函数', gen: genPiece },
        { id: 'arch', name: '拱桥建模', gen: genArch },
        { id: 'axis', name: '对称轴求一般式', gen: genAxis }
      ]
    },
    {
      id: 'entry', name: '大题前两步', icon: '🚪',
      desc: '只写每道大题的前 1–2 个得分点，不求解。补的是「大题空白」这一断点；来源：期中卷 20–25、第 11/12 周卷、错题本、12.02 周三练习的隐圆轨迹/尺规作圆/切线证明/旋转全等/分类讨论，以及 2026-12-19 周末作业 16/17 页的相似证明启动点（三点定形、等线段代换）。按板块分组，可单题专项，也可板块随机。',
      newKp: ['隐圆轨迹', '尺规作圆 + 切线判定', '切线证明第一步', '矩形取线段', '垂直平分 + 矩形', '旋转全等', '分类讨论', '三点定形写比例式', '等线段代换写相似'],
      items: ENTRY
    },
    /* ---------- 小测错题：两周错题合并（2026-11-27 起，取代临时项目「本周错题」） ----------
       来源：① 第 12 周限时练习（11.18）的错题与不会题——第 10、11、12、16 题 + 附加题（卷面第 17 题）；
             ② 11.25 圆2 周三练习卷（46/100：选择错 3、5、8；填空错 10、11、12；解答 15 判错、16(2) 错、17、18 空白）。
       分组：基础题（先把该拿的分拿住）/ 进阶题（大题与分类讨论，给更详细解析）。
       每题 kinds 里的 learn = 考点 / 错因 / 分步解法 / 易错步骤 / 公式模型，练习页「不会」按钮展开；
       裁切图 key：q* = 11.18 卷（week12-img.js），w13-q* = 11.25 卷（week13-img.js）。
       下线方式：删本模块 + 科目配置 tabs 里那一行，其余不动。 */
    {
      id: 'quiz', name: '小测错题', icon: '🎯', daily: false,
      desc: '两周小测错题合并（11.18 限时练习 + 11.25 圆2 周三练习卷）。本周卷 46/100：选择错第 3、5、8 题，填空第 10、11、12 题失分，解答第 15 题判错、第 16(2) 错、第 17、18 题空白。' +
        '按「基础题 / 进阶题」分组：基础题是把该拿的分拿住（垂径、概念、两解、角平分线、三点定圆、扇形周长、提公因式）；' +
        '进阶题给更详细解析（易错步骤、思路、公式模型与使用条件）。每题都能点「不会」看原题截图 + 分步解法 + 考点。',
      diag: [
        '成绩：46/100（选择 20/32 · 填空 10/16 · 解答 16/52）。选择错第 3、5、8 题；填空第 10、11、12 题失分；解答第 15 题判错、第 16(2) 错、第 17、18 题空白；第 13、14 题满分。',
        '概念与条件缺失（第 5 题）：平分弦的直径要「弦不是直径」、等弧要「同圆或等圆」、三点定圆要「不共线」——结论记住了，条件没记住。',
        '分类讨论漏解（第 11 题、上周第 11/17 题）：只画了一种图（A 在优弧上 / 两弦同侧 / 只算 CP=DP），答案少一半。',
        '审题与读图（第 10 题、第 8 题）：网格题没把圆弧补成整圆找圆心；射门题凭「离得近角度大」选，没接上圆周角比较。',
        '方法与建模（第 15、16、17、18 题）：证明跳步、没有第一句依据；大题不写第一步，于是整题空白——这是 36 分里最大的一块。',
        '计算与根号处理（第 12 题）：直径得 90°、角平分线得 45° 都想到了，但 BD/CD 的 √2 关系写错（BD = AB/√2 不是 AB/2）。'
      ],
      kinds: [
        /* —— 基础题 —— */
        { id: 'b3', name: '第 3 题 · 垂径定理求弦长（11.25）', group: '基础题 · 该拿的分',
          ref: '3', refLabel: '11.25 第 3 题', learn: QZ.b3,
          crop: { key: 'w13-q3', cap: '卷面原题：11.25 圆2 周三练习卷 第 3 题（变式：半径倍数与问法都会换，做法同一套）' }, gen: genQuizPerpChord },
        { id: 'b5', name: '第 5 题 · 圆的概念辨析（11.25）', group: '基础题 · 该拿的分',
          ref: '5', refLabel: '11.25 第 5 题', learn: QZ.b5,
          crop: { key: 'w13-q5', cap: '卷面原题：11.25 圆2 周三练习卷 第 5 题（变式：选项与问法会换）' }, gen: genQuizConcept },
        { id: 'b11', name: '第 11 题 · 弦与半径求圆周角（两解）（11.25）', group: '基础题 · 该拿的分',
          ref: '11', refLabel: '11.25 第 11 题', learn: QZ.b11,
          crop: { key: 'w13-q11', cap: '卷面原题：11.25 圆2 周三练习卷 第 11 题（变式：数字会换，做法同一套）' }, gen: genQuizTwoAns },
        { id: 'b12', name: '第 12 题 · 直径 + 角平分线求弦（11.25）', group: '基础题 · 该拿的分',
          ref: '12', refLabel: '11.25 第 12 题', learn: QZ.b12,
          crop: { key: 'w13-q12', cap: '卷面原题：11.25 圆2 周三练习卷 第 12 题（变式：数字会换，做法同一套）' }, gen: genQuizDiamBisector },
        { id: 'b10', name: '第 10 题 · 网格里三点定圆（11.25）', group: '基础题 · 该拿的分',
          ref: '10', refLabel: '11.25 第 10 题', learn: QZ.b10,
          crop: { key: 'w13-q10', cap: '卷面原题：11.25 圆2 周三练习卷 第 10 题（变式：下面这张图的三点会换）' }, gen: genQuizGrid },
        { id: 'bsec', name: '第 10 题 · 扇形周长（11.18）', group: '基础题 · 该拿的分',
          ref: '10', refLabel: '11.18 第 10 题', learn: QZ.bsec,
          crop: { key: 'q10', cap: '卷面原题：第 12 周限时练习（11.18）第 10 题（变式：数字会换，做法同一套）' }, gen: genSecPerim },
        { id: 'bmiss', name: '第 13 题(1) · 缺常数项提公因式（11.18）', group: '基础题 · 该拿的分',
          ref: '13', refLabel: '11.18 第 13 题 (1)', learn: QZ.bmiss,
          crop: { key: 'q13', cap: '卷面原题：第 12 周限时练习（11.18）第 13 题（第 2 小题已会，不重复；变式：数字会换，做法同一套）' }, gen: genMissingConst },

        /* —— 进阶题 —— */
        { id: 'a8', name: '第 8 题 · 射门角度比较（11.25）', group: '进阶题 · 拉分',
          ref: '8', refLabel: '11.25 第 8 题', learn: QZ.a8,
          crop: { key: 'w13-q8', cap: '卷面原题：11.25 圆2 周三练习卷 第 8 题' }, gen: genQuizGoal },
        { id: 'a15', name: '第 15 题 · 等弦→等弧→等弦（11.25）', group: '进阶题 · 拉分',
          ref: '15', refLabel: '11.25 第 15 题', learn: QZ.a15,
          crop: { key: 'w13-q15', cap: '卷面原题：11.25 圆2 周三练习卷 第 15 题' }, gen: genQuizEqArc },
        { id: 'a16', name: '第 16 题 · 平行四边形 + 圆（11.25）', group: '进阶题 · 拉分',
          ref: '16', refLabel: '11.25 第 16 题', learn: QZ.a16,
          crop: { key: 'w13-q16', cap: '卷面原题：11.25 圆2 周三练习卷 第 16 题' }, gen: genQuizParaCircle },
        { id: 'a17', name: '第 17 题 · BC 为直径：形状与 AD（11.25）', group: '进阶题 · 拉分',
          ref: '17', refLabel: '11.25 第 17 题', learn: QZ.a17,
          crop: { key: 'w13-q17', cap: '卷面原题：11.25 圆2 周三练习卷 第 17 题' }, gen: genQuizDiamEqui },
        { id: 'a18', name: '第 18 题 · 附加题综合（11.25）', group: '进阶题 · 拉分',
          ref: '18', refLabel: '11.25 第 18 题（附加）', learn: QZ.a18,
          crop: { key: 'w13-q18', cap: '卷面原题：11.25 圆2 周三练习卷 第 18 题' }, gen: genQuizBonus },
        { id: 'apar', name: '第 11 题 · 平行弦之间的距离（11.18）', group: '进阶题 · 拉分',
          ref: '11', refLabel: '11.18 第 11 题', learn: QZ.apar,
          crop: { key: 'q11', cap: '卷面原题：第 12 周限时练习（11.18）第 11 题（变式：数字会换，做法同一套）' }, gen: genParallelDist },
        { id: 'arel', name: '第 12 题 · 关联圆（11.18）', group: '进阶题 · 拉分',
          ref: '12', refLabel: '11.18 第 12 题', learn: QZ.arel,
          crop: { key: 'q12', cap: '卷面原题：第 12 周限时练习（11.18）第 12 题（变式：数字会换，做法同一套）' }, gen: genRelateCircle },
        { id: 'aarch', name: '第 16 题 · 圆弧形拱桥（11.18）', group: '进阶题 · 拉分',
          ref: '16', refLabel: '11.18 第 16 题', learn: QZ.aarch,
          crop: { key: 'q16', cap: '卷面原题：第 12 周限时练习（11.18）第 16 题（变式：数字会换，做法同一套）' }, gen: genArchCircle },
        { id: 'aiso', name: '第 17 题(2) · 等腰三角形存在性（11.18）', group: '进阶题 · 拉分',
          ref: '17', refLabel: '11.18 第 17 题 (2)', learn: QZ.aiso,
          crop: { key: 'q17', cap: '卷面原题：第 12 周限时练习（11.18）第 17 题（附加题）（变式：数字会换，做法同一套）' }, gen: genIsoPoint },
        { id: 'arange', name: '第 17 题(3) · 开区间取值范围（11.18）', group: '进阶题 · 拉分',
          ref: '17', refLabel: '11.18 第 17 题 (3)', learn: QZ.arange,
          crop: { key: 'q17', cap: '卷面原题：第 12 周限时练习（11.18）第 17 题（附加题）（变式：数字会换，做法同一套）' }, gen: genRangeOpen }
      ]
    }
  ];

  /* ---------- 题库容量（2026-11-23）----------
     每个题型的「不重复题干数」，口径 = sigOf（mod.kind + 题干与题图的哈希），
     由 seed 扫描 1..3000 饱和得出；页面据此算「做过 a / 总 b」的覆盖比例。
     -1 = 不设上限（纯数字随机，如判别式 / 写解析式各题型），只统计练了几道，
          不给百分比，否则永远到不了 100%。
     「大题前两步」是固定得分点，一个得分点 1 道题，所以分母都是 1 —— 做过就 100%。
     改题 / 加题后这张表会漂移：`node 数学/题库工具/check-training.mjs pools`
     会重扫并逐项比对，不一致时按打印出的新数字改这里，不要手估。 */
  var POOLS = {
    'drill.factor': 62, 'drill.eq': 169, 'drill.complete': 96, 'drill.missingconst': 28,
    'drill.eqdef': 1, 'drill.disc': -1, 'drill.vieta': 91, 'drill.growth': 17, 'drill.areaeq': 12,
    'drill.vertexprop': -1, 'drill.vertexmax': -1, 'drill.coef': -1, 'drill.plug': -1,
    'drill.shift': -1, 'drill.rangemax': -1, 'drill.fxeq': 18, 'drill.invprop': 97,
    'drill.invarea': 68, 'drill.circledef': 1, 'drill.ptcirc': 84, 'drill.circum': 20,
    'drill.radiusiso': 82, 'drill.perpchord': 18, 'drill.diam90': 41, 'drill.cycquad': -1,
    'drill.circangle': 244, 'drill.arcchord': 68, 'drill.arclen': 68, 'drill.sector': 87,
    'drill.cone': 42, 'drill.linecircle': 84, 'drill.tanprop': 61, 'drill.tanjudge': 10,
    'drill.tanlen': 39, 'drill.incircle': -1, 'drill.regular': 25, 'drill.rot': 240,
    'drill.sym': -1, 'drill.symshape': 3, 'drill.absurd': 6, 'drill.secperim': 12,
    'drill.circumcenter': 5, 'drill.chordradius': 9, 'drill.cycqext': 8, 'drill.concentric': 8,
    'drill.bowarea': 7, 'drill.circnum': 10,
    /* 2026-12-02 周三练习新补（数字由 check-training.mjs pools 实测回填） */
    'drill.longchord': 14, 'drill.tanchord': 183, 'drill.chordfac': 66,
    'drill.rotpath': 71, 'drill.linepoint': 48, 'drill.hiddenarc': 5, 'drill.radroot': 192,
    'drill.leadfactor': 152,
    /* 2026-12-12 九上期末卷 + 第15周练习新补（实测回填） */
    'drill.hexapothem': 10, 'drill.tanperim': 5, 'drill.conepath': 4,
    'drill.rotabout': 20, 'drill.inverseineq': 160,
    /* 2026-12-19 周末作业 14–17 页相似三角形新补（check-training.mjs pools 实测回填） */
    'drill.simlin': 135, 'drill.simperim': 224, 'drill.simareaA': 28, 'drill.simareaX': 28,
    'drill.simareacomb': 120, 'drill.simmaxarea': 17,
    /* 2026-12-20 12.19 数学思维课堂反馈新补；同日审题去掉 45°（直径/三垂直双答案）与旋转型 30°/60° 后退化/假干扰，pools 实测回填 */
    'drill.simcorr': 90, 'drill.simcircle': 24, 'drill.simmodel': 47, 'drill.simsolve': 63,
    'drill.simvscong': 238,
    /* 2026-12-22 请假三天补 4 类（check-training.mjs pools 实测回填） */
    'drill.simproj': 58, 'drill.simhomothety': 165, 'drill.simrectmax': 38, 'drill.pentadiag': 8,
    'drill.simapp': 43,
    'write.vertex': -1, 'write.intercept': -1, 'write.inverse': -1, 'write.profit': -1,
    'write.segment': -1, 'write.piece': -1, 'write.arch': 33, 'write.axis': -1,
    /* 大题前两步：固定得分点，一个得分点一道题 */
    'entry.entry.21.1': 1, 'entry.entry.21.2': 1, 'entry.entry.21.3': 1, 'entry.entry.22.1': 1,
    'entry.entry.22.2': 1, 'entry.entry.23.1': 1, 'entry.entry.23.2': 1, 'entry.entry.20.1': 1,
    'entry.entry.20.2': 1, 'entry.entry.24.1': 1, 'entry.entry.25.1': 1, 'entry.entry.25.2': 1,
    'entry.entry.13.1': 1, 'entry.entry.13.3': 1, 'entry.entry.13.5': 1, 'entry.entry.14.1': 1,
    'entry.entry.15.1': 1, 'entry.entry.16.1': 1, 'entry.entry.16.2': 1, 'entry.entry.17.1': 1,
    'entry.entry.t01': 1, 'entry.entry.t02': 1, 'entry.entry.t03': 1, 'entry.entry.t05': 1,
    'entry.entry.t06': 1, 'entry.entry.t08': 1, 'entry.entry.t11': 1, 'entry.entry.t12': 1,
    'entry.entry.t13': 1, 'entry.entry.t21': 1, 'entry.entry.t22': 1, 'entry.entry.w12q7': 1,
    'entry.entry.w12q12': 1, 'entry.entry.w12q16': 1, 'entry.entry.w12q17a': 1,
    'entry.entry.w12q17b': 1, 'entry.entry.w12q15': 1,
    'entry.entry.w13q16': 1, 'entry.entry.w13q17': 1, 'entry.entry.w13q18': 1,
    /* 12.02 周三练习的大题前两步（7 个固定得分点） */
    'entry.entry.m1202q13': 1, 'entry.entry.m1202q15': 1, 'entry.entry.m1202q16a': 1,
    'entry.entry.m1202q16b': 1, 'entry.entry.m1202q17': 1, 'entry.entry.m1202q18a': 1,
    'entry.entry.m1202q18b': 1,
    'entry.entry.q122a': 1, 'entry.entry.q123a': 1, 'entry.entry.w15q15a': 1,
    'entry.entry.simthreepoint': 1, 'entry.entry.simequiv': 1,
    /* 2026-12-22 按 12 月月考失分补 8 类（check-training.mjs pools 实测回填） */
    'drill.rangevalue': 144, 'drill.verticalheight': 240, 'drill.righttriexist': 6,
    'drill.wordbudget': 72, 'drill.midlocus': 12, 'drill.incenterlocus': 7,
    'drill.outercenterarea': 5, 'drill.arcchordmid': 8,
    /* 小测错题（两周合并，2026-11-27）：静态题 1 道，参数化题型按实测 */
    'quiz.b3': 15, 'quiz.b5': 2, 'quiz.b11': 18, 'quiz.b12': 6, 'quiz.b10': 6,
    'quiz.a8': 2, 'quiz.a15': 1, 'quiz.a16': 1, 'quiz.a17': 1, 'quiz.a18': 1,
    /* 11.25 考点缺口补进基础快练的 5 类（2026-11-27） */
    'drill.twoans': 18, 'drill.diam45': 6, 'drill.gridcircle': 6, 'drill.shoot': 2, 'drill.eqarc': 1,
    'quiz.bsec': 12, 'quiz.bmiss': 28, 'quiz.apar': 6, 'quiz.arel': 5, 'quiz.aarch': 5,
    'quiz.aiso': 4, 'quiz.arange': 5,
    /* 2026-12-24 第 17 周周练卷新补 12 类（check-training.mjs pools 实测回填） */
    'drill.rootvalue': 288, 'drill.growthsum': 15, 'drill.doubleloop': 22, 'drill.quadcompare': 240,
    'drill.invpoint': 76, 'drill.coordptcirc': 56, 'drill.incirclearea': 12, 'drill.tanbisect': 15,
    'drill.diamtangent': 24, 'drill.circlelinedist': 42, 'drill.angbisim': 61, 'drill.trirecmax': 234
  };

  /* ---------- 题目情境数（2026-11-23）----------
     覆盖率的正确分母：把题干里的数字抹平后去重。物理/数学的题库里同一个情境会换
     十几次数值（热量计算 270 条题干只有 3 个情境），拿题干数当分母，覆盖率永远
     涨不动，也看不出真实薄弱点。SKELS = 每个题型的「不同情境数」，由 seed 扫描
     按同一把尺子得出；-1 = 不设上限，页面只报练过几个情境，不给百分比。
     改题后跑 `check-*.mjs pools` 会重扫并逐项比对。 */
  var SKELS = {
    /* 基础快练 */
    'drill.factor': 6, 'drill.eq': 12, 'drill.complete': 4, 'drill.missingconst': 3, 'drill.eqdef': 1, 'drill.disc': -1, 'drill.vieta': 12, 'drill.growth': 3, 'drill.areaeq': 2, 'drill.vertexprop': -1, 'drill.vertexmax': -1, 'drill.coef': -1, 'drill.plug': -1, 'drill.shift': -1, 'drill.rangemax': -1, 'drill.fxeq': 3, 'drill.invprop': 9, 'drill.invarea': 4, 'drill.circledef': 1, 'drill.ptcirc': 1, 'drill.circum': 1, 'drill.radiusiso': 2, 'drill.perpchord': 3, 'drill.diam90': 1, 'drill.cycquad': -1, 'drill.circangle': 4, 'drill.arcchord': 3, 'drill.arclen': 3, 'drill.sector': 5, 'drill.cone': 3, 'drill.linecircle': 2, 'drill.tanprop': 2, 'drill.tanjudge': 1, 'drill.tanlen': 3, 'drill.incircle': -1, 'drill.regular': 4, 'drill.rot': 12, 'drill.sym': -1, 'drill.symshape': 3, 'drill.absurd': 6, 'drill.secperim': 1, 'drill.circumcenter': 1, 'drill.chordradius': 1, 'drill.cycqext': 1, 'drill.concentric': 1, 'drill.bowarea': 1, 'drill.circnum': 1, 'drill.twoans': 2, 'drill.diam45': 1, 'drill.gridcircle': 1, 'drill.shoot': 2, 'drill.eqarc': 1, 'drill.longchord': 2, 'drill.tanchord': 3, 'drill.chordfac': 3, 'drill.rotpath': 4, 'drill.linepoint': 1, 'drill.hiddenarc': 1, 'drill.radroot': 4, 'drill.leadfactor': 8,
    'drill.hexapothem': 2, 'drill.tanperim': 1, 'drill.conepath': 1,
    'drill.rotabout': 12, 'drill.inverseineq': 12,
    /* 2026-12-19 周末作业 14–17 页相似三角形新补（check-training.mjs pools 实测回填） */
    'drill.simlin': 7, 'drill.simperim': 2, 'drill.simareaA': 2, 'drill.simareaX': 2,
    'drill.simareacomb': 3, 'drill.simmaxarea': 2,
    /* 2026-12-20 12.19 数学思维课堂反馈新补（情境数实测回填） */
    'drill.simcorr': 2, 'drill.simcircle': 3, 'drill.simmodel': 6, 'drill.simsolve': 3,
    'drill.simvscong': 9,
    /* 2026-12-22 请假三天补 4 类（情境数实测回填） */
    'drill.simproj': 4, 'drill.simhomothety': 18, 'drill.simrectmax': 4, 'drill.pentadiag': 1,
    'drill.simapp': 5,
    /* 2026-12-22 月考失分补 8 类（情境数实测回填） */
    'drill.rangevalue': 12, 'drill.verticalheight': 61, 'drill.righttriexist': 1,
    'drill.wordbudget': 1, 'drill.midlocus': 1, 'drill.incenterlocus': 1,
    'drill.outercenterarea': 1, 'drill.arcchordmid': 1,
    /* 写解析式 */
    'write.vertex': -1, 'write.intercept': -1, 'write.inverse': -1, 'write.profit': -1, 'write.segment': -1, 'write.piece': -1, 'write.arch': 1, 'write.axis': -1,
    /* 大题前两步 */
    'entry.entry.21.1': 1, 'entry.entry.21.2': 1, 'entry.entry.21.3': 1, 'entry.entry.22.1': 1, 'entry.entry.22.2': 1, 'entry.entry.23.1': 1, 'entry.entry.23.2': 1, 'entry.entry.20.1': 1, 'entry.entry.20.2': 1, 'entry.entry.24.1': 1, 'entry.entry.25.1': 1, 'entry.entry.25.2': 1, 'entry.entry.13.1': 1, 'entry.entry.13.3': 1, 'entry.entry.13.5': 1, 'entry.entry.14.1': 1, 'entry.entry.15.1': 1, 'entry.entry.16.1': 1, 'entry.entry.16.2': 1, 'entry.entry.17.1': 1, 'entry.entry.t01': 1, 'entry.entry.t02': 1, 'entry.entry.t03': 1, 'entry.entry.t05': 1, 'entry.entry.t06': 1, 'entry.entry.t08': 1, 'entry.entry.t11': 1, 'entry.entry.t12': 1, 'entry.entry.t13': 1, 'entry.entry.t21': 1, 'entry.entry.t22': 1, 'entry.entry.w12q7': 1, 'entry.entry.w12q12': 1, 'entry.entry.w12q16': 1, 'entry.entry.w12q17a': 1, 'entry.entry.w12q17b': 1, 'entry.entry.w12q15': 1, 'entry.entry.w13q16': 1, 'entry.entry.w13q17': 1, 'entry.entry.w13q18': 1, 'entry.entry.m1202q13': 1, 'entry.entry.m1202q15': 1, 'entry.entry.m1202q16a': 1, 'entry.entry.m1202q16b': 1, 'entry.entry.m1202q17': 1,     'entry.entry.m1202q18a': 1, 'entry.entry.m1202q18b': 1, 'entry.entry.q122a': 1, 'entry.entry.q123a': 1, 'entry.entry.w15q15a': 1, 'entry.entry.simthreepoint': 1, 'entry.entry.simequiv': 1,
    /* 小测错题 */
    /* 小测错题（两周合并，2026-11-27） */
    'quiz.b3': 5, 'quiz.b5': 2, 'quiz.b11': 2, 'quiz.b12': 1, 'quiz.b10': 1,
    'quiz.a8': 2, 'quiz.a15': 1, 'quiz.a16': 1, 'quiz.a17': 1, 'quiz.a18': 1,
    'quiz.bsec': 1, 'quiz.bmiss': 3, 'quiz.apar': 1, 'quiz.arel': 1, 'quiz.aarch': 1,
    'quiz.aiso': 2, 'quiz.arange': 4,
    /* 2026-12-24 第 17 周周练卷新补 12 类（情境数实测回填） */
    'drill.rootvalue': 4, 'drill.growthsum': 1, 'drill.doubleloop': 2, 'drill.quadcompare': 36,
    'drill.invpoint': 4, 'drill.coordptcirc': 1, 'drill.incirclearea': 1, 'drill.tanbisect': 3,
    'drill.diamtangent': 9, 'drill.circlelinedist': 1, 'drill.angbisim': 3, 'drill.trirecmax': 3
  };
  MODULES.forEach(function (m) {
    (m.kinds || []).forEach(function (k) {
      var p = POOLS[m.id + '.' + k.id];
      k.pool = (p == null ? 0 : p);   /* 0 = 未登记，页面按「不限」处理，别静默当 0 题 */
    });
  });
  function kindPool(modId, kindId) {
    var p = POOLS[modId + '.' + kindId];
    return p == null ? 0 : p;
  }

  function kindSkel(modId, kindId) {
    var s = SKELS[modId + '.' + kindId];
    return s == null ? 0 : s;
  }

  /* ---------- 题目指纹：覆盖率与「专练没做过的题」都靠它 ----------
     同一道题在不同 seed 下抽到，题干与题图一样 → 指纹一样，所以「做过哪几道」可去重。
     题图一起进哈希：题干相同、只有图不同的题不能合并成一条。
     小测错题的裁切图只哈希 cropKey，别把几十 KB 的 base64 拖进来。 */
  function sigOf(q) {
    var s = String(q.prompt == null ? '' : q.prompt);
    if (q.cropKey) s += '#' + q.cropKey;
    else if (q.fig) s += '#' + JSON.stringify(q.fig);
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return (q.mod || '') + '.' + (q.kind || '') + '.' + h.toString(36);
  }

  /* 情境指纹：题干抹平数字后的哈希（不含题图）。同一句话换数值 = 同一情境，
     覆盖率与「练未覆盖」都按它算 —— 做第 2 个数值版本不该让百分比上涨。 */
  function skelOf(q) {
    var s = String(q.prompt == null ? '' : q.prompt)
      .replace(/[0-9]+(\.[0-9]+)?/g, '#').replace(/[０-９]+/g, '#').replace(/\s+/g, '');
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return (q.mod || '') + '.' + (q.kind || '') + '.' + h.toString(36);
  }

  /* ---------- 题库枚举：「专练没做过的题」靠它，不做概率猜测 ----------
     题型是 seed 驱动的确定性生成器，扫一串 seed 就拿到该题型的完整题库，按 sigOf 去重。
     口径必须与 POOLS 表同源：POOLS 是用同样的 3000 个 seed 扫出来的（check-training.mjs pools
     会断言「枚举条数 == POOLS」），所以「覆盖 a/b」的分母和「还剩几道」的分子是同一把尺子。
     结果按题型缓存，最慢的题型（drill.circangle 244 道）扫一遍约 30 ms。 */
  var POOL_SEEDS = 3000;
  var POOL_LIST = {};
  function enumerateKind(modId, kindId) {
    var ck = modId + '.' + kindId;
    if (POOL_LIST[ck]) return POOL_LIST[ck];
    var list = [], seen = {};
    for (var s = 1; s <= POOL_SEEDS; s++) {
      var q;
      try { q = gen(modId, kindId, s); } catch (e) { continue; }
      if (!q || !q.prompt) continue;
      var k = sigOf(q);
      if (!seen[k]) { seen[k] = 1; list.push({ key: k, skel: skelOf(q), q: q }); }
    }
    POOL_LIST[ck] = list;
    return list;
  }

  function moduleById(id) { for (var i = 0; i < MODULES.length; i++) if (MODULES[i].id === id) return MODULES[i]; return null; }
  /* 按「模块 + 题型」取详解：错题回炉时拿的是错题快照（不含 learn 原文），
     靠 mod/kind 从注册表反查，避免把几百字解析写进 localStorage。 */
  function learnOf(modId, kindId) {
    var m = moduleById(modId);
    if (!m || !m.kinds) return null;
    for (var i = 0; i < m.kinds.length; i++) if (m.kinds[i].id === kindId) return m.kinds[i].learn || null;
    return null;
  }
  /* 按「模块 + 注册 id」取题型登记项：讲题档位（teach）与 B2 脚本（walk）都挂在它上面。
     items 模块（大题前两步）没有 kinds，返回 null —— 走 B1 兜底。 */
  function kindOf(modId, kindId) {
    var m = moduleById(modId);
    if (!m || !m.kinds) return null;
    for (var i = 0; i < m.kinds.length; i++) if (m.kinds[i].id === kindId) return m.kinds[i];
    return null;
  }
  /* 「这题实际走不走 C 档」的唯一判定：注册了 teach:'C' **且** 本题真挂了 fig.layers ≥ 2 层。
     讲题（teachOf）与题图标识（figBadge）都调它 —— 两处各抄一份必然一处漏改。 */
  function isTeachC(q) {
    if (!q || !q.mod || !q.kind) return false;
    var k = kindOf(q.mod, q.kind);
    return !!(k && k.teach === 'C' && q.fig && q.fig.layers && q.fig.layers.length > 1);
  }
  /* ---------- 讲题脚本：UI 只认这一个返回值，三种来源收口在此 ----------
     C  → 题型声明 teach:'C' 且题目带 fig.layers：steps = layers.slice(1)（第 i 步对应第 i+1 层）
     B  → 题型带 walk(q) 函数：文字分步判断
     B1 → explain / learn.steps 自动拆段（阅读步，只有 say）：任何题型一行不写就有它
     null → 连 B1 都不可用，UI 保持现状（一次全倒），不报错、不空白 */
  function teachOf(q) {
    if (!q) return null;
    var k = kindOf(q.mod, q.kind);
    if (isTeachC(q)) {
      return { kind: 'C', steps: q.fig.layers.slice(1) };
    }
    if (k && typeof k.walk === 'function') {
      var ws = k.walk(q);
      if (ws && ws.length) return { kind: 'B', steps: ws };
    }
    if (q.explain && q.explain.length > 1) {
      return { kind: 'B1', steps: q.explain.map(function (s) { return { say: s }; }) };
    }
    var L = learnOf(q.mod, q.kind);
    if (L && L.steps && L.steps.length > 1) {
      return { kind: 'B1', steps: L.steps.map(function (s) { return { say: s }; }) };
    }
    return null;
  }

  /* ---------- 出题 ---------- */
  function gen(modId, kindId, seed) {
    var m = moduleById(modId);
    if (!m) throw new Error('未知模块 ' + modId);
    var r = mulberry32((seed >>> 0) || 1);
    if (m.items) {
      /* 大题前两步：传 kindId 就练指定得分点，不传才全场混抽。
         kind 必须写回题目：模块页统计、板块随机覆盖、记录里的题型都靠它。 */
      var it = null;
      if (kindId) for (var j = 0; j < m.items.length; j++) if (m.items[j].id === kindId) { it = m.items[j]; break; }
      if (!it) it = m.items[Math.floor(r() * m.items.length)];
      var copy = JSON.parse(JSON.stringify(it));
      copy.mod = modId;
      copy.kind = it.id;
      return shuffleChoices(copy, r);
    }
    var k = null;
    if (kindId) for (var i = 0; i < m.kinds.length; i++) if (m.kinds[i].id === kindId) { k = m.kinds[i]; break; }
    if (!k) k = m.kinds[Math.floor(r() * m.kinds.length)];
    var q = k.gen(r);
    q.mod = modId;
    /* 题型 id 以「本次注册的 kind」为准：同一个生成器可能被两个模块复用
       （如 genSecPerim 既在基础快练的 secperim，也在小测错题的 bsec），
       统计、错题归集、覆盖表都按注册 id 走，不能被生成器自带的 kind 覆盖。 */
    q.kind = k.id;
    /* 小测错题：题型带 ref/crop/learn 时，把「卷面第几题」、原题裁切图与「不会」详解挂到题目上；
       基础快练里同名题型不带，避免每道变式都贴一张原卷图。 */
    if (k.ref) { q.no = k.ref; if (k.refLabel) q.noLabel = k.refLabel; }
    if (k.crop) {
      /* cropKey/cropCap 写进题目：错题本只存这两个短字段，渲染时再按 key 重建大图（base64 不进 localStorage） */
      q.cropKey = k.crop.key; q.cropCap = k.crop.cap;
      /* 生成器自己带图（如网格变式）时：原题截图挂 fig，变式图挂 fig2，两张都看得到 */
      var ownFig = q.fig;
      var cf = cropFig(k.crop); if (cf) q.fig = cf;
      if (ownFig) q.fig2 = ownFig;
    }
    if (k.learn) q.learn = k.learn;
    return q;
  }

  /* ---------- 判分 ---------- */
  /* 全排列：只用于 expr 的可互换空位（长度 <= 3），给 judge 用 */
  function permsOf(a) {
    if (a.length <= 1) return [a.slice()];
    var out = [];
    for (var i = 0; i < a.length; i++) {
      var rest = a.slice(0, i).concat(a.slice(i + 1));
      permsOf(rest).forEach(function (p) { out.push([a[i]].concat(p)); });
    }
    return out;
  }

  function judge(q, vals) {
    var res = q.fields.map(function (f, i) {
      var v = vals[i];
      if (f.type === 'choice') return { ok: v === f.ans };
      if (f.type === 'set') {
        /* 无序：因式分解 p、q / 方程的两个根，顺序不限 */
        if (!Array.isArray(v) || v.some(function (x) { return !isFinite(x); })) return { ok: false };
        var wantS = f.ans.slice().sort(function (a, b) { return a - b; });
        var gotS = v.slice().sort(function (a, b) { return a - b; });
        return { ok: wantS.length === gotS.length && wantS.every(function (w, j) { return near(gotS[j], w, f.tol || 1e-9); }) };
      }
      if (f.type === 'expr') {
        /* 有序：写全式按模板空位逐位比；f.free 列出的空位可互换（交点式的两个根） */
        if (!Array.isArray(v) || v.length !== f.ans.length || v.some(function (x) { return !isFinite(x); })) return { ok: false };
        var free = f.free || [], perms = permsOf(free), tol = f.tol || 1e-9;
        for (var pi = 0; pi < perms.length; pi++) {
          var exp = f.ans.slice();
          for (var fk = 0; fk < free.length; fk++) exp[free[fk]] = f.ans[perms[pi][fk]];
          if (exp.every(function (w, j) { return near(v[j], w, tol); })) return { ok: true };
        }
        return { ok: false };
      }
      return { ok: isFinite(v) && near(v, f.ans, f.tol || 1e-6) };
    });
    var got = res.filter(function (x) { return x.ok; }).length;
    return { ok: got === res.length, got: got, total: res.length, res: res };
  }

  function ansText(f) {
    if (f.type === 'choice') return f.options[f.ans];
    if (f.type === 'set') {
      var nm = f.names || ['x1', 'x2'];
      return f.ans.map(function (x, i) { return (nm[i] || ('x' + (i + 1))) + ' = ' + frac(x); }).join('，');
    }
    if (f.type === 'expr') return exprText(f.form, f.ans);
    return nice(f.ans, f.unit || '');
  }
  /* 把 expr 的若干个数拼回完整式子（反馈里显示用） */
  function exprText(form, v) {
    if (form === 'vertex') {
      var h = v[1], k = v[2];
      return 'y = ' + frac(v[0]) + '(x ' + (h >= 0 ? '− ' + frac(h) : '+ ' + frac(-h)) + ')² ' + (k >= 0 ? '+ ' + frac(k) : '− ' + frac(-k));
    }
    if (form === 'line') {
      var kk = v[0], bb = v[1];
      return 'y = ' + (kk === 1 ? '' : (kk === -1 ? '−' : frac(kk))) + 'x ' + (bb >= 0 ? '+ ' + frac(bb) : '− ' + frac(-bb));
    }
    if (form === 'intercept') {
      return 'y = ' + frac(v[0]) +
        '(x ' + (v[1] >= 0 ? '− ' + frac(v[1]) : '+ ' + frac(-v[1])) + ')' +
        '(x ' + (v[2] >= 0 ? '− ' + frac(v[2]) : '+ ' + frac(-v[2])) + ')';
    }
    if (form === 'general') {
      return 'y = ' + poly2(v[0], v[1], v[2]);
    }
    return 'y = ' + v.map(frac).join(' , ');
  }

  /* ---------- 图象：答完后画出来，做「式子 ↔ 图」的验证 ---------- */
  function niceStep(span) {
    var raw = span / 6, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), n = raw / p;
    var s = n <= 1 ? 1 : (n <= 2 ? 2 : (n <= 5 ? 5 : 10));
    return s * p;
  }
  function num(v) { return Math.round(v * 1000) / 1000; }

  function svgFor(q) {
    var f = q.fig;
    if (!f) return '';
    /* C 档讲题图：layers[0] 是底图，layers[1..] 每层一个判断步。
       step 不传 → 只画 layers[0]（答题时的题设图，底图不含填色）；
       step = i + 1 → 画 layers[0..i]，当前层正常、之前的层 opacity 0.16。
       现行调用是 MT.svgFor({ fig: figP })，别改成 svgFor(q)。 */
    if (f.layers && f.layers.length) {
      var st = (typeof q.step === 'number' && isFinite(q.step)) ? Math.max(0, Math.min(Math.floor(q.step), f.layers.length - 1)) : 0;
      var lw = f.w || 360, lh = f.h || 280;
      var ls = '<svg viewBox="0 0 ' + lw + ' ' + lh + '" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img" aria-label="题图">' +
        '<rect width="' + lw + '" height="' + lh + '" fill="#fbfcff" rx="10"/>';
      for (var li = 0; li <= st; li++) {
        var L = f.layers[li];
        if (!L || !L.svg) continue;
        /* 底图（layers[0]）永远满不透明：它是题设（圆、半径、弦、标注），
           压暗等于让孩子看不见题目。压暗只作用于「之前走过的讲题层」（li ≥ 1），
           当前层正常 —— 与 demo 的 bowSVG 一致（demo 只对三层填色做 0.16）。 */
        ls += (li === 0 || li === st) ? L.svg : '<g opacity="0.16">' + L.svg + '</g>';
      }
      return ls + '</svg>';
    }
    /* 圆/几何题用内联 SVG：与题包 fig.svg 同格式（f.svg 是 <svg> 内部片段），
       不走坐标系变换，免得把圆、扇形压扁。只画题设，不标答案。 */
    if (f.svg) {
      var rw = f.w || 360, rh = f.h || 280;
      return '<svg viewBox="0 0 ' + rw + ' ' + rh + '" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img" aria-label="题图">' +
        '<rect width="' + rw + '" height="' + rh + '" fill="#fbfcff" rx="10"/>' + f.svg + '</svg>';
    }
    var W = 360, H = 280, PAD = 30;
    var paths = [], dots = (f.dots || []).map(function (d) { return { x: d[0], y: d[1], label: d[2] || '' }; });
    var all = [];

    function addPath(arr) {
      if (!arr.length) return;
      paths.push(arr);
      arr.forEach(function (p) { all.push({ x: p[0], y: p[1] }); });
    }
    /* f.ghost：平移/变换题里「原来的那条抛物线」，画成浅灰虚线垫在下面 */
    var ghosts = [];
    function paraPts(g) {
      var sp = Math.min(4.2, Math.sqrt(9 / Math.abs(g.a)) || 3);
      var out = [];
      for (var i = 0; i <= 120; i++) {
        var x = g.h - sp + 2 * sp * i / 120;
        out.push([x, g.a * (x - g.h) * (x - g.h) + g.k]);
      }
      return out;
    }
    (f.ghost || []).forEach(function (g) {
      var arr = paraPts(g);
      ghosts.push(arr);
      arr.forEach(function (p) { all.push({ x: p[0], y: p[1] }); });
    });

    if (f.type === 'parabola') {
      var a = f.a, h = f.h, k = f.k;
      var span = Math.min(4.2, Math.sqrt(9 / Math.abs(a)) || 3);
      var lo = h - span, hi = h + span;
      /* 横坐标范围必须盖住要标的点（两根 / 顶点 / 已知点），否则曲线会在 x 轴上方断掉 */
      dots.forEach(function (d) {
        if (!isFinite(d.x)) return;
        lo = Math.min(lo, d.x - 0.5);
        hi = Math.max(hi, d.x + 0.5);
      });
      var xr = f.xr || [Math.max(h - 9, lo), Math.min(h + 9, hi)];
      var arr = [];
      for (var i = 0; i <= 120; i++) {
        var x = xr[0] + (xr[1] - xr[0]) * i / 120;
        arr.push([x, a * (x - h) * (x - h) + k]);
      }
      addPath(arr);
    } else if (f.type === 'hyperbola') {
      var m = f.xr ? Math.abs(f.xr[1]) : 6;
      [-1, 1].forEach(function (sg) {
        var arr2 = [];
        for (var j = 0; j <= 48; j++) {
          var x2 = sg * (0.3 + (m - 0.3) * j / 48);
          arr2.push([x2, f.k / x2]);
        }
        addPath(arr2);
      });
    } else if (f.type === 'segment') {
      addPath([[f.x1, f.y1], [f.x2, f.y2]]);
    } else if (f.type === 'piece') {
      var arr3 = [];
      for (var t = 0; t <= 30; t++) { var x3 = f.t1 * t / 30; arr3.push([x3, f.k1 * x3 + f.b1]); }
      addPath(arr3);
      var arr4 = [];
      for (var u = 0; u <= 40; u++) { var x4 = f.t1 + f.t1 * 2 * u / 40; arr4.push([x4, f.k2 / x4]); }
      addPath(arr4);
    }

    var xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    all.concat(dots).forEach(function (p) {
      if (!isFinite(p.x) || !isFinite(p.y)) return;
      xmin = Math.min(xmin, p.x); xmax = Math.max(xmax, p.x);
      ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y);
    });
    if (!isFinite(xmin)) return '';
    if (f.type === 'points') { xmin = Math.min(xmin, 0); xmax = Math.max(xmax, 0); ymin = Math.min(ymin, 0); ymax = Math.max(ymax, 0); }

    var xspan = Math.max(1, xmax - xmin), yspan = Math.max(1, ymax - ymin);
    xmin -= xspan * 0.08; xmax += xspan * 0.08;
    ymin -= yspan * 0.08; ymax += yspan * 0.08;

    function sx(x) { return PAD + (x - xmin) / (xmax - xmin) * (W - 2 * PAD); }
    function sy(y) { return H - PAD - (y - ymin) / (ymax - ymin) * (H - 2 * PAD); }

    var s = [];
    s.push('<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="题图">');
    s.push('<rect width="' + W + '" height="' + H + '" fill="#fbfcff" rx="10"/>');

    var step = niceStep(Math.max(xmax - xmin, ymax - ymin));
    var gx, gy;
    for (gx = Math.ceil(xmin / step) * step; gx <= xmax; gx += step) {
      s.push('<line x1="' + num(sx(gx)) + '" y1="' + PAD + '" x2="' + num(sx(gx)) + '" y2="' + (H - PAD) + '" stroke="#eef1f8"/>');
    }
    for (gy = Math.ceil(ymin / step) * step; gy <= ymax; gy += step) {
      s.push('<line x1="' + PAD + '" y1="' + num(sy(gy)) + '" x2="' + (W - PAD) + '" y2="' + num(sy(gy)) + '" stroke="#eef1f8"/>');
    }

    var x0 = (ymin < 0 && ymax > 0) ? sy(0) : (H - PAD);
    var y0 = (xmin < 0 && xmax > 0) ? sx(0) : PAD;
    s.push('<line x1="' + PAD + '" y1="' + num(x0) + '" x2="' + (W - PAD) + '" y2="' + num(x0) + '" stroke="#9aa3b5" stroke-width="1.2"/>');
    s.push('<line x1="' + num(y0) + '" y1="' + PAD + '" x2="' + num(y0) + '" y2="' + (H - PAD) + '" stroke="#9aa3b5" stroke-width="1.2"/>');
    s.push('<text x="' + (W - PAD + 2) + '" y="' + (num(x0) - 4) + '" font-size="11" fill="#6b7280">x</text>');
    s.push('<text x="' + (num(y0) + 5) + '" y="' + (PAD + 8) + '" font-size="11" fill="#6b7280">y</text>');
    s.push('<text x="' + (num(y0) - 10) + '" y="' + (num(x0) + 13) + '" font-size="10" fill="#9aa3b5">O</text>');

    for (gx = Math.ceil(xmin / step) * step; gx <= xmax; gx += step) {
      if (Math.abs(gx) < step / 2) continue;
      s.push('<text x="' + num(sx(gx)) + '" y="' + (num(x0) + 12) + '" font-size="9" fill="#9aa3b5" text-anchor="middle">' + num(gx) + '</text>');
    }
    for (gy = Math.ceil(ymin / step) * step; gy <= ymax; gy += step) {
      if (Math.abs(gy) < step / 2) continue;
      s.push('<text x="' + (num(y0) - 6) + '" y="' + (num(sy(gy)) + 3) + '" font-size="9" fill="#9aa3b5" text-anchor="end">' + num(gy) + '</text>');
    }

    ghosts.forEach(function (arr) {
      var d = arr.map(function (p, i) { return (i ? 'L' : 'M') + num(sx(p[0])) + ' ' + num(sy(p[1])); }).join(' ');
      s.push('<path d="' + d + '" fill="none" stroke="#b9c0cf" stroke-width="1.8" stroke-dasharray="6 4" stroke-linecap="round"/>');
    });
    paths.forEach(function (arr) {
      var d = arr.map(function (p, i) { return (i ? 'L' : 'M') + num(sx(p[0])) + ' ' + num(sy(p[1])); }).join(' ');
      s.push('<path d="' + d + '" fill="none" stroke="#3b6fe0" stroke-width="2.2" stroke-linecap="round"/>');
    });

    if (f.type === 'points') {
      if (f.rays) {
        dots.forEach(function (p) {
          s.push('<line x1="' + num(sx(0)) + '" y1="' + num(sy(0)) + '" x2="' + num(sx(p.x)) + '" y2="' + num(sy(p.y)) + '" stroke="#e37400" stroke-width="1.4" stroke-dasharray="4 4"/>');
        });
      } else if (!f.dashes) {
        var c = f.dots[0], c2 = f.dots[1];
        if (c && c2) {
          s.push('<line x1="' + num(sx(c[0])) + '" y1="' + num(sy(c[1])) + '" x2="' + num(sx(c2[0])) + '" y2="' + num(sy(c2[1])) + '" stroke="#e37400" stroke-width="1.4" stroke-dasharray="4 4"/>');
        }
      }
    }

    /* 虚线：|k| 面积题里从点向坐标轴作垂线 */
    (f.dashes || []).forEach(function (seg) {
      s.push('<line x1="' + num(sx(seg[0][0])) + '" y1="' + num(sy(seg[0][1])) + '" x2="' + num(sx(seg[1][0])) + '" y2="' + num(sy(seg[1][1])) + '" stroke="#e37400" stroke-width="1.4" stroke-dasharray="4 4"/>');
    });

    dots.forEach(function (p) {
      s.push('<circle cx="' + num(sx(p.x)) + '" cy="' + num(sy(p.y)) + '" r="3.6" fill="#e37400" stroke="#fff" stroke-width="1.2"/>');
      if (p.label) {
        s.push('<text x="' + num(sx(p.x) + 6) + '" y="' + num(sy(p.y) - 7) + '" font-size="10.5" fill="#a15c00" font-weight="600">' + p.label + '</text>');
      }
    });

    s.push('</svg>');
    return s.join('');
  }

  /* ---------- 自检：每个生成器跑 N 遍，正确解必须判对、错解必须判错 ---------- */
  function selfTest(n) {
    n = n || 120;
    var fails = [], count = 0;
    MODULES.forEach(function (m) {
      var cases = m.items ? m.items : m.kinds;
      cases.forEach(function (c) {
        for (var s = 1; s <= n; s++) {
          var q;
          try { q = m.items ? JSON.parse(JSON.stringify(c)) : c.gen(mulberry32(s * 7919 + 13)); }
          catch (e) { fails.push(c.id + ' 生成异常: ' + e.message); continue; }
          count++;
          var tag = (c.id || c.title) + '#' + s;
          if (!q.prompt || /undefined|NaN/.test(q.prompt)) fails.push(tag + ' 题干异常');
          if (q.fig) {
            var svg = svgFor(q);
            if (svg.indexOf('<svg') !== 0) fails.push(tag + ' 图象为空');
            else if (/NaN|undefined/.test(svg)) fails.push(tag + ' 图象含 NaN');
          }
          if (!q.fields || !q.fields.length) { fails.push(tag + ' 无字段'); continue; }
          q.fields.forEach(function (f) {
            if (f.type === 'num' && !isFinite(f.ans)) fails.push(tag + ' 答案非数字');
            if (f.type === 'choice' && !(f.ans >= 0 && f.ans < f.options.length)) fails.push(tag + ' 选项越界');
            if (f.type === 'set' && !Array.isArray(f.ans)) fails.push(tag + ' set 答案异常');
            if (f.type === 'expr') {
              if (!Array.isArray(f.ans)) fails.push(tag + ' expr 答案异常');
              else if (!f.tpl || f.tpl.split('{}').length - 1 !== f.ans.length) fails.push(tag + ' expr 模板与空数不一致');
            }
          });
          var right = q.fields.map(function (f) {
            return f.type === 'choice' ? f.ans : ((f.type === 'set' || f.type === 'expr') ? f.ans.slice() : f.ans);
          });
          if (!judge(q, right).ok) fails.push(tag + ' 正确解被判错');
          var wrong = q.fields.map(function (f) {
            if (f.type === 'choice') return (f.ans + 1) % f.options.length;
            if (f.type === 'set' || f.type === 'expr') return f.ans.map(function (x) { return x + 1; });
            return f.ans + 1;
          });
          if (judge(q, wrong).ok) fails.push(tag + ' 错误解被判对');
          /* expr 必须按空位顺序判分：前两个空互换后，只有「与所有允许排列数值上都不同」时才断言判错 */
          q.fields.forEach(function (f, fi) {
            if (f.type !== 'expr' || f.ans.length < 2) return;
            var free = f.free || [];
            if (free.indexOf(0) >= 0 && free.indexOf(1) >= 0) return;
            var perm = right.slice();
            perm[fi] = f.ans.slice();
            perm[fi][0] = f.ans[1]; perm[fi][1] = f.ans[0];
            var allowed = [f.ans.slice()];
            if (free.length) {
              allowed = permsOf(free).map(function (pp) {
                var arr = f.ans.slice();
                for (var z = 0; z < free.length; z++) arr[free[z]] = f.ans[pp[z]];
                return arr;
              });
            }
            var same = allowed.some(function (arr) { return arr.every(function (w, j) { return near(perm[fi][j], w, 1e-9); }); });
            if (!same && judge(q, perm).ok) fails.push(tag + ' expr 空位互换仍判对（应判错）');
          });
        }
      });
    });
    return { count: count, fails: fails };
  }

  /* =====================================================================
     今日任务：规则 + 当天固定题单（纯函数，可在 node 里单测）
     规则（页面「今日任务的规则」同步显示）：
     ① 一天一套：题由「日期种子」生成，同一天打开几次都是同一套，换天才换。
     ② 覆盖优先：题型按「历史练过多少道情境」排队——没练过的先上，练得少的其次，
        同样少的最久没练优先，仍平手用日期种子打散（同一天可复现、换天换一批）。
        按日期轮换只适合天天练的人；一周才练一次，轮换等于每次都在同一批题型里打转。
     ③ 固定配比：基础快练 6 = 因式分解 1 + 解方程 1（热身）+ 覆盖最少的 4 类各 1；
        写解析式 8 = 8 类各 1（弱项那类 2 题，顶掉练得最多的那一类）；
        大题前两步 3 = 覆盖最少的 3 个得分点；错题回炉按到期。
     ④ 弱项覆盖：最近 8 条写解析式记录里有错题，那一类多给 1 题，顶掉「除它以外练得最多」的那一类；
        除它以外都还没练过时保持 8 类各 1 —— 不为加题砍掉全新题型。
     ⑤ 难度顺序：先易后难（因式分解 → 解方程 → 按章节序；顶点式 → … → 对称轴）。
     ⑥ 同一套内题干不重复。
     ===================================================================== */
  var WRITE_ROT = ['vertex', 'intercept', 'inverse', 'segment', 'piece', 'profit', 'arch', 'axis'];
  function daySeed(key) {
    var h = 2166136261, k = String(key);
    for (var i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function kindsOf(modId) {
    var m = moduleById(modId);
    return (m && m.kinds) ? m.kinds.map(function (x) { return x.id; }) : [];
  }
  function kindName(modId, id) {
    var m = moduleById(modId);
    if (m && m.kinds) for (var i = 0; i < m.kinds.length; i++) if (m.kinds[i].id === id) return m.kinds[i].name;
    return id;
  }
  /* 把 kinds 数组按「首次出现顺序」分组：uniq = 题型 id 顺序，cnt = 每类题数 */
  function groupKinds(kinds) {
    var uniq = [], cnt = {};
    kinds.forEach(function (id) { if (cnt[id] == null) { cnt[id] = 0; uniq.push(id); } cnt[id]++; });
    return { uniq: uniq, cnt: cnt };
  }
  /* 带题数的明细：「因式分解 2 · 解方程 2 · 判别式 2」（页面「今天的配比」与 B08 断言用） */
  function mixText(modId, kinds) {
    var g = groupKinds(kinds);
    return g.uniq.map(function (id) { return kindName(modId, id) + ' ' + g.cnt[id]; }).join(' · ');
  }
  /* 题单的副标题（任务卡用）：直接列这一轮会做的题型名，让人一眼知道今天练什么。
     每类 1 题就不标题数，同一类出现多次才标 ×2（弱项那类）。 */
  function briefOf(modId, kinds) {
    var g = groupKinds(kinds);
    return g.uniq.map(function (id) {
      return kindName(modId, id) + (g.cnt[id] > 1 ? ' ×' + g.cnt[id] : '');
    }).join(' · ');
  }
  /* ---------- 覆盖优先排序（2026-12-08） ----------
     一周才练一次的人，按「日期轮换」会连续几周撞同一类题型（8 天一轮 + 弱项把主力钉住）。
     改成按历史覆盖度排队：练过的情境数少的先上 → 同样少的最久没练优先 → 仍平手用日期种子打散。
     hist 由 UI 从作答记录统计后传入（core 不碰 localStorage）：
       { done: { 'mod.kind': 练过的情境数 }, last: { 'mod.kind': 最近一次时间戳 } }
     没有 hist（node 单测 / 第一次用）时退化成「全 0 + 种子打散」，同一天仍然可复现。 */
  function coverOrder(modId, ids, hist, seed) {
    var done = (hist && hist.done) || {}, last = (hist && hist.last) || {};
    var r = mulberry32((seed >>> 0) ^ 0x9e3779b9);
    var tie = {};
    ids.forEach(function (id) { tie[id] = r(); });
    return ids.slice().sort(function (a, b) {
      var da = done[modId + '.' + a] || 0, db = done[modId + '.' + b] || 0;
      if (da !== db) return da - db;
      var la = last[modId + '.' + a] || 0, lb = last[modId + '.' + b] || 0;
      if (la !== lb) return la - lb;
      return tie[a] - tie[b];
    });
  }
  function planForDay(key, weakKind, hist) {
    var seed = daySeed(key);
    /* 写解析式的出题顺序以 WRITE_ROT 为准（页面文案写的也是这个顺序），不是模块注册顺序 */
    var rot = WRITE_ROT.filter(function (id) { return kindsOf('write').indexOf(id) >= 0; });
    if (!rot.length) rot = kindsOf('write');
    var wOrder = coverOrder('write', rot, hist, seed);
    var weak = !!(weakKind && rot.indexOf(weakKind) >= 0);
    var main = weak ? weakKind : (wOrder[0] || rot[0]);

    /* 写解析式：8 类各 1 题，一天把「写解析式」整个过一遍（8 类正好 8 题）。
       有弱项时那一类多 1 题，顶掉「练得最多」的那一类 —— 题量不变，少掉的是最熟的一类。
       但「最熟的那类」必须是真练过的（done > 0）：如果除弱项外全是没练过的，
       宁可保持 8 类各 1，也不为了给弱项加 1 题砍掉一个全新题型（那和「没练过的先上」冲突）。 */
    var doneMap = (hist && hist.done) || {};
    var writeKinds = rot.slice();
    var dup = false;
    if (weak) {
      var victim = null;
      for (var vi = wOrder.length - 1; vi >= 0; vi--) {
        if (wOrder[vi] === weakKind) continue;
        if ((doneMap['write.' + wOrder[vi]] || 0) > 0) { victim = wOrder[vi]; break; }
      }
      if (victim) { writeKinds = rot.filter(function (id) { return id !== victim; }); dup = true; }
    }
    var wi = 0;
    if (dup) {
      var at = writeKinds.indexOf(weakKind);
      writeKinds.splice(at < 0 ? writeKinds.length : at + 1, 0, weakKind);
    }
    /* 兜底：题型被删到不足 8 类时，按覆盖序补足题量（正常 8 类时这段不执行） */
    while (writeKinds.length < 8 && rot.length) writeKinds.push(wOrder[(wi++) % wOrder.length]);

    /* 基础快练：因式分解 1 + 解方程 1 当热身（每天 1 分钟的起点），
       剩下 4 个位置全部让给「覆盖最少」的 4 类，各 1 题 —— 一天见 6 类，而不是 3 类里重复。 */
    var dAll = kindsOf('drill');
    var warm = ['factor', 'eq'].filter(function (id) { return dAll.indexOf(id) >= 0; });
    var rest = dAll.filter(function (id) { return warm.indexOf(id) < 0; });
    var dOrder = coverOrder('drill', rest, hist, seed ^ 0x2545f491);
    var picked = dOrder.slice(0, Math.max(0, 6 - warm.length));
    picked.sort(function (a, b) { return dAll.indexOf(a) - dAll.indexOf(b); });   /* 按章节/难度序出题 */
    var drillKinds = warm.concat(picked);
    while (drillKinds.length < 6 && dOrder.length) drillKinds.push(dOrder[drillKinds.length % dOrder.length]);

    /* 大题前两步：3 个得分点同样按覆盖优先，别再靠洗牌撞重复。
       brief 用得分点标题（如「21(1) 求交点」），卡片上要能看出今天做哪几个得分点。 */
    var eItems = moduleById('entry').items;
    var eAll = eItems.map(function (x) { return x.id; });
    var entryIds = coverOrder('entry', eAll, hist, seed ^ 0x5bf03635).slice(0, 3);
    var entryBrief = entryIds.map(function (id) {
      for (var i = 0; i < eItems.length; i++) if (eItems[i].id === id) return eItems[i].title || id;
      return id;
    }).join(' · ');

    var drillNote = mixText('drill', drillKinds), writeNote = mixText('write', writeKinds);
    return {
      v: 2, day: key, seed: seed, main: main, weak: weak,
      drill: { n: drillKinds.length, kinds: drillKinds, note: drillNote, brief: briefOf('drill', drillKinds) },
      write: { n: writeKinds.length, kinds: writeKinds, note: writeNote, brief: briefOf('write', writeKinds) },
      entry: { n: entryIds.length, ids: entryIds, brief: entryBrief },
      wrong: { n: 1 },
      note: '基础快练 ' + drillKinds.length + '：' + drillNote + '；写解析式 ' + writeKinds.length + '：' + writeNote +
        '；大题前两步 ' + entryIds.length + '；错题回炉按到期。'
    };
  }
  /* 同一套内的去重键：题干 + 选项（选择题题干固定，靠选项区分） */
  function qKey(q) {
    return q.prompt + '|' + JSON.stringify(q.fields);
  }
  /* 当天固定题单：同 key 同 plan 必然同一套；同一套内题干不重复 */
  function dailyQueue(modId, plan) {
    var p = plan[modId] || plan.write;
    var out = [];
    if (modId === 'entry') {
      var all = moduleById('entry').items;
      var r2 = mulberry32(plan.seed ^ 0x1f2e3d4c);
      var byId = {};
      all.forEach(function (x) { byId[x.id] = x; });
      /* 得分点由 planForDay 按覆盖优先选好（plan.entry.ids）；选项顺序按日期种子打散，
         同一天两次点开一模一样，换天换选项顺序。旧 plan（没有 ids）退回按种子洗牌。 */
      var picked = (p.ids || []).map(function (id) { return byId[id]; }).filter(Boolean);
      if (picked.length !== p.n) {
        var r = mulberry32(plan.seed ^ 0x5bf03635);
        picked = all.map(function (x) { return { x: x, k: r() }; })
          .sort(function (a, b) { return a.k - b.k; })
          .slice(0, p.n).map(function (o) { return o.x; });
      }
      return picked.map(function (x) {
        var copy = JSON.parse(JSON.stringify(x));
        /* kind 必须写回题目：模块页统计、覆盖率、记录里的题型都靠它（与 gen 的 items 分支同口径） */
        copy.mod = modId;
        copy.kind = copy.id;
        return shuffleChoices(copy, r2);
      });
    }
    var used = {};
    for (var i = 0; i < p.n; i++) {
      var kindId = p.kinds[i] || p.kinds[0];
      var q = null, guard = 0;
      do {
        q = gen(modId, kindId, (plan.seed + i * 7919 + guard * 104729) >>> 0);
        guard++;
      } while (used[qKey(q)] && guard < 12);
      used[qKey(q)] = 1;
      out.push(q);
    }
    return out;
  }

  return {
    VERSION: VERSION, DAY: DAY,
    modules: MODULES, moduleById: moduleById,
    planForDay: planForDay, dailyQueue: dailyQueue, daySeed: daySeed, kindName: kindName, coverOrder: coverOrder,
    gen: gen, judge: judge, ansText: ansText, svgFor: svgFor, cropFig: cropFig, learnOf: learnOf,
    kindOf: kindOf, teachOf: teachOf, isTeachC: isTeachC,
    kindPool: kindPool, kindSkel: kindSkel, sigOf: sigOf, skelOf: skelOf, enumerateKind: enumerateKind,
    parseNum: parseNum, near: near, frac: frac, nice: nice,
    fieldVals: fieldVals, slotVal: slotVal, isCoefSlot: isCoefSlot,
    selfTest: selfTest
  };
})();
