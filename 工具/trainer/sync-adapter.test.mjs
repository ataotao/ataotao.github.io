#!/usr/bin/env node
/* 云同步网络适配层 · 本机回归测试（vm 里跑产物里的 sync 段 + 假 fetch，不联网、不要 PAT）
 * ============================================================
 * 2026-11-18 真机故障：拉快照走的是 Contents API 返回的 download_url（raw.githubusercontent.com），
 * 该域不响应 CORS 预检（OPTIONS），带 Authorization 的 fetch 被浏览器拦下：
 *   "Response to preflight request doesn't pass access control check: It does not have HTTP ok status."
 * 修法：正文改走 Contents API 的 raw 媒体类型，全程只访问 api.github.com。
 * 本测试把这条约束钉死：任何请求落到别的域就失败；读快照必须带 Accept: raw。
 *
 * 覆盖：三科产物各一遍（合并历史快照 + 跳过元数据 + 写回自己那份）、首次同步目录 404、PAT 失效 401。
 * 用法：node 工具/trainer/sync-adapter.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = 'ataotao/ataotao.github.io_learning-records';
const BASE = 'https://api.github.com/repos/' + REPO;
const PRODUCT = {
  化学: '化学/化学闪练卡.html',
  物理: '物理/物理闪练卡.html',
  数学: '数学/数学闪练卡.html'
};

let failures = 0;
const ok = (m) => console.log('  ✓ ' + m);
function check(cond, m) {
  if (cond) { ok(m); return; }
  failures++;
  console.log('  ✗ ' + m);
}

/* 假 GitHub：记录每一次请求，按真实 API 语义回包。
   目录列表故意把 download_url 指向 raw.githubusercontent.com（真实行为）——
   适配层若去用它，hits 里就会出现非 api.github.com 的地址，测试立刻失败。 */
function makeFetch(opts) {
  const hits = [], writes = [];
  const subject = opts.subject;
  const snaps = opts.snaps || {};
  const files = opts.files || [];
  const reply = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    async json() { return JSON.parse(body); },
    async text() { return body; }
  });

  async function fetchStub(url, init) {
    const u = String(url);
    const cfg = init || {};
    const method = cfg.method || 'GET';
    const h = cfg.headers || {};
    const accept = String(h.Accept || h.accept || '');
    const auth = String(h.Authorization || h.authorization || '');
    hits.push({ url: u, method, accept, auth });

    const p = decodeURIComponent(new URL(u).pathname);
    if (opts.unauthorized) return reply(401, '{"message":"Bad credentials"}');
    if (p === '/repos/' + REPO) return reply(200, JSON.stringify({ default_branch: 'main' }));

    const dir = '/repos/' + REPO + '/contents/devices/' + subject;
    if (p === dir) {
      if (!files.length) return reply(404, '{"message":"Not Found"}');
      // 真实列表每项都带 sha：适配层写回时应直接复用，不再多发一次 GET
      return reply(200, JSON.stringify(files.map((f) => ({
        name: f,
        sha: 'sha-' + f,
        download_url: 'https://raw.githubusercontent.com/' + REPO + '/main/devices/' +
          encodeURIComponent(subject) + '/' + encodeURIComponent(f)
      }))));
    }
    if (p.startsWith(dir + '/')) {
      const file = p.slice(dir.length + 1);
      const exists = files.includes(file) || Object.prototype.hasOwnProperty.call(snaps, file);
      if (method === 'GET') {
        if (!exists) return reply(404, '{"message":"Not Found"}');   // 真实语义：文件不存在就是 404
        if (accept === 'application/vnd.github.raw') {
          // 只有 Accept: raw 才给正文；非快照内容照样是 200，靠适配层自己识别并跳过
          return reply(200, JSON.stringify(snaps[file] || { notASnapshot: true }));
        }
        return reply(200, JSON.stringify({ sha: 'sha-' + file, name: file }));
      }
      if (method === 'PUT') {
        const body = JSON.parse(cfg.body || '{}');
        const snap = JSON.parse(Buffer.from(body.content || '', 'base64').toString('utf8'));
        writes.push({ file, snap, sha: body.sha || null, message: body.message, branch: body.branch });
        return reply(201, '{"content":{"sha":"sha-new"}}');
      }
    }
    return reply(404, '{"message":"Not Found"}');
  }
  return { fetch: fetchStub, hits, writes };
}

/* 在 vm 里跑产物自带的 merge + sync 段（含 LT_SUBJECT 注入），返回宿主桩。
   merge 段必须先跑：sync 的 carrierSnapshot/syncPlan 以全局函数名调 mergeRecords
   （产物里 merge、sync 是两个 <script>，靠经典脚本的全局函数互相看见）。 */
function loadAdapter(subject, fetchStub, db, notes, preStore, opts) {
  const html = fs.readFileSync(path.join(ROOT, PRODUCT[subject]), 'utf8');
  const mergeM = html.match(/<script id="merge">([\s\S]*?)<\/script>/);
  const m = html.match(/<script id="sync">([\s\S]*?)<\/script>/);
  assert.ok(mergeM, subject + ' 产物缺少 merge 段');
  assert.ok(m, subject + ' 产物缺少 sync 段');
  assert.ok(m[1].includes('var LT_SUBJECT = ' + JSON.stringify(subject)), subject + ' 的 LT_SUBJECT 未注入');
  /* 产物里内置的是真令牌；测试一律替换成假值，避免把真令牌带进测试输出。
     没有 builtinToken 时替换成占位符 → 内置令牌失效 → 走老的手填 PAT 路径。 */
  let syncSrc = m[1];
  const tokenLine = /var LT_BUILTIN_PAT = '[^']*';/;
  assert.ok(tokenLine.test(syncSrc), subject + ' 产物缺少 LT_BUILTIN_PAT 声明');
  syncSrc = syncSrc.replace(tokenLine,
    "var LT_BUILTIN_PAT = '" + ((opts && opts.builtinToken) || '__LT_BUILTIN_PAT__') + "';");

  const store = Object.assign(Object.create(null), preStore || {});
  const sandbox = {
    console, JSON, Date, Math, Object, Array, String, Number,
    fetch: fetchStub, btoa, unescape, encodeURIComponent,
    localStorage: {
      getItem(k) { return k in store ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(mergeM[1], sandbox, { filename: subject + '.merge.js' });
  assert.ok(sandbox.__ltMerge && typeof sandbox.__ltMerge.mergeRecords === 'function', 'merge 段未挂出 __ltMerge');
  vm.runInContext(syncSrc, sandbox, { filename: subject + '.sync.js' });
  assert.ok(sandbox.__ltSyncUI && typeof sandbox.__ltSyncUI.run === 'function', 'sync 段未挂出 __ltSyncUI');
  assert.ok(sandbox.__ltSync && typeof sandbox.__ltSync.syncPlan === 'function', 'sync 段未挂出 __ltSync');

  sandbox.__ltSyncUI.init({
    getDB: () => db,
    setDB: (d) => { Object.assign(db, d); },
    notify: (msg) => notes.push(msg)
  });
  if (!opts || !opts.noManualPAT) sandbox.__ltSyncUI.setPAT('test-pat');
  return sandbox.__ltSyncUI;
}

function noForeignHost(hits, subject) {
  const bad = hits.filter((h) => !h.url.startsWith('https://api.github.com/'));
  check(bad.length === 0, subject + '：全程只访问 api.github.com，未碰 raw.githubusercontent.com（CORS 预检必失败）' +
    (bad.length ? ' → ' + bad[0].url : ''));
  check(hits.every((h) => h.auth === 'Bearer test-pat'), subject + '：每个请求都带 PAT 授权头');
}

/* ---------- A. 三科各一遍：合并历史快照 + 跳过元数据 + 写回自己那份 ---------- */
async function caseMerge(subject) {
  console.log('\n[' + subject + '] 有历史快照：拉取 → 合并 → 写回');
  const snap = {
    v: 1, deviceId: subject + '|legacy-test', subject,
    recs: [
      { ts: 1001, mod: 'calc', kind: 'k1', kn: '历史题一', ok: true },
      { ts: 1002, mod: 'calc', kind: 'k2', kn: '历史题二', ok: false }
    ],
    wrong: {}, meta: {}
  };
  const fake = makeFetch({ subject, files: ['legacy-test.json', 'meta.json'], snaps: { 'legacy-test.json': snap } });
  const db = { v: 1, recs: [], wrong: {}, meta: {}, days: { keep: 1 } };
  const notes = [];
  const api = loadAdapter(subject, fake.fetch, db, notes);
  await api.run();

  noForeignHost(fake.hits, subject);
  const rawRead = fake.hits.filter((h) => h.accept === 'application/vnd.github.raw' &&
    decodeURIComponent(h.url).endsWith('/legacy-test.json'));
  check(rawRead.length === 1, subject + '：快照正文走 Contents API + Accept: raw（不是 download_url）');
  check(/^同步完成/.test(notes[notes.length - 1] || ''), subject + '：提示同步完成（' + (notes[notes.length - 1] || '') + '）');
  check(db.recs.length === 2, subject + '：历史快照并入本机 2 条');
  check(notes.some((n) => /未能读取/.test(n)), subject + '：非快照 JSON（元数据）被跳过并提示，不当设备合并');
  check(fake.writes.length === 1, subject + '：只写回自己那一份');
  const w = fake.writes[0];
  check(!!w && w.snap.deviceId.startsWith(subject + '|'), subject + '：写回快照 deviceId 带科目前缀');
  check(!!w && w.snap.recs.length === 2 && w.snap.days === undefined, subject + '：载体只带 recs/wrong/meta，不带设备态');
  check(!!w && w.file.endsWith('.json') && w.branch === 'main', subject + '：写到 devices/' + subject + '/ 下、默认分支 main');
  /* 本机 deviceId 是新建的 → 不在目录列表里 → 允许探测一次 sha（这次 GET 必然 404，
     是 DevTools 里唯一那个红色 404，属正常：文件确实还不存在，PUT 随即创建它）。 */
  const probe404 = fake.hits.filter((h) => h.method === 'GET' && h.accept === 'application/vnd.github+json' &&
    decodeURIComponent(h.url).includes('/devices/' + subject + '/dev-'));
  check(probe404.length === 1, subject + '：新建设备只探测一次 sha（404 属正常，不会静默失败）');
  check(!!w && !w.sha, subject + '：新建快照的 PUT 不带 sha（否则 GitHub 会判冲突）');
}

/* ---------- A2. 已有本机快照：sha 直接复用目录列表，不再多发一次 GET（消灭那个 404 噪音） ---------- */
async function caseReuseSha(subject) {
  console.log('\n[' + subject + '] 第二次同步：本机快照已在列表里 → 复用 sha，不再探测');
  const own = 'dev-existing';
  const ownFile = own + '.json';
  const mine = {
    v: 1, deviceId: subject + '|' + own, subject,
    recs: [{ ts: 3001, mod: 'calc', kind: 'k', kn: '本机已有', ok: true }],
    wrong: {}, meta: {}
  };
  const fake = makeFetch({ subject, files: [ownFile], snaps: { [ownFile]: mine } });
  const db = { v: 1, recs: [], wrong: {}, meta: {} };
  const notes = [];
  const api = loadAdapter(subject, fake.fetch, db, notes, { ['__lt_device_id_v1_' + subject]: subject + '|' + own });
  await api.run();

  noForeignHost(fake.hits, subject);
  check(/^同步完成/.test(notes[notes.length - 1] || ''), subject + '：第二次同步成功');
  check(db.recs.length === 1, subject + '：把自己的旧快照并回本机（不丢）');
  const metaGets = fake.hits.filter((h) => h.method === 'GET' && h.accept === 'application/vnd.github+json' &&
    decodeURIComponent(h.url).endsWith('/' + ownFile));
  check(metaGets.length === 0, subject + '：本机快照已在列表里，不再多发 sha 探测 GET（DevTools 无 404 噪音）');
  const w = fake.writes[0];
  check(!!w && w.sha === 'sha-' + ownFile, subject + '：PUT 复用列表里的 sha（乐观锁仍生效）');
}

/* ---------- B. 首次同步：本科目录 404 视为空载体 ---------- */
async function caseFirstSync() {
  console.log('\n[数学] 首次同步：devices/数学 目录 404 → 空载体');
  const fake = makeFetch({ subject: '数学', files: [] });
  const db = { v: 1, recs: [{ ts: 2001, mod: 'calc', kind: 'k', kn: '本机题', ok: true }], wrong: {}, meta: {} };
  const notes = [];
  const api = loadAdapter('数学', fake.fetch, db, notes);
  await api.run();

  noForeignHost(fake.hits, '数学');
  check(/^同步完成/.test(notes[notes.length - 1] || ''), '数学：目录不存在也同步成功（不是失败）');
  check(fake.writes.length === 1 && fake.writes[0].snap.recs.length === 1, '数学：本机 1 条照常写回新快照');
}

/* ---------- C. PAT 失效：401 要给出可操作提示 ---------- */
async function caseBadPAT() {
  console.log('\n[数学] PAT 失效：401');
  const fake = makeFetch({ subject: '数学', files: ['legacy-test.json'], unauthorized: true });
  const db = { v: 1, recs: [], wrong: {}, meta: {} };
  const notes = [];
  const api = loadAdapter('数学', fake.fetch, db, notes);
  await api.run();

  noForeignHost(fake.hits, '数学');
  check(/PAT 无效/.test(notes[notes.length - 1] || ''), '数学：401 提示「PAT 无效或已过期」');
  check(fake.writes.length === 0, '数学：拉取失败不写回');
}

/* ---------- D. 部署期内置 PAT：不用手填也能同步（2026-12-22） ---------- */
async function caseBuiltinPAT() {
  console.log('\n[化学] 部署期内置 PAT：无需手填即可同步');
  const fake = makeFetch({ subject: '化学', files: [] });
  const db = { v: 1, recs: [{ ts: 4001, mod: 'calc', kind: 'k', kn: '内置令牌题', ok: true }], wrong: {}, meta: {} };
  const notes = [];
  const api = loadAdapter('化学', fake.fetch, db, notes, null,
    { builtinToken: 'builtin-pat', noManualPAT: true });
  check(api.builtin() === true, '内置令牌：builtin() 为真');
  check(api.hasPAT() === true, '内置令牌：hasPAT() 为真（语文页不会再拦「请先填入 PAT」）');
  await api.run();
  check(/^同步完成/.test(notes[notes.length - 1] || ''), '内置令牌：没手填 PAT 也同步成功');
  check(fake.hits.every((h) => h.auth === 'Bearer builtin-pat'), '内置令牌：所有请求都带内置令牌授权头');
  check(fake.writes.length === 1, '内置令牌：照常写回自己那份快照');
  check(!notes.some((n) => /请先填入 PAT/.test(n)), '内置令牌：不再提示填 PAT');
}

for (const subject of Object.keys(PRODUCT)) { await caseMerge(subject); await caseReuseSha(subject); }
await caseFirstSync();
await caseBadPAT();
await caseBuiltinPAT();

console.log('\n' + (failures ? '✗ 云同步适配层测试失败 ' + failures + ' 项' : '✓ 云同步适配层测试全过（3 科 × 12 项 + 二次同步 5 项/科 + 首次同步 4 项 + 401 4 项 + 内置 PAT 6 项）'));
process.exit(failures ? 1 : 0);
