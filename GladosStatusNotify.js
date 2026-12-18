/*
  GLaDOS 流量 / 到期 · 通知推送版 (Surge / Shadowrocket 通用 cron)
  显示: 剩余天数、到期日期、今日已用流量
  用签到模块抓到的同一个 Cookie (存在 Surge 本机, 不上传 GitHub),
  所以要先装 GLaDOS 自动签到模块并登录抓过凭据才能用。
  接口: GET /api/user/status (leftDays / email / vip)
        GET /api/user/traffic (data.today, 单位字节)
  参数(argument, 都可省略):
    icon=antenna.radiowaves.left.and.right&color=#8B5CF6
  每天 08:00 定时推送通知 (cronexp "0 8 * * *")
*/

const TITLE = "🚀 GLaDOS";
const COOKIE_KEY = "glados_cookie";
const ORIGIN_KEY = "glados_origin";
const DEFAULT_ORIGIN = "https://glados.rocks";

const params = parseArgs(typeof $argument === "string" ? $argument : "");
const ICON = params.icon || "antenna.radiowaves.left.and.right";
const COLOR = params.color || "#8B5CF6";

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
function read(key) {
  try { return $persistentStore.read(key); } catch (_) { return null; }
}
function fail(msg) {
  $notification.post(TITLE, "", "❌ " + msg);
  $done();
}
function fmtGB(bytes) {
  const gb = Number(bytes) / 1024 / 1024 / 1024;
  if (!isFinite(gb) || gb < 0) return "—";
  return gb.toFixed(2) + " GB";
}
function fmtDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

const cookie = read(COOKIE_KEY);
const origin = read(ORIGIN_KEY) || DEFAULT_ORIGIN;
if (!cookie) {
  fail("还没抓到 Cookie, 请先装 GLaDOS 签到模块, 登录一次 glados.rocks 并刷新");
} else {
  const headers = {
    "Cookie": cookie,
    "Referer": origin + "/console",
    "Origin": origin,
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  };
  $httpClient.get({ url: origin + "/api/user/status", headers: headers, timeout: 10 }, (e1, r1, d1) => {
    if (e1) return fail("状态请求失败: " + e1);
    let status = null;
    try { status = JSON.parse(d1); } catch (_) {}
    const data = status && status.data;
    if (!data) return fail("状态接口返回异常, Cookie 可能已失效, 请重新登录抓一次");
    const leftDays = parseFloat(data.leftDays);
    const lines = [];
    if (isFinite(leftDays)) {
      const expire = new Date();
      expire.setDate(expire.getDate() + Math.floor(leftDays));
      lines.push("剩余 " + Math.floor(leftDays) + " 天　到期 " + fmtDate(expire));
    }
    if (data.email) lines.push("账号 " + data.email);
    if (data.vip != null) lines.push("套餐 VIP " + data.vip);
    $httpClient.get({ url: origin + "/api/user/traffic", headers: headers, timeout: 10 }, (e2, _r2, d2) => {
      let today = null;
      try { today = JSON.parse(d2).data.today; } catch (_) {}
      lines.push("今日已用 " + fmtGB(today));
      $notification.post(TITLE, "", lines.join("\n"));
      $done();
    });
  });
}
