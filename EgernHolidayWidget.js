/*
  节假日倒计时小组件 · Egern 原生版 (桌面 / 锁屏小组件)
  Egern 原生脚本: export default async function(ctx), 返回 Egern 小组件 JSON（type: 'widget'）。
  纯本地计算, 不联网。
  假期按国务院办公厅 2027 年放假安排 (国办发明电〔2026〕10 号):
    元旦 1/1-1/3 (3天) / 春节 2/5-2/13 (9天, 除夕2/5, 初一2/6)
    清明 4/3-4/5 (3天) / 劳动节 5/1-5/5 (5天)
    端午 6/9 (1天) / 中秋 9/15 (1天) / 国庆 10/1-10/7 (7天)
  数据覆盖到 2028 年元旦；国务院出新的放假安排后需更新 HOLIDAYS。
  尺寸: accessory(锁屏) / systemSmall / systemMedium / systemLarge，按 ctx.widgetFamily 自动切换
  刷新: 每天 00:05 (refreshAfter)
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
const T = { light: "#1C1C1E", dark: "#F2F2F7" };
const S = { light: "#8E8E93", dark: "#AEAEB2" };
const RED = { light: "#FF3B30", dark: "#FF6B62" };

function parseDate(s) {
  const p = s.split("-");
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function fmtDate(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function dateRange(h) {
  const s = fmtDate(h.start);
  return h.end > h.start ? s + "~" + fmtDate(h.end) : s;
}

function statusText(h) {
  if (h.days < 0) return "放假中, 还剩" + (h.left + 1) + "天";
  if (h.days === 0) return "就是今天!";
  return "还有" + h.days + "天";
}

function upcomingList() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const list = [];
  for (const h of HOLIDAYS) {
    const start = parseDate(h[1]);
    const end = parseDate(h[2]);
    const days = Math.round((start - today) / DAY);
    const left = Math.round((end - today) / DAY);
    if (left < 0) continue; // 已过完
    list.push({ name: h[0], start, end, days, left, total: h[3], note: h[4] });
  }
  list.sort((a, b) => a.days - b.days);
  return list;
}

function nextMidnight() {
  const t = new Date();
  t.setDate(t.getDate() + 1);
  t.setHours(0, 5, 0, 0);
  return t.toISOString();
}

function holidayRow(h, nameSize, daySize) {
  return {
    type: "stack", direction: "row", alignItems: "center",
    children: [
      { type: "text", text: h.name, font: { size: nameSize }, textColor: T, maxLines: 1 },
      { type: "spacer" },
      { type: "text", text: dateRange(h), font: { size: 12 }, textColor: S, maxLines: 1 },
      { type: "spacer", length: 10 },
      { type: "text", text: statusText(h), font: { size: daySize, weight: "semibold" }, textColor: h.days <= 0 ? RED : T, maxLines: 1 },
    ],
  };
}

function renderAccessory(list) {
  const h = list[0];
  if (!h) {
    return {
      type: "widget", padding: 0,
      children: [{ type: "text", text: "暂无假期", font: { size: 13 }, textColor: S, maxLines: 1 }],
    };
  }
  return {
    type: "widget", padding: 0,
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: h.name, font: { size: 14, weight: "semibold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 4 },
          { type: "text", text: statusText(h), font: { size: 13 }, textColor: h.days <= 0 ? RED : S, maxLines: 1 },
        ],
      },
    ],
  };
}

function renderSmall(list) {
  const h = list[0];
  if (!h) {
    return {
      type: "widget", padding: 14, refreshAfter: nextMidnight(),
      children: [{ type: "text", text: "暂无节假日数据, 请更新脚本", font: { size: 14 }, textColor: S, maxLines: 3 }],
    };
  }
  const rows = [];
  for (let i = 1; i < 3 && list[i]; i++) {
    rows.push({ type: "spacer", length: 8 });
    rows.push(holidayRow(list[i], 15, 15));
  }
  return {
    type: "widget",
    padding: 14,
    refreshAfter: nextMidnight(),
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: h.name, font: { size: 17, weight: "semibold" }, textColor: T, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: dateRange(h), font: { size: 12 }, textColor: S, maxLines: 1 },
        ],
      },
      { type: "spacer", length: 6 },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: statusText(h), font: { size: 30, weight: "bold" }, textColor: h.days <= 0 ? RED : T, maxLines: 1 },
          { type: "spacer" },
          h.note ? { type: "text", text: h.note, font: { size: 13 }, textColor: S, maxLines: 1 } : { type: "spacer", length: 0 },
        ],
      },
      ...rows,
      { type: "spacer" },
    ],
  };
}

function renderMedium(list) {
  if (list.length === 0) {
    return {
      type: "widget", padding: 14, refreshAfter: nextMidnight(),
      children: [{ type: "text", text: "暂无节假日数据, 请更新脚本", font: { size: 14 }, textColor: S, maxLines: 3 }],
    };
  }
  const h = list[0];
  const rows = [];
  for (let i = 1; i < 5 && list[i]; i++) {
    rows.push({ type: "spacer", length: 7 });
    rows.push(holidayRow(list[i], 15, 15));
  }
  return {
    type: "widget",
    padding: 12,
    gap: 2,
    refreshAfter: nextMidnight(),
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: "📅 下一个假期", font: { size: 13, weight: "semibold" }, textColor: S, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: dateRange(h), font: { size: 12 }, textColor: S, maxLines: 1 },
        ],
      },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: h.name, font: { size: 22, weight: "bold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 10 },
          { type: "text", text: statusText(h), font: { size: 22, weight: "bold" }, textColor: h.days <= 0 ? RED : T, maxLines: 1 },
          { type: "spacer" },
          h.note ? { type: "text", text: h.note, font: { size: 12 }, textColor: S, maxLines: 1 } : { type: "spacer", length: 0 },
        ],
      },
      ...rows,
      { type: "spacer" },
    ],
  };
}

function renderLarge(list) {
  if (list.length === 0) {
    return {
      type: "widget", padding: 14, refreshAfter: nextMidnight(),
      children: [{ type: "text", text: "暂无节假日数据, 请更新脚本", font: { size: 14 }, textColor: S, maxLines: 3 }],
    };
  }
  const h = list[0];
  const rows = [];
  for (let i = 1; i < 7 && list[i]; i++) {
    rows.push({ type: "spacer", length: 8 });
    rows.push(holidayRow(list[i], 16, 16));
  }
  return {
    type: "widget",
    padding: 14,
    gap: 2,
    refreshAfter: nextMidnight(),
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: "📅 节假日倒计时", font: { size: 14, weight: "semibold" }, textColor: S, maxLines: 1 },
          { type: "spacer" },
        ],
      },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: h.name, font: { size: 28, weight: "bold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 12 },
          { type: "text", text: statusText(h), font: { size: 28, weight: "bold" }, textColor: h.days <= 0 ? RED : T, maxLines: 1 },
          { type: "spacer" },
          { type: "text", text: dateRange(h) + (h.note ? "  " + h.note : ""), font: { size: 13 }, textColor: S, maxLines: 1 },
        ],
      },
      ...rows,
      { type: "spacer" },
    ],
  };
}

function renderError(msg) {
  return {
    type: "widget",
    padding: 14,
    gap: 8,
    children: [
      { type: "text", text: "节假日倒计时", font: { size: "headline", weight: "bold" }, textColor: "#FF3B30", maxLines: 1 },
      { type: "text", text: msg, font: { size: "caption1" }, textColor: "#666666", maxLines: 3 },
    ],
  };
}

export default async function (ctx) {
  const family = (ctx && ctx.widgetFamily) || "systemMedium";
  try {
    const list = upcomingList();
    if (family.startsWith("accessory")) return renderAccessory(list);
    if (family === "systemSmall") return renderSmall(list);
    if (family === "systemLarge") return renderLarge(list);
    return renderMedium(list);
  } catch (e) {
    const msg = String((e && e.message) || e || "未知错误").slice(0, 80);
    return renderError("计算失败: " + msg);
  }
}
