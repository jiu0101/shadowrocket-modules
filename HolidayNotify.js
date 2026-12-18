/*
  节假日倒计时 · 通知推送版 (Surge / Shadowrocket 通用 cron)
  纯本地计算, 不联网, 每天自动更新
  假期按国务院办公厅 2027 年放假安排 (国办发明电〔2026〕10 号):
    元旦 1/1-1/3 (3天) / 春节 2/5-2/13 (9天, 除夕2/5, 初一2/6)
    清明 4/3-4/5 (3天) / 劳动节 5/1-5/5 (5天)
    端午 6/9 (1天) / 中秋 9/15 (1天) / 国庆 10/1-10/7 (7天)
  参数(argument, 都可省略, 用 & 连接):
    icon=calendar& color=#F59E0B
  每天 08:00 定时推送通知 (cronexp "0 8 * * *")
*/

const TITLE = "📅 节假日倒计时";
const ERROR_ICON = "exclamationmark.triangle.fill";
const ERROR_COLOR = "#EF4444";

const params = parseArgs(typeof $argument === "string" ? $argument : "");
const ICON = params.icon || "calendar";
const COLOR = params.color || "#F59E0B";

// [名称, 开始日期, 结束日期, 放假天数, 备注]
// 开始日期就是倒计时的目标日; 圣诞节不是法定假, 只作提醒
const HOLIDAYS = [
  ["🎄 圣诞节", "2026-12-25", "2026-12-25", 1, ""],
  ["🎉 元旦", "2027-01-01", "2027-01-03", 3, "放3天"],
  ["🧧 春节", "2027-02-05", "2027-02-13", 9, "除夕2/5, 放9天"],
  ["🌿 清明节", "2027-04-03", "2027-04-05", 3, "放3天"],
  ["💪 劳动节", "2027-05-01", "2027-05-05", 5, "放5天"],
  ["🐲 端午节", "2027-06-09", "2027-06-09", 1, "放1天"],
  ["🌕 中秋节", "2027-09-15", "2027-09-15", 1, "放1天"],
  ["🇨🇳 国庆节", "2027-10-01", "2027-10-07", 7, "放7天"],
  ["🎉 元旦", "2028-01-01", "2028-01-03", 3, "放3天"],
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

function parseDate(s) {
  const p = s.split("-");
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function fmtDate(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

try {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const DAY = 24 * 60 * 60 * 1000;

  const upcoming = [];
  for (const h of HOLIDAYS) {
    const start = parseDate(h[1]);
    const end = parseDate(h[2]);
    const days = Math.round((start - today) / DAY);
    const left = Math.round((end - today) / DAY);
    if (left < 0) continue; // 已过完
    upcoming.push({ name: h[0], start: start, end: end, days: days, left: left, total: h[3], note: h[4] });
  }
  upcoming.sort((a, b) => a.days - b.days);
  const next3 = upcoming.slice(0, 5);

  if (next3.length === 0) {
    $notification.post(TITLE, "", "暂无节假日数据, 请更新脚本");
    $done();
  } else {
    const lines = next3.map((h) => {
      const dateStr = fmtDate(h.start) + (h.end > h.start ? "~" + fmtDate(h.end) : "");
      if (h.days < 0) {
        // 正在放假中
        return h.name + "　放假中, 还剩" + (h.left + 1) + "天　" + dateStr;
      }
      if (h.days === 0) {
        return h.name + "　就是今天!　" + dateStr;
      }
      return h.name + "　还有" + h.days + "天　" + dateStr + (h.note ? "　" + h.note : "");
    });
    const pad = (n) => String(n).padStart(2, "0");
    $notification.post(TITLE + " · " + pad(now.getMonth() + 1) + "-" + pad(now.getDate()), "", lines.join("\n"));
    $done();
  }
} catch (e) {
  $notification.post(TITLE, "", "❌ " + String((e && e.message) || e));
  $done();
}
