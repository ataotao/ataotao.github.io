---
name: 闪练卡题型更新
description: 补考点 / 加题型 / 扩池 / 录小测或周练错题到数学、物理、化学、英语单词闪练卡及化学方程式专项时使用。
---

# 闪练卡题型更新

四科闪练卡（含化学方程式专项）都是**构建产物**：只改真源 → 重建 → 按科跑验收 → 复审汇报。本 skill 是流程骨架；契约细节走指针，不在此复述。与 `AGENTS.md` 冲突时以 `AGENTS.md` 为准。

## 1. 判族与真源

权威在 `工具/trainer/subjects/` 目录下各科 `.mjs`；下表是跨文件速查，动手前以配置为准。

| 科目 | 族 | 出题/判分真源 | 产物 | 记录键（不可改） |
| --- | --- | --- | --- | --- |
| 化学 | `flash` | `化学/源/flash.core.js` | `化学/化学闪练卡.html` | `chemflash_v1` |
| 化学专项 | `flash` | `化学/源/focus.core.js` | `化学/化学方程式专项.html` | `chemfocus_v1` |
| 数学 | `scaffold` | `数学/源/train.core.js` + `train.ui.js` + `train.css` + `train.geo.js`（构图工厂，独立段） | `数学/数学闪练卡.html` | `mathtrain_v1` |
| 物理 | `scaffold` | `物理/源/train.core.js` + `train.ui.js` + `train.css` | `物理/物理闪练卡.html` | `physTrain_v1` |
| 英语单词 | `scaffold` | `英语/源/train.core.js` + `train.ui.js` + `train.css`；词库 `英语/源/train.data.js` | `英语/英语单词闪练卡.html` + `英语/词库.js` | `enwordflash_v1` |

- 改出题/判分 → 改 core；scaffold 族改 CSS/UI → 改各科 `train.css` / `train.ui.js`；flash 族的 CSS/UI 在 `工具/trainer/kernel.js`（`shell()` 出样式与骨架、`uiScript()` 出交互）；改壳/文案 → 改科目配置。产物一律重建，**不手改**（ADR-0003）。
- **题型 id 也是键，改名等于换键**：五科错题键都从 `mod.kind` 派生（scaffold 族走 `q.id`、flash 族走 `q.mod + "." + q.kind`），改 `kind` / `mod` 的 id 之后老错题永不命中，报告页「曾经错过的题」也对不上。必须改名就留别名，照 `化学/源/flash.core.js` 的 `MOD_ALIAS = { salt: 'ab' }`。
- 英语词库：`node 英语/题库工具/extract-vocab.mjs` 从 `apps/english` 词库 + `英语/源/textbook.js` 课文原句重建 `train.data.js`，再 `node 工具/trainer/build.mjs 英语单词`；词库外置为 `英语/词库.js`，与页面同目录（ADR-0009）。
- 物理 nav 故意不进 `PT.modules`，`check-training`（含 `pools`）不覆盖；改 nav 必须额外跑 `node 物理/题库工具/check-nav.mjs`。
- 化学专项有独立自检 `化学/题库工具/check-focus.mjs`，**不能照抄化学的 `check-flash`**（后者硬编码读化学闪练卡）。

**完成判据**：能写出本次改哪几个真源、生成哪个产物、记录键与题型 id 保持原值——三行写进任务卡「二、范围」。

## 2. 开工前审阅

预计 30 分钟以上的改动，先写任务卡 `docs/plans/<功能>-<日期>.md`（模板见 `docs/plans/_任务卡模板.md`），对话里只放路径；30 分钟内的改动说清三件事：改哪、不改哪、怎么验。

动笔前依次确认：

1. **先查重**：枚举该科现有题型——化学 `CH.modules` 与 `CH.allKinds`、数学 `MT.modules[].kinds`、物理 `PT.modules`、英语 `EW.modules` 与 `EW.KINDS`（e2c / c2e / p2c）——确认要补的考点确实未覆盖。注册表一律小写 `modules`，只有 `KINDS` / `allKinds` 是大写。数学圆板块有数量快照（`smoke-ui.mjs` 的 `circleTotal` 断言），增删题型要同步改断言，否则冒烟必红。
2. **题型契约**：化学 / 数学 / 物理 的生成器返回 `{id, kind, title, prompt, fields[], tip, explain[], kp[]}`；化学专项的 `mk()` 不带 `id`，由 `gen()` 补 `mod` / `kind` / `kindName` / `modName`；英语单词走 `buildQ`，用 `mod` / `kindName` 顶 `kind` / `title`、无 `explain`，另带 `answerText` / `word` / `ex` / `ts`。改题后 `POOLS` / `SKELS` 实测回填，覆盖率分母按**情境**算、不按题干数——**这两张表只有化学 / 化学专项 / 数学 / 物理有，英语单词没有**。
3. **三条强制规范**：涉答错 → 复习 → 掌握，走 `工具/trainer/review.js`（`docs/规范/错题回炉统一规范.md`）；新题带 `fig` 先判题设图/验证图（`docs/规范/题图显示规范.md`，物理用 `figBefore`）；**讲题档位**（仅数学）——新题型在注册表里声明 `teach`（`'C'` / `'B'` / 不写）。判 C 走 `docs/plans/闪练卡交互式讲题-开发规范-2026-12-07.md` 第三节三条规则；判 C 优先用构图工厂（`数学/源/train.geo.js` 的 `MT.geo.*`）生成 `fig.layers`，工厂签名画不出的（如 `chordfac` `diam45` `circnum`）单独写，**不许给工厂加 `kind` 开关**。不写就接受 B1 兜底（不是错）。改完跑 `node 数学/题库工具/check-teach.mjs`，覆盖表不能比上次少（它恒 `exit 0`，只把缺口贴在日志里）。

**完成判据**：任务卡列出确切命令与期望输出；查重贴出该科现有题型 id 清单并写明缺口；记录键与题型 id 均未改（或已留别名）；题图判定写明是题设图还是验证图、落在哪个字段。

## 3. 改源 → 重建 → 验收

1. 改真源（第 1 节表格）。
2. `node 工具/trainer/build.mjs <科目名>` 重建。科目名取 `化学` / `化学专项` / `数学` / `物理` / `英语单词`；`all` 只含化学/物理/数学，不含英语单词与专项。
3. 按科目跑验收（仓库根执行，按序，期望输出见任务卡「验收」节）：

| 科目 | 验收命令 |
| --- | --- |
| 数学 | `node 数学/题库工具/check-training.mjs pools` → `node 数学/题库工具/check-training.mjs` → `node 数学/题库工具/smoke-ui.mjs` → `node 工具/trainer/selfcheck.mjs 数学` → `node 工具/parity.mjs` →（改了讲题档位/`fig.layers`/`walk` 时加 `node 数学/题库工具/check-figs.mjs` 与 `node 数学/题库工具/check-teach.mjs`） |
| 物理 | `node 物理/题库工具/check-training.mjs pools` → `node 物理/题库工具/check-training.mjs` → `node 物理/题库工具/check-training.mjs --ui` → `node 工具/trainer/selfcheck.mjs 物理` →（改 nav 时加 `node 物理/题库工具/check-nav.mjs`）→ `node 工具/parity.mjs` |
| 化学 | `node 化学/题库工具/check-flash.mjs pools` → `node 化学/题库工具/check-flash.mjs` → `node 工具/trainer/selfcheck.mjs 化学` → `node 工具/parity.mjs` |
| 化学专项 | `node 化学/题库工具/check-focus.mjs pools` → `node 化学/题库工具/check-focus.mjs` → `node 工具/trainer/selfcheck.mjs 化学专项` → `node 工具/parity.mjs` |
| 英语单词 | `node 英语/题库工具/check-training.mjs` → `node 英语/题库工具/check-training.mjs --ui` → `node 工具/trainer/selfcheck.mjs 英语单词` → `node 工具/parity.mjs` →（有 Chrome 时）`node 英语/题库工具/qa.mjs` |

所有科目共通：提交前 `node 工具/check-size.mjs --all`（仓库体积预算）。

判据：`pools` 数学/物理报 `✓ 容量表与实测一致`，化学/专项报 `✓ 容量表一致：…`（英语无 `pools` 模式，词库没有容量表）；`parity` 报「一致」即可——它比内容不比字节（忽略换行符与 `generatedAt`），裸跑会连带校验全部目标，**只看本科那一行**。新增页面或外置数据文件时同步 `工具/assemble-site.sh` 的 `pub` 行（如 `英语/词库.js`），否则网页版 404。

**完成判据**：表中命令退出码 0，本科 parity 行一致；产物由构建生成而非手改。

## 4. 复审与汇报

完工后两轴分开再审一遍：**Standards** 查仓库约定（真源/产物分工、记录键与题型 id、回炉内核、题图判定、容量表按情境、产物不手改）；**Spec** 查任务卡目标（漏改考点、超范围改动）。

汇报只给结论 + 路径 + 行号，验收输出只贴末尾几行；写明没做的事与风险。

**完成判据**：Standards 六条逐条给出「通过」或「已修 + 重跑的命令」，Spec 对着任务卡「二、范围」逐项核完；没有未修项。
