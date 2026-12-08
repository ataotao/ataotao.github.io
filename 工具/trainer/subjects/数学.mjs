/* 数学闪练卡 · 科目配置
 * 族：scaffold（函数式 h() UI，core 暴露 MT，含 dayPlan / 分数输入 / 题单快照）。
 * 三样真源原样内联，不改渲染引擎。改出题/判分 → 数学/源/train.core.js；
 * 改壳 → 本文件 title/brand/tabs；改 CSS / UI → 数学/源/train.css / train.ui.js。
 * 产物不手改，改完跑 node 工具/trainer/build.mjs 数学。
 */
const key = 'mathtrain_v1';
const coreGlobal = 'MT';
export default {
  key,
  family: 'scaffold',
  coreGlobal,
  global: '__mt',
  cssFile: '数学/源/train.css',
  coreFile: '数学/源/train.core.js',
  /* 构图工厂（C 档讲题用）：独立段 <script id="geo">，内联在 core 之后、ui 之前。
     不许塞 dataFiles —— data 段在 core 之前输出，MT.geo 会 ReferenceError。 */
  geoFile: '数学/源/train.geo.js',
  uiFile: '数学/源/train.ui.js',
  /* 原题裁切图（data URI）：构建合并外置成同目录 题库图片.js（ADR-0009 机制，多份 dataFiles），
     只给「小测错题」引用；week12 = 第 12 周（11.18）卷，week13 = 11.25 圆2 卷。
     缺文件时 core 退化成不画裁切图，页面仍能开。 */
  dataFiles: ['数学/源/week12-img.js', '数学/源/week13-img.js'],
  dataOutFile: '数学/题库图片.js',
  dataRef: '题库图片.js',
  outFile: '数学/数学闪练卡.html',
  /* 首屏遮罩：重型脚本解析前显示，构建器在 UI 脚本之后淡出移除；物理不配，产物零变化。 */
  loading: true,

  brand: { main: '#3b6fe0', hover: '#3260c8', soft: '#eaf0fe' },

  // 出题引擎 API 登记（真身在 coreFile；build.mjs 仅把 MODULES/gen/judge 写进构建日志，其余供人阅读）
  contract: {
    VERSION: 'MT.VERSION', MODULES: 'MT.modules', gen: 'MT.gen', judge: 'MT.judge',
    selfTest: 'MT.selfTest', planForDay: 'MT.planForDay', dailyQueue: 'MT.dailyQueue',
    wrongKey: '示意：q.id + 题目前60字'
  },

  plan: [1, 3, 7, 14],
  tabs: [
    { go: 'today', n: '今日' }, { go: 'drill', n: '基础快练' }, { go: 'write', n: '写解析式' },
    { go: 'entry', n: '大题前两步' }, { go: 'quiz', n: '小测错题' }, { go: 'report', n: '报告' },
    { href: '中考数学公式列表.html', n: '公式表', blank: true }
  ],
  head: {
    title: '数学闪练卡', brandName: '数学闪练卡', ver: 'v1',
    topNote: '基础快练 · 写解析式 · 大题前两步 · 小测错题',
    footer: '记录只存本机浏览器（localStorage）· 每周导出一次 · 离线可用（题库图片.js 与本页面放同一目录）'
  }
};
