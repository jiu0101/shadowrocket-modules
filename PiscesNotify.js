/*
  双鱼座今日运势 · 通知推送版 (Surge / Shadowrocket 通用 cron)
  数据源: 闲言 API / 魅族日历源, 无需 key
  https://tools.wktyl.com/api/horoscope/query?sign=pisces&date=today
  参数(argument, 都可省略, 用 & 连接):
    sign=pisces        换星座: aries / taurus / gemini / cancer / leo / virgo /
                       libra / scorpio / sagittarius / capricorn / aquarius / pisces
    icon=moon.stars    SF Symbol 图标
    color=#7C8CF8      图标颜色
  每天 08:00 定时推送通知 (cronexp "0 8 * * *")
*/

const SIGN = "pisces";
const TITLE = "♓ 双鱼座今日运势";
const API_URL = "https://tools.wktyl.com/api/horoscope/query?sign=" + SIGN + "&date=today";
const HTTP_TIMEOUT = 8; // 秒
const ERROR_ICON = "exclamationmark.triangle.fill";
const ERROR_COLOR = "#EF4444";

const params = parseArgs(typeof $argument === "string" ? $argument : "");
const ICON = params.icon || "moon.stars";
const COLOR = params.color || "#7C8CF8";
const signParam = (params.sign || SIGN).toLowerCase();
const apiUrl = "https://tools.wktyl.com/api/horoscope/query?sign=" + encodeURIComponent(signParam) + "&date=today";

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

function stars(score) {
  const s = Math.max(0, Math.min(5, Number(score) || 0));
  return "★".repeat(s) + "☆".repeat(5 - s);
}

function fail(msg) {
  $notification.post(TITLE, "", "❌ " + msg);
  $done();
}

function clean(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function formatLuckyTime(text) {
  // "pm:3:00--4:00" -> "15:00-16:00", "am:9:00--10:00" -> "09:00-10:00"
  const m = String(text || "").match(/^(am|pm):(\d{1,2}):(\d{2})--(\d{1,2}):(\d{2})$/i);
  if (!m) return clean(text);
  const conv = (h) => {
    let n = Number(h);
    if (m[1].toLowerCase() === "pm" && n < 12) n += 12;
    if (m[1].toLowerCase() === "am" && n === 12) n = 0;
    return String(n).padStart(2, "0");
  };
  return conv(m[2]) + ":" + m[3] + "-" + conv(m[4]) + ":" + m[5];
}

$httpClient.get({ url: apiUrl, timeout: HTTP_TIMEOUT }, (error, response, data) => {
  try {
    if (error) return fail("请求失败: " + error);
    if (!response || response.status !== 200) return fail("接口返回 HTTP " + (response && response.status));

    let json;
    try { json = JSON.parse(data); } catch (_) {}
    const d = json && json.data;
    if (!d || !d.dimensions) return fail("接口返回的数据无法解析");

    const dim = d.dimensions;
    const lucky = d.lucky || {};
    const lines = [];

    lines.push("综合 " + stars(dim.overall && dim.overall.score) + "　爱情 " + stars(dim.love && dim.love.score));
    lines.push("事业 " + stars(dim.career && dim.career.score) + "　财运 " + stars(dim.fortune && dim.fortune.score));
    if (dim.health && Number(dim.health.score) > 0) {
      lines.push("健康 " + stars(dim.health.score) + "　幸运数字 " + (lucky.number || "—"));
    } else {
      lines.push("幸运数字 " + (lucky.number || "—") + "　幸运色 " + (lucky.color || "—"));
    }
    if (lucky.color) lines.push("幸运色 " + lucky.color + "　贵人 " + (lucky.friend_sign || "—") + (lucky.enemy_sign ? "　不利 " + lucky.enemy_sign : ""));
    if (lucky.time) lines.push("吉时 " + formatLuckyTime(lucky.time) + "　方位 " + (lucky.direction || "—"));

    // 今日宜做: 接口 tags 里的 suitable_* 翻译过来
    const suitableMap = {
      confession: "表白", date: "约会", investment: "投资", travel: "出行",
      work: "工作", study: "学习", shopping: "购物", marriage: "结婚",
      social: "社交", exercise: "运动", meeting: "开会", signing: "签约",
    };
    const suitable = (d.tags || [])
      .filter((t) => typeof t === "string" && t.indexOf("suitable_") === 0)
      .map((t) => suitableMap[t.slice("suitable_".length)] || t.slice("suitable_".length));
    if (suitable.length > 0) lines.push("宜: " + suitable.join("、"));

    const summary = clean(d.summary);
    if (summary) lines.push(summary);
    const short = (text, n) => {
      const t = clean(text);
      return t.length > n ? t.slice(0, n) + "…" : t;
    };
    const loveText = short(dim.love && dim.love.text, 36);
    if (loveText) lines.push("爱情: " + loveText);
    const careerText = short(dim.career && dim.career.text, 36);
    if (careerText) lines.push("事业: " + careerText);
    const fortuneText = short(dim.fortune && dim.fortune.text, 36);
    if (fortuneText) lines.push("财运: " + fortuneText);
    const healthText = short(dim.health && dim.health.text, 36);
    if (healthText) lines.push("健康: " + healthText);

    // 明日运势: 再查一次 date=tomorrow, 只显示星级、幸运数字/颜色和一句话
    const tomorrowUrl = "https://tools.wktyl.com/api/horoscope/query?sign=" + encodeURIComponent(signParam) + "&date=tomorrow";
    $httpClient.get({ url: tomorrowUrl, timeout: HTTP_TIMEOUT }, (_e2, _r2, data2) => {
      try {
        const j2 = JSON.parse(data2);
        const d2 = j2 && j2.data;
        if (d2 && d2.dimensions) {
          const dim2 = d2.dimensions;
          const lucky2 = d2.lucky || {};
          const date2 = d2.date ? d2.date.slice(5) : "明日";
          lines.push("—— 明日 " + date2 + " ——");
          lines.push("综合 " + stars(dim2.overall && dim2.overall.score) + "　爱情 " + stars(dim2.love && dim2.love.score) + "　事业 " + stars(dim2.career && dim2.career.score));
          lines.push("财运 " + stars(dim2.fortune && dim2.fortune.score) + "　健康 " + stars(dim2.health && dim2.health.score) + "　幸运数字 " + (lucky2.number || "—"));
          if (lucky2.color) lines.push("幸运色 " + lucky2.color + "　贵人 " + (lucky2.friend_sign || "—"));
          const summary2 = clean(d2.summary);
          if (summary2) lines.push(summary2);
        }
      } catch (_) {}
      finish();
    });

    function finish() {
      const date = d.date ? d.date.slice(5) : "";
      $notification.post(date ? TITLE + " · " + date : TITLE, "", lines.join("\n"));
      $done();
    }
    return;
  } catch (e) {
    fail(String((e && e.message) || e));
  }
});
