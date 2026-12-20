// RedditFeedTranslate.js
// Surge / Egern 通用 http-response 脚本（配合 RedditNoAds.sgmodule 使用）
// 1) 去推广、关 NSFW 提示、清评论区广告（原来 jq 做的事，原样移植）
// 2) 把 Post 标题翻译成简体中文（Google Translate 免费接口，一次请求批量翻译）
//    列表页、搜索页、详情页的标题都会翻；已是中文的标题不动
// 翻译失败/超时：只返回去广告后的原文，不影响刷帖子

var TRANSLATE_URL = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t';
var MAX_TITLES = 25; // 一次最多翻 25 条标题
var TIMEOUT_MS = 4000; // 翻译超时：直接返回去广告后的原文

var doneCalled = false;
function finish(body) {
  if (doneCalled) return;
  doneCalled = true;
  if (typeof body === 'string') $done({ body: body });
  else $done({});
}

// 调试用通知（诊断完就删）：脚本跑起来、找到标题、翻译成功/失败都会弹一条
function debugNotify(title, body) {
  try {
    $notification.post(title, '', body || '');
  } catch (e) {}
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function needsTranslation(s) {
  if (!s || typeof s !== 'string') return false;
  if (!/[a-zA-Z]/.test(s)) return false; // 没有拉丁字母：已是中文/纯数字/纯 emoji
  var cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
  var letters = (s.match(/[a-zA-Z\u4e00-\u9fff]/g) || []).length;
  if (letters > 0 && cjk * 2 >= letters) return false; // 大半是中文：不翻
  return true;
}

var posts = []; // { obj: Post 对象引用, title: 原标题 }

// 与 jq walk(f) 一致：先递归子节点，再对本节点应用规则
function walk(node) {
  if (Array.isArray(node)) {
    var arr = [];
    for (var i = 0; i < node.length; i++) {
      var v = walk(node[i]);
      if (v !== undefined) arr.push(v);
    }
    return arr;
  }
  if (!isObject(node)) return node;
  var keys = Object.keys(node);
  for (var k = 0; k < keys.length; k++) {
    var key = keys[k];
    var v = walk(node[key]);
    if (v === undefined) delete node[key];
    else node[key] = v;
  }
  // NSFW 相关：与 jq 版一致
  if (node.isNsfw === true) node.isNsfw = false;
  if (node.isNsfwMediaBlocked === true) node.isNsfwMediaBlocked = false;
  if (node.isNsfwContentShown === false) node.isNsfwContentShown = true;
  if (Array.isArray(node.commentsPageAds)) node.commentsPageAds = [];
  // 推广节点：直接丢弃
  if (node.__typename === 'AdPost') return undefined;
  if (isObject(node.node)) {
    if (Array.isArray(node.node.cells)) {
      var cells = node.node.cells;
      for (var c = 0; c < cells.length; c++) {
        var cell = cells[c];
        if (isObject(cell) && (cell.__typename === 'AdMetadataCell' || cell.isAdPost === true)) return undefined;
      }
    }
    if (isObject(node.node.adPayload)) return undefined;
  }
  // 收集需要翻译的 Post 标题：__typename 不一定是 Post，再认 subreddit/评论数/链接这些帖子特征
  if (typeof node.title === 'string' && posts.length < MAX_TITLES) {
    var isPost = node.__typename === 'Post'
      || isObject(node.subreddit) || typeof node.subreddit === 'string'
      || typeof node.numComments === 'number' || typeof node.permalink === 'string';
    if (isPost && needsTranslation(node.title)) posts.push({ obj: node, title: node.title });
  }
  return node;
}

function main() {
  var rawBody = $response.body;
  var data;
  try {
    data = JSON.parse(rawBody);
  } catch (e) {
    finish();
    return;
  }
  posts = [];
  var cleaned = walk(data);
  if (posts.length === 0) {
    finish(JSON.stringify(cleaned));
    return;
  }
  debugNotify('Reddit 脚本已运行', '找到 ' + posts.length + ' 个英文标题');
  var titles = posts.map(function (p) { return p.title; });
  // gtx 只认第一个 q 参数：把标题用换行拼成一次请求，译文按行拆回
  var url = TRANSLATE_URL + '&q=' + encodeURIComponent(titles.join('\n'));
  var timedOut = false;
  var timer = setTimeout(function () {
    timedOut = true;
    debugNotify('Reddit 翻译超时', '4 秒没返回，显示原文');
    finish(JSON.stringify(cleaned)); // 超时：只返回去广告后的原文
  }, TIMEOUT_MS);
  try {
    $httpClient.get(url, function (error, response, respBody) {
      if (timedOut) return;
      clearTimeout(timer);
      try {
        if (error || !respBody) {
          debugNotify('Reddit 翻译失败', error ? String(error).slice(0, 100) : '空返回');
          finish(JSON.stringify(cleaned));
          return;
        }
        if (response && response.status && response.status !== 200) {
          debugNotify('Reddit 翻译失败', 'HTTP ' + response.status);
          finish(JSON.stringify(cleaned));
          return;
        }
        var tr = JSON.parse(respBody);
        var list = tr && tr[0];
        if (!Array.isArray(list)) {
          finish(JSON.stringify(cleaned));
          return;
        }
        // 每段译文拼起来再按换行拆回；行数对不上就保持原文（防止串行）
        var full = '';
        for (var j = 0; j < list.length; j++) {
          if (list[j] && typeof list[j][0] === 'string') full += list[j][0];
        }
        var lines = full.split('\n');
        if (lines.length === titles.length) {
          for (var i = 0; i < posts.length; i++) {
            var t = lines[i].replace(/^\s+|\s+$/g, '');
            if (t) posts[i].obj.title = t;
          }
          debugNotify('Reddit 翻译成功', '翻了 ' + lines.length + ' 条标题');
        } else {
          debugNotify('Reddit 翻译失败', '行数对不上（' + lines.length + '/' + titles.length + '），显示原文');
        }
      } catch (e2) {
        // 翻译结果解析失败：保持原文
      }
      finish(JSON.stringify(cleaned));
    });
  } catch (e3) {
    clearTimeout(timer);
    finish(JSON.stringify(cleaned));
  }
}

main();
