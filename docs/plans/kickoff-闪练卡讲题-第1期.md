# 开工话术：数学闪练卡 · 交互式讲题（第 1 期）

把下面整段贴给实施 agent（Codex / OpenCode / 任意 harness），它不需要看这份文件以外的任何东西。

---

## 任务

在 `C:\learn\ataotao.github.io`（唯一真源仓库，产物不手改）实现「答错后交互式讲题」的第 1 期：**B1 底线 + bowarea 一个 C 样板**。

必读，按顺序：

1. `docs/plans/闪练卡交互式讲题-开发规范-2026-12-07.md`（**唯一判据**；附录 A 有 9 段要抄的文案）
2. `docs/demo/交互式讲题-BC对比.html`（同一道弓形面积题，B/C 两档，先自己走一遍，这就是验收标准的样子）
3. `数学/源/train.core.js`：`genBowArea`（约 2061 行）、`svgFor`（约 4094 行）、`gen`（约 3977 行，注意它会用注册 id 覆盖 `q.kind`）
4. `数学/源/train.ui.js`：`S`（约 103 行）、`renderPractice`（约 774 行）、`learnPanel`（约 747 行）、`submit`（约 1104 行）、`reviewAnswer`（约 1201 行）
5. `工具/trainer/build.mjs`（数据段/脚本段顺序）、`工具/trainer/selfcheck.mjs`（逐字节比对）

## 本轮范围（只做这些）

- `数学/源/train.core.js`：新增 `kindOf(mod, kind)` 与 `MT.teachOf(q)`；`genBowArea` 加 `fig.layers` 与 `teach:'C'`；按规范附录 A 把 9 个题型的一行 `explain` 拆成两行
- `数学/源/train.ui.js`：`S.walk` 状态 + `renderWalk()`（判断步 / 阅读步两种）+ `walking` + 走完回写 `DB.recs` + 报告页「讲题效果」
- `数学/源/train.geo.js`（新增）+ `数学/源/train.css`（`.rail`）+ `工具/trainer/subjects/数学.mjs`、`工具/trainer/build.mjs`、`工具/trainer/selfcheck.mjs`（`<script id="geo">` 段：core 之后、ui 之前）
- `数学/题库工具/check-figs.mjs`（新增）、`数学/题库工具/smoke-ui.mjs`（断言扩围 + 新增 5 条）

**不做**：第 2–6 期（其他题型、`check-teach`、`deploy.yml`、quiz/entry 整题讲题、例题改造）。一句「顺手做了」都不行。

## 允许改的文件（白名单，其它一律不动）

```
数学/源/train.core.js        数学/源/train.ui.js         数学/源/train.geo.js（新增）
数学/源/train.css            工具/trainer/subjects/数学.mjs
工具/trainer/build.mjs       工具/trainer/selfcheck.mjs
数学/题库工具/check-figs.mjs（新增）  数学/题库工具/smoke-ui.mjs
```

**明令禁止**：改 `数学/数学闪练卡.html` 等产物；改 `工具/trainer/review.js`、`merge.mjs`；改 `POOLS`/`SKELS` 表里的任何数字；改其他科目的任何文件；改判分逻辑。

## 硬规则（错一条就得返工）

1. **提交顺序一行不动**：`S.fix → S.answered → DB.recs.push → snapAdd → reviewAnswer → save → render` 照旧，讲题放在这之后。**不许**在 `res.ok === false` 处提前 return（会跳过错题入库）。
2. 走完或点跳过时**回写最后一条**：`last.hint = true; last.walk = 1; last.walkStep = S.walk.i + 1; last.walkTotal = S.walk.steps.length; save();`（照 `fixed = true` 的写法）。
3. `fig` 里**只放固定顺序**：`layers[i].svg/ask/hint/opts[{t,ok,why}]`。选项打散在 `renderWalk()` 渲染时做（用 UI 的 `shuffle(a)`）。**任何随机/排列进 `fig` 都算错**——`sigOf` 会哈希整份 `fig`（`train.core.js:3928`），POOLS 会按排列膨胀。
4. 图层映射：`steps = layers.slice(1)`，第 i 步传 `svgFor({ fig: q.fig, step: i + 1 })`。`svgFor` 现行调用是 `MT.svgFor({ fig: figP })`，别改成 `svgFor(q)`。
5. `walking = !!(S.walk && !S.walk.done)`，只给**读** `S.answered` 的分支加 `&& !walking`（`782/816/820/839/844/850/856/873/874/876/955/1105/1498`）；`:669/:683/:731` 的赋值与 `:1139` **不许动**；三处复位（`nextQuestion` / `startExample` / 从例题返回）同时 `S.walk = null`。
6. 讲题期间不渲染 `fb` / `learnPanel` / 订正区 / 「下一题」。
7. `bowarea` 的 `fig` **不写 `need`**（题干已写全，图只在讲题里出现）；走完后的 `fb` 不再重复画「图象验证」。
8. 工厂返回 `{ w, h, layers[], probe }`，`probe` 只放数（点坐标、半径、标注串）；工厂不许返回 `need`，不许加 `kind` 开关。
9. `train.geo.js` **不许塞 `dataFiles`**（data 段在 core 之前，`MT.geo` 会 ReferenceError）；同时把 `build.mjs` 的脚本节点唯一性自检（`nCore/nReview/nMerge/nSync/nUi` 那段）加上 `geo`，`selfcheck.mjs` 做 geo 段的逐字节比对 + vm 里一起执行。
10. 阅读步没有 `opts`，只有 `say`，按钮「懂了，下一段」；B1 的步骤形状就是 `{ say }`，UI 必须能吃。

## 验收（按顺序跑，每条都要贴真实输出）

```bash
node 工具/trainer/build.mjs 数学
node 数学/题库工具/check-training.mjs pools
node 数学/题库工具/check-training.mjs
node 数学/题库工具/smoke-ui.mjs
node 工具/trainer/selfcheck.mjs 数学
node 数学/题库工具/check-figs.mjs
node 工具/check-size.mjs --all
```

期望：

| # | 期望 |
| --- | --- |
| 1 | 产物更新，打印 ✓ |
| 2 | 退出码 0，`POOLS`/`SKELS` **一个数字都不变**。变了 = 有随机进了 `fig`，回去修代码，**不许回填表** |
| 3 | 退出码 0 |
| 4 | 0 失败；新增断言全绿：bowarea 答错首屏不含「正确答案」/不含 explain 第一行；走完 3 步才出现；记录 `walk=1 / walkStep=3 / walkTotal=3`；`drill.eqdef` 答错进 B1（出现「懂了，下一段」）；讲题期间 `document.getElementById('fx0')` 为空 |
| 5 | 产物 = 源逐字节（含 geo 段） |
| 6 | 对每个 `teach:'C'` 的题型（本期只有 bowarea）扫 200 seed：`probe` 自洽（点距 = 半径，误差 ≤ 1e-6）、标注串逐字等于参数、元素在 viewBox 内留 4 px。**不做像素容差** |
| 7 | 退出码 0，总量 ≈ 74.64 MB + 几十 KB |

基线现在是全绿的（三条：`check-training` 26400 题、`pools`、`smoke-ui` 全通过），红了你先停下来查，别在红的基线上继续改。

## 不确定就停（优先级高于其它一切）

遇到下列任一情况，**停下来问，不许自己发明**：

- 文档没覆盖的字段/状态/边界；现成代码与文档冲突（文档里给了行号，先核对行号指向的东西还在不在）
- `pools` 表漂移、需要改 `POOLS`/`SKELS`、需要改白名单外的文件
- 工厂签名画不出要的效果（那说明该单独写，不是给它加开关）
- 任何「先这样，回头再说」

回报格式（固定）：

```
【待裁决 N】问题 / 触发点（file:line 或报错原文）/ 影响（卡哪条验收）/ 备选 A B / 我的建议
```

允许自决的只有不影响契约的实现细节：命名、内部函数拆分、CSS 写法、`probe` 的字段名。

## 交付

1. 改完按上面 7 条验收跑一遍，把**每条命令的真实输出**贴出来（不是「已通过」）
2. 说明：改了哪些文件、`walk` 的两种步各出现在哪、`probe` 的字段形状
3. 有偏差的逐条列（对照本话术的硬规则），没有就写「无偏差」
4. 不许提交 git，不许改产物手写，等我看过再定
