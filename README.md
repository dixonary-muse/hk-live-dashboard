# 全港即時生活儀表板 · Hong Kong Live Life Dashboard

**▶ 開啟 App / Open the app: https://dixonary-muse.github.io/hk-live-dashboard/**

天氣、降雨臨近預報、AQHI、急症室等候、口岸排隊、停車場空位、交通消息、行車時間、CCTV、停水、渡輪、附近設施、文化節目、政府新聞、職位空缺、樓市同經濟數據——40 個 DATA.GOV.HK／政府部門開放數據來源，一版睇晒，中英文介面。唔使安裝，手機瀏覽器直接開就用得；亦可以安裝做 PWA。版本 v20270101f。

Weather, rainfall nowcast, AQHI, A&E waits, boundary queues, parking vacancies, traffic news, journey times, CCTV, water suspensions, ferries, nearby facilities, cultural programmes, government press releases, vacancies, property and economic data — 40 DATA.GOV.HK / department open-data sources on one page, bilingual Chinese/English. No installation needed; it can also be installed as a PWA. Version v20270101f.

呢個 GitHub 版係 Muse 版 v2026.12.31-12 嘅原樣移植：介面、版面、卡片、文字、預設值同數據正規化完全一樣，唔係重新實作。分別只限平台層面：Muse 版經伺服器擷取數據，GitHub 版由你部裝置嘅瀏覽器直接擷取官方來源；快照、設定同趨勢記錄存喺裝置 localStorage；地圖改用示意圖釘圖（真座標、無街道底圖，路線連結照開 Google Maps）；PWA manifest／圖示、CSP／referrer、service worker、安全區間距同 GitHub 版本號格式。

This GitHub version is an identical port of the Muse version v2026.12.31-12: same UI, layout, cards, strings, defaults and data normalization — not a reimplementation. The only differences are platform-level: the Muse version fetches through a server, this version fetches the official sources directly from your browser; snapshots, settings and trend records live in device localStorage; the map is a schematic pin plot (real coordinates, no street base map; route links still open Google Maps); PWA manifest/icons, CSP/referrer, service worker, safe-area padding and the GitHub version format.

## 功能 · Features

- **出門摘要同決策分數**、我的地區（屋企／公司／常用）、情境模式（返工／揸車／行山／過關／睇醫生）、門檻提醒
- **天氣**：分區氣溫、警告、九天預報、分區風速、閃電、未來兩小時網格降雨、潮汐日出日落、泳灘水質
- **空氣同健康**：AQHI 連 24 小時污染物濃度、急症室等候、專科門診輪候、疫苗同呼吸道病原體數據
- **交通**：特別交通消息、道路工程、行車時間、CCTV 快拍、TDAS 路線車速預測、停車場同路邊泊位、渡輪同跨境渡輪、油價
- **生活**：停水通告、食物警報、EV 充電站、附近設施（公廁、圖書館、食肆、學校等）、超市格價、URBTIX 同康樂活動、圖書館資訊、政府職位、假期農曆
- **財經**：匯率、HIBOR、樓價租金指數、CPI、失業率、人口、按揭統計；政府新聞公報
- **工具**：全域搜尋、地區比較、七日趨勢圖、出門時間計算、分享摘要／分享圖、CSV/PDF 匯出、語音朗讀、深色模式、數據健康頁（逐來源狀態同重試）
- **中英文介面**（預設中文）、字體大小、**使用說明**；**PWA** 可安裝到主畫面，App 外殼離線可開，上次資料離線照顯示並標明擷取時間

- **Head-out summary and decision scores**, my districts (home/company/frequent), scenario modes (commute/driving/hiking/border/medical), threshold alerts
- **Weather**: station temperatures, warnings, 9-day forecast, district wind, lightning, 2-hour gridded rainfall, tides, sunrise/sunset, beach grading
- **Air & health**: AQHI with 24-hour pollutant concentrations, A&E waits, specialist outpatient waits, vaccination and respiratory pathogen data
- **Transport**: special traffic news, roadworks, journey times, CCTV snapshots, TDAS route speed forecast, car parks and on-street spaces, local and cross-boundary ferries, fuel prices
- **Life**: water suspension notices, food alerts, EV chargers, nearby facilities (toilets, libraries, restaurants, schools and more), supermarket price watch, URBTIX and recreation programmes, library info, government vacancies, holidays and lunar calendar
- **Money**: exchange rates, HIBOR, property price/rental indices, CPI, unemployment, population, mortgage statistics; government press releases
- **Tools**: global search, district comparison, 7-day trend charts, departure-time calculator, share summary/image, CSV/PDF export, speech readout, dark mode, data-health page (per-source status and retry)
- **Chinese/English UI** (Chinese by default), font size, **Help guide**; **PWA** installable to the home screen, shell opens offline, last-good data still shows offline labelled with its fetched time

## 使用 · How to use

1. 開啟連結，畫面即刻顯示，40 個來源逐個載入逐個顯示，唔使等最慢嗰個
2. 揀「我的地區」或者定位（可選，座標只留喺裝置），摘要同附近資訊會本地化
3. 每張卡標明來源更新時間同擷取時間；過時或者更新失敗會出徽章，㩒重試可以逐卡再擷取
4. 加入主畫面：iPhone Safari 分享掣 →「加入主畫面」；如果之前加過舊捷徑，請先刪除再重新加入，先會用新圖示同全螢幕模式

1. Open the link — the page shows immediately and the 40 sources load and display one by one, no waiting for the slowest
2. Pick "My district" or use location (optional; coordinates stay on the device) to localise the summary and nearby info
3. Every card labels its source update time and fetched time; stale or failed sources get a badge, and each card can be retried individually
4. Add to Home Screen: iPhone Safari Share → "Add to Home Screen"; if you added an older shortcut before, delete it and re-add so the new icon and full-screen mode apply

## 私隱同數據流 · Privacy & data flows

冇伺服器、冇帳戶、冇追蹤。你嘅瀏覽器直接向官方開放數據主機擷取：`data.weather.gov.hk`、`www.aqhi.gov.hk`、`cd.epic.epd.gov.hk`、`www.ha.org.hk`、`www.chp.gov.hk`、`secure1.info.gov.hk`、`www.info.gov.hk`、`api.data.gov.hk`、`app.data.gov.hk`、`static.data.gov.hk`、`resource.data.one.gov.hk`、`data.nmospiot.gov.hk`、`tdas-api.hkemobility.gov.hk`、`www.esd.wsd.gov.hk`、`www.cfs.gov.hk`、`portal.csdi.gov.hk`、`www.fehd.gov.hk`、`www.drugoffice.gov.hk`、`www.edb.gov.hk`、`www.1823.gov.hk`、`www.hkkfeta.com`、`www.mardep.gov.hk`、`www.consumer.org.hk`、`online-price-watch.consumer.org.hk`、`api.hkma.gov.hk`、`www.lcsd.gov.hk`、`data.smartplay.lcsd.gov.hk`、`fs-open-1304240968.cos.ap-hongkong.myqcloud.com`（URBTIX 批次檔）、`www.hkpl.gov.hk`、`webcat.hkpl.gov.hk`、`www.csb.gov.hk`、`csboa.csb.gov.hk`、`www.rvd.gov.hk`、`www.censtatd.gov.hk`、`api.clp.com.hk`；CCTV 快拍圖像嚟自 `tdcctv.data.one.gov.hk`。設定、收藏、上次成功快照同趨勢記錄只存喺瀏覽器 localStorage，key 全部以 `hk-live-dashboard-` 開頭，唔會影響同一域名嘅其他 app；太大型嘅參考清單快照只留喺記憶體，唔會塞爆儲存空間。定位座標只留喺裝置記憶體，唔上傳唔儲存。㩒設施／地點名會開 Google Maps 路線（座標經連結傳畀 Google，起點唔會寫入連結）。

No server, no account, no tracking. Your browser fetches directly from the official open-data hosts: `data.weather.gov.hk`, `www.aqhi.gov.hk`, `cd.epic.epd.gov.hk`, `www.ha.org.hk`, `www.chp.gov.hk`, `secure1.info.gov.hk`, `www.info.gov.hk`, `api.data.gov.hk`, `app.data.gov.hk`, `static.data.gov.hk`, `resource.data.one.gov.hk`, `data.nmospiot.gov.hk`, `tdas-api.hkemobility.gov.hk`, `www.esd.wsd.gov.hk`, `www.cfs.gov.hk`, `portal.csdi.gov.hk`, `www.fehd.gov.hk`, `www.drugoffice.gov.hk`, `www.edb.gov.hk`, `www.1823.gov.hk`, `www.hkkfeta.com`, `www.mardep.gov.hk`, `www.consumer.org.hk`, `online-price-watch.consumer.org.hk`, `api.hkma.gov.hk`, `www.lcsd.gov.hk`, `data.smartplay.lcsd.gov.hk`, `fs-open-1304240968.cos.ap-hongkong.myqcloud.com` (URBTIX batch file), `www.hkpl.gov.hk`, `webcat.hkpl.gov.hk`, `www.csb.gov.hk`, `csboa.csb.gov.hk`, `www.rvd.gov.hk`, `www.censtatd.gov.hk`, `api.clp.com.hk`; CCTV snapshot images come from `tdcctv.data.one.gov.hk`. Settings, favourites, last-good snapshots and trend records live only in browser localStorage under `hk-live-dashboard-` keys, so sibling apps on the same origin are untouched; oversized reference-list snapshots stay in memory only rather than filling storage. Location coordinates stay in device memory, never uploaded or stored. Tapping a facility/place name opens Google Maps directions (the destination coordinates travel in the link to Google; no origin is written into the link).

## 誠實限制 · Honest limits

- **瀏覽器直接擷取受 CORS 限制，改用同源 GitHub 快照鏡像**：22 個來源嘅官方主機唔容許跨站擷取（歷史檔案路線喺真瀏覽器亦失敗，2027-01-01 實測），所以 GitHub Actions 喺伺服器端擷取同一批官方檔案到獨立數據 repo [hk-live-data](https://github.com/dixonary-muse/hk-live-data) 嘅 `data/`（同源讀取 `dixonary-muse.github.io/hk-live-data/data/`，每日約 96 個 snapshot commit 唔入呢個 code repo；自續命 loop 每 15 分鐘一次、約 5.5 小時後自動開下一個，另有每兩小時 watchdog 排程做後備；GitHub cron 排程只係 best-effort，2027-01-01 實測大部分 15 分鐘時段被跳過，所以唔靠佢）（hk-live-data 嘅 `tools/snapshot.mjs`，慢來源按其更新頻率分層，`data/manifest.json` 記錄每檔擷取時間／狀態；本 repo 舊 `data/` 鏡像保留做後備，清理後移除），頁面同源讀取並喺卡底同數據健康頁標明「經 GitHub 快照取得（時間），唔係即時」；快照攞唔到先試 DATA.GOV.HK 歷史檔案同直連。「資料可能已過時」按快照年齡判斷。口岸排隊快照超過一小時就唔顯示（寧願出 error），路邊位空位唔係今日快照只顯示位置唔顯示空位數。快照都攞唔到嘅（中電充電站 API 403、水務署主機連唔上時嘅停水通告、2027 年呼吸道病原體檔案未出版）顯示更新失敗徽章同上次成功資料，唔會扮有數據。
- **圖書館新書 feed** 係 http 連結，HTTPS 頁面會被瀏覽器當混合內容封鎖，卡上會標明；**中電充電站 API** 新舊網址現時都回傳 403，EV 卡老實標明並只顯示環保署清單；**水務署主機**連唔上嗰陣自動用 DATA.GOV.HK 歷史檔案最新版並標明檔案時間，唔扮即時。
- **地圖係示意圖**：圖釘喺真座標、經緯格線加拖移／縮放，但冇街道底圖；要睇街道同路線㩒地點名開 Google Maps。
- **趨勢記錄**喺開啟／更新嗰陣記錄，最多每 15 分鐘一點、保留七日；唔開 app 就冇記錄，唔會補造。
- 數據係各部門開放數據本身嘅更新頻率同準確度；停車場、渡輪、口岸等出發前請以現場情況為準。泳池即時人流冇核實到官方來源，所以冇加入，唔扮有。
- 離線嗰陣顯示上次成功資料並標明擷取時間；即時數據需要網絡。

- **Direct browser fetching is subject to CORS, so blocked sources use a same-origin GitHub snapshot mirror**: 22 sources' official hosts do not allow cross-origin fetching (the Historical Archive route also fails from real browsers, verified 2027-01-01), so GitHub Actions fetches the same official files server-side into `data/` in the separate [hk-live-data](https://github.com/dixonary-muse/hk-live-data) data repo (read same-origin from `dixonary-muse.github.io/hk-live-data/data/`, keeping the ~96 snapshot commits a day out of this code repo; a self-sustaining loop every 15 minutes that re-dispatches itself after ~5.5 hours, plus a 2-hourly watchdog schedule as backup; GitHub cron scheduling is best-effort only — most 15-minute slots were skipped in testing on 2027-01-01 — so it is not relied on) (hk-live-data's `tools/snapshot.mjs`; slow sources tiered by cadence; `data/manifest.json` records each file's fetched time/status; this repo's legacy `data/` mirror remains a fallback until its cleanup commit) and the page reads them same-origin, labelled "Via GitHub snapshot (time) — not real-time" in the card footer and data-health page; the Historical Archive and a direct fetch remain fallbacks. The may-be-out-of-date badge judges snapshot age. Boundary queues are suppressed when the snapshot is over an hour old; on-street vacancies show locations only when the snapshot is not today's. Sources even the snapshot cannot reach (CLP charger API 403, water notices while the WSD host is unreachable, unpublished 2027 respiratory files) show an update-failed badge with last good data; figures are never faked.
- **The library new-additions feed** is an http link, blocked by browsers as mixed content on an HTTPS page and labelled as such on the card; **the CLP charging-station API** currently returns 403 on both its new and old URLs, so the EV card states that plainly and shows only the EPD list; when **the WSD host** is unreachable the card automatically uses the latest DATA.GOV.HK Historical Archive version, labelled with its archive time, never passed off as real-time.
- **The map is schematic**: pins at real coordinates on a lat/lng grid with pan/zoom, but no street base map; tap a place name for streets and directions in Google Maps.
- **Trend records** are taken on open/refresh, at most one point per 15 minutes, kept seven days; nothing is recorded while the app is closed, and gaps are never back-filled.
- Data carries each department's own update frequency and accuracy; for parking, ferries and boundary queues, trust the situation on arrival. Public-pool live occupancy has no verified official source, so it is omitted rather than faked.
- Offline, the last good data shows labelled with its fetched time; live data needs a network connection.

## 開發 · Development

`main` 分支係 minified 發佈版（`assets/app.js`、`assets/style.css` 經 esbuild minify，其餘檔案原樣）；`source` 分支係可讀源碼：`src/` 入面係由 Muse 版移植嘅 TypeScript/React 代碼（UI 模組原樣，`api.ts` 係 localStorage 本地數據層，`fetchers-core.ts`／`feeds.ts` 係擷取器，`types.ts` 係數據形狀，`mapviewer.tsx` 係示意地圖），`src/build.mjs` 用 Bun 打包成可讀 `assets/app.js` + `assets/style.css`。版本 v20270101f。

The `main` branch is the minified published build (`assets/app.js` and `assets/style.css` minified with esbuild, everything else verbatim); the `source` branch is the readable source: `src/` holds the TypeScript/React code ported from the Muse version (UI modules unchanged, `api.ts` the localStorage data layer, `fetchers-core.ts`/`feeds.ts` the fetchers, `types.ts` the data shapes, `mapviewer.tsx` the schematic map), and `src/build.mjs` bundles it with Bun into the readable `assets/app.js` + `assets/style.css`. Version v20270101f.
