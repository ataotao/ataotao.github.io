#!/usr/bin/env node
// 各科「周末急救包」打印清单：统一注入屏幕通读模式。
// 屏幕端：页签切换 / 字号 / 点行标已读 / 进度；打印端：原 2 页 A4 输出不变。
// 重复运行幂等：同一标记块会被替换，不会叠加。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CSS = `/* SOSR-CSS:BEGIN — 屏幕通读模式：只作用于 screen，打印输出不动 */
@media screen{
  .sosr-bar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;gap:7px 12px;
    padding:9px 13px;margin:0 0 14px;background:#fff;border:1px solid var(--line,#e2e8e6);border-radius:12px;
    box-shadow:0 4px 14px rgba(20,40,35,.06);font-size:13px}
  .sosr-bar .sosr-name{font-weight:700;color:var(--acc2,#115e59)}
  .sosr-bar .sosr-hint{font-size:11.5px;color:var(--mut,#64726f)}
  .sosr-tabs{display:flex;gap:5px;margin-left:auto}
  .sosr-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .sosr-bar button{appearance:none;border:1px solid var(--line,#e2e8e6);background:#fff;border-radius:8px;
    padding:5px 10px;font:inherit;font-size:12.5px;color:var(--ink,#1f2a28);cursor:pointer;line-height:1.5}
  .sosr-bar button:hover{border-color:#a5ccb9;background:#f3f9f6}
  .sosr-bar button.on{background:var(--acc-soft,#e6f4f1);border-color:#a5ccb9;color:var(--acc2,#115e59);font-weight:700}
  .sosr-sizeval{font-size:11.5px;color:var(--mut,#64726f);min-width:34px;text-align:center}
  .sosr-prog{font-size:12px;color:var(--mut,#64726f);min-width:74px;text-align:right;font-variant-numeric:tabular-nums}
  .sosr-page{max-width:880px;margin:0 auto 18px;padding:26px 30px;background:#fff;
    border:1px solid var(--line,#e2e8e6);border-radius:14px;box-shadow:0 3px 12px rgba(20,40,35,.05)}
  .sosr-page.sosr-hide{display:none}
  .sosr-page .printhead{display:block;font-size:14px;font-weight:700;color:var(--acc2,#115e59);
    border-bottom:2px solid var(--acc-soft,#e6f4f1);padding-bottom:8px;margin:0 0 14px}
  .sosr-page .printhead .r{float:right;font-size:11px;color:var(--mut,#64726f);font-weight:400}
  .sosr-page .pp-sec{margin:0 0 16px}
  .sosr-page .pp-sec h3{font-size:14px;color:var(--acc2,#115e59);margin:0 0 6px;padding-left:9px;border-left:3px solid var(--acc,#0f766e)}
  .sosr-line{font-size:calc(15px * var(--sosr-scale,1));line-height:1.85;position:relative;
    padding:5px 10px 5px 28px;border-radius:8px;border-bottom:0!important;cursor:pointer;
    transition:background .12s,color .12s}
  /* 科目原有 .pp-card li / .pp-card p 字号更具体，这里提权保证通读字号真的生效 */
  .sosr-page .sosr-line{font-size:calc(15px * var(--sosr-scale,1));line-height:1.85}
  .sosr-line::before{content:"○";position:absolute;left:8px;top:5px;font-size:12px;color:#aebbb5}
  .sosr-line:hover{background:#f2f8f5}
  .sosr-line.read{background:#eaf6ef;color:#2c5a45}
  .sosr-line.read::before{content:"✓";color:#1a7f4b;font-weight:700}
  .sosr-line.cur{outline:2px solid #9ec9b8;outline-offset:-2px}
  tr.sosr-line{padding:0}
  tr.sosr-line::before{display:none}
  tr.sosr-line td{font-size:calc(13.5px * var(--sosr-scale,1));line-height:1.6}
  tr.sosr-line.read td{background:#eaf6ef}
  tr.sosr-line.read td:first-child::before{content:"✓ ";color:#1a7f4b;font-weight:700}
  .sosr-page .wordgrid{columns:1!important;column-gap:0!important}
  .sosr-page .wordgrid div[style*="break-before"]{break-before:auto!important}
  .sosr-page .wordgrid div.sosr-line{padding-left:24px;overflow-wrap:anywhere;word-break:break-word}
  .sosr-page .pp-two,.sosr-page .pp-cards{grid-template-columns:1fr!important;columns:1!important;gap:14px}
  .sosr-page .pp-card{padding:14px 16px}
  .sosr-page .pp-card h4{font-size:14px;margin-bottom:6px}
  .sosr-page .pp-traps{margin-top:14px}
  .sosr-page .pp-traps>b{font-size:14px!important;color:var(--acc2,#115e59)}
  .sosr-page .pp-traps>ul{font-size:calc(15px * var(--sosr-scale,1))!important;line-height:1.85!important;padding-left:22px!important}
  .sosr-page .pp-traps li.sosr-line{padding-left:10px}
  .sosr-page .pp-traps li.sosr-line::before{display:none}
  .sosr-page table.eqt,.sosr-page table.gmap{font-size:calc(13px * var(--sosr-scale,1));width:100%;border-collapse:collapse}
  .sosr-page table.eqt th,.sosr-page table.eqt td,.sosr-page table.gmap th,.sosr-page table.gmap td{padding:7px 8px}
  #printView.sosr-open{display:block}
}
@media screen and (max-width:700px){
  .sosr-bar{position:static}
  .sosr-tabs{margin-left:0;width:100%}
  .sosr-page{padding:18px 16px}
  .sosr-page .wordgrid{columns:1}
}
@media print{
  .sosr-bar{display:none!important}
  .sosr-page.sosr-hide{display:block!important}
}
/* SOSR-CSS:END */`;

const JS = `/* SOSR-JS:BEGIN — 屏幕通读交互：页签 / 字号 / 已读标记 */
(function(){
  var KEY = 'sosPrintRead.v1';
  var S = { page: 0, size: 1, total: 2, store: {}, cfg: null };
  function load(){ try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function save(){ try { localStorage.setItem(KEY, JSON.stringify(S.store)); } catch (e) {} }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
    return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
  }); }
  var LINE_SEL = '.pp-line,.pp-item,.pp-foot,.steplist li,.pp-list li,.pp-traps li,.wordgrid div,.pp-two>div,' +
    '.eqt tbody tr,.pp-card li,.pp-card p,.pmeta,table.gmap tbody tr';
  function linesIn(page){
    var all = page.querySelectorAll(LINE_SEL), out = [];
    for (var i = 0; i < all.length; i++) {
      var leaf = true;
      for (var j = 0; j < all.length; j++) {
        if (i !== j && all[i].contains(all[j])) { leaf = false; break; }
      }
      if (leaf && all[i].textContent.trim()) out.push(all[i]);
    }
    return out;
  }
  function updateProgress(box){
    var all = box.querySelectorAll('[data-sosr-line]');
    var n = box.querySelectorAll('[data-sosr-line].read').length;
    var el = box.querySelector('[data-sosr-prog]');
    if (el) el.textContent = '已读 ' + n + ' / ' + all.length;
  }
  function toggle(box, line){
    var id = line.getAttribute('data-sosr-line');
    if (!id) return;
    var on = !line.classList.contains('read');
    line.classList.toggle('read', on);
    if (on) S.store[id] = 1; else delete S.store[id];
    save(); updateProgress(box);
  }
  function setPage(box, i){
    S.page = Math.max(0, Math.min(S.total - 1, i));
    var pages = box.querySelectorAll(S.cfg.page);
    for (var k = 0; k < pages.length; k++) pages[k].classList.toggle('sosr-hide', k !== S.page);
    var tabs = box.querySelectorAll('.sosr-tabs button');
    for (var t = 0; t < tabs.length; t++) tabs[t].classList.toggle('on', Number(tabs[t].getAttribute('data-i')) === S.page);
  }
  function makeBar(box, cfg){
    var old = box.querySelector('.sosr-bar');
    if (old) old.parentNode.removeChild(old);
    var bar = document.createElement('div');
    bar.className = 'sosr-bar no-print';
    var tabs = '';
    for (var i = 0; i < S.total; i++) {
      tabs += '<button type="button" data-sosr="page" data-i="' + i + '" class="' + (i === S.page ? 'on' : '') + '">' +
        esc((cfg.labels || [])[i] || ('第 ' + (i + 1) + ' 页')) + '</button>';
    }
    bar.innerHTML = '<span class="sosr-name">' + esc(cfg.title || '打印清单') + '</span>' +
      '<span class="sosr-hint">屏幕通读 · 点行标已读 · ← → 换页</span>' +
      '<span class="sosr-tabs">' + tabs + '</span>' +
      '<span class="sosr-actions">' +
      '<button type="button" data-sosr="size" data-d="-1" title="缩小">A−</button>' +
      '<span class="sosr-sizeval">' + Math.round(S.size * 100) + '%</span>' +
      '<button type="button" data-sosr="size" data-d="1" title="放大">A+</button>' +
      '<button type="button" data-sosr="reset">清空已读</button>' +
      '<button type="button" data-sosr="print">打印 / 存 PDF</button>' +
      (cfg.close ? '<button type="button" data-sosr="close">收起</button>' : '') +
      '<span class="sosr-prog" data-sosr-prog></span></span>';
    box.insertBefore(bar, box.firstChild);
  }
  function enhance(){
    var box = document.getElementById(S.cfg.box);
    if (!box) return;
    var pages = box.querySelectorAll(S.cfg.page);
    if (!pages.length) {
      // 闪练/网默模式首次进入打印页前容器是空的：仍要挂观察器，等 renderPrint 填内容
      if (typeof MutationObserver !== 'undefined' && !box.__sosrObs) {
        var watch = new MutationObserver(function(){
          if (box.__sosrBusy) return;
          clearTimeout(box.__sosrT);
          box.__sosrT = setTimeout(enhance, 30);
        });
        box.__sosrObs = watch;
        watch.observe(box, { childList: true, subtree: true });
      }
      return;
    }
    var obs = box.__sosrObs;
    if (obs) obs.disconnect();
    box.__sosrBusy = true;
    S.total = pages.length;
    if (S.page >= S.total) S.page = 0;
    makeBar(box, S.cfg);
    for (var i = 0; i < pages.length; i++) {
      var pg = pages[i];
      pg.classList.add('sosr-page');
      pg.classList.toggle('sosr-hide', i !== S.page);
      pg.style.setProperty('--sosr-scale', S.size);
      var lines = linesIn(pg);
      for (var k = 0; k < lines.length; k++) {
        var ln = lines[k], id = S.cfg.key + ':' + i + ':' + k;
        ln.classList.add('sosr-line');
        ln.setAttribute('data-sosr-line', id);
        ln.setAttribute('tabindex', '0');
        ln.classList.toggle('read', !!S.store[id]);
      }
    }
    updateProgress(box);
    if (typeof MutationObserver !== 'undefined') {
      if (!obs) {
        obs = new MutationObserver(function(){
          if (box.__sosrBusy) return;
          clearTimeout(box.__sosrT);
          box.__sosrT = setTimeout(enhance, 30);
        });
        box.__sosrObs = obs;
      }
      obs.observe(box, { childList: true, subtree: true });
    }
    box.__sosrBusy = false;
  }
  function bind(box){
    box.addEventListener('click', function(e){
      var b = e.target.closest ? e.target.closest('[data-sosr]') : null;
      if (b) {
        var act = b.getAttribute('data-sosr');
        if (act === 'page') { setPage(box, Number(b.getAttribute('data-i'))); return; }
        if (act === 'size') {
          S.size = Math.max(0.85, Math.min(1.35, Math.round((S.size + Number(b.getAttribute('data-d')) * 0.1) * 100) / 100));
          var pages = box.querySelectorAll(S.cfg.page);
          for (var q = 0; q < pages.length; q++) pages[q].style.setProperty('--sosr-scale', S.size);
          var v = box.querySelector('.sosr-sizeval'); if (v) v.textContent = Math.round(S.size * 100) + '%';
          return;
        }
        if (act === 'reset') {
          S.store = {}; save();
          var ls = box.querySelectorAll('[data-sosr-line]');
          for (var r = 0; r < ls.length; r++) ls[r].classList.remove('read');
          updateProgress(box); return;
        }
        if (act === 'print') { window.print(); return; }
        if (act === 'close') { box.classList.remove('sosr-open'); return; }
      }
      var ln = e.target.closest ? e.target.closest('[data-sosr-line]') : null;
      if (ln) toggle(box, ln);
    });
    box.addEventListener('keydown', function(e){
      var ln = e.target.closest ? e.target.closest('[data-sosr-line]') : null;
      if (ln && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); toggle(box, ln); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var vis = box.querySelectorAll('[data-sosr-line]');
      var list = [];
      for (var i = 0; i < vis.length; i++) if (vis[i].offsetParent !== null) list.push(vis[i]);
      if (!list.length) return;
      var cur = list.indexOf(document.activeElement);
      var next = e.key === 'ArrowDown' ? Math.min(list.length - 1, cur + 1) : Math.max(0, cur - 1);
      list[next].focus();
      for (var c = 0; c < list.length; c++) list[c].classList.toggle('cur', c === next);
      e.preventDefault();
    });
    document.addEventListener('keydown', function(e){
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (!box.getClientRects().length) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      setPage(box, S.page + (e.key === 'ArrowRight' ? 1 : -1));
    });
  }
  S.init = function(cfg){
    S.cfg = cfg; S.store = load();
    var box = document.getElementById(cfg.box);
    if (!box) return;
    enhance(); bind(box);
    var open = cfg.openBtn && document.getElementById(cfg.openBtn);
    if (open) open.addEventListener('click', function(){
      box.classList.add('sosr-open');
      enhance();
      try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { window.scrollTo(0, 0); }
    });
  };
  window.SOSR = S;
})();
/* SOSR-JS:END */`;

const FILES = {
  '物理/周末急救包.html': {
    key: 'physics', box: 'printView', page: '.printpage', title: '物理 · 打印清单',
    labels: ['第 1 页 · 公式与认量', '第 2 页 · 易错 + 实验 + 模板']
  },
  '数学/周末急救包.html': {
    key: 'math', box: 'printView', page: '.printpage', title: '数学 · 打印清单',
    labels: ['第 1 页 · 公式与判据', '第 2 页 · 易错 + 模板'],
    openBtn: 'openPrintReader', close: true
  },
  '化学/化学急救包.html': {
    key: 'chem', box: 'printPages', page: '.pp-page', title: '化学 · 打印清单',
    labels: ['第 1 页 · 方程式默写', '第 2 页 · 判据速查']
  },
  '语文/月考急救包.html': {
    key: 'chinese', box: 'printView', page: '.printpage', title: '语文 · 打印清单',
    labels: ['第 1 页 · 默写与字词', '第 2 页 · 步骤、名著与作文']
  },
  '英语/英语急救包.html': {
    key: 'english', box: 'printView', page: '.printpage', title: '英语 · 打印清单',
    labels: ['第 1 页 · 填空与语法地图', '第 2 页 · 步骤与作文']
  }
};

function swap(html, begin, end, block, insertFn) {
  var a = html.indexOf(begin), b = html.indexOf(end, a);
  if (a >= 0 && b >= 0) return html.slice(0, a) + block + html.slice(b + end.length);
  return insertFn(html, block);
}
function beforeStyleClose(html, block) {
  var i = html.indexOf('</style>');
  if (i < 0) throw new Error('找不到 </style>');
  return html.slice(0, i) + block + '\n' + html.slice(i);
}
function beforeLastScriptClose(html, block) {
  var i = html.lastIndexOf('</script>');
  if (i < 0) throw new Error('找不到 </script>');
  return html.slice(0, i) + block + '\n' + html.slice(i);
}

let changed = 0;
for (const [rel, cfg] of Object.entries(FILES)) {
  const file = path.join(ROOT, rel);
  let html = fs.readFileSync(file, 'utf8');
  const before = html;
  html = swap(html, '/* SOSR-CSS:BEGIN', '/* SOSR-CSS:END */', CSS, beforeStyleClose);
  const initLine = 'SOSR.init(' + JSON.stringify(cfg) + ');';
  html = swap(html, '/* SOSR-JS:BEGIN', '/* SOSR-JS:END */', JS, beforeLastScriptClose);
  // init 调用必须放在标记块内部，重复运行才不会叠加
  html = html.replace(/^[ \t]*SOSR\.init\([^\n]*\);[ \t]*\r?\n?/gm, '');
  html = html.replace('/* SOSR-JS:END */', initLine + '\n/* SOSR-JS:END */');
  if (rel === '数学/周末急救包.html' && html.indexOf('id="openPrintReader"') < 0) {
    const btn = '<button class="btn btn-primary btn-mini" onclick="printSOS()">打印清单（2 页）</button>';
    if (html.indexOf(btn) < 0) throw new Error('数学急救包：找不到打印按钮插入点');
    html = html.replace(btn, btn + '\n        <button class="btn btn-mini" id="openPrintReader">屏幕通读 2 页</button>');
  }
  if (html !== before) {
    fs.writeFileSync(file, html, 'utf8');
    changed++;
    console.log('✓ ' + rel);
  } else {
    console.log('= ' + rel + '（已是最新）');
  }
}
console.log('完成：' + changed + ' 份更新');
