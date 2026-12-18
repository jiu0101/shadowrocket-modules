/*
  汇率 · 通知推送版 (Surge / Shadowrocket 通用 cron)
  数据源: Frankfurter (欧洲央行参考价, 免费, 无需 key)
  https://api.frankfurter.dev/v1/latest?base=CNY
  参数(argument, 都可省略, 用 & 连接):
    currencies=USD,EUR,JPY,HKD,GBP,KRW,AUD   要显示的货币代码 (默认这 7 种)
    icon=arrow.left.arrow.right               SF Symbol 图标
    color=#22C55E                             图标颜色
  每天 08:00 定时推送通知 (cronexp "0 8 * * *")
  注意: 新台币 TWD 不在欧洲央行参考价里, 加了也显示暂无; 汇率按工作日更新, 周末显示周五的价
*/

const DEFAULT_CURRENCIES = ["USD", "EUR", "JPY", "HKD", "GBP", "KRW", "AUD"];
const TITLE = "💱 汇率";
const HTTP_TIMEOUT = 10; // 秒
const ERROR_ICON = "exclamationmark.triangle.fill";
const ERROR_COLOR = "#EF4444";

// 货币代码 -> [中文名, 国旗, 每 100 单位显示]
const META = {
  USD: ["美元", "🇺🇸", false], EUR: ["欧元", "🇪🇺", false], JPY: ["日元", "🇯🇵", true],
  HKD: ["港币", "🇭🇰", false], GBP: ["英镑", "🇬🇧", false], KRW: ["韩元", "🇰🇷", true],
  AUD: ["澳元", "🇦🇺", false], CAD: ["加元", "🇨🇦", false], CHF: ["瑞郎", "🇨🇭", false],
  SGD: ["新币", "🇸🇬", false], NZD: ["纽元", "🇳🇿", false], TWD: ["新台币", "🇹🇼", false],
  CNY: ["人民币", "🇨🇳", false], THB: ["泰铢", "🇹🇭", false], MYR: ["林吉特", "🇲🇾", false],
  IDR: ["印尼盾", "🇮🇩", true], VND: ["越南盾", "🇻🇳", true], INR: ["卢比", "🇮🇳", false],
  RUB: ["卢布", "🇷🇺", false], BRL: ["雷亚尔", "🇧🇷", false], MXN: ["比索", "🇲🇽", false],
};

const params = parseArgs(typeof $argument === "string" ? $argument : "");
const ICON = params.icon || "arrow.left.arrow.right";
const COLOR = params.color || "#22C55E";
const codes = (params.currencies || "")
  .split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
const list = codes.length ? codes : DEFAULT_CURRENCIES;
const symbols = list.join(",");

const LATEST_URL = "https://api.frankfurter.dev/v1/latest?base=CNY&symbols=" + encodeURIComponent(symbols);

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

// 1 外币 = 多少人民币 (rate 是 1 人民币 = 多少外币)
function perCNY(rate) {
  return rate > 0 ? 1 / rate : null;
}

function fmt(n) {
  return Number(n).toFixed(2);
}

// 从最新汇率日期往前推一个工作日 (跳过周六周日)
function prevBusinessDay(dateStr) {
  const d = new Date(dateStr + "T12:00:00");
  if (isNaN(d.getTime())) return null;
  do {
    d.setDate(d.getDate() - 1);
  } while (d.getDay() === 0 || d.getDay() === 6);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
}

function changeText(todayPer, yestPer) {
  if (todayPer == null || yestPer == null || yestPer === 0) return "";
  const pct = (todayPer - yestPer) / yestPer * 100;
  if (Math.abs(pct) < 0.005) return "　持平";
  return (pct > 0 ? "　▲" : "　▼") + Math.abs(pct).toFixed(2) + "%";
}

$httpClient.get({ url: LATEST_URL, timeout: HTTP_TIMEOUT }, (error, response, data) => {
  try {
    if (error) return fail("请求失败: " + error);
    if (!response || response.status !== 200) return fail("汇率接口返回 HTTP " + (response && response.status));

    let j;
    try { j = JSON.parse(data); } catch (_) {}
    const rates = j && j.rates;
    if (!rates) return fail("汇率接口返回的数据无法解析");

    const rateDate = j.date || "";
    const prevDate = prevBusinessDay(rateDate);
    const histUrl = prevDate
      ? "https://api.frankfurter.dev/v1/" + prevDate + "?base=CNY&symbols=" + encodeURIComponent(symbols)
      : null;

    const build = (prevRates) => {
      const lines = [];
      for (const code of list) {
        const meta = META[code] || [code, "💱", false];
        const rate = rates[code];
        if (rate == null) {
          lines.push(meta[1] + " " + meta[0] + " " + code + "　暂无");
          continue;
        }
        const per = perCNY(rate);
        const unit = meta[2] ? 100 : 1;
        const prevPer = prevRates && prevRates[code] != null ? perCNY(prevRates[code]) : null;
        lines.push(meta[1] + " " + meta[0] + " " + code + "　" + unit + " = ¥" + fmt(per * unit) + changeText(per, prevPer));
      }
      lines.push("——");
      lines.push("📅 汇率日期 " + (rateDate || "—") + " · 欧洲央行参考价, 每工作日更新");
      const week = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
      const d = new Date();
      const dateStr = (d.getMonth() + 1) + "月" + d.getDate() + "日 " + week[d.getDay()];
      $notification.post(TITLE + " · " + dateStr, "", lines.join("\n"));
      $done();
    };

    // 再查上一个工作日的价, 算涨跌; 查不到也不影响主推送
    if (!histUrl) return build(null);
    $httpClient.get({ url: histUrl, timeout: HTTP_TIMEOUT }, (_e2, _r2, data2) => {
      let prevRates = null;
      try {
        const j2 = JSON.parse(data2);
        prevRates = j2 && j2.rates;
      } catch (_) {}
      build(prevRates);
    });
    return;
  } catch (e) {
    fail(String((e && e.message) || e));
  }
});
