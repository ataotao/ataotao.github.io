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
   工厂不返回 need（题图显示时机归题型按《题图显示规范》自己判）。

   画布约定：全部 320×240，圆心略偏上，半径固定 86 ——
   图的大小不随题目数字变，只有标注与选项变（否则比例本身就在漏答案）。

   签名（参数名就是真名，写错立刻抛错，不会静默画 NaN 图）：
     sectorBow({r, angle}) / sectorArea({r, angle}) / arcLen({r, angle})
     circleChord({rad, dist, half, unknown})        // half = 半弦长（长度）
     circleAngle({kind: 'twoans' | 'tanchord', r, half, bcTxt})   // half = 角度
     diamBisector({a, b, c})                        // diam45 单独构图
   注意 half 在两个工厂里含义不同；rad 只给 circleChord，别和 r 混。 */
MT.geo = (function () {
  'use strict';

  function n(x) { return String(Math.round(x * 100) / 100); }
  function num(x) {
    if (!isFinite(x)) return '?';
    return Number.isInteger(x) ? String(x) : n(x);
  }
  /* 分数化直接沿用 core 的 MT.frac（分母 ≤ 12、负号写成 −）：两边各写一份，口径迟早分叉。
     geo 段在 core 之后执行，取得到；check-figs 的「标注串逐字等于题干」会盯住这里的输出。 */
  function frac(x) { return MT.frac(x); }
  function piText(k) { return k === 1 ? 'π' : frac(k) + 'π'; }

  /* 必需参数守卫：参数名写错（拿 rad 当 r 之类）时不画错图、直接抛错。
     静默画出 NaN 图的代价是一轮「图为什么不显示」的调试；抛错的代价是零。
     check-figs 的 NaN 断言能兜住已上线的题型，兜不住下一行还没写的调用。 */
  function needNums(o, names) {
    for (var i = 0; i < names.length; i++) {
      var v = o && o[names[i]];
      if (typeof v !== 'number' || !isFinite(v)) {
        throw new Error('MT.geo: 参数 ' + names[i] + ' 缺失或非数值（收到 ' + JSON.stringify(v) + '）；签名见门头注释');
      }
    }
  }

  /* ---------- 小部件 ---------- */
  function dot(x, y, col) {
    return '<circle cx="' + n(x) + '" cy="' + n(y) + '" r="3.2" fill="' + (col || '#1f3f8f') + '"/>';
  }
  function line(x1, y1, x2, y2, col, w, dash) {
    return '<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) +
      '" stroke="' + (col || '#3b6fe0') + '" stroke-width="' + (w || 2) + '"' +
      (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
  }
  function txt(t, s, size, col, anchor) {
    return '<text x="' + n(t[0]) + '" y="' + n(t[1]) + '" font-size="' + (size || 13) +
      '" fill="' + (col || '#1f3f8f') + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + s + '</text>';
  }
  function circle(cx, cy, R, col, w) {
    return '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + R + '" fill="none" stroke="' +
      (col || '#3b6fe0') + '" stroke-width="' + (w || 2) + '"/>';
  }

  /* 选项去重：干扰项与正确项同文（angle = 180 时 1 − ½ = ½）会出现两个一模一样的选项，
     孩子看不出区别。保证 2–3 个互不相同的选项，且恰有 1 个 ok:true。 */
  function mkOpts(okT, okWhy, ds) {
    var out = [{ t: okT, ok: true, why: okWhy }], seen = {};
    seen[okT] = 1;
    for (var i = 0; i < ds.length && out.length < 3; i++) {
      var d = ds[i];
      if (!d || !d.t || seen[d.t]) continue;
      seen[d.t] = 1;
      out.push({ t: d.t, ok: false, why: d.why });
    }
    return out;
  }

  /* 扇形 + 三角形 + 弓形。r 是题目半径（只进标注与算式），angle 是圆心角（度）。
     画布半径 R 固定 86 —— 图的大小不随题目数字变，只有标注与选项变。 */
  function sectorBow(o) {
    needNums(o, ['r']);
    if (o.angle != null) needNums(o, ['angle']);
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

  /* ================= 第 2 期新增工厂（2026-12-07） =================
     sectorBow 一行未动（已验收）；下面 5 个各自构图。
     sector / arclen 的讲题脚本与 sectorBow 差一半以上（没有三角形、没有弓形），
     按规范 4.4「改一半脚本就单独写」各自单独写，不靠 asks 覆盖硬凑。 */

  /* 扇形 / 弧的公共底图：整圆 + 两条半径 + 加粗的弧 AB + 圆心角标注。
     不含弦 —— 弓形才需要弦，那是 sectorBow 的事。 */
  function sectorBase(o) {
    var rad = o.r, angle = o.angle;
    var W = 320, H = 240, cx = 160, cy = 118, R = 86;
    var half = angle / 2 * Math.PI / 180;
    var s = Math.sin(half), c = Math.cos(half);
    var ax = cx + R * s, ay = cy + R * c;
    var bx = cx - R * s, by = cy + R * c;
    var large = angle > 180 ? 1 : 0;
    var tO = [cx - 13, cy - 6], tA = [ax + 8, ay + 8], tB = [bx - 8, by + 8];
    var tR = [(cx + ax) / 2 + 6, (cy + ay) / 2 - 7];
    var tAng = [cx - 16, cy + 28];

    var base = [];
    base.push(circle(cx, cy, R));
    base.push(line(cx, cy, ax, ay));
    base.push(line(cx, cy, bx, by));
    base.push('<path d="M ' + n(ax) + ' ' + n(ay) + ' A ' + R + ' ' + R + ' 0 ' + large + ' 1 ' +
      n(bx) + ' ' + n(by) + '" fill="none" stroke="#1f3f8f" stroke-width="3"/>');
    if (angle === 90) {
      var d = 12;
      base.push('<path d="M ' + n(cx + d * s) + ' ' + n(cy + d * c) + ' L ' + n(cx) + ' ' + n(cy + 2 * d * c) +
        ' L ' + n(cx - d * s) + ' ' + n(cy + d * c) + '" fill="none" stroke="#1f3f8f" stroke-width="1.6"/>');
    } else {
      var da = 20;
      base.push('<path d="M ' + n(cx + da * s) + ' ' + n(cy + da * c) + ' A ' + da + ' ' + da + ' 0 ' + large + ' 1 ' +
        n(cx - da * s) + ' ' + n(cy + da * c) + '" fill="none" stroke="#1f3f8f" stroke-width="1.6"/>');
    }
    base.push(dot(cx, cy)); base.push(dot(ax, ay)); base.push(dot(bx, by));
    base.push(txt(tO, 'O', 13, '#1f3f8f', 'end'));
    base.push(txt(tA, 'A'));
    base.push(txt(tB, 'B', 13, '#1f3f8f', 'end'));
    base.push(txt(tR, 'r = ' + num(rad), 12, '#5b6478'));
    base.push(txt(tAng, num(angle) + '°', 10, '#5b6478'));

    return {
      W: W, H: H, cx: cx, cy: cy, R: R, ax: ax, ay: ay, bx: bx, by: by, large: large, s: s, c: c,
      base: base.join(''),
      tO: tO, tA: tA, tB: tB, tR: tR, tAng: tAng
    };
  }
  /* 扇形填色块（第 1 步用）：与 sectorBow 的 pSector 同一路径 */
  function sectorFill(B, col, op) {
    return '<path d="M ' + n(B.cx) + ' ' + n(B.cy) + ' L ' + n(B.ax) + ' ' + n(B.ay) +
      ' A ' + B.R + ' ' + B.R + ' 0 ' + B.large + ' 1 ' + n(B.bx) + ' ' + n(B.by) +
      ' Z" fill="' + col + '" opacity="' + (op || 0.9) + '"/>';
  }
  /* 把弧 AB 单独描粗（第 2、3 步用） */
  function arcStroke(B, col, w) {
    return '<path d="M ' + n(B.ax) + ' ' + n(B.ay) + ' A ' + B.R + ' ' + B.R + ' 0 ' + B.large + ' 1 ' +
      n(B.bx) + ' ' + n(B.by) + '" fill="none" stroke="' + col + '" stroke-width="' + (w || 5) + '"/>';
  }

  /* 扇形面积。variant 0（给 n、r 求 k）才挂图 —— v1（给面积反求圆心角）与 v2（给弧长求面积）
     的底图必须画出圆心角，而圆心角正是 v1 要问的答案，v2 画出来等于送一条完整的另一解法。
     这两种变式由题型自己决定不挂 fig，teachOf 自动退回 B1。 */
  function sectorArea(o) {
    needNums(o, ['r', 'angle']);
    var B = sectorBase(o), rad = o.r, angle = o.angle;
    var share = angle / 360, r2 = rad * rad;
    var k = angle * rad * rad / 360;              /* 扇形面积 = kπ */
    var t1 = [B.cx + 18, B.cy - 26], t2 = [B.cx + 16, B.cy - 8], t3 = [B.cx, B.cy + B.R * B.c + 16];

    var layers = [{ svg: B.base, ask: '', opts: [] }];
    layers.push({
      svg: sectorFill(B, '#3b6fe0', 0.28) + txt(t1, '占周角 ' + frac(share), 11.5, '#2a55b8'),
      tag: '占周角的几分之几',
      ask: '第 1 步：' + num(angle) + '° 占周角 360° 的几分之几？',
      hint: '就是 ' + num(angle) + ' ÷ 360。',
      opts: mkOpts(frac(share), num(angle) + ' ÷ 360 = ' + frac(share), [
        { t: frac(angle / 180), why: '分母是 180，那是弧长公式' },
        { t: frac(1 - share), why: '这是周角里剩下的部分' },
        { t: frac(share / 2), why: '多除了一次 2' }
      ])
    });
    layers.push({
      svg: circle(B.cx, B.cy, B.R, '#e8a33d', 4) + txt(t2, '圆面积 ' + piText(r2), 11.5, '#b8791a'),
      tag: '整圆面积',
      ask: '第 2 步：半径 ' + num(rad) + ' 的整圆面积是多少？',
      hint: '圆面积 = πr²。',
      opts: mkOpts(piText(r2), 'π × ' + num(rad) + '² = ' + piText(r2), [
        { t: piText(2 * rad), why: '那是圆周长 2πr，不是面积' },
        { t: piText(2 * r2), why: '多乘了一个 2' },
        { t: piText(rad), why: '漏了平方' }
      ])
    });
    layers.push({
      svg: sectorFill(B, '#3b6fe0', 0.9) + txt(t3, '扇形 = ' + frac(share) + ' × 圆', 11.5, '#2a55b8', 'middle'),
      tag: '扇形面积',
      ask: '第 3 步：扇形 = 几分之几 × 圆面积，k = ?',
      hint: '把前两步的结果相乘，π 留在式子里。',
      opts: mkOpts(frac(k), frac(share) + ' × ' + piText(r2) + ' = ' + piText(k), [
        { t: frac(k * 2), why: '把圆面积整个当成了扇形' },
        { t: frac(r2), why: '漏乘了占周角的几分之几' },
        { t: frac(share * rad), why: '把 r 当成了 r²' }
      ])
    });

    return {
      w: B.W, h: B.H, layers: layers,
      probe: {
        pts: { O: [B.cx, B.cy], A: [B.ax, B.ay], B: [B.bx, B.by] },
        R: B.R, onCircle: ['A', 'B'],
        labels: { r: num(rad), angle: num(angle) + '°' },
        texts: [B.tO, B.tA, B.tB, B.tR, B.tAng, t1, t2, t3]
      }
    };
  }

  /* 弧长。askN（给弧长反求圆心角）不挂图 —— 底图必须画出圆心角，那正是要问的答案。 */
  function arcLen(o) {
    needNums(o, ['r', 'angle']);
    var B = sectorBase(o), rad = o.r, angle = o.angle;
    var share = angle / 360, k = angle * rad / 180;   /* 弧长 = kπ */
    var t1 = [B.cx + 18, B.cy - 26], t2 = [B.cx + 16, B.cy - 8], t3 = [B.cx, B.cy + B.R * B.c + 16];

    var layers = [{ svg: B.base, ask: '', opts: [] }];
    layers.push({
      svg: arcStroke(B, '#3b6fe0', 6) + txt(t1, '占周角 ' + frac(share), 11.5, '#2a55b8'),
      tag: '占周角的几分之几',
      ask: '第 1 步：' + num(angle) + '° 占周角 360° 的几分之几？',
      hint: '就是 ' + num(angle) + ' ÷ 360。',
      opts: mkOpts(frac(share), num(angle) + ' ÷ 360 = ' + frac(share), [
        { t: frac(angle / 180), why: '分母是 180，那是弧长公式本身' },
        { t: frac(1 - share), why: '这是周角里剩下的部分' },
        { t: frac(share / 2), why: '多除了一次 2' }
      ])
    });
    layers.push({
      svg: circle(B.cx, B.cy, B.R, '#e8a33d', 4) + txt(t2, '圆周长 ' + piText(2 * rad), 11.5, '#b8791a'),
      tag: '圆周长',
      ask: '第 2 步：半径 ' + num(rad) + ' 的圆周长是多少？',
      hint: '圆周长 = 2πr。',
      opts: mkOpts(piText(2 * rad), '2π × ' + num(rad) + ' = ' + piText(2 * rad), [
        { t: piText(rad), why: '那是 πr，圆周长要乘 2' },
        { t: piText(rad * rad), why: '那是圆面积' },
        { t: piText(4 * rad), why: '多乘了一个 2' }
      ])
    });
    layers.push({
      svg: arcStroke(B, '#d9534f', 7) + txt(t3, '弧长 = ' + frac(share) + ' × 圆周长', 11.5, '#a5342f', 'middle'),
      tag: '弧长',
      ask: '第 3 步：弧长 = 几分之几 × 圆周长，k = ?',
      hint: '把前两步的结果相乘，π 留在式子里。',
      opts: mkOpts(frac(k), frac(share) + ' × ' + piText(2 * rad) + ' = ' + piText(k), [
        { t: frac(2 * k), why: '把圆周长整个当成了弧长' },
        { t: frac(rad), why: '漏乘了占周角的几分之几' },
        { t: frac(share * rad), why: '把 r 当成了 2r' }
      ])
    });

    return {
      w: B.W, h: B.H, layers: layers,
      probe: {
        pts: { O: [B.cx, B.cy], A: [B.ax, B.ay], B: [B.bx, B.by] },
        R: B.R, onCircle: ['A', 'B'],
        labels: { r: num(rad), angle: num(angle) + '°' },
        texts: [B.tO, B.tA, B.tB, B.tR, B.tAng, t1, t2, t3]
      }
    };
  }

  /* 垂径定理：圆 + 弦 AB + 弦心距 OM。unknown 决定底图画什么、标什么 ——
     底图只画题设：unknown 是「要问的量」，底图里既不画它、也不标它。 */
  function circleChord(o) {
    needNums(o, ['rad', 'dist', 'half']);
    var half = o.half, dist = o.dist, rad = o.rad, unknown = o.unknown || 'rad';
    var W = 320, H = 240, cx = 160, cy = 108, R = 86;
    var sc = R / rad;                       /* 题目单位 → 画布单位；比例真实，标注才是题设 */
    var dC = dist * sc, hC = half * sc;
    var mx = cx, my = cy + dC;
    var ax = cx - hC, ay = my, bx = cx + hC, by = my;
    var tO = [cx - 13, cy - 6], tA = [ax - 8, ay + 16], tB = [bx + 8, by + 16], tM = [mx + 8, my + 16];
    var tAB = [cx, ay + 30], tOM = [mx + 10, (cy + my) / 2], tR = [cx + 10, cy - R + 18];

    var base = [];
    base.push(circle(cx, cy, R));
    base.push(line(ax, ay, bx, by, '#1f3f8f', 2.4));
    var labels = {};
    if (unknown === 'rad') {
      /* 题设：AB、OM。半径是要求的，底图不画也不标 */
      base.push(line(cx, cy, mx, my, '#3b6fe0', 2));
      base.push('<path d="M ' + n(mx) + ' ' + n(my - 10) + ' L ' + n(mx + 10) + ' ' + n(my - 10) +
        ' L ' + n(mx + 10) + ' ' + n(my) + '" fill="none" stroke="#1f3f8f" stroke-width="1.6"/>');
      base.push(txt(tAB, 'AB = ' + num(2 * half), 12, '#5b6478', 'middle'));
      base.push(txt(tOM, 'OM = ' + num(dist), 12, '#5b6478'));
      labels.AB = num(2 * half); labels.OM = num(dist);
    } else if (unknown === 'chord') {
      /* 题设：半径、OM。弦长是要求的，底图画弦但不标长度 */
      base.push(line(cx, cy, mx, my, '#3b6fe0', 2));
      base.push('<path d="M ' + n(mx) + ' ' + n(my - 10) + ' L ' + n(mx + 10) + ' ' + n(my - 10) +
        ' L ' + n(mx + 10) + ' ' + n(my) + '" fill="none" stroke="#1f3f8f" stroke-width="1.6"/>');
      base.push(line(cx, cy, cx, cy - R, '#3b6fe0', 2, '5 4'));
      base.push(txt(tR, 'r = ' + num(rad), 12, '#5b6478'));
      base.push(txt(tOM, 'OM = ' + num(dist), 12, '#5b6478'));
      labels.r = num(rad); labels.OM = num(dist);
    } else {
      /* 题设：半径、AB。弦心距是要求的，底图不画 OM（它是辅助线，进第 2 步） */
      base.push(line(cx, cy, cx, cy - R, '#3b6fe0', 2, '5 4'));
      base.push(txt(tR, 'r = ' + num(rad), 12, '#5b6478'));
      base.push(txt(tAB, 'AB = ' + num(2 * half), 12, '#5b6478', 'middle'));
      labels.r = num(rad); labels.AB = num(2 * half);
    }
    base.push(dot(cx, cy)); base.push(dot(ax, ay)); base.push(dot(bx, by)); base.push(dot(mx, my));
    base.push(txt(tO, 'O', 13, '#1f3f8f', 'end'));
    base.push(txt(tA, 'A', 13, '#1f3f8f', 'end'));
    base.push(txt(tB, 'B'));
    base.push(txt(tM, 'M'));

    var layers = [{ svg: base.join(''), ask: '', opts: [] }];
    /* 第 1 步：垂径定理 —— 符号表述，任何变式都不漏数 */
    layers.push({
      svg: line(ax, ay, mx, my, '#e8a33d', 4) + line(mx, my, bx, by, '#d9534f', 4) +
        txt([cx - hC / 2, ay - 6], 'AM', 11, '#b8791a', 'middle') +
        txt([cx + hC / 2, ay - 6], 'MB', 11, '#a5342f', 'middle'),
      tag: '垂径定理',
      ask: '第 1 步：OM ⊥ AB，M 是 AB 的什么点？',
      hint: '垂径定理：垂直于弦的直径平分这条弦。',
      opts: mkOpts('中点：AM = MB', '垂直于弦的直径平分弦', [
        { t: '垂足，但不平分 AB', why: '没有「平分」就不是垂径定理' },
        { t: '三等分点', why: '垂径定理只给平分，不是三等分' }
      ])
    });
    /* 第 2 步：连半径 OA 得直角三角形 —— 仍然不漏数 */
    var pOAM = 'M ' + n(cx) + ' ' + n(cy) + ' L ' + n(ax) + ' ' + n(ay) + ' L ' + n(mx) + ' ' + n(my) + ' Z';
    layers.push({
      svg: '<path d="' + pOAM + '" fill="#3b6fe0" opacity="0.22"/>' +
        line(cx, cy, ax, ay, '#1f3f8f', 2.4) +
        txt([(cx + ax) / 2 - 6, (cy + ay) / 2 - 6], 'OA', 11.5, '#1f3f8f', 'end'),
      tag: '连半径得直角三角形',
      ask: '第 2 步：连 OA，Rt△OAM 中 OA 是哪条边？',
      hint: '直角在 M（OM ⊥ AB），OA 顶着这个直角。',
      opts: mkOpts('斜边（对着直角 M）', '直角在 M，OA 顶着直角', [
        { t: '直角边', why: '直角边是 OM 和 AM' },
        { t: '既不是斜边也不是直角边', why: 'OA 与 OM、AM 围成直角三角形' }
      ])
    });
    /* 第 3 步：勾股求未知量 */
    if (unknown === 'rad') {
      layers.push({
        svg: txt([cx + 20, cy + 20], 'OA² = OM² + AM²', 11.5, '#2a55b8'),
        tag: '勾股求半径',
        ask: '第 3 步：OA² = OM² + AM²，OA = ?',
        hint: 'OM = ' + num(dist) + '，AM = ½AB = ' + num(half) + '。',
        opts: mkOpts(num(rad), num(dist) + '² + ' + num(half) + '² = ' + num(rad * rad) + '，开方得 ' + num(rad), [
          { t: num(half + dist), why: '把两条直角边直接相加，忘了开方' },
          { t: num(2 * half), why: '那是弦 AB 的长' },
          { t: num(rad * rad), why: '忘了开方，这是 OA²' }
        ])
      });
    } else if (unknown === 'dist') {
      layers.push({
        svg: line(cx, cy, mx, my, '#d9534f', 3) + txt([mx + 12, (cy + my) / 2], 'OM = ?', 11.5, '#a5342f'),
        tag: '勾股求弦心距',
        ask: '第 3 步：OM = √(OA² − AM²)，OM = ?',
        hint: 'OA = ' + num(rad) + '，AM = ½AB = ' + num(half) + '。',
        opts: mkOpts(num(dist), num(rad) + '² − ' + num(half) + '² = ' + num(dist * dist) + '，开方得 ' + num(dist), [
          { t: num(half), why: '那是半弦 AM' },
          { t: num(rad - half), why: '把平方差当成了差的平方' },
          { t: num(rad), why: '那是半径 OA' }
        ])
      });
    } else {
      layers.push({
        svg: line(ax, ay, mx, my, '#d9534f', 4) + txt([cx - hC / 2, ay - 6], 'AM = ?', 11.5, '#a5342f', 'middle'),
        tag: '勾股求半弦',
        ask: '第 3 步：AM = √(OA² − OM²)，AM = ?',
        hint: 'OA = ' + num(rad) + '，OM = ' + num(dist) + '。',
        opts: mkOpts(num(half), num(rad) + '² − ' + num(dist) + '² = ' + num(half * half) + '，开方得 ' + num(half), [
          { t: num(dist), why: '那是弦心距 OM' },
          { t: num(rad - dist), why: '把平方差当成了差的平方' },
          { t: num(2 * half), why: '那是整条弦 AB，AM 只要一半' }
        ])
      });
      layers.push({
        svg: line(ax, ay, bx, by, '#d9534f', 5) + txt(tAB, 'AB = 2AM', 11.5, '#a5342f', 'middle'),
        tag: '弦长 = 2 × 半弦',
        ask: '第 4 步：AB = 2AM，AB = ?',
        hint: '第 3 步的 AM 乘 2。',
        opts: mkOpts(num(2 * half), '2 × ' + num(half) + ' = ' + num(2 * half), [
          { t: num(half), why: '忘了乘 2，那是半弦' },
          { t: num(rad), why: '那是半径 OA' },
          { t: num(half + dist), why: '把半弦和弦心距加起来了' }
        ])
      });
    }

    var texts = [tO, tA, tB, tM, tAB, tOM, tR];
    return {
      w: W, h: H, layers: layers,
      probe: {
        pts: { O: [cx, cy], A: [ax, ay], B: [bx, by], M: [mx, my] },
        R: R, onCircle: ['A', 'B'],
        labels: labels,
        texts: texts
      }
    };
  }

  /* 圆周角类。
     kind:'twoans'   —— 弦 BC + 优弧上的 A + 劣弧上的 A′（两解）
     kind:'tanchord' —— 切线 AT + 弦 AB（mode 1 另画优弧上的 C）
     kind 是规范 4.4 签名里的参数（换画法不换骨架），不是把「需单独构图」的题型硬塞进来的开关：
     换骨架（如 diam45 要直径 + 角平分线）就单独写工厂。未知 kind 直接抛错。 */
  function circleAngle(o) {
    if (o.kind === 'tanchord') { needNums(o, ['r', 'half']); return tanChord(o); }
    if (o.kind !== 'twoans') {
      throw new Error("MT.geo.circleAngle: kind 只接受 'twoans' | 'tanchord'，收到 " + JSON.stringify(o.kind) +
        '（要换骨架就单独写工厂，别往这里塞新 kind）');
    }
    needNums(o, ['r', 'half']);
    return twoAns(o);
  }

  function twoAns(o) {
    var R0 = o.r, a = o.half, bcTxt = o.bcTxt, b = 180 - a;
    var W = 320, H = 240, cx = 160, cy = 112, R = 86;
    var s = Math.sin(a * Math.PI / 180), c = Math.cos(a * Math.PI / 180);
    var bx = cx - R * s, by = cy + R * c, cx2 = cx + R * s, cy2 = cy + R * c;
    var ax = cx, ay = cy - R, a2x = cx, a2y = cy + R;
    var tO = [cx - 13, cy - 6], tB = [bx - 8, by + 16], tC = [cx2 + 8, cy2 + 16];
    var tA = [ax + 8, ay + 4], tA2 = [a2x + 8, a2y + 4];
    var tBC = [cx, by + 30], tR = [(cx + bx) / 2 + 8, (cy + by) / 2 - 6];
    var tD = [cx + 8, (cy + by) / 2];

    var base = [];
    base.push(circle(cx, cy, R));
    base.push(line(bx, by, cx2, cy2, '#1f3f8f', 2.4));
    base.push(line(cx, cy, bx, by, '#3b6fe0', 2));
    base.push(dot(cx, cy)); base.push(dot(bx, by)); base.push(dot(cx2, cy2));
    base.push(dot(ax, ay, '#e37400')); base.push(dot(a2x, a2y, '#e37400'));
    base.push(txt(tO, 'O', 13, '#1f3f8f', 'end'));
    base.push(txt(tB, 'B', 13, '#1f3f8f', 'end'));
    base.push(txt(tC, 'C'));
    base.push(txt(tA, 'A', 13, '#e37400'));
    base.push(txt(tA2, 'A′', 13, '#e37400'));
    base.push(txt(tBC, 'BC = ' + bcTxt, 12, '#5b6478', 'middle'));
    base.push(txt(tR, 'R = ' + num(R0), 12, '#5b6478'));

    var layers = [{ svg: base.join(''), ask: '', opts: [] }];
    layers.push({
      svg: line(cx, cy, cx, by, '#3b6fe0', 2.4) +
        '<path d="M ' + n(cx) + ' ' + n(by - 10) + ' L ' + n(cx + 10) + ' ' + n(by - 10) +
        ' L ' + n(cx + 10) + ' ' + n(by) + '" fill="none" stroke="#1f3f8f" stroke-width="1.6"/>' +
        line(cx, by, bx, by, '#e8a33d', 4) + txt(tD, 'D', 12, '#1f3f8f'),
      tag: '作弦心距',
      ask: '第 1 步：作 OD ⊥ BC，垂径定理给 BD = ?',
      hint: 'OD 垂直平分 BC。',
      opts: mkOpts('½BC', '垂直于弦的直径平分弦：BD = ½BC', [
        { t: 'BC', why: '那是整条弦，BD 只要一半' },
        { t: '¼BC', why: '垂径定理给的是一半，不是四分之一' }
      ])
    });
    layers.push({
      svg: line(cx, cy, cx2, cy2, '#1f3f8f', 2.4) +
        '<path d="M ' + n(cx + 22 * s) + ' ' + n(cy + 22 * c) + ' A 22 22 0 0 1 ' +
        n(cx - 22 * s) + ' ' + n(cy + 22 * c) + '" fill="none" stroke="#e8a33d" stroke-width="3"/>' +
        txt([cx - 4, cy + 40], '∠BOC', 11.5, '#b8791a', 'middle'),
      tag: '求圆心角',
      ask: '第 2 步：sin∠BOD = BD/OB，求 ∠BOC。',
      hint: 'OB = ' + num(R0) + '，BD = ½BC。先算 ∠BOD，再乘 2。',
      opts: mkOpts(num(2 * a) + '°', '∠BOC = 2∠BOD = ' + num(2 * a) + '°', [
        { t: num(a) + '°', why: '那是 ∠BOD，∠BOC 是它的两倍' },
        { t: num(180 - 2 * a) + '°', why: '把圆心角当成了补角' },
        { t: num(2 * a + 30) + '°', why: 'sin 的值反查错了' }
      ])
    });
    layers.push({
      svg: line(ax, ay, bx, by, '#e37400', 2.4) + line(ax, ay, cx2, cy2, '#e37400', 2.4) +
        txt([ax + 16, ay + 26], '∠A = ?', 11.5, '#e37400'),
      tag: 'A 在优弧上',
      ask: '第 3 步：A 在优弧 BC 上，∠A = ?',
      hint: '圆周角 = 它所对弧的圆心角的一半。',
      opts: mkOpts(num(a) + '°', '圆周角 = ½ × ' + num(2 * a) + '° = ' + num(a) + '°', [
        { t: num(2 * a) + '°', why: '那是圆心角，圆周角只要一半' },
        { t: num(b) + '°', why: '这是 A 在劣弧上的那个答案' },
        { t: num(90 - a) + '°', why: '圆周角不是圆心角的余角' }
      ])
    });
    layers.push({
      svg: line(a2x, a2y, bx, by, '#d9534f', 2.4) + line(a2x, a2y, cx2, cy2, '#d9534f', 2.4) +
        txt([a2x + 16, a2y - 8], '∠A′ = ?', 11.5, '#a5342f'),
      tag: 'A 在劣弧上',
      ask: '第 4 步：A 在劣弧 BC 上，∠A = ?',
      hint: '优弧、劣弧上的两个圆周角互补。',
      opts: mkOpts(num(b) + '°', '与优弧上的角互补：180° − ' + num(a) + '° = ' + num(b) + '°', [
        { t: num(a) + '°', why: '这是优弧上的答案，劣弧上要取补角' },
        { t: num(2 * a) + '°', why: '那是圆心角' },
        { t: num(180 - 2 * a) + '°', why: '这是圆心角的补角，不是圆周角的' }
      ])
    });

    return {
      w: W, h: H, layers: layers,
      probe: {
        pts: { O: [cx, cy], B: [bx, by], C: [cx2, cy2], A: [ax, ay], A2: [a2x, a2y] },
        R: R, onCircle: ['B', 'C', 'A', 'A2'],
        labels: { BC: bcTxt, R: num(R0) },
        texts: [tO, tB, tC, tA, tA2, tBC, tR, tD]
      }
    };
  }

  function tanChord(o) {
    var half = o.half, theta = 2 * half, mode = o.mode || 0, R0 = o.r;
    var W = 320, H = 240, cx = 148, cy = 118, R = 86;
    var ax = cx + R, ay = cy;
    var th = theta * Math.PI / 180;
    var bx = cx + R * Math.cos(th), by = cy - R * Math.sin(th);
    var ccx = cx - R, ccy = cy;                    /* 优弧上的 C（∠ACB = half） */
    var tO = [cx - 13, cy - 6], tA = [ax + 8, ay + 16], tB = [bx - 8, by - 6];
    var tT = [ax + 8, cy - R + 6], tC = [ccx - 8, ccy + 16];
    var tTan = [ax - 30, cy - R + 22], tCen = [cx - 6, cy + 30], tCAng = [ccx + 14, ccy - 10];

    var base = [];
    base.push(circle(cx, cy, R));
    base.push(line(ax, cy - 78, ax, cy + 78, '#1f3f8f', 2.4));        /* 切线 AT */
    base.push(line(ax, ay, bx, by, '#3b6fe0', 2.4));                  /* 弦 AB */
    base.push(line(cx, cy, ax, ay, '#3b6fe0', 2, '5 4'));             /* 半径 OA ⟂ 切线（题设） */
    base.push(dot(cx, cy)); base.push(dot(ax, ay)); base.push(dot(bx, by));
    base.push(txt(tO, 'O', 13, '#1f3f8f', 'end'));
    base.push(txt(tA, 'A'));
    base.push(txt(tB, 'B', 13, '#1f3f8f', 'end'));
    base.push(txt(tT, 'T'));
    var labels = {};
    if (mode === 0) {
      base.push(txt(tCen, '∠AOB = ' + num(theta) + '°', 11, '#5b6478', 'middle'));
      labels.AOB = num(theta) + '°';
    } else if (mode === 1) {
      base.push(dot(ccx, ccy));
      base.push(line(ccx, ccy, ax, ay, '#3b6fe0', 1.6, '4 4'));
      base.push(line(ccx, ccy, bx, by, '#3b6fe0', 1.6, '4 4'));
      base.push(txt(tC, 'C', 13, '#1f3f8f', 'end'));
      base.push(txt(tCAng, '∠ACB = ' + num(half) + '°', 11, '#5b6478'));
      labels.ACB = num(half) + '°';
    } else {
      base.push(txt(tTan, '弦切角 = ' + num(half) + '°', 11, '#5b6478'));
      labels.tan = num(half) + '°';
    }

    var layers = [{ svg: base.join(''), ask: '', opts: [] }];
    layers.push({
      svg: '<path d="M ' + n(ax) + ' ' + n(ay) + ' A ' + R + ' ' + R + ' 0 0 0 ' + n(bx) + ' ' + n(by) +
        '" fill="none" stroke="#e8a33d" stroke-width="6"/>' + txt([cx + 6, cy - R + 14], '弧 AB', 11.5, '#b8791a'),
      tag: '认所夹的弧',
      ask: '第 1 步：弦切角夹住的是哪段弧？',
      hint: '弦切角是切线与弦的夹角，弦的两端之间就是它夹住的弧。',
      opts: mkOpts('弧 AB', '弦切角 = 它所夹弧 AB 所对的圆周角', [
        { t: '弧 AT', why: 'AT 是切线不是弦，不构成弧' },
        { t: '整圆', why: '弦切角只对着它夹住的那一段' }
      ])
    });
    layers.push({
      svg: dot(ccx, ccy, '#d9534f') + line(ccx, ccy, ax, ay, '#d9534f', 2) + line(ccx, ccy, bx, by, '#d9534f', 2) +
        txt(tC, 'C', 13, '#a5342f', 'end') + txt([ccx + 16, ccy + 4], '圆周角', 11, '#a5342f'),
      tag: '弦切角 = 所夹弧所对的圆周角',
      ask: '第 2 步：弦切角等于它所夹弧所对的什么角？',
      hint: '弦切角定理；也可以连 OA、OC 用等腰三角形证。',
      opts: mkOpts('圆周角', '弦切角定理：等于所夹弧所对的圆周角', [
        { t: '圆心角', why: '圆心角是它的两倍' },
        { t: '弦心距', why: '弦心距是长度，不是角' }
      ])
    });
    if (mode === 0) {
      layers.push({
        svg: txt([ax - 34, cy - R + 40], '弦切角 = ½∠AOB', 11.5, '#2a55b8'),
        tag: '代入求弦切角',
        ask: '第 3 步：弦切角 = ½∠AOB，弦切角 = ?',
        hint: '∠AOB = ' + num(theta) + '°。',
        opts: mkOpts(num(half) + '°', '½ × ' + num(theta) + '° = ' + num(half) + '°', [
          { t: num(theta) + '°', why: '那是圆心角，弦切角只要一半' },
          { t: '90°', why: '90° 是切线与半径的夹角' },
          { t: num(theta - half) + '°', why: '弦切角是圆心角的一半，不是差' }
        ])
      });
    } else if (mode === 1) {
      layers.push({
        svg: txt([ccx + 16, ccy - 26], '同弧 AB', 11.5, '#2a55b8'),
        tag: '代入求弦切角',
        ask: '第 3 步：∠ACB = ' + num(half) + '°，弦切角 = ?',
        hint: '∠ACB 与弦切角都对着弧 AB。',
        opts: mkOpts(num(half) + '°', '同弧 AB 所对：弦切角 = ∠ACB = ' + num(half) + '°', [
          { t: num(theta) + '°', why: '那是圆心角' },
          { t: '90°', why: '90° 是切线与半径的夹角' },
          { t: num(half / 2) + '°', why: '同弧所对的角相等，不是一半' }
        ])
      });
    } else {
      layers.push({
        svg: txt([cx - 6, cy + 46], '∠AOB = 2 × 弦切角', 11.5, '#2a55b8', 'middle'),
        tag: '代入求圆心角',
        ask: '第 3 步：弦切角 = ½∠AOB，∠AOB = ?',
        hint: '弦切角 = ' + num(half) + '°。',
        opts: mkOpts(num(theta) + '°', '∠AOB = 2 × ' + num(half) + '° = ' + num(theta) + '°', [
          { t: num(half) + '°', why: '那是弦切角，圆心角是它的两倍' },
          { t: num(180 - theta) + '°', why: '把圆心角当成了补角' },
          { t: num(90 - half) + '°', why: '弦切角与圆心角是倍半关系，不是互余' }
        ])
      });
    }

    return {
      w: W, h: H, layers: layers,
      probe: {
        pts: { O: [cx, cy], A: [ax, ay], B: [bx, by], C: [ccx, ccy] },
        R: R, onCircle: ['A', 'B', 'C'],
        labels: labels,
        texts: [tO, tA, tB, tT, tC, tTan, tCen, tCAng]
      }
    };
  }

  /* 直径 + 角平分线求弦 —— 单独构图（规范 4.4：签名画不出的题型单独写）。
     AB 直径水平，C 在上弧，∠ACB = 90°；CD 平分 ∠ACB 交圆于 D。
     由「同弧 BD ⟹ ∠DAB = ∠DCB = 45°」得 D 在正下方（∠ADB = 90° 且两锐角 45°）。 */
  function diamBisector(o) {
    needNums(o, ['a', 'b', 'c']);
    var a = o.a, b = o.b, c = o.c;
    var W = 320, H = 240, cx = 160, cy = 116, R = 86;
    var u = a / c, v = b / c;                       /* u² + v² = 1 */
    var ax = cx - R, ay = cy, bx = cx + R, by = cy;
    var ccx = cx + R * (u * u - v * v), ccy = cy - R * 2 * u * v;
    var dx = cx, dy = cy + R;
    var tO = [cx - 13, cy - 6], tA = [ax - 8, ay + 16], tB = [bx + 8, by + 16];
    var tC = [ccx + 8, ccy - 4], tD = [dx + 8, dy + 6];
    var tAC = [(ax + ccx) / 2 - 8, (ay + ccy) / 2 - 4], tBC = [(bx + ccx) / 2 + 8, (by + ccy) / 2 - 4];

    var base = [];
    base.push(circle(cx, cy, R));
    base.push(line(ax, ay, bx, by, '#1f3f8f', 2.4));          /* 直径 AB */
    base.push(line(ax, ay, ccx, ccy, '#3b6fe0', 2));          /* 弦 AC */
    base.push(line(bx, by, ccx, ccy, '#3b6fe0', 2));          /* 弦 BC */
    base.push(line(ccx, ccy, dx, dy, '#3b6fe0', 1.8, '5 4')); /* 角平分线 CD（题设） */
    base.push(dot(cx, cy)); base.push(dot(ax, ay)); base.push(dot(bx, by));
    base.push(dot(ccx, ccy)); base.push(dot(dx, dy));
    base.push(txt(tO, 'O', 13, '#1f3f8f', 'end'));
    base.push(txt(tA, 'A', 13, '#1f3f8f', 'end'));
    base.push(txt(tB, 'B'));
    base.push(txt(tC, 'C'));
    base.push(txt(tD, 'D'));
    base.push(txt(tAC, 'AC = ' + num(a), 12, '#5b6478', 'end'));
    base.push(txt(tBC, 'BC = ' + num(b), 12, '#5b6478'));

    var layers = [{ svg: base.join(''), ask: '', opts: [] }];
    layers.push({
      svg: '<path d="M ' + n(ccx - 9) + ' ' + n(ccy + 11) + ' L ' + n(ccx - 2) + ' ' + n(ccy + 15) +
        ' L ' + n(ccx + 7) + ' ' + n(ccy + 9) + '" fill="none" stroke="#d9534f" stroke-width="2.2"/>' +
        txt([ccx - 22, ccy + 30], '90°', 11.5, '#a5342f'),
      tag: '直径所对的圆周角',
      ask: '第 1 步：AB 是直径，∠ACB = ?',
      hint: '直径所对的圆周角是直角。',
      opts: mkOpts('90°', '直径所对的圆周角是直角', [
        { t: '45°', why: '45° 来自角平分线，不是直径' },
        { t: '60°', why: '直径给的固定是 90°' }
      ])
    });
    layers.push({
      svg: line(ccx, ccy, dx, dy, '#e8a33d', 3.4) + txt([ccx + 12, ccy + 26], '45°', 11.5, '#b8791a'),
      tag: '角平分线',
      ask: '第 2 步：CD 平分 ∠ACB，∠DCB = ?',
      hint: '∠ACB = 90°，平分一次。',
      opts: mkOpts('45°', '90° 的一半 = 45°', [
        { t: '90°', why: '那是 ∠ACB 本身' },
        { t: '22.5°', why: '平分一次是 45°，不是 22.5°' }
      ])
    });
    layers.push({
      svg: '<path d="M ' + n(ax) + ' ' + n(ay) + ' L ' + n(dx) + ' ' + n(dy) + ' L ' + n(bx) + ' ' + n(by) +
        ' Z" fill="#3b6fe0" opacity="0.2"/>' + line(ax, ay, dx, dy, '#1f3f8f', 2.2) +
        txt([(ax + dx) / 2 - 8, (ay + dy) / 2 + 12], '45°', 11.5, '#2a55b8'),
      tag: '等腰直角三角形',
      ask: '第 3 步：△ADB 的两个锐角都是 45°，它是？',
      hint: '∠ADB = 90°（AB 是直径），∠DAB = ∠DCB = 45°（同弧 BD）。',
      opts: mkOpts('等腰直角三角形', '两锐角 45° ⟹ 等腰；∠ADB = 90°', [
        { t: '等边三角形', why: '等边要三个 60°' },
        { t: '普通直角三角形', why: '两个锐角相等 ⟹ 两条直角边相等' }
      ])
    });
    layers.push({
      svg: line(dx, dy, bx, by, '#d9534f', 4) + txt([(dx + bx) / 2 + 6, (dy + by) / 2 + 14], 'BD', 11.5, '#a5342f'),
      tag: '求 BD',
      ask: '第 4 步：BD = AB/√2，k = ?',
      hint: 'AB = ' + num(c) + '，等腰直角三角形斜边 = 直角边 × √2。',
      opts: mkOpts(frac(c / 2), 'BD = ' + num(c) + '/√2 = ' + frac(c / 2) + '√2', [
        { t: frac(c), why: '忘了除 √2' },
        { t: frac(c / 4), why: '多除了一次 2' },
        { t: frac(c / 2 + 1), why: '斜边除 √2，不是加 1' }
      ])
    });
    layers.push({
      svg: line(ccx, ccy, dx, dy, '#d9534f', 4) + txt([(ccx + dx) / 2 + 10, (ccy + dy) / 2], 'CD', 11.5, '#a5342f'),
      tag: '求 CD',
      ask: '第 5 步：CD = (AC + BC)/√2，m = ?',
      hint: 'AC = ' + num(a) + '，BC = ' + num(b) + '。',
      opts: mkOpts(frac((a + b) / 2), '(' + num(a) + ' + ' + num(b) + ')/√2 = ' + frac((a + b) / 2) + '√2', [
        { t: frac(a + b), why: '忘了除 √2' },
        { t: frac(c / 2), why: '那是 BD' },
        { t: frac((a + b) / 4), why: '多除了一次 2' }
      ])
    });

    return {
      w: W, h: H, layers: layers,
      probe: {
        pts: { O: [cx, cy], A: [ax, ay], B: [bx, by], C: [ccx, ccy], D: [dx, dy] },
        R: R, onCircle: ['A', 'B', 'C', 'D'],
        labels: { AC: num(a), BC: num(b) },
        texts: [tO, tA, tB, tC, tD, tAC, tBC]
      }
    };
  }

  return {
    sectorBow: sectorBow,
    sectorArea: sectorArea,
    arcLen: arcLen,
    circleChord: circleChord,
    circleAngle: circleAngle,
    diamBisector: diamBisector
  };
})();
