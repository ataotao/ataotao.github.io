#!/usr/bin/env bash
# 组装站点到 _site/。白名单来自退役的 tools/publish.ps1（$Jobs 表）。
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
rm -rf "$OUT"; mkdir -p "$OUT"

# ---------- 英语工程 → 站点根（vite base 写死 '/'，必须在根） ----------
cp -r apps/english/dist/. "$OUT"/

# ---------- 训练器 → 1/ ----------
mkdir -p "$OUT/1"
pub() {  # pub <源> <目标相对1/的路径>
  [ -f "$1" ] || { echo "缺失源文件：$1" >&2; exit 1; }
  mkdir -p "$OUT/1/$(dirname "$2")"
  cp "$1" "$OUT/1/$2"
}
pub 开始.html index.html          # 站点首页
pub 开始.html 开始.html           # 各科 ../开始.html 的落点
pub 道德与法治/核心考点训练.html 道德与法治/核心考点训练.html
pub 公式记背/公式记背.html       公式记背/公式记背.html
pub 化学/化学思维脚手架.html     化学/化学思维脚手架.html
pub 化学/化学闪练卡.html         化学/化学闪练卡.html
pub 化学/化学三周冲刺-快捷导航.html 化学/化学三周冲刺-快捷导航.html
pub 化学/化学每日五写.html       化学/化学每日五写.html
pub 化学/化学方程式专项.html     化学/化学方程式专项.html
pub 化学/元素周期表.html         化学/元素周期表.html
pub 化学/化学急救包.html     化学/化学急救包.html
pub 化学/初三化学体系梳理合集（更新至第12讲：金属下）-答案版.html 化学/初三化学体系梳理合集（更新至第12讲：金属下）-答案版.html
pub 历史/核心考点训练.html       历史/核心考点训练.html
pub 数学/函数思维脚手架.html     数学/函数思维脚手架.html
pub 数学/周末急救包.html         数学/周末急救包.html
pub 数学/坐标图象训练.html       数学/坐标图象训练.html
pub 数学/数学闪练卡.html         数学/数学闪练卡.html
pub 数学/数学三周冲刺-快捷导航.html 数学/数学三周冲刺-快捷导航.html
pub 数学/请假三天补学-圆与相似.html 数学/请假三天补学-圆与相似.html
pub 数学/题库图片.js             数学/题库图片.js
pub 数学/中考数学公式列表.html   数学/中考数学公式列表.html
pub 数学/错题本.html             数学/错题本.html
pub 物理/物理思维脚手架.html     物理/物理思维脚手架.html
pub 物理/公式总表.html           物理/公式总表.html
pub 物理/物理闪练卡.html         物理/物理闪练卡.html
pub 物理/物理三周冲刺-快捷导航.html 物理/物理三周冲刺-快捷导航.html
pub 物理/周末急救包.html         物理/周末急救包.html
pub 物理/中考物理必背表.html     物理/中考物理必背表.html
pub 物理/初三物理体系梳理合集-中考高频版.html 物理/初三物理体系梳理合集-中考高频版.html
pub 英语/九上英语过关练习.html   英语/九上英语过关练习.html
pub 英语/增强英语专项训练.html   英语/增强英语专项训练.html
pub 英语/语法闪练.html           英语/语法闪练.html
pub 英语/英语急救包.html         英语/英语急救包.html
pub 英语/英语单词闪练卡.html     英语/英语单词闪练卡.html
pub 英语/词库.js                 英语/词库.js
pub 语文/语文思维脚手架.html     语文/语文思维脚手架.html
pub 语文/背诵训练卡.html         语文/背诵训练卡.html
pub 语文/月考急救包.html         语文/月考急救包.html

# ---------- 目录型资源（按扩展名筛选） ----------
copydir() {  # copydir <源目录> <目标相对1/的路径> <扩展名>
  local src="$1" dst="$OUT/1/$2" ext="$3" n=0
  [ -d "$src" ] || { echo "缺失源目录：$src" >&2; exit 1; }
  while IFS= read -r -d '' f; do
    mkdir -p "$dst/$(dirname "${f#"$src"/}")"
    cp "$f" "$dst/${f#"$src"/}"
    n=$((n+1))
  done < <(find "$src" -type f -name "*$ext" -print0)
  echo "  $2: $n 个 $ext"
  [ "$n" -gt 0 ] || { echo "目录里没有 $ext：$src" >&2; exit 1; }
}
copydir 道德与法治/images        道德与法治/images        .webp
copydir 历史/images/试卷          历史/images/试卷          .webp
copydir 化学/images/试卷          化学/images/试卷          .webp
copydir 物理/images/试卷          物理/images/试卷          .webp
copydir 数学/images/试卷          数学/images/试卷          .webp
copydir 数学/题库/packs           数学/题库/packs           .js
copydir 物理/图片                 物理/图片                .png

# ---------- 整目录复制（多扩展名资源，如带 .webmanifest 的 PWA） ----------
copytree() {  # copytree <源目录> <目标相对1/的路径> [不发布的扩展名，空格分隔]
  local src="$1" dst="$OUT/1/$2" skip="$3" e n
  [ -d "$src" ] || { echo "缺失源目录：$src" >&2; exit 1; }
  mkdir -p "$dst"
  cp -R "$src"/. "$dst"/
  for e in $skip; do find "$dst" -type f -name "*$e" -delete; done
  n=$(find "$dst" -type f | wc -l)
  echo "  $2: $n 个文件（整目录）"
  [ "$n" -gt 0 ] || { echo "目录是空的：$src" >&2; exit 1; }
}
# 粤学词：多文件 PWA（html/css/js/webmanifest/png/svg 混在一起），按整目录发
copytree 英语/yuexueci-web        英语/yuexueci-web        .md

echo "组装完成：$(find "$OUT" -type f | wc -l) 个文件"
