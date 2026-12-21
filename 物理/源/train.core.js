/* =====================================================================
   物理闪练卡 · 纯逻辑层（不碰 DOM，可在 node 里单测）
   题全部参数化生成；图全部内联 SVG，零图片依赖。
   ===================================================================== */
var PT = (function () {
  'use strict';

  var VERSION = 1;
  var DAY = 86400000;

  /* ---------- 随机：可复现（同一 seed 同一题） ---------- */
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
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* ---------- 数字解析：科学计数法 / 百分比 / 带单位 / 全角 / 负号变体 ---------- */
  var SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
  function parseNum(input) {
    if (input === null || input === undefined) return NaN;
    if (typeof input === 'number') return isFinite(input) ? input : NaN;
    var s = String(input).trim();
    if (!s) return NaN;
    s = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[．。]/g, '.')
      .replace(/[％]/g, '%')
      .replace(/[−－—–]/g, '-')
      .replace(/[×✕✖]/g, '×')
      .replace(/[，,\s]/g, '');
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, function (m) {
      var out = '';
      for (var i = 0; i < m.length; i++) out += (SUP[m.charAt(i)] || '');
      return '^' + out;
    });
    s = s.replace(/[×xX*]\s*10\s*\^\s*/g, 'e');
    s = s.replace(/%/g, '');
    if (!s) return NaN;
    var mf = s.match(/^([-+]?(?:\d+(?:\.\d*)?|\.\d+))\/([-+]?(?:\d+(?:\.\d*)?|\.\d+))$/);
    if (mf) { var dv = parseFloat(mf[2]); return dv === 0 ? NaN : parseFloat(mf[1]) / dv; }
    if (/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(s)) return parseFloat(s);
    /* 允许把单位一起打进来：30N / 0.4m / 4.2e3J/(kg·℃) */
    var s2 = s.replace(/[A-Za-z\u4e00-\u9fa5℃°Ω()（）\/·、]+$/g, '');
    if (s2 && s2 !== s && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(s2)) return parseFloat(s2);
    return NaN;
  }
  function supStr(n) {
    var SUPS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
    var str = String(Math.abs(n)), out = '';
    for (var i = 0; i < str.length; i++) out += SUPS[+str.charAt(i)];
    return (n < 0 ? '⁻' : '') + out;
  }
  /* 物理版数字显示：小数 + 科学计数法（不用上下分数） */
  function fmtNum(x) {
    if (!isFinite(x)) return '?';
    if (x === 0) return '0';
    var ax = Math.abs(x);
    if (ax < 1e-3 || ax >= 1e5) {
      var e = Math.floor(Math.log(ax) / Math.LN10);
      var m = x / Math.pow(10, e);
      m = Math.round(m * 1000) / 1000;
      if (Math.abs(m) >= 10) { m = m / 10; e += 1; }
      return String(m).replace('-', '−') + '×10' + supStr(e);
    }
    return String(Math.round(x * 1000) / 1000).replace('-', '−');
  }
  function relTol(ans, tol) {
    return (tol === undefined || tol === null) ? Math.max(Math.abs(ans) * 1e-3, 1e-9) : Math.abs(tol);
  }
  function near(a, b, tol) { return isFinite(a) && Math.abs(a - b) <= (tol || 1e-9) + 1e-12; }

  /* 文字填空归一化：全角转半角、去空白与中英文标点，大小写不敏感 */
  function normText(v) {
    return String(v == null ? '' : v).trim()
      .replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[\s，,。．\.;；、]/g, '').toLowerCase();
  }

  /* ---------- 判分：逐字段判，字段顺序 = 解题步骤 ---------- */
  function judge(q, vals) {
    var res = q.fields.map(function (f, i) {
      var v = vals[i];
      if (f.type === 'choice') return { ok: v === f.ans };
      if (f.type === 'drawline') {
        var g = armGeom(f.rodDeg, f.fDeg);
        return judgeDrawArm(v, g, f.tol);
      }
      /* 文字填空：候选答案取 accept（导航模块用）或 ans 数组（SPEC 2.3 约定），两者都认；
         mode:'contains' 时按「包含」判定，默认按整串相等。SPEC 写了就必须真能用。 */
      if (f.type === 'text') {
        var ts = normText(v);
        var cands = f.accept || (Array.isArray(f.ans) ? f.ans : [f.ans]);
        return { ok: cands.some(function (a) {
          var ta = normText(a);
          return !!ta && (f.mode === 'contains' ? ts.indexOf(ta) >= 0 : ta === ts);
        }) };
      }
      var x = (typeof v === 'number') ? v : parseNum(v);
      if (!isFinite(x)) return { ok: false };
      var ans = f.ans;
      /* 百分比：答案存百分数（如 21），输入 21 / 21% / 0.21 都算对 */
      if (f.unit === '%' && Math.abs(ans) > 1.5 && x !== 0 && Math.abs(x) <= 1.5) x = x * 100;
      return { ok: Math.abs(x - ans) <= relTol(ans, f.tol) + 1e-9 };
    });
    var got = res.filter(function (x) { return x.ok; }).length;
    return { ok: got === res.length, got: got, total: res.length, res: res };
  }
  function ansText(f) {
    if (f.type === 'choice') return f.options[f.ans];
    if (f.type === 'drawline') return '从支点 O 向 F 的作用线作垂线，垂足处标直角（见正确画法图）';
    if (f.type === 'text') return String(f.ans == null ? '' : f.ans);
    return fmtNum(f.ans) + (f.unit ? ' ' + f.unit : '');
  }
  function makeChoice(r, correct, distractors) {
    var pool = [correct].concat(distractors), opts = [];
    for (var i = 0; i < pool.length; i++) if (opts.indexOf(pool[i]) < 0) opts.push(pool[i]);
    for (var j = opts.length - 1; j > 0; j--) { var k = Math.floor(r() * (j + 1)), t = opts[j]; opts[j] = opts[k]; opts[k] = t; }
    return { type: 'choice', label: '', options: opts, ans: opts.indexOf(correct) };
  }
  function choiceField(r, correct, distractors, label) {
    var f = makeChoice(r, correct, distractors);
    f.label = label || '';
    return f;
  }

  /* ================= 内联 SVG 图元（零图片） ================= */
  function r1(x) { return isFinite(x) ? String(Math.round(x * 10) / 10) : '0'; }
  function svgHead(W, H, label) {
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + (label || '题图') + '" font-family="-apple-system,PingFang SC,Microsoft YaHei,sans-serif">' +
      '<rect width="' + W + '" height="' + H + '" fill="#fbfcff" rx="10"/>';
  }
  function svgTail() { return '</svg>'; }
  function txt(x, y, s, size, fill, anchor, weight) {
    return '<text x="' + r1(x) + '" y="' + r1(y) + '" font-size="' + (size || 12) + '" fill="' + (fill || '#1b2333') + '"' +
      (anchor ? ' text-anchor="' + anchor + '"' : '') + (weight ? ' font-weight="' + weight + '"' : '') + '>' + s + '</text>';
  }
  function ln(x1, y1, x2, y2, color, w, dash) {
    return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + (color || '#1b2333') +
      '" stroke-width="' + (w || 2) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' stroke-linecap="round"/>';
  }
  function circle(x, y, rad, fill, stroke, w) {
    return '<circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(rad) + '" fill="' + (fill || 'none') + '"' +
      (stroke ? ' stroke="' + stroke + '" stroke-width="' + (w || 2) + '"' : '') + '/>';
  }
  function arrow(x1, y1, x2, y2, color, w) {
    var ang = Math.atan2(y2 - y1, x2 - x1), L = 9;
    var ax = x2 - L * Math.cos(ang - 0.4), ay = y2 - L * Math.sin(ang - 0.4);
    var bx = x2 - L * Math.cos(ang + 0.4), by = y2 - L * Math.sin(ang + 0.4);
    return ln(x1, y1, x2, y2, color, w || 2) +
      '<path d="M' + r1(x2) + ' ' + r1(y2) + ' L' + r1(ax) + ' ' + r1(ay) + ' L' + r1(bx) + ' ' + r1(by) + ' Z" fill="' + (color || '#1b2333') + '"/>';
  }
  function hatch(x1, x2, y) {
    var out = ln(x1, y, x2, y, '#6b7280', 3);
    for (var i = x1 + 14; i < x2; i += 22) out += ln(i, y, i - 9, y + 11, '#c9d4ee', 1.6);
    return out;
  }

  function svgTension(f) {
    var mode = f.mode || 'two';
    var W = 340, H = (mode === 'string') ? 250 : 210, s = [svgHead(W, H, '测力计示意图')];
    if (mode === 'two') {
      var F = f.F || 4;
      s.push('<rect x="110" y="66" width="120" height="68" rx="10" fill="#fff" stroke="#0f9b8e" stroke-width="2.4"/>');
      s.push(txt(170, 106, '弹簧测力计', 12, '#0f9b8e', 'middle', 600));
      s.push(ln(110, 100, 88, 100, '#6b7280', 3));
      s.push(circle(84, 100, 5, '#fff', '#6b7280', 2));
      s.push(ln(230, 100, 252, 100, '#6b7280', 3));
      s.push(circle(257, 100, 5, '#fff', '#6b7280', 2));
      s.push(arrow(30, 100, 78, 100, '#d93025', 2.6));
      s.push(txt(50, 88, F + ' N', 13, '#d93025', 'middle', 700));
      s.push(arrow(310, 100, 262, 100, '#d93025', 2.6));
      s.push(txt(290, 88, F + ' N', 13, '#d93025', 'middle', 700));
      s.push(txt(170, 168, '两端各用 ' + F + ' N 的力沿相反方向拉，测力计静止', 11, '#6b7280', 'middle'));
    } else if (mode === 'pulley') {
      var G = f.G || 4;
      s.push(hatch(40, 300, 26));
      s.push(ln(210, 26, 210, 40, '#6b7280', 2.4));
      s.push(circle(210, 64, 24, '#fff', '#6b7280', 2.6));
      s.push(circle(210, 64, 4, '#6b7280'));
      s.push('<rect x="161" y="150" width="50" height="46" rx="6" fill="#e6f6f4" stroke="#0f9b8e" stroke-width="2.2"/>');
      s.push(txt(186, 179, 'G = ' + G + ' N', 12, '#0f9b8e', 'middle', 600));
      /* 物体挂在定滑轮左侧切点的正下方，绳竖直上去正好与滑轮相切（无折角） */
      s.push(ln(186, 150, 186, 64, '#1b2333', 2.2));
      s.push('<path d="M186 64 A24 24 0 0 1 234 64" fill="none" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(ln(234, 64, 234, 110, '#1b2333', 2.2));
      s.push('<rect x="214" y="110" width="40" height="66" rx="8" fill="#fff" stroke="#0f9b8e" stroke-width="2.2"/>');
      s.push(txt(234, 148, '测力计', 10, '#0f9b8e', 'middle', 600));
      s.push(arrow(234, 176, 234, 204, '#d93025', 2.6));
    } else {
      var G2 = f.G || 4;
      s.push(hatch(60, 240, 24));
      s.push(ln(150, 24, 150, 62, '#1b2333', 2.2));
      s.push('<rect x="126" y="62" width="48" height="86" rx="9" fill="#fff" stroke="#0f9b8e" stroke-width="2.2"/>');
      s.push(txt(150, 110, '测力计', 10, '#0f9b8e', 'middle', 600));
      s.push(ln(150, 148, 150, 186, '#1b2333', 2.2));
      s.push('<rect x="118" y="186" width="64" height="46" rx="6" fill="#e6f6f4" stroke="#0f9b8e" stroke-width="2.2"/>');
      s.push(txt(150, 215, 'G = ' + G2 + ' N', 12, '#0f9b8e', 'middle', 600));
    }
    s.push(svgTail());
    return s.join('');
  }

  function svgCharge(f) {
    var W = 320, H = 220, s = [svgHead(W, H, '带电小球示意图')];
    var mode = f.mode || 'touch';
    if (mode === 'touch') {
      s.push(hatch(40, 280, 26));
      s.push(ln(220, 26, 220, 104, '#9aa3b5', 1.6, '4 4'));
      s.push(circle(220, 120, 16, '#c9d4ee', '#6b7280', 2));
      s.push(txt(220, 124, '球', 11, '#1b2333', 'middle', 600));
      s.push('<rect x="40" y="102" width="96" height="16" rx="8" fill="#b58b3a"/>');
      s.push(txt(88, 94, '橡胶棒（带负电）', 11, '#8a6420', 'middle'));
      s.push(arrow(240, 120, 292, 120, '#d93025', 2.4));
      s.push(txt(266, 108, '被弹开', 11, '#d93025', 'middle', 600));
    } else {
      s.push(hatch(40, 300, 26));
      s.push(ln(110, 26, 110, 104, '#9aa3b5', 1.6, '4 4'));
      s.push(ln(210, 26, 210, 104, '#9aa3b5', 1.6, '4 4'));
      s.push(circle(110, 120, 16, '#c9d4ee', '#6b7280', 2));
      s.push(circle(210, 120, 16, '#c9d4ee', '#6b7280', 2));
      s.push(txt(110, 124, 'A', 12, '#1b2333', 'middle', 700));
      s.push(txt(210, 124, 'B', 12, '#1b2333', 'middle', 700));
      s.push(arrow(128, 120, 168, 120, '#d93025', 2.4));
      s.push(arrow(192, 120, 152, 120, '#d93025', 2.4));
      s.push(txt(160, 100, '相互吸引', 11, '#d93025', 'middle', 600));
    }
    s.push(svgTail());
    return s.join('');
  }

  function svgStroke(f) {
    var W = 300, H = 270, s = [svgHead(W, H, '汽油机冲程示意图')];
    var stroke = f.stroke || 'compress';
    var pistonY = (stroke === 'intake' || stroke === 'power') ? 150 : 104;
    s.push(ln(100, 40, 100, 200, '#6b7280', 3));
    s.push(ln(200, 40, 200, 200, '#6b7280', 3));
    s.push(ln(100, 40, 200, 40, '#6b7280', 3));
    s.push(ln(100, 200, 200, 200, '#6b7280', 3));
    s.push('<rect x="104" y="' + pistonY + '" width="92" height="16" rx="3" fill="#c9d4ee" stroke="#6b7280" stroke-width="2"/>');
    s.push(ln(150, pistonY + 16, 172, 226, '#6b7280', 4));
    s.push(circle(150, 226, 24, 'none', '#6b7280', 2.4));
    s.push(circle(172, 226, 4, '#6b7280'));
    s.push(circle(150, 226, 4, '#6b7280'));
    var intakeOpen = (stroke === 'intake'), exhaustOpen = (stroke === 'exhaust');
    function valve(x, open, label) {
      var headY = open ? 58 : 42;
      var out = ln(x, 16, x, headY, '#1b2333', 3) + ln(x - 11, headY, x + 11, headY, '#1b2333', 3.6) + txt(x, 12, label, 10, '#6b7280', 'middle');
      return out;
    }
    s.push(valve(126, intakeOpen, '进气门'));
    s.push(valve(174, exhaustOpen, '排气门'));
    if (stroke === 'intake') s.push(arrow(126, 70, 126, 96, '#0f9d58', 2));
    if (stroke === 'exhaust') s.push(arrow(174, 96, 174, 68, '#d93025', 2));
    if (stroke === 'power') {
      s.push('<path d="M150 46 l-7 12 l14 0 l-7 12" fill="none" stroke="#e37400" stroke-width="2.4"/>');
      s.push(txt(150, 88, '点火', 10, '#e37400', 'middle', 600));
    }
    if (stroke === 'compress' || stroke === 'exhaust') {
      s.push(arrow(120, pistonY + 34, 120, pistonY + 10, '#d93025', 2));
      s.push(arrow(180, pistonY + 34, 180, pistonY + 10, '#d93025', 2));
    } else {
      s.push(arrow(120, pistonY - 12, 120, pistonY + 12, '#d93025', 2));
      s.push(arrow(180, pistonY - 12, 180, pistonY + 12, '#d93025', 2));
    }
    s.push(svgTail());
    return s.join('');
  }

  function svgPulley(f) {
    var W = 340, H = 300, s = [svgHead(W, H, '滑轮组示意图')];
    var variant = f.variant || ('n' + (f.n || 2));
    s.push(hatch(30, 310, 24));
    var MX = 140, MY = 190, FR = 22, FXc = 200, FYc = 64;
    function movingPulley() {
      s.push(circle(MX, MY, FR, '#fff', '#6b7280', 2.6));
      s.push(circle(MX, MY, 4, '#6b7280'));
    }
    function fixedPulley() {
      s.push(ln(FXc, 24, FXc, FYc - FR, '#6b7280', 2.4));
      s.push(circle(FXc, FYc, FR, '#fff', '#6b7280', 2.6));
      s.push(circle(FXc, FYc, 4, '#6b7280'));
    }
    function box(x, y) {
      s.push(ln(x, y - 12, x, y, '#1b2333', 2.2));
      s.push('<rect x="' + (x - 30) + '" y="' + y + '" width="60" height="44" rx="6" fill="#e6f6f4" stroke="#0f9b8e" stroke-width="2.2"/>');
      s.push(txt(x, y + 27, 'G', 13, '#0f9b8e', 'middle', 700));
    }
    if (variant === 'n2') {
      movingPulley(); fixedPulley(); box(MX, 224);
      s.push(ln(MX - FR, 24, MX - FR, MY, '#1b2333', 2.2));
      s.push('<path d="M' + (MX - FR) + ' ' + MY + ' A' + FR + ' ' + FR + ' 0 0 0 ' + (MX + FR) + ' ' + MY + '" fill="none" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(ln(MX + FR, MY, FXc - FR, FYc, '#1b2333', 2.2));
      s.push('<path d="M' + (FXc - FR) + ' ' + FYc + ' A' + FR + ' ' + FR + ' 0 0 1 ' + (FXc + FR) + ' ' + FYc + '" fill="none" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(arrow(FXc + FR, FYc, FXc + FR, 150, '#1b2333', 2.2));
    } else if (variant === 'n3') {
      movingPulley(); fixedPulley(); box(MX, 224);
      /* 第三条绳的绳端系在动滑轮框架上：从圆顶点引一小段到「系绳环」，再从系绳环引到定滑轮；
         绕过动滑轮的弧必须从底部过（sweep=1：右切点→底部→左切点）。 */
      s.push(ln(MX - 12, MY - FR - 8, MX + 12, MY - FR - 8, '#6b7280', 2));
      s.push(ln(MX, MY - FR, MX, MY - FR - 8, '#1b2333', 2.2));
      s.push(circle(MX, MY - FR - 8, 3.5, '#fff', '#6b7280', 2));
      s.push(txt(MX + 8, MY - FR - 3, '系', 9, '#6b7280', 'start'));
      s.push(ln(MX, MY - FR - 8, FXc - FR, FYc, '#1b2333', 2.2));
      s.push('<path d="M' + (FXc - FR) + ' ' + FYc + ' A' + FR + ' ' + FR + ' 0 0 1 ' + (FXc + FR) + ' ' + FYc + '" fill="none" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(ln(FXc + FR, FYc, MX + FR, MY, '#1b2333', 2.2));
      s.push('<path d="M' + (MX + FR) + ' ' + MY + ' A' + FR + ' ' + FR + ' 0 0 1 ' + (MX - FR) + ' ' + MY + '" fill="none" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(arrow(MX - FR, MY, MX - FR, 40, '#1b2333', 2.2));
    } else if (variant === 'n1a') {
      movingPulley(); box(MX, 224);
      s.push(ln(MX, MY - FR, MX, 24, '#1b2333', 2.2));
    } else {
      fixedPulley(); box(MX, 224);
      s.push(ln(MX, 212, MX, 120, '#1b2333', 2.2));
      s.push(ln(MX, 120, FXc - FR, FYc, '#1b2333', 2.2));
      s.push('<path d="M' + (FXc - FR) + ' ' + FYc + ' A' + FR + ' ' + FR + ' 0 0 1 ' + (FXc + FR) + ' ' + FYc + '" fill="none" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(arrow(FXc + FR, FYc, FXc + FR, 150, '#1b2333', 2.2));
    }
    s.push(svgTail());
    return s.join('');
  }

  function svgLever(f) {
    var W = 340, H = 280, s = [svgHead(W, H, '杠杆示意图')];
    var rodDeg = (f.rodDeg == null ? 20 : f.rodDeg) * Math.PI / 180;
    var fDeg = (f.fDeg == null ? 115 : f.fDeg) * Math.PI / 180;
    var O = { x: 62, y: 210 }, L = 232;
    var B = { x: O.x + L * Math.cos(rodDeg), y: O.y - L * Math.sin(rodDeg) };
    var A = { x: O.x + L * 0.55 * Math.cos(rodDeg), y: O.y - L * 0.55 * Math.sin(rodDeg) };
    var dir = { x: Math.cos(fDeg), y: Math.sin(fDeg) };
    s.push(ln(O.x, O.y, B.x, B.y, '#1b2333', 6));
    s.push(circle(O.x, O.y, 7, '#fff', '#1b2333', 2.6));
    s.push(txt(O.x - 14, O.y + 24, 'O', 13, '#1b2333', 'middle', 700));
    s.push(txt(B.x + 12, B.y - 10, 'B', 12, '#1b2333', 'middle', 700));
    s.push(txt(A.x - 14, A.y - 10, 'A', 12, '#1b2333', 'middle', 700));
    s.push(arrow(A.x, A.y, A.x, A.y + 46, '#0f9b8e', 2.6));
    s.push('<rect x="' + r1(A.x - 20) + '" y="' + r1(A.y + 46) + '" width="40" height="26" rx="4" fill="#e6f6f4" stroke="#0f9b8e" stroke-width="2"/>');
    s.push(txt(A.x, A.y + 64, 'G', 12, '#0f9b8e', 'middle', 700));
    var Fe = { x: B.x + dir.x * 56, y: B.y + dir.y * 56 };
    s.push(arrow(B.x, B.y, Fe.x, Fe.y, '#d93025', 2.8));
    s.push(txt(Fe.x + 10, Fe.y + 5, 'F', 13, '#d93025', 'middle', 700));
    var lt = f.ltype || 'none';
    if (lt !== 'none') {
      var col = (lt === 'perp') ? '#0f9d58' : '#d93025';
      if (lt === 'perp' || lt === 'wrongperp') {
        var base = (lt === 'perp') ? B : A;
        var d2 = (lt === 'perp') ? dir : { x: 0, y: 1 };
        var L2 = 300;
        s.push(ln(base.x - d2.x * L2, base.y - d2.y * L2, base.x + d2.x * L2, base.y + d2.y * L2, '#9aa3b5', 1.6, '6 5'));
        var tt = (O.x - base.x) * d2.x + (O.y - base.y) * d2.y;
        var P = { x: base.x + d2.x * tt, y: base.y + d2.y * tt };
        s.push(ln(O.x, O.y, P.x, P.y, col, 2.8));
        s.push(circle(P.x, P.y, 3.5, col));
        var ux = (P.x - O.x), uy = (P.y - O.y), ul = Math.hypot(ux, uy) || 1;
        ux /= ul; uy /= ul;
        var m = 9;
        s.push('<path d="M' + r1(P.x - ux * m) + ' ' + r1(P.y - uy * m) + ' L' + r1(P.x - ux * m + d2.x * m) + ' ' + r1(P.y - uy * m + d2.y * m) + ' L' + r1(P.x + d2.x * m) + ' ' + r1(P.y + d2.y * m) + '" fill="none" stroke="' + col + '" stroke-width="1.6"/>');
        s.push(txt((O.x + P.x) / 2 - 6, (O.y + P.y) / 2 + 18, 'l', 14, col, 'middle', 700));
      } else if (lt === 'point') {
        s.push(ln(O.x, O.y, B.x, B.y, col, 2.8));
        s.push(txt((O.x + B.x) / 2 + 6, (O.y + B.y) / 2 + 20, 'l', 14, col, 'middle', 700));
      } else {
        s.push(ln(O.x, O.y, A.x, A.y, col, 2.8));
        s.push(txt((O.x + A.x) / 2 - 12, (O.y + A.y) / 2 + 18, 'l', 14, col, 'middle', 700));
      }
    }
    s.push(svgTail());
    return s.join('');
  }

  /* ---- 手绘力臂：几何计算 / 判定 / 待作图底图（老师反馈：从支点向作用线作垂线、标直角、把力臂画清楚） ---- */
  /* 与 svgLever 完全同一套几何，保证「题目给的作用线」和「判分用的垂足」是同一条线 */
  function armGeom(rodDeg, fDeg) {
    var rd = (rodDeg == null ? 20 : rodDeg) * Math.PI / 180;
    var fd = (fDeg == null ? 115 : fDeg) * Math.PI / 180;
    var O = { x: 62, y: 210 }, L = 232;
    var B = { x: O.x + L * Math.cos(rd), y: O.y - L * Math.sin(rd) };
    var dir = { x: Math.cos(fd), y: Math.sin(fd) };
    var t = (O.x - B.x) * dir.x + (O.y - B.y) * dir.y;
    var P = { x: B.x + dir.x * t, y: B.y + dir.y * t };   /* 垂足 */
    return { O: O, B: B, dir: dir, P: P, W: 340, H: 280 };
  }
  /* 距离点 (p) 到过 B、方向 dir（单位向量）的作用线 */
  function distToLine(p, B, dir) {
    var vx = p.x - B.x, vy = p.y - B.y;
    return Math.abs(vx * dir.y - vy * dir.x);
  }
  /* 手绘判定：起点离 O 近 + 终点落在作用线上 + 连线垂直于作用线（直角）。
     g 为armGeom，v={x1,y1,x2,y2}（SVG 坐标，起点/终点可互换） */
  function judgeDrawArm(v, g, tol) {
    tol = tol || {};
    var tolO = tol.o || 15, tolLine = tol.line || 13, tolDot = tol.dot || 0.07;
    if (!v || !isFinite(v.x1) || !isFinite(v.y1) || !isFinite(v.x2) || !isFinite(v.y2)) return { ok: false };
    var S = { x: v.x1, y: v.y1 }, E = { x: v.x2, y: v.y2 };
    var dS = Math.hypot(S.x - g.O.x, S.y - g.O.y), dE = Math.hypot(E.x - g.O.x, E.y - g.O.y);
    var start = dS <= dE ? S : E, end = dS <= dE ? E : S;    /* 允许从任一端起笔 */
    if (Math.hypot(start.x - g.O.x, start.y - g.O.y) > tolO) return { ok: false };
    if (distToLine(end, g.B, g.dir) > tolLine) return { ok: false };
    var sx = end.x - start.x, sy = end.y - start.y, sl = Math.hypot(sx, sy);
    if (sl < 8) return { ok: false };
    var dot = Math.abs((sx * g.dir.x + sy * g.dir.y) / sl);  /* 0 = 垂直 */
    if (dot > tolDot) return { ok: false };
    return { ok: true };
  }
  /* 待作图底图：画杠杆 + 支点 + 力 F + 作用线延长虚线，但不画力臂（留给学生画） */
  function svgArmBase(f) {
    var g = armGeom(f.rodDeg, f.fDeg), W = g.W, H = g.H, s = [svgHead(W, H, '画力臂·从支点向作用线作垂线')];
    var O = g.O, B = g.B, dir = g.dir;
    var A = { x: O.x + (B.x - O.x) * 0.55, y: O.y + (B.y - O.y) * 0.55 };
    s.push(ln(O.x, O.y, B.x, B.y, '#1b2333', 6));
    s.push(circle(O.x, O.y, 7, '#fff', '#1b2333', 2.6));
    s.push(txt(O.x - 14, O.y + 24, 'O', 13, '#1b2333', 'middle', 700));
    s.push(txt(B.x + 12, B.y - 10, 'B', 12, '#1b2333', 'middle', 700));
    s.push(txt(A.x - 14, A.y - 10, 'A', 12, '#1b2333', 'middle', 700));
    s.push(arrow(A.x, A.y, A.x, A.y + 46, '#0f9b8e', 2.6));
    s.push('<rect x="' + r1(A.x - 20) + '" y="' + r1(A.y + 46) + '" width="40" height="26" rx="4" fill="#e6f6f4" stroke="#0f9b8e" stroke-width="2"/>');
    s.push(txt(A.x, A.y + 64, 'G', 12, '#0f9b8e', 'middle', 700));
    var L2 = 320;
    s.push(ln(B.x - dir.x * L2, B.y - dir.y * L2, B.x + dir.x * L2, B.y + dir.y * L2, '#93a0b5', 1.8, '7 6'));
    var Fe = { x: B.x + dir.x * 56, y: B.y + dir.y * 56 };
    s.push(arrow(B.x, B.y, Fe.x, Fe.y, '#d93025', 2.8));
    s.push(txt(Fe.x + 10, Fe.y + 5, 'F', 13, '#d93025', 'middle', 700));
    s.push(txt(B.x - dir.x * 70, B.y - dir.y * 70 + 16, 'F 的作用线', 11, '#7a879d', 'middle', 500));
    s.push(svgTail());
    return s.join('');
  }
  /* 正确画法示范图：绿线 O→垂足 + 直角符号 + l 标注（复用已验证的 perp 画法） */
  function svgArmAnswer(f) {
    return svgLever({ type: 'lever', mode: 'draw', ltype: 'perp', rodDeg: f.rodDeg, fDeg: f.fDeg });
  }
  /* 生成一道手绘力臂固定题（放进 DRAW，按 kind=armdraw 过滤） */
  function mkArmItem(id, title, rodDeg, fDeg, prompt, tip, explain) {
    var g = armGeom(rodDeg, fDeg);
    return {
      id: id, kind: 'armdraw', title: title,
      prompt: prompt,
      fields: [{
        type: 'drawline', label: '', rodDeg: rodDeg, fDeg: fDeg,
        ans: { x1: g.O.x, y1: g.O.y, x2: g.P.x, y2: g.P.y }
      }],
      tip: tip,
      explain: explain,
      fig: { type: 'lever', mode: 'model', rodDeg: rodDeg, fDeg: fDeg }, figBefore: false,
      drawFig: { type: 'armbase', rodDeg: rodDeg, fDeg: fDeg },
      answerFig: { type: 'armanswer', rodDeg: rodDeg, fDeg: fDeg },
      kp: ['杠杆', '力臂', '作垂线']
    };
  }

  function svgCircuit(f) {
    var W = 340, H = 240, s = [svgHead(W, H, '电路图')];
    var kind = f.kind || 'parallel';
    function wire(x1, y1, x2, y2) { s.push(ln(x1, y1, x2, y2, '#1b2333', 2.4)); }
    function gapRect(x, y, w, h) { s.push('<rect x="' + r1(x - w / 2) + '" y="' + r1(y - h / 2) + '" width="' + w + '" height="' + h + '" fill="#fbfcff"/>'); }
    function lamp(x, y, label) {
      s.push(circle(x, y, 13, '#fff', '#1b2333', 2.4));
      s.push(ln(x - 9, y - 9, x + 9, y + 9, '#1b2333', 2.2));
      s.push(ln(x - 9, y + 9, x + 9, y - 9, '#1b2333', 2.2));
      s.push(txt(x, y - 19, label, 12, '#1b2333', 'middle', 600));
    }
    function ammeter(x, y, label) {
      s.push(circle(x, y, 14, '#fff', '#1b2333', 2.4));
      s.push(txt(x, y + 5, 'A', 14, '#1b2333', 'middle', 700));
      s.push(txt(x, y - 21, label, 11, '#6b7280', 'middle', 600));
    }
    function voltmeter(x, y) {
      s.push(circle(x, y, 14, '#fff', '#1b2333', 2.4));
      s.push(txt(x, y + 5, 'V', 14, '#1b2333', 'middle', 700));
    }
    function resistor(x, y, label) {
      gapRect(x, y, 52, 22);
      s.push(ln(x - 26, y, x - 22, y, '#1b2333', 2.4));
      s.push('<rect x="' + r1(x - 22) + '" y="' + r1(y - 9) + '" width="44" height="18" rx="3" fill="#fff" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(ln(x + 22, y, x + 26, y, '#1b2333', 2.4));
      if (label) s.push(txt(x, y - 16, label, 11, '#1b2333', 'middle', 600));
    }
    function battery(x, y) {
      gapRect(x, y, 44, 28);
      s.push(ln(x - 26, y, x - 14, y, '#1b2333', 2.4));
      s.push(ln(x - 14, y - 12, x - 14, y + 12, '#1b2333', 3));
      s.push(ln(x + 4, y - 6, x + 4, y + 6, '#1b2333', 6));
      s.push(ln(x + 4, y, x + 18, y, '#1b2333', 2.4));
      s.push(txt(x - 18, y - 16, '+', 12, '#d93025', 'middle', 700));
    }
    function sw(x, y) {
      gapRect(x, y, 46, 28);
      s.push(ln(x - 26, y, x - 16, y, '#1b2333', 2.4));
      s.push(circle(x - 16, y, 3, '#1b2333'));
      s.push(circle(x + 16, y, 3, '#1b2333'));
      s.push(ln(x - 16, y, x + 10, y - 12, '#1b2333', 2.4));
      s.push(ln(x + 16, y, x + 26, y, '#1b2333', 2.4));
      s.push(txt(x, y - 20, 'S', 11, '#6b7280', 'middle', 600));
    }
    function led(x, y) {
      gapRect(x, y, 60, 34);
      s.push(ln(x - 30, y, x - 10, y, '#1b2333', 2.4));
      s.push('<path d="M' + r1(x - 10) + ' ' + r1(y - 9) + ' L' + r1(x - 10) + ' ' + r1(y + 9) + ' L' + r1(x + 8) + ' ' + r1(y) + ' Z" fill="#1b2333"/>');
      s.push(ln(x + 8, y - 10, x + 8, y + 10, '#1b2333', 3));
      s.push(ln(x + 8, y, x + 30, y, '#1b2333', 2.4));
      s.push(arrow(x + 12, y - 12, x + 22, y - 22, '#e37400', 1.8));
      s.push(arrow(x + 18, y - 8, x + 28, y - 18, '#e37400', 1.8));
      s.push(txt(x - 16, y - 20, 'A', 12, '#d93025', 'middle', 700));
      s.push(txt(x + 16, y - 20, 'B', 12, '#d93025', 'middle', 700));
    }
    if (kind === 'led-symbol') {
      /* 只画 LED 符号本身、不画电池极性：避免「A 端接正极」被图直接剧透 */
      led(170, 110);
      s.push(txt(170, 172, '发光二极管（LED）符号：A 长脚（阳极），B 短脚（阴极）', 10, '#6b7280', 'middle'));
    } else if (kind === 'led') {
      wire(50, 70, 290, 70); wire(290, 70, 290, 190); wire(290, 190, 50, 190); wire(50, 190, 50, 70);
      led(170, 70); battery(110, 190); sw(220, 190);
    } else if (kind === 'series' || kind === 'connect-series') {
      wire(50, 70, 290, 70); wire(290, 70, 290, 190); wire(290, 190, 50, 190); wire(50, 190, 50, 70);
      lamp(140, 70, 'L₁'); lamp(230, 70, 'L₂'); battery(110, 190); sw(215, 190);
    } else if (kind === 'clip-gap') {
      /* 金属夹 A、B 之间留缺口：接导体灯亮，接绝缘体灯不亮 */
      wire(60, 70, 290, 70); wire(290, 70, 290, 190); wire(290, 190, 60, 190);
      lamp(170, 70, 'L');
      battery(170, 190);
      wire(60, 70, 60, 110); wire(60, 150, 60, 190);
      s.push(circle(60, 110, 4, '#1b2333'));
      s.push(circle(60, 150, 4, '#1b2333'));
      s.push(txt(46, 106, 'A', 12, '#d93025', 'end', 700));
      s.push(txt(46, 158, 'B', 12, '#d93025', 'end', 700));
      s.push('<line x1="60" y1="116" x2="60" y2="144" stroke="#8aa2bd" stroke-width="2" stroke-dasharray="5 5"/>');
      s.push(txt(86, 137, '接入物品', 11, '#6b7280', 'start'));
    } else if (kind === 'wires-labeled') {
      /* 第 15 题原卷图（按原图拓扑重画，2026-12-02）：两灯 + 四条带编号的导线。
         关键在 b：它把 L₁ 右端（电池 + 经 a 到的节点）与 L₂ 右端（回电池 − 的节点）
         直接连起来，中间没有任何用电器，所以合闸即电源短路；拆掉 b，电流只能
         L₁ → d → L₂ 依次流过，两灯串联。 */
      wire(50, 205, 285, 205);                              /* 底边：电池 − 开关 − 右轨 */
      wire(50, 205, 50, 45);                                /* 左轨：电池 + 向上 */
      wire(50, 45, 240, 45); wire(240, 45, 240, 80); wire(240, 80, 213, 80);  /* a → L₁ 右端 */
      wire(187, 80, 150, 80); wire(150, 80, 150, 165); wire(150, 165, 187, 165);  /* d：L₁ 左 → L₂ 左 */
      wire(213, 80, 285, 80); wire(285, 80, 285, 165); wire(285, 165, 213, 165);  /* b：L₁ 右 → L₂ 右 */
      lamp(200, 80, 'L₁'); lamp(200, 165, 'L₂');
      battery(100, 205); sw(215, 205);
      s.push(txt(148, 36, 'a', 12, '#1b2333', 'middle', 700));
      s.push(txt(299, 122, 'b', 12, '#1b2333', 'middle', 700));
      s.push(txt(258, 222, 'c', 12, '#1b2333', 'middle', 700));
      s.push(txt(137, 122, 'd', 12, '#1b2333', 'middle', 700));
    } else if (kind === 'connect-voltmeterSL1' || kind === 'connect-voltmeterSloop' ||
               kind === 'connect-voltmeterSbattery' || kind === 'connect-voltmeterSL2') {
      /* 串联底图 + 一个电压表，四种接法只在「表接在哪」上不同。
         这四种以前写在并联底图分支里，会先画并联三根轨再叠一套串联，灯和导线重影。 */
      wire(50, 70, 290, 70); wire(290, 70, 290, 190); wire(290, 190, 50, 190); wire(50, 190, 50, 70);
      lamp(140, 70, 'L₁'); lamp(230, 70, 'L₂'); battery(110, 190); sw(215, 190);
      if (kind === 'connect-voltmeterSL1') {
        /* 电压表并联在 L₁ 两端（正确接法）；表心下沉到 y=102，避免圆形压住灯泡 */
        wire(115, 70, 115, 102); wire(115, 102, 165, 102); wire(165, 102, 165, 70); voltmeter(140, 102);
      } else if (kind === 'connect-voltmeterSloop') {
        /* 电压表串进电路（错误） */
        voltmeter(185, 70);
      } else if (kind === 'connect-voltmeterSbattery') {
        /* 电压表并在电源两端（测的是总电压，不是 L₁） */
        wire(75, 190, 75, 215); wire(75, 215, 145, 215); wire(145, 215, 145, 190); voltmeter(110, 215);
      } else {
        /* 电压表并在 L₂ 两端（测错对象）；表心下沉到 y=102，避免压住灯泡 */
        wire(205, 70, 205, 102); wire(205, 102, 255, 102); wire(255, 102, 255, 70); voltmeter(230, 102);
      }
    } else if (kind === 'nav10A') {
      /* 11.27 第 10 题选项 A：两灯串联，电流表串在回路里，测的就是 L₁ 的电流（原卷答案） */
      wire(55, 62, 285, 62); wire(285, 62, 285, 168); wire(285, 168, 55, 168); wire(55, 168, 55, 62);
      lamp(130, 62, 'L₁'); lamp(208, 62, 'L₂'); ammeter(285, 115, 'A'); battery(100, 168); sw(195, 168);
    } else if (kind === 'nav10B') {
      /* B：电流表并在 L₁ 两端，把 L₁ 短路，不是测 L₁ 电流 */
      wire(55, 62, 285, 62); wire(285, 62, 285, 168); wire(285, 168, 55, 168); wire(55, 168, 55, 62);
      lamp(130, 62, 'L₁'); lamp(208, 62, 'L₂'); battery(100, 168); sw(195, 168);
      wire(105, 62, 105, 28); wire(105, 28, 155, 28); wire(155, 28, 155, 62); ammeter(130, 28, 'A');
    } else if (kind === 'nav10C') {
      /* C：两灯并联，电流表在干路，测的是总电流（孩子原答案选的这个） */
      wire(55, 68, 285, 68); wire(55, 128, 285, 128); wire(55, 188, 285, 188);
      wire(55, 68, 55, 188); wire(285, 68, 285, 188);
      lamp(170, 68, 'L₁'); lamp(170, 128, 'L₂'); battery(115, 188); sw(215, 188); ammeter(55, 158, 'A');
    } else if (kind === 'nav10D') {
      /* D：两灯并联，电流表串在 L₂ 支路，测的是 L₂ */
      wire(55, 68, 285, 68); wire(55, 128, 285, 128); wire(55, 188, 285, 188);
      wire(55, 68, 55, 188); wire(285, 68, 285, 188);
      lamp(170, 68, 'L₁'); lamp(170, 128, 'L₂'); battery(115, 188); sw(215, 188); ammeter(238, 128, 'A');
    } else if (kind === 'nav24') {
      /* 第 24 题原卷图：R₁ / R₂ 并联，干路表 A、R₁ 支路表 A₁ */
      wire(55, 68, 285, 68); wire(55, 128, 285, 128); wire(55, 188, 285, 188);
      wire(55, 68, 55, 188); wire(285, 68, 285, 188);
      resistor(150, 68, 'R₁'); resistor(150, 128, 'R₂'); ammeter(230, 68, 'A₁');
      ammeter(285, 128, 'A'); battery(115, 188); sw(215, 188);
    } else if (kind === 'nav23') {
      /* 第 23 题原卷图：R₁ / R₂ 并联，A₁ 在干路（3 A 档），A₂ 串在 R₂ 支路（0.6 A 档）。
         不能复用 parallel：那张图 A₁ 在 L₁ 支路、A₂ 在干路，与本题题干正好相反。 */
      wire(55, 68, 285, 68); wire(55, 128, 285, 128); wire(55, 188, 285, 188);
      wire(55, 68, 55, 188); wire(285, 68, 285, 188);
      resistor(150, 68, 'R₁'); resistor(150, 128, 'R₂');
      ammeter(285, 128, 'A₁'); ammeter(230, 128, 'A₂');
      battery(115, 188); sw(215, 188);
    } else {
      wire(50, 70, 290, 70); wire(50, 120, 290, 120); wire(50, 190, 290, 190);
      wire(50, 70, 50, 190); wire(290, 70, 290, 190);
      lamp(130, 70, 'L₁'); lamp(180, 120, 'L₂');
      if (kind === 'parallel') {
        ammeter(225, 70, 'A₁'); battery(110, 190); sw(196, 190); ammeter(258, 190, 'A₂');
      } else if (kind === 'parallel-plain') {
        battery(110, 190); sw(196, 190);
      } else if (kind === 'connect-parallel') {
        battery(110, 190); sw(215, 190);
      } else if (kind === 'connect-switchbranch') {
        battery(110, 190); sw(225, 70);
      } else if (kind === 'connect-short') {
        battery(110, 190); sw(215, 190); wire(50, 155, 290, 155);
      } else if (kind === 'connect-ammeterL1') {
        battery(110, 190); sw(215, 190); ammeter(225, 70, 'A');
      } else if (kind === 'connect-ammeterMain') {
        battery(110, 190); sw(215, 190); ammeter(258, 190, 'A');
      } else if (kind === 'connect-ammeterL2') {
        battery(110, 190); sw(215, 190); ammeter(240, 120, 'A');
      } else if (kind === 'connect-ammeterShort') {
        battery(110, 190); sw(215, 190); wire(50, 155, 290, 155); ammeter(170, 155, 'A');
      }
    }
    s.push(svgTail());
    return s.join('');
  }

  /* 干电池组：n 节串联，左端 +、右端 − */
  function svgBattery(f) {
    var n = (f && f.n) || 2;
    var W = 380, H = 200, s = [svgHead(W, H, '干电池组')];
    var cellW = 58, gap = 10, total = n * cellW + (n - 1) * gap;
    var x0 = (W - total) / 2, top = 46, bot = 138;
    s.push('<rect x="' + r1(x0 - 16) + '" y="' + bot + '" width="' + r1(total + 32) + '" height="18" rx="4" fill="#c9d8ea" stroke="#8aa2bd" stroke-width="1.5"/>');
    for (var i = 0; i < n; i++) {
      var x = x0 + i * (cellW + gap);
      s.push('<rect x="' + r1(x) + '" y="' + top + '" width="' + cellW + '" height="' + (bot - top) + '" rx="7" fill="#2f4f73" stroke="#1b2333" stroke-width="1.4"/>');
      s.push('<rect x="' + r1(x + 8) + '" y="' + (top + 8) + '" width="' + (cellW - 16) + '" height="12" fill="#d9b26a" opacity="0.9"/>');
      s.push('<rect x="' + r1(x + cellW / 2 - 7) + '" y="' + (top - 6) + '" width="14" height="7" rx="2" fill="#8aa2bd" stroke="#1b2333" stroke-width="1"/>');
      if (i < n - 1) {
        var xn = x0 + (i + 1) * (cellW + gap);
        s.push('<path d="M' + r1(x + cellW) + ' ' + (top + 18) + ' Q' + r1((x + cellW + xn) / 2) + ' ' + (top - 8) + ' ' + r1(xn) + ' ' + (top + 18) + '" fill="none" stroke="#1b2333" stroke-width="1.8"/>');
      }
    }
    s.push(txt(x0 - 28, top + 18, '+', 20, '#d93025', 'middle', 700));
    s.push(txt(x0 + total + 28, top + 18, '−', 20, '#1b2333', 'middle', 700));
    s.push(txt(W / 2, 180, n + ' 节干电池串联', 12, '#6b7280', 'middle'));
    s.push(svgTail());
    return s.join('');
  }

  /* 金属丝规格表（控制变量题） */
  function svgWireTable(f) {
    var rows = (f && f.rows) || [];
    var W = 400, H = 32 + (rows.length + 1) * 32 + 14;
    var s = [svgHead(W, H, '金属丝规格表')];
    var x0 = 10, y0 = 12, cols = [58, 126, 78, 118];
    var head = ['编号', '材料', '长度/m', '横截面积/mm²'];
    function cell(x, y, w, t, bold) {
      s.push('<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="32" fill="#fff" stroke="#8aa2bd" stroke-width="1"/>');
      s.push(txt(x + w / 2, y + 21, t, 11, '#1b2333', 'middle', bold ? 700 : 400));
    }
    var x = x0, y = y0;
    for (var c = 0; c < 4; c++) { cell(x, y, cols[c], head[c], true); x += cols[c]; }
    y += 32;
    for (var i = 0; i < rows.length; i++) {
      x = x0;
      var vals = [rows[i].no, rows[i].mat, Number(rows[i].len).toFixed(1), Number(rows[i].area).toFixed(1)];
      for (var j = 0; j < 4; j++) { cell(x, y, cols[j], vals[j], false); x += cols[j]; }
      y += 32;
    }
    s.push(svgTail());
    return s.join('');
  }

  /* 表盘通用：外圈绿色刻度（0~outerMax）、内圈灰色刻度（0~innerMax），各 6 大格；unit 标在圆心下方 */
  function svgMeterDial(f, unit, title, outerMax, innerMax) {
    var W = 320, H = 285, s = [svgHead(W, H, title)];
    var C = { x: 160, y: 205 }, R = 118, a0 = 210, a1 = -30;
    function pt(frac, rad) {
      var a = (a0 + (a1 - a0) * frac) * Math.PI / 180;
      return { x: C.x + rad * Math.cos(a), y: C.y - rad * Math.sin(a) };
    }
    var d = [];
    for (var i = 0; i <= 60; i++) { var p = pt(i / 60, R); d.push((i ? 'L' : 'M') + r1(p.x) + ' ' + r1(p.y)); }
    s.push('<path d="' + d.join(' ') + '" fill="none" stroke="#1b2333" stroke-width="2.6"/>');
    var div = 30;
    for (var k = 0; k <= div; k++) {
      var fr = k / div, major = (k % 5 === 0);
      var p1 = pt(fr, R), p2 = pt(fr, R - (major ? 15 : 8));
      s.push(ln(p1.x, p1.y, p2.x, p2.y, '#1b2333', major ? 2 : 1.2));
    }
    for (var j = 0; j <= 6; j++) { var pp = pt(j / 6, R - 30); s.push(txt(pp.x, pp.y + 4, fmtNum(j * outerMax / 6), 10, '#0f9b8e', 'middle')); }
    for (var j2 = 0; j2 <= 6; j2++) { var pp2 = pt(j2 / 6, R - 52); s.push(txt(pp2.x, pp2.y + 4, fmtNum(j2 * innerMax / 6), 10, '#6b7280', 'middle')); }
    var frac = f.range ? Math.max(0, Math.min(1, f.reading / f.range)) : 0;
    var np = pt(frac, R - 22);
    s.push(ln(C.x, C.y, np.x, np.y, '#d93025', 3));
    s.push(circle(np.x, np.y, 4.5, '#d93025'));
    s.push(circle(C.x, C.y, 7, '#1b2333'));
    s.push(txt(C.x, C.y + 36, unit, 16, '#1b2333', 'middle', 700));
    s.push(svgTail());
    return s.join('');
  }

  /* 电流表表盘：0~0.6 A 与 0~3 A 两个量程，共 30 小格 */
  function svgAmmeter(f) { return svgMeterDial(f, 'A', '电流表表盘', 0.6, 3); }

  /* 电压表表盘：0~3 V 与 0~15 V 两个量程，共 30 小格 */
  function svgVoltmeter(f) { return svgMeterDial(f, 'V', '电压表表盘', 3, 15); }

  function svgThermometer(f) {
    var W = 280, H = 330, s = [svgHead(W, H, '温度计')];
    var lo = (f.lo == null ? -10 : f.lo), hi = (f.hi == null ? 110 : f.hi);
    var y0 = 268, y1 = 40;
    function yy(t) { return y0 - (t - lo) * (y0 - y1) / (hi - lo); }
    s.push('<rect x="78" y="34" width="26" height="240" rx="10" fill="#fff" stroke="#6b7280" stroke-width="2"/>');
    s.push(circle(91, 288, 20, '#fff', '#6b7280', 2));
    var yr = yy(f.reading);
    s.push('<rect x="84" y="' + r1(yr) + '" width="14" height="' + r1(288 - yr) + '" fill="#d93025"/>');
    s.push(circle(91, 288, 15, '#d93025'));
    for (var t = lo; t <= hi; t++) {
      var major = (t % 10 === 0);
      s.push(ln(104, yy(t), 104 + (major ? 14 : 7), yy(t), '#1b2333', major ? 1.8 : 1));
      if (t % 20 === 0 || t === lo || t === hi) s.push(txt(126, yy(t) + 4, String(t), 10, '#1b2333', 'start'));
    }
    s.push(svgTail());
    return s.join('');
  }

  function svgSpring(f) {
    var W = 250, H = 330, s = [svgHead(W, H, '弹簧测力计')];
    var max = f.max || 5, div = f.div || 0.2, reading = f.reading || 1;
    var yTop = 70, yBot = 250;
    function yy(v) { return yTop + (v / max) * (yBot - yTop); }
    s.push(circle(120, 30, 11, 'none', '#6b7280', 2.6));
    s.push(ln(120, 41, 120, 52, '#6b7280', 2.4));
    s.push('<rect x="80" y="52" width="80" height="212" rx="9" fill="#fff" stroke="#6b7280" stroke-width="2.4"/>');
    var steps = Math.round(max / div);
    for (var k = 0; k <= steps; k++) {
      var v = k * div, major = (k % 5 === 0);
      s.push(ln(98, yy(v), 98 + (major ? 15 : 8), yy(v), '#1b2333', major ? 1.8 : 1));
      if (major) s.push(txt(94, yy(v) + 4, String(Math.round(v * 10) / 10), 10, '#1b2333', 'end'));
    }
    var yp = yy(reading);
    s.push(ln(96, yp, 154, yp, '#d93025', 2.6));
    s.push('<path d="M96 ' + r1(yp) + ' l-8 -5 l0 10 z" fill="#d93025"/>');
    s.push(ln(120, 264, 120, 286, '#6b7280', 2.6));
    s.push('<path d="M120 286 q0 16 16 16 q12 0 12 -10" fill="none" stroke="#6b7280" stroke-width="2.6"/>');
    s.push(svgTail());
    return s.join('');
  }

  /* ===== 第12周补图：分子、熔化曲线、导线对折（都走内联 SVG，零图片） ===== */
  function svgParticle(f) {
    var W = 360, H = 190, mode = (f && f.mode) || 'diffuse';
    var s = [svgHead(W, H, '分子示意图')];
    s.push('<rect x="16" y="24" width="' + (W - 32) + '" height="' + (H - 58) + '" rx="8" fill="#fff" stroke="#8aa2bd" stroke-width="1.5"/>');
    if (mode === 'diffuse') {
      var hot = !!f.hot, i, x, y;
      if (hot) {
        /* 题干是「冷水、热水各一杯」：图必须画两杯，否则图文对不上 */
        var cups = [
          { x0: 24, x1: 172, label: '冷水', color: '#6b7280', n: 10 },
          { x0: 188, x1: 336, label: '热水', color: '#0f9b8e', n: 16 }
        ];
        for (var ci = 0; ci < cups.length; ci++) {
          var cup = cups[ci];
          s.push('<rect x="' + cup.x0 + '" y="44" width="' + (cup.x1 - cup.x0) + '" height="102" rx="7" fill="#f8fbfd" stroke="#8aa2bd" stroke-width="1.2"/>');
          s.push(txt((cup.x0 + cup.x1) / 2, 36, cup.label, 12, '#1b2333', 'middle', 700));
          for (i = 0; i < cup.n; i++) {
            x = cup.x0 + 14 + (i % 5) * 24;
            y = 66 + Math.floor(i / 5) * 22;
            s.push(circle(x, y, 3.2, cup.color));
          }
        }
        s.push(txt(180, 172, '热水中红墨水扩散更快', 11, '#0f9b8e', 'middle'));
      } else {
        for (i = 0; i < 26; i++) {
          x = 34 + (i % 6) * 17 + (i % 3) * 3;
          y = 96 + Math.floor(i / 6) * 14;
          s.push(circle(x, y, 3.2, '#0f9b8e'));
        }
        for (i = 0; i < 14; i++) {
          x = 190 + (i % 7) * 20;
          y = 100 + Math.floor(i / 7) * 18;
          s.push(circle(x, y, 3.2, '#6b7280'));
        }
        s.push('<path d="M150 112 L214 112 M206 105 L214 112 L206 119" fill="none" stroke="#d93025" stroke-width="2.4"/>');
        s.push(txt(180, 40, '滴入红墨水后', 13, '#1b2333', 'middle', 700));
      }
    } else {
      var attract = mode === 'attract';
      s.push(circle(112, 105, 30, '#dbeafe', '#1b2333', 2));
      s.push(circle(248, 105, 30, '#dbeafe', '#1b2333', 2));
      if (attract) {
        s.push('<path d="M150 105 L210 105 M204 98 L210 105 L204 112" fill="none" stroke="#0f9b8e" stroke-width="2.6"/>');
        s.push(txt(180, 52, '分子间引力', 14, '#0f9b8e', 'middle', 700));
      } else {
        s.push('<path d="M152 105 L100 105 M108 98 L100 105 L108 112 M208 105 L260 105 M252 98 L260 105 L252 112" fill="none" stroke="#d93025" stroke-width="2.6"/>');
        s.push(txt(180, 52, '分子间斥力', 14, '#d93025', 'middle', 700));
      }
    }
    s.push(svgTail());
    return s.join('');
  }

  function svgPhaseGraph(f) {
    var W = 380, H = 250, s = [svgHead(W, H, '温度—时间图像')];
    var x0 = 46, y0 = 205, x1 = 360, y1 = 24;
    s.push('<path d="M' + x0 + ' ' + y0 + ' L' + x1 + ' ' + y0 + ' M' + x0 + ' ' + y0 + ' L' + x0 + ' ' + y1 + '" fill="none" stroke="#1b2333" stroke-width="2"/>');
    s.push(txt(x1 - 4, y0 + 18, '时间', 11, '#1b2333', 'end'));
    s.push(txt(x0 - 8, y1 - 4, 'T', 12, '#1b2333', 'end'));
    var flat = f && f.flat === false ? false : true;
    if (flat) {
      s.push('<path d="M52 190 L120 96 L204 96 L272 52 L340 52" fill="none" stroke="#0f9b8e" stroke-width="3"/>');
      s.push(txt(120, 86, 'B', 12, '#1b2333', 'middle', 700));
      s.push(txt(204, 86, 'C', 12, '#1b2333', 'middle', 700));
      s.push(txt(272, 42, 'D', 12, '#1b2333', 'middle', 700));
    } else {
      s.push('<path d="M52 190 L150 140 L250 84 L340 44" fill="none" stroke="#d93025" stroke-width="3"/>');
      s.push(txt(196, 74, '温度持续升高', 11, '#d93025', 'middle'));
    }
    s.push(svgTail());
    return s.join('');
  }

  /* I-U 图像：两条过原点的直线（R 越大越平），带网格与刻度，供「读点求 I / 求 R」。
     横轴 U 每 2 V 一格、纵轴 I 每 0.2 A 一格，图线与网格对齐，避免「只能靠斜率硬算」。 */
  function svgIUGraph(f) {
    var W = 380, H = 264, s = [svgHead(W, H, 'I-U 图像')];
    var x0 = 62, y0 = 212, x1 = 340, y1 = 40;
    var uMax = (f && f.uMax) || 10, iMax = (f && f.iMax) || 2;
    function X(u) { return x0 + (u / uMax) * (x1 - x0); }
    function Y(i) { return y0 - (i / iMax) * (y0 - y1); }
    var u, i;
    for (u = 2; u <= uMax + 1e-9; u += 2) {
      s.push('<path d="M' + r1(X(u)) + ' ' + y0 + ' L' + r1(X(u)) + ' ' + y1 + '" fill="none" stroke="#dfe6f0" stroke-width="1"/>');
      s.push(txt(X(u), y0 + 16, String(u), 10, '#6b7280', 'middle'));
    }
    for (i = 0.2; i <= iMax + 1e-9; i += 0.2) {
      s.push('<path d="M' + x0 + ' ' + r1(Y(i)) + ' L' + x1 + ' ' + r1(Y(i)) + '" fill="none" stroke="#dfe6f0" stroke-width="1"/>');
      s.push(txt(x0 - 8, Y(i) + 3.5, String(Math.round(i * 10) / 10), 9.5, '#6b7280', 'end'));
    }
    s.push('<path d="M' + x0 + ' ' + y0 + ' L' + (x1 + 10) + ' ' + y0 + ' M' + x0 + ' ' + y0 + ' L' + x0 + ' ' + (y1 - 10) + '" fill="none" stroke="#1b2333" stroke-width="2"/>');
    s.push(txt(x1 + 12, y0 + 16, 'U/V', 11, '#1b2333', 'start'));
    s.push(txt(x0 - 12, y1 - 12, 'I/A', 11, '#1b2333', 'end'));
    s.push(txt(x0 - 6, y0 + 16, 'O', 11, '#1b2333', 'end'));
    ((f && f.lines) || []).forEach(function (line) {
      var ue = Math.min(uMax, iMax * line.R), ie = ue / line.R;
      s.push('<path d="M' + x0 + ' ' + y0 + ' L' + r1(X(ue)) + ' ' + r1(Y(ie)) + '" fill="none" stroke="' + (line.color || '#0f9b8e') + '" stroke-width="2.6"/>');
      s.push(txt(X(ue) - 6, Y(ie) - 8, line.label, 12, line.color || '#0f9b8e', 'end', 700));
    });
    s.push(svgTail());
    return s.join('');
  }

  /* 传感器浓度—阻值关系图（2026-12-20）：题型标签写「读图取点」，必须真给曲线。
     只画题干给定的两个已知点和线性连线；目标浓度只在横轴给刻度，不画目标点、不写答案阻值。 */
  function svgSensorPoint(f) {
    var W = 380, H = 268, s = [svgHead(W, H, '传感器阻值—二氧化碳浓度关系图')];
    var c1 = f.c1, c2 = f.c2, cx = f.cx, v1 = f.v1, v2 = f.v2;
    var x0 = 62, y0 = 214, x1 = 344, y1 = 34;
    var cLo = Math.max(0, Math.min(c1, c2, cx) - 0.002), cHi = Math.max(c1, c2, cx) + 0.002;
    var vHi = Math.max(v1, v2) + 12;
    function X(c) { return x0 + (c - cLo) / (cHi - cLo) * (x1 - x0); }
    function Y(v) { return y0 - v / vHi * (y0 - y1); }
    var v, i, cs = [c1, cx, c2];
    for (v = 0; v <= vHi; v += 10) {
      s.push(ln(x0, Y(v), x1, Y(v), '#dfe6f0', 1));
      s.push(txt(x0 - 8, Y(v) + 3.5, String(v), 9.5, '#6b7280', 'end'));
    }
    for (i = 0; i < cs.length; i++) {
      s.push(ln(X(cs[i]), y1, X(cs[i]), y0, '#dfe6f0', 1, '3 3'));
      s.push(txt(X(cs[i]), y0 + 16, String(cs[i]), 9.5, '#6b7280', 'middle'));
    }
    s.push(ln(x0, y0, x1, y0, '#1b2333', 2));
    s.push(ln(x0, y0, x0, y1, '#1b2333', 2));
    s.push(txt(x1, y1 - 10, '浓度 / %', 10, '#1b2333', 'end'));
    s.push(txt(x0 - 8, y1 - 10, 'R / Ω', 10, '#1b2333', 'end'));
    /* 只连接两个已知点：目标浓度在两点之间，不外推到负阻值 */
    s.push('<path d="M' + r1(X(c1)) + ' ' + r1(Y(v1)) + ' L' + r1(X(c2)) + ' ' + r1(Y(v2)) +
           '" fill="none" stroke="#0f9b8e" stroke-width="2.6"/>');
    s.push(circle(X(c1), Y(v1), 4, '#d93025', '#ffffff', 1.5));
    s.push(circle(X(c2), Y(v2), 4, '#d93025', '#ffffff', 1.5));
    s.push(txt(X(c1) - 6, Y(v1) - 9, c1 + '% → ' + v1 + ' Ω', 10, '#1b2333', 'end'));
    s.push(txt(X(c2) + 6, Y(v2) + 15, c2 + '% → ' + v2 + ' Ω', 10, '#1b2333', 'start'));
    s.push(svgTail());
    return s.join('');
  }

  function svgWireFold() {
    var W = 380, H = 200, s = [svgHead(W, H, '合金导线对折')];
    s.push('<rect x="30" y="72" width="240" height="22" rx="5" fill="#d9b26a" stroke="#1b2333" stroke-width="1.6"/>');
    s.push(txt(150, 62, '原长 L、横截面积 S → R₁', 12, '#1b2333', 'middle'));
    s.push('<path d="M282 83 L318 83 M310 76 L318 83 L310 90" fill="none" stroke="#d93025" stroke-width="2.4"/>');
    s.push(txt(300, 66, '对折', 11, '#d93025', 'middle'));
    s.push('<rect x="330" y="72" width="28" height="22" rx="4" fill="#d9b26a" stroke="#1b2333" stroke-width="1.6"/>');
    s.push('<rect x="330" y="94" width="28" height="22" rx="4" fill="#d9b26a" stroke="#1b2333" stroke-width="1.6"/>');
    s.push(svgTail());
    return s.join('');
  }

  /* 11.27 电路小测卷面图：电阻箱 / 油量表 / 电位器 / 电阻概念图。
     试卷照片只用来核对拓扑与读数，页面里一律重画成内联 SVG（零图片）。 */
  function svgNavFig(f) {
    var W = 360, H = 240, s = [svgHead(W, H, '卷面题图')], kind = f.kind, i;
    if (kind === 'rbox') {
      /* 电阻箱（看图读数）：四个旋钮一行排开，每个旋钮外圈印 0–9、红针指向当前数字；
         图上不写「= 数字」，读数要从旋钮上看出来（2026-12-20 改为题设图，答题前显示）。 */
      W = 360; H = 208;
      s = [svgHead(W, H, '电阻箱')];
      var vals = f.vals || [0, 2, 2, 7], labels = ['×1000', '×100', '×10', '×1'];
      var cx0 = [54, 138, 222, 306], cy0 = 108;
      s.push('<rect x="10" y="14" width="340" height="180" rx="12" fill="#fff" stroke="#8aa2bd" stroke-width="2"/>');
      s.push(txt(180, 38, '电阻箱', 12, '#0f9b8e', 'middle', 600));
      for (i = 0; i < 4; i++) {
        var cx = cx0[i], cy = cy0, d, th;
        for (d = 0; d < 10; d++) {
          th = (-90 + d * 36) * Math.PI / 180;
          s.push(txt(cx + 30 * Math.cos(th), cy + 30 * Math.sin(th) + 3.2, String(d), 9, '#6b7280', 'middle'));
        }
        var a = (-90 + (vals[i] % 10) * 36) * Math.PI / 180;
        s.push(circle(cx, cy, 17, '#f8fbff', '#6b7280', 2));
        s.push(ln(cx, cy, cx + 20 * Math.cos(a), cy + 20 * Math.sin(a), '#d93025', 2.8));
        s.push(circle(cx, cy, 3.5, '#1b2333'));
        s.push(txt(cx, cy + 56, labels[i], 11.5, '#1b2333', 'middle', 600));
      }
    } else if (kind === 'fuel') {
      s.push('<path d="M28 92 L104 92 L96 182 L36 182 Z" fill="#e6f6f4" stroke="#6b7280" stroke-width="2"/>');
      s.push(ln(36, 132, 100, 132, '#4aa3df', 2));
      s.push(circle(92, 122, 8, '#fff', '#1b2333', 2));
      s.push(txt(66, 206, '浮标', 11, '#0f9b8e', 'middle'));
      s.push(ln(92, 122, 146, 76, '#1b2333', 2.6));
      s.push(circle(146, 76, 4, '#1b2333'));
      s.push(txt(148, 64, 'P', 12, '#d93025', 'start', 700));
      s.push('<rect x="164" y="60" width="58" height="20" rx="4" fill="#fff" stroke="#1b2333" stroke-width="2"/>');
      s.push(arrow(184, 44, 184, 58, '#d93025', 2));
      s.push(txt(193, 54, 'R′', 11, '#1b2333', 'start'));
      s.push('<rect x="146" y="104" width="56" height="20" rx="4" fill="#fff" stroke="#1b2333" stroke-width="2"/>');
      s.push(arrow(174, 88, 174, 102, '#d93025', 2));
      s.push(txt(208, 118, 'R', 11, '#1b2333', 'start'));
      s.push(circle(296, 116, 20, '#fff', '#1b2333', 2.4));
      s.push(txt(296, 121, 'A', 14, '#1b2333', 'middle', 700));
      s.push(txt(296, 88, '油量表', 11, '#0f9b8e', 'middle', 600));
      s.push(ln(202, 60, 296, 60)); s.push(ln(296, 60, 296, 96));
      s.push(ln(202, 114, 202, 60)); s.push(ln(174, 124, 174, 188));
      s.push(ln(174, 188, 296, 188)); s.push(ln(296, 188, 296, 136));
      s.push(ln(232, 188, 232, 176)); s.push(ln(252, 188, 252, 176));
      s.push(txt(242, 206, '电源', 10, '#6b7280', 'middle'));
    } else if (kind === 'pot') {
      var cx2 = 180, cy2 = 128, R = 82;
      s.push(circle(cx2, cy2, R, '#fff', '#6b7280', 2));
      for (i = 0; i <= 24; i++) {
        var a2 = (-30 - i * 10) * Math.PI / 180;
        s.push(circle(cx2 + R * Math.cos(a2), cy2 - R * Math.sin(a2), 2.2, '#8aa2bd'));
      }
      s.push(ln(cx2, cy2, cx2 + 66, cy2 - 26, '#d93025', 3));
      s.push(circle(cx2, cy2, 6, '#1b2333'));
      s.push(txt(cx2 + 78, cy2 - 34, 'D', 12, '#d93025', 'start', 700));
      s.push(txt(cx2 - 10, cy2 + 16, 'E', 12, '#d93025', 'end', 700));
      s.push(txt(96, 198, 'A', 12, '#1b2333', 'middle', 700));
      s.push(txt(180, 224, 'B', 12, '#1b2333', 'middle', 700));
      s.push(txt(264, 198, 'C', 12, '#1b2333', 'middle', 700));
      s.push(txt(180, 30, '旋钮（电位器）', 12, '#0f9b8e', 'middle', 600));
    } else if (kind === 'map') {
      function box(x, y, w, h, text, color) {
        s.push('<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + w + '" height="' + h + '" rx="6" fill="#fff" stroke="' + (color || '#8aa2bd') + '" stroke-width="1.8"/>');
        s.push(txt(x + w / 2, y + h / 2 + 4, text, 11, '#1b2333', 'middle'));
      }
      box(22, 26, 150, 40, '① 导体对电流的阻碍作用', '#0f9b8e');
      box(22, 88, 150, 40, '电阻', '#0f9b8e');
      box(22, 150, 150, 40, '电阻是导体本身性质', '#0f9b8e');
      box(210, 60, 128, 32, '② 单位', '#6b7280');
      box(210, 104, 128, 32, '③ 影响因素', '#6b7280');
      s.push(ln(172, 46, 210, 76, '#6b7280', 1.6));
      s.push(ln(172, 108, 210, 120, '#6b7280', 1.6));
      s.push(ln(172, 170, 210, 120, '#6b7280', 1.6));
      s.push(txt(274, 106, '欧姆（Ω）', 11, '#0f9b8e', 'middle', 600));
      s.push(txt(274, 150, '材料 · 长度 · 粗细', 10, '#0f9b8e', 'middle', 600));
    }
    s.push(svgTail());
    return s.join('');
  }

  /* ===== 欧姆定律卷补图（2026-12-12）：6 类新题的内联 SVG，零外部图片 =====
     统一工厂 svgOhm(f)，按 f.kind 分支。图只画题干给的拓扑/条件，不写答案。
     电压表并联、电流表串联、变阻器一上一下等图元在此重建（svgCircuit 里的图元是局部函数，取不出来）。 */
  function svgOhm(f) {
    var W = 440, H = 268, s = [svgHead(W, H, '卷面题图')], k = f.kind;
    function wire(x1, y1, x2, y2, col, wd) { s.push(ln(x1, y1, x2, y2, col || '#1b2333', wd || 2.4)); }
    function lamp(x, y, label) {
      s.push(circle(x, y, 13, '#fff', '#1b2333', 2.4));
      s.push(ln(x - 9, y - 9, x + 9, y + 9, '#1b2333', 2.2));
      s.push(ln(x - 9, y + 9, x + 9, y - 9, '#1b2333', 2.2));
      if (label) s.push(txt(x, y - 19, label, 12, '#1b2333', 'middle', 600));
    }
    function amm(x, y, label) {
      s.push(circle(x, y, 14, '#fff', '#1b2333', 2.4));
      s.push(txt(x, y + 5, 'A', 14, '#1b2333', 'middle', 700));
      if (label) s.push(txt(x, y - 22, label, 11, '#6b7280', 'middle', 600));
    }
    function volt(x, y, label) {
      s.push(circle(x, y, 14, '#fff', '#1b2333', 2.4));
      s.push(txt(x, y + 5, 'V', 14, '#1b2333', 'middle', 700));
      if (label) s.push(txt(x, y - 22, label, 11, '#6b7280', 'middle', 600));
    }
    function res(x, y, label) {
      s.push(ln(x - 26, y, x - 20, y, '#1b2333', 2.4));
      s.push('<rect x="' + r1(x - 20) + '" y="' + r1(y - 9) + '" width="40" height="18" rx="3" fill="#fff" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(ln(x + 20, y, x + 26, y, '#1b2333', 2.4));
      if (label) s.push(txt(x, y - 16, label, 11, '#1b2333', 'middle', 600));
    }
    function bat(x, y) {
      s.push(ln(x - 26, y, x - 13, y, '#1b2333', 2.4));
      s.push(ln(x - 13, y - 12, x - 13, y + 12, '#1b2333', 3));
      s.push(ln(x + 3, y - 6, x + 3, y + 6, '#1b2333', 6));
      s.push(ln(x + 3, y, x + 24, y, '#1b2333', 2.4));
    }
    function sw(x, y, label, closed) {
      s.push(ln(x - 20, y, x - 13, y, '#1b2333', 2.4));
      s.push(circle(x - 13, y, 3, '#1b2333'));
      s.push(circle(x + 13, y, 3, '#1b2333'));
      s.push(ln(x - 13, y, x + 13, closed ? y : y - 12, '#1b2333', 2.4));
      s.push(ln(x + 13, y, x + 20, y, '#1b2333', 2.4));
      if (label) s.push(txt(x, y - 22, label, 11, '#6b7280', 'middle', 600));
    }
    if (k === 'heatglass') {
      /* 卷3：闭合回路 电源—灯泡—玻璃段；酒精灯在玻璃正下方加热 */
      wire(30, 55, 400, 55); wire(400, 55, 400, 200); wire(30, 200, 400, 200); wire(30, 55, 30, 200);
      lamp(100, 55, 'L');
      bat(300, 200);
      s.push('<rect x="175" y="45" width="80" height="20" rx="3" fill="#fdf4e3" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(txt(215, 38, '玻璃', 11, '#1b2333', 'middle', 600));
      s.push('<path d="M203 175 q12 -20 24 0 q-12 11 -24 0 z" fill="#f59e0b"/>');
      s.push(ln(215, 178, 215, 200, '#8a5a2b', 2));
      s.push(txt(215, 230, '酒精灯加热玻璃', 11, '#d93025', 'middle', 600));
    } else if (k === 'meter3') {
      /* 卷4：①干路串、②并 L1、③串 L2 支路，标位置不标表种 */
      wire(40, 60, 360, 60); wire(360, 60, 360, 200); wire(360, 200, 40, 200); wire(40, 200, 40, 60);
      wire(130, 60, 130, 130); wire(270, 60, 270, 130); wire(130, 130, 270, 130); wire(200, 130, 200, 200);
      lamp(200, 60, 'L₁'); lamp(200, 130, 'L₂');
      bat(100, 200); sw(300, 200, 'S');
      /* 表位画空圈，只标序号，不写 A/V——否则剧透答案（与急救包 e12 同口径） */
      function slot(x, y, num) { s.push(circle(x, y, 14, '#fff', '#0f9b8e', 2)); s.push(txt(x, y + 5, num, 12, '#0f9b8e', 'middle', 700)); }
      slot(70, 200, '①'); slot(200, 95, '②'); slot(270, 100, '③');
      s.push(txt(200, 236, '①②③ 各是电流表还是电压表？', 11, '#0f9b8e', 'middle', 600));
    } else if (k === 'dynswitch') {
      /* 卷5：双开关 + 电压表并在 L1，两种开关状态 */
      wire(40, 60, 360, 60); wire(360, 60, 360, 200); wire(360, 200, 40, 200); wire(40, 200, 40, 60);
      lamp(150, 60, 'L₁'); lamp(280, 60, 'L₂'); bat(100, 200);
      wire(120, 60, 120, 110); wire(180, 60, 180, 110); wire(120, 110, 180, 110); volt(150, 110, 'V');
      sw(215, 60, 'S₁'); sw(330, 120, 'S₂');
      s.push(txt(200, 234, 'S₁、S₂ 断开/闭合的不同组合下电压表示数', 10.5, '#0f9b8e', 'middle'));
    } else if (k === 'dynslide') {
      /* 卷6：R 与滑动变阻器串联，V1 并 R、V2 并变阻器，A 串 */
      wire(40, 60, 360, 60); wire(360, 60, 360, 200); wire(360, 200, 40, 200); wire(40, 200, 40, 60);
      res(130, 60, 'R');
      s.push('<rect x="240" y="50" width="70" height="20" rx="3" fill="#fdf4e3" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(arrow(275, 34, 275, 48, '#d93025', 2));
      s.push(txt(275, 88, '滑片 P →', 10.5, '#d93025', 'middle'));
      bat(100, 200); amm(300, 200, 'A');
      wire(95, 60, 95, 105); wire(165, 60, 165, 105); wire(95, 105, 165, 105); volt(130, 105, 'V₁');
      wire(205, 60, 205, 140); wire(310, 60, 310, 140); wire(205, 140, 310, 140); volt(257, 140, 'V₂');
    } else if (k === 'gasalarm') {
      /* 闭合串联回路：电池—R—R₀(气敏)—回电池；电压表(报警器)并在 R₀ 两端 */
      wire(30, 55, 280, 55); wire(280, 55, 280, 200); wire(30, 200, 280, 200); wire(30, 55, 30, 200);
      res(110, 55, 'R=100Ω');
      s.push('<rect x="200" y="45" width="70" height="20" rx="3" fill="#fdf4e3" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(txt(235, 38, 'R₀ 气敏', 10.5, '#1b2333', 'middle'));
      bat(80, 200);
      wire(190, 55, 190, 110); wire(280, 55, 280, 110); wire(190, 110, 280, 110); volt(235, 110, '报警器 V');
      s.push(txt(200, 234, 'R₀ 随天然气浓度增大而增大', 10.5, '#0f9b8e', 'middle'));
    } else if (k === 'windforce') {
      /* 卷10：R0 与压敏 R 串联（闭合回路）+ 电压表并在 R 两端 + R-F 线性曲线 */
      wire(30, 55, 280, 55); wire(280, 55, 280, 200); wire(30, 200, 280, 200); wire(30, 55, 30, 200);
      res(110, 55, 'R₀');
      s.push('<rect x="200" y="45" width="70" height="20" rx="3" fill="#fdf4e3" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(txt(235, 38, '压敏 R', 10.5, '#1b2333', 'middle'));
      bat(80, 200);
      wire(190, 55, 190, 110); wire(280, 55, 280, 110); wire(190, 110, 280, 110); volt(235, 110, 'V');
      var gx0 = 320, gy0 = 205, gx1 = 392, gy1 = 60;
      s.push(ln(gx0, gy0, gx1 + 4, gy0, '#1b2333', 1.6)); s.push(ln(gx0, gy0, gx0, gy1 - 4, '#1b2333', 1.6));
      s.push(ln(gx0, gy1 + 4, gx1, gy0, '#0f9b8e', 2.4));
      s.push(txt(gx1 + 6, gy0 + 4, 'F', 10, '#1b2333', 'start'));
      s.push(txt(gx0 - 4, gy1 - 2, 'R', 10, '#1b2333', 'end'));
      s.push(txt(355, 232, '压敏电阻 R–F 曲线（随风力减小）', 10, '#0f9b8e', 'middle'));
    } else if (k === 'height') {
      /* 卷15：闭合串联回路 电池—R1—R2(变阻器)—A；V 并在 R2 两端 */
      wire(30, 55, 300, 55); wire(300, 55, 300, 200); wire(30, 200, 300, 200); wire(30, 55, 30, 200);
      res(100, 55, 'R₁');
      s.push('<rect x="185" y="45" width="75" height="20" rx="3" fill="#fdf4e3" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(txt(222, 38, 'R₂ 身高滑片', 10.5, '#1b2333', 'middle'));
      bat(75, 200); amm(255, 200, 'A');
      wire(175, 55, 175, 115); wire(270, 55, 270, 115); wire(175, 115, 270, 115); volt(222, 115, 'V');
      s.push(arrow(222, 30, 222, 45, '#d93025', 2));
      s.push(txt(200, 232, '身高↑ 滑片上移，R₂ 接入变化', 10.5, '#0f9b8e', 'middle'));
    } else if (k === 'dualrange') {
      /* 左：R₁/R₂ 并联，A₁ 测 R₁ 支路、A 测干路；右：两只表盘同一偏角 */
      wire(30, 55, 210, 55); wire(30, 120, 210, 120); wire(30, 190, 210, 190);
      wire(30, 55, 30, 190); wire(210, 55, 210, 190);
      res(120, 55, 'R₁'); res(120, 120, 'R₂');
      amm(170, 55, 'A₁'); amm(210, 155, 'A');
      bat(75, 190); sw(140, 190, 'S');
      var dial = function (cx, lab) {
        s.push(circle(cx, 100, 30, '#fff', '#1b2333', 2));
        s.push(ln(cx, 100, cx - 20, 75, '#d93025', 2.6));
        s.push(circle(cx, 100, 3, '#1b2333'));
        s.push(txt(cx, 140, lab, 10, '#1b2333', 'middle', 600));
      };
      dial(290, 'A₁ 0~0.6A'); dial(365, 'A 0~3A');
      s.push(txt(328, 40, '两表指针同一偏角', 10.5, '#0f9b8e', 'middle'));
      s.push(txt(150, 224, 'A₁ 在 R₁ 支路，A 在干路', 10, '#6b7280', 'middle'));
    } else if (k === 'lampwire' || k === 'circuitdraw') {
      /* 卷14：串联骨架（电池接进回路）+ 右侧一个电压表待并灯泡（红色虚线两待补端） */
      /* 串联回路闭合：左轨→顶边(A→变阻器→S)→右轨→底边(电池)→左轨；灯泡串在右轨 */
      wire(30, 60, 370, 60); wire(370, 60, 370, 155); wire(370, 181, 370, 230);
      wire(30, 230, 370, 230); wire(30, 60, 30, 230);
      amm(95, 60, 'A');
      s.push('<rect x="150" y="50" width="72" height="20" rx="3" fill="#fdf4e3" stroke="#1b2333" stroke-width="2.2"/>');
      s.push(txt(186, 42, '滑动变阻器（接线柱待定）', 10, '#1b2333', 'middle'));
      sw(300, 60, 'S');
      bat(120, 230);
      lamp(370, 168, 'L');  /* 灯泡串在右轨 */
      /* 电压表待并灯泡：画在左侧，两条红色虚线指向灯泡两端，不真正连通 */
      volt(230, 150, 'V 待并');
      s.push('<path d="M244 150 H330 V155 M244 165 H330 V180" fill="none" stroke="#d93025" stroke-width="2" stroke-dasharray="5 4"/>');
      if (k === 'lampwire') {
        s.push(txt(250, 250, '电压表待并灯泡；变阻器接 A/B 下接线柱待定', 10, '#d93025', 'middle'));
      } else {
        s.push(txt(250, 250, '电流表串、电压表并、变阻器串', 10, '#0f9b8e', 'middle'));
      }
    }
    s.push(svgTail());
    return s.join('');
  }

  function svgFor(q) {
    var f = q && q.fig;
    if (!f) return '';
    var body = '';
    if (f.type === 'ohm') body = svgOhm(f);
    else if (f.type === 'particle') body = svgParticle(f);
    else if (f.type === 'phasegraph') body = svgPhaseGraph(f);
    else if (f.type === 'wirefold') body = svgWireFold();
    else if (f.type === 'iugraph') body = svgIUGraph(f);
    else if (f.type === 'sensorpoint') body = svgSensorPoint(f);
    else if (f.type === 'tension') body = svgTension(f);
    else if (f.type === 'circuit') body = svgCircuit(f);
    else if (f.type === 'battery') body = svgBattery(f);
    else if (f.type === 'wiretable') body = svgWireTable(f);
    else if (f.type === 'stroke') body = svgStroke(f);
    else if (f.type === 'pulley') body = svgPulley(f);
    else if (f.type === 'lever') body = svgLever(f);
    else if (f.type === 'armbase') body = svgArmBase(f);
    else if (f.type === 'armanswer') body = svgArmAnswer(f);
    else if (f.type === 'charge') body = svgCharge(f);
    else if (f.type === 'ammeter') body = svgAmmeter(f);
    else if (f.type === 'voltmeter') body = svgVoltmeter(f);
    else if (f.type === 'thermometer') body = svgThermometer(f);
    else if (f.type === 'spring') body = svgSpring(f);
    else if (f.type === 'nav') body = svgNavFig(f);
    return body;
  }

  /* ================= 认模型（11 类，全部 choice；含电压表使用） ================= */
  function genModelTension(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var F = ri(r, 2, 6);
      return {
        id: 'model.tension', kind: 'tension', title: '测力计示数（两端拉）',
        prompt: '弹簧测力计的两端各用 ' + F + ' N 的力沿相反方向拉，测力计静止。它的示数是（　）',
        fields: [choiceField(r, F + ' N', [(F * 2) + ' N', '0 N', (F / 2) + ' N'])],
        tip: '测力计示数 = 作用在挂钩上的拉力，不是两端拉力之和。',
        explain: ['测力计显示的是作用在挂钩上的拉力 ' + F + ' N，另一端只是把它拉住。', '所以示数是 ' + F + ' N，不是 ' + (F * 2) + ' N。'],
        fig: { type: 'tension', mode: 'two', F: F }, figBefore: true,
        kp: ['弹簧测力计', '力的测量']
      };
    }
    if (v === 1) {
      var G = ri(r, 2, 8);
      return {
        id: 'model.tension', kind: 'tension', title: '定滑轮上测力计示数',
        prompt: '如图，物体重 ' + G + ' N，跨过定滑轮的绳一端与它相连，另一端接弹簧测力计竖直向下拉，物体静止。测力计的示数是（　）',
        fields: [choiceField(r, G + ' N', [(G * 2) + ' N', '0 N', Math.round(G / 2 * 10) / 10 + ' N'])],
        tip: '定滑轮只改变力的方向，不省力；同一根绳上张力处处相等。',
        explain: ['物体静止，绳的拉力等于物体重力 ' + G + ' N。', '同一根绳上张力处处相等，所以测力计示数也是 ' + G + ' N。'],
        fig: { type: 'tension', mode: 'pulley', G: G }, figBefore: true,
        kp: ['弹簧测力计', '定滑轮']
      };
    }
    var G2 = ri(r, 2, 8);
    return {
      id: 'model.tension', kind: 'tension', title: '绳中测力计示数',
      prompt: '如图，弹簧测力计串在一根绳中，绳的一端挂着 ' + G2 + ' N 的物体，另一端固定在天花板上，整个装置静止。测力计的示数是（　）',
      fields: [choiceField(r, G2 + ' N', ['0 N', (G2 * 2) + ' N', Math.round(G2 / 2 * 10) / 10 + ' N'])],
      tip: '同一根绳、静止：绳上各处张力都等于物体重力。',
      explain: ['物体静止，绳对物体的拉力等于重力 ' + G2 + ' N。', '同一根绳上张力处处相等，所以测力计示数 = ' + G2 + ' N。'],
      fig: { type: 'tension', mode: 'string', G: G2 }, figBefore: true,
      kp: ['弹簧测力计', '绳的张力']
    };
  }

  function genModelLed(r) {
    var v = ri(r, 0, 1);
    if (v === 0) {
      return {
        id: 'model.led', kind: 'led', title: 'LED 极性',
        prompt: 'LED（发光二极管）的符号如图，A 端是长脚（阳极），B 端是短脚（阴极）。要使 LED 发光，电源的正极应接（　）',
        fields: [choiceField(r, 'A 端（长脚）', ['B 端（短脚）', 'A 端或 B 端都可以', '接哪一端都不发光'])],
        tip: '二极管单向导电：电流只能从长脚（阳极）流入、短脚流出。',
        explain: ['LED 具有单向导电性，电流从长脚（阳极）流入、短脚（阴极）流出时才能发光。', '所以电源正极接 A 端（长脚），负极经开关接 B 端。'],
        fig: { type: 'circuit', kind: 'led-symbol' }, figBefore: true,
        kp: ['二极管', '电流方向']
      };
    }
    return {
      id: 'model.led', kind: 'led', title: 'LED 是否发光',
      prompt: '如图，LED 的 A 端（长脚）接电源正极，B 端（短脚）经开关接电源负极。闭合开关后，LED（　）',
      fields: [choiceField(r, '发光', ['不发光', '先亮后灭', '可能发光，也可能不发光'])],
      tip: '长脚接正极 → 正向导通 → 发光。',
      explain: ['电流从电源正极出发，经 LED 的 A 端（长脚、阳极）流入、B 端流出，是正向连接。', '二极管正向导通，所以 LED 发光。'],
      fig: { type: 'circuit', kind: 'led' }, figBefore: true,
      kp: ['二极管', '电流方向']
    };
  }

  function genModelCharge(r) {
    var v = ri(r, 0, 1);
    if (v === 0) {
      return {
        id: 'model.charge', kind: 'charge', title: '接触后带电',
        prompt: '用毛皮摩擦过的橡胶棒（带负电）去接触悬挂的轻质小球，小球被弹开。小球被弹开的原因是（　）',
        fields: [choiceField(r, '接触后小球带上了与橡胶棒同种的负电荷，同种电荷相互排斥', ['异种电荷相互吸引', '小球本来带正电', '橡胶棒把小球推开了'])],
        tip: '带电体接触不带电的轻小物体 → 电荷转移 → 两者带同种电荷 → 排斥。',
        explain: ['橡胶棒带负电，接触小球时把部分负电荷转移给小球。', '小球与橡胶棒带同种电荷，同种电荷相互排斥，所以小球被弹开。'],
        fig: { type: 'charge', mode: 'touch' }, figBefore: true,
        kp: ['电荷', '接触带电']
      };
    }
    return {
      id: 'model.charge', kind: 'charge', title: '吸引的两种情况',
      prompt: '两个用细线悬挂的轻质小球靠近时相互吸引。下列判断正确的是（　）',
      fields: [choiceField(r, '两球可能带异种电荷，也可能只有一个带电', ['两球一定带同种电荷', '两球一定带异种电荷', '两球一定都不带电'])],
      tip: '「吸引」有两种可能：带异种电荷，或一个带电一个不带电；「排斥」才一定带同种电荷。',
      explain: ['同种电荷相互排斥，异种电荷相互吸引；带电体还能吸引不带电的轻小物体。', '所以相互吸引可能带异种电荷，也可能只有一个球带电。'],
      fig: { type: 'charge', mode: 'attract' }, figBefore: true,
      kp: ['电荷', '相互作用']
    };
  }

  function genModelStroke(r) {
    var S = pick(r, [
      { key: 'intake', name: '吸气冲程', fact: '进气门打开、排气门关闭，活塞向下运动，吸入空气和汽油的混合气体。', energy: 2 },
      { key: 'compress', name: '压缩冲程', fact: '两个气门都关闭，活塞向上运动，压缩气体做功，机械能转化为内能。', energy: 0 },
      { key: 'power', name: '做功冲程', fact: '两个气门都关闭，火花塞点火，高温高压燃气推动活塞向下运动，内能转化为机械能。', energy: 1 },
      { key: 'exhaust', name: '排气冲程', fact: '进气门关闭、排气门打开，活塞向上运动，把废气排出气缸。', energy: 2 }
    ]);
    var v = ri(r, 0, 1);
    if (v === 0) {
      return {
        id: 'model.stroke', kind: 'stroke', title: '认冲程',
        prompt: '如图是四冲程汽油机的某一个冲程，它是（　）',
        fields: [choiceField(r, S.name, ['吸气冲程', '压缩冲程', '做功冲程', '排气冲程'])],
        tip: '看两个气门的开闭和活塞运动方向：进气门开=吸气，排气门开=排气，都关闭看活塞向上（压缩）还是向下（做功）。',
        explain: [S.fact],
        fig: { type: 'stroke', stroke: S.key }, figBefore: true,
        kp: ['四冲程', '内燃机']
      };
    }
    var en = ['机械能转化为内能', '内能转化为机械能', '没有明显的能量转化', '化学能转化为内能'][S.energy];
    return {
      id: 'model.stroke', kind: 'stroke', title: '冲程的能量转化',
      prompt: '如图是四冲程汽油机的「' + S.name + '」。这个冲程中主要的能量转化是（　）',
      fields: [choiceField(r, en, ['机械能转化为内能', '内能转化为机械能', '没有明显的能量转化', '化学能转化为内能'])],
      tip: '压缩冲程：机械能 → 内能；做功冲程：内能 → 机械能。',
      explain: [S.fact],
      fig: { type: 'stroke', stroke: S.key }, figBefore: true,
      kp: ['四冲程', '能量转化']
    };
  }

  function genModelCircuit(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      return {
        id: 'model.circuit', kind: 'circuit', title: '串并联判断',
        prompt: '如图电路，闭合开关 S 后两灯都发光。它们的连接方式是（　）',
        fields: [choiceField(r, '并联', ['串联', '无法判断'])],
        tip: '并联：电流从正极出发后分成几条支路；串联：只有一条路径。',
        explain: ['电流从电源正极出发后，在左侧分成两条支路，分别经过 L₁、L₂，再在右侧汇合回到负极。', '所以两灯是并联。'],
        fig: { type: 'circuit', kind: 'parallel' }, figBefore: true,
        kp: ['电路', '串并联']
      };
    }
    if (v === 1) {
      return {
        id: 'model.circuit', kind: 'circuit', title: '电流表测哪条支路',
        prompt: '如图电路，闭合开关后，电流表 A₁ 测的是（　）',
        fields: [choiceField(r, '通过 L₁ 的电流', ['通过 L₂ 的电流', '干路电流', '电源两端的电压'])],
        tip: '电流表与被测用电器串联：串在支路里就测该支路电流，串在干路就测总电流。',
        explain: ['A₁ 在 L₁ 所在的支路里，与 L₁ 串联，所以测通过 L₁ 的电流。', 'A₂ 在干路上，测的是干路总电流。'],
        fig: { type: 'circuit', kind: 'parallel' }, figBefore: true,
        kp: ['电路', '电流表']
      };
    }
    return {
      id: 'model.circuit', kind: 'circuit', title: '并联支路故障',
      prompt: '如图电路，两灯并联，A₂ 接在干路上。闭合开关后两灯都发光。若 L₁ 的灯丝烧断，则（　）',
      fields: [choiceField(r, 'L₂ 仍发光，A₂ 示数变小', ['L₂ 也熄灭，A₂ 示数为 0', 'L₂ 变得更亮，A₂ 示数变大', 'L₂ 仍发光，A₂ 示数不变'])],
      tip: '并联各支路互不影响；干路电流等于各支路电流之和。',
      explain: ['并联电路中各支路互不影响，L₁ 断路后 L₂ 仍能发光。', '少了一条支路，干路电流变小，所以 A₂ 示数变小。'],
      fig: { type: 'circuit', kind: 'parallel' }, figBefore: true,
      kp: ['电路', '并联', '故障']
    };
  }


  /* ---------- 电压表 / 电流表的使用（第11周：电压、电阻与电路连接） ---------- */
  function genModelMeter(r) {
    var v = ri(r, 0, 4);
    if (v === 0) {
      return {
        id: 'model.meter', kind: 'meter', title: '电压表测的是哪段电压',
        prompt: '如图电路，两灯串联，电压表 V 并联在 L₁ 两端。闭合开关后，电压表测的是（　）',
        fields: [choiceField(r, 'L₁ 两端的电压', ['L₂ 两端的电压', '电源两端的电压', '通过 L₁ 的电流'])],
        tip: '电压表并联在谁两端，就测谁的电压。',
        explain: ['电压表的两个接线柱分别接在 L₁ 的两端，所以测的是 L₁ 两端的电压。', '串联时总电压等于各部分电压之和，要测总电压就得并联在电源两端；测 L₂ 就并联在 L₂ 两端。'],
        fig: { type: 'circuit', kind: 'connect-voltmeterSL1' }, figBefore: true,
        kp: ['电压表', '电压']
      };
    }
    if (v === 1) {
      return {
        id: 'model.meter', kind: 'meter', title: '电压表的使用规则',
        prompt: '关于电压表的使用，下列说法正确的是（　）',
        fields: [choiceField(r, '电压表要并联在被测用电器两端，电流从「+」接线柱流入', ['电压表要串联在被测电路中', '电压表不用看量程，接上就行', '电压表的「−」接线柱要接靠近电源正极的一端'])],
        tip: '电压表并联、电流表串联；都要「+」进「−」出，先看量程。',
        explain: ['电压表要并联在被测用电器两端。', '接线时电流从「+」接线柱流入、从「−」接线柱流出；量程要按被测电压选，指针偏转太小读数不准。'],
        kp: ['电压表', '使用规则']
      };
    }
    if (v === 3) {
      return {
        id: 'model.meter', kind: 'meter', title: '电压表串进电路的后果',
        prompt: '某同学把电压表和灯泡、电流表一起串联接入电路（电压表没有并联在灯泡两端）。闭合开关后会出现（　）',
        fields: [choiceField(r, '电压表指针明显偏转，灯泡不亮、电流表几乎不动',
          ['灯泡正常发光，电流表读数正常', '灯泡不亮，电压表也没有示数', '电流表指针打满，灯泡格外亮'])],
        tip: '电压表内阻极大，串进电路等于把电路断开：电流极小，但电压表两端分到接近电源电压。',
        explain: ['电压表内阻很大，串联进电路后总电阻极大，电流极小。',
                  '所以灯泡不亮、电流表几乎不偏转；而电压表两端电压接近电源电压，指针明显偏转。',
                  '结论：电流表串联、电压表并联，接错位置电路就不能正常工作。'],
        kp: ['电压表', '使用规则']
      };
    }
    if (v === 4) {
      return {
        id: 'model.meter', kind: 'meter', title: '哪个位置填电流表',
        prompt: '电路要能正常工作：甲表并联在灯泡两端、乙表串联在干路上。甲、乙分别应填（　）',
        fields: [choiceField(r, '甲填电压表，乙填电流表',
          ['甲填电流表，乙填电压表', '甲、乙都填电压表', '甲、乙都填电流表'])],
        tip: '位置定表种：串联位置是电流表，并联位置是电压表；填反会短路或断路。',
        explain: ['乙表串在干路上，必须让电流通过，所以是电流表（内阻很小）。',
                  '甲表并联在灯泡两端，测量它两端的电压，所以是电压表（内阻很大）。',
                  '若把甲填成电流表，等于用导线把灯泡短路；把乙填成电压表，干路就被「断开」了。'],
        kp: ['电流表', '电压表', '电表位置']
      };
    }
    return {
      id: 'model.meter', kind: 'meter', title: '电压表量程选择',
      prompt: '用电压表测一节干电池的电压（约 1.5 V），应选用的量程是（　）',
      fields: [choiceField(r, '0~3 V 量程', ['0~15 V 量程', '两个量程都行，读数一样准', '必须用 0~15 V 量程，否则会烧表'])],
      tip: '量程要选得比被测值大、又尽量接近：1.5 V 用 0~3 V。',
      explain: ['被测电压约 1.5 V，选 0~3 V 量程指针能偏转到一半左右，读数更准。', '选 0~15 V 时指针只偏一小格，误差大。'],
      kp: ['电压表', '量程']
    };
  }

  /* ---------- 电学基础（第11周周练考点：电压 / 电阻 / 导体绝缘体 / 串并联） ---------- */
  function genModelVoltage(r) {
    var v = ri(r, 0, 3);
    if (v === 0) {
      var n = ri(r, 2, 4), U = 1.5 * n;
      return {
        id: 'model.voltage', kind: 'voltage', title: '干电池组电压',
        prompt: '如图，由 ' + n + ' 节干电池串联组成的电源，电压是（　）',
        fields: [choiceField(r, fmtNum(U) + ' V', ['1.5 V', (2 * n) + ' V', (3 * n) + ' V'])],
        tip: '一节干电池 1.5 V，n 节串联就是 1.5n V；并联不升压。',
        explain: ['一节干电池的电压是 1.5 V。', n + ' 节串联，电压相加：1.5 × ' + n + ' = ' + fmtNum(U) + ' V。'],
        fig: { type: 'battery', n: n }, figBefore: true,
        kp: ['电压', '电池组']
      };
    }
    if (v === 1) {
      return {
        id: 'model.voltage', kind: 'voltage', title: '电压与电流的条件',
        prompt: '关于电压，下列说法正确的是（　）',
        fields: [choiceField(r, '电压是形成电流的条件之一，还要电路闭合', ['有电压就一定有电流', '电压就是电的压力', '有电源就一定有电流'])],
        tip: '有电压不一定有电流；电路闭合才有电流。',
        explain: ['电压是使自由电荷定向移动、形成电流的原因。', '形成持续电流要两个条件：有电压 + 电路闭合。'],
        kp: ['电压', '电流条件']
      };
    }
    if (v === 3) {
      return {
        id: 'model.voltage', kind: 'voltage', title: '电流是怎么形成的',
        prompt: '关于电流的形成，下列说法正确的是（　）',
        fields: [choiceField(r, '电荷的定向移动形成电流',
          ['电荷的无规则运动形成电流', '只要导体中有电荷，电路中就有电流', '电流是电荷凭空产生的'])],
        tip: '关键词四个字：定向移动；平时那种无规则热运动不算。',
        explain: ['电流是电荷的定向移动形成的。',
                  '导体里的自由电荷平时做无规则热运动，不会形成电流；加上电压后才定向移动。',
                  '要得到持续电流，还要电路闭合。'],
        kp: ['电流的形成', '定向移动']
      };
    }
    return {
      id: 'model.voltage', kind: 'voltage', title: '常见电压值',
      prompt: '一节铅蓄电池的电压是（　）',
      fields: [choiceField(r, '2 V', ['1.5 V', '3 V', '36 V'])],
      tip: '干电池 1.5 V、铅蓄电池 2 V、家庭电路 220 V、人体安全电压不高于 36 V。',
      explain: ['一节铅蓄电池的电压是 2 V。', '别和干电池的 1.5 V 混。'],
      kp: ['电压', '常见电压']
    };
  }

  function genModelResistance(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var mats = ['锰铜丝', '镍铬合金丝', '铜丝'];
      var mA = pick(r, mats);
      var mB = pick(r, mats.filter(function (x) { return x !== mA; }));
      var lens = [0.5, 1.0, 1.5];
      var lA = pick(r, lens);
      var lC = pick(r, lens.filter(function (x) { return x !== lA; }));
      var areas = [0.2, 0.4, 0.6];
      var sA = pick(r, areas);
      var sD = pick(r, areas.filter(function (x) { return x !== sA; }));
      var wires = shuffled(r, [
        { role: 'A', mat: mA, len: lA, area: sA },
        { role: 'B', mat: mB, len: lA, area: sA },
        { role: 'C', mat: mA, len: lC, area: sA },
        { role: 'D', mat: mA, len: lA, area: sD }
      ]);
      var lab = {};
      for (var i = 0; i < wires.length; i++) { wires[i].no = '①②③④'.charAt(i); lab[wires[i].role] = wires[i].no; }
      var right = lab.A + '和' + lab.B;
      return {
        id: 'model.resistance', kind: 'resistance', title: '控制变量选金属丝',
        prompt: '四根金属丝的规格如下表。要探究电阻的大小是否跟导体的材料有关，应选择（　）',
        fields: [choiceField(r, right, [lab.A + '和' + lab.C, lab.A + '和' + lab.D, lab.B + '和' + lab.C])],
        tip: '只让材料不同：长度、横截面积都必须相同。',
        explain: [
          '要探究材料的影响，只能让材料不同，长度和横截面积都要相同。',
          right + ' 的长度和横截面积都相同，只有材料不同，所以选它。',
          lab.A + '和' + lab.C + ' 只差长度，研究的是长度；' + lab.A + '和' + lab.D + ' 只差横截面积，研究的是横截面积；' + lab.B + '和' + lab.C + ' 有两个因素不同，不能确定是哪个因素。'
        ],
        fig: {
          type: 'wiretable', rows: wires.map(function (w) {
            return { no: w.no, mat: w.mat, len: w.len, area: w.area };
          })
        },
        figBefore: true,
        kp: ['电阻', '控制变量']
      };
    }
    if (v === 1) {
      return {
        id: 'model.resistance', kind: 'resistance', title: '电阻与哪个因素无关',
        prompt: '导体的电阻大小与下列哪个因素无关？（　）',
        fields: [choiceField(r, '导体两端的电压', ['导体的材料', '导体的长度', '导体的横截面积'])],
        tip: '电阻由导体本身决定：材料、长度、横截面积、温度；与 U、I 无关。',
        explain: ['电阻是导体本身的性质。', '它由材料、长度、横截面积和温度决定，与两端电压、通过的电流无关。'],
        kp: ['电阻', '决定因素']
      };
    }
    return {
      id: 'model.resistance', kind: 'resistance', title: 'R = U/I 的含义',
      prompt: '关于公式 R = U/I，下列说法正确的是（　）',
      fields: [choiceField(r, '电阻由导体本身决定，与 U、I 无关', ['电阻跟导体两端电压成正比', '电阻跟通过导体的电流成反比', '导体两端电压为零时，电阻也为零'])],
      tip: 'R = U/I 是测量式；电阻不随 U、I 变。',
      explain: ['R = U/I 只说明可以用电压和电流的比值算电阻。', '电阻是导体本身的性质，U = 0 时电阻仍然存在。'],
      kp: ['电阻', 'R=U/I']
    };
  }

  function genModelConductor(r) {
    var v = ri(r, 0, 2);
    var conds = ['铅笔芯', '铜丝', '钢尺', '铁钉', '盐水'];
    var ins = ['橡皮', '塑料尺', '油', '玻璃', '陶瓷', '干木棒'];
    if (v === 0) {
      var c0 = pick(r, conds);
      var bad0 = shuffled(r, ins).slice(0, 3);
      return {
        id: 'model.conductor', kind: 'conductor', title: '接什么灯会亮',
        prompt: '如图，在金属夹 A、B 间接入下列物品，能使小灯泡发光的是（　）',
        fields: [choiceField(r, c0, bad0)],
        tip: '接导体灯亮，接绝缘体灯不亮。',
        explain: [c0 + ' 是导体，接进电路后电路闭合，小灯泡发光。', bad0.join('、') + ' 都是绝缘体，接进去电路断开，灯不亮。'],
        fig: { type: 'circuit', kind: 'clip-gap' }, figBefore: true,
        kp: ['导体', '绝缘体']
      };
    }
    if (v === 1) {
      return {
        id: 'model.conductor', kind: 'conductor', title: '绝缘体为什么不导电',
        prompt: '绝缘体不容易导电，原因是（　）',
        fields: [choiceField(r, '绝缘体内部的电荷不能自由移动', ['绝缘体内部没有电荷', '绝缘体内部没有电子', '绝缘体两端没有电压'])],
        tip: '绝缘体里也有电荷，只是不能自由移动。',
        explain: ['导体容易导电，是因为内部有大量可以自由移动的电荷。', '绝缘体内部电荷被束缚，不能自由移动，所以不容易导电。'],
        kp: ['导体', '绝缘体']
      };
    }
    var c1 = pick(r, ins);
    var bad1 = shuffled(r, conds).slice(0, 3);
    return {
      id: 'model.conductor', kind: 'conductor', title: '哪个是绝缘体',
      prompt: '下列物品中，属于绝缘体的是（　）',
      fields: [choiceField(r, c1, bad1)],
      tip: '导体：铅笔芯、金属、人体、大地、盐水；绝缘体：橡皮、塑料、油、玻璃、陶瓷。',
      explain: [c1 + ' 不容易导电，是绝缘体。', bad1.join('、') + ' 都是导体。'],
      kp: ['导体', '绝缘体']
    };
  }

  function genModelConnection(r) {
    var v = ri(r, 0, 3);
    if (v === 0) {
      var isSeries = r() < 0.5;
      var right = isSeries ? '串联' : '并联';
      return {
        id: 'model.connection', kind: 'connection', title: '串并联识别',
        prompt: '如图电路，闭合开关 S 后两灯都发光。它们的连接方式是（　）',
        fields: [choiceField(r, right, [isSeries ? '并联' : '串联', '短路', '无法判断'])],
        tip: '一条路 = 串联；有分支、有汇合 = 并联。',
        explain: [isSeries ? '电流从电源正极出发只有一条路，依次经过 L₁、L₂，所以是串联。' : '电流从电源正极出发后分成两条支路，分别经过 L₁、L₂，再汇合回负极，所以是并联。'],
        fig: { type: 'circuit', kind: isSeries ? 'series' : 'parallel-plain' }, figBefore: true,
        kp: ['电路', '串并联']
      };
    }
    if (v === 1) {
      return {
        id: 'model.connection', kind: 'connection', title: '并联支路互不影响',
        prompt: '如图，两灯并联。若 L₁ 的灯丝烧断，则（　）',
        fields: [choiceField(r, 'L₂ 仍发光', ['L₂ 也熄灭', 'L₂ 变得更亮', '电源被短路'])],
        tip: '并联各支路互不影响，一条支路断了，另一条照常工作。',
        explain: ['并联电路中，L₁、L₂ 各在一条支路，互不影响。', 'L₁ 断路后，L₂ 所在支路仍是通路，所以 L₂ 仍发光。'],
        fig: { type: 'circuit', kind: 'parallel-plain' }, figBefore: true,
        kp: ['电路', '并联', '故障']
      };
    }
    if (v === 2) {
      var device = pick(r, ['电铃', '发声器']);
      return {
        id: 'model.connection', kind: 'connection', title: '开关并联把元件短路',
        prompt: '电路里' + device + '与小灯泡 L 并联在电源两端，但开关 S 与' + device + '并联（不是串在它的支路上）。闭合 S 后（　）',
        fields: [choiceField(r, '灯 L 亮，' + device + '不工作（被短路）',
          ['灯 L 不亮，' + device + '工作', '灯 L 和' + device + '都工作', '电源被短路，两样都坏'])],
        tip: '开关与用电器并联 ≠ 控制它：闭合后电流走开关这条「零电阻通道」，把用电器短路。',
        explain: ['开关 S 与' + device + '并联，相当于给它并了一条电阻几乎为 0 的导线。',
                  '闭合 S 后电流从这条导线绕过' + device + '，' + device + '里没有电流，所以不工作。',
                  '灯 L 仍在自己的支路上，所以照常发光。'],
        kp: ['电路', '开关', '短路']
      };
    }
    return {
      id: 'model.connection', kind: 'connection', title: '串联一断全断',
      prompt: '如图，两灯串联。若 L₁ 的灯丝烧断，则（　）',
      fields: [choiceField(r, 'L₂ 也熄灭', ['L₂ 仍发光', 'L₂ 变得更亮', 'L₂ 亮度不变'])],
      tip: '串联只有一条路，任何一处断开，整个电路都没有电流。',
      explain: ['串联电路只有一条电流路径。', 'L₁ 灯丝烧断后电路断开，L₂ 也没有电流，所以两灯都熄灭。'],
      fig: { type: 'circuit', kind: 'series' }, figBefore: true,
      kp: ['电路', '串联', '故障']
    };
  }

  function genModelPulley(r) {
    var v = ri(r, 0, 1);
    if (v === 0) {
      var n = pick(r, [2, 3]);
      return {
        id: 'model.pulley', kind: 'pulley', title: '数绳子的段数',
        prompt: '如图，用滑轮组匀速提升重物 G（不计摩擦、绳重和动滑轮重）。承担物重的绳子有 n 段，则 n =（　）',
        fields: [choiceField(r, String(n), ['1', '2', '3', '4'])],
        tip: '数 n：与动滑轮相连、向上拉着动滑轮的绳子有几段，n 就是几。',
        explain: ['与动滑轮相连、向上拉它的绳子共有 ' + n + ' 段，所以 n = ' + n + '。', '此时拉力 F = G/n，绳端移动距离 s = nh。'],
        fig: { type: 'pulley', n: n }, figBefore: true,
        kp: ['滑轮组', 'n 段绳']
      };
    }
    return {
      id: 'model.pulley', kind: 'pulley', title: '力臂是哪个',
      prompt: '如图，杠杆在力 F 的作用下绕支点 O 转动。F 的力臂是（　）',
      fields: [choiceField(r, '从支点 O 到 F 作用线的垂线段', ['从支点 O 到 F 作用点的线段', '沿力 F 方向画的一段线段', '从支点 O 到杠杆另一端的线段'])],
      tip: '力臂 = 支点到力的作用线的垂线段，不是支点到作用点的连线。',
      explain: ['把 F 的作用线延长，从 O 向这条作用线作垂线，垂足到 O 的距离才是力臂。', 'O 到作用点 B 的连线只是作用点到支点的距离，不是力臂。'],
      fig: { type: 'lever', mode: 'model', rodDeg: 22, fDeg: 118 }, figBefore: true,
      kp: ['杠杆', '力臂']
    };
  }

  /* ================= 认量（10 类：选公式 → 指认量 → 结果；含串联电流/并联电压） ================= */
  function genAmountHeat(r) {
    var mWater = pick(r, [2, 3, 4, 5]);
    var mPot = pick(r, [1, 2, 3]);
    var t0 = 20, t1 = pick(r, [60, 70, 80, 88]);
    var dt = t1 - t0, Q = 4200 * mWater * dt;
    return {
      id: 'amount.heatmass', kind: 'heatmass', title: '烧水题：m 取哪个',
      prompt: '用不锈钢水壶装 ' + mWater + ' kg、' + t0 + '℃ 的水放在炉上加热，水温升到 ' + t1 + '℃。水壶的质量是 ' + mPot + ' kg。已知 c水 = 4.2×10³ J/(kg·℃)。不计水壶吸热，求水吸收的热量。',
      fields: [
        choiceField(r, 'Q = cmΔt', ['Q = mq', 'W = Fs', 'P = W/t'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：公式里的 m =', ans: mWater, unit: 'kg' },
        { type: 'num', label: 'Δt =', ans: dt, unit: '℃' },
        { type: 'num', label: '第 3 步 代入：Q吸 =', ans: Q, unit: 'J' }
      ],
      tip: '烧水题的 m 一定取「被加热的水」的质量，不是水壶的、也不是总质量。',
      explain: [
        'Q吸 = cmΔt，m 取水的质量 ' + mWater + ' kg（水壶的 ' + mPot + ' kg 是干扰，水壶吸的热通常忽略）。',
        'Δt = 末温 − 初温 = ' + t1 + ' − ' + t0 + ' = ' + dt + '℃。',
        'Q吸 = 4.2×10³ × ' + mWater + ' × ' + dt + ' = ' + fmtNum(Q) + ' J。'
      ],
      kp: ['热量', '比热容', '认量']
    };
  }

  function genAmountFuel(r) {
    var mTotal = pick(r, [3, 3.5, 4, 5]);
    var mBurn = pick(r, [0.2, 0.3, 0.4, 0.5]);
    var mLeft = Math.round((mTotal - mBurn) * 10) / 10;
    var fuel = pick(r, [{ n: '木炭', q: 3.4e7 }, { n: '焦炭', q: 3.0e7 }]);
    var Q = mBurn * fuel.q;
    return {
      id: 'amount.fuelmass', kind: 'fuelmass', title: '热值题：总 − 剩',
      prompt: '在炭炉中加入' + fuel.n + '，炉和' + fuel.n + '的总质量是 ' + mTotal + ' kg。燃烧一段时间后，吹去灰烬，测得炉和剩余的' + fuel.n + '总质量是 ' + mLeft + ' kg。已知' + fuel.n + '的热值 q = ' + fmtNum(fuel.q) + ' J/kg。',
      fields: [
        choiceField(r, 'Q放 = mq', ['Q吸 = cmΔt', 'W = Fs', 'η = W有/W总'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：已燃烧的燃料质量 m =', ans: mBurn, unit: 'kg' },
        { type: 'num', label: '第 3 步 代入：Q放 =', ans: Q, unit: 'J' }
      ],
      tip: '燃料质量要用「总 − 剩」，不是总质量，也不是剩下的质量。',
      explain: [
        '烧掉的燃料质量 m = ' + mTotal + ' − ' + mLeft + ' = ' + mBurn + ' kg。',
        'Q放 = mq = ' + mBurn + ' × ' + fmtNum(fuel.q) + ' = ' + fmtNum(Q) + ' J。'
      ],
      kp: ['热值', '认量']
    };
  }

  function genAmountPulley(r) {
    var n = pick(r, [2, 3]);
    var h = pick(r, [3, 4, 5, 6]);
    var s = n * h;
    return {
      id: 'amount.pulleyamount', kind: 'pulleyamount', title: '滑轮组：n、h、s',
      prompt: '用滑轮组提升井底的土石：承担物重的绳子有 n = ' + n + ' 段，土石上升的高度 h = ' + h + ' m。',
      fields: [
        choiceField(r, 's = nh', ['s = h/n', 's = n/h', 'W = Fs'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：n =', ans: n },
        { type: 'num', label: 'h =', ans: h, unit: 'm' },
        { type: 'num', label: '第 3 步 代入：绳端移动距离 s =', ans: s, unit: 'm' }
      ],
      tip: 's 是绳端移动的距离，h 是物体上升的高度；s = nh。',
      explain: [
        '承担物重的绳子有 ' + n + ' 段，所以绳端移动距离是物体上升高度的 ' + n + ' 倍。',
        's = nh = ' + n + ' × ' + h + ' = ' + s + ' m。'
      ],
      kp: ['滑轮组', '认量']
    };
  }

  function genAmountEff(r) {
    var G = pick(r, [300, 400, 500]);
    var h = pick(r, [2, 3, 4]);
    var n = pick(r, [2, 3]);
    var s = n * h;
    var extra = pick(r, [120, 240, 360, 480]);
    var F = Math.ceil((G * h + extra) / s);
    var Wyou = G * h, Wtotal = F * s;
    var eta = Math.round(Wyou / Wtotal * 1000) / 10;
    return {
      id: 'amount.effamount', kind: 'effamount', title: '效率题：W有 / W总',
      prompt: '用滑轮组把重 ' + G + ' N 的物体匀速提升 ' + h + ' m，绳端移动 ' + s + ' m，拉力 F = ' + F + ' N。',
      fields: [
        choiceField(r, 'η = W有/W总', ['η = W总/W有', 'η = Q吸/Q放', 'η = P有/P总'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：有用功 W有 =', ans: Wyou, unit: 'J' },
        { type: 'num', label: '第 3 步 指认量：总功 W总 =', ans: Wtotal, unit: 'J' },
        { type: 'num', label: '第 4 步 代入：机械效率 η =', ans: eta, unit: '%', tol: 0.5 }
      ],
      tip: '有用功 W有 = Gh（把物体提上去）；总功 W总 = Fs（拉力做的功）；η = W有/W总。',
      explain: [
        'W有 = Gh = ' + G + ' × ' + h + ' = ' + Wyou + ' J。',
        'W总 = Fs = ' + F + ' × ' + s + ' = ' + Wtotal + ' J。',
        'η = W有/W总 = ' + Wyou + ' ÷ ' + Wtotal + ' ≈ ' + fmtNum(eta) + '%。'
      ],
      kp: ['机械效率', '认量']
    };
  }

  /* ---------- 认量·反用与陷阱（2026-11-17 扩池：4 → 8 类，现共 10 类；两轮 kind 才能不重） ---------- */
  function genAmountHeatRise(r) {
    var m = pick(r, [1, 2, 3, 4]);
    var t0 = pick(r, [10, 20, 25]);
    var dt = pick(r, [20, 30, 40, 50]);
    var t1 = t0 + dt;
    var toMode = pick(r, [true, false]);
    var Q = 4200 * m * dt;
    return {
      id: 'amount.heatrise', kind: 'heatrise', title: '「升高了」还是「升高到」',
      prompt: toMode
        ? '把 ' + m + ' kg、' + t0 + '℃ 的水加热到 ' + t1 + '℃。已知 c水 = 4.2×10³ J/(kg·℃)。求水吸收的热量。'
        : '把 ' + m + ' kg、' + t0 + '℃ 的水加热，水温升高了 ' + dt + '℃。已知 c水 = 4.2×10³ J/(kg·℃)。求水吸收的热量。',
      fields: [
        choiceField(r, 'Q = cmΔt', ['Q = cmt', 'Q = mq', 'W = Fs'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：Δt =', ans: dt, unit: '℃' },
        { type: 'num', label: '第 3 步 代入：Q吸 =', ans: Q, unit: 'J' }
      ],
      tip: toMode ? '「升高到」给的是末温，Δt = 末温 − 初温。' : '「升高了」就是 Δt，不用再减初温。',
      explain: toMode
        ? ['Δt = 末温 − 初温 = ' + t1 + ' − ' + t0 + ' = ' + dt + '℃。', 'Q吸 = cmΔt = 4.2×10³ × ' + m + ' × ' + dt + ' = ' + fmtNum(Q) + ' J。']
        : ['题目直接给了「升高了 ' + dt + '℃」，Δt 就是 ' + dt + '℃（不要再减初温 ' + t0 + '℃）。', 'Q吸 = cmΔt = 4.2×10³ × ' + m + ' × ' + dt + ' = ' + fmtNum(Q) + ' J。'],
      kp: ['热量', '比热容', '认量']
    };
  }

  function genAmountFuelQ(r) {
    var m = pick(r, [0.2, 0.3, 0.4, 0.5]);
    var fuel = pick(r, [{ n: '木炭', q: 3.4e7 }, { n: '焦炭', q: 3.0e7 }, { n: '酒精', q: 3.0e7 }]);
    var Q = m * fuel.q;
    return {
      id: 'amount.fuelq', kind: 'fuelq', title: '反求热值：q = Q放/m',
      prompt: '完全燃烧 ' + m + ' kg ' + fuel.n + '，放出的热量是 ' + fmtNum(Q) + ' J。求' + fuel.n + '的热值 q。',
      fields: [
        choiceField(r, 'q = Q放/m', ['q = mQ放', 'q = m/Q放', 'q = Q吸/(cm)'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：Q放 =', ans: Q, unit: 'J' },
        { type: 'num', label: 'm =', ans: m, unit: 'kg' },
        { type: 'num', label: '第 3 步 代入：q =', ans: fuel.q, unit: 'J/kg' }
      ],
      tip: '热值 q = Q放 ÷ m；别把放出的热量当成热值。',
      explain: [
        'Q放 = mq，所以 q = Q放/m。',
        'q = ' + fmtNum(Q) + ' ÷ ' + m + ' = ' + fmtNum(fuel.q) + ' J/kg。'
      ],
      kp: ['热值', '认量']
    };
  }

  function genAmountPulleyH(r) {
    var n = pick(r, [2, 3]);
    var h = pick(r, [2, 3, 4, 5]);
    var s = n * h;
    return {
      id: 'amount.pulleyh', kind: 'pulleyh', title: '反求高度：h = s/n',
      prompt: '用滑轮组提升物体，承担物重的绳子有 n = ' + n + ' 段，绳端移动了 ' + s + ' m。求物体上升的高度 h。',
      fields: [
        choiceField(r, 'h = s/n', ['h = ns', 'h = n/s', 'h = s'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：s =', ans: s, unit: 'm' },
        { type: 'num', label: 'n =', ans: n },
        { type: 'num', label: '第 3 步 代入：h =', ans: h, unit: 'm' }
      ],
      tip: '已知绳端距离求高度：h = s/n，别把 s 直接当 h。',
      explain: [
        's = nh，所以 h = s/n。',
        'h = ' + s + ' ÷ ' + n + ' = ' + h + ' m。'
      ],
      kp: ['滑轮组', '认量']
    };
  }

  function genAmountHeatM(r) {
    var m = pick(r, [1, 2, 3, 4]);
    var dt = pick(r, [20, 30, 40, 50]);
    var Q = 4200 * m * dt;
    return {
      id: 'amount.heatm', kind: 'heatm', title: '反求质量：m = Q吸/(cΔt)',
      prompt: '某同学给水加热，水吸收了 ' + fmtNum(Q) + ' J 的热量，水温升高了 ' + dt + '℃。已知 c水 = 4.2×10³ J/(kg·℃)。求水的质量。',
      fields: [
        choiceField(r, 'm = Q吸/(cΔt)', ['m = Q吸/(c+Δt)', 'm = cΔt/Q吸', 'm = Q吸·cΔt'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：Q吸 =', ans: Q, unit: 'J' },
        { type: 'num', label: 'Δt =', ans: dt, unit: '℃' },
        { type: 'num', label: '第 3 步 代入：m =', ans: m, unit: 'kg' }
      ],
      tip: '反求质量：m = Q吸 ÷ (cΔt)。',
      explain: [
        'Q吸 = cmΔt，所以 m = Q吸/(cΔt)。',
        'm = ' + fmtNum(Q) + ' ÷ (4.2×10³ × ' + dt + ') = ' + m + ' kg。'
      ],
      kp: ['热量', '比热容', '认量']
    };
  }

  /* ---------- 电学认量（第11周：串联电流处处相等 / 并联电压相等） ---------- */
  function genAmountSeriesI(r) {
    var I = pick(r, [0.1, 0.2, 0.3, 0.5]);
    return {
      id: 'amount.seriesI', kind: 'seriesI', title: '串联：电流处处相等',
      prompt: '两个灯泡 L₁、L₂ 串联在电路中，通过 L₁ 的电流是 ' + I + ' A。通过 L₂ 的电流是多少？',
      fields: [
        choiceField(r, '串联电路各处电流相等', ['串联电路电流逐段减小', '串联电路电流跟电阻成反比', '串联电路电流等于各支路电流之和'], '第 1 步 选规律：'),
        { type: 'num', label: '第 2 步 指认量：I₁ =', ans: I, unit: 'A' },
        { type: 'num', label: '第 3 步 结论：I₂ =', ans: I, unit: 'A' }
      ],
      tip: '串联电路只有一条路径，电流处处相等：I₁ = I₂ = I。',
      explain: ['串联电路电流只有一条路径，各处电流相等。', '所以 I₂ = I₁ = ' + I + ' A。'],
      kp: ['串联', '电流', '认量']
    };
  }

  function genAmountParallelU(r) {
    var U = pick(r, [1.5, 3, 4.5, 6]);
    return {
      id: 'amount.parallelU', kind: 'parallelU', title: '并联：各支路电压相等',
      prompt: '两盏灯并联接在电压为 ' + U + ' V 的电源上。L₁ 两端的电压是 ' + U + ' V，L₂ 两端的电压是多少？',
      fields: [
        choiceField(r, '并联各支路两端电压相等，都等于电源电压', ['并联各支路电压之和等于电源电压', '并联的支路越多，每条支路电压越小', '并联各支路电压跟电阻成正比'], '第 1 步 选规律：'),
        { type: 'num', label: '第 2 步 指认量：U电源 =', ans: U, unit: 'V' },
        { type: 'num', label: '第 3 步 结论：U₂ =', ans: U, unit: 'V' }
      ],
      tip: '并联各支路两端电压相等，都等于电源电压。',
      explain: ['并联电路中各支路两端电压相等，等于电源电压。', '所以 U₂ = U电源 = ' + U + ' V。'],
      kp: ['并联', '电压', '认量']
    };
  }

  /* ================= 算到底（11 类：选公式 → 指认量 → 结果；含反用、欧姆定律、串并联） ================= */
  function genCalcHeat(r) {
    var sub = pick(r, [{ n: '水', c: 4200 }, { n: '煤油', c: 2100 }, { n: '铝', c: 880 }]);
    var m = pick(r, [0.5, 1, 2, 3, 4, 5]);
    var t0 = pick(r, [10, 20, 30]);
    var dt = pick(r, [20, 30, 40, 50, 60]);
    var t1 = t0 + dt;
    var Q = sub.c * m * dt;
    return {
      id: 'calc.qheat', kind: 'qheat', title: 'Q = cmΔt',
      prompt: '把质量为 ' + m + ' kg、初温 ' + t0 + '℃ 的' + sub.n + '加热到 ' + t1 + '℃。已知 c' + sub.n + ' = ' + fmtNum(sub.c) + ' J/(kg·℃)。求' + sub.n + '吸收的热量。',
      fields: [
        choiceField(r, 'Q = cmΔt', ['Q = mq', 'W = Fs', 'P = W/t'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：m =', ans: m, unit: 'kg' },
        { type: 'num', label: 'Δt =', ans: dt, unit: '℃' },
        { type: 'num', label: '第 3 步 代入：Q =', ans: Q, unit: 'J' }
      ],
      tip: 'Q = cmΔt：c 用题目给的比热容，m 用被加热物体的质量，Δt = 末温 − 初温。',
      explain: [
        'Q吸 = cmΔt。',
        'm = ' + m + ' kg，Δt = ' + t1 + ' − ' + t0 + ' = ' + dt + '℃。',
        'Q = ' + fmtNum(sub.c) + ' × ' + m + ' × ' + dt + ' = ' + fmtNum(Q) + ' J。'
      ],
      kp: ['热量', '比热容']
    };
  }

  function genCalcFuel(r) {
    var fuel = pick(r, [{ n: '木炭', q: 3.4e7 }, { n: '汽油', q: 4.6e7 }, { n: '焦炭', q: 3.0e7 }]);
    var m = pick(r, [0.2, 0.3, 0.4, 0.5, 1, 1.2, 2]);
    var Q = m * fuel.q;
    return {
      id: 'calc.qfuel', kind: 'qfuel', title: 'Q = mq',
      prompt: '完全燃烧 ' + m + ' kg 的' + fuel.n + '，已知' + fuel.n + '的热值 q = ' + fmtNum(fuel.q) + ' J/kg。求放出的热量。',
      fields: [
        choiceField(r, 'Q放 = mq', ['Q吸 = cmΔt', 'W = Fs', 'P = W/t'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：m =', ans: m, unit: 'kg' },
        { type: 'num', label: 'q =', ans: fuel.q, unit: 'J/kg' },
        { type: 'num', label: '第 3 步 代入：Q放 =', ans: Q, unit: 'J' }
      ],
      tip: 'Q放 = mq：m 是完全燃烧的燃料质量，q 是热值。',
      explain: [
        'Q放 = mq。',
        'm = ' + m + ' kg，q = ' + fmtNum(fuel.q) + ' J/kg。',
        'Q放 = ' + m + ' × ' + fmtNum(fuel.q) + ' = ' + fmtNum(Q) + ' J。'
      ],
      kp: ['热值', '热量']
    };
  }

  function genCalcEff(r) {
    var mWater = pick(r, [2, 3, 5]);
    var t1 = pick(r, [60, 70, 80, 88]);
    var dt = t1 - 20;
    var Qabs = 4200 * mWater * dt;
    var mFuel = pick(r, [0.1, 0.2, 0.3]);
    var Qrel = mFuel * 3.4e7;
    var eta = Math.round(Qabs / Qrel * 1000) / 10;
    return {
      id: 'calc.qeff', kind: 'qeff', title: 'η = Q吸 / Q放',
      prompt: '用炭炉把 ' + mWater + ' kg、20℃ 的水加热到 ' + t1 + '℃，共完全燃烧 ' + mFuel + ' kg 木炭。已知 c水 = 4.2×10³ J/(kg·℃)，木炭热值 q = 3.4×10⁷ J/kg。求加热效率。',
      fields: [
        choiceField(r, 'η = Q吸/Q放', ['η = Q放/Q吸', 'η = Q吸/(Q吸+Q放)', 'η = Q放/(Q吸+Q放)'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：Q吸 =', ans: Qabs, unit: 'J' },
        { type: 'num', label: 'Q放 =', ans: Qrel, unit: 'J' },
        { type: 'num', label: '第 3 步 代入：η =', ans: eta, unit: '%', tol: 0.5 }
      ],
      tip: '加热效率 = 水吸收的热量 ÷ 燃料完全燃烧放出的热量。',
      explain: [
        'Q吸 = cmΔt = 4.2×10³ × ' + mWater + ' × ' + dt + ' = ' + fmtNum(Qabs) + ' J。',
        'Q放 = mq = ' + mFuel + ' × 3.4×10⁷ = ' + fmtNum(Qrel) + ' J。',
        'η = Q吸/Q放 = ' + fmtNum(Qabs) + ' ÷ ' + fmtNum(Qrel) + ' ≈ ' + fmtNum(eta) + '%。'
      ],
      kp: ['加热效率', '热量']
    };
  }

  function genCalcWorkPower(r) {
    var v = ri(r, 0, 1);
    var F = pick(r, [50, 100, 150, 200]);
    var s = pick(r, [2, 3, 4, 5]);
    var W = F * s;
    if (v === 0) {
      return {
        id: 'calc.workpower', kind: 'workpower', title: 'W = Fs',
        prompt: '用 ' + F + ' N 的水平推力把箱子沿力的方向推动 ' + s + ' m。求推力做的功。',
        fields: [
          choiceField(r, 'W = Fs', ['W = F/s', 'W = mgh', 'P = W/t'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：F =', ans: F, unit: 'N' },
          { type: 'num', label: 's =', ans: s, unit: 'm' },
          { type: 'num', label: '第 3 步 代入：W =', ans: W, unit: 'J' }
        ],
        tip: 'W = Fs：F 是沿力的方向上的力，s 是沿力的方向移动的距离。',
        explain: ['W = Fs = ' + F + ' × ' + s + ' = ' + W + ' J。'],
        kp: ['功', '计算']
      };
    }
    var t = pick(r, [10, 20, 25, 50]);
    var P = Math.round(W / t * 100) / 100;
    return {
      id: 'calc.workpower', kind: 'workpower', title: 'P = W/t',
      prompt: '某机器在 ' + t + ' s 内做了 ' + W + ' J 的功。求它的功率。',
      fields: [
        choiceField(r, 'P = W/t', ['P = Wt', 'P = F/t', 'P = Wt²'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：W =', ans: W, unit: 'J' },
        { type: 'num', label: 't =', ans: t, unit: 's' },
        { type: 'num', label: '第 3 步 代入：P =', ans: P, unit: 'W' }
      ],
      tip: 'P = W/t：功率是做功的快慢。',
      explain: ['P = W/t = ' + W + ' ÷ ' + t + ' = ' + fmtNum(P) + ' W。'],
      kp: ['功率', '计算']
    };
  }

  function genCalcPulley(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var n = pick(r, [2, 3]);
      var h = pick(r, [3, 4, 5, 6]);
      var s = n * h;
      return {
        id: 'calc.pulleycalc', kind: 'pulleycalc', title: '滑轮组 s = nh',
        prompt: '用滑轮组匀速提升物体，承担物重的绳子有 n = ' + n + ' 段，物体上升 h = ' + h + ' m。求绳端移动的距离。',
        fields: [
          choiceField(r, 's = nh', ['s = h/n', 's = n/h', 'h = ns'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：n =', ans: n },
          { type: 'num', label: 'h =', ans: h, unit: 'm' },
          { type: 'num', label: '第 3 步 代入：s =', ans: s, unit: 'm' }
        ],
        tip: '绳端移动距离是物体上升高度的 n 倍：s = nh。',
        explain: ['s = nh = ' + n + ' × ' + h + ' = ' + s + ' m。'],
        kp: ['滑轮组', '计算']
      };
    }
    if (v === 1) {
      var m = pick(r, [20, 30, 40, 50]);
      var G = m * 10;
      var h2 = pick(r, [2, 3, 4, 5]);
      var Wy = G * h2;
      return {
        id: 'calc.pulleycalc', kind: 'pulleycalc', title: '滑轮组 W有 = Gh',
        prompt: '用滑轮组把质量 ' + m + ' kg 的土石匀速提升 ' + h2 + ' m（g 取 10 N/kg）。求有用功。',
        fields: [
          choiceField(r, 'W有 = Gh', ['W有 = Fs', 'W总 = Gh', 'W有 = mh'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：G = mg =', ans: G, unit: 'N' },
          { type: 'num', label: 'h =', ans: h2, unit: 'm' },
          { type: 'num', label: '第 3 步 代入：W有 =', ans: Wy, unit: 'J' }
        ],
        tip: '有用功是克服物重做的功：W有 = Gh = mgh。',
        explain: ['G = mg = ' + m + ' × 10 = ' + G + ' N。', 'W有 = Gh = ' + G + ' × ' + h2 + ' = ' + Wy + ' J。'],
        kp: ['滑轮组', '有用功']
      };
    }
    var Wy2 = pick(r, [1200, 1500, 1800, 2000]);
    var Wt = Wy2 + pick(r, [200, 300, 400, 540]);
    var eta = Math.round(Wy2 / Wt * 1000) / 10;
    return {
      id: 'calc.pulleycalc', kind: 'pulleycalc', title: '滑轮组 η = W有/W总',
      prompt: '用滑轮组提升重物时，有用功 W有 = ' + Wy2 + ' J，总功 W总 = ' + Wt + ' J。求机械效率。',
      fields: [
        choiceField(r, 'η = W有/W总', ['η = W总/W有', 'η = W有×W总', 'η = W总/W有×100%'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：W有 =', ans: Wy2, unit: 'J' },
        { type: 'num', label: 'W总 =', ans: Wt, unit: 'J' },
        { type: 'num', label: '第 3 步 代入：η =', ans: eta, unit: '%', tol: 0.5 }
      ],
      tip: '机械效率 = 有用功 ÷ 总功，一定小于 1。',
      explain: ['η = W有/W总 = ' + Wy2 + ' ÷ ' + Wt + ' ≈ ' + fmtNum(eta) + '%。'],
      kp: ['机械效率', '计算']
    };
  }

  function genCalcLever(r) {
    var l1 = pick(r, [0.2, 0.4, 0.5, 0.8]);
    /* 避开 F₁ 出现 3 位小数的组合（如 l₁=0.8、l₂=0.25 → 0.3125 倍），
       学生按 2 位/1 位有效数字写 3.13/15.6 时不应被判错。 */
    var l2 = pick(r, [0.1, 0.2, 0.25, 0.4].filter(function (x) {
      return x !== l1 && !(l1 === 0.8 && x === 0.25);
    }));
    var F2 = pick(r, [10, 20, 30, 40, 50, 60]);
    var F1 = F2 * l2 / l1;
    return {
      id: 'calc.lever', kind: 'lever', title: '杠杆 F₁l₁ = F₂l₂',
      prompt: '杠杆平衡时，动力臂 l₁ = ' + l1 + ' m，阻力臂 l₂ = ' + l2 + ' m，阻力 F₂ = ' + F2 + ' N。求动力 F₁。',
      fields: [
        choiceField(r, 'F₁l₁ = F₂l₂', ['F₁l₁ = F₂/l₂', 'F₁ = F₂', 'F₁/l₁ = F₂l₂'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：l₁ =', ans: l1, unit: 'm' },
        { type: 'num', label: 'l₂ =', ans: l2, unit: 'm' },
        { type: 'num', label: '第 3 步 代入：F₁ =', ans: F1, unit: 'N', tol: 0.05 }
      ],
      tip: '杠杆平衡条件：动力 × 动力臂 = 阻力 × 阻力臂。',
      explain: ['F₁l₁ = F₂l₂ → F₁ = F₂l₂/l₁。', 'F₁ = ' + F2 + ' × ' + l2 + ' ÷ ' + l1 + ' = ' + fmtNum(F1) + ' N。'],
      kp: ['杠杆', '平衡条件']
    };
  }

  /* ---------- 算到底·反用与电学（2026-11-18 扩池：6 → 10 类，现共 11 类；两轮 kind 才能不重） ---------- */
  /* 比热容按课本写法显示：4200 → 4.2×10³ */
  function fmtC(c) { return c === 4200 ? '4.2×10³' : (c === 2100 ? '2.1×10³' : String(c)); }

  function genCalcHeatDt(r) {
    var sub = pick(r, [{ n: '水', c: 4200 }, { n: '煤油', c: 2100 }, { n: '铝', c: 880 }]);
    var m = pick(r, [0.5, 1, 2, 3]);
    var dt = pick(r, [20, 30, 40, 50]);
    var Q = sub.c * m * dt;
    return {
      id: 'calc.heatdt', kind: 'heatdt', title: 'Q = cmΔt 反求 Δt',
      prompt: '把质量为 ' + m + ' kg 的' + sub.n + '加热，' + sub.n + '吸收了 ' + fmtNum(Q) + ' J 的热量。已知 c' + sub.n + ' = ' + fmtC(sub.c) + ' J/(kg·℃)。求' + sub.n + '升高的温度。',
      fields: [
        choiceField(r, 'Δt = Q吸/(cm)', ['Δt = Q吸/(c+m)', 'Δt = Q吸·cm', 'Δt = cm/Q吸'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：Q吸 =', ans: Q, unit: 'J' },
        { type: 'num', label: 'm =', ans: m, unit: 'kg' },
        { type: 'num', label: '第 3 步 代入：Δt =', ans: dt, unit: '℃' }
      ],
      tip: '反求温度变化：Δt = Q吸 ÷ (cm)。',
      explain: ['Q吸 = cmΔt → Δt = Q吸/(cm)。', 'Δt = ' + fmtNum(Q) + ' ÷ (' + fmtC(sub.c) + ' × ' + m + ') = ' + dt + '℃。'],
      kp: ['热量', '比热容', '计算']
    };
  }

  /* 效率反求拉力：先枚举能整除的整数组合，避免出现 266.67 N 这种答案 */
  var CALC_EFF_FORCE_CASES = (function () {
    var out = [], Gs = [200, 300, 400, 500], hs = [2, 3, 4, 5], ns = [2, 3], etas = [50, 60, 75, 80];
    Gs.forEach(function (G) {
      hs.forEach(function (h) {
        ns.forEach(function (n) {
          etas.forEach(function (eta) {
            var s = n * h, Wy = G * h, Wt = Wy * 100 / eta, F = Wt / s;
            if (Math.abs(F - Math.round(F)) > 1e-9) return;
            if (F < 100 || F > 500) return;
            out.push({ G: G, h: h, n: n, s: s, eta: eta, F: F, Wy: Wy, Wt: Wt });
          });
        });
      });
    });
    return out;
  })();

  function genCalcEffForce(r) {
    var c = pick(r, CALC_EFF_FORCE_CASES);
    return {
      id: 'calc.effforce', kind: 'effforce', title: 'η 反求拉力 F',
      prompt: '用滑轮组把重 ' + c.G + ' N 的物体匀速提升 ' + c.h + ' m，机械效率 η = ' + c.eta + '%，绳端移动 ' + c.s + ' m。求拉力 F。',
      fields: [
        choiceField(r, 'η = W有/W总', ['η = W总/W有', 'F = W有/s', 'η = W有/(W有+W总)'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：W有 = Gh =', ans: c.Wy, unit: 'J' },
        { type: 'num', label: 'W总 = W有/η =', ans: c.Wt, unit: 'J' },
        { type: 'num', label: '第 3 步 代入：F =', ans: c.F, unit: 'N' }
      ],
      tip: '由 η = W有/W总 先求总功 W总 = W有/η，再除以绳端距离得 F。',
      explain: [
        'W有 = Gh = ' + c.G + ' × ' + c.h + ' = ' + c.Wy + ' J。',
        'W总 = W有/η = ' + c.Wy + ' ÷ ' + (c.eta / 100) + ' = ' + c.Wt + ' J。',
        'F = W总/s = ' + c.Wt + ' ÷ ' + c.s + ' = ' + c.F + ' N。'
      ],
      kp: ['机械效率', '计算']
    };
  }

  /* 反求 l₁：先枚举能整除的组合，保证答案是两位小数以内的「整」值（不靠容差兜底） */
  var CALC_LEVER_CASES = (function () {
    var out = [];
    [10, 20, 25, 40, 50].forEach(function (F1) {
      [20, 30, 40, 50, 60].forEach(function (F2) {
        [0.2, 0.25, 0.3, 0.4, 0.5].forEach(function (l2) {
          var l1 = F2 * l2 / F1;
          if (Math.abs(l1 * 100 - Math.round(l1 * 100)) > 1e-9) return;
          if (l1 < 0.1 || l1 > 1.2) return;
          if (Math.abs(l1 - l2) < 1e-9) return;
          out.push({ F1: F1, F2: F2, l1: l1, l2: l2 });
        });
      });
    });
    return out;
  })();

  function genCalcLeverSolve(r) {
    var c = pick(r, CALC_LEVER_CASES);
    return {
      id: 'calc.leversolve', kind: 'leversolve', title: '杠杆 反求动力臂 l₁',
      prompt: '杠杆平衡时，阻力 F₂ = ' + c.F2 + ' N，阻力臂 l₂ = ' + c.l2 + ' m，动力 F₁ = ' + c.F1 + ' N。求动力臂 l₁。',
      fields: [
        choiceField(r, 'l₁ = F₂l₂/F₁', ['l₁ = F₁l₂/F₂', 'l₁ = F₂/(F₁l₂)', 'l₁ = F₁F₂/l₂'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：F₂ =', ans: c.F2, unit: 'N' },
        { type: 'num', label: 'l₂ =', ans: c.l2, unit: 'm' },
        { type: 'num', label: '第 3 步 代入：l₁ =', ans: c.l1, unit: 'm', tol: 0.05 }
      ],
      tip: 'F₁l₁ = F₂l₂ → l₁ = F₂l₂/F₁。',
      explain: ['l₁ = F₂l₂/F₁。', 'l₁ = ' + c.F2 + ' × ' + c.l2 + ' ÷ ' + c.F1 + ' = ' + fmtNum(c.l1) + ' m。'],
      kp: ['杠杆', '平衡条件', '计算']
    };
  }

  /* 欧姆定律：由 R、I 反推 U，保证三个量都是两位小数以内的「整」值 */
  var CALC_OHM_CASES = (function () {
    var out = [];
    [5, 10, 15, 20, 30].forEach(function (R) {
      [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 1, 1.5].forEach(function (I) {
        var U = Math.round(I * R * 100) / 100;
        if (U < 0.5 || U > 15) return;
        out.push({ R: R, I: I, U: U });
      });
    });
    return out;
  })();

  function genCalcOhm(r) {
    var v = ri(r, 0, 3);
    if (v === 3) {
      var R1p = pick(r, [10, 12, 15, 20]);
      var I1p = pick(r, [0.2, 0.3, 0.4]);
      var supplyU = Math.round(R1p * I1p * 100) / 100;
      var R2p = pick(r, [6, 8, 10, 12]);
      var I2p = Math.round(supplyU / R2p * 1000) / 1000;
      return {
        id: 'calc.ohm', kind: 'ohm', title: '并联两步：先求电压再求电流',
        prompt: 'R₁ 与 R₂ 并联在电源两端，已知 R₁ = ' + R1p + ' Ω、R₂ = ' + R2p + ' Ω，通过 R₁ 的电流 I₁ = ' + fmtNum(I1p) + ' A。求(1)电源电压 U；(2)通过 R₂ 的电流 I₂。',
        fields: [
          choiceField(r, 'U = I₁R₁（并联各支路电压相等）', ['U = I₁(R₁+R₂)', 'U = I₁/R₁', 'U = R₁/R₂'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 代入：U =', ans: supplyU, unit: 'V' },
          { type: 'num', label: '第 3 步：I₂ = U/R₂ =', ans: I2p, unit: 'A' }
        ],
        tip: '并联题先把一条支路的电压求出来，这个电压另一条支路也照样用。',
        explain: ['并联各支路电压相等，且都等于电源电压：U = I₁R₁ = ' + fmtNum(I1p) + ' × ' + R1p + ' = ' + fmtNum(supplyU) + ' V。',
                  '再用欧姆定律求另一条支路：I₂ = U/R₂ = ' + fmtNum(supplyU) + ' ÷ ' + R2p + ' = ' + fmtNum(I2p) + ' A。'],
        kp: ['欧姆定律', '并联', '计算']
      };
    }
    var kase = pick(r, CALC_OHM_CASES);
    var U = kase.U, R = kase.R, I = kase.I;
    if (v === 0) {
      return {
        id: 'calc.ohm', kind: 'ohm', title: '欧姆定律 I = U/R',
        prompt: '某导体两端电压 U = ' + U + ' V，导体的电阻 R = ' + R + ' Ω。求通过导体的电流 I。',
        fields: [
          choiceField(r, 'I = U/R', ['I = UR', 'I = R/U', 'I = U + R'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：U =', ans: U, unit: 'V' },
          { type: 'num', label: 'R =', ans: R, unit: 'Ω' },
          { type: 'num', label: '第 3 步 代入：I =', ans: I, unit: 'A' }
        ],
        tip: '欧姆定律 I = U/R：电流跟电压成正比、跟电阻成反比。',
        explain: ['I = U/R = ' + U + ' ÷ ' + R + ' = ' + fmtNum(I) + ' A。'],
        kp: ['欧姆定律', '电学', '计算']
      };
    }
    if (v === 1) {
      var I2 = kase.I, U2 = kase.U, R2 = kase.R;
      return {
        id: 'calc.ohm', kind: 'ohm', title: '欧姆定律 反求 R',
        prompt: '某导体两端电压 U = ' + U2 + ' V，通过它的电流 I = ' + I2 + ' A。求导体的电阻 R。',
        fields: [
          choiceField(r, 'R = U/I', ['R = UI', 'R = I/U', 'R = U + I'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：U =', ans: U2, unit: 'V' },
          { type: 'num', label: 'I =', ans: I2, unit: 'A' },
          { type: 'num', label: '第 3 步 代入：R =', ans: R2, unit: 'Ω' }
        ],
        tip: 'R = U/I 是测量式：用电压和电流的比值算电阻。',
        explain: ['R = U/I = ' + U2 + ' ÷ ' + I2 + ' = ' + fmtNum(R2) + ' Ω。'],
        kp: ['欧姆定律', '电学', '计算']
      };
    }
    var I3 = kase.I, R3 = kase.R, U3 = kase.U;
    return {
      id: 'calc.ohm', kind: 'ohm', title: '欧姆定律 反求 U',
      prompt: '通过某导体的电流 I = ' + I3 + ' A，导体的电阻 R = ' + R3 + ' Ω。求导体两端的电压 U。',
      fields: [
        choiceField(r, 'U = IR', ['U = I/R', 'U = R/I', 'U = I + R'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：I =', ans: I3, unit: 'A' },
        { type: 'num', label: 'R =', ans: R3, unit: 'Ω' },
        { type: 'num', label: '第 3 步 代入：U =', ans: U3, unit: 'V' }
      ],
      tip: 'U = IR：已知电流和电阻求电压。',
      explain: ['U = IR = ' + I3 + ' × ' + R3 + ' = ' + fmtNum(U3) + ' V。'],
      kp: ['欧姆定律', '电学', '计算']
    };
  }

  /* ---------- 串并联电路的 U、I 关系（第11周） ---------- */
  function genCalcSeriesU(r) {
    {
      var U1 = pick(r, [1, 1.5, 2, 2.5]);
      var U2 = pick(r, [1, 1.5, 2, 3]);
      var U = Math.round((U1 + U2) * 100) / 100;
      return {
        id: 'calc.seriesU', kind: 'seriesU', title: '串联：U总 = U₁ + U₂',
        prompt: '两个灯泡串联接在电压为 ' + fmtNum(U) + ' V 的电源上，L₁ 两端的电压是 ' + fmtNum(U1) + ' V。求 L₂ 两端的电压。',
        fields: [
          choiceField(r, 'U总 = U₁ + U₂', ['U总 = U₁ = U₂', 'U总 = U₁ − U₂', 'U总 = U₁ × U₂'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：U总 =', ans: U, unit: 'V' },
          { type: 'num', label: 'U₁ =', ans: U1, unit: 'V' },
          { type: 'num', label: '第 3 步 代入：U₂ =', ans: U2, unit: 'V' }
        ],
        tip: '串联电路两端总电压等于各部分电压之和：U = U₁ + U₂。',
        explain: ['串联分压：U = U₁ + U₂。', 'U₂ = U − U₁ = ' + fmtNum(U) + ' − ' + fmtNum(U1) + ' = ' + fmtNum(U2) + ' V。'],
        kp: ['串联', '电压', '计算']
      };
    }
  }

  function genCalcParallelI(r) {
    var v = ri(r, 0, 1);
    if (v === 1) {
      var I2b = pick(r, [0.2, 0.3, 0.4, 0.5]);
      var I1b = pick(r, [0.3, 0.4, 0.5, 0.6]);
      var Itot = Math.round((I1b + I2b) * 100) / 100;
      return {
        id: 'calc.parallelI', kind: 'parallelI', title: '开关控一条支路：示数差',
        prompt: '两灯并联，开关 S 只控制 L₁ 支路，电流表接在干路上。S 闭合时电流表示数为 ' + fmtNum(Itot) + ' A；S 断开时示数为 ' + fmtNum(I2b) + ' A。求 S 闭合时通过 L₁ 的电流。',
        fields: [
          choiceField(r, 'I总 = I₁ + I₂', ['I总 = I₁ = I₂', 'I总 = I₁ − I₂', 'I总 = I₁ × I₂'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：I₂ =', ans: I2b, unit: 'A' },
          { type: 'num', label: 'I总 =', ans: Itot, unit: 'A' },
          { type: 'num', label: '第 3 步 代入：I₁ =', ans: I1b, unit: 'A' }
        ],
        tip: '开关只控一条支路时，两次示数之差就是这条支路的电流。',
        explain: ['S 断开时 L₁ 支路断路，电流表只测 L₂：I₂ = ' + fmtNum(I2b) + ' A。',
                  'S 闭合时两灯都工作，干路 I总 = ' + fmtNum(Itot) + ' A。',
                  'I₁ = I总 − I₂ = ' + fmtNum(Itot) + ' − ' + fmtNum(I2b) + ' = ' + fmtNum(I1b) + ' A。'],
        kp: ['并联', '电流', '开关控制']
      };
    }
    var I1 = pick(r, [0.1, 0.2, 0.3, 0.4]);
    var I2 = pick(r, [0.1, 0.2, 0.3, 0.5]);
    var I = Math.round((I1 + I2) * 100) / 100;
    return {
      id: 'calc.parallelI', kind: 'parallelI', title: '并联：I总 = I₁ + I₂',
      prompt: '两盏灯并联在电路中，通过 L₁ 的电流是 ' + fmtNum(I1) + ' A，通过 L₂ 的电流是 ' + fmtNum(I2) + ' A。求干路电流。',
      fields: [
        choiceField(r, 'I总 = I₁ + I₂', ['I总 = I₁ = I₂', 'I总 = I₁ − I₂', 'I总 = I₁ × I₂'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：I₁ =', ans: I1, unit: 'A' },
        { type: 'num', label: 'I₂ =', ans: I2, unit: 'A' },
        { type: 'num', label: '第 3 步 代入：I总 =', ans: I, unit: 'A' }
      ],
      tip: '并联干路电流等于各支路电流之和：I = I₁ + I₂。',
      explain: ['并联分流：I = I₁ + I₂。', 'I总 = ' + fmtNum(I1) + ' + ' + fmtNum(I2) + ' = ' + fmtNum(I) + ' A。'],
      kp: ['并联', '电流', '计算']
    };
  }

  /* ================= 作图判断（固定 7 组图，四选一，轮换；含电压表接法） ================= */
  var DRAW = [
    {
      id: 'draw.lever.1', kind: 'lever', title: '力臂作垂线（斜向力）',
      prompt: '杠杆 OA 可绕支点 O 转动，A 端挂重物 G，在 B 点施加力 F 使杠杆平衡。图中 l 表示 F 的力臂，画法正确的是（　）',
      fields: [{
        type: 'choice', label: '', options: ['甲', '乙', '丙', '丁'], ans: 1,
        figs: [
          { type: 'lever', mode: 'draw', ltype: 'point', rodDeg: 25, fDeg: 105 },
          { type: 'lever', mode: 'draw', ltype: 'perp', rodDeg: 25, fDeg: 105 },
          { type: 'lever', mode: 'draw', ltype: 'along', rodDeg: 25, fDeg: 105 },
          { type: 'lever', mode: 'draw', ltype: 'wrongperp', rodDeg: 25, fDeg: 105 }
        ]
      }],
      tip: '力臂是「支点到力的作用线的垂线段」，不是支点到作用点的连线。',
      explain: ['甲：把 O 与 F 的作用点 B 直接连起来，这不是力臂。', '乙：从 O 向 F 的作用线作垂线，垂足到 O 的线段才是力臂 ✓。', '丙：画在杠杆上；丁：对错了力（画的是到 G 作用线的垂线）。'],
      fig: { type: 'lever', mode: 'model', rodDeg: 25, fDeg: 105 }, figBefore: true,
      kp: ['杠杆', '力臂']
    },
    {
      id: 'draw.lever.2', kind: 'lever', title: '力臂作垂线（竖直力）',
      prompt: '杠杆 OA 可绕支点 O 转动，A 端挂重物 G，在 B 点施加竖直向下的力 F。图中 l 表示 F 的力臂，画法正确的是（　）',
      fields: [{
        type: 'choice', label: '', options: ['甲', '乙', '丙', '丁'], ans: 3,
        figs: [
          { type: 'lever', mode: 'draw', ltype: 'along', rodDeg: 30, fDeg: 90 },
          { type: 'lever', mode: 'draw', ltype: 'point', rodDeg: 30, fDeg: 90 },
          { type: 'lever', mode: 'draw', ltype: 'wrongperp', rodDeg: 30, fDeg: 90 },
          { type: 'lever', mode: 'draw', ltype: 'perp', rodDeg: 30, fDeg: 90 }
        ]
      }],
      tip: '力臂不一定是杆上的一段：F 竖直向下时，力臂是 O 到竖直作用线的水平距离。',
      explain: ['甲：把 O 到 A 的杆画成力臂；乙：把 O 到 B 的连线画成力臂；丙：对错了力。', '丁：从 O 向 F 的竖直作用线作垂线，垂线段才是力臂 ✓。'],
      fig: { type: 'lever', mode: 'model', rodDeg: 30, fDeg: 90 }, figBefore: true,
      kp: ['杠杆', '力臂']
    },
    {
      id: 'draw.rope.1', kind: 'rope', title: '滑轮组绕绳 n = 2',
      prompt: '用滑轮组提升重物 G，要求绳端向下拉、承担物重的绳子有 2 段（n = 2）。下列绕法中正确的是（　）',
      fields: [{
        type: 'choice', label: '', options: ['甲', '乙', '丙', '丁'], ans: 0,
        figs: [
          { type: 'pulley', variant: 'n2' },
          { type: 'pulley', variant: 'n3' },
          { type: 'pulley', variant: 'n1a' },
          { type: 'pulley', variant: 'n1b' }
        ]
      }],
      tip: '数 n：与动滑轮相连、向上拉着动滑轮的绳子有几段，n 就是几。',
      explain: ['甲：绳一端固定在天花板，向下绕过动滑轮，再向上绕过定滑轮后向下拉——有 2 段绳承担物重 ✓。', '乙：n = 3；丙、丁：只有 1 段绳承担物重，不省力。'],
      kp: ['滑轮组', '绕绳']
    },
    {
      id: 'draw.rope.2', kind: 'rope', title: '滑轮组绕绳 n = 3',
      prompt: '用滑轮组提升重物 G，要求绳端向上拉、承担物重的绳子有 3 段（n = 3）。下列绕法中正确的是（　）',
      fields: [{
        type: 'choice', label: '', options: ['甲', '乙', '丙', '丁'], ans: 1,
        figs: [
          { type: 'pulley', variant: 'n2' },
          { type: 'pulley', variant: 'n3' },
          { type: 'pulley', variant: 'n1b' },
          { type: 'pulley', variant: 'n1a' }
        ]
      }],
      tip: 'n = 3 时，绳的一端要系在动滑轮的挂钩上，最后自由端向上拉。',
      explain: ['甲：n = 2；乙：绳端系在动滑轮上，绕过定滑轮、动滑轮后向上拉，n = 3 ✓。', '丙、丁：只有 1 段绳承担物重。'],
      kp: ['滑轮组', '绕绳']
    },
    {
      id: 'draw.wire.1', kind: 'wire', title: '并联电路连线',
      prompt: '要求两灯并联，开关 S 接在干路上、能同时控制两盏灯。下列电路中正确的是（　）',
      fields: [{
        type: 'choice', label: '', options: ['甲', '乙', '丙', '丁'], ans: 0,
        figs: [
          { type: 'circuit', kind: 'connect-parallel' },
          { type: 'circuit', kind: 'connect-series' },
          { type: 'circuit', kind: 'connect-switchbranch' },
          { type: 'circuit', kind: 'connect-short' }
        ]
      }],
      tip: '并联：两灯各在一条支路；开关要接在干路上，才能同时控制两灯。',
      explain: ['甲：两灯并联，开关在干路 ✓。', '乙：两灯串联；丙：开关只在 L₁ 支路，控制不了 L₂；丁：电源被导线直接短接，会短路。'],
      kp: ['电路', '并联']
    },
    {
      id: 'draw.wire.2', kind: 'wire', title: '电流表接法',
      prompt: '要求电流表测通过 L₁ 的电流。下列接法中正确的是（　）',
      fields: [{
        type: 'choice', label: '', options: ['甲', '乙', '丙', '丁'], ans: 2,
        figs: [
          { type: 'circuit', kind: 'connect-ammeterMain' },
          { type: 'circuit', kind: 'connect-ammeterShort' },
          { type: 'circuit', kind: 'connect-ammeterL1' },
          { type: 'circuit', kind: 'connect-ammeterL2' }
        ]
      }],
      tip: '电流表要与被测用电器串联，不能直接接到电源两端。',
      explain: ['甲：电流表在干路，测总电流；乙：电流表直接接在电源两端，会短路烧表；丙：电流表串在 L₁ 支路，测 L₁ 的电流 ✓；丁：接在 L₂ 支路，测的是 L₂ 的电流。'],
      kp: ['电路', '电流表']
    },
    {
      id: 'draw.wire.3', kind: 'wire', title: '电压表接法',
      prompt: '两灯串联，要求用电压表测 L₁ 两端的电压。下列接法中正确的是（　）',
      fields: [{
        type: 'choice', label: '', options: ['甲', '乙', '丙', '丁'], ans: 0,
        figs: [
          { type: 'circuit', kind: 'connect-voltmeterSL1' },
          { type: 'circuit', kind: 'connect-voltmeterSloop' },
          { type: 'circuit', kind: 'connect-voltmeterSbattery' },
          { type: 'circuit', kind: 'connect-voltmeterSL2' }
        ]
      }],
      tip: '电压表要并联在被测用电器两端，不能串进电路。',
      explain: ['甲：电压表并联在 L₁ 两端，测的就是 L₁ 的电压 ✓。', '乙：电压表串进了电路，L₁ 不亮；丙：并在电源两端，测的是总电压；丁：并在 L₂ 两端，测的是 L₂ 的电压。'],
      kp: ['电路', '电压表']
    },
    {
      id: 'draw.lampcircuit.1', kind: 'lampcircuit', title: '测小灯泡电阻：补线',
      fig: { type: 'ohm', kind: 'lampwire' }, figBefore: true,
      prompt: '测小灯泡电阻的实物电路如图所示，电源、开关、电流表、滑动变阻器与灯泡串联。还有两根导线未接（图中红色虚线）：一根要把电压表接到灯泡两端，另一根要把变阻器接成「一上一下」。要求滑片 P 向 B 端移动时灯泡变亮。下列补线方式正确的是（　）',
      fields: [{
        type: 'choice', label: '',
        options: [
          '电压表并在灯泡两端；变阻器接 B 端下接线柱和任一上接线柱',
          '电压表串在灯泡支路；变阻器接 B 端下接线柱和任一上接线柱',
          '电压表并在灯泡两端；变阻器接 A 端下接线柱和任一上接线柱',
          '电压表并在电源两端；变阻器接下面两个接线柱'
        ], ans: 0
      }],
      tip: '电压表并联测灯泡电压；变阻器一上一下，接 B 端时滑片向 B 移接入电阻变小、灯变亮。',
      explain: ['电压表要并联在灯泡两端，串进去会使灯泡不亮；并在电源两端测的是总电压。',
                '变阻器必须一上一下接线；接下面两个接线柱等于定值电阻，滑片不起作用。',
                '接 B 端下接线柱时接入的是 B 端到滑片这段，P 向 B 移动这段变短、电阻变小，电流变大、灯泡变亮 ✓。'],
      kp: ['测电阻实验', '变阻器接线', '电压表并联']
    },
    {
      id: 'draw.lampcircuit.2', kind: 'lampcircuit', title: '测小灯泡电阻：画电路图',
      fig: { type: 'ohm', kind: 'circuitdraw' }, figBefore: true,
      prompt: '根据如图实物连接，画出测小灯泡电阻的电路图：电源、开关、滑动变阻器、小灯泡、电流表串联，电压表并联在小灯泡两端。下列电路图（用文字描述连接关系）正确的是（　）',
      fields: [{
        type: 'choice', label: '',
        options: [
          '电流表与灯泡串联、电压表与灯泡并联、变阻器串联在电路中',
          '电流表与灯泡并联、电压表与灯泡串联',
          '电压表并在电源两端，电流表并在灯泡两端',
          '变阻器与灯泡并联，电压表串联在干路'
        ], ans: 0
      }],
      tip: '电流表串联测电流、电压表并联测电压、变阻器串联调节，三者角色不能互换。',
      explain: ['电流表内阻极小，必须串联在被测支路；并在灯泡两端会造成短路。',
                '电压表内阻极大，必须并联在灯泡两端；串进电路会使电路几乎无电流。',
                '滑动变阻器要与灯泡串联才能改变通过灯泡的电流，从而多次测量 ✓。'],
      kp: ['电路图', '伏安法测电阻', '电表接法']
    },
    mkArmItem(
      'draw.arm.1', '画清力臂（斜向力）', 25, 105,
      '杠杆可绕支点 O 转动，在 B 点斜向下施力 F（图中虚线是 F 的作用线）。<b>请从支点 O 出发，向 F 的作用线作垂线，垂足处成直角——这条垂线段就是力臂 l。</b>用鼠标或手指从 O 拖到垂足；画好再提交。',
      '力臂 = 支点到力的作用线的垂线段。先沿 F 把作用线延长，再从 O 作垂线落到延长线上，垂足处标直角。',
      ['① 找到 F 的作用线（斜向的那条虚线），必要时沿 F 方向延长。', '② 从支点 O 出发，作一条与作用线垂直的线，落到作用线上。', '③ 垂足处成直角，O 到垂足这段就是力臂 l——不是 O 到作用点 B 的连线。']
    ),
    mkArmItem(
      'draw.arm.2', '画清力臂（竖直力）', 30, 90,
      '杠杆可绕支点 O 转动，在 B 点施加竖直向下的力 F（图中虚线是 F 的竖直作用线）。<b>请从支点 O 出发向作用线作垂线并标出直角，把力臂 l 这段距离画清楚。</b>用鼠标或手指从 O 拖到垂足；画好再提交。',
      '竖直力的力臂是 O 到竖直作用线的水平距离；力臂不一定在杠杆上。',
      ['① F 竖直向下，作用线是过 B 的竖直线。', '② 从 O 作水平垂线，垂直落到这条竖直作用线上，垂足处成直角。', '③ O 到垂足的水平距离就是力臂 l——不要把整段杠杆 OA 当成力臂。']
    )
  ];

  /* ================= 读数（4 类：量程 / 分度值 / 读数；含电压表） ================= */
  function genReadAmmeter(r) {
    var range = pick(r, [0.6, 3]);
    var div = range === 0.6 ? 0.02 : 0.1;
    var k = ri(r, 3, 28);
    var reading = Math.round(k * div * 100) / 100;
    var fmt = range === 0.6 ? '0~0.6 A' : '0~3 A';
    return {
      id: 'read.ammeter', kind: 'ammeter', title: '电流表读数',
      prompt: '如图是电流表的表盘（表盘上有 0~0.6 A 和 0~3 A 两个量程的刻度）。现在使用的是 ' + fmt + ' 量程，指针位置如图。',
      fields: [
        { type: 'num', label: '量程 =', ans: range, unit: 'A' },
        { type: 'num', label: '分度值 =', ans: div, unit: 'A' },
        { type: 'num', label: '读数 =', ans: reading, unit: 'A' }
      ],
      tip: '分度值 = 量程 ÷ 大格数；读数 = 小格数 × 分度值。',
      explain: ['使用的量程是 ' + fmt + '。', '0~' + range + ' A 一共 30 个小格，分度值 = ' + range + ' ÷ 30 = ' + fmtNum(div) + ' A。', '指针偏转 ' + k + ' 个小格，读数 = ' + k + ' × ' + fmtNum(div) + ' = ' + fmtNum(reading) + ' A。'],
      fig: { type: 'ammeter', range: range, reading: reading }, figBefore: true,
      kp: ['电流表', '读数']
    };
  }

  /* 电压表读数：0~3 V / 0~15 V，共 30 小格，分度值 0.1 / 0.5 V */
  function genReadVoltmeter(r) {
    var range = pick(r, [3, 15]);
    var div = range === 3 ? 0.1 : 0.5;
    var k = ri(r, 3, 28);
    var reading = Math.round(k * div * 100) / 100;
    var fmt = range === 3 ? '0~3 V' : '0~15 V';
    return {
      id: 'read.voltmeter', kind: 'voltmeter', title: '电压表读数',
      prompt: '如图是电压表的表盘（表盘上有 0~3 V 和 0~15 V 两个量程的刻度）。现在使用的是 ' + fmt + ' 量程，指针位置如图。',
      fields: [
        { type: 'num', label: '量程 =', ans: range, unit: 'V' },
        { type: 'num', label: '分度值 =', ans: div, unit: 'V' },
        { type: 'num', label: '读数 =', ans: reading, unit: 'V' }
      ],
      tip: '分度值 = 量程 ÷ 大格数；读数 = 小格数 × 分度值。',
      explain: ['使用的量程是 ' + fmt + '。', '0~' + range + ' V 一共 30 个小格，分度值 = ' + range + ' ÷ 30 = ' + fmtNum(div) + ' V。', '指针偏转 ' + k + ' 个小格，读数 = ' + k + ' × ' + fmtNum(div) + ' = ' + fmtNum(reading) + ' V。'],
      fig: { type: 'voltmeter', range: range, reading: reading }, figBefore: true,
      kp: ['电压表', '读数']
    };
  }

  function genReadThermometer(r) {
    var lo = -10, hi = 110, div = 1;
    var reading = ri(r, -8, 108);
    return {
      id: 'read.thermometer', kind: 'thermometer', title: '温度计读数',
      prompt: '如图是温度计的刻度（单位 ℃）。把它放在被测液体中，液面位置如图。',
      fields: [
        { type: 'num', label: '量程上限 =', ans: hi, unit: '℃' },
        { type: 'num', label: '分度值 =', ans: div, unit: '℃' },
        { type: 'num', label: '读数 =', ans: reading, unit: '℃' }
      ],
      tip: '先看 0℃ 在哪，再往上看正数、往下看负数；分度值是最小一格代表的值。',
      explain: ['这支温度计的最低刻度是 ' + lo + '℃，最高刻度是 ' + hi + '℃，量程上限是 ' + hi + '℃。', '每一小格代表 ' + div + '℃，分度值 = ' + div + '℃。', '液面在第 ' + (reading - lo) + ' 小格处，读数 = ' + reading + '℃。'],
      fig: { type: 'thermometer', lo: lo, hi: hi, reading: reading }, figBefore: true,
      kp: ['温度计', '读数']
    };
  }

  function genReadSpring(r) {
    var max = 5, div = 0.2;
    var k = ri(r, 2, 24);
    var reading = Math.round(k * div * 10) / 10;
    return {
      id: 'read.spring', kind: 'spring', title: '弹簧测力计读数',
      prompt: '如图是弹簧测力计的刻度盘，指针位置如图。',
      fields: [
        { type: 'num', label: '量程 =', ans: max, unit: 'N' },
        { type: 'num', label: '分度值 =', ans: div, unit: 'N' },
        { type: 'num', label: '读数 =', ans: reading, unit: 'N' }
      ],
      tip: '量程看最大刻度，分度值看最小一格；读数 = 小格数 × 分度值。',
      explain: ['最大刻度是 ' + max + ' N，所以量程是 0~' + max + ' N。', '0~' + max + ' N 共 ' + Math.round(max / div) + ' 个小格，分度值 = ' + max + ' ÷ ' + Math.round(max / div) + ' = ' + fmtNum(div) + ' N。', '指针指在第 ' + k + ' 小格，读数 = ' + k + ' × ' + fmtNum(div) + ' = ' + fmtNum(reading) + ' N。'],
      fig: { type: 'spring', max: max, div: div, reading: reading }, figBefore: true,
      kp: ['弹簧测力计', '读数']
    };
  }

  /* ================= 第12周补题：作业卷暴露的断点 =================
     分子动理论 / 图像 / 能量转化 / 电路角色 / 验电器 / 滑动变阻器 /
     比热容比较 / 导线对折 / 热机效率 / 熔化热 / 功率 / 双量程读数    */
  function genModelDiffusion(r) {
    var hot = ri(r, 0, 1) === 1;
    if (hot) {
      return {
        id: 'model.diffusion', kind: 'diffusion', title: '温度越高扩散越快',
        prompt: '同时向等质量的冷水和热水中各滴一滴红墨水，热水中更快整杯变红。这一现象说明（　）',
        fields: [choiceField(r, '温度越高，分子无规则运动越剧烈',
          ['热水分子之间存在斥力', '热水分子的间距比冷水大', '分子只有在热水中才会运动'])],
        tip: '扩散快慢反映分子运动的剧烈程度；温度越高，分子无规则运动越剧烈。',
        explain: ['两杯水只有温度不同，是控制变量实验。', '热水扩散更快 → 温度越高，分子无规则运动越剧烈。'],
        fig: { type: 'particle', mode: 'diffuse', hot: true }, figBefore: true,
        kp: ['分子动理论', '扩散现象']
      };
    }
    return {
      id: 'model.diffusion', kind: 'diffusion', title: '扩散说明什么',
      prompt: '打开榴莲包装后，香味很快充满整个房间。这一现象主要说明（　）',
      fields: [choiceField(r, '分子在不停地做无规则运动',
        ['物质只能由分子构成', '分子之间存在引力', '分子之间没有间隙'])],
      tip: '闻到气味=扩散现象；扩散只说明分子在运动，不能直接说明引力或间隙。',
      explain: ['香味分子从浓度高处运动到浓度低处，扩散到整个房间。', '这是扩散现象，说明分子在永不停息地做无规则运动。'],
      fig: { type: 'particle', mode: 'diffuse', hot: false }, figBefore: true,
      kp: ['分子动理论', '扩散现象']
    };
  }

  function genModelInterforce(r) {
    var repel = ri(r, 0, 1) === 1;
    if (repel) {
      return {
        id: 'model.interforce', kind: 'interforce', title: '液体难压缩',
        prompt: '注射器里封一定量水，用手推活塞很难把水压缩。这主要是因为（　）',
        fields: [choiceField(r, '分子间距离变小时表现为斥力',
          ['分子间有空隙', '分子在不停地运动', '分子间表现为引力'])],
        tip: '「很难压缩」想斥力；「拉不断、粘得住」想引力。',
        explain: ['水分子已经靠得很近，再压近时分子间的斥力急剧增大。', '所以液体很难被压缩，而不是因为分子静止或没有空隙。'],
        fig: { type: 'particle', mode: 'repel' }, figBefore: true,
        kp: ['分子动理论', '分子间作用力']
      };
    }
    return {
      id: 'model.interforce', kind: 'interforce', title: '露珠与铅块',
      prompt: '清晨叶子下方的露珠不易掉落；两个表面磨平的铅块压紧后能吊起重物。这些现象说明（　）',
      fields: [choiceField(r, '分子间存在引力',
        ['分子间只有斥力', '分子停止了运动', '分子之间没有空隙'])],
      tip: '分子间同时存在引力和斥力；距离略大表现为引力，距离很小时表现为斥力。',
      explain: ['水分子与叶面分子、铅块接触面分子相互吸引。', '所以表现为引力，能把物体「拉住」。'],
      fig: { type: 'particle', mode: 'attract' }, figBefore: true,
      kp: ['分子动理论', '分子间作用力']
    };
  }

  function genModelPhaseGraph(r) {
    var v = ri(r, 0, 2);
    if (v === 2) {
      return {
        id: 'model.phasegraph', kind: 'phasegraph', title: '冰熔化的三段图像',
        prompt: '把 500 g 冰放进容器用酒精灯均匀加热，测得的温度—时间图像中出现了一段水平（温度不变）的部分。已知 c水 = 4.2×10³ J/(kg·℃)。下列说法正确的是（　）',
        fields: [choiceField(r, '水平段物质继续吸热、温度不变、内能增大',
          ['水平段物质不吸热，内能也不变', '冰没有固定熔点，属于非晶体', '水平段吸收的热量可以直接用 Q = cmΔt 算出来'])],
        tip: '图像三段各有分工：上升段用 Q = cmΔt；水平段是熔化，吸热但不升温，不能用 Q = cmΔt。',
        explain: ['第一段升温：固态冰吸热、温度升高。',
                  '水平段是熔化过程：继续吸热，温度停在熔点 0℃ 不变，内能增大。',
                  '熔化吸的热用于改变状态，不能用 Q = cmΔt（那条式子只管同一种状态下的升温）。'],
        fig: { type: 'phasegraph', flat: true }, figBefore: true,
        kp: ['内能', '物态变化', '比热容']
      };
    }
    var crystal = v === 1;
    if (crystal) {
      return {
        id: 'model.phasegraph', kind: 'phasegraph', title: '晶体熔化曲线',
        prompt: '如图是某物质加热时温度随时间变化的图像。BC 段温度不变，关于这段过程说法正确的是（　）',
        fields: [choiceField(r, '物质继续吸热，内能增大',
          ['物质不吸热，内能不变', '物质已经全部变成气态', '该物质一定是非晶体'])],
        tip: '晶体熔化：持续吸热、温度不变、内能增大；有固定熔点。',
        explain: ['BC 段是熔化过程，加热器一直在供热。', '温度不变但内能增大——吸收的热量用来改变分子势能。', '有平台说明有固定熔点，是晶体。'],
        fig: { type: 'phasegraph', flat: true }, figBefore: true,
        kp: ['内能', '物态变化']
      };
    }
    return {
      id: 'model.phasegraph', kind: 'phasegraph', title: '非晶体曲线',
      prompt: '如图是某物质加热时温度随时间变化的图像：全程没有温度不变的平台。据此可判断（　）',
        fields: [choiceField(r, '该物质可能是非晶体',
          ['该物质一定是晶体', '熔化过程中温度保持不变', '该物质一定没有熔化'])],
        tip: '非晶体没有固定熔点，加热时温度持续升高。',
        explain: ['图像没有水平段，说明没有固定熔点。', '玻璃、松香、沥青是非晶体；冰、海波、金属是晶体。'],
        fig: { type: 'phasegraph', flat: false }, figBefore: true,
        kp: ['内能', '物态变化']
      };
  }

  function genModelEnergy(r) {
    var v = ri(r, 0, 4);
    if (v === 0) {
      return {
        id: 'model.energy', kind: 'energy', title: '充电与供电',
        prompt: '太阳能电池板给蓄电池充电，蓄电池再给小风扇供电。关于能量转化，正确的是（　）',
        fields: [choiceField(r, '充电：电能→化学能；供电：化学能→电能',
          ['充电：化学能→电能；供电：电能→化学能', '充电和供电都是化学能→电能', '太阳能电池板把电能转化为太阳能'])],
        tip: '蓄电池充电是「存进去」：电能变化学能；放电是「取出来」：反过来。',
        explain: ['太阳能电池板先把太阳能转化为电能。', '充电时电能转化为化学能储存；供电时化学能转化为电能，风扇再把电能转化为机械能。'],
        fig: { type: 'battery', n: 2 }, figBefore: true,
        kp: ['能量守恒', '能量转化']
      };
    }
    if (v === 1) {
      return {
        id: 'model.energy', kind: 'energy', title: '热机效率看哪一块',
        prompt: '燃料完全燃烧释放的能量中，一部分变成有用机械能，其余随废气、散热和摩擦损失。热机效率是（　）',
        fields: [choiceField(r, '有用机械能 / 燃料完全燃烧放出的总能量',
          ['废气带走的能量 / 总能量', '总能量 / 有用机械能', '摩擦损失 / 有用机械能'])],
        tip: 'η = W有用 / Q放，分子是有用的那一份，分母是燃料放出的总能量。',
        explain: ['效率永远小于 1：损失不可避免。', '废气、散热、摩擦都属于损失，不能放进分子。'],
        kp: ['热机效率', '能量守恒']
      };
    }
    if (v === 3) {
      return {
        id: 'model.energy', kind: 'energy', title: '抽水蓄能：电能与机械能',
        prompt: '抽水蓄能电站：用电低谷时用多余的电把水从下水库抽到上水库；用电高峰时放水发电。下列说法正确的是（　）',
        fields: [choiceField(r, '蓄能时电能→水的机械能；发电时水的机械能→电能',
          ['蓄能时水的机械能→电能；发电时电能→水的机械能', '蓄能和发电都只是电能→机械能', '蓄能过程能量凭空减少，所以不划算'])],
        tip: '抽水 = 把电能存成水的重力势能；放水 = 把势能换回电能。能量总量守恒，只是形式在变。',
        explain: ['蓄能：电动机带动水泵把水抽高，电能转化为水的机械能（重力势能）。',
                  '发电：水从高处流下推动水轮机，水的机械能转化为电能。',
                  '落差越大（h 越大），同质量的水储存的 E = mgh 越多，蓄能和发电都更划算。'],
        kp: ['能量守恒', '能量转化']
      };
    }
    if (v === 4) {
      return {
        id: 'model.energy', kind: 'energy', title: '充电中的蓄电池是用电器',
        prompt: '某太阳能路灯白天用太阳能电池板给蓄电池充电。充电过程中，蓄电池在电路中相当于（　）',
        fields: [choiceField(r, '用电器', ['电源', '开关', '导线'])],
        tip: '充电时电能被消耗、存进电池 → 用电器；放电对外供电时才是电源。',
        explain: ['判断元件角色看能量流向：消耗电能、把电能转化储存起来的是用电器。',
                  '充电时蓄电池消耗电能（转为化学能），所以相当于用电器。',
                  '放电时它把化学能转为电能向外供电，这时才是电源。',
                  '同一条：太阳能电池板永远是电源。'],
        kp: ['电路', '用电器', '元件角色']
      };
    }
    return {
      id: 'model.energy', kind: 'energy', title: '元件角色判断',
      prompt: '室外监控侧方的太阳能电池板为监控系统供电。在电路中，太阳能电池板相当于（　）',
      fields: [choiceField(r, '电源', ['用电器', '开关', '导线'])],
      tip: '对外供电的是电源，消耗电能的是用电器；充电中的蓄电池是用电器，放电中的蓄电池是电源。',
      explain: ['太阳能电池板把太阳能转化为电能并向外供电。', '提供电能的元件就是电源。'],
      fig: { type: 'battery', n: 1 }, figBefore: true,
      kp: ['电路', '电源']
    };
  }

  function genModelElectroscope(r) {
    var flow = ri(r, 0, 1) === 1;
    if (flow) {
      return {
        id: 'model.electroscope', kind: 'electroscope', title: '接触瞬间的电子与电流',
        prompt: '用丝绸摩擦过的玻璃棒（带正电）接触不带电的验电器金属球，金属箔张开。接触瞬间（　）',
        fields: [choiceField(r, '自由电子向上定向移动，电流方向向下',
          ['自由电子向下定向移动，电流方向向上', '摩擦过程创造出了新的电荷', '两片金属箔带异种电荷'])],
        tip: '金属中定向移动的是自由电子；规定电流方向与电子移动方向相反。',
        explain: ['玻璃棒带正电，接触时验电器中的自由电子向上转移到玻璃棒。',
                  '自由电子向上，所以电流方向向下；两片金属箔都带正电，同种电荷相斥而张开。'],
        fig: { type: 'charge', mode: 'touch' }, figBefore: true,
        kp: ['电荷', '电流方向']
      };
    }
    return {
      id: 'model.electroscope', kind: 'electroscope', title: '验电器为什么张开',
      prompt: '验电器的金属箔带电后张开，原因是（　）',
      fields: [choiceField(r, '两片金属箔带同种电荷，相互排斥',
        ['两片金属箔带异种电荷，相互排斥', '两片金属箔带异种电荷，相互吸引', '金属箔不带电，被空气吹开'])],
      tip: '验电器只能检验是否带电；张开说明带电，不能判断带正电还是负电。',
      explain: ['电荷从金属球经金属杆传到两片金属箔。', '两片金属箔带同种电荷，相互排斥而张开。'],
      fig: { type: 'charge', mode: 'touch' }, figBefore: true,
      kp: ['电荷', '相互作用']
    };
  }

  function genModelRheostat(r) {
    var v = ri(r, 0, 2);
    if (v === 1) {
      return {
        id: 'model.rheostat', kind: 'rheostat', title: '滑动变阻器接哪两个接线柱',
        prompt: '要求「向左移动滑片时，滑动变阻器接入电路的阻值变大」。变阻器应接入的两个接线柱是（　）',
        fields: [choiceField(r, '右下接线柱和右上接线柱',
          ['左下接线柱和右上接线柱', '左上接线柱和右上接线柱（都接上面）', '左下接线柱和右下接线柱（都接下面）'])],
        tip: '一上一下接线才起变阻作用，且接入的是「下接线柱到滑片」这一段；离下接线柱越远电阻越大。',
        explain: ['滑动变阻器必须一上一下接线才起变阻作用；两个都接下面，电阻丝全部接入，滑片不起作用。',
                  '接右下接线柱时，接入的是右端到滑片这一段。',
                  '滑片向左移动，这一段变长、电阻变大，符合要求。'],
        kp: ['滑动变阻器', '接线柱']
      };
    }
    if (v === 2) {
      return {
        id: 'model.rheostat', kind: 'rheostat', title: '踏板调速：变阻器接法',
        prompt: '电动汽车用「踏板带动滑片」改变变阻器阻值，从而控制通过电动机的电流：踩下踏板车速变大。符合要求的模拟电路是（　）',
        fields: [choiceField(r, '变阻器与电动机串联，踏板踩下时接入电阻变小',
          ['变阻器与电动机并联，踏板踩下时接入电阻变小', '变阻器与电动机串联，踏板踩下时接入电阻变大', '变阻器与电动机并联，踏板踩下时接入电阻变大'])],
        tip: '要改变通过用电器的电流，变阻器必须与它串联；再按「踩下→电流变大→电阻变小」定方向。',
        explain: ['串联才能让变阻器改变通过电动机的电流；并联只改变自身支路电流，管不到电动机。',
                  '踩下踏板要求车速变大，即电流变大；电压不变时电阻要变小。',
                  '所以选「串联 + 踩下时接入电阻变小」的接法。'],
        kp: ['滑动变阻器', '动态电路', '欧姆定律']
      };
    }
    return {
      id: 'model.rheostat', kind: 'rheostat', title: '滑片移动与灯泡亮暗',
      prompt: '串联电路中，滑动变阻器接入的是「左下接线柱 + 滑片」这一段。滑片向右移动时（　）',
      fields: [choiceField(r, '接入电阻变大，灯泡变暗',
          ['接入电阻变小，灯泡变亮', '接入电阻不变，灯泡亮度不变', '灯泡被短路，立即熄灭'])],
      tip: '滑动变阻器看「下面接了哪个接线柱」：离它越远，接入电阻越大。',
      explain: ['接左下接线柱时，真正接入电路的是左端到滑片之间的电阻丝。',
                '滑片向右移动，这段电阻丝变长，接入电阻变大。',
                '总电阻变大 → 电流变小 → 灯泡变暗。'],
      kp: ['滑动变阻器', '动态电路']
    };
  }

  function genAmountCompare(r) {
    var dtA = pick(r, [40, 50, 60]), dtB = pick(r, [10, 15, 20, 25, 30]);
    if (dtA <= dtB) dtA = dtB * 2;
    var frac = dtA / dtB;
    var ratio = Math.round(frac * 100) / 100;
    return {
      id: 'amount.ccompare', kind: 'ccompare', title: '比热容比较（Q、m 相同）',
      prompt: '质量相同的 a、b 两种液体吸收相同热量，a 升温 ' + dtA + '℃，b 升温 ' + dtB + '℃。由 Q = cmΔt 可知（　）',
      fields: [
        choiceField(r, 'cₐ < cᵦ', ['cₐ > cᵦ', 'cₐ = cᵦ', '无法比较']),
        { type: 'num', label: 'cᵦ 是 cₐ 的几倍（填数字）', ans: ratio, tol: 0.01 }
      ],
      tip: 'Q、m 相同时 c 与 Δt 成反比：升温多的比热容小。',
      explain: ['c = Q/(mΔt)，Q、m 相同，所以比热容与升温成反比。',
                'Δtₐ=' + dtA + '℃ > Δtᵦ=' + dtB + '℃，所以 cₐ < cᵦ，cᵦ/cₐ = ' + fmtNum(ratio) + '。'],
      kp: ['比热容', '控制变量']
    };
  }

  function genAmountWireFold(r) {
    return {
      id: 'amount.resfold', kind: 'resfold', title: '导线对折后 R 怎么变',
      prompt: '粗细均匀的合金导线电阻为 R₁；把它对折后接入电路，电阻为 R₂。对折同时改变了哪两个量？',
      fields: [
        choiceField(r, '长度减半、横截面积加倍', ['长度加倍、横截面积减半', '长度和横截面积都减半', '长度和横截面积都不变']),
        choiceField(r, 'R₂ = R₁ / 4', ['R₂ = R₁ / 2', 'R₂ = 2R₁', 'R₂ = R₁'])
      ],
      tip: 'R = ρL/S：对折让 L 减半、S 加倍，两个因素都让电阻变小，结果是 1/4。',
      explain: ['设原导线长 L、横截面积 S，R₁ = ρL/S。', '对折后长度 L/2，两段并联相当于横截面积 2S。',
                'R₂ = ρ(L/2)/(2S) = R₁/4。'],
      fig: { type: 'wirefold' }, figBefore: true,
      kp: ['电阻', '决定因素']
    };
  }

  function genCalcHeatEngine(r) {
    var Q = pick(r, [2e7, 4e7, 5e7, 8e7]);
    var eta = pick(r, [20, 25, 30, 40]);
    var W = Q * eta / 100;
    return {
      id: 'calc.heatengineeff', kind: 'heatengineeff', title: '热机效率 η = W有用/Q放',
      prompt: '某热机完全燃烧燃料放出 ' + fmtNum(Q) + ' J 热量，效率为 ' + eta + '%。求对外做的有用功 W。',
      fields: [
        choiceField(r, 'η = W有用 / Q放', ['η = Q放 / W有用', 'η = W有用 × Q放', 'η = Q放 − W有用'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：Q放 =', ans: Q, tol: 1 },
        { type: 'num', label: '第 3 步 代入：W有用 =', ans: W, tol: 1 }
      ],
      tip: '效率乘总量得有用量：W有用 = ηQ放；算百分数时 η 要除以 100。',
      explain: ['η = ' + eta + '% = ' + fmtNum(eta / 100) + '。',
                'W有用 = ηQ放 = ' + fmtNum(eta / 100) + ' × ' + fmtNum(Q) + ' = ' + fmtNum(W) + ' J。'],
      kp: ['热机效率', '计算']
    };
  }

  function genCalcFusion(r) {
    /* 参数要让 λ 落在中学教材量级（冰 3.34×10⁵、本卷第13题 7.2×10⁴ J/kg）：
       300~600 W × 60~120 s × 0.2~0.5 kg → λ = 3.6×10⁴~3.6×10⁵ J/kg */
    var P = pick(r, [300, 400, 500, 600]);
    var t = pick(r, [60, 90, 120]);
    var m = pick(r, [0.2, 0.3, 0.4, 0.5]);
    var Q = P * t, lam = Q / m;
    return {
      id: 'calc.fusionheat', kind: 'fusionheat', title: '熔化热 λ = Q/m',
      prompt: '加热器功率 ' + P + ' W，晶体熔化持续 ' + t + ' s，质量 ' + fmtNum(m) + ' kg。求熔化过程吸收的热量和熔化热 λ。',
      fields: [
        { type: 'num', label: '第 1 步 熔化吸热 Q = Pt（J）', ans: Q, tol: 1 },
        { type: 'num', label: '第 2 步 熔化热 λ = Q/m（J/kg）', ans: lam, tol: 1 }
      ],
      tip: '加热器稳定工作时 Q = Pt；熔化热是「同温度固→液吸收的热量 / 质量」。',
      explain: ['Q = Pt = ' + P + '×' + t + ' = ' + fmtNum(Q) + ' J。',
                'λ = Q/m = ' + fmtNum(Q) + ' ÷ ' + fmtNum(m) + ' = ' + fmtNum(lam) + ' J/kg。'],
      kp: ['内能', '物态变化', '计算']
    };
  }

  function genCalcPowerDrive(r) {
    var mTon = pick(r, [1.5, 2, 2.5, 3]);
    var v = pick(r, [20, 25, 30, 36]);
    var fN = mTon * 1000 * 10 * 0.1;
    var P = fN * v;
    return {
      id: 'calc.powerdrive', kind: 'powerdrive', title: '匀速行驶 P = Fv',
      prompt: '质量 ' + fmtNum(mTon) + ' t 的电动汽车以 ' + v + ' m/s 匀速行驶，阻力是车重的 0.1 倍（g 取 10 N/kg）。求行驶功率。',
      fields: [
        { type: 'num', label: '第 1 步 阻力 f =', ans: fN, unit: 'N', tol: 1 },
        { type: 'num', label: '第 2 步 匀速牵引力 F =', ans: fN, unit: 'N', tol: 1 },
        { type: 'num', label: '第 3 步 功率 P = Fv（W）', ans: P, tol: 1 }
      ],
      tip: '匀速时牵引力等于阻力；P = W/t = Fs/t = Fv，速度必须用 m/s。',
      explain: ['G = mg = ' + fmtNum(mTon * 1000) + '×10 = ' + fmtNum(mTon * 10000) + ' N。',
                'f = 0.1G = ' + fmtNum(fN) + ' N；匀速 → F = f。',
                'P = Fv = ' + fmtNum(fN) + '×' + v + ' = ' + fmtNum(P) + ' W。'],
      kp: ['功率', '计算']
    };
  }

  function genReadDualRange(r) {
    /* 读数必须落在表盘分度上：0~3 V 每格 0.1 V、0~15 V 每格 0.5 V；
       0~0.6 A 每格 0.02 A、0~3 A 每格 0.1 A（svgMeterDial 共 30 格） */
    var volt = ri(r, 0, 1) === 1;
    var small = volt ? pick(r, [0.6, 0.9, 1.2, 1.5]) : pick(r, [0.12, 0.24, 0.36, 0.48]);
    var big = Math.round(small * 5 * 100) / 100;
    return {
      id: 'read.dualrange', kind: 'dualrange', title: '同一指针，两个量程',
      prompt: (volt ? '电压表' : '电流表') + '指针位置如图。若按 ' + (volt ? '0~3 V' : '0~0.6 A') + ' 量程读数是 ' + fmtNum(small) + '，那么按 ' + (volt ? '0~15 V' : '0~3 A') + ' 量程读数是多少？',
      fields: [
        { type: 'num', label: '大量程读数', ans: big, unit: volt ? 'V' : 'A', tol: 0.01 },
        { type: 'num', label: '两个量程读数之比（大 / 小，填数字）', ans: 5, tol: 0.01 }
      ],
      tip: '表盘同一指针位置：0~15 V 是 0~3 V 的 5 倍；0~3 A 是 0~0.6 A 的 5 倍。',
      explain: ['先看接的是哪个量程，再按对应刻度读数。',
                '大小量程满偏值之比为 5，所以同一指针位置读数也相差 5 倍。'],
      fig: volt ? { type: 'voltmeter', range: 15, reading: big } : { type: 'ammeter', range: 3, reading: big },
      figBefore: true,
      kp: ['电表', '读数']
    };
  }

  /* ---------- 电路故障判断（第13周 B 卷第 9 题） ---------- */
  function genModelFault(r) {
    var v = ri(r, 0, 3);
    if (v === 0) {
      return {
        id: 'model.fault', kind: 'fault', title: '两表都没示数：断在哪',
        prompt: '两灯串联，电流表串在电路中，电压表并联在 L₁ 两端。闭合开关后，电流表指针不偏转，电压表指针也不动。故障可能是（　）',
        fields: [choiceField(r, '灯 L₂ 的灯丝断了',
          ['灯 L₁ 的灯丝断了', '灯 L₁ 的接线短路', '灯 L₂ 的接线短路'])],
        tip: '电流表无示数先判「断路」；电压表也没示数，说明与它并联的元件是通的，断点在另一边。',
        explain: ['电流表不偏转 → 电路中几乎没有电流，是断路（短路时电流反而大）。',
                  '电压表并联在 L₁ 两端也没有示数，说明 L₁ 是通的、只是没有电流经过它。',
                  '所以断点在串联的另一只灯 L₂ 上。'],
        kp: ['电路', '故障', '电表']
      };
    }
    if (v === 1) {
      return {
        id: 'model.fault', kind: 'fault', title: '电压表示数=电源电压：断在哪',
        prompt: '两灯串联，电压表并联在 L₁ 两端。闭合开关后两灯都不亮，电流表几乎无示数，电压表示数接近电源电压。故障可能是（　）',
        fields: [choiceField(r, '灯 L₁ 的灯丝断了',
          ['灯 L₂ 的灯丝断了', '灯 L₁ 被短路', '灯 L₂ 被短路'])],
        tip: '电压表示数接近电源电压 = 它与电源之间是通的、断点就在它并联的那个元件上。',
        explain: ['电流表几乎无示数 → 电路断路。',
                  '电压表示数接近电源电压，说明电压表的两个接线柱经过电源是通的，断点正好在它并联的 L₁ 内部。',
                  '此时没有电流通过灯，所以两灯都不亮。'],
        kp: ['电路', '故障', '电压表']
      };
    }
    if (v === 3) {
      return {
        id: 'model.fault', kind: 'fault', title: '电源短路：导线直连两极',
        prompt: '用一根导线把一节干电池的正、负极直接连起来，导线和电池很快发烫。关于这个电路，正确的是（　）',
        fields: [choiceField(r, '属于电源短路，电路中电流很大',
          ['属于通路，是电路正常工作的状态', '属于开路，导线中没有电流', '属于短路，所以导线中没有电流'])],
        tip: '导线直连两极 = 电源短路；电阻极小 → 电流极大，不是「没有电流」。',
        explain: ['不经过用电器、导线直接接在电源两极，叫电源短路。',
                  '导线电阻极小，由 I = U/R 可知电流很大，导线和电池发热，可能烧坏电源。',
                  '「短路」是电流过大，不是没有电流；没有电流的是开路（断路）。'],
        kp: ['电路', '短路', '欧姆定律']
      };
    }
    return {
      id: 'model.fault', kind: 'fault', title: '有电流、某灯不亮：谁被短路',
      prompt: '两灯串联，闭合开关后电流表有明显示数，L₂ 正常发光，L₁ 不亮。原因可能是（　）',
      fields: [choiceField(r, '灯 L₁ 被短路',
        ['灯 L₁ 的灯丝断了', '灯 L₂ 被短路', '灯 L₂ 的灯丝断了'])],
      tip: '有电流 = 不断路；某灯不亮而其他灯正常工作，多半是这只灯被短路（两端电压为 0）。',
      explain: ['电流表有明显示数，说明电路是通的，不是断路。',
                'L₁ 不亮但 L₂ 正常发光，说明电流绕过了 L₁，即 L₁ 被短路。',
                '短路后 L₁ 两端电压为 0，所以它不发光。'],
      kp: ['电路', '故障', '短路']
    };
  }

  /* ---------- 省力/费力杠杆与杆秤（第13周 A 卷第 4 题、B 卷第 13(4) 题） ---------- */
  function genModelLevertype(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      return {
        id: 'model.levertype', kind: 'levertype', title: '哪种工具是省力杠杆',
        prompt: '食品夹、筷子、核桃夹、鱼竿，按正常使用方式，属于省力杠杆的是（　）',
        fields: [choiceField(r, '核桃夹',
          ['食品夹', '筷子', '鱼竿'])],
        tip: '动力臂 > 阻力臂才省力：手离支点远、被夹的东西离支点近。',
        explain: ['食品夹、筷子、鱼竿使用时手都在靠近支点的那一端，动力臂小于阻力臂，是费力杠杆（换来省距离）。',
                  '核桃夹的转轴在中间，手握的一端离转轴远、核桃离转轴近，动力臂大于阻力臂，是省力杠杆。'],
        kp: ['杠杆', '杠杆分类']
      };
    }
    if (v === 1) {
      return {
        id: 'model.levertype', kind: 'levertype', title: '杆秤提纽：提哪边称得重',
        prompt: '杆秤有两个提纽 B、C，B 离秤钩更近。要用它称更重的物体，应该（　）',
        fields: [choiceField(r, '提 B 处的提纽',
          ['提 C 处的提纽', '提 B、C 都一样', '必须把秤砣换成更轻的'])],
        tip: '提纽越靠近秤钩，重物的力臂越短，同样重的秤砣就能平衡更重的物体。',
        explain: ['杆秤平衡时：物重 × 物臂 = 秤砣重 × 砣臂。',
                  '提 B 时物臂更短，秤砣可以移到更远（砣臂更大），所以能称更大的质量。',
                  '这就是杆秤把提纽做成两个的原因：一个称小质量、一个称大质量。'],
        kp: ['杠杆', '杠杆平衡']
      };
    }
    return {
      id: 'model.levertype', kind: 'levertype', title: '等臂杠杆的特点',
      prompt: '天平是等臂杠杆。它的特点是（　）',
      fields: [choiceField(r, '既不省力也不省距离，只能用来测质量',
        ['省力但费距离', '费力但省距离', '既省力又省距离'])],
      tip: '等臂杠杆 F₁l₁ = F₂l₂ 且 l₁ = l₂ → F₁ = F₂：不省力也不费力，用来「比多少」。',
      explain: ['天平两臂等长，动力臂 = 阻力臂。',
                '由 F₁l₁ = F₂l₂ 得 F₁ = F₂，所以既不省力也不省距离。',
                '它的用处是比较质量，不是省力。'],
      kp: ['杠杆', '杠杆分类']
    };
  }

  /* ---------- 热学概念辨析（第13周 A 卷第 1、3、12 题） ---------- */
  function genModelConcept(r) {
    var v = ri(r, 0, 7);
    if (v === 0) {
      return {
        id: 'model.concept', kind: 'concept', title: '热传递传的是热量',
        prompt: '关于温度、热量和内能，下列说法正确的是（　）',
        fields: [choiceField(r, '发生热传递时，传递的是热量，不是温度',
          ['热传递时温度从高温物体传到低温物体', '温度高的物体含有的热量多', '物体温度不变，内能一定不变'])],
        tip: '热量是过程量（传了多少），温度是状态量；「传递温度」「含有热量」都是错句。',
        explain: ['热传递时，热量从高温物体传到低温物体，温度并不会「传过去」。',
                  '热量只在传递过程中才有意义，不能说「含有多少热量」。',
                  '晶体熔化时温度不变，但一直在吸热、内能增大，所以温度不变内能也可能变。'],
        kp: ['温度', '热量', '内能']
      };
    }
    if (v === 1) {
      return {
        id: 'model.concept', kind: 'concept', title: '比热容跟什么有关',
        prompt: '关于比热容，下列说法正确的是（　）',
        fields: [choiceField(r, '比热容是物质本身的特性，与质量、温度、吸放热都无关',
          ['物质吸收的热量越多，比热容越大', '物体的质量越大，比热容越大', '物质的温度越高，比热容越大'])],
        tip: '比热容只由物质的种类和状态决定：一杯水和一桶水的比热容一样。',
        explain: ['c = Q/(mΔt) 是计算式，不是决定式。',
                  '同种物质（同状态）比热容不变，与吸放热多少、温度高低、质量大小都无关。',
                  '冰和水的比热容不同，是因为状态变了。'],
        kp: ['比热容']
      };
    }
    if (v === 2) {
      return {
        id: 'model.concept', kind: 'concept', title: '改变内能的两种方式',
        prompt: '下列现象中，与「两手相互摩擦，手心发热」改变内能方式相同的是（　）',
        fields: [choiceField(r, '用锤子反复敲打铁块，铁块变热',
          ['在炉旁烤火，身体变暖', '把热水倒进冷水里，水变温', '用暖水袋捂手，手变暖'])],
        tip: '搓、敲、压、弯 = 做功（机械能→内能）；烤、晒、捂、倒 = 热传递。',
        explain: ['搓手是克服摩擦做功，机械能转化为内能，属于做功改变内能。',
                  '敲打铁块同样是做功。',
                  '烤火、倒热水、暖水袋都是热量从高温物体传到低温物体，属于热传递。'],
        kp: ['改变内能的方式']
      };
    }
    if (v === 3) {
      return {
        id: 'model.concept', kind: 'concept', title: '温度降低，内能减小',
      prompt: '一杯热水逐渐冷却。关于它的内能，下列说法正确的是（　）',
      fields: [choiceField(r, '温度降低，分子热运动变慢，内能减小',
        ['温度降低，但内能不变', '内能先减小后增大', '温度降低，内能反而增大'])],
      tip: '同一物体：温度降低 → 分子热运动变慢 → 内能减小。',
      explain: ['内能由分子热运动的动能和分子势能决定。',
                '水温降低，分子无规则运动变慢，分子动能减小，所以内能减小。',
                '注意区分：内能减小是「结果」，热传递是「原因」。'],
      kp: ['内能', '温度']
      };
    }
    if (v === 4) {
      return {
        id: 'model.concept', kind: 'concept', title: '水比热容大：沿海温差小',
        prompt: '通常沿海地区比沙漠地区昼夜温差小，是因为与沙子相比，水具有较大的（　）',
        fields: [choiceField(r, '比热容', ['密度', '质量', '沸点'])],
        tip: '吸放相同热量时，比热容大的物质温度变化小：水白天升温慢、夜里降温也慢。',
        explain: ['沿海地区水多，沙漠地区沙石多。',
                  '水的比热容比沙石大：同样吸热或放热，水的温度变化更小。',
                  '所以沿海地区白天不太热、夜里不太冷，昼夜温差小。'],
        kp: ['比热容', '比热容的应用']
      };
    }
    if (v === 5) {
      return {
        id: 'model.concept', kind: 'concept', title: '电能与电功率别混',
        prompt: '顾客问：「这个充电宝能接 2600 W 的电磁炉正常工作吗？」客服答：「没问题，它有 4 kW·h，4 kW 的用电器都可以正常使用。」客服的说法（　）',
        fields: [choiceField(r, '混淆了电能和电功率：kW·h 是电能，能不能带动看功率（W）',
          ['完全正确：容量越大，能带的用电器功率越大', '混淆了电流和电功率', '混淆了电功和时间'])],
        tip: 'kW·h 是电能（做了多少功），W 是电功率（做功多快）；能不能带动大功率用电器，看输出功率。',
        explain: ['充电宝铭牌上的 kW·h 是储存的电能，不是电功率。',
                  '电磁炉 2600 W 指的是电功率：单位时间内消耗多少电能。',
                  '电能再多，输出功率不够也带不动大功率用电器；客服把「电能」当成了「电功率」。'],
        kp: ['电能', '电功率']
      };
    }
    if (v === 6) {
      return {
        id: 'model.concept', kind: 'concept', title: '热值与热机效率',
        prompt: '关于燃料的热值和热机，下列说法正确的是（　）',
        fields: [choiceField(r, '热机效率越高，做相同的有用功消耗的燃料越少',
          ['燃料燃烧得越充分，它的热值越大', '汽油机的压缩冲程把内能转化为机械能', '燃料燃烧放出的热量越多，热机的效率一定越高'])],
        tip: '热值是燃料本身的特性，只跟燃料种类有关；效率 = 有用功 ÷ 燃料放出的总热量。',
        explain: ['热值是 1 kg 燃料完全燃烧放出的热量，与燃烧是否充分无关。',
                  '压缩冲程活塞压缩气体做功，机械能转化为内能；做功冲程才是内能转化为机械能。',
                  '效率是有用功占总热量的比例：放出的热量多，比例不一定高。',
                  '效率高意味着同样的有用功只需要更少的燃料。'],
        kp: ['热值', '热机效率', '四冲程']
      };
    }
    return {
      id: 'model.concept', kind: 'concept', title: '亮度看实际功率',
      prompt: 'L₁ 比 L₂ 亮，测得通过 L₁ 的电流 I₁ = 0.02 A，通过 L₂ 的电流 I₂ = 0.3 A。下列说法正确的是（　）',
      fields: [choiceField(r, 'L₁ 的实际功率比 L₂ 的实际功率大',
        ['L₁ 两端的电压一定小于 L₂ 两端的电压', '工作相同的时间，L₁ 比 L₂ 消耗的电能少', '电流越大，灯泡一定越亮'])],
      tip: '亮度由实际功率决定：P = UI，电流小也可能功率大（电压更大）。',
      explain: ['灯的亮度由实际功率决定：L₁ 更亮，说明 P₁ > P₂。',
                'P = UI：I₁ < I₂ 而 P₁ > P₂，所以 U₁ 一定大于 U₂。',
                'W = Pt：相同时间内功率大的 L₁ 消耗的电能更多，不是更少。'],
      kp: ['电功率', '实际功率', '亮度']
    };
  }

  /* =====================================================================
     导航快速练习（2026-11-27《电流和电路、电压 电阻 欧姆定律》小测）
     判分只认答题卡（答题卡1 / 答题卡2）：卷面手写答案与参考答案一律不参与判定。
     计分口径：选择每题 2 分、填空每空 1 分、计算每问 2 分，合计 55 分；
     单位书写问题记在错因里，不重复扣分。模块不进「今日任务」，单独从页签进入。
     ===================================================================== */
  var NAV_QUIZ = {
    id: '2026-11-27-dianlu', date: '2026-11-27',
    name: '《电流和电路、电压 电阻 欧姆定律》练习',
    who: 'Z09 陶宸欣', basis: '答题卡1 + 答题卡2（参考答案仅用于核对考点，不用于判定本题得分）',
    rule: '选择每题 2 分；填空每空 1 分；计算每问 2 分；合计 55 分。只按答题卡作答判定，卷面手写答案不作为作答依据；单位书写不规范在错因中标注，不重复扣分。',
    score: { got: 24, total: 55, parts: [
      { name: '选择题', got: 8, total: 20 },
      { name: '填空题', got: 12, total: 31 },
      { name: '计算题', got: 4, total: 4 }
    ] },
    rightList: '选择 5、6、8、9；填空 11①、12①、13①、14①、16①②、17(1)①、17(2)、20①、21①、22②③；计算 24(1)(2)（数值正确，代入过程漏单位）。',
    diag: [
      '本次得分 24/55（44%）。答题卡判分：选择 8/20、填空 12/31、计算 4/4；第 24 题两问数值都算对了，思路是通的。',
      '电表与使用（第 10、12②③、17(1)②、18②）：电流表要串联在被测支路、电压表要并在被测元件两端；0～3 V 量程按 0.1 V 分度读；电阻箱读数要把单位 Ω 写清。',
      '滑动变阻器与电阻概念（第 16③、18①、19、20）：电阻是导体本身的性质，电压为 0 时阻值不变；加油浮标上升 → 接入电阻丝变短 → 阻值变小；电位器即滑动变阻器。',
      '串并联电流电压规律（第 22①、23、24）：串联电流处处相等；两表指针同位置时，0～3 A 量程读数是 0～0.6 A 的 5 倍；并联干路电流 = 各支路电流之和。',
      '电荷与电路基础（第 1、3、4、15、17(3)）：持续电流需要电源提供电压；摩擦起电是电子转移不是创造电荷；短路时导线中电流很大；电流方向按正电荷定向移动方向规定。',
      '书写规范（第 12③、24(1)(2)）：数值算对但 622 后单位不清、代入数字漏带 A/Ω/V，后续要把单位带进每一步。'
    ],
    rows: [
      { no: '1', part: '选择', got: 0, max: 2, mine: 'C', right: 'D', note: '持续电流必须有电源（电压）' },
      { no: '2', part: '选择', got: 0, max: 2, mine: 'A', right: 'D', note: '舒适温度约 23 ℃，不是 40 ℃' },
      { no: '3', part: '选择', got: 0, max: 2, mine: 'B', right: 'D', note: '丝绸摩擦后玻璃棒正电、丝绸负电' },
      { no: '4', part: '选择', got: 0, max: 2, mine: 'D', right: 'B', note: '短路电流很大，不是没有电流' },
      { no: '5', part: '选择', got: 2, max: 2, mine: 'A', right: 'A', note: '雾滴带负电相互排斥' },
      { no: '6', part: '选择', got: 2, max: 2, mine: 'D', right: 'D', note: '充电时汽车电池相当于用电器' },
      { no: '7', part: '选择', got: 0, max: 2, mine: 'D', right: 'B', note: '两灯串联，电压表测 L2' },
      { no: '8', part: '选择', got: 2, max: 2, mine: 'D', right: 'D', note: 'R = U/I = 4 V / 0.2 A = 20 Ω' },
      { no: '9', part: '选择', got: 2, max: 2, mine: 'B', right: 'B', note: '并联分流 I1 = 0.52 − 0.24 = 0.28 A' },
      { no: '10', part: '选择', got: 0, max: 2, mine: 'C', right: 'A', note: 'C 图电流表在干路，测的是总电流' },
      { no: '11', part: '填空', got: 1, max: 1, mine: '并', right: '并', note: '灯光不影响飞行，互不干扰' },
      { no: '12', part: '填空', got: 1, max: 3, mine: '1.5 / 14 / 622（单位不清）', right: '1.5 / 2.4 / 622 Ω', note: '②应读 2.4 V；③单位要写清' },
      { no: '13', part: '填空', got: 1, max: 2, mine: '正电荷 / 解析电路', right: '正电荷 / 定向移动', note: '②末两字写成了「电路」' },
      { no: '14', part: '填空', got: 1, max: 2, mine: '电流 / 电灯', right: '电流 / 用电器', note: '②按类别规范填「用电器」' },
      { no: '15', part: '填空', got: 0, max: 2, mine: '（空白）', right: '短路 / b', note: '导线直连电源两极 → 电源短路' },
      { no: '16', part: '填空', got: 2, max: 3, mine: '20 / 0.25 / 0', right: '20 / 0.25 / 20', note: '③电压为 0 时电阻仍是 20 Ω' },
      { no: '17', part: '填空', got: 2, max: 4, mine: '电源 / L1 / = / 毛衣到人体', right: '电源 / L2 / = / 人体到毛衣', note: 'V1 跨在 L2 两端；电流从人体到毛衣' },
      { no: '18', part: '填空', got: 0, max: 2, mine: '变大 / 电压表', right: '变小 / 电流表', note: '油量表串联，应由电流表改装' },
      { no: '19', part: '填空', got: 0, max: 2, mine: '电流表 / 大', right: '滑动变阻器 / 小', note: '接 B、C 顺时针 → 电阻变大、音量变小' },
      { no: '20', part: '填空', got: 1, max: 3, mine: '电流 / 电压 / 方向', right: '电流 / 欧姆 / 长度', note: '单位是欧姆；影响因素是长度' },
      { no: '21', part: '填空', got: 1, max: 2, mine: '2.5 / 4', right: '2.5 / 2', note: '乙线 U=10 V 对应 I=2 A' },
      { no: '22', part: '填空', got: 2, max: 3, mine: '方向 / 开关 / 绝缘体', right: '相等 / 开关 / 绝缘体', note: '串联彩灯电流处处相等' },
      { no: '23', part: '填空', got: 0, max: 2, mine: '3 / 1.5', right: '1 / 0.8', note: 'A1 读 0～3 A 量程：1 A；I1 = 1 − 0.2 = 0.8 A' },
      { no: '24', part: '计算', got: 4, max: 4, mine: '0.6 A / 3 V', right: '0.6 A / 3 V', note: '数值全对；代入数字漏带单位' }
    ]
  };

  function nvText(label, ans, accept, hint) {
    return { type: 'text', label: label, ans: ans, accept: accept || [ans], hint: hint || '填文字' };
  }
  function nvNum(label, ans, unit) {
    return { type: 'num', label: label, ans: ans, unit: unit };
  }

  /* 每道题 = 一个考点：group 区分基础/进阶；why/steps/traps/model 在练习页「不会 · 看详解」展开
     分组口径（2026-12-02 收紧）：按卷面题型——选择 / 填空 → 基础题，计算 → 进阶题。
     不按失分多少分，也不按主观难度；q07（串联+电压表对象）、q23（双量程读数）都是卷面填空/选择，
     原先放进进阶组没有依据，已移回基础组。 */
  var NAV_SPECS = [
    { id: 'q01', group: '基础题 · 该拿的分', name: '第 1 题 · 电流与电阻概念', ref: '1', refLabel: '11.27 第 1 题（错，选 C）', mine: 'C', right: 'D',
      prompt: '下列说法正确的是（　）',
      correct: '在闭合电路中要得到持续电流就必须有电压',
      wrongs: ['一段导体没有接入电路时电流为零，所以电阻也为零', '金属导体中自由电子只要运动就能形成电流', '电路中电荷定向移动的方向就是电流的方向'],
      explain: ['电阻是导体本身的性质，与是否接入电路无关。', '自由电子无规则热运动不形成电流，必须定向移动。', '电流方向规定为正电荷定向移动的方向；金属中电子定向移动方向与电流方向相反。'],
      kp: ['电流形成条件', '电阻是导体本身性质', '电流方向规定'],
      tip: '持续电流两条件：有电源（电压）+ 电路闭合。',
      learn: { tryIt: '「认模型」→ 验电器与电流方向；「认量」→ 串联电流处处相等', kp: '电流方向规定 + 电阻的决定因素',
        why: '把「电子运动」当成「电流」，把「电阻」当成「有电流才有」，都用生活直觉代替定义。',
        steps: ['电流是电荷的定向移动；无规则热运动不算。', '电流方向规定为正电荷定向移动方向，与金属中电子移动方向相反。', '电阻由材料、长度、横截面积（和温度）决定，与电压、电流、是否接入电路无关。'],
        traps: ['有电压不一定有电流，还要电路闭合。', '「电荷移动」四个字不够，必须是「定向」。'],
        model: 'I = U/R 只是计算式：R 是导体本身属性，不随 U、I 变化。' } },
    { id: 'q02', group: '基础题 · 该拿的分', name: '第 2 题 · 常见物理量估测', ref: '2', refLabel: '11.27 第 2 题（错，选 A）', mine: 'A', right: 'D',
      prompt: '下列估测的数据最接近事实的是（　）',
      correct: '一个标准大气压下冰熔化的温度为 0 ℃',
      wrongs: ['人体感觉舒适的环境温度约 40 ℃', '家用电冰箱正常工作时的电流约 40 A', '一节新干电池的电压约 15 V'],
      explain: ['舒适环境温度约 23 ℃，40 ℃ 已是高温天气。', '家用电冰箱工作电流约 1 A，40 A 是空调总闸级别。', '一节新干电池 1.5 V。'],
      kp: ['常见物理量估测', '温度', '电流', '电压'],
      tip: '先记住三个锚点：1.5 V（干电池）、约 1 A（冰箱）、0 ℃（冰水混合物）。',
      learn: { tryIt: '「认量」→ 串并联中的电流大小', kp: '常见物理量数量级：干电池 1.5 V、冰箱约 1 A、冰点 0 ℃',
        why: '40 ℃ 听起来「挺热」就选了，没有和人体温度 37 ℃ 比较。',
        steps: ['舒适室温 18～25 ℃，40 ℃ 明显高于体温。', '冰箱压缩机功率约 200 W，I = P/U ≈ 1 A。', '标准大气压下冰水混合物 0 ℃，这是定义。'],
        traps: ['估测题先和身体常识（体温、室温）比一比。'],
        model: '估测 = 记住锚点 + 用 P = UI 之类关系粗算。' } },
    { id: 'q03', group: '基础题 · 该拿的分', name: '第 3 题 · 摩擦起电正负判断', ref: '3', refLabel: '11.27 第 3 题（错，选 B）', mine: 'B', right: 'D',
      prompt: '关于摩擦起电，下列说法正确的是（　）',
      correct: '带正电的玻璃棒与带负电的橡胶棒接触，电子由橡胶棒转移到玻璃棒',
      wrongs: ['摩擦起电是创造了电荷', '摩擦过玻璃棒的丝绸上带的电是正电荷', '带负电的橡胶棒能吸引小纸屑，则纸屑一定带正电'],
      explain: ['摩擦起电只是电子转移，电荷既不会创生也不会消灭。', '玻璃棒与丝绸摩擦：玻璃棒失电子带正电，丝绸得电子带负电。', '带电体能吸引轻小物体，被吸引的中性纸屑不一定带异种电荷。'],
      kp: ['摩擦起电', '电子转移', '带电体吸引轻小物体'],
      tip: '口诀：玻璃棒正、丝绸负；橡胶棒负、毛皮正。',
      learn: { tryIt: '「认模型」→ 接触后带电 / 验电器与电流方向', kp: '摩擦起电的实质是电子转移，电荷守恒',
        why: '把「丝绸摩擦玻璃棒」记反了，误以为丝绸也带正电。',
        steps: ['两物体摩擦时，束缚电子能力弱的失电子 → 带正电。', '玻璃棒失电子带正电，丝绸得电子带负电。', '两棒接触时电子从负电的橡胶棒流向正电的玻璃棒。'],
        traps: ['摩擦起电不创造电荷，只是转移。', '「吸引」不等于「异种电荷」，中性轻小物体也会被吸引。'],
        model: '电子转移方向：从带负电（电子多）到带正电（电子少）。' } },
    { id: 'q04', group: '基础题 · 该拿的分', name: '第 4 题 · 短路判断', ref: '4', refLabel: '11.27 第 4 题（错，选 D）', mine: 'D', right: 'B',
      prompt: '用一根导线把一节干电池的正、负极直接连起来，导线和电池很快发烫。关于这个电路，正确的是（　）',
      correct: '该电路属于短路，电路中电流很大',
      wrongs: ['该电路属于通路，是电路正常工作的状态', '该电路属于开路，导线中没有电流', '该电路属于短路，导线中没有电流'],
      explain: ['导线直接连电源两极 = 电源短路，电阻极小。', '由 I = U/R，R 很小时电流很大，导线和电池会发热。', '短路不是「没电流」，恰恰相反是电流过大。'],
      kp: ['短路', '欧姆定律', '安全用电'],
      tip: '看到导线直接跨过电源两极或某元件两端，先想到短路。',
      learn: { tryIt: '「认模型」→ 电路故障判断 / 开关并联短路', kp: '电源短路：导线直连两极，电流极大',
        why: '看出是短路，却把「导线电阻小」误解成「导线里没电流」。',
        steps: ['电源短路：不经过用电器，导线直接接两极。', '导线电阻很小 → I = U/R 很大 → 导线、电池发热。', '正常通路必须经过用电器有限流。'],
        traps: ['短路是电流过大，不是没有电流。'],
        model: 'R 极小 ⟹ I 极大；短路要避免。' } },
    { id: 'q07', group: '基础题 · 该拿的分', name: '第 7 题 · 串并联与电压表测量对象', ref: '7', refLabel: '11.27 第 7 题（错，选 D）', mine: 'D', right: 'B',
      prompt: '两个灯泡串在同一条路径上，电压表并接在 L2 两端。闭合开关后，下列分析正确的是（　）',
      correct: 'L1、L2 串联，电压表测 L2 两端的电压',
      wrongs: ['L1、L2 并联，电压表测 L1 两端的电压', 'L1、L2 串联，电压表测电源两端的电压', 'L1、L2 并联，电压表测 L2 两端的电压'],
      explain: ['电流只有一条路径 → 两灯串联。', '电压表并接在谁两端就测谁的电压；原题中它跨在 L2 两端。'],
      kp: ['串并联识别', '电压表测量对象'],
      tip: '先沿电流走一遍：一条路径 = 串联；再看电压表两根线搭在哪。',
      learn: { tryIt: '「认模型」→ 电压表测哪段 / 串并联识别', kp: '电压表并联在被测元件两端；串联只有一条电流路径',
        why: '电压表测 L2 判断对了，但把「两灯在同一条路径上」看成了并联。',
        steps: ['从电源正极出发沿导线走：若所有元件在同一条路径上，就是串联。', '电压表的两个接线柱搭在哪个元件两端，就测哪个元件的电压。', '并联会出现分支点，电流在分支处分开。'],
        traps: ['图中有电压表不等于并联：电压表电阻极大，按「测谁」判断。'],
        model: '电压表并联、电流表串联；串并联看电流路径是否分叉。' },
      fig: { type: 'circuit', kind: 'connect-voltmeterSL2' } },
    { id: 'q10', group: '基础题 · 该拿的分', name: '第 10 题 · 电流表测哪条支路', ref: '10', refLabel: '11.27 第 10 题（错，选 C）', mine: 'C', right: 'A',
      /* 原卷是「四张电路图选一张」，不能再退化成文字选项：
         A 串联测 L₁；B 电流表并在 L₁ 两端；C 电流表在干路；D 电流表在 L₂ 支路。 */
      custom: function (r) {
        return {
          prompt: '下列电路图中，L₁ 与 L₂ 规格不同，电流表测灯泡 L₁ 电流的正确电路图是（　）',
          fields: [{ type: 'choice', label: '看电路图选择', options: ['A', 'B', 'C', 'D'], ans: 0,
            figs: [
              { type: 'circuit', kind: 'nav10A' },
              { type: 'circuit', kind: 'nav10B' },
              { type: 'circuit', kind: 'nav10C' },
              { type: 'circuit', kind: 'nav10D' }
            ] }]
        };
      },
      explain: ['电流表必须串联在被测支路中。', '干路电流 = 各支路电流之和，规格不同的灯支路电流也不同，不能代替 L1 电流。'],
      kp: ['电流表使用', '并联电路电流规律'],
      tip: '电流表「串进被测支路」，干路表测的是总量。',
      learn: { tryIt: '「认模型」→ 串并联与表位置；「认量」→ 串联电流处处相等', kp: '电流表串联接入被测支路；并联干路电流 = 支路电流之和',
        why: '选了干路电流表的图，以为「总电流里有 L1 的电流」就算测 L1。',
        steps: ['明确测谁：测 L1 就把电流表串进 L1 所在支路。', '电流表与被测用电器串联，电压表与被测用电器并联。', '并联电路 I = I1 + I2，干路表读数不是任一支路读数。'],
        traps: ['规格不同的灯，两支路电流不相等，不能用其中一支代替。'],
        model: '测谁串谁：电流表串联，电压表并联。' } },
    { id: 'q12b', group: '基础题 · 该拿的分', name: '第 12②题 · 电压表量程读数', ref: '12②', refLabel: '11.27 第 12 题第 2 空（错，填 14）', mine: '14', right: '2.4',
      custom: function (r) {
        var v = pick(r, [1.2, 1.8, 2.4, 2.7]);
        var d = Math.round(v * 10);
        return { prompt: '电压表接 0～3 V 量程，每小格 0.1 V，指针指在第 ' + d + ' 小格处。读数是（　）V',
          fields: [nvNum('读数 =', v, 'V')],
          fig: { type: 'voltmeter', range: 3, reading: v },
          explain: ['0～3 V 量程对应表盘下排刻度，每小格 0.1 V。', '第 ' + d + ' 小格 → ' + d + ' × 0.1 = ' + v + ' V。', '原卷指针在第 24 小格，应读 2.4 V，不是 14 V。'] };
      },
      kp: ['电压表读数', '量程与分度值'],
      tip: '先看接线柱确定量程，再看分度值，最后数格子。',
      learn: { tryIt: '「读数」→ 电压表读数 / 同一指针双量程', kp: '0～3 V 量程分度值 0.1 V；0～15 V 量程分度值 0.5 V',
        why: '把 0～15 V 上排的刻度当成 0～3 V 来读，读出 14 V。',
        steps: ['看接线柱：接「−」和「3」→ 用 0～3 V 量程，读下排刻度。', '分度值 = 3 V / 30 格 = 0.1 V。', '格数 × 0.1 V = 读数；原卷 24 格 → 2.4 V。'],
        traps: ['同一指针在 0～15 V 量程读数是 0～3 V 的 5 倍。'],
        model: '读数 = 量程 / 总格数 × 指针格数。' } },
    { id: 'q12c', group: '基础题 · 该拿的分', name: '第 12③题 · 电阻箱读数', ref: '12③', refLabel: '11.27 第 12 题第 3 空（数值对，单位不清）', mine: '622（后面字迹不清）', right: '622 Ω',
      custom: function (r) {
        var a = 0, b = pick(r, [2, 4, 6]), c = pick(r, [2, 3, 5]), d = pick(r, [0, 2, 7]);
        var val = a * 1000 + b * 100 + c * 10 + d;
        return { prompt: '电阻箱四个旋钮依次为 ×1000 = ' + a + '、×100 = ' + b + '、×10 = ' + c + '、×1 = ' + d + '。接入电路的阻值是（　）Ω',
          fields: [nvNum('阻值 =', val, 'Ω')],
          fig: { type: 'nav', kind: 'rbox', vals: [a, b, c, d] }, figBefore: true,
          explain: ['每个旋钮读数 × 对应倍率后相加。', '0×1000 + ' + b + '×100 + ' + c + '×10 + ' + d + '×1 = ' + val + ' Ω。', '原卷 622 Ω，数值写对了，但 622 后面的单位看不清，要写清 Ω。'] };
      },
      kp: ['电阻箱读数', '单位书写'],
      tip: '电阻箱读数 = 各旋钮数字 × 倍率之和，别忘了单位 Ω。',
      learn: { tryIt: '「读数」→ 电流表 / 电压表读数同一套「量程—分度值」思路', kp: '电阻箱读数：各位数字 × 倍率后相加',
        why: '数值 622 算对了，但后面单位没写清楚，卷面无法判定为规范答案。',
        steps: ['逐个旋钮读出数字。', '每位数字乘以标注的倍率（×1000、×100、×10、×1）。', '求和并写单位 Ω。'],
        traps: ['单位和数值要一起写清楚；0 倍率位也要参与检查。'],
        model: 'R = Σ(旋钮数字 × 倍率)。' } },
    { id: 'q13b', group: '基础题 · 该拿的分', name: '第 13②题 · 电流的形成', ref: '13②', refLabel: '11.27 第 13 题第 2 空（错，写成「解析电路」）', mine: '解析电路', right: '定向移动',
      prompt: '自然界的两种电荷中，丝绸摩擦过的玻璃棒带正电。电荷的________形成电流。（填四个字）',
      fields: [nvText('填空 =', '定向移动', ['定向移动', '电荷的定向移动'], '填四个字')],
      explain: ['电荷的无规则运动不形成电流，只有定向移动才形成电流。', '原卷末两字写成了「电路」，应该写「定向移动」。'],
      kp: ['电流的形成'], tip: '关键词只有四个字：定向移动。',
      learn: { tryIt: '「认模型」→ 验电器与电流方向', kp: '电流 = 电荷的定向移动',
        why: '涂改后末两字成了「电路」，关键词写错。',
        steps: ['先明确移动的主体是电荷。', '强调移动方式：定向（有方向、有规则）。', '四个字完整写成「定向移动」。'],
        traps: ['「电荷移动」少了「定向」不算准确；「电流形成电荷」因果颠倒。'],
        model: 'I = Q/t：单位时间通过横截面的电荷量。' } },
    { id: 'q14b', group: '基础题 · 该拿的分', name: '第 14②题 · 电路元件类别', ref: '14②', refLabel: '11.27 第 14 题第 2 空（错，填「电灯」）', mine: '电灯', right: '用电器',
      prompt: '把电路中的水流类比为水路：水轮机消耗水能做功，相当于电路中的________。（填类别名称）',
      fields: [nvText('填空 =', '用电器', ['用电器'], '填元件类别')],
      explain: ['水轮机把水能转化为其他形式的能，对应电路中消耗电能的元件。', '消耗电能的元件叫「用电器」；「电灯」是具体元件，不是类别。'],
      kp: ['电路元件分类', '类比法'],
      tip: '题目要的是「类别」，就别写具体元件名。',
      learn: { tryIt: '「认模型」→ 能量转化与元件角色', kp: '用电器：消耗电能的装置；电源：提供电能',
        why: '填了图中具体的「电灯」，而题目要求按类别写。',
        steps: ['判断能量方向：水轮机消耗水能 → 用电器消耗电能。', '看清设问：「相当于电路中的____」要填类别。', '规范写「用电器」。'],
        traps: ['具体元件名（电灯、电炉）与类别名（用电器）要分清。'],
        model: '电源提供电能 → 用电器消耗电能 → 导线输送 → 开关控制。' } },
    { id: 'q15', group: '基础题 · 该拿的分', name: '第 15 题 · 短路与拆线', ref: '15', refLabel: '11.27 第 15 题（两空空白）', mine: '空白', right: '短路 / b',
      prompt: '如图电路，闭合开关，电路会________；要使电路中两灯串联，只要拆除导线________。',
      fields: [nvText('第一空 =', '短路', ['短路', '电源短路'], '填电路状态'),
               nvText('第二空 =', 'b', ['b', 'B', '导线b', '导线 b'], '填导线编号 a / b / c / d')],
      explain: ['沿导线 b 看：它把 L₁ 右端和 L₂ 右端直接连起来，而这两端分别经 a、c 接在电源两极上，',
                '中间不经过任何用电器，所以合上开关就是电源短路（电流很大，灯都不亮）。',
                '拆掉 b 后，电流只能从 a → L₁ → d → L₂ → c 依次流过，两灯串联。'],
      kp: ['电源短路', '串联电路识别'],
      tip: '找「不经过用电器、直接跨过电源两极」的那条导线：有就是短路；拆掉它，剩下的一条路就是串联。',
      learn: { tryIt: '「认模型」→ 电路故障判断 / 串并联识别', kp: '电源短路：导线直连两极；串联：电流只有一条路径',
        why: '两空都留白，属于「概念知道但不敢下笔」。',
        steps: ['先看 b：它两端分别接在 L₁ 右、L₂ 右，这两点经 a、c 就是电源两极 → 有 b 就短路。',
                '再看剩下的路：拆掉 b 后，电流只能 a → L₁ → d → L₂ → c，一路到底没有分支 → 串联。',
                '所以第一空填「短路」，第二空填导线「b」。'],
        traps: ['短路时电流很大，不是没有电流；断路才是没有电流。',
                '拆导线前先追一遍电流路径，别把 d 当成并联支路——d 只是把两灯首尾接起来。'],
        model: '串联：一条路径、首尾相接；并联：有分支点。' },
      fig: { type: 'circuit', kind: 'wires-labeled' }, figBefore: true },
    { id: 'q16c', group: '基础题 · 该拿的分', name: '第 16③题 · 电阻与电压无关', ref: '16③', refLabel: '11.27 第 16 题第 3 空（错，填 0）', mine: '0', right: '20',
      minSec: 10,
      custom: function (r) {
        var R = pick(r, [10, 20, 25]), U = pick(r, [4, 6, 10]);
        /* 答案就是 R：题干里不能再出现同一个数，否则可以照抄（R=U=10 时答案 10 就在题干） */
        if (R === U) U = U === 10 ? 6 : 10;
        return { prompt: '某导体两端电压为 ' + U + ' V 时，通过它的电流为 ' + (U / R).toFixed(2).replace(/\.00$/, '') + ' A。当它两端电压为 0 时，导体的电阻是（　）Ω',
          fields: [nvNum('电阻 =', R, 'Ω')],
          explain: ['R = U/I = ' + U + ' / ' + (U / R).toFixed(2).replace(/\.00$/, '') + ' = ' + R + ' Ω。', '电阻是导体本身的性质，与两端电压、通过的电流无关；电压为 0 时仍是 ' + R + ' Ω。'] };
      },
      kp: ['电阻是导体本身性质', '欧姆定律'],
      tip: 'R = U/I 是计算式，不是决定式；电压变 0，电阻不变。',
      learn: { tryIt: '「认量」→ 比热容比较（同结构：本身性质不随外界量变）', kp: 'R 由材料、长度、横截面积决定，与 U、I 无关',
        why: '把 R = U/I 当成决定式，以为 U = 0 时 R 也变成 0。',
        steps: ['先用 R = U/I 算出导体的电阻。', '电阻由材料、长度、横截面积（温度）决定。', 'U 变为 0 时 I 也变为 0，比值仍是原来的 R。'],
        traps: ['「R 与 U 成正比、与 I 成反比」是错的。'],
        model: '决定式：R = ρL/S；计算式：R = U/I。' } },
    { id: 'q17a', group: '基础题 · 该拿的分', name: '第 17(1)②题 · 电压表测哪段', ref: '17(1)②', refLabel: '11.27 第 17 题第 1 小问第 2 空（错，填 L1）', mine: 'L1', right: 'L2',
      prompt: '如图电路，两灯串联，电压表的两个接线柱跨接在________两端。',
      fields: [nvText('填空 =', 'L2', ['L2', '灯L2', '灯泡L2'], '填 L1 / L2 / 电源')],
      explain: ['沿电压表的两根接线看它们落在哪段电路上。', '图里这只电压表跨接在 L2 两端，所以测 L2 的电压（原卷第 17 题里它标作 V1）。', '填 L1 是把两个电压表的位置看反了。'],
      kp: ['电压表测量对象', '电路图识别'], tip: '电压表两根线搭在谁两端，就测谁。',
      learn: { tryIt: '「认模型」→ 电压表测哪段 / 串并联与表位置', kp: '电压表并联在被测元件两端',
        why: '把 V（测电源）和 V1（测 L2）两个表的位置看反了。',
        steps: ['先找到电压表的两个接线点。', '沿导线追踪到它们分别接在 L2 的两端。', '所以它测 L2 的电压。'],
        traps: ['两个电压表要分开看，不要互相套用结论。'],
        model: '并联在谁两端 = 测谁的电压。' },
      fig: { type: 'circuit', kind: 'connect-voltmeterSL2' }, figBefore: true },
    { id: 'q17c', group: '基础题 · 该拿的分', name: '第 17(3)题 · 摩擦起电后的电流方向', ref: '17(3)', refLabel: '11.27 第 17 题第 3 小问（错，填「毛衣到人体」）', mine: '毛衣到人体', right: '人体到毛衣',
      prompt: '冬天脱毛衣时毛衣带负电、人体带正电。接触瞬间的电流方向是从________（选填「人体到毛衣」或「毛衣到人体」）。',
      fields: [nvText('填空 =', '人体到毛衣', ['人体到毛衣', '人体流向毛衣'], '二选一')],
      explain: ['电流方向规定为正电荷定向移动的方向。', '人体带正电、毛衣带负电，电子从毛衣流向人体，但电流方向与电子移动方向相反：人体 → 毛衣。'],
      kp: ['电流方向规定', '摩擦起电'],
      tip: '先判电子移动方向，再反向得到电流方向。',
      learn: { tryIt: '「认模型」→ 验电器与电流方向', kp: '电流方向 = 正电荷定向移动方向 = 电子移动的反方向',
        why: '把电子移动方向（毛衣→人体）直接当成电流方向。',
        steps: ['毛衣带负电 → 电子多；人体带正电 → 电子少。', '接触时电子从毛衣流向人体。', '电流方向与电子方向相反：人体 → 毛衣。'],
        traps: ['金属导体中电流方向与电子定向移动方向相反。'],
        model: '正电荷移动方向 = 电流方向；电子反向。' } },
    { id: 'q18', group: '基础题 · 该拿的分', name: '第 18 题 · 滑动变阻器与油量表', ref: '18', refLabel: '11.27 第 18 题（两空都错）', mine: '变大 / 电压表', right: '变小 / 电流表',
      prompt: '汽车油箱油量表中，浮标通过滑片 P 改变滑动变阻器 R 接入电路的阻值。加油时浮标上升，R 接入的阻值________；油量表串联在电路中，它是由________改装的。',
      fields: [nvText('第一空 =', '变小', ['变小', '减小'], '填变大/变小/不变'), nvText('第二空 =', '电流表', ['电流表', '安培表'], '填电压表/电流表')],
      explain: ['浮标上升 → 滑片使接入的电阻丝变短 → 阻值变小。', '油量表与电路串联，测的是电流，由电流表改装。'],
      kp: ['滑动变阻器', '电流表与电压表使用'],
      tip: '看滑片移动时「接入电路的电阻丝长度」怎么变；串联测电流。',
      learn: { tryIt: '「认模型」→ 滑动变阻器动态判断 / 电表位置', kp: '滑片改变接入电阻丝长度；电流表串联',
        why: '把浮标上升误判成接入电阻变长；把串联的油量表当成电压表。',
        steps: ['找出接入电路的是滑片到哪一端的电阻丝。', '浮标上升 → 滑片移动 → 接入长度变短 → R 变小。', '串联在电路中的表测电流 → 电流表改装。'],
        traps: ['判断阻值变化要看「接入的那一段」，不是整根电阻丝。'],
        model: 'R = ρL/S：接入长度 L 变短 → R 变小。' },
      fig: { type: 'nav', kind: 'fuel' }, figBefore: true },
    { id: 'q19', group: '基础题 · 该拿的分', name: '第 19 题 · 电位器与音量变化', ref: '19', refLabel: '11.27 第 19 题（两空都错）', mine: '电流表 / 大', right: '滑动变阻器 / 小',
      prompt: '收音机调节音量的旋钮实际是一个________，它靠改变接入电路中电阻丝 D 的长度来改变电阻。接 B、C 接线柱时，顺时针转动旋钮触片 E，接入电阻丝变长，音量变________。',
      fields: [nvText('第一空 =', '滑动变阻器', ['滑动变阻器', '电位器', '变阻器'], '填元件名称'), nvText('第二空 =', '小', ['小', '变小'], '填大/小')],
      explain: ['旋钮通过改变接入电阻丝长度改变电阻，本质是滑动变阻器（电位器）。', '接 B、C 顺时针转 → 接入电阻丝变长 → 电阻变大 → 电流变小 → 音量变小。'],
      kp: ['滑动变阻器', '电阻变化与电流'],
      tip: '电位器 = 滑动变阻器；电阻变大 → 电流变小 → 音量变小。',
      learn: { tryIt: '「认模型」→ 滑动变阻器动态判断', kp: '滑动变阻器通过改变接入长度改变电阻',
        why: '把电位器写成了「电流表」；把电阻变大误判成音量变大。',
        steps: ['看功能：改变接入电路电阻丝长度 → 滑动变阻器。', '接 B、C 顺时针 → 接入长度变长 → R 变大。', 'I = U/R 变小 → 音量变小。'],
        traps: ['电阻变大不等于音量变大，音量跟电流相关。'],
        model: 'R 变大 → I 变小（U 一定）。' },
      fig: { type: 'nav', kind: 'pot' }, figBefore: true },
    { id: 'q20', group: '基础题 · 该拿的分', name: '第 20 题 · 电阻概念图', ref: '20', refLabel: '11.27 第 20 题（②③错）', mine: '电流 / 电压 / 方向', right: '电流 / 欧姆 / 长度',
      prompt: '电阻一节的概念图：①导体对______的阻碍作用；②单位是______；③影响因素除材料、粗细外还有______。',
      fields: [nvText('① =', '电流', ['电流'], '填物理量'), nvText('② =', '欧姆', ['欧姆', 'Ω', '欧'], '填单位'), nvText('③ =', '长度', ['长度'], '填影响因素')],
      explain: ['电阻是导体对电流的阻碍作用。', '电阻单位是欧姆（Ω），不是电压。', '导体电阻的影响因素：材料、长度、横截面积（粗细）、温度。'],
      kp: ['电阻定义', '电阻单位', '影响电阻的因素'],
      tip: '三个空分别对应：定义、单位、影响因素。',
      learn: { tryIt: '「认模型」→ 电阻与材料 / 导线对折后 L、S 变化', kp: '电阻定义 + 单位 Ω + 决定因素（材料、长度、横截面积、温度）',
        why: '把单位写成「电压」、把影响因素写成「方向」，概念图没有真正记住。',
        steps: ['电阻描述导体对电流的阻碍作用。', '单位为欧姆，符号 Ω。', '影响因素：材料、长度、横截面积、温度。'],
        traps: ['电压是 U，不是电阻单位；电流方向与电阻大小无关。'],
        model: 'R = ρL/S（ρ 由材料和温度决定）。' },
      fig: { type: 'nav', kind: 'map' } },
    { id: 'q21b', group: '基础题 · 该拿的分', name: '第 21②题 · I-U 图像读电流', ref: '21②', refLabel: '11.27 第 21 题第 2 空（错，填 4）', mine: '4', right: '2',
      minSec: 10,
      custom: function (r) {
        var R = pick(r, [2.5, 5, 10]), U = pick(r, [5, 10]);
        return { prompt: '某电阻的 I-U 图像是一条过原点的直线，阻值 R = ' + R + ' Ω。当电压 U = ' + U + ' V 时，通过它的电流是（　）A',
          fields: [nvNum('电流 =', U / R, 'A')],
          fig: { type: 'iugraph', uMax: 10, iMax: 2, lines: [{ R: R, label: 'R = ' + R + ' Ω', color: '#0f9b8e' }] }, figBefore: true,
          explain: ['I-U 图像中，同一电压下纵坐标就是电流。', '由 I = U/R = ' + U + ' / ' + R + ' = ' + (U / R) + ' A。', '原卷乙线在 U = 10 V 时 I = 2 A，不是 4 A。'] };
      },
      kp: ['I-U 图像', '欧姆定律'],
      tip: '题目已给电阻和电压，直接用 I = U/R；图线上的点一定满足这条关系。',
      learn: { tryIt: '「算到底」→ 欧姆定律 I=U/R', kp: 'I-U 图像读法：横轴 U、纵轴 I；斜率 = 1/R',
        why: '把图像看反了（拿横坐标当电流），或用甲线代替乙线。',
        steps: ['确认横轴是 U、纵轴是 I。', '在横轴找到给定的 U，向上找与图线交点。', '读纵坐标得到 I；也可用 I = U/R 验算。'],
        traps: ['I-U 图与 U-I 图斜率含义相反，别混。'],
        model: 'I = U/R，图像过原点，R 越大直线越平。' } },
    { id: 'q22a', group: '基础题 · 该拿的分', name: '第 22①题 · 串联彩灯电流', ref: '22①', refLabel: '11.27 第 22 题第 1 空（错，填「方向」）', mine: '方向', right: '相等',
      prompt: '一串串联彩灯接通后，虽然各灯亮度不同，通过每个灯泡的电流________。',
      fields: [nvText('填空 =', '相等', ['相等', '处处相等', '一样大'], '填电流关系')],
      explain: ['串联电路只有一条电流路径，电流处处相等。', '亮度不同是因为各灯实际功率不同，不等于电流不同。'],
      kp: ['串联电路电流规律'], tip: '串联 → 电流处处相等；亮度看的是功率。',
      learn: { tryIt: '「认量」→ 串联电流处处相等', kp: '串联电路 I1 = I2 = … = I',
        why: '把「亮度不同」误当作「电流不同」，答成了「方向」。',
        steps: ['串联电路电流只有一条路径，无分支。', '所以各用电器电流相等。', '亮度差异由 P = I²R 决定（电阻不同）。'],
        traps: ['亮度不同 ≠ 电流不同。'],
        model: '串联：I 处处相等；U 按电阻分配。' } },
    { id: 'q23', group: '基础题 · 该拿的分', name: '第 23 题 · 两表同位置双量程读数', ref: '23', refLabel: '11.27 第 23 题（两空都错：3 / 1.5）', mine: '3 / 1.5', right: '1 / 0.8',
      minSec: 10,
      custom: function (r) {
        var lo = pick(r, [0.2, 0.3, 0.4]), hi = lo * 5, i1 = hi - lo;
        return { prompt: '电流表 A1、A2 指针位置相同：A1 在干路用 0～3 A 量程，A2 用 0～0.6 A 量程且读数为 ' + lo.toFixed(1) + ' A。干路电流是（　）A，通过 R1 的电流是（　）A',
          fields: [nvNum('干路电流 =', hi, 'A'), nvNum('通过 R1 =', i1, 'A')],
          explain: ['同一指针位置，0～3 A 量程读数是 0～0.6 A 的 5 倍：' + lo.toFixed(1) + ' × 5 = ' + hi.toFixed(1) + ' A。', 'A2 测 R2 支路电流 ' + lo.toFixed(1) + ' A；干路电流 ' + hi.toFixed(1) + ' A。', '由并联 I = I1 + I2，通过 R1 的电流 = ' + hi.toFixed(1) + ' − ' + lo.toFixed(1) + ' = ' + i1.toFixed(1) + ' A。'] };
      },
      kp: ['电流表双量程', '并联电路电流规律'],
      tip: '同位置：3 A 档 = 0.6 A 档 × 5；再用 I = I1 + I2。',
      learn: { tryIt: '「读数」→ 同一指针双量程；「算到底」→ 并联分流', kp: '双量程 5 倍关系 + 并联 I = I1 + I2',
        why: '把 A1 当成 0～0.6 A 量程读成 3，又没做减法，直接把 1.5 当成 R1 电流。',
        steps: ['先按接线柱判断 A1 用 3 A 档、A2 用 0.6 A 档。', '同一指针位置：A1 = A2 × 5。', 'A1 在干路测总电流，A2 测 R2 支路，I1 = I − I2。'],
        traps: ['3 A 档与 0.6 A 档的读数差 5 倍，不是差 0.5 A。'],
        model: 'I = I1 + I2（并联）；双量程读数比 = 量程比。' },
      fig: { type: 'circuit', kind: 'nav23' } },
    { id: 'q24a', group: '进阶题 · 拉分', name: '第 24(1)题 · 并联求支路电流', ref: '24(1)', refLabel: '11.27 第 24 题第 1 问（数值对，漏单位）', mine: '1.5−0.9=0.6（漏单位）', right: '0.6 A',
      minSec: 10,
      custom: function (r) {
        var tot = pick(r, [1.2, 1.5, 1.8]), i1 = pick(r, [0.7, 0.9, 1.0]);
        if (i1 >= tot) i1 = tot - 0.3;
        /* 答案 = tot − i1：tot = 2·i1 时答案正好等于题面上的 A1 读数，可以照抄 */
        if (Math.abs(tot - 2 * i1) < 1e-9) i1 = i1 - 0.2;
        return { prompt: '并联电路中电源电压恒定，干路电流表 A 的示数为 ' + tot.toFixed(1) + ' A，R1 支路电流表 A1 的示数为 ' + i1.toFixed(1) + ' A。通过 R2 的电流是（　）A',
          fields: [nvNum('I2 =', tot - i1, 'A')],
          fig: { type: 'circuit', kind: 'nav24' },
          explain: ['并联电路干路电流等于各支路电流之和：I = I1 + I2。', 'I2 = ' + tot.toFixed(1) + ' A − ' + i1.toFixed(1) + ' A = ' + (tot - i1).toFixed(1) + ' A。', '原卷数值算对了，但代入时要写成「1.5 A − 0.9 A」。'] };
      },
      kp: ['并联电路电流规律', '单位书写'],
      tip: '干路减支路得另一支路；代入数字要带单位。',
      learn: { tryIt: '「算到底」→ 并联分流 I=I1+I2', kp: '并联 I = I1 + I2；代入要带单位',
        why: '思路和数值都对（0.6），但写 1.5−0.9 时漏了单位。',
        steps: ['判断 R1、R2 并联，A 在干路、A1 在 R1 支路。', '写公式 I2 = I − I1。', '代入带单位：I2 = 1.5 A − 0.9 A = 0.6 A。'],
        traps: ['数值对也要把单位带进每一步，养成考试习惯。'],
        model: '并联分流：I = I1 + I2。' } },
    { id: 'q24b', group: '进阶题 · 拉分', name: '第 24(2)题 · 并联求电源电压', ref: '24(2)', refLabel: '11.27 第 24 题第 2 问（数值对，漏单位）', mine: '0.6×5=3（漏单位）', right: '3 V',
      minSec: 10,
      custom: function (r) {
        var i2 = pick(r, [0.4, 0.6, 0.8]), R2 = pick(r, [5, 10]);
        return { prompt: '在并联电路中，R2 = ' + R2 + ' Ω，通过 R2 的电流为 ' + i2.toFixed(1) + ' A。电源电压是（　）V',
          fields: [nvNum('电源电压 =', i2 * R2, 'V')],
          fig: { type: 'circuit', kind: 'nav24' },
          explain: ['并联各支路电压等于电源电压：U = U2 = I2 R2。', 'U = ' + i2.toFixed(1) + ' A × ' + R2 + ' Ω = ' + (i2 * R2).toFixed(1) + ' V。', '原卷数值算对了，但代入数字没有带单位。'] };
      },
      kp: ['并联电路电压规律', '欧姆定律', '单位书写'],
      tip: '并联各支路电压相等，用 U = I2 R2 求电源电压。',
      learn: { tryIt: '「算到底」→ 欧姆定律 I=U/R；「认量」→ 并联各支路电压相等', kp: '并联 U = U1 = U2；U = IR',
        why: '结果 3 V 正确，但过程写 0.6×5 没带单位。',
        steps: ['R1、R2 并联，各支路电压都等于电源电压。', '选已知 I2、R2 的支路：U = I2 R2。', '代入带单位：U = 0.6 A × 5 Ω = 3 V。'],
        traps: ['I、U、R 的单位要一起写：A、V、Ω。'],
        model: '并联：U = U1 = U2；欧姆定律 U = IR。' } }
  ];

  NAV_SPECS.forEach(function (s) {
    s.gen = function (r) {
      var body = s.custom ? s.custom(r) : {
        prompt: s.prompt,
        fields: s.fields ? JSON.parse(JSON.stringify(s.fields)) : [choiceField(r, s.correct, s.wrongs, s.label || '')],
        explain: s.explain
      };
      return {
        id: 'nav.' + s.id, kind: s.id, title: s.name,
        prompt: body.prompt, fields: body.fields, explain: body.explain || s.explain || [],
        kp: s.kp || [], tip: s.tip || '',
        /* 计算题按 calc 口径判「有效用时」；不写就落回模块默认档 */
        minSec: s.minSec,
        /* 需要看图的复盘题（第 15、17 题）把题图带出来：题干里说「如图」就必须真的给图 */
        fig: body.fig || s.fig,
        /* 题干已写全条件的补图（12②表盘 / 20 概念图 / 24 拓扑）是验证图，答后再显示；
           题设图（15、17a 等说「如图」的题，以及 12③ 电阻箱、21② I-U 图像）才 figBefore: true。 */
        figBefore: body.figBefore !== undefined ? body.figBefore : s.figBefore,
        ref: s.ref, refLabel: s.refLabel, mine: s.mine, right: s.right
      };
    };
  });
  function navLearn(kind) {
    for (var i = 0; i < NAV_SPECS.length; i++) if (NAV_SPECS[i].id === kind) return NAV_SPECS[i].learn || null;
    return null;
  }
  /* 旧错题快照补题图（2026-12-20）：2026-12-06 前存进错题本的 nav 题没有 fig / figBefore（当时题目还没挂图），
     回炉时图整个不显示。按题干枚举 seed 找回同参数变式，取 fig / figBefore 给 UI 回填；
     非 nav、题干对不上（生成器文案改过）或已经一致都返回 null。 */
  function navFigPatch(w) {
    if (!w || typeof w.id !== 'string' || w.id.indexOf('nav.') !== 0) return null;
    var kindId = w.id.slice(4), prompt = String(w.prompt || ''), known = false;
    for (var j = 0; j < NAV_SPECS.length; j++) if (NAV_SPECS[j].id === kindId) { known = true; break; }
    if (!known) return null;
    for (var seed = 1; seed <= 3000; seed++) {
      var q;
      try { q = gen('nav', kindId, seed); } catch (e) { return null; }
      if (q.prompt !== prompt) continue;
      if (!q.fig) return null;
      if (w.fig && JSON.stringify(w.fig) === JSON.stringify(q.fig) && !!w.figBefore === !!q.figBefore) return null;
      return { fig: q.fig, figBefore: q.figBefore };
    }
    return null;
  }
  /* 2026-12-20 补图后的旧错题快照没有 fig / figBefore：read.sensorpoint 按题干枚举 seed 找回同参数变式。
     题干文案保持原样，否则旧快照匹配不上；已一致 / 题干对不上 / 非本题型都返回 null。 */
  function sensorFigPatch(w) {
    if (!w || w.id !== 'read.sensorpoint') return null;
    var prompt = String(w.prompt || '');
    for (var seed = 1; seed <= 3000; seed++) {
      var q;
      try { q = gen('read', 'sensorpoint', seed); } catch (e) { return null; }
      if (q.prompt !== prompt) continue;
      if (!q.fig) return null;
      if (w.fig && JSON.stringify(w.fig) === JSON.stringify(q.fig) && !!w.figBefore === !!q.figBefore) return null;
      return { fig: q.fig, figBefore: q.figBefore };
    }
    return null;
  }
  /* 不进 MODULES：保持「今日任务 / 覆盖面 / 题库校验」只认 5 个正式模块 */
  var NAV_MODULE = {
    id: 'nav', name: '导航快速练习', icon: '🧭', daily: false,
    desc: '2026-11-27《电流和电路、电压 电阻 欧姆定律》小测：只按答题卡判分（24/55）。把这次做错的题按「基础题 / 进阶题」分组，每题可练变式，点「不会 · 看详解」看错因、分步解法与考点；顶部同时给出逐题得分与本次诊断。',
    diag: NAV_QUIZ.diag,
    kinds: NAV_SPECS.map(function (s) {
      return { id: s.id, name: s.name, group: s.group, ref: s.ref, refLabel: s.refLabel, learn: s.learn, gen: s.gen };
    })
  };

  /* ================= 2026-11-27 小测补进基础题库 =================
     这四个考点的共性：小测里错在「结论记反 / 概念当公式」，换个数字仍会错，
     所以从错题模块抽出来做成可换情境的基础题型。 */

  /* ---------- 摩擦起电的正负与实质（第 3 题） ---------- */
  function genModelRubbing(r) {
    var v = ri(r, 0, 3);
    if (v === 0) {
      return {
        id: 'model.rubbing', kind: 'rubbing', title: '玻璃棒与丝绸',
        prompt: '用丝绸摩擦过的玻璃棒能吸引碎纸屑。关于摩擦后两者带电情况的说法，正确的是（　）',
        fields: [choiceField(r, '玻璃棒失去电子带正电，丝绸得到电子带负电',
          ['玻璃棒得到电子带负电，丝绸失去电子带正电', '玻璃棒和丝绸都带正电', '摩擦创造了电荷，所以玻璃棒带正电'])],
        tip: '玻璃棒正、丝绸负：束缚电子能力弱的那个失电子，带正电。',
        explain: ['摩擦起电不是创造电荷，而是电子从一个物体转移到另一个物体。',
                  '玻璃棒对电子的束缚能力弱，摩擦中失去电子带正电；丝绸得到这些电子，带等量负电。',
                  '两者带异种电荷且电荷量相等，靠近时相互吸引。'],
        kp: ['摩擦起电', '电子转移']
      };
    }
    if (v === 1) {
      return {
        id: 'model.rubbing', kind: 'rubbing', title: '橡胶棒与毛皮',
        prompt: '用毛皮摩擦过的橡胶棒带负电。下列说法正确的是（　）',
        fields: [choiceField(r, '橡胶棒得到电子带负电，毛皮失去电子带正电',
          ['橡胶棒失去电子带正电，毛皮得到电子带负电', '橡胶棒和毛皮都带负电', '摩擦使橡胶棒内部产生了新的电子'])],
        tip: '橡胶棒负、毛皮正；和「玻璃棒正、丝绸负」正好反着记。',
        explain: ['橡胶棒容易得到电子，摩擦后带负电；毛皮失去电子，带等量正电。',
                  '整个过程中电荷只是转移，总量不变，并没有「产生」新的电子。',
                  '记住两组：玻璃棒—丝绸（棒正绸负）、橡胶棒—毛皮（棒负皮正）。'],
        kp: ['摩擦起电', '电子转移']
      };
    }
    if (v === 2) {
      return {
        id: 'model.rubbing', kind: 'rubbing', title: '甲带正电，乙呢',
        prompt: '甲、乙两个物体相互摩擦后，甲带正电。下列说法正确的是（　）',
        fields: [choiceField(r, '甲失去电子，乙得到电子，乙带负电',
          ['甲得到电子，乙失去电子，乙带正电', '甲、乙带同种电荷', '甲创造了正电荷，所以乙不带电'])],
        tip: '一个失电子带正电，另一个必然得电子带等量负电。',
        explain: ['摩擦起电是电子转移：甲带正电说明甲失去了电子。',
                  '失去的电子被乙得到，所以乙带等量的负电。',
                  '电荷守恒：两者电荷量大小相等、电性相反。'],
        kp: ['摩擦起电', '电荷守恒']
      };
    }
    return {
      id: 'model.rubbing', kind: 'rubbing', title: '摩擦起电的实质',
      prompt: '关于摩擦起电，下列说法正确的是（　）',
      fields: [choiceField(r, '摩擦起电的实质是电子从一个物体转移到另一个物体，电荷总量不变',
        ['摩擦起电创造了电荷，所以物体才带电', '摩擦起电使两个物体的电荷总量增加', '摩擦起电是正电荷从一个物体转移到另一个物体'])],
      tip: '电荷既不会创生也不会消灭，只会转移——这是电荷守恒定律。',
      explain: ['摩擦起电的实质是电子转移，不是创造电荷。',
                '两个物体摩擦前后电荷总量不变，只是一边少电子、一边多电子。',
                '转移的是带负电的电子；正电荷被束缚在原子核内，不会转移。'],
      kp: ['摩擦起电', '电荷守恒']
    };
  }

  /* ---------- 电阻是导体本身的性质（第 16③、20 题） ---------- */
  /* 只留「定义 / 单位」两问：电阻的决定因素、R=U/I 的含义已由 model.resistance 的
     后两个变式覆盖（同样的题干和干扰项），不再重复建型。 */
  function genModelResistProp(r) {
    var v = ri(r, 0, 1);
    if (v === 0) {
      return {
        id: 'model.resistprop', kind: 'resistprop', title: '电阻的定义',
        prompt: '关于电阻，下列说法正确的是（　）',
        fields: [choiceField(r, '电阻表示导体对电流的阻碍作用',
          ['电阻表示导体对电压的阻碍作用', '电阻就是通过导体的电流', '电阻就是导体两端的电压'])],
        tip: '电阻 = 导体对「电流」的阻碍；不是阻碍电压，也不是电流或电压本身。',
        explain: ['电阻是导体本身的一种性质，表示它对电流的阻碍作用。',
                  '数值上可用 R = U/I 计算，但电阻不是电流、也不是电压。'],
        kp: ['电阻', '电阻的定义']
      };
    }
    return {
      id: 'model.resistprop', kind: 'resistprop', title: '电阻的单位',
      prompt: '电阻的单位是（　）',
      fields: [choiceField(r, '欧姆（Ω）', ['伏特（V）', '安培（A）', '瓦特（W）'])],
      tip: '电压 V、电流 A、电阻 Ω、功率 W，四个单位别串。',
      explain: ['电阻的单位是欧姆，符号 Ω；常用单位还有千欧（kΩ）、兆欧（MΩ）。',
                '1 kΩ = 1000 Ω，1 MΩ = 10⁶ Ω。'],
      kp: ['电阻', '单位']
    };
  }

  /* ---------- 常见物理量的数量级估测（第 2 题） ---------- */
  function genModelEstimate(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      return {
        id: 'model.estimate', kind: 'estimate', title: '家用电器的电流',
        prompt: '关于家用电冰箱正常工作时的电流，下列估测最接近实际的是（　）',
        fields: [choiceField(r, '约 1 A',
          ['约 40 A', '约 0.01 A', '约 10 A'])],
        tip: '冰箱功率约 200 W，I = P/U ≈ 200 W ÷ 220 V ≈ 1 A。',
        explain: ['家用电冰箱的功率大约 200 W 左右。',
                  '由 I = P/U = 200 W ÷ 220 V ≈ 0.9 A，约 1 A。',
                  '40 A 是整户总闸的量级；10 A 则是一台大功率电暖器的电流，冰箱远小于它。'],
        kp: ['电流估测', '电功率']
      };
    }
    if (v === 1) {
      return {
        id: 'model.estimate', kind: 'estimate', title: '舒适的环境温度',
        prompt: '关于人体感觉舒适的环境温度，下列估测最接近实际的是（　）',
        fields: [choiceField(r, '约 23 ℃',
          ['约 40 ℃', '约 5 ℃', '约 37 ℃'])],
        tip: '和体温 37 ℃ 比：舒适室温要比体温低一些，约 23 ℃。',
        explain: ['人体正常体温约 37 ℃，舒适的环境温度比体温低，一般 18～25 ℃。',
                  '40 ℃ 已经高于体温，属于高温天气，人会明显不适。',
                  '37 ℃ 是体温本身，不是舒适室温。'],
        kp: ['温度估测', '生活常识']
      };
    }
    return {
      id: 'model.estimate', kind: 'estimate', title: '空调的电流',
        prompt: '关于家用空调制冷时的电流，下列估测最接近实际的是（　）',
        fields: [choiceField(r, '约 5 A',
          ['约 0.05 A', '约 50 A', '约 0.5 A'])],
      tip: '空调功率约 1000 W 以上，I = P/U ≈ 1000 W ÷ 220 V ≈ 5 A。',
      explain: ['家用空调制冷功率一般 1000 W 以上。',
                '由 I = P/U ≈ 1000 W ÷ 220 V ≈ 4.5 A，约 5 A。',
                '0.05 A 是电子表这类小设备的电流；50 A 远超家庭总闸。'],
      kp: ['电流估测', '电功率']
    };
  }

  /* ---------- 电阻箱读数（第 12③ 题） ---------- */
  function genReadResistanceBox(r) {
    var a = ri(r, 1, 3), b = ri(r, 0, 9), c = ri(r, 0, 9), d = ri(r, 0, 9);
    var val = a * 1000 + b * 100 + c * 10 + d;
    return {
      id: 'read.resistancebox', kind: 'resistancebox', title: '电阻箱读数',
      prompt: '电阻箱四个旋钮的位置是：×1000 位指向 ' + a + '，×100 位指向 ' + b + '，×10 位指向 ' + c + '，×1 位指向 ' + d + '。此时接入电路的阻值是（　）',
      fields: [
        { type: 'num', label: '阻值 =', ans: val, unit: 'Ω' },
        { type: 'num', label: '其中 ×10 位表示的阻值 =', ans: c * 10, unit: 'Ω' }
      ],
      tip: '各旋钮「数字 × 倍率」再相加；读完别忘写单位 Ω。',
      explain: ['按倍率逐位相加：' + a + '×1000 + ' + b + '×100 + ' + c + '×10 + ' + d + '×1 = ' + val + ' Ω。',
                '×10 位上的 ' + c + ' 表示 ' + c + ' × 10 = ' + (c * 10) + ' Ω。',
                '数值算对还要写清单位：只写「' + val + '」看不出是 Ω，卷面会判不规范。'],
      kp: ['电阻箱', '读数', '单位书写']
    };
  }

  /* ---------- I-U 图像读点（第 21 题） ---------- */
  function genReadIUGraph(r) {
    var R1 = pick(r, [5, 10]), R2 = R1 === 5 ? 10 : 5;
    var uMax = 10, iMax = 2;
    var lines = [
      { R: R1, label: '甲', color: '#0f9b8e' },
      { R: R2, label: '乙', color: '#e37400' }
    ];
    if (ri(r, 0, 1) === 0) {
      var u0 = pick(r, [2, 4, 6, 8, 10]);
      var I0 = Math.round((u0 / R2) * 100) / 100;
      /* 甲乙谁更陡要按 R1/R2 实际大小说，不能写死「乙更陡」：R1 取 5 或 10 两种都出现 */
      var cmp = (R2 < R1)
        ? '乙的图线比甲更陡（同样电压下电流更大），说明乙的电阻更小：乙的电阻是 ' + R2 + ' Ω。'
        : '乙的图线比甲更平缓（同样电压下电流更小），说明乙的电阻更大：乙的电阻是 ' + R2 + ' Ω。';
      return {
        id: 'read.iugraph', kind: 'iugraph', title: '由图像读电流',
        prompt: '如图是甲、乙两个电阻的 I-U 图像，两条图线都是过原点的直线。当乙两端电压为 ' + u0 + ' V 时，通过乙的电流是（　）A',
        fields: [{ type: 'num', label: '电流 =', ans: I0, unit: 'A', tol: 0.01 }],
        tip: '先在横轴找到 U，向上交到「乙」那条线，再读纵坐标。',
        explain: ['横轴是电压 U、纵轴是电流 I，千万别看反。',
                  cmp,
                  'U = ' + u0 + ' V 时，I = U/R = ' + u0 + ' ÷ ' + R2 + ' = ' + I0 + ' A，与图上交点一致。'],
        fig: { type: 'iugraph', uMax: uMax, iMax: iMax, lines: lines }, figBefore: true,
        kp: ['I-U 图像', '欧姆定律']
      };
    }
    return {
      id: 'read.iugraph', kind: 'iugraph', title: '由图像求电阻',
      prompt: '如图是甲、乙两个电阻的 I-U 图像，两条图线都是过原点的直线。乙的电阻是（　）Ω',
      fields: [{ type: 'num', label: 'R乙 =', ans: R2, unit: 'Ω' }],
      tip: '在图线上任取一点，用 R = U/I 算；图线越陡电阻越小。',
      explain: ['图像上每个点都满足 R = U/I。',
                  '乙的图线取点：U = 10 V 时 I = ' + fmtNum(10 / R2) + ' A，R = 10 ÷ ' + fmtNum(10 / R2) + ' = ' + R2 + ' Ω。',
                  '甲、乙两条线斜率不同，说明两个电阻阻值不同；越陡（同样电压下电流越大）电阻越小。'],
      fig: { type: 'iugraph', uMax: uMax, iMax: iMax, lines: lines }, figBefore: true,
      kp: ['I-U 图像', '欧姆定律', '图像求电阻']
    };
  }

  /* ================= 第14周 A/B 卷补进正式模块的题型（2026-12-05）
     只新增题型 id，不改动已有 id（错题键不能失效）；全部为文字情境，零图片依赖。
     导航快速练习（NAV_SPECS）是 11.27 单场小测的复盘卡，本次不动。 ================= */

  function genModelFixedPulley(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var G = pick(r, [20, 30, 40]);
      return {
        id: 'model.fixedpulley', kind: 'fixedpulley', title: '定滑轮：方向变了，力不变',
        prompt: '用定滑轮匀速提升重 ' + G + ' N 的物体，分别沿竖直向下、斜向下、水平方向拉绳。不计绳重和摩擦，三个拉力 F₁、F₂、F₃ 的大小关系是（　）',
        fields: [choiceField(r, 'F₁=F₂=F₃=' + G + ' N', ['F₁>F₂>F₃', 'F₃>F₂>F₁', 'F₁<F₂<F₃'])],
        tip: '定滑轮只改变用力方向，三个方向的拉力都等于物重。',
        explain: ['定滑轮的实质是等臂杠杆，支点在轴心，两侧力臂都是滑轮半径。',
                  '不计绳重和摩擦，拉力 F = G，与绳端方向无关。',
                  '所以三个方向拉力相等，都等于物重 ' + G + ' N。'],
        kp: ['定滑轮', '等臂杠杆', '拉力方向']
      };
    }
    if (v === 1) {
      return {
        id: 'model.fixedpulley', kind: 'fixedpulley', title: '看轮轴判断定/动滑轮',
        prompt: '提升重物时，甲装置的滑轮轴随物体一起上升，乙装置的滑轮轴固定在支架上。下列判断正确的是（　）',
        fields: [choiceField(r, '甲是动滑轮，能省力；乙是定滑轮，改变力的方向',
          ['甲是定滑轮，能省力；乙是动滑轮，改变力的方向', '甲、乙都是定滑轮', '甲、乙都是动滑轮'])],
        tip: '判断口诀：轴跟着物体走是动滑轮，轴固定不动是定滑轮。',
        explain: ['定滑轮与动滑轮的分界只有一条：轮轴是否随物体移动。',
                  '甲的轴随物体上升 → 动滑轮，能省一半力；乙的轴固定 → 定滑轮，只改变力的方向。'],
        kp: ['定滑轮', '动滑轮', '滑轮识别']
      };
    }
    return {
      id: 'model.fixedpulley', kind: 'fixedpulley', title: '动滑轮省力的条件',
      prompt: '用动滑轮匀速提升物体，两段绳子共同承担物重。不计轮重和摩擦，关于拉力 F 与物重 G 的关系，正确的是（　）',
      fields: [choiceField(r, 'F = G/2，但要多拉一倍的距离', ['F = G，能改变力的方向', 'F = 2G，省距离', 'F = G/2，同时省距离'])],
      tip: '动滑轮省一半力，代价是绳端多走一倍距离——省力必费距离。',
      explain: ['动滑轮有两段绳子承担物重，每段承担 G/2，所以 F = G/2。',
                '绳端移动距离 s = 2h，省了力就要多走距离，不能两全。'],
      kp: ['动滑轮', '省力与费距离']
    };
  }

  function genModelCtrlVar(r) {
    var v = ri(r, 0, 3);
    if (v === 0) {
      return {
        id: 'model.ctrlvar', kind: 'ctrlvar', title: '探究 I 与 R：控住什么',
        prompt: '探究“电流与电阻的关系”时，依次换用不同阻值的定值电阻。为了只研究电阻对电流的影响，实验过程中必须保持不变的是（　）',
        fields: [choiceField(r, '定值电阻两端的电压（电压表示数）', ['电源电压', '电路中的电流', '滑动变阻器接入的阻值'])],
        tip: '探究 I-R 关系 = 控制变量法：换电阻，保持它两端电压不变。',
        explain: ['电流同时受电压和电阻影响，研究其中一个必须控住另一个。',
                  '换定值电阻后要调滑动变阻器，使电压表回到原来的示数。'],
        kp: ['控制变量法', '电流与电阻关系']
      };
    }
    if (v === 1) {
      var r1 = pick(r, [5, 10]), r2 = r1 * 2;
      return {
        id: 'model.ctrlvar', kind: 'ctrlvar', title: '换大电阻后怎么调滑片',
        prompt: '探究电流与电阻关系，定值电阻由 ' + r1 + ' Ω 换成 ' + r2 + ' Ω 后，电压表示数会变化。要让电压表示数回到原值，滑动变阻器接入电路的阻值应（　）',
        fields: [choiceField(r, '变大', ['变小', '保持不变', '先变小后变大'])],
        tip: '换大电阻 → 它分到的电压变大 → 变阻器要多分压，接入阻值变大。',
        explain: ['换成更大的定值电阻，串联电路中它分得的电压增大。',
                  '要把它两端电压调回原值，滑动变阻器必须分掉更多电压，所以接入阻值变大。'],
        kp: ['串联分压', '滑动变阻器', '控制变量法']
      };
    }
    if (v === 2) {
      return {
        id: 'model.ctrlvar', kind: 'ctrlvar', title: '闭合开关前滑片置最大处',
      prompt: '连接探究电流与电阻关系的电路后，闭合开关前应把滑动变阻器的滑片移到阻值最大处。这样做的主要目的是（　）',
      fields: [choiceField(r, '保护电路，使电路中电流最小', ['让电压表示数变大', '让定值电阻阻值变大', '使电路总电阻最小'])],
      tip: '开关闭合前阻值最大 = 电流最小 = 保护电路。',
      explain: ['滑片在最大阻值处时，电路总电阻最大，电流最小。',
                '这样即使接线有误也不至于烧坏电流表或用电器。'],
      kp: ['滑动变阻器', '实验操作规范']
      };
    }
    if (ri(r, 0, 1) === 0) {
      return {
        id: 'model.ctrlvar', kind: 'ctrlvar', title: '由数据表得结论：I 与 U',
        prompt: '探究电流与电压的关系（电阻不变），测得数据：U = 1 V 时 I = 0.2 A；U = 2 V 时 I = 0.4 A；U = 3 V 时 I = 0.6 A。分析数据可得出结论（　）',
        fields: [choiceField(r, '电阻一定时，电流与电压成正比',
          ['电阻一定时，电压与电流成反比', '电流一定时，电压与电阻成正比', '无法得出结论'])],
        tip: '电阻不变时看 I 与 U 的比值：比值始终不变，就是成正比。',
        explain: ['I/U = 0.2/1 = 0.4/2 = 0.6/3 = 0.2 A/V，比值一定。',
                  '所以电阻一定时，电流与电压成正比（电压翻倍，电流也翻倍）。'],
        kp: ['控制变量法', '电流与电压关系']
      };
    }
    return {
      id: 'model.ctrlvar', kind: 'ctrlvar', title: '由数据表得结论：I 与 R',
      prompt: '探究电流与电阻的关系（电压保持 2 V 不变），测得数据：R = 5 Ω 时 I = 0.4 A；R = 10 Ω 时 I = 0.2 A；R = 20 Ω 时 I = 0.1 A。分析数据可得出结论（　）',
      fields: [choiceField(r, '电压一定时，电流与电阻成反比',
        ['电压一定时，电流与电阻成正比', '电阻一定时，电流与电压成正比', '无法得出结论'])],
      tip: '电压不变时看 I 与 R 的乘积：乘积始终不变，就是成反比。',
      explain: ['I×R = 0.4×5 = 0.2×10 = 0.1×20 = 2 V，乘积一定。',
                '所以电压一定时，电流与电阻成反比（电阻翻倍，电流减半）。'],
      kp: ['控制变量法', '电流与电阻关系']
    };
  }

  function genAmountHeatCapacity(r) {
    var hot = pick(r, [40, 50, 60]), cold = pick(r, [10, 15, 20, 25]);
    if (hot <= cold) hot = cold * 2;
    return {
      id: 'amount.heatcapacity', kind: 'heatcapacity', title: '同热量比末温与热容量',
      prompt: '同类甲、乙两金属块初温相同，放热相同（无物态变化），甲降温 ' + hot + ' ℃，乙降温 ' + cold + ' ℃。若另取初温相同的甲、乙，让它们吸收相同热量，则（　）',
      fields: [choiceField(r, '甲末温更高，但无法判断甲、乙比热容谁大',
        ['甲末温更低，且甲比热容更大', '乙末温更高，且乙比热容更大', '两末温相同，无法判断比热容'])],
      tip: 'Q = cmΔt 里能比的是 c·m（热容量）；质量未知时不能单独比 c。',
      explain: ['放热相同、甲降温更多 → 甲的 c·m 更小。',
                '新情境初温相同、吸热相同，c·m 小的温升大，所以甲的末温更高。',
                '但质量未知，c·m 小不等于 c 小，比热容无法单独判断。'],
      kp: ['比热容', '热容量', '控制变量']
    };
  }

  function genCalcMeterRatio(r) {
    var r1 = pick(r, [5, 10, 15]), r2 = r1 * 4;
    return {
      id: 'calc.meterratio', kind: 'meterratio', title: '同偏角双量程求电阻比',
      prompt: '两个完全相同的电压表都有 3 V 和 15 V 量程。V₁ 并在串联电阻 R₁=' + r1 + ' Ω 两端（用 3 V 档），V₂ 并在 R₁ 与 R₂ 串联的整体两端（用 15 V 档）。闭合开关后两表偏转角相同，则 R₂ 是 R₁ 的几倍？',
      fields: [{ type: 'num', label: 'R₂ / R₁ =', ans: 4, tol: 0.01 }],
      tip: '同偏角时读数比 = 量程比 5∶1；整体电压是 R₁ 电压的 5 倍，故 R₂=4R₁。',
      explain: ['偏转角相同、量程分别为 3 V 和 15 V，读数之比 U₂/U₁ = 15/3 = 5。',
                '串联分压与电阻成正比：(R₁+R₂)/R₁ = 5。',
                '所以 R₂/R₁ = 5 − 1 = 4。'],
      kp: ['双量程读数', '串联分压']
    };
  }

  function genCalcSingleAmmeter(r) {
    var i1 = pick(r, [0.2, 0.25, 0.3]), di = pick(r, [0.1, 0.15, 0.2]), r0 = pick(r, [10, 20, 30]);
    /* di=i1 时 Rx 恰好等于 R₀，答案就写在题干里了：换一个示数差 */
    if (Math.abs(di - i1) < 1e-9) di = 0.1;
    var rx = Math.round(i1 * r0 / di * 100) / 100;
    return {
      id: 'calc.singleammeter', kind: 'singleammeter', title: '一只电流表测未知电阻',
      prompt: '电源电压不变，已知电阻 R₀=' + r0 + ' Ω。只闭合总开关时电流表示数为 ' + fmtNum(i1) + ' A；再闭合支路开关使 Rx 与 R₀ 并联，电流表示数为 ' + fmtNum(i1 + di) + ' A。求 Rx 的阻值（Ω）。',
      fields: [{ type: 'num', label: 'Rx =', ans: rx, unit: 'Ω', tol: 0.01 }],
      tip: '先借 R₀ 求电源电压 U=I₁R₀，再用两次示数差得 Ix，最后 Rx=U/Ix。',
      explain: ['只闭合总开关：只有 R₀ 工作，U = I₁R₀ = ' + fmtNum(i1) + ' A × ' + r0 + ' Ω。',
                '两开关闭合：电流表在干路，Rx 支路电流 Ix = I₂ − I₁ = ' + fmtNum(di) + ' A。',
                '并联支路电压相等：Rx = U/Ix = I₁R₀/(I₂−I₁) = ' + fmtNum(rx) + ' Ω。'],
      kp: ['并联分流', '欧姆定律', '单表测电阻']
    };
  }

  function genCalcSensorDivider(r) {
    var cases = [[18, 12, 60], [6, 1, 50], [12, 4, 20], [18, 6, 30]];
    var c = pick(r, cases), u = c[0], u0 = c[1], rs = c[2];
    var r0 = Math.round(u0 * rs / (u - u0) * 100) / 100;
    return {
      id: 'calc.sensordivider', kind: 'sensordivider', title: '传感器串联分压反求定值电阻',
      prompt: '传感器电路由定值电阻 R₀ 与气敏电阻串联，电源电压为 ' + u + ' V，电压表并在 R₀ 两端，示数为 ' + u0 + ' V。此时气敏电阻为 ' + rs + ' Ω。求 R₀ 的阻值（Ω）。',
      fields: [{ type: 'num', label: 'R₀ =', ans: r0, unit: 'Ω', tol: 0.01 }],
      tip: '串联先求传感器两端电压，再用同一电流求 R₀：R₀ = U₀·R/(U−U₀)。',
      explain: ['串联分压：气敏电阻两端电压 U_R = U − U₀ = ' + (u - u0) + ' V。',
                '电路电流 I = U_R/R = ' + (u - u0) + ' V / ' + rs + ' Ω。',
                '所以 R₀ = U₀/I = ' + fmtNum(r0) + ' Ω。'],
      kp: ['串联分压', '欧姆定律', '传感器']
    };
  }

  function genReadSensorPoint(r) {
    var cases = [[0.031, 50, 0.035, 10, 0.033], [0.030, 60, 0.036, 12, 0.033], [0.032, 40, 0.038, 10, 0.035]];
    var c = pick(r, cases), c1 = c[0], v1 = c[1], c2 = c[2], v2 = c[3], cx = c[4];
    var vx = Math.round((v1 + (v2 - v1) * (cx - c1) / (c2 - c1)) * 100) / 100;
    return {
      id: 'read.sensorpoint', kind: 'sensorpoint', title: '传感器关系曲线上读点',
      prompt: '某传感器阻值随二氧化碳浓度线性变化：浓度 ' + c1 + '% 时阻值为 ' + v1 + ' Ω，浓度 ' + c2 + '% 时阻值为 ' + v2 + ' Ω。浓度为 ' + cx + '% 时，阻值是多少 Ω？',
      fields: [{ type: 'num', label: '阻值 =', ans: vx, unit: 'Ω', tol: 0.01 }],
      tip: '先算浓度走了全程的几分之几，阻值也按同样比例从 v₁ 走到 v₂。',
      explain: ['浓度从 ' + c1 + '% 到 ' + c2 + '%，变化量 ' + fmtNum(c2 - c1) + '%。',
                '目标浓度 ' + cx + '% 走过全程的 ' + fmtNum((cx - c1) / (c2 - c1)) + '。',
                '阻值 = ' + v1 + ' + (' + v2 + ' − ' + v1 + ') × ' + fmtNum((cx - c1) / (c2 - c1)) + ' = ' + fmtNum(vx) + ' Ω。'],
      /* 题设图：标签写「读图取点」，图上必须真有曲线；只画已知两点，不标目标阻值 */
      fig: { type: 'sensorpoint', c1: c1, v1: v1, c2: c2, v2: v2, cx: cx }, figBefore: true,
      kp: ['读图取点', '线性关系', '传感器']
    };
  }

  /* ================= 欧姆定律单元测试卷补题（2026-12-12）
     只新增题型 id，不动已有 id（错题键不能失效）；全部文字情境、零图片依赖。
     固定案例表 pick(r, cases)：pools/页面两套枚举口径同饱和，避免容量表漂移。 ================= */

  function genModelTempRes(r) {
    var cases = [
      { title: '玻璃加热后导电',
        fig: { type: 'ohm', kind: 'heatglass' },
        prompt: '常温下玻璃是绝缘体，把玻璃接入如图所示的电路后小灯泡不亮；用酒精灯把玻璃加热到红炽状态，小灯泡逐渐亮起来。由此可以得出的结论是（　）',
        right: '玻璃的电阻随温度升高而减小，高温下能导电',
        wrong: ['玻璃一直是导体，只是常温下电流太小', '导体和绝缘体之间有绝对界限，永不改变', '加热使玻璃两端的电压变大，电流才变大'],
        tip: '玻璃常温绝缘、高温导电：温度升高时玻璃电阻减小；导体与绝缘体没有绝对界限。',
        exp: ['常温下玻璃电阻极大，几乎没有电流，灯泡不亮。',
              '加热到红炽状态后玻璃电阻显著减小，变成导体，电路接通灯泡变亮。',
              '这说明导体与绝缘体之间没有绝对界限，玻璃的电阻随温度升高而减小。'] },
      { title: '灯丝冷态与热态电阻',
        prompt: '白炽灯灯丝（钨丝）不通电时的冷态电阻约为 100 Ω，正常发光时的热态电阻约为 1000 Ω。造成这一差异的原因是（　）',
        right: '金属导体的电阻随温度升高而增大',
        wrong: ['电阻是导体本身性质，与温度无关', '灯丝发光时电阻为零，电流才大', '灯丝热胀冷缩后长度变短，所以电阻变大'],
        tip: '金属导体温度越高电阻越大；玻璃等非金属则相反。',
        exp: ['灯丝不通电时温度低（冷态），电阻较小；正常发光时灯丝温度两千多摄氏度，电阻显著增大。',
              '金属导体的电阻随温度升高而增大，所以冷态电阻远小于热态电阻。',
              '这也解释了开灯瞬间电流很大、灯丝容易在此时烧断。'] }
    ];
    var c = pick(r, cases);
    return {
      id: 'model.tempres', kind: 'tempres', title: c.title, prompt: c.prompt,
      fields: [choiceField(r, c.right, c.wrong)],
      fig: c.fig || null, figBefore: !!c.fig,
      tip: c.tip, explain: c.exp, kp: ['温度对电阻的影响', '导体与绝缘体']
    };
  }

  function genModelMeterRole(r) {
    var cases = [
      { title: '三只电表的表种',
        fig: { type: 'ohm', kind: 'meter3' },
        prompt: '如图所示的电路中，①、②、③是三只电表（图中只标位置，未标表种）。要使 L₁、L₂ 都能发光，①②③依次应是（　）',
        right: '①电流表、②电压表、③电流表',
        wrong: ['①电压表、②电流表、③电压表', '三只都是电流表', '三只都是电压表'],
        tip: '串联位置放电流表、并联位置放电压表；放反会短路或断路。',
        exp: ['①串在干路、③串在 L₂ 支路：这些位置要让电流通过，只能是电流表。',
              '②并在 L₁ 两端：这是测电压的位置，只能是电压表（内阻极大）。',
              '若②填电流表会把 L₁ 短路；若①或③填电压表，电路就被断开，灯都不亮。'] },
      { title: '互换电表后的现象',
        prompt: '原电路里甲表（电流表）串联测灯泡电流、乙表（电压表）并联测灯泡电压。若把这两只表的位置互换，闭合开关后（　）',
        right: '灯泡几乎不亮，原甲表无示数、原乙表有示数接近电源电压',
        wrong: ['灯泡正常发光，两表示数都不变', '灯泡烧坏，两表示数都为零', '电流表被烧坏，电压表无示数'],
        tip: '电流表内阻极小（近似导线），电压表内阻极大（近似断路）。',
        exp: ['原甲表（电流表）并联在灯泡两端，等于用导线把灯泡短路，灯泡几乎不亮。',
              '原乙表（电压表）串进电路，电路总电阻极大，电流极小；它两端分到接近电源电压。',
              '所以电流表无示数、电压表有示数且接近电源电压。'] },
      { title: '由示数定干路支路',
        fig: { type: 'circuit', kind: 'parallel' },
        prompt: '并联电路中两只电流表 A₁、A₂ 一处测干路、一处测支路，示数分别为 0.4 A 和 0.3 A。示数较大的那只表所在位置是（　）',
        right: '干路（干路电流等于各支路电流之和）',
        wrong: ['支路（支路电流总比干路大）', '一定是 L₂ 支路', '无法判断，要看灯泡电阻'],
        tip: '并联：I干 = I₁ + I₂，干路电流一定大于任一支路电流。',
        exp: ['并联电路中干路电流等于各支路电流之和。',
              '0.4 A > 0.3 A，所以示数 0.4 A 的表在干路，0.3 A 的表在某一支路。',
              '另一支路电流 = 0.4 − 0.3 = 0.1 A。'] }
    ];
    var c = pick(r, cases);
    return {
      id: 'model.meterrole', kind: 'meterrole', title: c.title, prompt: c.prompt,
      fields: [choiceField(r, c.right, c.wrong)],
      fig: c.fig || null, figBefore: !!c.fig,
      tip: c.tip, explain: c.exp, kp: ['电表类型', '串并联', '并联电流']
    };
  }

  function genModelDynMeter(r) {
    var cases = [
      { title: '开关切换后的电压',
        prompt: '两灯 L₁、L₂ 串联接在电源上，电压表并联在 L₁ 两端。S₁ 断开、S₂ 闭合时电压表测电源两端电压，示数为 4.5 V；S₁ 闭合、S₂ 断开时电压表测 L₁ 两端电压，示数为 3 V。则 L₂ 两端电压为（　）',
        right: '1.5 V',
        wrong: ['4.5 V', '3 V', '7.5 V'],
        tip: '串联分压：U总 = U₁ + U₂，电压表测的是哪段就读哪段的电压。',
        exp: ['S₁ 断开、S₂ 闭合时电压表并在电源两端，读到的 4.5 V 就是电源电压。',
              'S₁ 闭合、S₂ 断开时电压表并在 L₁ 两端，读到 U₁ = 3 V。',
              '串联分压 U总 = U₁ + U₂，所以 U₂ = 4.5 − 3 = 1.5 V。'] },
      { title: '滑片右移：三表变化',
        fig: { type: 'ohm', kind: 'dynslide' },
        prompt: '如图，定值电阻 R 与滑动变阻器串联，电流表测电路电流，电压表 V₁ 并在 R 两端、V₂ 并在滑动变阻器两端。滑片向右移动使变阻器接入电阻变大时（　）',
        right: '电流表示数变小，V₁ 变小，V₂ 变大',
        wrong: ['电流表示数变大，V₁ 变大，V₂ 变小', '两个电压表示数都变大', '两电压表示数都不变，只有电流表变'],
        tip: '串联分压：电阻越大分到的电压越多；总电阻变大则电流变小。',
        exp: ['变阻器接入电阻变大 → 总电阻变大 → 电流表示数变小。',
              'V₁ 测 R 两端：U₁ = IR，电流变小所以 V₁ 变小。',
              'V₂ 测变阻器两端：U₂ = U总 − U₁，U₁ 变小所以 V₂ 变大；两电压表示数之和始终等于电源电压。'] },
      { title: '滑片右移：灯泡亮暗',
        fig: { type: 'ohm', kind: 'dynslide' },
        prompt: '如图，灯泡与滑动变阻器串联，变阻器接入的是「左下接线柱 + 滑片」这一段。滑片向右移动时（　）',
        right: '接入电阻变大，电流变小，灯泡变暗',
        wrong: ['接入电阻变小，电流变大，灯泡变亮', '接入电阻不变，灯泡亮度不变', '灯泡被短路，立即熄灭'],
        tip: '看下面接了哪个接线柱：滑片离它越远，接入电阻越大。',
        exp: ['接左下接线柱，真正接入的是左端到滑片之间的电阻丝。',
              '滑片向右移动，这段电阻丝变长，接入电阻变大。',
              '总电阻变大 → 电流变小 → 灯泡变暗。'] }
    ];
    var c = pick(r, cases);
    return {
      id: 'model.dynmeter', kind: 'dynmeter', title: c.title, prompt: c.prompt,
      fields: [choiceField(r, c.right, c.wrong)],
      fig: c.fig || null, figBefore: !!c.fig,
      tip: c.tip, explain: c.exp, kp: ['动态电路', '串联分压', '滑动变阻器']
    };
  }

  /* ---------- 元件限额：串联取最小电流、并联取最小电压（第16周 A 卷第 7 题） ---------- */
  function genModelCircuitLimit(r) {
    var cases = [
      { mode: 'series', vals: [0.3, 0.2, 0.25] },
      { mode: 'series', vals: [0.5, 0.4, 0.6] },
      { mode: 'parallel', vals: [3, 6, 4.5] }
    ];
    var c = pick(r, cases), vals = c.vals;
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var sum = Math.round(vals.reduce(function (a, b) { return a + b; }, 0) * 100) / 100;
    var avg = Math.round(sum / vals.length * 100) / 100;
    if (c.mode === 'series') {
      return {
        id: 'model.circuitlimit', kind: 'circuitlimit', title: '串联：允许的最大电流',
        prompt: '小灯泡 L₁、L₂、L₃ 串联，允许通过的最大电流分别是 ' + vals[0] + ' A、' + vals[1] + ' A、' + vals[2] + ' A。此电路允许通过的最大电流是（　）',
        fields: [choiceField(r, lo + ' A', [hi + ' A', sum + ' A', avg + ' A'])],
        tip: '串联电流处处相等，每个元件都要能承受 → 取各元件允许电流中的最小值。',
        explain: ['串联电路只有一条路径，电流处处相等。',
                  '电流一旦超过任何一个元件的允许值，它就会被烧坏。',
                  '所以允许的最大电流 = min(' + vals.join('、') + ') = ' + lo + ' A。'],
        kp: ['串联', '电流规律', '安全用电']
      };
    }
    return {
      id: 'model.circuitlimit', kind: 'circuitlimit', title: '并联：允许的最大电压',
      prompt: '三个元件并联，额定电压分别是 ' + vals[0] + ' V、' + vals[1] + ' V、' + vals[2] + ' V。电源电压最大不能超过（　）',
      fields: [choiceField(r, lo + ' V', [hi + ' V', sum + ' V', avg + ' V'])],
      tip: '并联各支路电压相等，每个元件都要能承受 → 取各额定电压中的最小值。',
      explain: ['并联电路各支路两端电压相等，都等于电源电压。',
                '电源电压超过最小额定电压，那个元件就会被烧坏。',
                '所以电源电压最大 = min(' + vals.join('、') + ') = ' + lo + ' V。'],
      kp: ['并联', '电压规律', '安全用电']
    };
  }

  function genCalcSensorAlarm(r) {
    var cases = [
      { fig: { type: 'ohm', kind: 'gasalarm' },
        prompt: '天然气泄漏报警器：气敏电阻 R₀ 与定值电阻 R=100 Ω 串联，电源电压 4.5 V，报警器（可视为电压表）并联在 R₀ 两端。当报警器示数达到 3 V 时报警。求此时通过 R 的电流和 R₀ 的阻值。',
        parts: [['通过 R 的电流', (4.5 - 3) / 100, 'A'], ['R₀ 的阻值', 3 / ((4.5 - 3) / 100), 'Ω']],
        tip: '串联先求另一个电阻两端电压，再用同一电流串起两段。',
        exp: ['R₀ 两端 3 V，则定值电阻 R 两端 U_R = 4.5 − 3 = 1.5 V。',
              '电流 I = U_R/R = 1.5/100 = 0.015 A，串联电路电流处处相等。',
              'R₀ = U₀/I = 3/0.015 = 200 Ω。'] },
      { fig: { type: 'ohm', kind: 'windforce' },
        prompt: '风力测定装置：定值电阻 R₀=4 Ω 与压敏电阻 R 串联，电源 12 V，电压表并在 R 两端。压敏电阻阻值随风力线性变化：风力 0 N 时 R=16 Ω，风力 800 N 时 R=0 Ω。当电压表示数为 8 V 时，求电路电流、此时 R 的阻值与对应风力。',
        parts: [['电路电流', (12 - 8) / 4, 'A'], ['压敏电阻 R', 8 / ((12 - 8) / 4), 'Ω'], ['对应风力', (16 - 8) / 16 * 800, 'N']],
        tip: '先由 R₀ 两端电压求电流，再求压敏电阻，最后按线性关系折回风力。',
        exp: ['压敏电阻两端 8 V，则 R₀ 两端 U₀ = 12 − 8 = 4 V。',
              '电流 I = 4/4 = 1 A；R = 8/1 = 8 Ω。',
              'R 从 16 Ω（0 N）线性降到 0 Ω（800 N），8 Ω 正好在中间，对应风力 400 N。'] },
      { fig: { type: 'ohm', kind: 'height' },
        prompt: '身高测量仪：定值电阻 R₁=15 Ω 与滑动变阻器 R₂ 串联，电源 21 V，电压表并在 R₂ 两端、电流表串联。滑片每移动 1 cm，R₂ 接入阻值变化 1 Ω；身高 120 cm 时 R₂ 接入为 0 Ω。当电流表示数为 0.6 A 时，求电压表示数、R₂ 接入阻值与身高。',
        parts: [['电压表示数', 21 - 0.6 * 15, 'V'], ['R₂ 接入阻值', (21 - 0.6 * 15) / 0.6, 'Ω'], ['身高', 120 + (21 - 0.6 * 15) / 0.6, 'cm']],
        tip: '先算 R₁ 分到的电压，剩下的就是 R₂ 两端电压，再折回长度与身高。',
        exp: ['U₁ = IR₁ = 0.6×15 = 9 V，则电压表示数 U₂ = 21 − 9 = 12 V。',
              'R₂ = U₂/I = 12/0.6 = 20 Ω。',
              '每 1 cm 变 1 Ω，接入 20 Ω 对应滑片上移 20 cm，身高 = 120 + 20 = 140 cm。'] },
      { fig: { type: 'nav', kind: 'fuel' },
        prompt: '油量表：电源 6 V，定值电阻 R₀=10 Ω 与滑动变阻器 R 串联，电流表（改装成油量表）串联在电路中。油量最少时 R=20 Ω，油量最多时 R=0 Ω。求油量最少与最多时电流表的示数。',
        parts: [['油量最少时电流', 6 / (10 + 20), 'A'], ['油量最多时电流', 6 / 10, 'A']],
        tip: '浮子带动滑片：油量越多，接入电阻越小，电流越大。',
        exp: ['油量最少时 R=20 Ω，总电阻 10+20=30 Ω，I = 6/30 = 0.2 A。',
              '油量最多时 R=0 Ω，总电阻 10 Ω，I = 6/10 = 0.6 A。',
              '所以油量表（电流表）示数随油量增多而变大。'] }
    ];
    var c = pick(r, cases);
    var fields = c.parts.map(function (p) {
      return { type: 'num', label: p[0] + ' =', ans: Math.round(p[1] * 100) / 100, unit: p[2], tol: 0.01 };
    });
    return {
      id: 'calc.sensoralarm', kind: 'sensoralarm', title: '传感器报警/测量综合',
      prompt: c.prompt, fields: fields,
      fig: c.fig || null, figBefore: !!c.fig,
      tip: c.tip, explain: c.exp, kp: ['传感器', '串联分压', '欧姆定律']
    };
  }

  function genCalcReplaceRx(r) {
    var cases = [
      { prompt: '并联电路中 R₁=30 Ω，电流表 A 测干路、A₁ 测 R₁ 支路，两表指针停在同一位置：A₁ 用 0~0.6 A 量程、A 用 0~3 A 量程，指针都指在各自量程的 1/3 处。求 A₁ 示数、A 示数、电源电压、另一支路电阻 R₂；再用未知电阻 Rx 替换 R₂ 后，只有 A 的示数变化且减少了 0.3 A，求 Rx。',
        parts: [['A₁ 示数', 0.2, 'A'], ['A 示数', 1, 'A'], ['电源电压', 6, 'V'], ['R₂ 阻值', 7.5, 'Ω'], ['Rx 阻值', 12, 'Ω']],
        tip: '同一指针位置：0~3 A 量程读数是 0~0.6 A 的 5 倍；替换支路时另一支路不受影响。',
        exp: ['两表同一位置，A₁ 读 0.2 A，则干路 A 读 5×0.2 = 1 A。',
              '电源电压 U = I₁R₁ = 0.2×30 = 6 V；I₂ = 1 − 0.2 = 0.8 A，R₂ = 6/0.8 = 7.5 Ω。',
              '替换 R₂（不是 R₁）时 A₁ 不变、只有 A 变：A 新示数 1−0.3 = 0.7 A，I₂′ = 0.7−0.2 = 0.5 A，Rx = 6/0.5 = 12 Ω。'] },
      { prompt: '并联电路接在 6 V 电源上，R₁=20 Ω，电流表 A₁ 串在 R₁ 支路（0~0.6 A 量程）、A 串在干路（0~3 A 量程），两表指针停在同一位置。求 A₁ 示数、A 示数、R₂；若用 Rx 替换 R₂ 后干路电流减少了 0.6 A，求 Rx。',
        parts: [['A₁ 示数', 0.3, 'A'], ['A 示数', 1.5, 'A'], ['R₂ 阻值', 5, 'Ω'], ['Rx 阻值', 10, 'Ω']],
        tip: '并联各支路互不影响：替换 R₂ 时 R₁ 支路电流不变，干路减少量就是 R₂ 支路的减少量。',
        exp: ['I₁ = U/R₁ = 6/20 = 0.3 A；由两表同一位置知干路 A = 5×0.3 = 1.5 A。',
              'I₂ = 1.5 − 0.3 = 1.2 A，R₂ = 6/1.2 = 5 Ω。',
              '替换 R₂ 后干路减少 0.6 A，即 I₂′ = 1.2 − 0.6 = 0.6 A，Rx = 6/0.6 = 10 Ω。'] }
    ];
    var c = pick(r, cases);
    var fields = c.parts.map(function (p) {
      return { type: 'num', label: p[0] + ' =', ans: Math.round(p[1] * 100) / 100, unit: p[2], tol: 0.01 };
    });
    return {
      id: 'calc.replaceRx', kind: 'replaceRx', title: '替换电阻求 Rx',
      prompt: c.prompt, fields: fields,
      fig: { type: 'ohm', kind: 'dualrange' }, figBefore: true,
      tip: c.tip, explain: c.exp, kp: ['并联分流', '双量程读数', '替换法']
    };
  }

  /* ---------- 电功与电功率：P = UI、W = UIt、P = U²/R（第16周 A 卷 14/17(3) 题、B 卷 13(3) 题） ---------- */
  function genCalcElectricPower(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var c0 = pick(r, [[6, 0.2], [3, 0.4], [12, 0.5]]);
      var u0 = c0[0], i0 = c0[1], p0 = Math.round(u0 * i0 * 100) / 100;
      return {
        id: 'calc.electricpower', kind: 'electricpower', title: '电功率 P = UI',
        prompt: '某用电器两端电压为 ' + u0 + ' V，通过它的电流为 ' + i0 + ' A。求它的电功率。',
        fields: [
          choiceField(r, 'P = UI', ['P = U/I', 'P = I/R', 'P = UIt'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：U =', ans: u0, unit: 'V' },
          { type: 'num', label: 'I =', ans: i0, unit: 'A' },
          { type: 'num', label: '第 3 步 代入：P =', ans: p0, unit: 'W' }
        ],
        tip: '电功率 P = UI：电压乘电流，单位 W。',
        explain: ['P = UI = ' + u0 + ' × ' + i0 + ' = ' + fmtNum(p0) + ' W。'],
        kp: ['电功率', '计算']
      };
    }
    if (v === 1) {
      var c1 = pick(r, [[6, 0.2, 5], [3, 0.4, 2], [12, 0.5, 10]]);
      var u1 = c1[0], i1 = c1[1], min1 = c1[2], t1 = min1 * 60;
      var w1 = Math.round(u1 * i1 * t1 * 100) / 100;
      return {
        id: 'calc.electricpower', kind: 'electricpower', title: '电功 W = UIt',
        prompt: '某用电器两端电压为 ' + u1 + ' V，通过它的电流为 ' + i1 + ' A，工作 ' + min1 + ' min。求电流做的功。',
        fields: [
          choiceField(r, 'W = UIt', ['W = UI/t', 'W = Pt²', 'W = Fs'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：t =', ans: t1, unit: 's' },
          { type: 'num', label: 'U =', ans: u1, unit: 'V' },
          { type: 'num', label: 'I =', ans: i1, unit: 'A' },
          { type: 'num', label: '第 3 步 代入：W =', ans: w1, unit: 'J' }
        ],
        tip: 'W = UIt：时间先换成秒（1 min = 60 s）再代入。',
        explain: ['t = ' + min1 + ' min = ' + t1 + ' s。',
                  'W = UIt = ' + u1 + ' × ' + i1 + ' × ' + t1 + ' = ' + fmtNum(w1) + ' J。'],
        kp: ['电功', '计算', '单位换算']
      };
    }
    var c2 = pick(r, [[6, 10], [3, 5], [12, 20]]);
    var u2 = c2[0], R2 = c2[1], p2 = Math.round(u2 * u2 / R2 * 100) / 100;
    return {
      id: 'calc.electricpower', kind: 'electricpower', title: '电功率 P = U²/R',
      prompt: '某定值电阻 R = ' + R2 + ' Ω，两端电压为 ' + u2 + ' V。求它消耗的电功率。',
      fields: [
        choiceField(r, 'P = U²/R', ['P = U/R²', 'P = UR', 'P = U²·R'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：U =', ans: u2, unit: 'V' },
        { type: 'num', label: 'R =', ans: R2, unit: 'Ω' },
        { type: 'num', label: '第 3 步 代入：P =', ans: p2, unit: 'W' }
      ],
      tip: '只知道 U 和 R 时用 P = U²/R（由 P = UI、I = U/R 推出）。',
      explain: ['I = U/R = ' + u2 + ' ÷ ' + R2 + ' = ' + fmtNum(u2 / R2) + ' A。',
                'P = UI = U²/R = ' + u2 + '² ÷ ' + R2 + ' = ' + fmtNum(p2) + ' W。'],
      kp: ['电功率', '欧姆定律', '计算']
    };
  }

  /* ================= 12 月月考失分补漏（2026-12-21） =================
     七类新题型：原子结构、实物图还原、效率比值、反求 c、信息给予、
     数据表格、多次测量平均值。全部参数化；字段顺序 = 解题步骤。 */

  function genModelAtom(r) {
    var v = ri(r, 0, 3);
    if (v === 0) {
      return {
        id: 'model.atom', kind: 'atom', title: '原子的构成',
        prompt: '关于原子的构成，下列说法正确的是（　）',
        fields: [
          choiceField(r, '原子核由质子和中子构成，核外是电子',
            ['原子由原子核和质子构成', '原子核由电子和中子构成', '原子不带电是因为没有电子'], '第 1 步 选结构：'),
          { type: 'text', label: '第 2 步 原子核内带正电的是', ans: '质子', accept: ['质子', '带正电的质子'], hint: '填“质子/中子/电子”' },
          { type: 'text', label: '第 3 步 原子核内不带电的是', ans: '中子', accept: ['中子', '不带电的中子'], hint: '填“质子/中子/电子”' }
        ],
        tip: '原子 = 原子核（质子 + 中子）+ 核外电子；质子正、中子不带电、电子负。',
        explain: ['原子由带正电的原子核和核外带负电的电子组成，整体不带电。',
                  '原子核由质子和中子构成：质子带正电，中子不带电。',
                  '答“原子核/电子”只说了两层，没答出原子核的内部构成。'],
        kp: ['原子结构', '电荷']
      };
    }
    if (v === 1) {
      return {
        id: 'model.atom', kind: 'atom', title: '三种粒子带电性',
        prompt: '关于质子、中子和电子的带电情况，正确的是（　）',
        fields: [
          choiceField(r, '质子带正电、中子不带电、电子带负电',
            ['质子不带电、中子带正电、电子带负电', '质子带负电、中子不带电、电子带正电', '三种粒子都带电'], '第 1 步 选带电性：'),
          { type: 'text', label: '第 2 步 电子带（　）电', ans: '负', accept: ['负', '负电', '带负电'], hint: '填“正/负/不”' }
        ],
        tip: '记牢：质子正、中子不带电、电子负；原子整体不带电是因为正负电荷数相等。',
        explain: ['质子带正电，中子不带电，电子带负电。',
                  '电子带负电，不是正电；原子不带电是质子数 = 电子数的结果。'],
        kp: ['原子结构', '电荷']
      };
    }
    if (v === 2) {
      return {
        id: 'model.atom', kind: 'atom', title: '吸引不能判定带电',
        prompt: '一个带电的小球靠近甲、乙两根棒，都能吸引它们。下列说法正确的是（　）',
        fields: [
          choiceField(r, '小球带电，甲、乙可能有一个不带电',
            ['甲、乙一定都带正电', '甲、乙一定带异种电荷', '小球一定不带电'], '第 1 步 选判断：'),
          { type: 'text', label: '第 2 步 带电体还能吸引（　）的轻小物体', ans: '不带电', accept: ['不带电', '中性', '不带电的'], hint: '填“带电/不带电”' }
        ],
        tip: '带电体有吸引轻小物体的性质；“被吸引”不能反推对方一定带异种电荷。',
        explain: ['带电体能吸引不带电的轻小物体（静电感应后近端带异种电荷）。',
                  '所以两棒都被吸引，只能确定小球带电，不能确定两棒都带电。',
                  '“异种电荷相吸”只是吸引的一种原因，不是唯一原因。'],
        kp: ['摩擦起电', '电荷相互作用']
      };
    }
    var dir = pick(r, ['顺时针', '逆时针']);
    var opp = dir === '顺时针' ? '逆时针' : '顺时针';
    return {
      id: 'model.atom', kind: 'atom', title: '电子移动与电流方向',
      prompt: '金属导体中自由电子沿' + dir + '方向定向移动，则电流方向是（　）',
      fields: [
        choiceField(r, opp, [dir, '没有电流', '与电子移动方向相同'], '第 1 步 选方向：'),
        { type: 'text', label: '第 2 步 规定电流方向与（　）定向移动方向相反', ans: '自由电子', accept: ['自由电子', '电子', '负电荷'], hint: '填“电子/正电荷”' }
      ],
      tip: '规定正电荷定向移动方向为电流方向；金属里移动的是自由电子，所以电流与电子移动方向相反。',
      explain: ['金属中定向移动的是带负电的自由电子。',
                '电流方向规定为正电荷定向移动的方向，与电子移动方向相反。',
                '电子沿' + dir + '移动，所以电流沿' + opp + '。'],
      kp: ['电流方向', '电荷']
    };
  }

  function genModelPhoto2Circuit(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      return {
        id: 'model.photo2circuit', kind: 'photo2circuit', title: '实物图还原成电路图',
        prompt: '实物连接：电源、开关、定值电阻 R 与灯泡 L 并联在电源两端，电流表串联在干路。对应的电路图应是（　）',
        fields: [
          choiceField(r, 'R 与 L 各占一条支路，开关和电流表在干路',
            ['R 与 L 串联，电流表在干路', 'R 与 L 并联，电流表与 L 串联', '电源被导线直接连通'], '第 1 步 还原连接：'),
          { type: 'text', label: '第 2 步 并联时 R 与 L 两端电压', ans: '相等', accept: ['相等', '相同', '一样大'], hint: '填“相等/不等”' }
        ],
        tip: '画电路图按“连接关系”还原，不按元件摆放位置；并联支路两端电压相等。',
        explain: ['先沿导线找电流路径：R 与 L 各在一条支路上，才是并联。',
                  '开关和电流表在干路，才能同时控制/测量总电流。',
                  '并联各支路两端接在同一对节点上，电压相等。'],
        kp: ['电路图', '并联']
      };
    }
    if (v === 1) {
      var c = pick(r, [[0.5, 0.3], [0.6, 0.2], [0.8, 0.3]]);
      var tot = c[0], i1 = c[1], i2 = Math.round((tot - i1) * 100) / 100;
      return {
        id: 'model.photo2circuit', kind: 'photo2circuit', title: '并联电流：干路与支路',
        prompt: '实物图中两灯并联：干路电流为 ' + fmtNum(tot) + ' A，通过 L₁ 的电流为 ' + fmtNum(i1) + ' A。通过 L₂ 的电流是（　）',
        fields: [
          choiceField(r, 'I₂ = I干 − I₁', ['I₂ = I干 + I₁', 'I₂ = I干 × I₁', 'I₂ = I₁'], '第 1 步 选关系：'),
          { type: 'num', label: '第 2 步 指认量：I干 =', ans: tot, unit: 'A' },
          { type: 'num', label: 'I₁ =', ans: i1, unit: 'A' },
          { type: 'num', label: '第 3 步 代入：I₂ =', ans: i2, unit: 'A', tol: 0.001 }
        ],
        tip: '并联：I干 = I₁ + I₂。已知干路和一条支路，求另一条要“减”，不是“加”。',
        explain: ['先认量：' + fmtNum(tot) + ' A 是干路电流，' + fmtNum(i1) + ' A 是一条支路电流。',
                  'I₂ = I干 − I₁ = ' + fmtNum(tot) + ' − ' + fmtNum(i1) + ' = ' + fmtNum(i2) + ' A。'],
        kp: ['并联电路', '认量']
      };
    }
    return {
      id: 'model.photo2circuit', kind: 'photo2circuit', title: '画电路图不能漏元件',
      prompt: '根据实物图画电路图时，某同学只画了电源和开关，漏掉了小灯泡和定值电阻。画电路图首先要还原的是（　）',
      fields: [
        choiceField(r, '各元件的连接关系',
          ['元件在纸上的摆放位置', '导线的长度和弯曲形状', '电源画在左边还是右边'], '第 1 步 选原则：'),
        { type: 'text', label: '第 2 步 电路图要按实物的（　）画', ans: '连接关系', accept: ['连接关系', '连接方式'], hint: '填“连接关系/位置”' }
      ],
      tip: '电路图是模型的简化：元件符号可以规范画，但串并联关系必须和实物一致，一个都不能漏。',
      explain: ['实物图里每一个用电器都要在电路图里有对应符号。',
                '漏画灯泡、电阻会改变电路模型，后面算电流、电压全跟着错。',
                '导线画直画弯、元件摆哪里都不影响电路，连接关系才是关键。'],
      kp: ['电路图', '模型建立']
    };
  }

  function genAmountEffRatio(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var a = pick(r, [1, 2]), b = pick(r, [2, 3]);
      var eta0 = Math.round(a / (a + b) * 1000) / 10;
      return {
        id: 'amount.effratio', kind: 'effratio', title: '吸热∶损失 → 效率',
        prompt: '某加热过程中，水吸收的热量与散失的热量之比为 ' + a + '∶' + b + '。加热效率是（　）',
        fields: [
          choiceField(r, 'η = Q吸/(Q吸+Q损) = ' + fmtNum(eta0) + '%',
            ['η = ' + fmtNum(Math.round(a / b * 1000) / 10) + '%', 'η = 50%', 'η = ' + fmtNum(Math.round(b / (a + b) * 1000) / 10) + '%'], '第 1 步 选分母：'),
          { type: 'num', label: '第 2 步 代入：η =', ans: eta0, unit: '%', tol: 0.5 },
          { type: 'text', label: '第 3 步 分母 Q吸+Q损 表示', ans: '总能量', accept: ['总能量', '总热量', '吸收与损失之和', 'Q吸+Q损'], hint: '填“总能量/损失”' }
        ],
        tip: '给的是“吸热∶损失”，分母必须把两份加起来；η = 吸热 ÷ (吸热+损失)。',
        explain: ['把吸热记为 ' + a + ' 份、损失记为 ' + b + ' 份。',
                  '总能量 = ' + a + ' + ' + b + ' = ' + (a + b) + ' 份。',
                  'η = ' + a + '/' + (a + b) + ' ≈ ' + fmtNum(eta0) + '%，不是 ' + a + '/' + b + '。'],
        kp: ['加热效率', '认量']
      };
    }
    if (v === 1) {
      return {
        id: 'amount.effratio', kind: 'effratio', title: 'E 与 Q放 谁大',
        prompt: '汽油完全燃烧放出热量 Q放，其中一部分转化为电能 E，其余以废气、散热等形式损失。E 与 Q放 的关系是（　）',
        fields: [
          choiceField(r, 'E < Q放', ['E = Q放', 'E > Q放', '无法比较'], '第 1 步 选关系：'),
          { type: 'text', label: '第 2 步 判断依据是', ans: '能量转化效率小于1', accept: ['能量转化效率小于1', '有能量损失', '存在损耗', '有效率损失'], hint: '填“效率小于1/能量守恒”' }
        ],
        tip: '能量守恒不等于“全部变有用”：总能量守恒，但有用那份一定小于放出的总能量。',
        explain: ['汽油的化学能转化为内能，再转化为电能，每一步都有损失。',
                  'E 只是有用的一部分，所以 E < Q放；写“等于”忽略了损耗。'],
        kp: ['能量守恒', '效率']
      };
    }
    var u = pick(r, [2, 3]), l = pick(r, [3, 5]);
    var eta1 = Math.round(u / (u + l) * 1000) / 10;
    return {
      id: 'amount.effratio', kind: 'effratio', title: '有用功∶损失 → 热机效率',
      prompt: '某热机工作时，有用功与损失能量之比为 ' + u + '∶' + l + '。热机效率是（　）',
      fields: [
        choiceField(r, 'η = W有用/(W有用+W损) = ' + fmtNum(eta1) + '%',
          ['η = ' + fmtNum(Math.round(u / l * 1000) / 10) + '%', 'η = 50%', 'η = ' + fmtNum(Math.round(l / u * 1000) / 10) + '%'], '第 1 步 选分母：'),
        { type: 'num', label: '第 2 步 代入：η =', ans: eta1, unit: '%', tol: 0.5 }
      ],
      tip: '热机效率 = 有用功 ÷ 燃料放出的总能量；给出“有用∶损失”时先把两者相加。',
      explain: ['有用功 ' + u + ' 份，损失 ' + l + ' 份，总能量 ' + (u + l) + ' 份。',
                'η = ' + u + '/' + (u + l) + ' ≈ ' + fmtNum(eta1) + '%。'],
      kp: ['热机效率', '认量']
    };
  }

  function genCalcCsolve(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var c0 = pick(r, [420, 460, 880, 2100]), m0 = pick(r, [0.1, 0.2, 0.5]), dt0 = pick(r, [10, 20, 25]);
      var q0 = Math.round(c0 * m0 * dt0 * 100) / 100;
      return {
        id: 'calc.csolve', kind: 'csolve', title: '反求比热容 c = Q/(mΔt)',
        prompt: '质量 ' + fmtNum(m0) + ' kg 的金属块吸收 ' + fmtNum(q0) + ' J 热量，温度升高 ' + dt0 + '℃。求该金属的比热容。',
        fields: [
          choiceField(r, 'c = Q/(mΔt)', ['c = Q·m·Δt', 'c = mΔt/Q', 'c = Q/m − Δt'], '第 1 步 选公式：'),
          { type: 'num', label: '第 2 步 指认量：m =', ans: m0, unit: 'kg' },
          { type: 'num', label: 'Δt =', ans: dt0, unit: '℃' },
          { type: 'num', label: '第 3 步 代入：c =', ans: c0, unit: 'J/(kg·℃)', tol: 1 }
        ],
        tip: '由 Q = cmΔt 反解：c = Q/(mΔt)。分母是质量乘温度变化，不是放出的热量。',
        explain: ['m = ' + fmtNum(m0) + ' kg，Δt = ' + dt0 + '℃。',
                  'c = Q/(mΔt) = ' + fmtNum(q0) + ' ÷ (' + fmtNum(m0) + ' × ' + dt0 + ') = ' + fmtNum(c0) + ' J/(kg·℃)。'],
        kp: ['比热容', '反求']
      };
    }
    if (v === 1) {
      return {
        id: 'calc.csolve', kind: 'csolve', title: '混合物与相变导致 c 不同',
        prompt: '钢冰（钢制容器内封有水）与同质量纯不锈钢在同样日照下升温不同：钢冰升温更慢。下列解释正确的是（　）',
        fields: [
          choiceField(r, '水熔化吸热，且整体比热容与纯钢不同',
            ['钢冰的质量一定更大', '钢的比热容随形状改变', '温度升高与吸热多少无关'], '第 1 步 选原因：'),
          { type: 'text', label: '第 2 步 水熔化时需要（　）热量', ans: '吸收', accept: ['吸收', '吸热'], hint: '填“吸收/放出”' }
        ],
        tip: '混合物不能只看“钢”：封入的水比热容大，熔化还要吸热，所以同样日照下升温慢。',
        explain: ['Q = cmΔt，同样的 Q、m 下，c 越大 Δt 越小。',
                  '钢冰里含水，水的比热容比钢大得多；冰熔化还要吸收热量。',
                  '所以钢冰升温慢，不能简单说成“保温功能不同”。'],
        kp: ['比热容', '熔化吸热']
      };
    }
    var c2 = pick(r, [390, 420, 460]), m2 = pick(r, [0.2, 0.3, 0.5]);
    var t1 = pick(r, [25, 30]), drop = pick(r, [10, 15]);
    var q2 = Math.round(c2 * m2 * drop * 100) / 100;
    return {
      id: 'calc.csolve', kind: 'csolve', title: '由放热反求比热容',
      prompt: '质量 ' + fmtNum(m2) + ' kg 的物体温度从 ' + t1 + '℃ 降到 ' + (t1 - drop) + '℃，放出 ' + fmtNum(q2) + ' J 热量。求该物体的比热容。',
      fields: [
        choiceField(r, 'c = Q放/(mΔt)', ['c = Q放 × m × Δt', 'c = mΔt/Q放', 'c = Q放/m + Δt'], '第 1 步 选公式：'),
        { type: 'num', label: '第 2 步 指认量：Δt =', ans: drop, unit: '℃' },
        { type: 'num', label: 'm =', ans: m2, unit: 'kg' },
        { type: 'num', label: '第 3 步 代入：c =', ans: c2, unit: 'J/(kg·℃)', tol: 1 }
      ],
      tip: '放热同样用 Q放 = cmΔt；Δt 取“降低了多少”，不是末温。',
      explain: ['Δt = ' + t1 + ' − ' + (t1 - drop) + ' = ' + drop + '℃。',
                'c = Q放/(mΔt) = ' + fmtNum(q2) + ' ÷ (' + fmtNum(m2) + ' × ' + drop + ') = ' + fmtNum(c2) + ' J/(kg·℃)。'],
      kp: ['比热容', '认量']
    };
  }

  function genCalcInfoRead(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var tc = pick(r, [0, 20, 30]), th = tc + pick(r, [40, 60, 80]);
      var k0 = pick(r, [0.04, 0.05]), u0 = Math.round((th - tc) * k0 * 100) / 100;
      return {
        id: 'calc.inforead', kind: 'inforead', title: '信息给予：热电偶',
        prompt: '阅读：两种不同金属组成闭合回路，两个接头存在温差时回路中会产生电流，这就是热电偶。把两接头分别置于 ' + tc + '℃ 和 ' + th + '℃ 环境中，电压 U = k(热端温度−冷端温度)。',
        fields: [
          choiceField(r, '电源', ['用电器', '开关', '导线'], '第 1 问 元件角色：'),
          choiceField(r, '内能转化为电能', ['电能转化为内能', '机械能转化为电能', '化学能转化为电能'], '第 2 问 能量转化：'),
          { type: 'num', label: '第 3 问 两接头温差 =', ans: th - tc, unit: '℃' },
          choiceField(r, '相等', ['串联的第一个大', '串联的第二个大', '无法判断'], '第 4 问 串联电流：'),
          { type: 'num', label: '第 5 问 若 k = ' + fmtNum(k0) + ' mV/℃，U =', ans: u0, unit: 'mV', tol: 0.01 }
        ],
        tip: '信息题先读材料：温差 → 电流，说明它对外供电（电源），能量来自内能。',
        explain: ['材料中“温差产生电流”= 对外供电，所以热电偶相当于电源，内能转化为电能。',
                  '串联电路中电流处处相等，与元件是什么无关。',
                  'Δt = ' + th + ' − ' + tc + ' = ' + (th - tc) + '℃；U = kΔt = ' + fmtNum(k0) + ' × ' + (th - tc) + ' = ' + fmtNum(u0) + ' mV。'],
        kp: ['信息给予', '能量转化', '串联电流']
      };
    }
    if (v === 1) {
      var k1 = pick(r, [0.02, 0.04, 0.05]), dt1 = pick(r, [10, 20]);
      var dt2 = pick(r, [40, 50, 80]);
      var u1 = Math.round(k1 * dt1 * 100) / 100, u2 = Math.round(k1 * dt2 * 100) / 100;
      return {
        id: 'calc.inforead', kind: 'inforead', title: '信息给予：线性外推',
        prompt: '阅读：某传感器的输出电压 U 与温差 Δt 成正比，U = kΔt。已知 Δt = ' + dt1 + '℃ 时 U = ' + fmtNum(u1) + ' V。求 Δt = ' + dt2 + '℃ 时的 U。',
        fields: [
          { type: 'text', label: '第 1 步 材料给出的关系是', ans: 'U=kΔt', accept: ['U=kΔt', 'U与Δt成正比', '电压与温差成正比'], hint: '写公式或“成正比”' },
          { type: 'num', label: '第 2 步 求 k =', ans: k1, unit: 'V/℃', tol: 0.0001 },
          { type: 'num', label: '第 3 步 代入：Δt = ' + dt2 + '℃ 时 U =', ans: u2, unit: 'V', tol: 0.01 },
          choiceField(r, '相等', ['正比时电流也变大很多', '无法判断', '第二个更大'], '第 4 问 与电阻串联的电流：')
        ],
        tip: '正比关系先求比例系数 k，再外推；别凭感觉把温差翻倍就写成电压翻倍以外的数。',
        explain: ['k = U/Δt = ' + fmtNum(u1) + ' ÷ ' + dt1 + ' = ' + fmtNum(k1) + ' V/℃。',
                  'U₂ = kΔt₂ = ' + fmtNum(k1) + ' × ' + dt2 + ' = ' + fmtNum(u2) + ' V。',
                  '与电阻串联时电流处处相等，不随元件两端电压各自变化。'],
        kp: ['信息给予', '正比关系', '串联电流']
      };
    }
    return {
      id: 'calc.inforead', kind: 'inforead', title: '信息给予：热敏电阻',
      prompt: '阅读：某热敏电阻的阻值随温度升高而减小。它与定值电阻 R 串联接在电源两端，电压表测热敏电阻两端电压。温度升高时（　）',
      fields: [
        choiceField(r, '热敏电阻阻值变小，电流变大，R 两端电压变大，热敏电阻两端电压变小',
          ['热敏电阻阻值变大，电流变小', '电流不变，电压全部加在 R 上', 'R 两端电压变小，热敏电阻两端电压变大'], '第 1 问 动态链：'),
        { type: 'text', label: '第 2 问 材料中必须先抓住的一句是', ans: '阻值随温度升高而减小', accept: ['阻值随温度升高而减小', '温度升高阻值减小'], hint: '照材料原意填' }
      ],
      tip: '信息题的第一句话就是推理起点；串联分压中，某元件阻值变小，它分到的电压也变小。',
      explain: ['材料给出：温度升高 → 热敏电阻阻值减小。',
                '串联总电阻变小 → 电流变大 → 定值电阻 R 两端电压 U_R = IR 变大。',
                '电源电压不变，所以热敏电阻两端电压 U − U_R 变小。'],
      kp: ['信息给予', '动态电路', '串联分压']
    };
  }

  function genReadDataTable(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      return {
        id: 'read.datatable', kind: 'datatable', title: '设计实验记录表',
        prompt: '伏安法测电阻时记录了 3 组电压、电流数据。设计记录表时，表头应包含（　）',
        fields: [
          choiceField(r, '实验次数、电压 U/V、电流 I/A、电阻 R/Ω',
            ['实验次数、电压 U、电流 I', '电压、电流、温度、时间', '只有电阻 R 一列'], '第 1 步 选表头：'),
          { type: 'text', label: '第 2 步 表头中物理量必须写清', ans: '单位和符号', accept: ['单位和符号', '单位', '物理量符号和单位'], hint: '填“单位/数值”' }
        ],
        tip: '表头 = 物理量符号 + 单位；每一列对应一个要记录的量，电阻列由 U/I 算出。',
        explain: ['测电阻要记录每次的 U、I，并算出 R = U/I，所以四列都不能少。',
                  '只写“电压、电流”不写单位，数据无法比较，也拿不到实验分。'],
        kp: ['实验规范', '数据表格']
      };
    }
    if (v === 1) {
      return {
        id: 'read.datatable', kind: 'datatable', title: '一次测量就下结论',
        prompt: '某同学测电阻只测了一次就写结论。老师要求补表格并多次测量。下列做法正确的是（　）',
        fields: [
          choiceField(r, '表格至少 3 行，记录不同电压下的 U、I、R，再取平均值',
            ['只在表格里补一行相同数据', '把一次测量的结果抄 3 遍', '把三次不同电阻的数据直接相加'], '第 1 步 选做法：'),
          { type: 'text', label: '第 2 步 多次测量取平均值的目的是', ans: '减小误差', accept: ['减小误差', '减小实验误差'], hint: '填“减小误差/求准确值”' }
        ],
        tip: '多次测量要改变条件测不同数据；同一数据抄三遍不算多次测量。',
        explain: ['移动滑片改变电压，得到 3 组 U、I，分别算 R。',
                  '再取平均值减小误差，定值电阻的阻值不随电压改变。'],
        kp: ['实验规范', '多次测量']
      };
    }
    return {
      id: 'read.datatable', kind: 'datatable', title: '补表格缺的列',
      prompt: '测小灯泡电阻时，某同学设计的表格只留了“实验次数、电压 U/V、电流 I/A”三列。还缺哪一列？',
      fields: [
        choiceField(r, '电阻 R/Ω', ['温度 t/℃', '质量 m/kg', '路程 s/m'], '第 1 步 选缺列：'),
        { type: 'text', label: '第 2 步 缺的列应写成', ans: '电阻R/Ω', accept: ['电阻R/Ω', '电阻R', 'R/Ω'], hint: '写“物理量符号/单位”' }
      ],
      tip: '伏安法测电阻的表格必须有 R = U/I 这一列；表头写“电阻R/Ω”最规范。',
      explain: ['实验目的是测电阻，所以每次都要由 U、I 算出 R 并记录。',
                '表头写成“电阻R/Ω”，符号和单位齐全。'],
      kp: ['实验规范', '数据表格']
    };
  }

  function genReadAverage(r) {
    var v = ri(r, 0, 2);
    if (v === 0) {
      var a = pick(r, [10.2, 10.1, 9.9]), b = pick(r, [9.8, 10.0, 10.3]);
      var avg = Math.round((a + b + 10.0) / 3 * 100) / 100;
      return {
        id: 'read.average', kind: 'average', title: '三次测量取平均',
        prompt: '三次测得某定值电阻分别为 ' + fmtNum(a) + ' Ω、' + fmtNum(b) + ' Ω、10.0 Ω。应记录的最终结果是（　）',
        fields: [
          choiceField(r, '取平均值 ' + fmtNum(avg) + ' Ω', ['取最大值 ' + fmtNum(Math.max(a, b, 10)) + ' Ω', '取最小值 ' + fmtNum(Math.min(a, b, 10)) + ' Ω', '三次结果都写，不取平均'], '第 1 步 选处理：'),
          { type: 'num', label: '第 2 步 平均值 =', ans: avg, unit: 'Ω', tol: 0.01 }
        ],
        tip: '同一物理量多次测量取平均值，减少偶然误差；结果保留与测量值相同的小数位。',
        explain: ['平均值 = (' + fmtNum(a) + ' + ' + fmtNum(b) + ' + 10.0) ÷ 3 = ' + fmtNum(avg) + ' Ω。',
                  '这不是“凑整”，而是用多次测量减小误差。'],
        kp: ['多次测量', '平均值']
      };
    }
    if (v === 1) {
      return {
        id: 'read.average', kind: 'average', title: '什么时候能取平均',
        prompt: '关于多次测量取平均值，下列说法正确的是（　）',
        fields: [
          choiceField(r, '只对同一物理量重复测量取平均，目的是减小误差',
            ['把不同用电器的电阻加起来平均', '平均值一定等于最大的那次', '测一次就够，不需要平均'], '第 1 步 选说法：'),
          { type: 'text', label: '第 2 步 取平均值的目的', ans: '减小误差', accept: ['减小误差', '减小实验误差'], hint: '填“减小误差/改变物理规律”' }
        ],
        tip: '取平均不改变物理规律，只减小偶然误差；不同物体的数据不能混在一起平均。',
        explain: ['定值电阻阻值不随电压变，多次测同一电阻取平均才合理。',
                  '小灯泡电阻随温度变化，不能简单当成定值取平均。'],
        kp: ['实验方法', '平均值']
      };
    }
    var i0 = pick(r, [0.19, 0.21, 0.22]), i1 = pick(r, [0.20, 0.23]);
    var ia = Math.round((0.20 + i0 + i1) / 3 * 1000) / 1000;
    return {
      id: 'read.average', kind: 'average', title: '电流读数求平均',
      prompt: '三次测得电流分别为 0.20 A、' + fmtNum(i0) + ' A、' + fmtNum(i1) + ' A。平均值为（　）',
      fields: [
        choiceField(r, '先统一单位再求平均', ['把三个数直接相加', '取最大那个作为结果', '把单位换成 mA 后相加'], '第 1 步 选方法：'),
        { type: 'num', label: '第 2 步 平均值 =', ans: ia, unit: 'A', tol: 0.0005 }
      ],
      tip: '读数单位要一致；平均值 = 各次之和 ÷ 次数。',
      explain: ['三次单位都是 A，直接相加再除以 3。',
                '平均值 = (0.20 + ' + fmtNum(i0) + ' + ' + fmtNum(i1) + ') ÷ 3 = ' + fmtNum(ia) + ' A。'],
      kp: ['电流表读数', '平均值']
    };
  }

  /* ================= 模块注册表：顺序 = 每日顺序 = 页签顺序 ================= */
  var MODULES = [
    {
      id: 'model', name: '认模型', icon: '🧭',
      desc: '看图认模型：电压与电池组 / 电阻与材料 / 导体绝缘体 / 串并联 / 表位置 / 电压表测哪段 / 测力计张力 / LED / 电荷 / 四冲程 / 滑轮组；第12周补：扩散、分子力、熔化曲线、能量转化、验电器与电流方向、滑动变阻器；第13周补：电路故障判断、省力/费力杠杆（含杆秤提纽）、热学概念辨析、开关并联短路、电表位置与电压表串接、变阻器接线柱、并联两步计算；11.27 小测补：摩擦起电的正负、电阻是导体本身性质（含单位与 R=U/I）、常见物理量估测、电源短路；第14周补：定滑轮与动滑轮识别（三方向拉力相等）、探究电流与电阻关系的控制变量；12-12 欧姆定律卷补：温度对电阻的影响、三表定位与互换、开关切换/滑片的电表动态；第16周 A/B 卷补：元件限额（串联取最小电流、并联取最小电压）、比热容应用、电能与电功率辨析、热值与热机效率、亮度看实际功率、由数据表得结论；12-21 月考补漏：原子结构与带电性、吸引不能判定带电、实物图还原电路与并联电流。',
      kinds: [
        { id: 'voltage', name: '电压与电池组', gen: genModelVoltage },
        { id: 'resistance', name: '电阻与材料', gen: genModelResistance },
        { id: 'conductor', name: '导体与绝缘体', gen: genModelConductor },
        { id: 'connection', name: '串并联识别', gen: genModelConnection },
        { id: 'tension', name: '测力计串绳张力', gen: genModelTension },
        { id: 'led', name: 'LED 定电源极性', gen: genModelLed },
        { id: 'charge', name: '接触后带电', gen: genModelCharge },
        { id: 'stroke', name: '四冲程识别', gen: genModelStroke },
        { id: 'circuit', name: '串并联与表位置', gen: genModelCircuit },
        { id: 'meter', name: '电压表测哪段/使用', gen: genModelMeter },
        { id: 'pulley', name: '滑轮组 n 与力臂', gen: genModelPulley },
        { id: 'diffusion', name: '扩散与温度', gen: genModelDiffusion },
        { id: 'interforce', name: '分子引力与斥力', gen: genModelInterforce },
        { id: 'phasegraph', name: '熔化/沸腾图像', gen: genModelPhaseGraph },
        { id: 'energy', name: '能量转化与元件角色', gen: genModelEnergy },
        { id: 'electroscope', name: '验电器与电流方向', gen: genModelElectroscope },
        { id: 'rheostat', name: '滑动变阻器动态判断', gen: genModelRheostat },
        { id: 'fault', name: '电路故障判断', gen: genModelFault },
        { id: 'levertype', name: '省力/费力杠杆', gen: genModelLevertype },
        { id: 'concept', name: '热学概念辨析', gen: genModelConcept },
        { id: 'rubbing', name: '摩擦起电的正负', gen: genModelRubbing },
        { id: 'resistprop', name: '电阻是本身性质/单位', gen: genModelResistProp },
        { id: 'estimate', name: '常见物理量估测', gen: genModelEstimate },
        { id: 'fixedpulley', name: '定滑轮与动滑轮', gen: genModelFixedPulley },
        { id: 'ctrlvar', name: '探究 I-R 的控制变量', gen: genModelCtrlVar },
        { id: 'tempres', name: '温度对电阻的影响', gen: genModelTempRes },
        { id: 'meterrole', name: '三表定位与表种', gen: genModelMeterRole },
        { id: 'dynmeter', name: '开关/滑片的电表动态', gen: genModelDynMeter },
        { id: 'circuitlimit', name: '串联/并联元件限额', gen: genModelCircuitLimit },
        { id: 'atom', name: '原子结构与电荷', gen: genModelAtom },
        { id: 'photo2circuit', name: '实物图还原电路/并联电流', gen: genModelPhoto2Circuit }
      ]
    },
    {
      id: 'amount', name: '认量', icon: '🎯',
      desc: '先认量再动笔：热量题 m/Δt 与「升高了/升高到」、热值题「总−剩」与反求 q、滑轮组 s/h/n 与反求 h、效率题 W有/W总、反求质量 m、串联电流处处相等、并联电压相等；第12周补：比热容比较、导线对折后 L/S；第14周补：同热量比末温与热容量（质量未知时不能单独比 c）；12-21 月考补漏：吸热∶损失求效率、E 与 Q放 的比较。',
      kinds: [
        { id: 'heatmass', name: '热量题 m/Δt', gen: genAmountHeat },
        { id: 'heatrise', name: '升高了 / 升高到', gen: genAmountHeatRise },
        { id: 'fuelmass', name: '热值题总−剩', gen: genAmountFuel },
        { id: 'fuelq', name: '反求热值 q', gen: genAmountFuelQ },
        { id: 'pulleyamount', name: '滑轮组 s/h/n', gen: genAmountPulley },
        { id: 'pulleyh', name: '反求高度 h', gen: genAmountPulleyH },
        { id: 'effamount', name: '效率题 W有/W总', gen: genAmountEff },
        { id: 'heatm', name: '反求质量 m', gen: genAmountHeatM },
        { id: 'seriesI', name: '串联电流处处相等', gen: genAmountSeriesI },
        { id: 'parallelU', name: '并联各支路电压相等', gen: genAmountParallelU },
        { id: 'ccompare', name: '比热容比较（Q、m 相同）', gen: genAmountCompare },
        { id: 'resfold', name: '导线对折 L/S 变化', gen: genAmountWireFold },
        { id: 'heatcapacity', name: '同热量比末温与热容量', gen: genAmountHeatCapacity },
        { id: 'effratio', name: '效率比值与能量守恒', gen: genAmountEffRatio }
      ]
    },
    {
      id: 'calc', name: '算到底', icon: '🧮',
      desc: '选公式 → 指认量 → 代入算到底，每步单独判分，专治「写了公式就停」；热学、功与功率、滑轮组、杠杆、欧姆定律、串并联 U/I 关系；第12周补：热机效率、熔化热、匀速行驶功率；第14周补：同偏角双量程求电阻比、单电流表测未知电阻、传感器串联分压反求定值电阻；12-12 欧姆定律卷补：气敏/压敏/身高/油量传感器综合、替换电阻反求 Rx；第16周 A/B 卷补：电功与电功率（P=UI、W=UIt、P=U²/R）；12-21 月考补漏：反求比热容、信息给予阅读（热电偶/传感器）。',
      kinds: [
        { id: 'qheat', name: 'Q = cmΔt', gen: genCalcHeat },
        { id: 'heatdt', name: '反求 Δt', gen: genCalcHeatDt },
        { id: 'qfuel', name: 'Q = mq', gen: genCalcFuel },
        { id: 'qeff', name: 'η = Q吸/Q放', gen: genCalcEff },
        { id: 'workpower', name: 'W = Fs、P = W/t', gen: genCalcWorkPower },
        { id: 'pulleycalc', name: '滑轮组 s=nh / W有 / η', gen: genCalcPulley },
        { id: 'effforce', name: 'η 反求 F', gen: genCalcEffForce },
        { id: 'lever', name: '杠杆 F₁l₁ = F₂l₂', gen: genCalcLever },
        { id: 'leversolve', name: '杠杆 反求 l₁', gen: genCalcLeverSolve },
        { id: 'ohm', name: '欧姆定律 I=U/R', gen: genCalcOhm },
        { id: 'seriesU', name: '串联分压 U₁+U₂', gen: genCalcSeriesU },
        { id: 'parallelI', name: '并联分流 I₁+I₂', gen: genCalcParallelI },
        { id: 'heatengineeff', name: '热机效率 W=ηQ放', gen: genCalcHeatEngine },
        { id: 'fusionheat', name: '熔化热 λ=Q/m', gen: genCalcFusion },
        { id: 'powerdrive', name: '匀速功率 P=Fv', gen: genCalcPowerDrive },
        { id: 'meterratio', name: '同偏角双量程求电阻比', gen: genCalcMeterRatio },
        { id: 'singleammeter', name: '一只电流表测未知电阻', gen: genCalcSingleAmmeter },
        { id: 'sensordivider', name: '传感器串联分压', gen: genCalcSensorDivider },
        { id: 'sensoralarm', name: '传感器报警/测量综合', gen: genCalcSensorAlarm },
        { id: 'replaceRx', name: '替换电阻求 Rx', gen: genCalcReplaceRx },
        { id: 'electricpower', name: '电功与电功率 W=UIt / P=UI', gen: genCalcElectricPower },
        { id: 'csolve', name: '反求比热容 c=Q/(mΔt)', gen: genCalcCsolve },
        { id: 'inforead', name: '信息给予阅读题', gen: genCalcInfoRead }
      ]
    },
    {
      id: 'draw', name: '作图判断', icon: '✏️',
      desc: '四选一选正确画法，再动手画：画清力臂 / 滑轮组绕绳 n=2、n=3 / 并联电路连线；12-12 欧姆定律卷补：测小灯泡电阻的补线与电路图。',
      kinds: [
        { id: 'lever', name: '力臂作垂线（四选一）' },
        { id: 'armdraw', name: '画清力臂（手绘垂线）' },
        { id: 'rope', name: '滑轮组绕绳' },
        { id: 'wire', name: '并联电路连线' },
        { id: 'lampcircuit', name: '测小灯泡电阻补线/电路图' }
      ],
      items: DRAW
    },
    {
      id: 'read', name: '读数', icon: '📏',
      desc: '量程 / 分度值 / 读数三连：电流表、电压表、温度计、弹簧测力计表盘；第12周补：同一指针的双量程读数；11.27 小测补：电阻箱读数（倍率相加 + 单位）、I-U 图像读点（读电流 / 求电阻）；第14周补：传感器关系曲线上线性取点；12-21 月考补漏：实验数据表格规范、多次测量取平均值。',
      kinds: [
        { id: 'ammeter', name: '电流表读数', gen: genReadAmmeter },
        { id: 'voltmeter', name: '电压表读数', gen: genReadVoltmeter },
        { id: 'thermometer', name: '温度计读数', gen: genReadThermometer },
        { id: 'spring', name: '弹簧测力计读数', gen: genReadSpring },
        { id: 'dualrange', name: '同一指针双量程', gen: genReadDualRange },
        { id: 'resistancebox', name: '电阻箱读数', gen: genReadResistanceBox },
        { id: 'iugraph', name: 'I-U 图像读点', gen: genReadIUGraph },
        { id: 'sensorpoint', name: '传感器曲线读点', gen: genReadSensorPoint },
        { id: 'datatable', name: '实验数据表格规范', gen: genReadDataTable },
        { id: 'average', name: '多次测量取平均值', gen: genReadAverage }
      ]
    }
  ];

  /* ---------- 题库容量（2026-11-23）----------
     每个题型的「不重复题干数」，口径 = sigOf（mod.kind + 题干与题图的哈希），
     由 seed 扫描 1..3000 饱和得出；页面据此算「做过 a / 总 b」的覆盖比例。
     -1 = 不设上限（纯数字随机，如电阻与材料），只统计练了几道，不给百分比，
          否则永远到不了 100%。改题 / 加题后这张表会漂移：
          `node 物理/题库工具/check-training.mjs pools` 会重扫并逐项比对，
          不一致时按打印出的新数字改这里，不要手估。 */
  var POOLS = {
    'model.voltage': 6, 'model.resistance': -1, 'model.conductor': 3, 'model.connection': 6,
    'model.tension': 19, 'model.led': 2, 'model.charge': 2, 'model.stroke': 8,
    'model.circuit': 3, 'model.meter': 5, 'model.pulley': 3, 'model.diffusion': 2,
    'model.interforce': 2, 'model.phasegraph': 3, 'model.energy': 5, 'model.electroscope': 2,
    'model.rheostat': 3, 'model.fault': 4, 'model.levertype': 3, 'model.concept': 8,
    'model.rubbing': 4, 'model.resistprop': 2, 'model.estimate': 3,
    'model.fixedpulley': 5, 'model.ctrlvar': 6,
    'model.tempres': 2, 'model.meterrole': 3, 'model.dynmeter': 3, 'model.circuitlimit': 3,
    'model.atom': 5, 'model.photo2circuit': 5,
    'amount.heatmass': 48, 'amount.heatrise': 96, 'amount.fuelmass': 32, 'amount.fuelq': 12,
    'amount.pulleyamount': 8, 'amount.pulleyh': 8, 'amount.effamount': 72, 'amount.heatm': 16,
    'amount.seriesI': 4, 'amount.parallelU': 4, 'amount.ccompare': 15, 'amount.resfold': 1,
    'amount.heatcapacity': 12, 'amount.effratio': 9,
    'calc.qheat': 270, 'calc.heatdt': 48, 'calc.qfuel': 21, 'calc.qeff': 36, 'calc.workpower': 64,
    'calc.pulleycalc': 40, 'calc.effforce': 40, 'calc.lever': 78, 'calc.leversolve': 86,
    'calc.ohm': 165, 'calc.seriesU': 16, 'calc.parallelI': 32, 'calc.heatengineeff': 16,
    'calc.fusionheat': 48, 'calc.powerdrive': 16,
    'calc.meterratio': 3, 'calc.singleammeter': 24, 'calc.sensordivider': 4,
    'calc.sensoralarm': 4, 'calc.replaceRx': 2, 'calc.electricpower': 9,
    'calc.csolve': 73, 'calc.inforead': 28,
    'draw.lever': 2, 'draw.armdraw': 2, 'draw.rope': 2, 'draw.wire': 3, 'draw.lampcircuit': 2,
    'read.ammeter': 52, 'read.voltmeter': 52, 'read.thermometer': 117, 'read.spring': 23,
    'read.dualrange': 8, 'read.resistancebox': -1, 'read.iugraph': 12, 'read.sensorpoint': 3,
    'read.datatable': 3, 'read.average': 16
  };

  /* ---------- 题目情境数（2026-11-23）----------
     覆盖率的正确分母：把题干里的数字抹平后去重。物理/数学的题库里同一个情境会换
     十几次数值（热量计算 270 条题干只有 3 个情境），拿题干数当分母，覆盖率永远
     涨不动，也看不出真实薄弱点。SKELS = 每个题型的「不同情境数」，由 seed 扫描
     按同一把尺子得出；-1 = 不设上限，页面只报练过几个情境，不给百分比。
     改题后跑 `check-*.mjs pools` 会重扫并逐项比对。 */
  var SKELS = {
    /* 认模型 */
    'model.voltage': 4, 'model.resistance': -1, 'model.conductor': 3, 'model.connection': 5, 'model.tension': 3, 'model.led': 2, 'model.charge': 2, 'model.stroke': 5, 'model.circuit': 3, 'model.meter': 5, 'model.pulley': 2, 'model.diffusion': 2, 'model.interforce': 2, 'model.phasegraph': 3, 'model.energy': 5, 'model.electroscope': 2, 'model.rheostat': 3, 'model.fault': 4, 'model.levertype': 3, 'model.concept': 8, 'model.rubbing': 4, 'model.resistprop': 2, 'model.estimate': 3,     'model.fixedpulley': 3, 'model.ctrlvar': 5, 'model.tempres': 2, 'model.meterrole': 3, 'model.dynmeter': 3, 'model.circuitlimit': 2, 'model.atom': 5, 'model.photo2circuit': 3,
    /* 认量 */
    'amount.heatmass': 1, 'amount.heatrise': 2, 'amount.fuelmass': 2, 'amount.fuelq': 6, 'amount.pulleyamount': 1, 'amount.pulleyh': 1, 'amount.effamount': 1, 'amount.heatm': 2, 'amount.seriesI': 1, 'amount.parallelU': 1, 'amount.ccompare': 1, 'amount.resfold': 1, 'amount.heatcapacity': 1, 'amount.effratio': 3,
    /* 算到底 */
    'calc.qheat': 3, 'calc.heatdt': 6, 'calc.qfuel': 3, 'calc.qeff': 1, 'calc.workpower': 2, 'calc.pulleycalc': 3, 'calc.effforce': 1, 'calc.lever': 1, 'calc.leversolve': 1, 'calc.ohm': 4, 'calc.seriesU': 1, 'calc.parallelI': 2, 'calc.heatengineeff': 1, 'calc.fusionheat': 1, 'calc.powerdrive': 1, 'calc.meterratio': 1, 'calc.singleammeter': 1, 'calc.sensordivider': 1,     'calc.sensoralarm': 4, 'calc.replaceRx': 2, 'calc.electricpower': 3, 'calc.csolve': 3, 'calc.inforead': 3,
    /* 作图判断 */
    'draw.lever': 2, 'draw.armdraw': 2, 'draw.rope': 2, 'draw.wire': 3, 'draw.lampcircuit': 2,
    /* 读数 */
    'read.ammeter': 1, 'read.voltmeter': 1, 'read.thermometer': 1, 'read.spring': 1, 'read.dualrange': 2,
    'read.resistancebox': -1, 'read.iugraph': 2, 'read.sensorpoint': 1, 'read.datatable': 3, 'read.average': 3
  };
  MODULES.forEach(function (m) {
    m.kinds.forEach(function (k) {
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
     题图一起进哈希：作图判断题的题干相同、选项图不同，只看题干会被合成一条。
     第 12 周裁切图（数学）只哈希 cropKey，别把几十 KB 的 base64 拖进来。 */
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
     结果按题型缓存，最慢的题型（calc.qheat 270 道）扫一遍约 30 ms。 */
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

  function moduleById(id) {
    for (var i = 0; i < MODULES.length; i++) if (MODULES[i].id === id) return MODULES[i];
    if (NAV_MODULE.id === id) return NAV_MODULE;   /* 导航快速练习：独立页签，不进今日任务 */
    return null;
  }

  /* =====================================================================
     今日任务：覆盖优先 + 当天固定题单（纯函数，可在 node 里单测）
     与数学闪练卡同一套机制（2026-12-08 统一），规则（页面「今日任务的规则」同步显示）：
     ① 一轮一套：题由「日期种子」生成，同一轮打开几次都是同一套，换轮/换天才换。
     ② 覆盖优先：题型按「历史练过多少道情境」排队——没练过的先上，练得少的其次，
        同样少的最久没练优先，仍平手用日期种子打散（同一天可复现、换天换一批）。
     ③ 固定配比：算到底 4 / 认量 4 / 认模型 3 / 读数 2 / 作图判断 2（只在单日）；
        每个模块取「覆盖最少的 N 类」各 1 题。读数每天都有，作图判断单日加练。
     ④ 错题回炉按到期，固定排在最后一步。
     ⑤ 同一套内题干不重复。
     ===================================================================== */
  var DAILY_N = { calc: 4, amount: 4, model: 3, read: 2, draw: 2 };
  var DAILY_ORDER = ['calc', 'amount', 'model', 'read', 'draw'];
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
  /* 带题数的明细（页面「今天的配比」与自检断言用） */
  function mixText(modId, kinds) {
    var g = groupKinds(kinds);
    return g.uniq.map(function (id) { return kindName(modId, id) + ' ' + g.cnt[id]; }).join(' · ');
  }
  /* 题单的副标题（任务卡用）：直接列这一轮会做的题型名，一眼知道今天练什么。
     每类 1 题就不标题数，同一类出现多次才标 ×2。 */
  function briefOf(modId, kinds) {
    var g = groupKinds(kinds);
    return g.uniq.map(function (id) {
      return kindName(modId, id) + (g.cnt[id] > 1 ? ' ×' + g.cnt[id] : '');
    }).join(' · ');
  }
  /* ---------- 覆盖优先排序 ----------
     按历史覆盖度排队：练过的情境数少的先上 → 同样少的最久没练优先 → 仍平手用日期种子打散。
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
  /* 单双日：作图判断只在单日加练（读数改成每天固定，不再和作图二选一） */
  function isOddDay(key) {
    var d = Number(String(key).split('#')[0].split('-')[2]);
    return (d || 0) % 2 === 1;
  }
  function planForDay(key, hist) {
    var seed = daySeed(key), odd = isOddDay(key);
    var plan = { v: 2, day: key, seed: seed, drawDay: odd };
    DAILY_ORDER.forEach(function (modId) {
      if (modId === 'draw' && !odd) { plan.draw = { n: 0, kinds: [], note: '', brief: '' }; return; }
      var ids = kindsOf(modId);
      var n = Math.min(DAILY_N[modId] || 0, ids.length);
      var order = coverOrder(modId, ids, hist, seed ^ (modId.length * 7919 + modId.charCodeAt(0)));
      var picked = order.slice(0, n);
      /* 模块内按注册顺序输出（与页面题型表一致，便于对照） */
      picked.sort(function (a, b) { return ids.indexOf(a) - ids.indexOf(b); });
      plan[modId] = { n: picked.length, kinds: picked, note: mixText(modId, picked), brief: briefOf(modId, picked) };
    });
    plan.note = '算到底 ' + (plan.calc ? plan.calc.n : 0) + ' · 认量 ' + (plan.amount ? plan.amount.n : 0) +
      ' · 认模型 ' + (plan.model ? plan.model.n : 0) + ' · 读数 ' + (plan.read ? plan.read.n : 0) +
      (odd ? ' · 作图判断 ' + (plan.draw ? plan.draw.n : 0) : ' · 作图判断今天不加练') + ' · 错题回炉按到期（最后一步）';
    return plan;
  }
  /* 当天固定题单：同 key 同 plan 必然同一套；同一套内题干不重复（按 sig 去重） */
  function dailyQueue(plan, modId) {
    var p = plan[modId];
    if (!p || !p.n) return [];
    var out = [], used = {};
    for (var i = 0; i < p.n; i++) {
      var kindId = p.kinds[i] || p.kinds[0];
      var q = null, guard = 0;
      do {
        q = gen(modId, kindId, (plan.seed + i * 7919 + guard * 104729) >>> 0);
        guard++;
      } while (used[sigOf(q)] && guard < 20);
      used[sigOf(q)] = 1;
      out.push(q);
    }
    return out;
  }

  /* ================= 出题 ================= */
  function gen(modId, kindId, seed) {
    var m = moduleById(modId);
    if (!m) throw new Error('未知模块 ' + modId);
    var r = mulberry32((seed >>> 0) || 1);
    if (m.items) {
      /* 固定题（draw）：按 kind 过滤后再按 seed 取，保证「按题型练」不会抽到别的题型 */
      var pool = kindId ? m.items.filter(function (it) { return it.kind === kindId; }) : m.items;
      if (!pool.length) pool = m.items;
      var it = pool[Math.floor(r() * pool.length)];
      var copy = JSON.parse(JSON.stringify(it));
      copy.mod = modId;
      if (!copy.kind) copy.kind = kindId || 'item';
      return copy;
    }
    var k = null;
    for (var i = 0; i < m.kinds.length; i++) if (!kindId || m.kinds[i].id === kindId) { k = m.kinds[i]; break; }
    if (!k) k = m.kinds[Math.floor(r() * m.kinds.length)];
    var q = k.gen(r);
    q.mod = modId;
    if (!q.kind) q.kind = k.id;
    return q;
  }

  /* 画清力臂专项队列（老师反馈 3 道已覆盖练习 + 2 道新手绘）：
     先认概念 → 两道四选一判断 → 两道手绘。独立于模块注册表，不参与计数。 */
  function armFocusQueue() {
    var pick = null;
    for (var s = 1; s <= 30 && !pick; s++) {
      var q = gen('model', 'pulley', s * 7919);
      if (q.title === '力臂是哪个') pick = q;
    }
    var byId = {};
    DRAW.forEach(function (it) { byId[it.id] = it; });
    var ids = ['draw.lever.1', 'draw.lever.2', 'draw.arm.1', 'draw.arm.2'];
    var list = [];
    if (pick) list.push(pick);
    ids.forEach(function (id) {
      if (!byId[id]) return;
      var c = JSON.parse(JSON.stringify(byId[id]));
      c.mod = 'draw';
      list.push(c);
    });
    return list;
  }

  /* ================= 自检：生成器 / 判分 / 图 / 边界 ================= */
  function checkQuestion(q, tag, fails) {
    if (!q || !q.prompt || /undefined|NaN/.test(q.prompt)) fails.push(tag + ' 题干异常');
    if (!q.fields || !q.fields.length) { fails.push(tag + ' 无字段'); return; }
    q.fields.forEach(function (f, i) {
      if (f.type === 'num' && !isFinite(f.ans)) fails.push(tag + ' 第 ' + (i + 1) + ' 空答案非数字');
      if (f.type === 'choice') {
        if (!(f.ans >= 0 && f.ans < f.options.length)) fails.push(tag + ' 第 ' + (i + 1) + ' 空选项越界');
        if (f.options.some(function (o) { return o == null || /undefined|NaN/.test(String(o)); })) fails.push(tag + ' 选项异常');
      }
      if (f.figs) {
        if (f.figs.length !== f.options.length) fails.push(tag + ' 选项图数量不对');
        f.figs.forEach(function (d, j) {
          var sv = svgFor({ fig: d });
          if (sv.indexOf('<svg') !== 0) fails.push(tag + ' 选项图 ' + (j + 1) + ' 为空');
          else if (/NaN|undefined/.test(sv)) fails.push(tag + ' 选项图 ' + (j + 1) + ' 含 NaN');
        });
      }
      if (f.type === 'drawline') {
        ['drawFig', 'answerFig'].forEach(function (key) {
          var sv = svgFor({ fig: q[key] });
          if (sv.indexOf('<svg') !== 0 || /NaN|undefined/.test(sv)) fails.push(tag + ' ' + key + ' 作图异常');
        });
      }
    });
    if (q.fig) {
      var svg = svgFor(q);
      if (svg.indexOf('<svg') !== 0) fails.push(tag + ' 题图为空');
      else if (/NaN|undefined/.test(svg)) fails.push(tag + ' 题图含 NaN');
    }
    /* 正确解必须判对 */
    var right = q.fields.map(function (f) { return f.type === 'choice' ? f.ans : f.ans; });
    if (!judge(q, right).ok) fails.push(tag + ' 正确解被判错');
    /* 错误解必须判错 */
    var wrong = q.fields.map(function (f) {
      if (f.type === 'choice') return (f.ans + 1) % f.options.length;
      if (f.type === 'drawline') {
        var g = armGeom(f.rodDeg, f.fDeg);
        return { x1: g.O.x, y1: g.O.y, x2: g.B.x, y2: g.B.y };   /* 连到作用点而非垂足：典型错误 */
      }
      if (f.tol != null) return f.ans + Math.abs(f.tol) * 2 + 1;
      var rel = Math.max(Math.abs(f.ans) * 1e-3, 1e-9);
      return f.ans + Math.max(1, rel * 2);
    });
    if (judge(q, wrong).ok) fails.push(tag + ' 错误解被判对');
    /* 科学计数法输入（答案较大时）必须判对 */
    q.fields.forEach(function (f, i) {
      if (f.type !== 'num' || Math.abs(f.ans) < 1e4) return;
      var v = [f.ans];
      var sci = f.ans.toExponential();
      var alt = q.fields.map(function (ff, j) { return j === i ? sci : (ff.type === 'choice' ? ff.ans : ff.ans); });
      if (!judge(q, alt).ok) fails.push(tag + ' 第 ' + (i + 1) + ' 空科学计数法被判错');
    });
  }

  function boundaryTests() {
    var fails = [], n = 0;
    function eq(desc, got, want) { n++; if (!(Math.abs(got - want) <= 1e-9)) fails.push(desc + '（得到 ' + got + '，应为 ' + want + '）'); }
    function nan(desc, v) { n++; if (!isNaN(v)) fails.push(desc + ' 应解析失败，却得到 ' + v); }
    eq('1428000', parseNum('1428000'), 1428000);
    eq('1.428e6', parseNum('1.428e6'), 1428000);
    eq('1.428E6', parseNum('1.428E6'), 1428000);
    eq('1.428×10^6', parseNum('1.428×10^6'), 1428000);
    eq('1.428x10^6', parseNum('1.428x10^6'), 1428000);
    eq('1.428*10^6', parseNum('1.428*10^6'), 1428000);
    eq('1.428×10⁶', parseNum('1.428×10⁶'), 1428000);
    eq('全角 1.428×10⁶', parseNum('１.４２８×１０⁶'), 1428000);
    eq('1 428 000', parseNum('1 428 000'), 1428000);
    eq('−1.428e6', parseNum('−1.428e6'), -1428000);
    eq('5×10⁻⁵', parseNum('5×10⁻⁵'), 5e-5);
    eq('21%', parseNum('21%'), 21);
    eq('30N', parseNum('30N'), 30);
    eq('0.4m', parseNum('0.4m'), 0.4);
    eq('1/2', parseNum('1/2'), 0.5);
    nan('abc', parseNum('abc'));
    nan('空', parseNum(''));
    var pf = { type: 'num', ans: 21, unit: '%', tol: 0.8 };
    n++; if (!judge({ fields: [pf] }, ['21']).ok) fails.push('百分比：21 应判对');
    n++; if (!judge({ fields: [pf] }, ['21%']).ok) fails.push('百分比：21% 应判对');
    n++; if (!judge({ fields: [pf] }, ['0.21']).ok) fails.push('百分比：0.21 应判对');
    n++; if (judge({ fields: [pf] }, ['23.6']).ok) fails.push('百分比：23.6 不应判对');
    var af = { type: 'num', ans: 100, tol: 1 };
    n++; if (!judge({ fields: [af] }, ['100.9']).ok) fails.push('绝对容差：100.9 应判对');
    n++; if (judge({ fields: [af] }, ['101.1']).ok) fails.push('绝对容差：101.1 不应判对');
    var rf = { type: 'num', ans: 1428000 };
    n++; if (!judge({ fields: [rf] }, ['1429000']).ok) fails.push('相对容差：1429000 应判对');
    n++; if (judge({ fields: [rf] }, ['1430000']).ok) fails.push('相对容差：1430000 不应判对');
    n++; if (fmtNum(1428000) !== '1.428×10⁶') fails.push('科学计数法显示：' + fmtNum(1428000));
    n++; if (fmtNum(5e-5) !== '5×10⁻⁵') fails.push('科学计数法显示：' + fmtNum(5e-5));
    return { n: n, fails: fails };
  }

  function selfTest(n) {
    n = n || 200;
    var fails = [], count = 0;
    MODULES.forEach(function (m) {
      var list;
      if (m.items) {
        list = m.items.map(function (it) { return { id: it.kind + ':' + it.id, fixed: it }; });
      } else {
        list = m.kinds.map(function (k) { return { id: k.id, gen: k.gen }; });
      }
      list.forEach(function (c) {
        for (var s = 1; s <= n; s++) {
          var q;
          try {
            q = c.fixed ? JSON.parse(JSON.stringify(c.fixed)) : c.gen(mulberry32(s * 7919 + 13));
          } catch (e) { fails.push(c.id + ' 生成异常: ' + e.message); continue; }
          count++;
          checkQuestion(q, m.id + '.' + c.id + '#' + s, fails);
        }
      });
    });
    var b = boundaryTests();
    b.fails.forEach(function (f) { fails.push('边界: ' + f); });
    return { count: count, fails: fails, cases: b.n };
  }

  return {
    VERSION: VERSION, DAY: DAY,
    modules: MODULES, moduleById: moduleById,
    navModule: NAV_MODULE, navQuiz: NAV_QUIZ, navLearn: navLearn, navFigPatch: navFigPatch,
    sensorFigPatch: sensorFigPatch,
    gen: gen, judge: judge, ansText: ansText, svgFor: svgFor,
    kindPool: kindPool, kindSkel: kindSkel, sigOf: sigOf, skelOf: skelOf, enumerateKind: enumerateKind,
    parseNum: parseNum, fmtNum: fmtNum, near: near, relTol: relTol,
    selfTest: selfTest, drawItems: DRAW,
    armFocusQueue: armFocusQueue,
    DAILY_N: DAILY_N, DAILY_ORDER: DAILY_ORDER,
    coverOrder: coverOrder, planForDay: planForDay, dailyQueue: dailyQueue,
    briefOf: briefOf, mixText: mixText, groupKinds: groupKinds,
    kindsOf: kindsOf, kindName: kindName, isOddDay: isOddDay,
    armProbe: {
      geom: armGeom,
      rot: function (seg, O, rad) {
        var c = Math.cos(rad), s = Math.sin(rad);
        var dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
        return { x1: seg.x1, y1: seg.y1, x2: O.x + dx * c - dy * s, y2: O.y + dx * s + dy * c };
      }
    }
  };
})();
