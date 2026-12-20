/*
  美股走势小组件 · Egern 原生版 (桌面 / 锁屏小组件)
  Egern 原生脚本: export default async function(ctx), 返回 Egern 小组件 JSON（type: 'widget'）。
  显示: QQQM、VOO、美光、博通、甲骨文、英伟达、台积电、诺基亚、可口可乐、
        微软、谷歌、苹果、特斯拉、Meta 的现价、涨跌额和涨跌幅
  数据源: 东财 push2 批量接口, 免 key, 一次请求拿全部 14 只
    https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=...&fields=f12,f14,f2,f3,f4
    f2 现价, f3 涨跌幅 %, f4 涨跌额, f12 代码, f14 中文名
  注意: 东财这个接口是延时行情 (约 15 分钟延迟), 不是逐笔实时,
  盘中看大概涨跌够用, 盘后显示的是当日收盘涨跌。
  交易所代码: 105 纳斯达克, 106 纽交所, 107 美交所 (VOO 是美交所 ETF, 用 107)。
  写错交易所代码接口就返回空, 之前台积电/诺基亚/可口可乐/甲骨文就是这么丢的。
  尺寸: accessory(锁屏) / systemSmall / systemMedium / systemLarge，按 ctx.widgetFamily 自动切换
  刷新: 每 15 分钟 (refreshAfter)，和东财延时一致
*/

const TITLE = "美股走势";
const API =
  "https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=" +
  "105.QQQM,107.VOO,105.MU,105.AVGO,106.ORCL,105.NVDA,106.TSM,106.NOK,106.KO,105.MSFT,105.GOOGL,105.AAPL,105.TSLA,105.META" +
  "&fields=f12,f14,f2,f3,f4";

const SYMBOLS = [
  // [代码, 中文名]
  ["QQQM", "纳指100ETF"],
  ["VOO", "标普500ETF"],
  ["MU", "美光"],
  ["AVGO", "博通"],
  ["ORCL", "甲骨文"],
  ["NVDA", "英伟达"],
  ["TSM", "台积电"],
  ["NOK", "诺基亚"],
  ["KO", "可口可乐"],
  ["MSFT", "微软"],
  ["GOOGL", "谷歌"],
  ["AAPL", "苹果"],
  ["TSLA", "特斯拉"],
  ["META", "Meta"],
];

const T = { light: "#1C1C1E", dark: "#F2F2F7" };
const S = { light: "#8E8E93", dark: "#AEAEB2" };
const GREEN = "#22C55E";
const RED = "#FF3B30";

function refreshAfter(mins) {
  return new Date(Date.now() + mins * 60 * 1000).toISOString();
}

function fmt(n) {
  const v = Number(n);
  if (!isFinite(v)) return "—";
  return v.toFixed(2);
}

function signed(n) {
  const v = Number(n);
  if (!isFinite(v)) return "—";
  return (v > 0 ? "+" : "") + v.toFixed(2);
}

function buildModel(diff) {
  const byCode = {};
  for (const item of diff) byCode[item.f12] = item;
  const rows = SYMBOLS.map(([code, name]) => {
    const item = byCode[code];
    if (!item || item.f2 == null) {
      return { code, name, price: "—", change: "—", pct: null, arrow: "—", color: S };
    }
    const pct = Number(item.f3);
    const arrow = pct > 0 ? "▲" : pct < 0 ? "▼" : "—";
    const color = pct > 0 ? GREEN : pct < 0 ? RED : S;
    return {
      code, name,
      price: fmt(item.f2),
      change: signed(item.f4) + " (" + signed(pct) + "%)",
      pct, arrow, color,
    };
  });
  const ups = rows.filter((r) => r.pct != null && r.pct > 0).length;
  const downs = rows.filter((r) => r.pct != null && r.pct < 0).length;
  const withPct = rows.filter((r) => r.pct != null);
  const best = withPct.length ? withPct.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const worst = withPct.length ? withPct.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return {
    rows, ups, downs,
    best, worst,
    updated: pad(now.getHours()) + ":" + pad(now.getMinutes()),
  };
}

function headerRow(m, title) {
  return {
    type: "stack", direction: "row", alignItems: "center",
    children: [
      { type: "text", text: title, font: { size: 13, weight: "semibold" }, textColor: S, maxLines: 1 },
      { type: "spacer" },
      { type: "text", text: "更新 " + m.updated, font: { size: 11 }, textColor: S, maxLines: 1 },
    ],
  };
}

function stockRow(r, size) {
  return {
    type: "stack", direction: "row", alignItems: "center",
    children: [
      { type: "text", text: r.code, font: { size: size, weight: "semibold" }, textColor: T, maxLines: 1 },
      { type: "spacer", length: 6 },
      { type: "text", text: r.name, font: { size: size }, textColor: S, maxLines: 1 },
      { type: "spacer" },
      { type: "text", text: r.price, font: { size: size, weight: "semibold" }, textColor: T, maxLines: 1 },
      { type: "spacer", length: 8 },
      { type: "text", text: r.arrow + " " + r.change, font: { size: size }, textColor: r.color, maxLines: 1 },
    ],
  };
}

function summaryRow(m) {
  const best = m.best ? "最强 " + m.best.code + " " + signed(m.best.pct) + "%" : "";
  const worst = m.worst ? "最弱 " + m.worst.code + " " + signed(m.worst.pct) + "%" : "";
  return {
    type: "stack", direction: "row", alignItems: "center",
    children: [
      { type: "text", text: "涨 " + m.ups + " 只 · 跌 " + m.downs + " 只", font: { size: 12 }, textColor: T, maxLines: 1 },
      { type: "spacer" },
      { type: "text", text: [best, worst].filter(Boolean).join("　"), font: { size: 11 }, textColor: S, maxLines: 1 },
    ],
  };
}

function renderAccessory(m) {
  const q = m.rows[0];
  return {
    type: "widget", padding: 0,
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "image", src: "sf-symbol:chart.line.uptrend.xyaxis", width: 18, height: 18, color: q.color },
          { type: "spacer", length: 4 },
          { type: "text", text: "QQQM " + q.price, font: { size: 14, weight: "semibold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 4 },
          { type: "text", text: q.arrow + " " + signed(q.pct) + "%", font: { size: 12 }, textColor: q.color, maxLines: 1 },
        ],
      },
    ],
  };
}

function renderSmall(m) {
  return {
    type: "widget", padding: 14, refreshAfter: refreshAfter(15),
    children: [
      headerRow(m, "📈 美股走势"),
      { type: "spacer", length: 6 },
      ...m.rows.slice(0, 4).map((r) => stockRow(r, 13)),
      { type: "spacer" },
      summaryRow(m),
    ],
  };
}

function renderMedium(m) {
  return {
    type: "widget", padding: 12, gap: 3, refreshAfter: refreshAfter(15),
    children: [
      headerRow(m, "📈 美股走势"),
      ...m.rows.slice(0, 8).map((r) => stockRow(r, 12)),
      { type: "spacer" },
      summaryRow(m),
    ],
  };
}

function renderLarge(m) {
  return {
    type: "widget", padding: 12, gap: 3, refreshAfter: refreshAfter(15),
    children: [
      headerRow(m, "📈 美股走势"),
      ...m.rows.map((r) => stockRow(r, 12)),
      { type: "spacer" },
      summaryRow(m),
      { type: "text", text: "东财延时行情约 15 分钟，盘后显示当日收盘涨跌", font: { size: 11 }, textColor: S, maxLines: 1 },
    ],
  };
}

function renderError(msg) {
  return {
    type: "widget", padding: 14, gap: 8,
    children: [
      { type: "text", text: "美股走势", font: { size: "headline", weight: "bold" }, textColor: "#FF3B30", maxLines: 1 },
      { type: "text", text: msg, font: { size: "caption1" }, textColor: "#666666", maxLines: 3 },
    ],
  };
}

export default async function (ctx) {
  const family = (ctx && ctx.widgetFamily) || "systemMedium";
  try {
    const resp = await ctx.http.get(API, { timeout: 8000 });
    if (!resp || resp.status !== 200) throw new Error("东财返回 HTTP " + (resp && resp.status));
    const j = await resp.json();
    const diff = j && j.data && j.data.diff;
    if (!Array.isArray(diff) || diff.length === 0) throw new Error("东财返回的数据无法解析");
    const m = buildModel(diff);
    if (family.startsWith("accessory")) return renderAccessory(m);
    if (family === "systemSmall") return renderSmall(m);
    if (family === "systemLarge") return renderLarge(m);
    return renderMedium(m);
  } catch (e) {
    const msg = String((e && e.message) || e || "未知错误").slice(0, 80);
    return renderError("请求失败: " + msg);
  }
}
