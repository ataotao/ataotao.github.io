// 独立工具交互自检：CDP 驱动无头 Chrome 跑断言。
// 用法：node qa.mjs <url> [outDir]
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const url = process.argv[2];
const outDir = process.argv[3] || ".qa-enh";
const PORT = 9344;
const PROFILE = join(process.env.TEMP || ".", "chrome-qa-enh-profile");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-crash-reporter",
  "--disable-breakpad", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
  "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROFILE,
  "--window-size=1440,1200", "about:blank",
], { stdio: "ignore" });
async function waitFor(fn, tries = 120, gap = 200) {
  for (let i = 0; i < tries; i++) { try { const v = await fn(); if (v) return v; } catch {} await sleep(gap); }
  throw new Error("timeout waiting for chrome");
}
await waitFor(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok);
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map(); const events = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result); }
  else if (msg.method) events.push(msg);
};
const send = (method, params = {}) => { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((resolve, reject) => pending.set(id, { resolve, reject })); };
const evaluate = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : { value: r.result.value }; };
const $ = async (expr) => { const r = await evaluate(expr); return r.__error ? undefined : r.value; };
const click = async (sel) => { await $(`(() => { const e=document.querySelector(${JSON.stringify(sel)}); if(e){e.click();return true} return false })()`); await sleep(180); };
const shot = async (name, w = 1440) => {
  const m = await send("Page.getLayoutMetrics"); const css = m.cssContentSize || m.contentSize;
  const res = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(css.height, 9000), scale: 1 } });
  writeFileSync(join(outDir, name + ".png"), Buffer.from(res.data, "base64"));
};
await send("Runtime.enable"); await send("Page.enable"); await send("Log.enable");
await send("Page.navigate", { url }); await sleep(1000);
await evaluate("try{localStorage.clear();sessionStorage.clear()}catch(e){}");
await send("Page.navigate", { url }); await sleep(1300);
setInterval(async () => { const d = events.filter((e) => e.method === "Page.javascriptDialogOpening"); if (d.length) { events.length = 0; try { await send("Page.handleJavaScriptDialog", { accept: true }); } catch {} } }, 400);

const checks = [];
function ok(name, cond, detail) { checks.push({ name, pass: !!cond, detail: detail === undefined ? "" : String(detail).slice(0, 180) }); }
function group(t) { checks.push({ group: t }); }

group("初始与数据");
ok("默认视图是今日任务", (await $(`document.querySelector('#tabs .tab[data-view="today"]').getAttribute('aria-selected')`)) === "true");
ok("卡片池载入全部卡（与数据一致）", (await $(`document.getElementById('hdcount').textContent`)) === (await $(`window.CARD_DATA.cards.length + ' 张卡'`)));
ok("今日任务有开始按钮", (await $(`!!document.querySelector('[data-act="start"]')`)) === true);
ok("未开始时底部不显示进度", (await $(`document.querySelector('#bar .progress i')?.style.width`)) === "0%");

group("弱项与锦囊配置");
ok("弱项权重只含 eding/conj/clause（冠词不加权）", (await $(`(() => { const w=window.CARD_DATA.weak; return Object.keys(w).sort().join(',')==='clause,conj,eding' })()`)) === true);
ok("锦囊含 another/other 口诀", (await $(`document.querySelector('[data-view="notes"]') && window.CARD_DATA.notes[0].match.includes('another')`)) === true);
ok("批次按日期命名（不再按单元组织）", (await $(`window.CARD_DATA.batches.length>0 && window.CARD_DATA.batches.every(b=>/^\\d{8}$/.test(b.id))`)) === true);

group("组卷与交互");
await click('[data-act="start"]');
const queueTotal = await $(`(document.querySelector('#bar').textContent.match(/\\/\\s*(\\d+)/)||[])[1]`);
ok("组卷 12 张", queueTotal === "12", queueTotal);
ok("一屏只有一张题卡", (await $(`document.querySelectorAll('#qcard').length`)) === 1);
ok("未提交时看不到解析", (await $(`!!document.querySelector('.reveal')`)) === false);
ok("题干有挖空输入框", (await $(`document.querySelectorAll('#qcard .blank').length >= 1`)) === true);
ok("有看考点提示按钮（看了不计有效答对）", (await $(`!!document.querySelector('[data-act="hint"]')`)) === true);
const firstId = await $(`(() => { const b=document.querySelector('#qcard .badge.src'); return b?b.textContent:'' })()`);
ok("题卡显示来源批次单元", /U5B|U6B/.test(firstId || ""), firstId);
await click('[data-act="hint"]');
ok("看提示后展开考点并标记", (await $(`(document.querySelector('#qcard')?.textContent||'').includes('看过提示')`)) === true);
await shot("today-card");

group("提交判分与解析");
await $(`(() => { const i=document.querySelector('#qcard .blank'); if(i){i.value='director';i.dispatchEvent(new Event('input',{bubbles:true}))} return true })()`);
await click('[data-act="submit"]');
ok("提交后显示判分区", (await $(`!!document.querySelector('.reveal')`)) === true);
ok("显示四段式解析", (await $(`(() => { const t=document.querySelector('.reveal .ex')?.textContent||''; return ['考点','怎么认出','规则','易错点'].every(k=>t.includes(k)) })()`)) === true);
ok("显示参考答案", /参考答案/.test(await $(`document.querySelector('.reveal .ans')?.textContent||''`)) && (await $(`document.querySelector('.reveal .ans')?.textContent.trim().length`)) > 6);
ok("做过的卡写入 done", (await $(`(() => { const d=JSON.parse(localStorage.getItem('eng-boost-v1')||'{}'); return Object.values(d.done||{}).some(a=>a.length>0) })()`)) === true);

group("错题与排期");
await click('[data-act="next"]');
const q2 = await $(`(() => { const i=document.querySelector('#qcard .blank'); if(i){i.value='zzzz-wrong';} return i?i.value:null })()`);
await click('[data-act="submit"]');
ok("答错写入错题库", (await $(`(() => { const d=JSON.parse(localStorage.getItem('eng-boost-v1')||'{}'); return Object.keys(d.wrong||{}).length>=1 })()`)) === true);
ok("错题条目有到期 due（间隔排期）", (await $(`(() => { const d=JSON.parse(localStorage.getItem('eng-boost-v1')||'{}'); const w=Object.values(d.wrong||{})[0]; return w && typeof w.due==='number' && w.due>Date.now() && (w.lvl===1) })()`)) === true);
ok("作答流水独立留存 recs", (await $(`(() => { const d=JSON.parse(localStorage.getItem('eng-boost-v1')||'{}'); return Array.isArray(d.recs) && d.recs.length>=2 })()`)) === true);
await click('[data-view="wrong"]');
ok("错题本页显示错题", (await $(`document.querySelectorAll('#main .card').length >= 2`)) === true);
ok("有跳过本次按钮（保留不删）", (await $(`!!document.querySelector('[data-act="skip"]')`)) === true);
await click('[data-view="notes"]');
ok("锦囊页可独立翻阅口诀", (await $(`(document.querySelector('#main')?.textContent||'').includes('another + 单数')`)) === true);
await shot("notes");

group("短文卡（整篇一张）");
// 把其余卡标成今天已做，组卷只剩那篇短文，才能稳定测到短文卡
const seeded = await $(`(() => {
  const d=new Date(), t=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  const done={}; done[t]=window.CARD_DATA.cards.filter(c=>!c.passages).map(c=>c.id);
  localStorage.setItem('eng-boost-v1', JSON.stringify({recs:[],wrong:{},done:done,lastAt:{}}));
  sessionStorage.removeItem('eng-boost-v1:sess');
  return done[t].length;
})()`);
ok("铺底完成（只有短文空着）", typeof seeded === "number" && seeded > 0, seeded);
await send("Page.reload", {});
await sleep(900);
await click('[data-view="today"]');
await click('[data-act="start"]');
ok("短文只占一个队列位置", (await $(`(document.querySelector('#bar').textContent.match(/\\/\\s*(\\d+)/)||[])[1]`)) === "1");
ok("短文卡每空都有输入框（10 个）", (await $(`document.querySelectorAll('#qcard .passage .blank').length`)) === 10);
ok("短文卡标注整篇空数", ((await $(`((document.querySelector('#qcard .qmeta')||{}).textContent||'')`)) || "").includes("整篇"));
const filled = await $(`(() => {
  const map={}; window.CARD_DATA.cards.forEach(c=>{ if(c.passages) map[c.id]=c.answer; });
  document.querySelectorAll('#qcard .blank').forEach(i=>{ i.value=map[i.dataset.qid]||''; });
  return document.querySelectorAll('#qcard .blank').length;
})()`);
ok("逐空填满 10 个", filled === 10, filled);
await click('[data-act="submit"]');
ok("短文提交后逐空判对", (await $(`(() => { const t=(document.querySelector('#qcard .reveal')||{}).textContent||''; return (t.match(/✓/g)||[]).length })()`)) === 10);
ok("短文作答写 10 条流水", (await $(`(() => { const d=JSON.parse(localStorage.getItem('eng-boost-v1')||'{}'); return (d.recs||[]).length })()`)) === 10);
ok("短文全对不入错题本", (await $(`(() => { const d=JSON.parse(localStorage.getItem('eng-boost-v1')||'{}'); return Object.keys(d.wrong||{}).length })()`)) === 0);
await shot("passage-card");

group("云同步（与四科闪练卡同一套）");
await click('[data-view="record"]');
ok("记录页有云同步按钮与 PAT 输入框", (await $(`!!document.querySelector('[data-act="sync"]') && !!document.getElementById('syncPat')`)) === true);
ok("合并函数已挂载（merge.mjs）", (await $(`typeof window.__ltMerge==='object' && typeof window.__ltMerge.mergeRecords==='function'`)) === true);
ok("编排与适配层已挂载（sync.mjs / sync-adapter.mjs）", (await $(`typeof window.__ltSync==='object' && typeof window.__ltSync.syncPlan==='function' && typeof window.__ltSyncUI.run==='function'`)) === true);
ok("同步科目是「增强英语」（快照按科隔离）", (await $(`window.__ltSyncUI.subject()`)) === "增强英语");
await click('[data-act="sync"]');
await sleep(250);
ok("没填 PAT 时提示先填", /请先填入 PAT/.test((await $(`(document.getElementById('syncMsg')||{}).textContent||''`)) || ""));
// 桩掉 fetch 跑完整条链：拉目录（首次不存在→404）→ 合并 → 写回 → 提示。不碰真实云端。
const syncMsg = await $(`(async () => {
  document.getElementById('syncPat').value = 'stub-pat';
  const real = window.fetch;
  window.fetch = async (url, opt) => {
    const u = String(url), json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (u.indexOf('/contents') < 0) return json({ default_branch: 'main' }, 200);        // 探分支
    if (opt && opt.method === 'PUT') return json({ content: { sha: 'x' } }, 200);          // 写回成功
    return json({}, 404);                                                                 // 本科目录还不存在
  };
  document.querySelector('[data-act="sync"]').click();
  await new Promise(r => setTimeout(r, 500));
  window.fetch = real;
  return (document.getElementById('syncMsg') || {}).textContent || '';
})()`);
ok("填了 PAT 能跑完整条同步链（桩网络）", /同步完成/.test(syncMsg || ""), syncMsg);
await shot("record");

group("手机布局");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await click('[data-view="today"]');
await sleep(250);
ok("手机下无横向滚动", (await $(`document.documentElement.scrollWidth <= window.innerWidth + 1`)) === true);
ok("手机下按钮 ≥44px", (await $(`(() => { const b=document.querySelector('#main .btn.primary'); return b && b.getBoundingClientRect().height>=44 })()`)) === true);
await shot("mobile", 390);
await click('[data-view="record"]');
await sleep(200);
ok("手机下记录页（PAT + 云同步）无横向滚动", (await $(`document.documentElement.scrollWidth <= window.innerWidth + 1`)) === true);
ok("手机下 PAT 输入框在屏内", (await $(`(() => { const i=document.getElementById('syncPat'); if(!i) return false; const r=i.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 })()`)) === true);
await shot("mobile-record", 390);
await send("Emulation.clearDeviceMetricsOverride");

group("运行时报错");
const errs = [];
for (const e of events) {
  if (e.method === "Runtime.exceptionThrown") errs.push("EX " + (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text));
  if (e.method === "Runtime.consoleAPICalled" && e.params.type === "error") errs.push("CONSOLE " + e.params.args.map((a) => a.value ?? a.description).join(" "));
  if (e.method === "Log.entryAdded" && e.params.entry.level === "error") errs.push("LOG " + e.params.entry.text);
}
ok("无 JS 报错", errs.length === 0, errs.slice(0, 3).join(" | "));

const fails = checks.filter((c) => c.group === undefined && !c.pass);
console.log("");
let n = 0;
for (const c of checks) {
  if (c.group) { console.log("\n── " + c.group + " ──"); continue; }
  n++; console.log(`${c.pass ? "  ✓" : "  ✗"} ${c.name}${c.pass ? "" : "   [" + c.detail + "]"}`);
}
console.log(`\n共 ${n} 条断言，失败 ${fails.length} 条`);
ws.close(); chrome.kill();
try { await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`); } catch {}
process.exit(fails.length ? 1 : 0);
