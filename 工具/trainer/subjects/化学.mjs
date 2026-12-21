/* 化学闪练卡 · 科目配置（对象字面量）
 * 段二首个迁移对象。改出题 / 判分请改 化学/源/flash.core.js，改壳 / 文案请改这里或 kernel.js。
 *
 * SUBJECT 契约（对应任务卡「科目配置形如 …」）：
 *   key          localStorage 记录键（绝不可改，改一个 = 记录清零）
 *   brand        主题色（外壳 :root 变量）
 *   MODULES/gen/judge/wrongKey —— 出题四件套，位于 coreFile 暴露的全局里，
 *                这里用 coreGlobal + contract 字段登记，build.mjs 原样内联 core，不重写。
 *   plan         错题回炉间隔天数
 *   texts        所有科目文案（含 {plan} / {units} / {kinds} 占位符）
 */
const plan = [1, 3, 7, 14];
const views = [{ k: 'today', n: '首页' }, { k: 'wrong', n: '错题回炉' }, { k: 'report', n: '训练报告' }];
/* 今日任务题单（2026-12-08）：三槽配比，全部复用已有维度——
   base 4 = 2 没练过 + 2 练过但最久没练；set 2 = basic 1 + advanced 1（固定各一）；
   wrong 2 = 到期错题，不足用旧题型候补（空历史首日再用新题型补满 8 题）。
   n = 题量，name = 卡片上的槽名（内核只认这两个字段）；scopeByProgress 留退路，默认关（见本卡四·4）。 */
const daily = {
  slots: [
    { id: 'base', n: 4, name: '基础巩固' },
    { id: 'set', n: 2, name: '专项复盘' },
    { id: 'wrong', n: 2, name: '错题回炉' }
  ],
  scopeByProgress: false
};
const texts = {
  scopePill: '全 {units} 单元 · {kinds} 类考点',
  intro: '每题随机生成，选择点选即判、数值 / 符号填空输入后提交；答案解析讲清考点与难点。答错自动进错题库，按 {plan} 天回炉。',
  unitTitle: '按单元练（人教版初三全考点）',
  allScope: '全考点',
  inputPlaceholder: '输入答案',
  summaryGood: '不错！错的题已进错题库，按 {plan} 天再练一遍就稳了。',
  summaryLow: '别急，错题已收进错题库。点「错题回炉」优先清到期题，配合每题的考点难点解析效果最好。',
  dueUnit: '天后复习',
  wrongTimes: '错',
  wrongIntro: '答错的题自动进本，按 {plan} 天档位回炉；到期后连续 2 次答对才算掌握（看提示/秒答不算）。',
  downloadName: '化学闪练卡记录.json',
  resetConfirm: '确定清空所有做题记录和错题库？此操作不可撤销。',
  taskIntro: '每天一套 8 题，同一天点开是同一套，换天换新：2 题没练过的新题型 + 2 题最久没练的旧题型，别老在同一批题里打转。',
  taskRule: '① 一天一套：题由日期种子生成，同一天刷新不变；② 新旧各半：基础巩固 4 题里 2 题没练过、2 题练过但最久没练；③ 固定配比：基础巩固 4 + 专项复盘 2（从全部复盘卡中按日期轮换抽 2 套，每套随机 1 个题型）+ 到期错题 2（不够用旧题型补）；④ 不会的题跳过，自动补一道、题量不缩水，跳过不算对也不算错，跳过的题型 3 天内不再优先排。'
};
/* 复盘专项卡（2026-12）：把思维脚手架两份卷子的题型直接搬进闪练卡。
   basic = 期中卷 / 第14周周练里的基础单点题；advanced = 两卷失分集中的综合题。
   格式必须是 "单元id/题型id"，内核 nextQuestion 按此解析出题队列。 */
const quickSets = [
  {
    id: 'basic', icon: '📗', name: '基础题复盘',
    desc: '两份卷子的基础单点：化学史、物质分类、劳动中的化学、安全常识、原子结构、微观解释。',
    kinds: [
      'intro/history', 'intro/classify', 'intro/labor',
      'air/safety', 'struct/atomfig', 'water/microexplain'
    ]
  },
  {
    id: 'advanced', icon: '📘', name: '进阶题复盘',
    desc: '两份卷子的失分重灾区：微观反应图、实验方案评价、四图实验、扩散与白烟、控制变量、CO₂ 综合、电解探究、变质探究。',
    kinds: [
      'eq/reactionmicro', 'ab/plan', 'intro/experfig', 'air/diffusion',
      'eq/table', 'carbon/co2setup', 'water/electrodesign', 'life/deterioration'
    ]
  },
  {
    id: 'exam12', icon: '🩺', name: '12月月考补漏',
    desc: '12 月月考失分题型（18.5/60）：方程式默写、流程图、控制变量表、压强/热重曲线、检验方案、离子电子数、颜色分类、操作名称。',
    kinds: [
      'eq/eqwrite', 'carbon/flowchart', 'eq/tablerange', 'eq/multicurve',
      'fuel/pressurecurve', 'metal/tgacurve', 'metal/inspectdesign',
      'struct/ioncount', 'intro/colorclass', 'intro/opname',
      'water/microexplain', 'fuel/combustion', 'intro/labor'
    ]
  },
  {
    id: 'compre', icon: '🧩', name: '综合填空训练',
    desc: '照着三份真实卷非选择题 13–17 做的多空综合题：元素与化学式 / 水与微观 / 气体制取与性质 / 燃烧与能量 / 冶炼与探究。',
    kinds: ['eq/compre1', 'water/compre2', 'carbon/compre3', 'fuel/compre4', 'metal/compre5']
  }
];
const key = 'chemflash_v1';
const sessionSuffix = '_sess';
const coreGlobal = 'CH';
const inputPrefix = 'chemIn';
const globalHook = '__chemflash';

const SUBJECT = {
  key, sessionSuffix,
  global: globalHook,
  coreGlobal,
  inputPrefix,
  coreFile: '化学/源/flash.core.js',
  outFile: '化学/化学闪练卡.html',

  brand: { main: '#0e7490', hover: '#0b6479', soft: '#e4f2f6' },

  // 出题四件套登记（真身在 coreFile 内；build.mjs 仅把 MODULES/gen/judge 写进构建日志，其余供人阅读）
  contract: {
    MODULES: 'CH.modules',      // 11 单元注册表（2024 新版教材）
    gen: 'CH.gen',              // 出题
    judge: 'CH.judge',          // 判分
    wrongKey: 'wrongKey()',     // 错题去重键（内核内，引用 CH.normChem）
    norm: 'CH.normChem'
  },

  plan, views, texts, quickSets, daily,

  head: {
    icon: '⚗', name: '化学闪练卡', title: '化学闪练卡 · 人教版初三全考点',
    ver: '人教版初三 · 全考点', note: '随机出题 · 答案解析讲考点难点 · 反复练',
    link: { href: '化学每日五写.html', text: '每日五写（手写）↗' }
  },

  // 错题去重键表达式（在内核 UI 作用域内求值，CH 为 core 全局别名）
  wrongKeyExpr: 'CH.normChem(q.mod + "." + q.kind + "|" + q.prompt).slice(0, 90)',

  // 注入 UI 的运行时配置（从上面单一来源派生，避免两处漂移）
  ui_cfg: { key, sessionSuffix, coreGlobal, inputPrefix, global: globalHook, plan, views, texts, quickSets, daily }
};

export default SUBJECT;
