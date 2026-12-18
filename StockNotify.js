/*
  美股每天涨跌行情 · 通知推送版 (Surge / Shadowrocket 通用 cron)
  显示: QQQM、VOO、美光、博通、甲骨文、英伟达、台积电、诺基亚、可口可乐、
        微软、谷歌、苹果、特斯拉、Meta 的现价、涨跌额和涨跌幅
  数据源: 东财 push2 批量接口, 免 key, 一次请求拿全部 14 只
    https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=...&fields=f12,f14,f2,f3,f4
    f2 现价, f3 涨跌幅 %, f4 涨跌额, f12 代码, f14 中文名
    已实测验证: AAPL 328.73 +2.16 +0.66%, MSFT 439.2 +16.91 +4.0%,
    NVDA 137.77 +14.49 +11.75% (2026-12-18 查到的数据)
  注意: 东财这个接口是延时行情 (约 15 分钟延迟), 不是逐笔实时,
  盘中看大概涨跌够用, 盘后显示的是当日收盘涨跌。
  交易所代码: 105 纳斯达克, 106 纽交所, 107 美交所 (VOO 是美交所 ETF, 用 107)。
  写错交易所代码接口就返回空, 之前台积电/诺基亚/可口可乐/甲骨文就是这么丢的。
  参数(argument, 都可省略):
    icon=chart.line.uptrend.xyaxis&color=#10B981
  每天 08:00 定时推送通知 (cronexp "0 8 * * *")
*/

const TITLE = "📈 美股行情";
const SYMBOLS = [
  // [代码, 中文名, 东财交易所代码: 105 纳斯达克 / 106 纽交所 / 107 美交所]
  ["QQQM", "纳斯达克100ETF", "105"],
  ["VOO", "标普500ETF", "107"],
  ["MU", "美光", "105"],
  ["AVGO", "博通", "105"],
  ["ORCL", "甲骨文", "106"],
  ["NVDA", "英伟达", "105"],
  ["TSM", "台积电", "106"],
  ["NOK", "诺基亚", "106"],
  ["KO", "可口可乐", "106"],
  ["MSFT", "微软", "105"],
  ["GOOGL", "谷歌", "105"],
  ["AAPL", "苹果", "105"],
  ["TSLA", "特斯拉", "105"],
  ["META", "Meta", "105"],
];

const params = parseArgs(typeof $argument === "string" ? $argument : "");
const ICON = params.icon || "chart.line.uptrend.xyaxis";
const COLOR = params.color || "#10B981";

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
function fmt(n, digits) {
  const v = Number(n);
  if (!isFinite(v)) return "—";
  return v.toFixed(digits == null ? 2 : digits);
}
function signed(n, digits) {
  const v = Number(n);
  if (!isFinite(v)) return "—";
  return (v > 0 ? "+" : "") + v.toFixed(digits == null ? 2 : digits);
}

const secids = SYMBOLS.map((s) => s[2] + "." + s[0]).join(",");
const url = "https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=" + secids + "&fields=f12,f14,f2,f3,f4";
$httpClient.get({ url: url, timeout: 10 }, (error, response, data) => {
  if (error) {
    $notification.post(TITLE, "", "❌ 请求失败: " + error);
    $done();
    return;
  }
  let json = null;
  try { json = JSON.parse(data); } catch (_) {}
  const diff = json && json.data && json.data.diff;
  if (!Array.isArray(diff) || diff.length === 0) {
    $notification.post(TITLE, "", "❌ 接口返回的数据无法解析");
    $done();
    return;
  }
  const byCode = {};
  for (const item of diff) byCode[item.f12] = item;
  const lines = [];
  for (const [code, name] of SYMBOLS) {
    const item = byCode[code];
    if (!item || item.f2 == null) {
      lines.push(code + " " + name + "　—");
      continue;
    }
    const pct = Number(item.f3);
    const arrow = pct > 0 ? "▲" : pct < 0 ? "▼" : "—";
    lines.push(code + " " + (item.f14 || name) + "　" + fmt(item.f2) + "　" + arrow + " " + signed(item.f4) + " (" + signed(pct) + "%)");
  }
  $notification.post(TITLE, "", lines.join("\n"));
  $done();
});
