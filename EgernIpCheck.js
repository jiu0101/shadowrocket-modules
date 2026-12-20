/*
  节点 IP 检测 · Egern 原生版 (定时通知)
  Egern 原生脚本: export default async function(ctx), 用 ctx.http / ctx.notify,
  没有 $httpClient / $notification / $done。
  检测当前代理出口 IP: 归属地、运营商、IP 类型、风险分,
  并抽查 ChatGPT / Netflix / Disney+ / YouTube 能不能打开。
  数据源: IPPure 我的 IP 信息 API (免费, 无需 Key, https://my.ippure.com/v1/info),
  返回 fraudScore (0-100, 越低越纯净)、isResidential (住宅/机房)、isBroadcast (原生/广播)。
  风险分档: 0-15 极度纯净 / 16-25 纯净 / 26-40 中性 / 41-50 轻度风险 / 51-70 中度风险 / 71-100 极度风险。
  解锁抽查直接请求四家官网, 只看 HTTP 状态, 不登录。
  定时: 每天 08:00 自动检测一次 (模块 YAML 里 cron "0 8 * * *"),
  也可以在 Egern 里手动运行这个计划脚本, 随时测当前节点。
  注意: 检测的是脚本请求的出口, 请确认 Egern 已开启且走代理。
  如果结果里国家是中国、运营商是国内宽带, 说明这次请求走了直连,
  不是节点的 IP, 请检查分流后再跑一次。
  注: IPPure 接口尚处测试阶段, 字段可能变动; IPv6 不计算风险分。
*/

const TITLE = "🔍 节点 IP 检测";
const IP_API = "https://my.ippure.com/v1/info";

function fraudLabel(score) {
  if (score == null || isNaN(score)) return "未知";
  if (score <= 15) return "极度纯净";
  if (score <= 25) return "纯净";
  if (score <= 40) return "中性";
  if (score <= 50) return "轻度风险";
  if (score <= 70) return "中度风险";
  return "极度风险";
}

const CHECKS = [
  { name: "ChatGPT", url: "https://chatgpt.com/" },
  { name: "Netflix", url: "https://www.netflix.com/title/80018499" },
  { name: "Disney+", url: "https://www.disneyplus.com/" },
  { name: "YouTube", url: "https://www.youtube.com/" },
];

function withTimeout(promise, ms) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function checkOne(ctx, c) {
  try {
    const resp = await withTimeout(ctx.http.get(c.url), 6000);
    if (!resp) return c.name + " ❓";
    if (resp.status === 200) return c.name + " ✅";
    if (resp.status === 403) return c.name + " ❌";
    return c.name + " ⚠️" + resp.status;
  } catch (_) {
    return c.name + " ❓";
  }
}

export default async function (ctx) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const dateStr = (now.getMonth() + 1) + "月" + now.getDate() + "日 " + pad(now.getHours()) + ":" + pad(now.getMinutes());

  function fail(msg) {
    try { ctx.notify({ title: TITLE + " · " + dateStr, body: "❌ " + msg }); } catch (_) {}
  }

  try {
    const resp = await withTimeout(ctx.http.get(IP_API), 8000);
    if (!resp || resp.status !== 200) return fail("IPPure 返回 HTTP " + (resp && resp.status));

    const j = await resp.json();
    if (!j || !j.ip) return fail("IPPure 返回的数据无法解析");

    const lines = [];
    lines.push("🌐 IP: " + j.ip);
    lines.push("📍 " + (j.country || "—") + " · " + (j.region || "") + " " + (j.city || "") + " (" + (j.countryCode || "—") + ")");
    lines.push("🏢 " + (j.asOrganization || "—") + (j.asn != null ? "　AS" + j.asn : ""));

    const type = j.isResidential === true ? "住宅 IP" : "机房 IP";
    const source = j.isBroadcast === true ? "广播 IP" : "原生 IP";
    const score = j.fraudScore;
    lines.push("🧬 类型: " + type + " · " + source);
    lines.push("🛡️ 风险分: " + (score == null ? "— (IPv6 无评分)" : score + "（" + fraudLabel(score) + "）"));

    if (j.countryCode === "CN") {
      lines.push("⚠️ 当前是直连真实 IP（国内），没走代理，上面不是节点的检测结果");
    }

    const results = await Promise.all(CHECKS.map((c) => checkOne(ctx, c)));
    const order = ["ChatGPT", "Netflix", "Disney+", "YouTube"];
    results.sort((a, b) => order.indexOf(a.split(" ")[0]) - order.indexOf(b.split(" ")[0]));
    lines.push("🔓 解锁: " + results.join("　"));
    if (results.some((r) => r.indexOf("ChatGPT ❌") === 0)) {
      lines.push("⚠️ ChatGPT 打不开，这个节点 IP 可能已被风控，换节点再试");
    }

    ctx.notify({ title: TITLE + " · " + dateStr, body: lines.join("\n") });
  } catch (e) {
    fail(String((e && e.message) || e));
  }
}
