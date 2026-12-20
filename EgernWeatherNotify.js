/*
  出门天气 · Egern 原生版 (定时通知)
  Egern 原生脚本: export default async function(ctx), 没有 $httpClient / $persistentStore / $notification / $done,
  只能用 ctx.http / ctx.notify / ctx.env。
  数据源: Open-Meteo (免费, 无需 key), 空气质量同为 Open-Meteo
  https://api.open-meteo.com/v1/forecast
  https://air-quality-api.open-meteo.com/v1/air-quality
  定时: 每天 07:00、12:00、18:00 各推送一次 (模块 YAML 里 cron "0 7,12,18 * * *"), 标题带早上 / 中午 / 晚上区分
  位置: 默认 30.68, 120.61, 可在模块的环境变量里改 LATITUDE / LONGITUDE
*/

const DEFAULT_LAT = "30.68";
const DEFAULT_LON = "120.61";
const TITLE = "🌦 出门天气";

// WMO 天气代码 -> [中文, emoji]
const WMO = {
  0: ["晴", "☀️"], 1: ["大部晴", "🌤️"], 2: ["多云", "⛅"], 3: ["阴", "☁️"],
  45: ["雾", "🌫️"], 48: ["雾凇", "🌫️"],
  51: ["毛毛雨", "🌦️"], 53: ["毛毛雨", "🌦️"], 55: ["毛毛雨", "🌦️"],
  56: ["冻毛毛雨", "🌧️"], 57: ["冻毛毛雨", "🌧️"],
  61: ["小雨", "🌧️"], 63: ["中雨", "🌧️"], 65: ["大雨", "🌧️"],
  66: ["冻雨", "🌧️"], 67: ["冻雨", "🌧️"],
  71: ["小雪", "🌨️"], 73: ["中雪", "🌨️"], 75: ["大雪", "❄️"], 77: ["雪粒", "🌨️"],
  80: ["阵雨", "🌦️"], 81: ["阵雨", "🌦️"], 82: ["暴雨", "🌧️"],
  85: ["阵雪", "🌨️"], 86: ["阵雪", "🌨️"],
  95: ["雷阵雨", "⛈️"], 96: ["冰雹雷阵雨", "⛈️"], 99: ["冰雹雷阵雨", "⛈️"],
};

function wmo(code) {
  return WMO[code] || ["未知", "🌡️"];
}

function windDir(deg) {
  const dirs = ["北", "北东北", "东北", "东东北", "东", "东东南", "东南", "南东南", "南", "南西南", "西南", "西西南", "西", "西西北", "西北", "北西北"];
  return dirs[Math.round(((Number(deg) || 0) % 360) / 22.5) % 16] + "风";
}

function uvLevel(uv) {
  uv = Number(uv) || 0;
  if (uv < 3) return "低";
  if (uv < 6) return "中等";
  if (uv < 8) return "高";
  if (uv < 11) return "很高";
  return "极高";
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

function clothing(temp) {
  temp = Number(temp) || 0;
  if (temp < 0) return "羽绒服";
  if (temp < 10) return "厚外套";
  if (temp < 15) return "薄外套";
  if (temp < 20) return "长袖";
  if (temp < 25) return "短袖+薄外套";
  return "短袖";
}

function hhmm(iso) {
  // "2026-12-20T06:49" -> "06:49"
  const m = String(iso || "").match(/T(\d{2}:\d{2})/);
  return m ? m[1] : "—";
}

function round1(n) {
  return (Math.round(Number(n) * 10) / 10).toString();
}

export default async function (ctx) {
  const env = (ctx && ctx.env) || {};
  const lat = env.LATITUDE || DEFAULT_LAT;
  const lon = env.LONGITUDE || DEFAULT_LON;

  const FORECAST_URL = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(lat) +
    "&longitude=" + encodeURIComponent(lon) +
    "&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,cloud_cover" +
    "&hourly=temperature_2m,precipitation_probability,weather_code,visibility" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max" +
    "&timezone=Asia%2FShanghai&forecast_days=2";
  const AQI_URL = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + encodeURIComponent(lat) +
    "&longitude=" + encodeURIComponent(lon) +
    "&current=us_aqi,pm2_5,pm10&timezone=Asia%2FShanghai";

  function fail(msg) {
    try { ctx.notify({ title: TITLE, body: "❌ " + msg }); } catch (_) {}
  }

  try {
    const resp = await ctx.http.get(FORECAST_URL);
    if (!resp || resp.status !== 200) return fail("天气接口返回 HTTP " + (resp && resp.status));

    const j = await resp.json();
    const cur = j && j.current;
    const daily = j && j.daily;
    const hourly = j && j.hourly;
    if (!cur || !daily || !hourly) return fail("天气接口返回的数据无法解析");

    const now = wmo(cur.weather_code);
    const today = wmo(daily.weather_code[0]);
    const lines = [];

    // 现在 + 今日
    lines.push(now[1] + " " + now[0] + " " + round1(cur.temperature_2m) + "°　体感 " + round1(cur.apparent_temperature) + "°");
    lines.push("🌡️ 今日 " + today[0] + " " + round1(daily.temperature_2m_min[0]) + "° ~ " + round1(daily.temperature_2m_max[0]) + "°");
    lines.push("💧 湿度 " + cur.relative_humidity_2m + "%　🌬️ " + windDir(cur.wind_direction_10m) + " " + round1(cur.wind_speed_10m) + " km/h");

    // 降水: 今日最高概率 + 未来 6 小时最高概率
    let next6Max = 0;
    const nowHour = String(cur.time || "").slice(0, 13); // "2026-12-20T07"
    let startIdx = 0;
    for (let i = 0; i < hourly.time.length; i++) {
      if (hourly.time[i].slice(0, 13) === nowHour) { startIdx = i; break; }
    }
    for (let i = startIdx; i < Math.min(startIdx + 6, hourly.precipitation_probability.length); i++) {
      next6Max = Math.max(next6Max, hourly.precipitation_probability[i] || 0);
    }
    lines.push("🌧️ 降水 " + (daily.precipitation_probability_max[0] == null ? "—" : daily.precipitation_probability_max[0] + "%") + "　·　未来 6h " + next6Max + "%");
    lines.push("☀️ 紫外线 " + round1(daily.uv_index_max[0]) + " · " + uvLevel(daily.uv_index_max[0]));
    lines.push("🌅 日出 " + hhmm(daily.sunrise[0]) + "　🌇 日落 " + hhmm(daily.sunset[0]));

    // 出门指数
    const rainProb = Number(daily.precipitation_probability_max[0]) || 0;
    const umbrella = rainProb >= 50 ? "一定要带" : rainProb >= 20 ? "最好带上" : "不用带";
    const rainy = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].indexOf(cur.weather_code) >= 0;
    lines.push("—— 出门指数 ——");
    lines.push("☂️ 雨伞 " + umbrella);
    lines.push("🧥 穿衣 " + clothing(cur.temperature_2m));
    lines.push("🏃 运动 " + (rainy ? "不宜户外" : "适宜户外"));

    // 未来几小时
    lines.push("—— 未来几小时 ——");
    for (let i = startIdx + 1; i < Math.min(startIdx + 5, hourly.time.length); i++) {
      const h = wmo(hourly.weather_code[i]);
      lines.push(hourly.time[i].slice(11, 16) + " " + h[1] + " " + round1(hourly.temperature_2m[i]) + "°　" + (hourly.precipitation_probability[i] == null ? "—" : hourly.precipitation_probability[i] + "%"));
    }

    // 气压 / 能见度 / 云量
    const vis = hourly.visibility && hourly.visibility[startIdx] != null ? (hourly.visibility[startIdx] / 1000).toFixed(0) + " km" : "—";
    lines.push("📋 气压 " + round1(cur.pressure_msl) + " hPa · 能见度 " + vis + " · 云量 " + cur.cloud_cover + "%");

    const week = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    const d = new Date();
    const dateStr = (d.getMonth() + 1) + "月" + d.getDate() + "日 " + week[d.getDay()];

    // 按推送时段打标签, 07:00 早上 / 12:00 中午 / 18:00 晚上
    const hour = Number(String(cur.time || "").slice(11, 13));
    const daypart = hour < 11 ? "早上" : hour < 15 ? "中午" : "晚上";

    // 空气质量: 再查一次, 只补一行, 失败也不影响主推送
    try {
      const r2 = await ctx.http.get(AQI_URL);
      if (r2 && r2.status === 200) {
        const j2 = await r2.json();
        const a = j2 && j2.current;
        if (a && a.us_aqi != null) {
          lines.push("😷 空气 " + a.us_aqi + " · " + aqiLevel(a.us_aqi) + "　·　PM2.5 " + round1(a.pm2_5) + " · PM10 " + round1(a.pm10));
        }
      }
    } catch (_) {}

    ctx.notify({ title: TITLE + " · " + dateStr + " " + daypart, body: lines.join("\n") });
  } catch (e) {
    fail(String((e && e.message) || e));
  }
}
