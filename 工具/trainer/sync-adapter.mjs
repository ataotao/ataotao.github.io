/* 云同步网络适配层（内联进产物；GitHub Contents API + PAT + sha 乐观锁）
 * ============================================================
 * 本机测试覆盖不到真实 fetch，故这里刻意做薄：只负责 I/O 与提示，
 * 合并编排全部交给 window.__ltSync.syncPlan（已单测）。
 * 由各族 UI 注入宿主接口后调用：
 *   window.__ltSyncUI.init({ getDB, setDB, key, notify })
 *   window.__ltSyncUI.run()  // 点按钮触发
 * PAT 优先用内置令牌 LT_BUILTIN_PAT（按用户要求写进源码，开箱即用、各设备免填）；
 * 没有内置令牌时才读本机浏览器存的 PAT。
 * ⚠ 站点仓是公开的：内置令牌会出现在页面源码与 git 历史里，任何人可见。
 *   因此它必须是 fine-grained、只授权学习记录私有仓 Contents 读写、且设短有效期；
 *   要吊销时改这一处再重建全部产物即可。
 * 科目由 build 注入的 LT_SUBJECT 常量确定，
 * deviceId 带科目前缀、快照按科分目录 —— 三科互不污染（本次修复）。
 * sha 409 冲突时重拉→重并→重写（最多 3 次）。
 *
 * 所有请求只发 api.github.com（该域正确处理 CORS 预检 OPTIONS）。读快照正文走
 * Contents API 的 raw 媒体类型，**不要**用列表返回的 download_url —— 它指向
 * raw.githubusercontent.com，那个域不响应预检，带 Authorization 的 fetch 会被浏览器拦下
 * （真机 2026-11-18 报错：Response to preflight request doesn't pass access control check）。
 */
(function () {
  'use strict';
  var REPO = 'ataotao/ataotao.github.io_learning-records';
  var API = 'https://api.github.com/repos/' + REPO + '/contents';
  var HOST = null, BRANCH = null, CONFLICT_RETRY = 3;
  var PAT_KEY = '__lt_pat_v1';
  /* 内置令牌（2026-12-22 按用户要求内置，免得每台设备手填 PAT）。
     改令牌：只改这一行 → 重建全部产物（见 ADR-0007 修订）。 */
  var LT_BUILTIN_PAT = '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';

  var PAT_HELP = '先到 GitHub → 头像 → Settings → Developer settings → Personal access tokens ' +
    '→ Fine-grained tokens 生成：只选 ' + REPO + ' 这一个仓，权限只开 Contents（读写），' +
    '把生成的令牌填这里（只显示一次）。它存在本机浏览器，随时可在 GitHub 撤销。';

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} return true; }

  /* 哨兵拆成两段拼，避免与真实令牌字面量撞车；退回老行为（手填 PAT）时用。 */
  var BUILTIN_PH = '__LT_' + 'BUILTIN_PAT__';
  /** 内置令牌已写进源码；只有它还是占位符时才视为「没有内置令牌」。 */
  function builtinPAT() {
    return (typeof LT_BUILTIN_PAT === 'string' && LT_BUILTIN_PAT &&
      LT_BUILTIN_PAT !== BUILTIN_PH) ? LT_BUILTIN_PAT : '';
  }
  /** 内置令牌优先；没注入时退回本机浏览器存的 PAT。 */
  function currentPAT() { return builtinPAT() || lsGet(PAT_KEY) || ''; }

  /** 当前科目：build 注入常量优先，宿主 subject 兜底（未注入时退化为不分科的老行为）。 */
  function subject() {
    if (typeof LT_SUBJECT !== 'undefined' && LT_SUBJECT) return LT_SUBJECT;
    return (HOST && HOST.subject) || '';
  }
  /** 快照所在子目录（按科隔离）；英文/中文科目名都做路径编码。 */
  function deviceDir(s) { return '/devices' + (s ? '/' + encodeURIComponent(s) : ''); }

  function deviceId() {
    var s = subject();
    var key = '__lt_device_id_v1' + (s ? '_' + s : '');
    var id = lsGet(key);
    if (!id) {
      id = (s ? s + '|' : '') + 'dev-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
      lsSet(key, id);
    }
    return id;
  }
  /* 请求头：全部发往 api.github.com（该域正确应答 CORS 预检）。
     accept 缺省 JSON 元数据；读快照正文用 raw，直接拿到文件内容。 */
  function headers(accept) {
    return {
      'Authorization': 'Bearer ' + currentPAT(),
      'Accept': accept || 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
  }
  function rawHeaders() { return headers('application/vnd.github.raw'); }

  /* 探测默认分支：失败回退 main，不写死成唯一路径 */
  async function detectBranch() {
    if (BRANCH) return BRANCH;
    try {
      var r = await fetch('https://api.github.com/repos/' + REPO, { headers: headers() });
      if (r.ok) { var j = await r.json(); BRANCH = j.default_branch || 'main'; return BRANCH; }
    } catch (e) {}
    BRANCH = 'main';
    return BRANCH;
  }

  async function pullAll(s) {
    var dir = deviceDir(s);
    var r = await fetch(API + dir, { headers: headers() });
    if (r.status === 404) {
      // 本科目录还不存在（首次同步），视为空载体（正常情况，不是错误）
      return { snaps: {}, shas: {} };
    }
    if (!r.ok) {
      var msg = r.status === 401 ? 'PAT 无效或已过期，请重新生成并填入'
        : r.status === 403 ? 'PAT 没有该仓权限（需 Contents 读写）'
          : '拉取目录失败 ' + r.status;
      throw new Error(msg);
    }
    var list = await r.json();
    var out = {}, shas = {}, failed = 0;
    for (const item of list) {
      if (!/\.json$/i.test(item.name)) continue;
      if (item.sha) shas[item.name] = item.sha;      // 目录列表自带 sha：写回时直接用，省一次 GET（否则首次写回必留个 404）
      /* 正文从 Contents API 取（Accept: raw），与列目录同一个域，不触发跨域预检。
         不用 item.download_url：它指向 raw.githubusercontent.com，该域不响应 OPTIONS 预检，
         带 Authorization 的 fetch 必被浏览器拦下（真机 2026-11-18 CORS 报错）。 */
      var fr = await fetch(API + dir + '/' + encodeURIComponent(item.name), { headers: rawHeaders() });
      if (!fr.ok) { failed++; continue; }
      try {
        var j = JSON.parse(await fr.text());
        if (!j || !Array.isArray(j.recs)) { failed++; continue; }   // 不是快照（例如元数据 JSON）：跳过，不当设备
        var key = String(j.deviceId || item.name.replace(/\.json$/, ''));
        // 双保险：目录已按科分，这里再按 deviceId 前缀过滤一次，拦住误放进来的异科快照
        var tag = j.subject || (key.indexOf('|') > 0 ? key.slice(0, key.indexOf('|')) : '');
        if (s && tag && tag !== s) { continue; }   // 明确异科：丢掉
        if (s && !tag) { j.subject = s; }          // 无标签老快照：按所在目录归科，杜绝裸快照串科
        out[key] = j;
      } catch (e) { failed++; }
    }
    if (failed) HOST && HOST.notify('有 ' + failed + ' 份快照未能读取，已跳过（下次同步会重试）');
    return { snaps: out, shas: shas };
  }

  /** 本机 deviceId 对应的载体文件名（去掉科目前缀）。 */
  function fileNameOf(id) {
    return (id.indexOf('|') > 0 ? id.slice(id.indexOf('|') + 1) : id) + '.json';
  }

  /**
   * 写回本机那一份。
   * sha 优先级：目录列表里已经带了这个文件的 sha（最常见，第二次同步起）就直接用，
   * 不再多发一次 GET —— 那次 GET 对「本机首次写回」必然 404，DevTools 里红得吓人但没有问题。
   * 只有文件不在列表里时才探测一次（真的不存在 → 404 属正常，PUT 不带 sha 即为新建）。
   */
  async function pushOne(id, snapshot, branch, s, knownSha) {
    var url = API + deviceDir(s) + '/' + encodeURIComponent(fileNameOf(id));
    var sha = knownSha || null;
    if (!sha) {
      var cur = await fetch(url, { headers: headers() });
      if (cur.ok) { var cj = await cur.json(); sha = cj.sha; }
    }
    var body = {
      message: 'sync ' + id + ' ' + new Date().toISOString(),
      content: btoa(unescape(encodeURIComponent(JSON.stringify(snapshot, null, 2)))),
      branch: branch || 'main'
    };
    if (sha) body.sha = sha;
    var r = await fetch(url, { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, headers()), body: JSON.stringify(body) });
    if (r.status === 409) return false;   // 冲突：交给上层重拉重并重写
    if (!r.ok) {
      var e = await r.json().catch(function () { return {}; });
      throw new Error('写回失败 ' + r.status + (e.message ? '：' + e.message : ''));
    }
    return true;
  }

  window.__ltSyncUI = {
    init: function (host) { HOST = host; },
    setPAT: function (pat) { return lsSet(PAT_KEY, String(pat || '').trim()); },
    hasPAT: function () { return !!currentPAT(); },
    builtin: function () { return !!builtinPAT(); },
    patHelp: builtinPAT()
      ? '本站已内置云同步令牌，点「云同步（跨设备）」即可，无需填写 PAT。'
      : PAT_HELP,
    deviceId: deviceId,
    subject: subject,
    run: async function () {
      if (!HOST) throw new Error('同步未初始化');
      if (!currentPAT()) { HOST.notify('请先填入 PAT（个人访问令牌）'); return; }
      var s = subject();
      var branch = await detectBranch();
      for (var attempt = 1; attempt <= CONFLICT_RETRY; attempt++) {
        HOST.notify('正在同步…' + (attempt > 1 ? '（冲突重试 ' + attempt + '/' + CONFLICT_RETRY + '）' : ''));
        try {
          var pulled = await pullAll(s);
          var id = deviceId();
          var plan = window.__ltSync.syncPlan(HOST.getDB(), pulled.snaps, id, s);
          HOST.setDB(plan.db);                   // 合并结果先写回本机：即使云端失败，本机记录也不丢（ADR 决定 6）
          var known = pulled.shas[fileNameOf(id)] || null;
          var wrote = await pushOne(id, plan.snapshot, branch, s, known);
          if (!wrote) continue;                  // 409：重拉→重并→重写（setDB 幂等，安全）
          HOST.notify('同步完成：' + (s ? s + ' ' : '') + '本机共 ' + plan.db.recs.length + ' 条记录');
          return;
        } catch (e) {
          HOST.notify('同步失败：' + (e && e.message ? e.message : e));
          return;
        }
      }
      HOST.notify('同步失败：连续 ' + CONFLICT_RETRY + ' 次写回冲突，请稍后再试');
    }
  };
})();
