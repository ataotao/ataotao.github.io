#!/usr/bin/env node
// 中考物理必背表 · 静态自检
//   node 物理/题库工具/check-formula-table.mjs
// 校验：单文件脚本语法 / 数据完整性 / 分组注册 / 高频与拓展标记 / 渲染 / 无存储 / 入口与白名单
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fail = (m) => { console.error('✗ ' + m); process.exit(1); };
const eq = (a, b, m) => { if (a !== b) fail(m + '：期望 ' + b + '，实际 ' + a); };

const html = read('物理/中考物理必背表.html');
if (/<script[^>]+src=|<link[^>]+href=/i.test(html)) fail('页面不应依赖外部脚本 / 样式（要能 file:// 离线打开）');
if (/localStorage|sessionStorage|indexedDB/.test(html)) fail('本页是纯速查表，不应写任何本地存储');
const script = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1];
if (!script) fail('必背表缺少 <script> 数据块');
try { new vm.Script(script); } catch (e) { fail('脚本语法错误：' + e.message); }

function grab(name, re) {
  const m = script.match(re);
  if (!m) fail('找不到 ' + name + ' 定义');
  return vm.runInNewContext('(' + m[1] + ')');
}
const GROUPS = grab('GROUPS', /var GROUPS=(\[[^\]]*\]);/);
const DATA = grab('DATA', /var DATA=(\[[\s\S]*?\n\]);/);

eq(GROUPS.length, 10, '分组数异常');
if (!Array.isArray(DATA) || DATA.length !== 146) fail('条目数异常：期望 146（68 公式 + 21 实验 + 40 重点 + 17 常量），实际 ' + (DATA && DATA.length));

const seen = new Set();
const byGroup = new Map();
let hot = 0, ext = 0, formulas = 0, experiments = 0, keys = 0, consts = 0;
DATA.forEach((d, i) => {
  if (!d.g || !d.id || !d.n || !d.tip) fail('第 ' + (i + 1) + ' 条字段缺失：' + JSON.stringify(d));
  if (GROUPS.indexOf(d.g) < 0) fail('第 ' + (i + 1) + ' 条使用了未注册分组：' + d.g);
  if (seen.has(d.id)) fail('编号重复：' + d.id);
  seen.add(d.id);
  byGroup.set(d.g, (byGroup.get(d.g) || 0) + 1);
  if (d.hot) { hot++; if (d.ext) fail('拓展条目不应标高频：' + d.id); }
  if (d.ext) ext++;
  if (d.id[0] === 'F') formulas++;
  else if (d.id[0] === 'E') experiments++;
  else if (d.id[0] === 'K') keys++;
  else if (d.id[0] === 'C') consts++;
  else fail('未知编号前缀：' + d.id);
});
eq(formulas, 68, '公式条数'); eq(experiments, 21, '必做实验条数');
eq(keys, 40, '重点条目数'); eq(consts, 17, '常量条数');
eq(byGroup.size, GROUPS.length, '有分组没有任何条目');
if (hot < 20 || hot >= DATA.length) fail('高频条目数异常：' + hot);
if (ext !== 3) fail('拓展条目应为 F30/F31/F61 三条，实际 ' + ext);
['F30','F31','F61'].forEach((id) => {
  const d = DATA.find((x) => x.id === id);
  if (!d || !d.ext) fail(id + ' 未标为拓展');
});

/* 用最小 DOM 桩跑一遍脚本，确认筛选、搜索、打印都能工作 */
const mkEl = () => ({
  value: '', textContent: '', innerHTML: '', className: '', children: [], onclick: null, attrs: {}, listeners: {},
  setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] || null; },
  addEventListener(ev, fn) { this.listeners[ev] = fn; }, appendChild(c) { this.children.push(c); }
});
const els = {};
const doc = { querySelector(s) { return els[s] || (els[s] = mkEl()); }, createElement() { return mkEl(); } };
let printed = false;
try {
  vm.runInNewContext(script, { document: doc, window: { print() { printed = true; } }, console, Set, Array, Object, String, Math, RegExp, JSON, Number });
} catch (e) { fail('运行异常：' + e.message); }
const countItems = () => (els['#list'].innerHTML.match(/class="item"/g) || []).length;
eq(countItems(), DATA.length, '首屏渲染条目数');
if (!/<sub>/.test(els['#list'].innerHTML) || !/<br>/.test(els['#list'].innerHTML)) fail('下标 / 换行排版未生效');
if (/\{[^{}]+\}/.test(els['#list'].innerHTML.replace(/<[^>]+>/g, ''))) fail('页面残留 {} 下标标记');
// 多行公式须左对齐：含 \n 的条目渲染出 class="fx multi"，单行不得误加
const multiCount = DATA.filter((d) => d.f && d.f.indexOf('\n') >= 0).length;
const renderedMulti = (els['#list'].innerHTML.match(/class="fx multi"/g) || []).length;
eq(renderedMulti, multiCount, '多行公式左对齐类未生效');
if (html.indexOf('.fx.multi{text-align:left') < 0) fail('缺少 .fx.multi 左对齐样式');

const chipEls = els['#chips'].children;
const groupBtn = chipEls.find((x) => x.getAttribute('data-kind') === 'group' && x.textContent === '力·压强·浮力');
if (!groupBtn) fail('缺少「力·压强·浮力」分组按钮');
groupBtn.onclick();
eq(countItems(), byGroup.get('力·压强·浮力'), '分组筛选结果数');
const hotBtn = chipEls.find((x) => x.getAttribute('data-kind') === 'hot');
if (!hotBtn) fail('缺少「只看高频」按钮');
hotBtn.onclick();
eq(countItems(), DATA.filter((d) => d.g === '力·压强·浮力' && d.hot).length, '分组+高频组合结果数');
hotBtn.onclick(); // 关高频
chipEls.find((x) => x.getAttribute('data-kind') === 'group' && x.textContent === '全部').onclick();
eq(countItems(), DATA.length, '恢复全部失败');
els['#q'].value = '欧姆';
els['#q'].listeners.input();
const searchRendered = els['#list'].innerHTML;
if (searchRendered.indexOf('欧姆') < 0) fail('搜索未生效');
if (countItems() >= DATA.length) fail('搜索没有筛掉无关条目');
// 搜索关键词命中数应与规则一致（当前分组已恢复为全部，仅按关键词筛）
const normCheck = (s) => String(s || '').toLowerCase().replace(/<[^>]*>/g, '').replace(/\s+/g, '');
const expected = DATA.filter((d) => normCheck(d.id + d.n + d.f + d.tip + (d.trap || '')).indexOf('欧姆') >= 0).length;
eq(countItems(), expected, '搜索结果数');
els['#q'].value = '';
els['#q'].listeners.input();
eq(countItems(), DATA.length, '清空搜索后未恢复');
if (typeof els['#print'].onclick !== 'function') fail('缺少打印按钮回调');
els['#print'].onclick();
if (!printed) fail('打印回调没有调用 window.print()');

/* 入口与发布 */
const start = read('开始.html');
if (start.indexOf('物理/中考物理必背表.html') < 0) fail('开始.html 缺少入口链接');
if (start.indexOf("phyformula: '物理'") < 0) fail('开始.html GROUP_OF 缺少物理组映射');
const pub = read('工具/assemble-site.sh');
if (pub.indexOf('pub 物理/中考物理必背表.html') < 0) fail('发布白名单缺少新页面');
if (pub.indexOf('pub 物理/公式总表.html') < 0) fail('发布白名单缺少 物理/公式总表.html（必背表顶栏链到它，漏了线上 404）');
if (read('物理/中考物理必背表.html').indexOf('href="公式总表.html"') < 0) fail('中考物理必背表顶栏缺少 公式总表 链接');
const docReadme = read('物理/使用说明.md');
if (docReadme.indexOf('中考物理必背表.html') < 0) fail('物理使用说明缺少入口说明');

console.log(`✓ 中考物理必背表自检通过：${DATA.length} 条 / ${GROUPS.length} 类 / 高频 ${hot} 条 / 拓展 ${ext} 条，入口与白名单齐全`);
