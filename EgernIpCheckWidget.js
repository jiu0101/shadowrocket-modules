/*
  节点 IP 检测小组件 · Egern 原生版 (桌面 / 锁屏小组件)
  Egern 原生脚本: export default async function(ctx), 返回 Egern 小组件 JSON（type: 'widget'）。
  检测当前代理出口 IP: 归属地、运营商、IP 类型、风险,
  并抽查 ChatGPT / Netflix / Disney+ / YouTube 能不能打开。
  数据源: ip-api.com (免费, 无需 key, http 明文是免费版要求),
  解锁抽查直接请求四家官网, 只看 HTTP 状态, 不登录。
  尺寸: accessory(锁屏) / systemSmall / systemMedium / systemLarge，按 ctx.widgetFamily 自动切换
  刷新: 每 30 分钟 (refreshAfter)
  注意: 检测的是小组件请求的出口, 请确认 Egern 已开启且走代理。
  如果结果里国家是中国、运营商是国内宽带, 说明这次请求走了直连,
  不是节点的 IP, 请检查分流后再看。
*/

const TITLE = "节点 IP 检测";
const IP_API = "http://ip-api.com/json/?fields=status,message,country,countryCode,regionName,city,isp,org,as,query,hosting,proxy,mobile";

const CHECKS = [
  { name: "ChatGPT", url: "https://chatgpt.com/" },
  { name: "Netflix", url: "https://www.netflix.com/title/80018499" },
  { name: "Disney+", url: "https://www.disneyplus.com/" },
  { name: "YouTube", url: "https://www.youtube.com/" },
];

const T = { light: "#1C1C1E", dark: "#F2F2F7" };
const S = { light: "#8E8E93", dark: "#AEAEB2" };
const GREEN = "#22C55E";
const ORANGE = "#F59E0B";
const RED = "#FF3B30";

function refreshAfter(mins) {
  return new Date(Date.now() + mins * 60 * 1000).toISOString();
}

function riskColor(risk) {
  if (risk === "高") return RED;
  if (risk === "中") return ORANGE;
  return GREEN;
}

async function checkOne(ctx, c) {
  try {
    const resp = await ctx.http.get(c.url, { timeout: 6000 });
    if (!resp) return { name: c.name, mark: "❓" };
    if (resp.status === 200) return { name: c.name, mark: "✅" };
    if (resp.status === 403) return { name: c.name, mark: "❌" };
    return { name: c.name, mark: "⚠️" + resp.status };
  } catch (_) {
    return { name: c.name, mark: "❓" };
  }
}

function buildModel(j, checks) {
  let type, risk, riskWhy;
  if (j.proxy) { type = "代理 IP"; risk = "高"; riskWhy = "被标记为代理"; }
  else if (j.hosting) { type = "机房 IP"; risk = "中"; riskWhy = "机房 IP，部分站点会弹验证"; }
  else if (j.mobile) { type = "移动网络 IP"; risk = "低"; riskWhy = "移动网络 IP 一般较干净"; }
  else { type = "住宅 / 原生 IP"; risk = "低"; riskWhy = "非机房、非代理"; }
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return {
    ip: j.query || "—",
    country: j.country || "—",
    countryCode: j.countryCode || "—",
    place: [j.regionName, j.city].filter(Boolean).join(" "),
    isp: j.isp || "—",
    as: j.as || "",
    type, risk, riskWhy,
    isDirect: j.countryCode === "CN",
    checks,
    updated: pad(now.getHours()) + ":" + pad(now.getMinutes()),
  };
}

function unlockRow(m, size) {
  return {
    type: "stack", direction: "row", alignItems: "center",
    children: [
      { type: "text", text: "解锁", font: { size: size }, textColor: S, maxLines: 1 },
      { type: "spacer", length: 8 },
      ...m.checks.map((c, i) => ({
        type: "text",
        text: (i ? "　" : "") + c.name + " " + c.mark,
        font: { size: size }, textColor: T, maxLines: 1,
      })),
    ],
  };
}

function renderAccessory(m) {
  return {
    type: "widget", padding: 0,
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "image", src: "sf-symbol:globe", width: 18, height: 18, color: riskColor(m.risk) },
          { type: "spacer", length: 4 },
          { type: "text", text: m.countryCode + " " + m.ip, font: { size: 14, weight: "semibold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 4 },
          { type: "text", text: "风险" + m.risk, font: { size: 12 }, textColor: S, maxLines: 1 },
        ],
      },
    ],
  };
}

function renderSmall(m) {
  return {
    type: "widget", padding: 14, refreshAfter: refreshAfter(30),
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: "🔍 IP 检测", font: { size: 13, weight: "semibold" }, textColor: S, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: m.updated, font: { size: 11 }, textColor: S, maxLines: 1 },
        ],
      },
      { type: "spacer", length: 6 },
      { type: "text", text: m.ip, font: { size: 22, weight: "bold" }, textColor: T, maxLines: 1 },
      { type: "spacer", length: 4 },
      { type: "text", text: m.country + (m.place ? " · " + m.place : ""), font: { size: 14 }, textColor: T, maxLines: 1 },
      { type: "text", text: m.isp, font: { size: 12 }, textColor: S, maxLines: 1 },
      { type: "spacer" },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.type, font: { size: 13 }, textColor: T, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: "风险 " + m.risk, font: { size: 13, weight: "semibold" }, textColor: riskColor(m.risk), maxLines: 1 },
        ],
      },
      m.isDirect ? { type: "text", text: "⚠️ 直连真实 IP，没走代理", font: { size: 11 }, textColor: RED, maxLines: 1 } : { type: "spacer", length: 0 },
    ],
  };
}

function renderMedium(m) {
  return {
    type: "widget", padding: 12, gap: 4, refreshAfter: refreshAfter(30),
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: "🔍 节点 IP 检测", font: { size: 13, weight: "semibold" }, textColor: S, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: "更新 " + m.updated, font: { size: 11 }, textColor: S, maxLines: 1 },
        ],
      },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.ip, font: { size: 24, weight: "bold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 10 },
          { type: "text", text: m.country + (m.place ? " · " + m.place : ""), font: { size: 13 }, textColor: T, maxLines: 1 },
        ],
      },
      { type: "text", text: m.isp + (m.as ? "　" + m.as : ""), font: { size: 12 }, textColor: S, maxLines: 1 },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.type + " · " + m.riskWhy, font: { size: 12 }, textColor: T, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: "风险 " + m.risk, font: { size: 13, weight: "semibold" }, textColor: riskColor(m.risk), maxLines: 1 },
        ],
      },
      unlockRow(m, 12),
      m.isDirect ? { type: "text", text: "⚠️ 当前是直连真实 IP（国内），没走代理", font: { size: 11 }, textColor: RED, maxLines: 1 } : { type: "spacer", length: 0 },
      { type: "spacer" },
    ],
  };
}

function renderLarge(m) {
  const med = renderMedium(m);
  return {
    type: "widget", padding: 14, gap: 6, refreshAfter: refreshAfter(30),
    children: [
      ...med.children,
      { type: "spacer", length: 2 },
      { type: "text", text: "💡 精确欺诈分: 复制 IP 去 scamalytics.com 查", font: { size: 11 }, textColor: S, maxLines: 1 },
      { type: "text", text: "小组件每 30 分钟刷新一次，换节点后等一会儿再看", font: { size: 11 }, textColor: S, maxLines: 2 },
    ],
  };
}

function renderError(msg) {
  return {
    type: "widget", padding: 14, gap: 8,
    children: [
      { type: "text", text: "节点 IP 检测", font: { size: "headline", weight: "bold" }, textColor: "#FF3B30", maxLines: 1 },
      { type: "text", text: msg, font: { size: "caption1" }, textColor: "#666666", maxLines: 3 },
    ],
  };
}

export default async function (ctx) {
  const family = (ctx && ctx.widgetFamily) || "systemMedium";
  try {
    const resp = await ctx.http.get(IP_API, { timeout: 8000 });
    if (!resp || resp.status !== 200) throw new Error("ip-api 返回 HTTP " + (resp && resp.status));
    const j = await resp.json();
    if (!j || j.status !== "success" || !j.query) throw new Error("ip-api 返回的数据无法解析" + (j && j.message ? ": " + j.message : ""));
    const checks = await Promise.all(CHECKS.map((c) => checkOne(ctx, c)));
    const m = buildModel(j, checks);
    if (family.startsWith("accessory")) return renderAccessory(m);
    if (family === "systemSmall") return renderSmall(m);
    if (family === "systemLarge") return renderLarge(m);
    return renderMedium(m);
  } catch (e) {
    const msg = String((e && e.message) || e || "未知错误").slice(0, 80);
    return renderError("请求失败: " + msg);
  }
}
