// 单元数据文件的发现与排序规则：build / check-grading 共用，避免两处规则漂移。
// 数字后缀字母用于专项卷（u5b / u6b），与期中卷同单元号但不同记录空间。
import { readdirSync } from "node:fs";

export function discoverUnitSlugs(dataDir) {
  return readdirSync(dataDir)
    .map((f) => /^u(\d+[a-z]*)\.json$/.exec(f))
    .filter(Boolean)
    .map((m) => m[1])
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b));
}
