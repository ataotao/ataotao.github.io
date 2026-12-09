// 构建缝验收：专项单元（u5b/u6b 这种数字+小写后缀）要能被发现，且不能改动期中卷的任何统计。
// 用法：node check-build.mjs
// 全程在临时副本里构建，不碰仓库里的 data/bundle.js 与单文件产物（ADR-0003）。
import { mkdtempSync, mkdirSync, copyFileSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const root = mkdtempSync(join(tmpdir(), "eng-build-check-"));
const tool = join(root, "tools", "练习工具");
const data = join(tool, "data");
mkdirSync(data, { recursive: true });
for (const f of ["build.mjs", "check-grading.mjs", "unit-files.mjs", "index.html"]) copyFileSync(join(here, f), join(tool, f));
// build 会从 工具/trainer/review.js 拷内核（ADR-0010）：临时副本里要有同一个相对位置
const trainer = join(root, "工具", "trainer");
mkdirSync(trainer, { recursive: true });
copyFileSync(join(here, "..", "..", "工具", "trainer", "review.js"), join(trainer, "review.js"));
// 基线里剔除专项卷：本测试要验证「从零加空单元」，不能受仓库里已录入的 u5b/u6b 影响
for (const f of readdirSync(join(here, "data"))) {
  if (f.endsWith(".json") && f !== "bundle.js" && !/^u\d+[a-z]+\./.test(f)) {
    copyFileSync(join(here, "data", f), join(data, f));
  }
}

const run = (script) => {
  const r = spawnSync(process.execPath, [script], { cwd: tool, encoding: "utf8" });
  if (r.error) throw r.error;
  return { code: r.status ?? 1, out: (r.stdout || "") + (r.stderr || "") };
};
const fail = [];
const check = (name, cond, detail = "") => {
  if (cond) console.log(`✓ ${name}`);
  else {
    console.error(`✗ ${name}${detail ? "\n    " + detail : ""}`);
    fail.push(name);
  }
};
const summary = (out) => {
  const m = /✓ (\d+) 个单元 · (\d+) 题 · 选择 (\d+) · 填空 (\d+)（按空 (\d+)）/.exec(out);
  return m ? m.slice(1).map(Number) : null;
};
const perUnit = (out) => out.split("\n").filter((l) => /^  U[\dA-Z]+:/.test(l));

try {
  const base = run(join(tool, "build.mjs"));
  const baseSum = summary(base.out);
  check("基线构建成功", base.code === 0 && !!baseSum, base.out.slice(-600));
  const baseUnits = perUnit(base.out);

  // 两份空专项单元，显式声明无原卷扫描图
  for (const unit of ["U5B", "U6B"]) {
    const stem = unit.toLowerCase();
    // 占位阶段只有题目文件：空 items 不要求 key / explain 齐备
    writeFileSync(join(data, `${stem}.json`), JSON.stringify({ unit, title: `九上 ${unit} 专项`, scan: null, items: [] }, null, 2));
  }

  const next = run(join(tool, "build.mjs"));
  const nextSum = summary(next.out);
  check("带后缀的专项单元被发现", !!nextSum && nextSum[0] === (baseSum?.[0] ?? 0) + 2, next.out.slice(-600));
  check("期中卷题量/选择/填空/按空数不变", !!nextSum && JSON.stringify(nextSum.slice(1)) === JSON.stringify(baseSum?.slice(1)), `base=${baseSum} next=${nextSum}`);
  const nextUnits = perUnit(next.out);
  check("U5B / U6B 出现在构建汇总", nextUnits.some((l) => l.includes("U5B: 0 题")) && nextUnits.some((l) => l.includes("U6B: 0 题")), nextUnits.join("\n"));
  check("原有六个单元逐行汇总不变", JSON.stringify(nextUnits.filter((l) => !/U5B|U6B/.test(l))) === JSON.stringify(baseUnits), `base=${baseUnits.join(" | ")}\nnext=${nextUnits.join(" | ")}`);

  const bundleText = readFileSync(join(data, "bundle.js"), "utf8");
  const bm = /window\.QUIZ_DATA = ([\s\S]*?);\n/.exec(bundleText);
  let quiz = null;
  try {
    quiz = bm ? JSON.parse(bm[1]) : null;
  } catch (e) {
    check("bundle 可解析", false, String(e));
  }
  const added = (quiz?.units || []).filter((u) => u.unit === "U5B" || u.unit === "U6B");
  check("bundle 中含两个空专项单元", added.length === 2, `实际 ${added.map((u) => u.unit).join(",")}`);
  check("专项单元不落默认扫描图路径", added.length === 2 && added.every((u) => u.scan === null) && !/九上_U5B\.jpg|九上_U6B\.jpg/.test(bundleText), bundleText.match(/九上_U\d+B\.jpg/g)?.join(",") || "");
  const standaloneText = readFileSync(join(tool, "..", "九上英语过关练习.html"), "utf8");
  check("单文件产物同样无默认图路径", !/九上_U5B\.jpg|九上_U6B\.jpg/.test(standaloneText), standaloneText.match(/九上_U\d+B\.jpg/g)?.join(",") || "");

  const grading = run(join(tool, "check-grading.mjs"));
  check("check-grading 接受专项单元", grading.code === 0 && grading.out.includes("══ U5B ══") && grading.out.includes("══ U6B ══") && !/缺答案|fields=/.test(grading.out), grading.out.slice(-900));
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (fail.length) {
  console.error(`\n✗ ${fail.length} 项未通过：${fail.join("、")}`);
  process.exitCode = 1;
} else {
  console.log("\n✓ 构建缝全部通过");
}
