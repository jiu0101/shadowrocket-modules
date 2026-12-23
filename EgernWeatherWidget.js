/*
  天气小组件 · Egern 原生版 (桌面 / 锁屏小组件)
  Egern 原生脚本: export default async function(ctx), 没有 $httpClient / $persistentStore / $notification / $done,
  只能用 ctx.http / ctx.env；返回 Egern 小组件 JSON（type: 'widget'）。
  数据源: Open-Meteo (免费, 无需 key), 空气质量同为 Open-Meteo
  https://api.open-meteo.com/v1/forecast
  https://air-quality-api.open-meteo.com/v1/air-quality
  尺寸: accessory(锁屏) / systemSmall / systemMedium / systemLarge，按 ctx.widgetFamily 自动切换
  位置: 默认 30.68, 120.61 (桐乡), 可在模块的环境变量里改 LATITUDE / LONGITUDE / CITY
  刷新: 每 30 分钟 (refreshAfter)
  未来一小时降水: minutely_15 每 15 分钟一个点 (现在/15/30/45/60 分钟),
  有雨时中尺寸用降水提示 + 强度条代替 7 天预报, 大尺寸在逐小时上方加一段降水提示。
  注意: Open-Meteo 是 15 分钟一格, 没有苹果天气那种分钟级雷达,
  临界的毛毛雨 (比如 0.1mm 那种) 可能报不出来, 明天中午那种 0.2mm 的能报出来。
*/

const DEFAULT_LAT = "30.68";
const DEFAULT_LON = "120.61";
const DEFAULT_CITY = "桐乡";

// WMO 天气代码 -> [中文, SF Symbol, 颜色]
const WMO = {
  0: ["晴", "sf-symbol:sun.max.fill", "#F5A623"],
  1: ["大部晴", "sf-symbol:cloud.sun.fill", "#F5A623"],
  2: ["多云", "sf-symbol:cloud.sun.fill", "#F5A623"],
  3: ["阴", "sf-symbol:cloud.fill", "#8E8E93"],
  45: ["雾", "sf-symbol:cloud.fog.fill", "#8E8E93"],
  48: ["雾凇", "sf-symbol:cloud.fog.fill", "#8E8E93"],
  51: ["毛毛雨", "sf-symbol:cloud.drizzle.fill", "#4DA6F0"],
  53: ["毛毛雨", "sf-symbol:cloud.drizzle.fill", "#4DA6F0"],
  55: ["毛毛雨", "sf-symbol:cloud.drizzle.fill", "#4DA6F0"],
  56: ["冻毛毛雨", "sf-symbol:cloud.sleet.fill", "#4DA6F0"],
  57: ["冻毛毛雨", "sf-symbol:cloud.sleet.fill", "#4DA6F0"],
  61: ["小雨", "sf-symbol:cloud.rain.fill", "#4DA6F0"],
  63: ["中雨", "sf-symbol:cloud.rain.fill", "#4DA6F0"],
  65: ["大雨", "sf-symbol:cloud.heavyrain.fill", "#2E86DE"],
  66: ["冻雨", "sf-symbol:cloud.sleet.fill", "#4DA6F0"],
  67: ["冻雨", "sf-symbol:cloud.sleet.fill", "#4DA6F0"],
  71: ["小雪", "sf-symbol:cloud.snow.fill", "#A0D8FF"],
  73: ["中雪", "sf-symbol:cloud.snow.fill", "#A0D8FF"],
  75: ["大雪", "sf-symbol:cloud.snow.fill", "#A0D8FF"],
  77: ["雪粒", "sf-symbol:cloud.snow.fill", "#A0D8FF"],
  80: ["阵雨", "sf-symbol:cloud.rain.fill", "#4DA6F0"],
  81: ["阵雨", "sf-symbol:cloud.rain.fill", "#4DA6F0"],
  82: ["暴雨", "sf-symbol:cloud.heavyrain.fill", "#2E86DE"],
  85: ["阵雪", "sf-symbol:cloud.snow.fill", "#A0D8FF"],
  86: ["阵雪", "sf-symbol:cloud.snow.fill", "#A0D8FF"],
  95: ["雷阵雨", "sf-symbol:cloud.bolt.rain.fill", "#7D5FFF"],
  96: ["冰雹雷阵雨", "sf-symbol:cloud.bolt.rain.fill", "#7D5FFF"],
  99: ["冰雹雷阵雨", "sf-symbol:cloud.bolt.rain.fill", "#7D5FFF"],
};

function wmo(code) {
  return WMO[code] || ["未知", "sf-symbol:cloud.fill", "#8E8E93"];
}

function windDir(deg) {
  const dirs = ["北", "北东北", "东北", "东东北", "东", "东东南", "东南", "南东南", "南", "南西南", "西南", "西西南", "西", "西西北", "西北", "北西北"];
  return dirs[Math.round(((Number(deg) || 0) % 360) / 22.5) % 16] + "风";
}

function hhmm(iso) {
  const m = String(iso || "").match(/T(\d{2}:\d{2})/);
  return m ? m[1] : "—";
}

function aqiLevel(aqi) {
  aqi = Number(aqi) || 0;
  if (aqi <= 50) return "优";
  if (aqi <= 100) return "良";
  if (aqi <= 150) return "轻度污染";
  if (aqi <= 200) return "中度污染";
  if (aqi <= 300) return "重度污染";
  return "严重污染";
}

// 未来一小时降水 (minutely_15, 每 15 分钟一个点)
// 返回 { hasRain, alert, short, bar, maxProb, maxMm }
function nextHourRain(minutely, curTime) {
  const times = (minutely && minutely.time) || [];
  if (!times.length) return null;
  let start = 0;
  for (let i = 0; i < times.length; i++) {
    if (times[i] >= (curTime || "")) { start = i; break; }
  }
  const pts = [];
  for (let i = start; i < Math.min(start + 5, times.length); i++) {
    pts.push({
      mm: Number((minutely.precipitation || [])[i]) || 0,
      prob: Number((minutely.precipitation_probability || [])[i]) || 0,
      code: Number((minutely.weather_code || [])[i]),
    });
  }
  if (!pts.length) return null;
  let maxMm = 0;
  let maxProb = 0;
  let worst = null;
  for (const p of pts) {
    maxMm = Math.max(maxMm, p.mm);
    maxProb = Math.max(maxProb, p.prob);
    if (p.mm > 0 && (worst == null || p.mm > worst.mm)) worst = p;
  }
  if (worst == null) {
    // 没下出量, 看概率最高的那个点的天气代码
    let best = pts[0];
    for (const p of pts) if (p.prob > best.prob) best = p;
    worst = best;
  }
  const code = worst.code;
  let name = "小雨";
  if ([51, 53, 55, 56, 57].indexOf(code) >= 0) name = "毛毛雨";
  else if (code === 61) name = "小雨";
  else if (code === 63) name = "中雨";
  else if (code === 65) name = "大雨";
  else if ([66, 67].indexOf(code) >= 0) name = "冻雨";
  else if ([80, 81].indexOf(code) >= 0) name = "阵雨";
  else if (code === 82) name = "暴雨";
  else if ([71, 73, 75, 77, 85, 86].indexOf(code) >= 0) name = "雪";
  else if ([95, 96, 99].indexOf(code) >= 0) name = "雷阵雨";
  const hasRain = maxMm > 0 || maxProb >= 30;
  const bar = pts.map((p) => {
    if (p.mm <= 0) return "▁";
    if (p.mm <= 0.05) return "▂";
    if (p.mm <= 0.1) return "▃";
    if (p.mm <= 0.2) return "▄";
    if (p.mm <= 0.5) return "▅";
    if (p.mm <= 1) return "▆";
    return "▇";
  }).join("　");
  return {
    hasRain,
    alert: hasRain ? "未来一小时可能有" + name : "未来一小时无降水",
    short: hasRain ? "可能" + name : "",
    bar,
    maxProb,
    maxMm: Math.round(maxMm * 100) / 100,
  };
}

const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
function weekOf(dateStr) {
  const d = new Date(dateStr + "T12:00:00");
  return WEEK[d.getDay()] || "";
}

const T = { light: "#1C1C1E", dark: "#F2F2F7" };
const S = { light: "#8E8E93", dark: "#AEAEB2" };

function refreshAfter(mins) {
  return new Date(Date.now() + mins * 60 * 1000).toISOString();
}

function buildModel(data, city, aqi) {
  const cur = data.current || {};
  const daily = data.daily || {};
  const hourly = data.hourly || {};
  const nextHour = nextHourRain(data.minutely_15, cur.time);
  const now = wmo(cur.weather_code);
  const days = [];
  const n = (daily.time || []).length;
  for (let i = 0; i < n; i++) {
    const w = wmo(daily.weather_code[i]);
    days.push({
      date: daily.time[i],
      week: i === 0 ? "今天" : i === 1 ? "明天" : weekOf(daily.time[i]),
      text: w[0], icon: w[1], color: w[2],
      tempMax: Math.round(daily.temperature_2m_max[i]),
      tempMin: Math.round(daily.temperature_2m_min[i]),
      pop: daily.precipitation_probability_max ? daily.precipitation_probability_max[i] : null,
      sunrise: daily.sunrise ? hhmm(daily.sunrise[i]) : "—",
      sunset: daily.sunset ? hhmm(daily.sunset[i]) : "—",
    });
  }
  // 未来 8 小时
  const hours = [];
  const times = hourly.time || [];
  const nowIso = cur.time || "";
  let start = 0;
  for (let i = 0; i < times.length; i++) {
    if (times[i] >= nowIso) { start = i; break; }
  }
  for (let i = start; i < Math.min(start + 8, times.length); i++) {
    const w = wmo(hourly.weather_code[i]);
    hours.push({
      time: hhmm(times[i]),
      text: w[0], icon: w[1], color: w[2],
      temp: Math.round(hourly.temperature_2m[i]),
      pop: hourly.precipitation_probability ? hourly.precipitation_probability[i] : null,
    });
  }
  return {
    city,
    temp: Math.round(cur.temperature_2m),
    feels: Math.round(cur.apparent_temperature),
    weather: now[0], icon: now[1], iconColor: now[2],
    humidity: cur.relative_humidity_2m,
    wind: windDir(cur.wind_direction_10m) + " " + Math.round(cur.wind_speed_10m) + "km/h",
    pop: cur.precipitation_probability,
    nextHour,
    aqi: aqi != null ? Math.round(aqi) : null,
    aqiText: aqi != null ? aqiLevel(aqi) : "",
    days,
    hours,
  };
}

function renderAccessory(m) {
  return {
    type: "widget",
    padding: 0,
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "image", src: m.icon, width: 20, height: 20, color: m.iconColor },
          { type: "spacer", length: 4 },
          { type: "text", text: m.temp + "°", font: { size: 16, weight: "semibold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 4 },
          { type: "text", text: m.weather, font: { size: 13 }, textColor: S, maxLines: 1 },
        ],
      },
    ],
  };
}

function renderSmall(m) {
  const today = m.days[0];
  const rows = [];
  for (let i = 1; i < 3 && m.days[i]; i++) {
    const d = m.days[i];
    rows.push({ type: "spacer", length: 6 });
    rows.push({
      type: "stack", direction: "row", alignItems: "center",
      children: [
        { type: "text", text: d.week, font: { size: 16 }, textColor: T, width: 44, maxLines: 1 },
        { type: "image", src: d.icon, width: 22, height: 22, color: d.color },
        { type: "spacer" },
        { type: "text", text: d.tempMin + "°", font: { size: 17 }, textColor: S, maxLines: 1 },
        { type: "spacer", length: 12 },
        { type: "text", text: d.tempMax + "°", font: { size: 17, weight: "semibold" }, textColor: T, maxLines: 1 },
      ],
    });
  }
  return {
    type: "widget",
    padding: 14,
    refreshAfter: refreshAfter(30),
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.city, font: { size: 17, weight: "semibold" }, textColor: T, maxLines: 1 },
          m.aqi != null
            ? { type: "text", text: "  AQI " + m.aqi + " " + m.aqiText, font: { size: 11 }, textColor: S, maxLines: 1 }
            : { type: "spacer", length: 0 },
          { type: "spacer" },
          { type: "image", src: m.icon, width: 28, height: 28, color: m.iconColor },
        ],
      },
      { type: "spacer", length: 4 },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.temp + "°", font: { size: 38, weight: "bold" }, textColor: T, maxLines: 1 },
          { type: "spacer" },
          today ? { type: "text", text: today.tempMin + "°", font: { size: 20 }, textColor: S, maxLines: 1 } : { type: "spacer", length: 0 },
          today ? { type: "spacer", length: 12 } : { type: "spacer", length: 0 },
          today ? { type: "text", text: today.tempMax + "°", font: { size: 20, weight: "semibold" }, textColor: T, maxLines: 1 } : { type: "spacer", length: 0 },
        ],
      },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.weather + (m.nextHour && m.nextHour.hasRain ? " · 1h" + m.nextHour.short : "") + "  体感 " + m.feels + "°", font: { size: 13 }, textColor: S, maxLines: 1 },
          { type: "spacer" },
        ],
      },
      ...rows,
      { type: "spacer" },
    ],
  };
}

function dayStrip(m, count) {
  const cells = [];
  for (let i = 0; i < count && m.days[i]; i++) {
    const d = m.days[i];
    cells.push({
      type: "stack", direction: "column", alignItems: "center", gap: 2, flex: 1,
      children: [
        { type: "text", text: d.week, font: { size: 11 }, textColor: S, maxLines: 1 },
        { type: "image", src: d.icon, width: 20, height: 20, color: d.color },
        { type: "text", text: d.tempMax + "°", font: { size: 12, weight: "semibold" }, textColor: T, maxLines: 1 },
        { type: "text", text: d.tempMin + "°", font: { size: 11 }, textColor: S, maxLines: 1 },
      ],
    });
  }
  return {
    type: "stack", direction: "row", alignItems: "center",
    children: cells,
  };
}

function infoLine(m) {
  const parts = [m.wind, "湿度 " + m.humidity + "%"];
  if (m.pop != null) parts.push("降水 " + m.pop + "%");
  if (m.aqi != null) parts.push("AQI " + m.aqi + " " + m.aqiText);
  return {
    type: "stack", direction: "row", alignItems: "center",
    children: [
      { type: "spacer" },
      { type: "text", text: parts.join(" · "), font: { size: 10 }, textColor: S, maxLines: 1 },
      { type: "spacer" },
    ],
  };
}

// 未来一小时降水提示 + 强度条 (中尺寸有雨时代替 7 天预报, 大尺寸加在逐小时上方)
function rainBlock(m) {
  const r = m.nextHour;
  if (!r) return { type: "spacer", length: 0 };
  return {
    type: "stack", direction: "column", gap: 2,
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "image", src: "sf-symbol:cloud.rain.fill", width: 18, height: 18, color: "#4DA6F0" },
          { type: "spacer", length: 6 },
          { type: "text", text: r.alert + " · 最高 " + r.maxProb + "%", font: { size: 14, weight: "semibold" }, textColor: T, maxLines: 1 },
        ],
      },
      { type: "text", text: "未来一小时降水强度", font: { size: 11 }, textColor: S, maxLines: 1 },
      { type: "text", text: r.bar, font: { size: 16 }, textColor: T, maxLines: 1 },
      { type: "text", text: "现在　　　　15分钟　　　　30分钟　　　　45分钟　　　　60分钟", font: { size: 10 }, textColor: S, maxLines: 1 },
    ],
  };
}

function renderMedium(m) {
  const today = m.days[0];
  // 有雨时中尺寸显示降水提示 + 强度条 (跟苹果天气那个中尺寸一样), 代替 7 天预报;
  // 没雨时照旧显示 7 天预报, 高度差不多, 不会溢出。
  const body = (m.nextHour && m.nextHour.hasRain) ? rainBlock(m) : dayStrip(m, 7);
  return {
    type: "widget",
    padding: 10,
    gap: 3,
    refreshAfter: refreshAfter(30),
    children: [
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.city, font: { size: 17, weight: "semibold" }, textColor: T, maxLines: 1 },
          { type: "text", text: "  " + m.weather, font: { size: 13 }, textColor: S, maxLines: 1 },
          { type: "spacer" },
          { type: "image", src: m.icon, width: 28, height: 28, color: m.iconColor },
        ],
      },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "text", text: m.temp + "°", font: { size: 34, weight: "bold" }, textColor: T, maxLines: 1 },
          { type: "spacer", length: 10 },
          {
            type: "stack", direction: "column", gap: 1,
            children: [
              { type: "text", text: "体感 " + m.feels + "°", font: { size: 12 }, textColor: S, maxLines: 1 },
              today ? { type: "text", text: "最高 " + today.tempMax + "°  最低 " + today.tempMin + "°", font: { size: 12 }, textColor: S, maxLines: 1 } : { type: "spacer", length: 0 },
            ],
          },
          { type: "spacer" },
        ],
      },
      body,
      infoLine(m),
    ],
  };
}

function renderLarge(m) {
  const today = m.days[0];
  const hourCells = m.hours.map((h) => ({
    type: "stack", direction: "column", alignItems: "center", gap: 2, flex: 1,
    children: [
      { type: "text", text: h.time, font: { size: 11 }, textColor: S, maxLines: 1 },
      { type: "image", src: h.icon, width: 20, height: 20, color: h.color },
      { type: "text", text: h.temp + "°", font: { size: 12, weight: "semibold" }, textColor: T, maxLines: 1 },
    ],
  }));
  const sunRow = today
    ? {
        type: "stack", direction: "row", alignItems: "center",
        children: [
          { type: "spacer" },
          { type: "text", text: "日出 " + today.sunrise + "   日落 " + today.sunset, font: { size: 11 }, textColor: S, maxLines: 1 },
          { type: "spacer" },
        ],
      }
    : { type: "spacer", length: 0 };
  const med = renderMedium(m);
  // 有雨时 renderMedium 里已经用降水提示代替了 7 天预报, 这里不再重复加。
  return {
    type: "widget",
    padding: 12,
    gap: 6,
    refreshAfter: refreshAfter(30),
    children: [
      ...med.children,
      { type: "spacer", length: 2 },
      {
        type: "stack", direction: "row", alignItems: "center",
        children: hourCells,
      },
      sunRow,
    ],
  };
}

function renderError(msg) {
  return {
    type: "widget",
    padding: 14,
    gap: 8,
    children: [
      { type: "text", text: "天气小组件", font: { size: "headline", weight: "bold" }, textColor: "#FF3B30", maxLines: 1 },
      { type: "text", text: msg, font: { size: "caption1" }, textColor: "#666666", maxLines: 3 },
    ],
  };
}

export default async function (ctx) {
  const env = (ctx && ctx.env) || {};
  const family = (ctx && ctx.widgetFamily) || "systemMedium";
  const lat = env.LATITUDE || DEFAULT_LAT;
  const lon = env.LONGITUDE || DEFAULT_LON;
  const city = env.CITY || DEFAULT_CITY;
  try {
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
      "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,precipitation_probability" +
      "&hourly=temperature_2m,weather_code,precipitation_probability" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset" +
      "&minutely_15=precipitation,precipitation_probability,weather_code&forecast_minutely_15=8" +
      "&timezone=auto&forecast_days=7";
    const aqiUrl =
      "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + lat + "&longitude=" + lon +
      "&current=us_aqi&timezone=auto";
    const [resp, aqiResp] = await Promise.all([
      ctx.http.get(url, { timeout: 10000 }),
      ctx.http.get(aqiUrl, { timeout: 10000 }),
    ]);
    if (!resp || resp.status !== 200) throw new Error("天气接口 " + (resp ? resp.status : "无响应"));
    const data = await resp.json();
    let aqi = null;
    try {
      const a = await aqiResp.json();
      aqi = a && a.current ? a.current.us_aqi : null;
    } catch (_) {}
    const m = buildModel(data, city, aqi);
    if (family.startsWith("accessory")) return renderAccessory(m);
    if (family === "systemSmall") return renderSmall(m);
    if (family === "systemLarge") return renderLarge(m);
    return renderMedium(m);
  } catch (e) {
    const msg = String((e && e.message) || e || "未知错误").slice(0, 80);
    return renderError("请求失败: " + msg);
  }
}
