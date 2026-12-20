/*
  Pixiv 图片小组件 · Egern 原生版 (桌面 / 锁屏小组件)
  Egern 原生脚本: export default async function(ctx), 返回 Egern 小组件 JSON（type: 'widget'）。
  图源: Pixiv 插画, 经 Lolicon API 取图 (https://api.lolicon.app/setu/v2, 免 key, 不用 Pixiv 账号),
  图片走 i.pixiv.re 代理直链下载, 不用 Referer 也能打开。
  原理: Egern 小组件的图片只能用 Base64 data URI (官方文档: image src 只认 SF Symbol / Base64 / SVG,
  backgroundImage 只认 data URI), 所以脚本先把图下好转 base64 再当整块背景铺满,
  点小组件打开 Pixiv 原画页 (https://www.pixiv.net/artworks/{pid})。
  环境变量 (模块设置页可改, 留空用默认):
    TAG       标签, 如 初音ミク / 原神 / 风景, 留空 = 随机 (中文、日文标签都行)
    R18       true = 只看 R18, false = 只看全年龄 (默认 false)
    INTERVAL  换图间隔 (分钟), 默认 30; 填 0 = 每次刷新都换新图
    SHOW_INFO true/false, 图片左下角显示标题和作者 (默认 true)
  尺寸: accessory(锁屏, 只显示文字) / systemSmall / systemMedium / systemLarge, 按 ctx.widgetFamily 自动切换
  间隔内重复刷新会沿用同一张图: 图地址和信息存在 ctx.storage 里 (不是图片本身),
  超过间隔才重新抽一张; 原图超过 600KB 会改下 540px 的小图, 免得小组件加载太慢。
*/

const API = "https://api.lolicon.app/setu/v2";
const CACHE_KEY = "pixivwdg:last";
const MAX_BYTES = 600 * 1024;

const WHITE = "#FFFFFF";

function refreshAfter(mins) {
  return new Date(Date.now() + mins * 60 * 1000).toISOString();
}

function env(ctx, key, fallback) {
  const v = ctx && ctx.env && ctx.env[key];
  if (v == null || String(v).trim() === "") return fallback;
  return String(v).trim();
}

function parseInterval(ctx) {
  const n = Number(env(ctx, "INTERVAL", "30"));
  if (!isFinite(n) || n < 0) return 30;
  return n;
}

// Uint8Array -> base64, 不依赖 btoa
function toBase64(bytes) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? chars[b2 & 63] : "=";
  }
  return out;
}

function mimeOf(url) {
  return /\.png(\?|$)/i.test(url) ? "image/png" : "image/jpeg";
}

function smallUrl(url) {
  if (url.indexOf("/img-master/") < 0) return url;
  return url.replace("/img-master/", "/c/540x540_70/img-master/");
}

function cacheGet(ctx) {
  try {
    if (!ctx.storage || !ctx.storage.get) return null;
    const raw = ctx.storage.get(CACHE_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!j || !j.img || !j.pid) return null;
    return j;
  } catch (_) {
    return null;
  }
}

function cacheSet(ctx, item) {
  try {
    if (ctx.storage && ctx.storage.set) {
      ctx.storage.set(CACHE_KEY, JSON.stringify(item));
    }
  } catch (_) {}
}

async function fetchArtwork(ctx) {
  const tag = env(ctx, "TAG", "");
  const r18 = env(ctx, "R18", "false") === "true" ? 1 : 0;
  let url = API + "?r18=" + r18 + "&num=1&size=regular";
  if (tag) url += "&tag=" + encodeURIComponent(tag);
  const resp = await ctx.http.get(url, { timeout: 8000 });
  if (!resp || resp.status !== 200) throw new Error("Lolicon 返回 HTTP " + (resp && resp.status));
  const j = await resp.json();
  const d = j && j.data && j.data[0];
  if (!d || !d.pid || !d.urls || !d.urls.regular) {
    throw new Error(tag ? "这个标签下没有图, 换个标签试试" : "接口返回的数据无法解析");
  }
  return {
    pid: d.pid,
    title: d.title || "无标题",
    author: d.author || "未知作者",
    img: d.urls.regular,
    page: "https://www.pixiv.net/artworks/" + d.pid,
    t: Date.now(),
  };
}

async function fetchImageDataUri(ctx, imgUrl) {
  let resp = await ctx.http.get(imgUrl, { timeout: 15000 });
  if (!resp || resp.status !== 200) throw new Error("图片下载失败 HTTP " + (resp && resp.status));
  let buf = new Uint8Array(await resp.arrayBuffer());
  if (buf.length > MAX_BYTES) {
    const small = smallUrl(imgUrl);
    if (small !== imgUrl) {
      const r2 = await ctx.http.get(small, { timeout: 15000 });
      if (r2 && r2.status === 200) {
        const buf2 = new Uint8Array(await r2.arrayBuffer());
        if (buf2.length > 0 && buf2.length < buf.length) buf = buf2;
      }
    }
  }
  if (buf.length === 0) throw new Error("图片下载为空");
  return "data:" + mimeOf(imgUrl) + ";base64," + toBase64(buf);
}

function infoStack(item, showAuthor) {
  const line1 = {
    type: "text", text: item.title, font: { size: 13, weight: "semibold" },
    textColor: WHITE, maxLines: 1, shadowColor: "#000000CC", shadowRadius: 3,
  };
  if (!showAuthor) return line1;
  return {
    type: "stack", direction: "column", alignItems: "start", gap: 1,
    children: [
      line1,
      {
        type: "text", text: item.author + " · Pixiv " + item.pid,
        font: { size: 11 }, textColor: WHITE, maxLines: 1,
        shadowColor: "#000000CC", shadowRadius: 3,
      },
    ],
  };
}

function renderAccessory(item) {
  return {
    type: "widget", padding: 0, url: item.page,
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "image", src: "sf-symbol:photo", width: 18, height: 18, color: "#F2F2F7" },
          { type: "spacer", length: 4 },
          { type: "text", text: item.title, font: { size: 14, weight: "semibold" }, textColor: WHITE, maxLines: 1 },
        ],
      },
    ],
  };
}

function renderPhoto(item, dataUri, family, showInfo) {
  const bottom = showInfo
    ? {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          infoStack(item, family !== "systemSmall"),
          { type: "spacer" },
        ],
      }
    : { type: "spacer", length: 0 };
  return {
    type: "widget", padding: 12, backgroundImage: dataUri, url: item.page,
    children: [
      { type: "spacer" },
      bottom,
    ],
  };
}

function renderError(msg) {
  return {
    type: "widget", padding: 14, gap: 8,
    children: [
      { type: "text", text: "Pixiv 小组件", font: { size: "headline", weight: "bold" }, textColor: "#FF3B30", maxLines: 1 },
      { type: "text", text: msg, font: { size: "caption1" }, textColor: "#666666", maxLines: 3 },
    ],
  };
}

export default async function (ctx) {
  const family = (ctx && ctx.widgetFamily) || "systemMedium";
  const interval = parseInterval(ctx);
  const showInfo = env(ctx, "SHOW_INFO", "true") !== "false";
  try {
    let item = null;
    if (interval > 0) {
      const cached = cacheGet(ctx);
      if (cached && Date.now() - cached.t < interval * 60 * 1000) item = cached;
    }
    if (!item) {
      item = await fetchArtwork(ctx);
      cacheSet(ctx, item);
    }
    if (family.startsWith("accessory")) {
      return { ...renderAccessory(item), refreshAfter: refreshAfter(interval > 0 ? interval : 5) };
    }
    const dataUri = await fetchImageDataUri(ctx, item.img);
    const w = renderPhoto(item, dataUri, family, showInfo);
    w.refreshAfter = refreshAfter(interval > 0 ? interval : 5);
    return w;
  } catch (e) {
    const msg = String((e && e.message) || e || "未知错误").slice(0, 80);
    return renderError("请求失败: " + msg);
  }
}
