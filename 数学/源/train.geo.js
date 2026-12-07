/* ---------- 构图工厂（C 档讲题用） ----------
   独立脚本段（id 为 geo）：构建时内联在 core 之后、ui 之前。
   不能塞 dataFiles —— data 段在 core 之前输出，这里挂 MT.geo 会 ReferenceError。

   工厂只按参数画图并生成讲题脚本：同一构图的讲题逻辑固定，只有数字变，
   所以一个工厂能覆盖 2–5 个题型。签名画不出的题型单独构图，不许给工厂加 kind 开关。

   返回 { w, h, layers[], probe }：
   - layers[0] 是底图：只画题设，不画任何填色（画了等于提前给答案），没有 ask/opts
   - layers[1..] 每层一个判断步：svg（这一步的填色/标注）+ ask + hint + opts[{t,ok,why}]
   - opts 在 fig 里按固定顺序存，打散在 renderWalk() 渲染期做（sigOf 会哈希整份 fig）
   - probe 只放数（点坐标、画布半径、标注串），给 check-figs.mjs 做几何自洽断言，
     不用解析 SVG path、也不用像素容差（矢量图坐标由参数算出，验收精度 1e-6）
   工厂不返回 need（题图显示时机归题型按《题图显示规范》自己判）。 */
MT.geo = (function () {
  'use strict';

  function n(x) { return String(Math.round(x * 100) / 100); }
  function num(x) {
    if (!isFinite(x)) return '?';
    return Number.isInteger(x) ? String(x) : n(x);
  }
  /* 分数化：kS = r²/4 这类值要写成 64 而不是 64.0；与 core 的 frac 同口径（分母 ≤ 12） */
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function frac(x) {
    if (!isFinite(x)) return '?';
    if (Number.isInteger(x)) return String(x);
    for (var den = 2; den <= 12; den++) {
      var v = x * den;
      if (Math.abs(v - Math.round(v)) < 1e-9) {
        var nu = Math.round(v), g = gcd(nu, den);
        return (nu / g) + '/' + (den / g);
      }
    }
    return n(x);
  }

  /* 扇形 + 三角形 + 弓形。r 是题目半径（只进标注与算式），angle 是圆心角（度）。
     画布半径 R 固定 86 —— 图的大小不随题目数字变，只有标注与选项变。 */
  function sectorBow(o) {
    var rad = o.r, angle = o.angle == null ? 90 : o.angle;
    var W = 320, H = 240, cx = 160, cy = 118, R = 86;
    var half = angle / 2 * Math.PI / 180;
    var s = Math.sin(half), c = Math.cos(half);
    var ax = cx + R * s, ay = cy + R * c;
    var bx = cx - R * s, by = cy + R * c;
    var large = angle > 180 ? 1 : 0;

    var kS = angle / 360 * rad * rad;              /* 扇形面积 = kS·π */
    var tri = 0.5 * rad * rad * Math.sin(angle * Math.PI / 180);   /* ½r²·sin∠AOB */
    var r2 = rad * rad;

    var pSector = 'M ' + n(cx) + ' ' + n(cy) + ' L ' + n(ax) + ' ' + n(ay) +
      ' A ' + R + ' ' + R + ' 0 ' + large + ' 1 ' + n(bx) + ' ' + n(by) + ' Z';
    var pTri = 'M ' + n(cx) + ' ' + n(cy) + ' L ' + n(ax) + ' ' + n(ay) +
      ' L ' + n(bx) + ' ' + n(by) + ' Z';
    var pBow = 'M ' + n(bx) + ' ' + n(by) +
      ' A ' + R + ' ' + R + ' 0 ' + large + ' 0 ' + n(ax) + ' ' + n(ay) + ' Z';

    /* 标注位置随参数算；texts 全量进 probe，check-figs 据此断言「都在 viewBox 内留 4 px」 */
    var tO = [cx - 13, cy - 6], tA = [ax + 8, ay + 8], tB = [bx - 8, by + 8];
    var tR = [(cx + ax) / 2 + 6, (cy + ay) / 2 - 7];
    var tAng = [cx - 16, cy + 28];
    var tSec = [cx + 16, cy - 22];
    var tTri = [cx, cy + R * c * 0.55];
    var tBow = [cx, cy + R * c + (R - R * c) * 0.55];

    var base = [];
    base.push('<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + R + '" fill="none" stroke="#3b6fe0" stroke-width="2"/>');
    base.push('<line x1="' + n(cx) + '" y1="' + n(cy) + '" x2="' + n(ax) + '" y2="' + n(ay) + '" stroke="#3b6fe0" stroke-width="2"/>');
    base.push('<line x1="' + n(cx) + '" y1="' + n(cy) + '" x2="' + n(bx) + '" y2="' + n(by) + '" stroke="#3b6fe0" stroke-width="2"/>');
    base.push('<line x1="' + n(bx) + '" y1="' + n(by) + '" x2="' + n(ax) + '" y2="' + n(ay) + '" stroke="#1f3f8f" stroke-width="2.4"/>');
    /* 直角标记只在 90° 时画（方角）；其它角度画一段小弧 */
    if (angle === 90) {
      var d = 12;
      base.push('<path d="M ' + n(cx + d * s) + ' ' + n(cy + d * c) + ' L ' + n(cx) + ' ' + n(cy + 2 * d * c) +
        ' L ' + n(cx - d * s) + ' ' + n(cy + d * c) + '" fill="none" stroke="#1f3f8f" stroke-width="1.6"/>');
    } else {
      var da = 20;
      base.push('<path d="M ' + n(cx + da * s) + ' ' + n(cy + da * c) + ' A ' + da + ' ' + da + ' 0 ' + large + ' 1 ' +
        n(cx - da * s) + ' ' + n(cy + da * c) + '" fill="none" stroke="#1f3f8f" stroke-width="1.6"/>');
    }
    base.push('<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="3.2" fill="#1f3f8f"/>');
    base.push('<circle cx="' + n(ax) + '" cy="' + n(ay) + '" r="3.2" fill="#1f3f8f"/>');
    base.push('<circle cx="' + n(bx) + '" cy="' + n(by) + '" r="3.2" fill="#1f3f8f"/>');
    base.push('<text x="' + n(tO[0]) + '" y="' + n(tO[1]) + '" font-size="13" fill="#1f3f8f" text-anchor="end">O</text>');
    base.push('<text x="' + n(tA[0]) + '" y="' + n(tA[1]) + '" font-size="13" fill="#1f3f8f">A</text>');
    base.push('<text x="' + n(tB[0]) + '" y="' + n(tB[1]) + '" font-size="13" fill="#1f3f8f" text-anchor="end">B</text>');
    base.push('<text x="' + n(tR[0]) + '" y="' + n(tR[1]) + '" font-size="12" fill="#5b6478">r = ' + num(rad) + '</text>');
    base.push('<text x="' + n(tAng[0]) + '" y="' + n(tAng[1]) + '" font-size="10" fill="#5b6478">' + num(angle) + '°</text>');

    var layers = [
      { svg: base.join(''), ask: '', opts: [] },
      {
        svg: '<path d="' + pSector + '" fill="#3b6fe0" opacity="0.9"/>' +
          '<text x="' + n(tSec[0]) + '" y="' + n(tSec[1]) + '" font-size="11.5" fill="#2a55b8">扇形</text>',
        tag: '扇形面积',
        ask: '第 1 步：先算扇形 OAB 的面积，k = ?',
        hint: '扇形面积 = n/360 × πr²，这里 n = ' + num(angle) + '、r = ' + num(rad) + '。',
        opts: [
          { t: frac(kS), ok: true, why: num(angle) + '/360 × π × ' + num(rad) + '² = ' + frac(kS) + 'π' },
          { t: frac(tri), ok: false, why: frac(tri) + ' 是三角形面积，扇形要乘 n/360' },
          { t: frac(r2), ok: false, why: frac(r2) + ' 是 r²，还要乘 n/360' }
        ]
      },
      {
        svg: '<path d="' + pTri + '" fill="#e8a33d" opacity="0.9"/>' +
          '<text x="' + n(tTri[0]) + '" y="' + n(tTri[1]) + '" font-size="11.5" fill="#b8791a" text-anchor="middle">△OAB</text>',
        tag: '三角形面积',
        ask: '第 2 步：再算 △OAB 的面积。',
        hint: 'OA = OB = ' + num(rad) + '，∠AOB = ' + num(angle) + '°。',
        opts: [
          { t: frac(tri), ok: true, why: '½ × ' + num(rad) + ' × ' + num(rad) + ' = ' + frac(tri) },
          { t: frac(kS), ok: false, why: frac(kS) + ' 是扇形的系数，不是三角形' },
          { t: frac(r2), ok: false, why: frac(r2) + ' 是 r²，忘了乘 ½' }
        ]
      },
      {
        svg: '<path d="' + pBow + '" fill="#d9534f" opacity="0.9"/>' +
          '<text x="' + n(tBow[0]) + '" y="' + n(tBow[1]) + '" font-size="11.5" fill="#a5342f" text-anchor="middle">弓形</text>',
        tag: '弓形面积',
        ask: '第 3 步：弓形 = 扇形 − 三角形，是多少？',
        hint: '把前两步的结果相减，π 留在式子里。',
        opts: [
          { t: frac(kS) + 'π − ' + frac(tri), ok: true, why: '扇形 ' + frac(kS) + 'π 减去三角形 ' + frac(tri) },
          { t: frac(kS) + 'π', ok: false, why: '漏减了三角形，弓形比扇形小' },
          { t: frac(kS) + 'π + ' + frac(tri), ok: false, why: '方向反了，要减不要加' }
        ]
      }
    ];

    return {
      w: W, h: H, layers: layers,
      probe: {
        pts: { O: [cx, cy], A: [ax, ay], B: [bx, by] },
        R: R, r: rad, angle: angle,
        labels: { OA: num(rad), AOB: num(angle) + '°' },
        texts: [tO, tA, tB, tR, tAng, tSec, tTri, tBow]
      }
    };
  }

  return { sectorBow: sectorBow };
})();
