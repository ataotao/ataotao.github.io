// 把补习班每批资料整理成训练卡片数据源。
// 本脚本只在首次导入资料时跑一次；产物是同目录下的批次 JSON + weak-points.json + notes.json。
// 「每周加新批次」不要重跑本脚本（会覆盖 index）：直接放 batches/<日期>.json 并在 batches/index.json 追加一行即可。
// 来源卷不入库；这里生成的是核对后的题目/答案/解析。
// 用法：node 英语/增强英语专项/data/prepare.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const legacy = join(here, "..", "..", "练习工具", "data");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
const write = (rel, obj) => {
  const p = join(here, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(obj, null, 1) + "\n", "utf8");
  console.log("→", rel);
};

// 第一批：2026-12-08 第一次课，来自两份专项卷（U5 词汇变形 / U6 语法填空）。
// 保留 item 的 unit / section / no 作为「来源」字段，但训练时按考点标签跨批次交错。
const batchId = "20261208";
const sources = [
  { unit: "U5B", title: "U5 词汇变形专项" },
  { unit: "U6B", title: "U6 语法填空专项" },
];

const cards = [];
const passages = {};
for (const s of sources) {
  const low = s.unit.toLowerCase();
  const d = readJson(join(legacy, `${low}.json`));
  const k = readJson(join(legacy, `${low}.key.json`));
  const ex = readJson(join(legacy, `${low}.explain.json`));
  for (const [name, text] of Object.entries(d.passages || {})) {
    if (name === "短文语法填空") passages[name] = text;
  }
  for (const it of d.items) {
    const keyItem = k.items[it.id] || {};
    const exItem = ex.items[it.id] || {};
    cards.push({
      id: `${s.unit}-${it.id}`,
      source: { unit: s.unit, title: s.title, section: it.section, no: it.no },
      kind: it.kind,
      fields: it.fields || 1,
      stem: it.stem,
      cn: it.cn || null,
      answer: keyItem.answer || "",
      alt: keyItem.alt || [],
      tags: it.tags || [],
      passages: it.id.startsWith("g") ? passages : null,
      explain: {
        topic: exItem.topic || keyItem.topic || "",
        point: exItem.point || "",
        why: exItem.why || keyItem.why || "",
        trap: exItem.trap || "",
      },
    });
  }
}

write(`batches/${batchId}.json`, {
  id: batchId,
  label: "第一次课",
  date: "2026-12-08",
  sourceNote: "增强英语班第一节课；U5 词汇变形 120 题 + U6 语法填空卷面 100 题（短文 10 空逐空成卡）。",
  cards,
});

// 批次索引：新增一批只改这里，训练器自动合并。
const index = { batches: [{ id: batchId, label: "第一次课", date: "2026-12-08", file: `batches/${batchId}.json` }] };
write("batches/index.json", index);

// 老师反馈 → 弱项配置：命中标签的卡在今日任务里加权。
// 只取本学员栏：ed/ing 6/10、连词 9/13、从句未掌握；冠词是同班同学提醒项，不加权。
write("weak-points.json", {
  source: "老师第一次课反馈（2026-12-08）",
  updated: "2026-12-09",
  weights: { eding: 3, conj: 2, clause: 3 },
  note: "ed/ing 6/10、连词 9/13、从句未掌握 → 加权；冠词是同班同学提醒项，本学员不加权。下次反馈只改 weights。",
});

// 辨析口诀 → 考点锦囊：按关键词匹配题目，命中即在揭示后展开说明；也可在锦囊页独立翻阅。
write("notes.json", {
  notes: [
    {
      id: "another-other",
      title: "another / other / the other / others / the others",
      match: ["another", "other", "the other", "others", "the others"],
      body: [
        "another + 单数：另一个（三者及以上）",
        "other + 复数：其他的",
        "the other：两者里另一个；the other + 复数：剩下全部",
        "others = other + 名词复数",
        "the others = 剩下全部那些",
      ],
    },
  ],
});

console.log(`完成：${cards.length} 张卡，${Object.keys(passages).length} 篇短文`);
