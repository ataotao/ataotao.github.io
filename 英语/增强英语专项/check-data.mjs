// 数据自检（CI 用，纯 Node）：批次/卡片/解析/弱项配置/锦囊结构。
// 用法：node 英语/增强英语专项/check-data.mjs
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "data");
const read = (p) => JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
let fails = 0;
function check(name, cond, detail) {
  if (!cond) fails++;
  console.log(`${cond ? "  ✓" : "  ✗"} ${name}${cond ? "" : "   [" + (detail || "") + "]"}`);
}

const index = read(join(dataDir, "batches", "index.json"));
const weak = read(join(dataDir, "weak-points.json"));
const notes = read(join(dataDir, "notes.json"));
let all = [];
const ids = new Set();
let dup = 0;
for (const b of index.batches) {
  const batch = read(join(dataDir, b.file || `batches/${b.id}.json`));
  check(`批次 ${b.id} 有 label/date/cards`, !!(batch.label && batch.date && Array.isArray(batch.cards)));
  batch.cards.forEach((c) => {
    if (ids.has(c.id)) dup++;
    ids.add(c.id);
    all.push(c);
  });
}
check("无重复卡片 id", dup === 0, dup + " 重复");
// 期望量由 index 汇总得出：新增一批只改 index + 批次文件，本脚本无需改
var expected = index.batches.reduce(function(s, b){
  try { return s + (read(join(dataDir, b.file || `batches/${b.id}.json`)).cards || []).length; }
  catch (e) { return s; }
}, 0);
check("卡片总量与批次索引一致", all.length === expected && all.length > 0, all.length + " vs " + expected);
check("每题有答案", all.every((c) => String(c.answer || "").trim()), "");
check("解析四段齐全", all.every((c) => ["topic", "point", "why", "trap"].every((f) => String(c.explain?.[f] || "").trim())));
check("每题有来源批次信息", all.every((c) => c.source && c.source.unit), "");

const weakKeys = Object.keys(weak.weights || {});
check("弱项配置只含 eding/conj/clause", weakKeys.slice().sort().join(",") === "clause,conj,eding", weakKeys.join(","));
check("冠词不进弱项", !weakKeys.includes("article") && !weakKeys.includes("a_an_the"), "");
const weakCount = all.filter((c) => (c.tags || []).some((t) => weak.weights[t])).length;
check("有弱项标签的卡 > 0", weakCount > 0, String(weakCount));
check("锦囊按关键词匹配（another）", (notes.notes || []).some((n) => (n.match || []).includes("another")), "");

console.log(`\n${fails ? "✗" : "✓"} ${all.length} 卡 · 弱项 ${weakCount} · 锦囊 ${(notes.notes || []).length} · 失败 ${fails}`);
process.exit(fails ? 1 : 0);
