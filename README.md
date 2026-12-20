# shadowrocket-modules

小火箭（Shadowrocket）通知推送模块库。Surge 的面板模块放在 [surge-pane1](https://github.com/jiu0101/surge-pane1)，这里只放小火箭用的通知推送版。

所有模块每天定时推送一条通知，Surge / Shadowrocket 通用。除出门天气为每天 07:00、12:00、18:00 三次外，其余模块均为每天 08:00。原 Surge 面板文件不动。

## 模块列表

| 模块 | 内容 | 安装链接 |
| --- | --- | --- |
| 双鱼座今日运势（通知推送版） | 每天 08:00 推送双鱼座运势、星级与幸运色/数字 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/PiscesNotify.sgmodule |
| 节假日倒计时（通知推送版） | 每天 08:00 推送最近 5 个节假日倒计时，纯本地计算 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/HolidayNotify.sgmodule |
| 摸鱼日历（通知推送版） | 每天 08:00 推送离下班（默认 18:00）、离周末还有多久 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/FishNotify.sgmodule |
| 美股行情（通知推送版） | 每天 08:00 推送 14 只美股现价和涨跌幅，东财延时行情约 15 分钟延迟 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/StockNotify.sgmodule |
| 汇率（通知推送版） | 每天 08:00 推送美元、欧元、日元、港币、英镑、韩元、澳元对人民币汇率与涨跌，欧洲央行参考价 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/ExchangeRateNotify.sgmodule |
| GLaDOS 流量到期（通知推送版） | 每天 08:00 推送 GLaDOS 剩余天数、到期日期和今日已用流量 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/GladosStatusNotify.sgmodule |
| 出门天气（通知推送版） | 每天 07:00、12:00、18:00 各推送一次今日天气、体感、出门指数与未来几小时，Open-Meteo 数据 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/WeatherNotify.sgmodule |
| 节点 IP 检测（通知推送版） | 每天 08:00 用 IPPure 检测当前代理出口 IP 的风险分、原生/广播、住宅/机房、地区和 ASN，并抽查 ChatGPT / Netflix / Disney+ / YouTube 解锁，也可手动运行随时测当前节点 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/IpCheck.sgmodule |

## 其他模块

| 模块 | 内容 | 安装链接 |
| --- | --- | --- |
| X 去广告 | 删 X 时间线里的推广帖、推广模块与推广趋势，网页版 x.com 生效；X App 有证书锁定，App 内可能不生效 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/XNoAds.sgmodule |
| Reddit 去广告 | 过滤推广帖、关 NSFW 提示、自动开启简体中文翻译 + 列表标题翻译（脚本版，QingRex 原版的 Egern 适配版，需 Pro + Egern 自己的证书；标题翻译走 Google 免费接口，失败时只显示原文） | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/RedditNoAds.sgmodule |
| 出门天气（Egern 原生版） | 每天 07:00、12:00、18:00 各推送一次今日天气、体感、出门指数与未来几小时，Open-Meteo 数据，Egern 原生 YAML 模块 + ctx API 脚本 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/EgernWeatherNotify.yaml |
| 天气小组件（Egern 原生版） | 桌面 / 锁屏天气小组件，支持小/中/大尺寸，当前天气 + 7 天预报 + 未来 8 小时，Open-Meteo 数据，Egern 原生 YAML 模块 + ctx API 脚本 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/EgernWeatherWidget.yaml |
| 节假日倒计时小组件（Egern 原生版） | 下一个节假日倒计时 + 未来假期列表，纯本地计算不用联网，假期按国务院 2027 年放假安排，Egern 原生 YAML 模块 + ctx API 脚本 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/EgernHolidayWidget.yaml |
| 节假日倒计时通知（Egern 原生版） | 每天 07:00 推送一次节假日倒计时，纯本地计算不用联网，假期按国务院 2027 年放假安排，Egern 原生 YAML 模块 + ctx API 定时脚本 | https://raw.githubusercontent.com/jiu0101/shadowrocket-modules/main/EgernHolidayNotify.yaml |

## 使用说明

- GLaDOS 流量到期通知版需要先装 GLaDOS 自动签到模块并登录抓过凭据，才能读到数据；凭据只存在手机本地，不上传 GitHub。
- 在 Surge / Shadowrocket 里用上面对应的 `.sgmodule` 安装链接安装模块即可。
