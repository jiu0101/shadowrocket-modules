/*
  节假日倒计时 · Egern 原生版 (定时通知)
  Egern 原生脚本: export default async function(ctx), 用 ctx.notify 推送通知。
  纯本地计算, 不联网。
  假期按国务院办公厅 2027 年放假安排 (国办发明电〔2026〕10 号):
    元旦 1/1-1/3 (3天) / 春节 2/5-2/13 (9天, 除夕2/5, 初一2/6)
    清明 4/3-4/5 (3天) / 劳动节 5/1-5/5 (5天)
    端午 6/9 (1天) / 中秋 9/15 (1天) / 国庆 10/1-10/7 (7天)
  数据覆盖到 2028 年元旦；国务院出新的放假安排后需更新 HOLIDAYS。
  定时: 每天 07:00 推送一次 (模块 YAML 里 cron "0 7 * * *")
*/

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

const DAY = 24 * 60 * 60 * 1000;
const TITLE = "📅 节假日倒计时";

function parseDate(s) {
  const p = s.split("-");
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function fmtDate(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

export default async function (ctx) {
  try {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const pad = (n) => String(n).padStart(2, "0");
    const dateStr = pad(now.getMonth() + 1) + "-" + pad(now.getDate());

    const upcoming = [];
    for (const h of HOLIDAYS) {
      const start = parseDate(h[1]);
      const end = parseDate(h[2]);
      const days = Math.round((start - today) / DAY);
      const left = Math.round((end - today) / DAY);
      if (left < 0) continue; // 已过完
      upcoming.push({ name: h[0], start, end, days, left, total: h[3], note: h[4] });
    }
    upcoming.sort((a, b) => a.days - b.days);
    const next5 = upcoming.slice(0, 5);

    if (next5.length === 0) {
      ctx.notify({ title: TITLE + " · " + dateStr, body: "暂无节假日数据, 请更新脚本" });
      return;
    }

    const lines = next5.map((h) => {
      const range = fmtDate(h.start) + (h.end > h.start ? "~" + fmtDate(h.end) : "");
      if (h.days < 0) return h.name + "　放假中, 还剩" + (h.left + 1) + "天　" + range;
      if (h.days === 0) return h.name + "　就是今天!　" + range;
      return h.name + "　还有" + h.days + "天　" + range + (h.note ? "　" + h.note : "");
    });
    ctx.notify({ title: TITLE + " · " + dateStr, body: lines.join("\n") });
  } catch (e) {
    ctx.notify({ title: TITLE, body: "❌ " + String((e && e.message) || e) });
  }
}
