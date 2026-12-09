// 专项卷数据验收：题量/大题分组/按空/提示字段/四段式解析/短文整篇卡结构。
// 用法：node check-special.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "data");
const load = (n) => JSON.parse(readFileSync(join(dir, n), "utf8").replace(/^\uFEFF/, ""));
const fail = [];
const check = (name, cond, detail = "") => {
  if (cond) console.log(`✓ ${name}`);
  else {
    console.error(`✗ ${name}${detail ? "\n    " + detail : ""}`);
    fail.push(name);
  }
};
const groups = (items) => {
  const out = {};
  for (const it of items) out[it.section] = (out[it.section] || 0) + 1;
  return out;
};
// hasFourParts：explain 四段齐全；key 的 why 也要有一句解析（SCHEMA 要求）
const hasFourParts = (e) => ["topic", "point", "why", "trap"].every((k) => String(e?.[k] || "").trim());

// ---- U5B：120 题，四个大题，全部单空 ----
{
  const d = load("u5b.json"), k = load("u5b.key.json"), ex = load("u5b.explain.json");
  const g = groups(d.items);
  check("U5B 题数 120", d.items.length === 120, `实际 ${d.items.length}`);
  check("U5B 大题分组 20/30/30/40", JSON.stringify(Object.values(g)) === JSON.stringify([20, 30, 30, 40]), JSON.stringify(g));
  check("U5B 全部填空且每题 1 空", d.items.every((i) => i.kind === "fill" && i.fields === 1));
  check("U5B 无选择题", d.items.every((i) => i.kind !== "mc"));
  const f = d.items.filter((i) => i.id.startsWith("f")), c = d.items.filter((i) => i.id.startsWith("c"));
  check("U5B 首字母 30 题保留首字母与中文提示", f.length === 30 && f.every((i) => /[A-Za-z]______/.test(i.stem) && i.cn));
  check("U5B 中文提示 40 题保留提示字段", c.length === 40 && c.every((i) => i.cn && !/\((?:[^)]*[一-鿿][^)]*)\)/.test(i.stem)));
  check("U5B 答案 120 条且非空", Object.keys(k.items).length === 120 && d.items.every((i) => String(k.items[i.id]?.answer || "").trim()));
  check("U5B key 每题有一句解析", d.items.every((i) => String(k.items[i.id]?.why || "").trim().length >= 8));
  check("U5B 解析 120 条四段齐全", Object.keys(ex.items).length === 120 && d.items.every((i) => hasFourParts(ex.items[i.id])));
  check("U5B 显式无原卷扫描图", d.scan === null);
}

// ---- U6B：卷面 100 题 + 短文 10 空（各成一张卡），合计 110 个 fill item ----
{
  const d = load("u6b.json"), k = load("u6b.key.json"), ex = load("u6b.explain.json");
  const g = groups(d.items);
  check("U6B 卷面 80+20 题 + 短文 10 空", JSON.stringify(Object.values(g)) === JSON.stringify([80, 20, 10]), JSON.stringify(g));
  check("U6B 全部填空且每题 1 空", d.items.every((i) => i.kind === "fill" && i.fields === 1));
  const passage = d.passages?.["短文语法填空"] || "";
  const slots = (passage.match(/\{\{\d+\}\}/g) || []).map((s) => Number(s.match(/\d+/)[0]));
  check("U6B 短文 passages 含 {{1}}–{{10}}", JSON.stringify(slots) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), slots.join(","));
  const blanks = d.items.filter((i) => i.section === "短文语法填空");
  check("U6B 短文 10 空按序号可定位", blanks.length === 10 && blanks.every((i) => slots.includes(i.no)));
  check("U6B 答案 110 条且非空", Object.keys(k.items).length === 110 && d.items.every((i) => String(k.items[i.id]?.answer || "").trim()));
  check("U6B key 每题有一句解析", d.items.every((i) => String(k.items[i.id]?.why || "").trim().length >= 8));
  check("U6B 解析 110 条四段齐全", Object.keys(ex.items).length === 110 && d.items.every((i) => hasFourParts(ex.items[i.id])));
  check("U6B 显式无原卷扫描图", d.scan === null);
}

// ---- 弱项标签：只含 ed/ing、连词、从句；冠词不进；口诀挂 U5B ----
{
  const u5 = load("u5b.json"), u6 = load("u6b.json");
  const all = [...u5.items, ...u6.items];
  // 弱项标签的唯一真源是 data/weak-tags.json（页面「弱项优先」也读它），这里不再另抄一份
  const weakTags = JSON.parse(readFileSync(join(dir, "weak-tags.json"), "utf8")).tags || [];
  const allowed = new Set(weakTags);
  const tagged = all.filter((i) => (i.tags || []).length);
  check("弱项标签只含 ed/ing、连词、从句", tagged.every((i) => i.tags.every((t) => allowed.has(t))), JSON.stringify([...new Set(tagged.flatMap((i) => i.tags || []))]));
  check("弱项表已注入数据包", (() => {
    const m = /window\.PRACTICE_WEAK = (\[[^\]]*\]);/.exec(readFileSync(join(dir, "bundle.js"), "utf8"));
    return !!m && m[1] === JSON.stringify(weakTags);
  })(), weakTags.join(","));
  check("U5B/U6B 都有 ed/ing 弱项题", ["u5b", "u6b"].every((u) => all.filter((i) => (i.tags || []).includes("eding")).length > 0));
  check("U6B 有连词/从句弱项题", u6.items.some((i) => (i.tags || []).includes("conj")));
  // 冠词题：a96 "In general" 与 b91-100 的介词冠词题，不能进弱项
  const articleIds = new Set(["b96", "g2"]);
  check("冠词/介词题不进弱项标签", [...articleIds].every((id) => !(all.find((i) => i.id === id)?.tags || []).length));
  check("辨析口诀挂在 U5B 单元提示", /another[\s\S]*other[\s\S]*the others/.test(u5.note || ""));
  check("构建透传 tags 与口诀", (() => {
    const s = readFileSync(join(dir, "bundle.js"), "utf8");
    const m = /window\.QUIZ_DATA = ([\s\S]*?);\n/.exec(s);
    if (!m) return false;
    const d = JSON.parse(m[1]);
    const b = d.units.find((x) => x.unit === "U5B"), c = d.units.find((x) => x.unit === "U6B");
    return !!b && !!c && b.items.some((i) => (i.tags || []).length) && c.items.some((i) => (i.tags || []).length) && /another/.test(b.note || "");
  })());
}

// ---- 跨卷杂项：版权行不入库、id 唯一 ----
for (const u of ["u5b", "u6b"]) {
  const d = load(`${u}.json`);
  check(`${u.toUpperCase()} 无版权行混入`, !/学科网/.test(JSON.stringify(d)));
  const ids = d.items.map((i) => i.id);
  check(`${u.toUpperCase()} id 唯一`, new Set(ids).size === ids.length);
}

if (fail.length) {
  console.error(`\n✗ ${fail.length} 项未通过：${fail.join("、")}`);
  process.exitCode = 1;
} else {
  console.log("\n✓ 专项卷数据验收全部通过");
}
