// 增强英语专项训练：把批次数据合并成卡池，注入弱项配置/锦囊/共享回炉内核，
// 产出 data/bundle.js 与单文件版「英语/增强英语专项训练.html」。
// 用法：node 英语/增强英语专项/build.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "data");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
const problems = [];

const indexPath = join(dataDir, "batches", "index.json");
if (!existsSync(indexPath)) {
  console.error("! 缺少 data/batches/index.json；先运行 data/prepare.mjs");
  process.exit(1);
}
const index = readJson(indexPath);
const cards = [];
const batchMeta = [];
const seen = new Set();

for (const b of index.batches) {
  const rel = b.file || `batches/${b.id}.json`;
  const file = join(dataDir, rel);
  if (!existsSync(file)) { problems.push(`批次 ${b.id} 缺文件 ${b.file}`); continue; }
  const batch = readJson(file);
  const list = batch.cards || [];
  for (const c of list) {
    if (seen.has(c.id)) problems.push(`重复卡片 id: ${c.id}`);
    seen.add(c.id);
    if (!String(c.answer || "").trim()) problems.push(`${c.id} 缺答案`);
    for (const f of ["topic", "point", "why", "trap"]) {
      if (!String(c.explain?.[f] || "").trim()) problems.push(`${c.id} 解析缺 ${f}`);
    }
    cards.push(c);
  }
  batchMeta.push({ id: batch.id, label: batch.label, date: batch.date, count: list.length });
}

const weak = readJson(join(dataDir, "weak-points.json"));
const notes = readJson(join(dataDir, "notes.json"));
const reviewSrc = readFileSync(join(here, "..", "..", "工具", "trainer", "review.js"), "utf8").trim();
// 云同步：合并 / 编排 / 网络适配三份与闪练卡同源（ADR-0007），去 import/export 后内联，
// 行为与四科闪练卡完全一致 —— 改同步逻辑只改 工具/trainer/ 那一处。
const trainerSrc = (f) => readFileSync(join(here, "..", "..", "工具", "trainer", f), "utf8");
const mergeSrc = trainerSrc("merge.mjs").replace(/^export\s+/gm, "");
const syncSrc = trainerSrc("sync.mjs").replace(/^import[^\n]*\n/gm, "").replace(/^export\s+/gm, "");
const syncAdapterSrc = trainerSrc("sync-adapter.mjs");
const SUBJECT = "增强英语";

// 不带时间戳：ADR-0003 要求同一源重建两次产物字节一致
const payload = {
  cards,
  batches: batchMeta,
  weak: weak.weights || {},
  weakNote: weak.note || "",
  weakSource: weak.source || "",
  notes: notes.notes || [],
};
const dataScript =
  `window.CARD_DATA = ${JSON.stringify(payload, null, 1)};\n` +
  `/* 共享错题回炉内核 工具/trainer/review.js（ADR-0010，逐字节内联） */\n` +
  reviewSrc + "\n" +
  `/* 事件并集合并 工具/trainer/merge.mjs（去 export；导入与云同步共用同一份，ADR-0007） */\n` +
  mergeSrc + "\n" +
  `window.__ltMerge = { pickIdent: pickIdent, recSig: recSig, mergeRecords: mergeRecords };\n` +
  `/* 云同步：编排 sync.mjs（去 import/export）+ 网络适配 sync-adapter.mjs；科目常量按科隔离快照目录 */\n` +
  `var LT_SUBJECT = ${JSON.stringify(SUBJECT)};\n` +
  syncSrc + "\n" +
  `window.__ltSync = { carrierSnapshot: carrierSnapshot, syncPlan: syncPlan, subjectFromId: subjectFromId };\n` +
  syncAdapterSrc + "\n";
writeFileSync(join(dataDir, "bundle.js"), dataScript, "utf8");

const htmlPath = join(here, "index.html");
const html = readFileSync(htmlPath, "utf8");
const marker = '<script src="data/bundle.js"></script>';
if (!html.includes(marker)) {
  console.error("! index.html 没有数据包占位脚本，未生成单文件版");
  process.exitCode = 1;
} else {
  const standalone = html.replace(marker, `<script>${dataScript}</script>`);
  writeFileSync(join(here, "..", "增强英语专项训练.html"), standalone, "utf8");
}

if (problems.length) {
  console.error("✗ 数据校验未通过：");
  problems.forEach((p) => console.error("  - " + p));
  process.exitCode = 1;
} else {
  const weakCards = cards.filter((c) => (c.tags || []).length).length;
  console.log(`✓ 数据校验通过：${batchMeta.length} 批 · ${cards.length} 卡 · 四段式解析 ${cards.length}/${cards.length} · 弱项标签 ${weakCards} · 锦囊 ${(notes.notes || []).length}`);
}
console.log("→ data/bundle.js");
console.log("→ ../增强英语专项训练.html（单文件，可双击打开）");
