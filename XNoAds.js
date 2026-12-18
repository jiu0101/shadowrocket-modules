/*
  X 去广告 (Surge / Shadowrocket 通用, http-response + http-request)
  原理: 拦截 api.twitter.com / api.x.com 的时间线接口 (GraphQL HomeTimeline /
  HomeLatestTimeline / Search / UserTweets, 以及 REST /2/timeline/*),
  删掉 X 标记为推广的条目, 不动 cursor 与分页指令, 无限滚动不受影响。
  判定(任一命中即为广告):
    - entryId 以 promoted 开头 (promoted-tweet / promoted-user / promoted-trend ...)
    - itemContent 里含 promotedMetadata
    - 推文 legacy 里含 promoted_metadata
  模块 (TimelineTimelineModule) 内的推广项逐条删, 整组全是推广就整组删。
  请求侧: GraphQL 请求体里的 includePromotedContent 改为 false, 让服务端少返回推广。

  ⚠️ 重要限制: X 原生 App 对 api.twitter.com / api.x.com 做了证书锁定,
  会拒绝代理证书, 实测过的开源项目已验证 App 内 MITM 改写不生效。
  所以这个模块主要在网页版 x.com (Safari) 生效; App 里如果装完刷不出来
  或广告还在, 就是证书锁定在起作用, 关掉本模块即可恢复, 不是模块写错了。
  前置: 小火箭需开启 HTTPS 解密并信任证书 (YouTube 去广告同款要求)。
*/

const PROMOTED_PREFIX = "promoted";

function hasPromotedMetadata(node) {
  if (!node || typeof node !== "object") return false;
  if (node.promotedMetadata) return true;
  const res = node.tweet_results && node.tweet_results.result;
  const tw = res && (res.tweet || res);
  if (tw && tw.legacy && tw.legacy.promoted_metadata) return true;
  return false;
}

// 一条时间线 entry 是不是推广
function isPromotedEntry(entry) {
  if (!entry || typeof entry !== "object") return false;
  const id = String(entry.entryId || "");
  if (id.indexOf(PROMOTED_PREFIX) === 0) return true;
  const c = entry.content || {};
  if (c.promotedMetadata) return true;
  const ic = c.itemContent || {};
  if (hasPromotedMetadata(ic)) return true;
  // 模块: 先过滤内部 items, 全是推广才算推广模块 (由调用方处理, 这里只看自身标记)
  return false;
}

// 模块内的一条 item 是不是推广 (形状: {entryId, item: {itemContent}} 或扁平)
function isPromotedItem(item) {
  if (!item || typeof item !== "object") return false;
  const id = String(item.entryId || "");
  if (id.indexOf(PROMOTED_PREFIX) === 0) return true;
  const inner = item.item || item;
  const ic = (inner && inner.itemContent) || item.itemContent || {};
  if (hasPromotedMetadata(ic)) return true;
  if (inner && inner.promotedMetadata) return true;
  return false;
}

// 过滤 entries 数组, 返回 [新数组, 删掉的数量]
function filterEntries(entries) {
  if (!Array.isArray(entries)) return [entries, 0];
  let removed = 0;
  const kept = [];
  for (const entry of entries) {
    const c = entry && entry.content;
    // 模块: 先清内部 items, 空了就整组删
    if (c && c.entryType === "TimelineTimelineModule" && Array.isArray(c.items)) {
      const items = c.items.filter((it) => !isPromotedItem(it));
      removed += c.items.length - items.length;
      if (items.length === 0) { removed += 1; continue; }
      c.items = items;
      kept.push(entry);
      continue;
    }
    if (isPromotedEntry(entry)) { removed += 1; continue; }
    kept.push(entry);
  }
  return [kept, removed];
}

// 递归走完整段 JSON, 处理所有 instructions / entries / moduleItems
function walk(node) {
  if (Array.isArray(node)) {
    for (const el of node) walk(el);
    return 0;
  }
  if (!node || typeof node !== "object") return 0;
  let removed = 0;

  if (Array.isArray(node.instructions)) {
    const keptIns = [];
    for (const ins of node.instructions) {
      if (!ins || typeof ins !== "object") { keptIns.push(ins); continue; }
      if (Array.isArray(ins.entries)) {
        const r = filterEntries(ins.entries);
        ins.entries = r[0];
        removed += r[1];
      }
      if (Array.isArray(ins.moduleItems)) {
        const before = ins.moduleItems.length;
        ins.moduleItems = ins.moduleItems.filter((it) => !isPromotedItem(it));
        removed += before - ins.moduleItems.length;
      }
      // PinEntry / ReplaceEntry 这种单条指令: 是推广就整条指令丢掉
      if (ins.entry && isPromotedEntry(ins.entry)) { removed += 1; continue; }
      keptIns.push(ins);
    }
    node.instructions = keptIns;
  }
  if (Array.isArray(node.entries)) {
    const r = filterEntries(node.entries);
    node.entries = r[0];
    removed += r[1];
  }
  if (Array.isArray(node.moduleItems)) {
    const before = node.moduleItems.length;
    node.moduleItems = node.moduleItems.filter((it) => !isPromotedItem(it));
    removed += before - node.moduleItems.length;
  }
  if (Array.isArray(node.items)) {
    const before = node.items.length;
    node.items = node.items.filter((it) => !isPromotedItem(it));
    removed += before - node.items.length;
  }
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (v && typeof v === "object") removed += walk(v);
  }
  return removed;
}

function handleResponse() {
  const body = $response.body;
  if (!body) return $done({});
  let obj;
  try {
    obj = JSON.parse(body);
  } catch (_) {
    return $done({});
  }
  try {
    const removed = walk(obj);
    if (!removed) return $done({});
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
}

function handleRequest() {
  const body = $request.body;
  if (!body) return $done({});
  let obj;
  try {
    obj = JSON.parse(body);
  } catch (_) {
    return $done({});
  }
  if (!obj || typeof obj !== "object" || !obj.variables || typeof obj.variables !== "object") {
    return $done({});
  }
  if (obj.variables.includePromotedContent === true) {
    obj.variables.includePromotedContent = false;
    $done({ body: JSON.stringify(obj) });
    return;
  }
  $done({});
}

if (typeof $response !== "undefined" && $response && $response.body) {
  handleResponse();
} else if (typeof $request !== "undefined" && $request && $request.body) {
  handleRequest();
} else {
  $done({});
}
