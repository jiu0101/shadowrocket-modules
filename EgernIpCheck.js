/*
  节点 IP 检测 · Egern 原生版 (定时通知)
  Egern 原生脚本: export default async function(ctx), 用 ctx.http / ctx.notify,
  没有 $httpClient / $notification / $done。
  检测当前代理出口 IP: 归属地、运营商、IP 类型、风险提示,
  并抽查 ChatGPT / Netflix / Disney+ / YouTube 能不能打开。
  数据源: ip-api.com (免费, 无需 key, http 明文是免费版要求),
  解锁抽查直接请求四家官网, 只看 HTTP 状态, 不登录。
  定时: 每天 08:00 自动检测一次 (模块 YAML 里 cron "0 8 * * *"),
  也可以在 Egern 里手动运行这个计划脚本, 随时测当前节点。
  注意: 检测的是脚本请求的出口, 请确认 Egern 已开启且走代理。
  如果结果里国家是中国、运营商是国内宽带, 说明这次请求走了直连,
  不是节点的 IP, 请检查分流后再跑一次。
*/

const TITLE = "🔍 节点 IP 检测";
const IP_API = "http://ip-api.com/json/?fields=status,message,country,countryCode,regionName,city,isp,org,as,query,hosting,proxy,mobile";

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
    if (!resp || resp.status !== 200) return fail("ip-api 返回 HTTP " + (resp && resp.status));

    const j = await resp.json();
    if (!j || j.status !== "success" || !j.query) return fail("ip-api 返回的数据无法解析" + (j && j.message ? ": " + j.message : ""));

    const lines = [];
    lines.push("🌐 IP: " + j.query);
    lines.push("📍 " + (j.country || "—") + " · " + (j.regionName || "") + " " + (j.city || "") + " (" + (j.countryCode || "—") + ")");
    lines.push("🏢 " + (j.isp || "—") + (j.as ? "　" + j.as : ""));

    let type, risk, riskWhy;
    if (j.proxy) { type = "代理 IP（被标记为代理）"; risk = "高"; riskWhy = "IP 被标记为代理"; }
    else if (j.hosting) { type = "机房 IP"; risk = "中"; riskWhy = "机房 IP，部分站点会弹验证"; }
    else if (j.mobile) { type = "移动网络 IP"; risk = "低"; riskWhy = "移动网络 IP 一般较干净"; }
    else { type = "住宅 / 原生 IP（可能）"; risk = "低"; riskWhy = "非机房、非代理"; }
    lines.push("🧬 类型: " + type);
    lines.push("🛡️ 风险: " + risk + "（" + riskWhy + "）");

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
    lines.push("💡 精确欺诈分: 复制上面 IP 去 scamalytics.com 查");

    ctx.notify({ title: TITLE + " · " + dateStr, body: lines.join("\n") });
  } catch (e) {
    fail(String((e && e.message) || e));
  }
}
