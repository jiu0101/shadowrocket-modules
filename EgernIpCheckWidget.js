/*
  节点 IP 检测小组件 · Egern 原生版 (桌面 / 锁屏小组件)
  Egern 原生脚本: export default async function(ctx), 返回 Egern 小组件 JSON（type: 'widget'）。
  检测当前代理出口 IP: 归属地、运营商、IP 类型、风险分,
  并抽查 ChatGPT / Netflix / Disney+ / YouTube 能不能打开。
  数据源: IPPure 我的 IP 信息 API (免费, 无需 Key, https://my.ippure.com/v1/info),
  返回 fraudScore (0-100, 越低越纯净)、isResidential (住宅/机房)、isBroadcast (原生/广播)。
  风险分档: 0-15 极度纯净 / 16-25 纯净 / 26-40 中性 / 41-50 轻度风险 / 51-70 中度风险 / 71-100 极度风险。
  解锁抽查直接请求四家官网, 只看 HTTP 状态, 不登录。
  尺寸: accessory(锁屏) / systemSmall / systemMedium / systemLarge，按 ctx.widgetFamily 自动切换
  刷新: 每 30 分钟 (refreshAfter)
  注意: 检测的是小组件请求的出口, 请确认 Egern 已开启且走代理。
  如果结果里国家是中国、运营商是国内宽带, 说明这次请求走了直连,
  不是节点的 IP, 请检查分流后再看。
  注: IPPure 接口尚处测试阶段, 字段可能变动; IPv6 不计算风险分。
*/

const TITLE = "节点 IP 检测";
const IP_API = "https://my.ippure.com/v1/info";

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

function riskColor(score) {
  if (score == null) return S;
  if (score <= 25) return GREEN;
  if (score <= 50) return ORANGE;
  return RED;
}

function fraudLabel(score) {
  if (score == null || isNaN(score)) return "未知";
  if (score <= 15) return "极度纯净";
  if (score <= 25) return "纯净";
  if (score <= 40) return "中性";
  if (score <= 50) return "轻度风险";
  if (score <= 70) return "中度风险";
  return "极度风险";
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
  const type = j.isResidential === true ? "住宅 IP" : "机房 IP";
  const source = j.isBroadcast === true ? "广播 IP" : "原生 IP";
  const score = j.fraudScore;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return {
    ip: j.ip || "—",
    country: j.country || "—",
    countryCode: j.countryCode || "—",
    place: [j.region, j.city].filter(Boolean).join(" "),
    isp: j.asOrganization || "—",
    as: j.asn != null ? "AS" + j.asn : "",
    type, source, score,
    scoreLabel: fraudLabel(score),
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
          { type: "image", src: "sf-symbol:globe", width: 18, height: 18, color: riskColor(m.score) },
          { type: "spacer", length: 4 },
          { type: "text", text: m.countryCode + " " + m.ip, font: { size: 14, weight: "semibold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 4 },
          { type: "text", text: "风险分 " + (m.score == null ? "—" : m.score), font: { size: 12 }, textColor: S, maxLines: 1 },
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
          { type: "text", text: m.type + " · " + m.source, font: { size: 13 }, textColor: T, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: "风险分 " + (m.score == null ? "—" : m.score), font: { size: 13, weight: "semibold" }, textColor: riskColor(m.score), maxLines: 1 },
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
          { type: "text", text: m.type + " · " + m.source + " · " + m.scoreLabel, font: { size: 12 }, textColor: T, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: "风险分 " + (m.score == null ? "—" : m.score), font: { size: 13, weight: "semibold" }, textColor: riskColor(m.score), maxLines: 1 },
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
      { type: "text", text: "风险分 0-15 极度纯净，71 以上极度风险", font: { size: 11 }, textColor: S, maxLines: 1 },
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
    if (!resp || resp.status !== 200) throw new Error("IPPure 返回 HTTP " + (resp && resp.status));
    const j = await resp.json();
    if (!j || !j.ip) throw new Error("IPPure 返回的数据无法解析");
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
