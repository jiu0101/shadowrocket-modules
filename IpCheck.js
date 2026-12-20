/*
  节点 IP 检测 · 通知推送版 (Surge / Shadowrocket 通用 cron)
  检测当前代理出口 IP: 归属地、运营商、IP 类型、风险提示,
  并抽查 ChatGPT / Netflix / Disney+ / YouTube 能不能打开。
  数据源: ip-api.com (免费, 无需 key, http 明文是免费版要求),
  解锁抽查直接请求四家官网, 只看 HTTP 状态, 不登录。
  参数(argument, 都可省略, 用 & 连接):
    icon=magnifyingglass  SF Symbol 图标
    color=#22C55E         图标颜色
  每天 08:00 自动检测一次 (cronexp "0 8 * * *"),
  也可以在模块里点这条脚本手动运行, 随时测当前节点。
  注意: 检测的是脚本请求的出口, 请确认已开启代理且全局路由为“配置”。
  如果结果里国家是中国、运营商是国内宽带, 说明这次请求走了直连,
  不是节点的 IP, 请检查分流后再跑一次。
*/

const TITLE = "🔍 节点 IP 检测";
const HTTP_TIMEOUT = 8; // 秒
const CHECK_TIMEOUT = 6; // 秒, 解锁抽查
const ERROR_ICON = "exclamationmark.triangle.fill";
const ERROR_COLOR = "#EF4444";

const params = parseArgs(typeof $argument === "string" ? $argument : "");
const ICON = params.icon || "magnifyingglass";
const COLOR = params.color || "#22C55E";

const IP_API = "http://ip-api.com/json/?fields=status,message,country,countryCode,regionName,city,isp,org,as,query,hosting,proxy,mobile";

const CHECKS = [
  { name: "ChatGPT", url: "https://chatgpt.com/" },
  { name: "Netflix", url: "https://www.netflix.com/title/80018499" },
  { name: "Disney+", url: "https://www.disneyplus.com/" },
  { name: "YouTube", url: "https://www.youtube.com/" },
];

function parseArgs(str) {
  const out = {};
  for (const pair of str.split("&")) {
    const idx = pair.indexOf("=");
    if (idx < 0) continue;
    let value = pair.slice(idx + 1);
    try { value = decodeURIComponent(value); } catch (_) {}
    out[pair.slice(0, idx).trim()] = value.trim();
  }
  return out;
}

function fail(msg) {
  $notification.post(TITLE, "", "❌ " + msg);
  $done();
}

function checkOne(c, done) {
  $httpClient.get({ url: c.url, timeout: CHECK_TIMEOUT }, (error, response, _data) => {
    let mark = "❓";
    if (!error && response) {
      if (response.status === 200) mark = "✅";
      else if (response.status === 403) mark = "❌";
      else mark = "⚠️" + response.status;
    }
    done(c.name + " " + mark);
  });
}

$httpClient.get({ url: IP_API, timeout: HTTP_TIMEOUT }, (error, response, data) => {
  try {
    if (error) return fail("请求失败: " + error);
    if (!response || response.status !== 200) return fail("ip-api 返回 HTTP " + (response && response.status));

    let j;
    try { j = JSON.parse(data); } catch (_) {}
    if (!j || j.status !== "success" || !j.query) return fail("ip-api 返回的数据无法解析" + (j && j.message ? ": " + j.message : ""));

    const lines = [];
    lines.push("🌐 IP: " + j.query);
    lines.push("📍 " + (j.country || "—") + " · " + (j.regionName || "") + " " + (j.city || "") + " (" + (j.countryCode || "—") + ")");
    lines.push("🏢 " + (j.isp || "—") + (j.as ? "　" + j.as : ""));

    // IP 类型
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

    // 解锁抽查: 四个并行跑, 都回来再推送
    const results = [];
    let finished = 0;
    CHECKS.forEach((c) => {
      checkOne(c, (text) => {
        results.push(text);
        finished++;
        if (finished === CHECKS.length) {
          results.sort((a, b) => {
            const order = ["ChatGPT", "Netflix", "Disney+", "YouTube"];
            return order.indexOf(a.split(" ")[0]) - order.indexOf(b.split(" ")[0]);
          });
          lines.push("🔓 解锁: " + results.join("　"));
          // ChatGPT 被 403 就把风险抬到高
          if (results.some((r) => r.indexOf("ChatGPT ❌") === 0)) {
            lines.push("⚠️ ChatGPT 打不开，这个节点 IP 可能已被风控，换节点再试");
          }
          lines.push("💡 精确欺诈分: 复制上面 IP 去 scamalytics.com 查");
          const d = new Date();
          const dateStr = (d.getMonth() + 1) + "月" + d.getDate() + "日 " +
            String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
          $notification.post(TITLE + " · " + dateStr, "", lines.join("\n"));
          $done();
        }
      });
    });
    return;
  } catch (e) {
    fail(String((e && e.message) || e));
  }
});
