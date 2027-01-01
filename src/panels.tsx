import { useMemo, useState } from "react";
import { MapViewer } from "./mapviewer";
import {
  ageLabel,
  bi,
  errorText,
  CARD_ORDER,
  districtByCode,
  DISTRICTS,
  DISTRICT_WEATHER_STATION,
  fmtKm,
  fmtTime,
  haversineKm,
  nearest,
  pointName,
  queueLabel,
  t,
  toggleInList,
  type CardId,
  type Dash,
  type RoutePlace,
  type Favourites,
  type Lang,
  type Settings,
  type SourceId,
} from "./lib";
import { rainAtPoint, rainSummary } from "./cards";
import { PlaceRouteLink } from "./routelink";

/* --------------------------- source metadata --------------------------- */

export interface SourceMeta {
  name: { zh: string; en: string };
  url: string;
  freq: { zh: string; en: string };
}

export const SOURCE_META: Record<SourceId, SourceMeta> = {
  weather: {
    name: { zh: "香港天文台開放數據", en: "Hong Kong Observatory open data" },
    url: "https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=tc",
    freq: { zh: "約每 10 分鐘", en: "about every 10 min" },
  },
  rain: {
    name: { zh: "天文台網格降雨臨近預報", en: "HKO gridded rainfall nowcast" },
    url: "https://data.weather.gov.hk/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast.csv",
    freq: { zh: "每 12 分鐘", en: "every 12 min" },
  },
  aqhi: {
    name: { zh: "環境保護署 AQHI", en: "EPD AQHI" },
    url: "https://www.aqhi.gov.hk",
    freq: { zh: "每小時", en: "hourly" },
  },
  ae: {
    name: { zh: "醫院管理局急症室等候時間", en: "Hospital Authority A&E waiting times" },
    url: "https://www.ha.org.hk/opendata/aed/aedwtdata2-tc.json",
    freq: { zh: "約每 15 分鐘", en: "about every 15 min" },
  },
  boundary: {
    name: { zh: "入境事務處陸路口岸等候時間", en: "Immigration Dept land boundary waiting time" },
    url: "https://data.gov.hk/en-data/dataset/hk-immd-set28-land-boundary-control-points-waiting-time",
    freq: { zh: "約每 15 分鐘", en: "about every 15 min" },
  },
  parking: {
    name: { zh: "運輸署停車場空位（DATA.GOV.HK）", en: "Transport Dept parking vacancies (DATA.GOV.HK)" },
    url: "https://api.data.gov.hk/v1/carpark-info-vacancy?data=info&vehicleTypes=privateCar&lang=zh_TW",
    freq: { zh: "因停車場而異", en: "varies by car park" },
  },
  street: {
    name: { zh: "運輸署路邊泊車位（咪錶／感應器）", en: "Transport Dept on-street parking (metered / sensor)" },
    url: "https://data.gov.hk/en-data/dataset/hk-td-tis_21-parking-vacancy-data",
    freq: { zh: "每分鐘至每日不等", en: "every minute to daily" },
  },
  traffic: {
    name: { zh: "運輸署特別交通消息", en: "Transport Dept special traffic news" },
    url: "https://data.gov.hk/en-data/dataset/hk-td-tis_1-special-traffic-news/resource/33bd4d2f-73e1-4a4e-9f1c-a7a6f3860fcc",
    freq: { zh: "即時", en: "real-time" },
  },
  journey: {
    name: { zh: "運輸署行車時間指標", en: "Transport Dept journey time indicators" },
    url: "https://resource.data.one.gov.hk/td/jss/Journeytimev2.xml",
    freq: { zh: "每 2 分鐘", en: "every 2 min" },
  },
  cctv: {
    name: { zh: "運輸署交通快拍圖像", en: "Transport Dept traffic snapshot images" },
    url: "https://data.gov.hk/en-data/dataset/hk-td-tis_2-traffic-snapshot-images",
    freq: { zh: "約每 2 分鐘", en: "about every 2 min" },
  },
  water: {
    name: { zh: "水務署暫停供水通告（DATA.GOV.HK）", en: "WSD water suspension notices (DATA.GOV.HK)" },
    url: "https://data.gov.hk/en-data/dataset/hk-wsd-wsd9-temporary-water-suspension-notices",
    freq: { zh: "原檔每 5 分鐘；主機連唔上時用歷史檔案（每日）", en: "source every 5 min; Historical Archive (daily) if WSD host unreachable" },
  },
  outdoors: {
    name: { zh: "天文台潮汐／日出日落", en: "HKO tide / sunrise & sunset" },
    url: "https://data.weather.gov.hk/weatherAPI/hko_data/tide/ALL_en.csv",
    freq: { zh: "潮汐每 5 分鐘", en: "tide every 5 min" },
  },
  food: {
    name: { zh: "食物安全中心食物警報", en: "Centre for Food Safety food alerts" },
    url: "https://www.cfs.gov.hk/filemanager/foodalert/english/foodalert_datagovhk.xml",
    freq: { zh: "有新警報時", en: "when alerts are issued" },
  },
  ev: {
    name: { zh: "環保署公眾電動車充電站清單", en: "EPD public EV charging stations list" },
    url: "https://data.gov.hk/en-data/dataset/hk-epd-eb-ev-charging-stations",
    freq: { zh: "每季（位置參考）", en: "quarterly (locations only)" },
  },
  beach: {
    name: { zh: "環保署泳灘水質等級", en: "EPD beach water quality grading" },
    url: "https://cd.epic.epd.gov.hk/beachpsi/en/beach2.rss",
    freq: { zh: "抽樣後 48 小時內", en: "within 48h after sampling" },
  },
  health: {
    name: { zh: "醫管局專科輪候／衞生防護中心流感速遞", en: "HA specialist waits / CHP Flu Express" },
    url: "https://www.ha.org.hk/opendata/sop/sop-waiting-time-en.json",
    freq: { zh: "專科每季；流感每周", en: "specialist quarterly; flu weekly" },
  },
  holidays: {
    name: { zh: "1823 公眾假期曆", en: "1823 public holiday calendar" },
    url: "https://www.1823.gov.hk/common/ical/en.json",
    freq: { zh: "跟政府憲報", en: "follows the Gazette" },
  },
  places: {
    name: { zh: "地政總署 CSDI 地點圖層", en: "Lands Department CSDI place layers" },
    url: "https://portal.csdi.gov.hk",
    freq: { zh: "不定期", en: "occasional" },
  },
  facilities: {
    name: { zh: "食環署設施／持牌食肆＋CSDI 設施圖層＋衞生署持牌藥房＋教育局學校", en: "FEHD facilities / licensed restaurants + CSDI layers + DH licensed pharmacies + EDB schools" },
    url: "https://portal.csdi.gov.hk",
    freq: { zh: "不定期（逐類標明）", en: "occasional (labelled per type)" },
  },
  ferry: {
    name: { zh: "港九小輪 ETA 開放數據", en: "Hong Kong & Kowloon Ferry ETA open data" },
    url: "https://www.hkkfeta.com/opendata/route",
    freq: { zh: "每分鐘", en: "every minute" },
  },
  crossferry: {
    name: { zh: "海事處跨境渡輪抵／離港", en: "Marine Department cross-boundary ferry arrivals/departures" },
    url: "https://www.mardep.gov.hk/e_files/en/opendata/arrival_en.csv",
    freq: { zh: "每 5 分鐘", en: "every 5 min" },
  },
  fuel: {
    name: { zh: "消委會油價資訊通（車用燃油牌價）", en: "Consumer Council Oil Price Watch (pump prices)" },
    url: "https://www.consumer.org.hk/pricewatch/oilwatch/opendata/oilprice.json",
    freq: { zh: "有變動時（as-and-when）", en: "as-and-when prices change" },
  },
  pricewatch: {
    name: { zh: "消委會每日格價資訊通", en: "Consumer Council Online Price Watch" },
    url: "https://online-price-watch.consumer.org.hk/opw/opendata/pricewatch.json",
    freq: { zh: "每日", en: "daily" },
  },
  culture: {
    name: { zh: "康文署文化節目", en: "LCSD cultural programmes" },
    url: "https://www.lcsd.gov.hk/datagovhk/event/events.xml",
    freq: { zh: "每日", en: "daily" },
  },
  fx: {
    name: { zh: "金管局每日參考匯率", en: "HKMA daily reference exchange rates" },
    url: "https://api.hkma.gov.hk/public/market-data-and-statistics/monthly-statistical-bulletin/er-ir/er-eeri-daily?pagesize=5",
    freq: { zh: "每日（公布可能滯後）", en: "daily (publication may lag)" },
  },
  wind: {
    name: { zh: "天文台分區風速＋閃電次數", en: "HKO district wind + lightning count" },
    url: "https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind.csv",
    freq: { zh: "風速每 10 分鐘；閃電每小時", en: "wind every 10 min; lightning hourly" },
  },
  pollutants: {
    name: { zh: "環保署過去 24 小時污染物濃度", en: "EPD past-24-hour pollutant concentrations" },
    url: "https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_Eng.xml",
    freq: { zh: "每小時", en: "hourly" },
  },
  roadworks: {
    name: { zh: "運輸署／路政署道路工程位置", en: "TD / Highways Dept roadworks locations" },
    url: "https://data.gov.hk/en-data/dataset/hk-td-tis_18-roadworks-location",
    freq: { zh: "不定期（曾因系統維護暫停更新）", en: "ad-hoc (updates were suspended for system maintenance)" },
  },
  tdas: {
    name: { zh: "運輸署 TDAS 路線車速預測", en: "Transport Dept TDAS route speed forecast" },
    url: "https://data.gov.hk/en-data/dataset/hk-td-tis_28-traffic-data-tdas",
    freq: { zh: "每 5 分鐘（預測）", en: "every 5 min (forecast)" },
  },
  press: {
    name: { zh: "政府新聞處新聞公報", en: "ISD government press releases" },
    url: "https://www.info.gov.hk/gia/rss/general_zh.xml",
    freq: { zh: "有新公報時", en: "as releases are issued" },
  },
  hibor: {
    name: { zh: "金管局港元拆息 HIBOR", en: "HKMA HIBOR fixings" },
    url: "https://api.hkma.gov.hk/public/market-data-and-statistics/monthly-statistical-bulletin/er-ir/hk-interbank-ir-daily?pagesize=5",
    freq: { zh: "每日定息（公布可能滯後）", en: "daily fixing (publication may lag)" },
  },
  urbtix: {
    name: { zh: "康文署城市售票網公開發售節目", en: "LCSD URBTIX events on sale" },
    url: "https://data.gov.hk/en-data/dataset/hk-lcsd-event-urbtix-event",
    freq: { zh: "每日批次", en: "daily batch" },
  },
  programmes: {
    name: { zh: "康文署社區康樂體育活動（SmartPLAY）", en: "LCSD community recreation & sports programmes (SmartPLAY)" },
    url: "https://data.gov.hk/en-data/dataset/hk-lcsd-prog-smartplay-prog",
    freq: { zh: "目錄標示每 10 分鐘；活動約個半月前公布", en: "catalogue says every 10 min; programmes published ~1.5 months ahead" },
  },
  library: {
    name: { zh: "香港公共圖書館 RSS（通告／電子資源／新書）", en: "HK Public Libraries RSS (notices / e-resources / new additions)" },
    url: "https://data.gov.hk/en-data/dataset/hk-lcsd-lib-lib-portal",
    freq: { zh: "每周（新書目錄 RSS 現回傳服務暫停頁）", en: "weekly (new-additions catalogue RSS currently returns a suspension page)" },
  },
  vacancies: {
    name: { zh: "公務員事務局政府職位空缺", en: "Civil Service Bureau government vacancies" },
    url: "https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-tc.json",
    freq: { zh: "每小時", en: "hourly" },
  },
  property: {
    name: { zh: "差餉物業估價署物業市場統計", en: "Rating and Valuation Dept property market statistics" },
    url: "https://data.gov.hk/en-data/dataset/hk-rvd-tsinfo_rvd-property-market-statistics",
    freq: { zh: "每月（最新月份臨時數字）", en: "monthly (latest month provisional)" },
  },
  stats: {
    name: { zh: "政府統計處（消費物價／失業率／人口）", en: "Census and Statistics Dept (CPI / unemployment / population)" },
    url: "https://www.censtatd.gov.hk/en/API.html",
    freq: { zh: "每月／每半年（參考期標明）", en: "monthly / half-yearly (reference periods labelled)" },
  },
  healthx: {
    name: { zh: "衞生防護中心疫苗劑數／呼吸道病原體檢測", en: "CHP vaccination doses / respiratory pathogen detection" },
    url: "https://www.chp.gov.hk/files/misc/statistics-gvp.csv",
    freq: { zh: "疫苗每月；病原體每季公布逐周數字", en: "vaccination monthly; pathogens weekly rows published quarterly" },
  },
  hkmax: {
    name: { zh: "金管局綜合利率／住宅按揭統計", en: "HKMA composite rate / residential mortgage survey" },
    url: "https://api.hkma.gov.hk/public/market-data-and-statistics/monthly-statistical-bulletin/er-ir/composite-ir?pagesize=3",
    freq: { zh: "每月（參考月份標明）", en: "monthly (reference month labelled)" },
  },
  clpev: {
    name: { zh: "中電電動車充電站 API", en: "CLP EV charging stations API" },
    url: "https://data.gov.hk/en-data/dataset/clp-team1-electric-vehicle-charging-stations",
    freq: { zh: "有更新時（新網址優先；舊網址 2027-01-01 停用）", en: "as-and-when (new URL first; old URL stops 2027-01-01)" },
  },
};

export const ALL_SOURCES: SourceId[] = [
  "weather", "rain", "aqhi", "ae", "boundary", "parking", "street",
  "traffic", "journey", "cctv", "water", "outdoors", "food", "ev",
  "beach", "health", "holidays", "places", "facilities", "ferry",
  "crossferry", "fuel", "pricewatch", "culture", "fx",
  "wind", "pollutants", "roadworks", "tdas", "press", "hibor",
  "urbtix", "programmes", "library", "vacancies", "property",
  "stats", "healthx", "hkmax", "clpev",
];

/* ------------------------------ alerts ------------------------------ */

export interface AlertItem {
  card: CardId;
  zh: string;
  en: string;
}

export function buildAlerts(
  dash: Dash,
  settings: Settings,
  favourites: Favourites,
  point: { lat: number; lng: number } | null,
): AlertItem[] {
  const alerts: AlertItem[] = [];
  const th = settings.thresholds;
  if (th.warningInForce && dash.weather.data && dash.weather.data.warnings.length > 0) {
    alerts.push({
      card: "weather",
      zh: `⚠ 天氣警告生效：${dash.weather.data.warnings.map((w) => `${w.name.zh}${w.type.zh ? ` ${w.type.zh}` : ""}`).join("、")}`,
      en: `⚠ Weather warnings in force: ${dash.weather.data.warnings.map((w) => `${w.name.en}${w.type.en ? ` ${w.type.en}` : ""}`).join(", ")}`,
    });
  }
  if (th.warningInForce && dash.wind.data?.lightning) {
    const total =
      (dash.wind.data.lightning.cloudGround ?? 0) +
      (dash.wind.data.lightning.cloudCloud ?? 0);
    if (total > 0) {
      alerts.push({
        card: "weather",
        zh: `⚡ 上一個完整小時錄得閃電 ${total} 次（雲對地 ${dash.wind.data.lightning.cloudGround ?? "—"}、雲間 ${dash.wind.data.lightning.cloudCloud ?? "—"}）`,
        en: `⚡ ${total} lightning strikes in the last complete hour (cloud-to-ground ${dash.wind.data.lightning.cloudGround ?? "—"}, cloud-to-cloud ${dash.wind.data.lightning.cloudCloud ?? "—"})`,
      });
    }
  }
  if (th.warningInForce && dash.wind.data?.stations.length) {
    const gustMax = Math.max(...dash.wind.data.stations.map((s) => s.gust ?? -1));
    if (gustMax >= 50) {
      const st = dash.wind.data.stations.find((s) => s.gust === gustMax);
      alerts.push({
        card: "outdoors",
        zh: `💨 強陣風：${st?.name.zh ?? ""} ${gustMax} km/h`,
        en: `💨 Strong gusts: ${gustMax} km/h at ${st?.name.en ?? ""}`,
      });
    }
  }
  if (th.aqhiAtLeast != null && dash.aqhi.data) {
    const hot = dash.aqhi.data.stations.filter(
      (s) => s.aqhi != null && s.aqhi >= (th.aqhiAtLeast ?? 99),
    );
    if (hot.length > 0) {
      const top = [...hot].sort((a, b) => (b.aqhi ?? 0) - (a.aqhi ?? 0))[0];
      if (top) {
        alerts.push({
          card: "aqhi",
          zh: `⚠ AQHI 達 ${top.aqhiLabel}（${top.name.zh}，${top.risk.zh}），達到你定嘅 ${th.aqhiAtLeast} 門檻`,
          en: `⚠ AQHI ${top.aqhiLabel} at ${top.name.en} (${top.risk.en}) — at or above your threshold of ${th.aqhiAtLeast}`,
        });
      }
    }
  }
  if (th.parkingBelow != null && dash.parking.data) {
    for (const id of favourites.carparks) {
      const p = dash.parking.data.carparks.find((c) => c.id === id);
      if (p && p.vacancy != null && p.vacancy < th.parkingBelow) {
        alerts.push({
          card: "parking",
          zh: `⚠ 收藏停車場 ${p.name.zh} 只剩 ${p.vacancy} 個空位（低過你定嘅 ${th.parkingBelow}）`,
          en: `⚠ Favourite car park ${p.name.en} has only ${p.vacancy} vacancies (below your ${th.parkingBelow})`,
        });
      }
    }
  }
  if (th.boundaryWorsen && dash.boundary.data) {
    const busy = dash.boundary.data.points.filter(
      (p) => p.resident.arr === 2 || p.resident.dep === 2,
    );
    for (const p of busy) {
      alerts.push({
        card: "boundary",
        zh: `⚠ ${pointName("zh", p.code)}居民通道非常繁忙（出境${queueLabel("zh", p.resident.dep, "resident").label}／入境${queueLabel("zh", p.resident.arr, "resident").label}）`,
        en: `⚠ ${pointName("en", p.code)} resident channels very busy (out ${queueLabel("en", p.resident.dep, "resident").label} / in ${queueLabel("en", p.resident.arr, "resident").label})`,
      });
    }
  }
  if (th.rainSoon && dash.rain.data) {
    const local = point ? rainAtPoint(dash.rain.data, point.lat, point.lng) : null;
    const values = local
      ? local.values
      : dash.rain.data.steps.map((s) => s.territoryMax);
    const soon = values.slice(0, 2).some((v) => (v ?? 0) >= 0.5);
    if (soon) {
      alerts.push({
        card: "rain",
        zh: `🌧 未來一小時預計落雨（${point ? "你地區" : "全港"}）——帶遮`,
        en: `🌧 Rain expected within the hour (${point ? "your district" : "territory-wide"}) — take an umbrella`,
      });
    }
  }
  return alerts;
}

/* --------------------------- my district --------------------------- */

export function MyDistrictPanel({
  lang,
  dash,
  settings,
  onSettings,
  gpsPoint,
  onGps,
  toast,
  scrollToCard,
}: {
  lang: Lang;
  dash: Dash;
  settings: Settings;
  onSettings: (next: Settings) => void;
  gpsPoint: { lat: number; lng: number } | null;
  onGps: (point: { lat: number; lng: number } | null) => void;
  toast: (msg: string) => void;
  scrollToCard: (card: CardId) => void;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [locating, setLocating] = useState(false);
  const active = districtByCode(settings.activeDistrict);
  const point = gpsPoint ?? (active ? { lat: active.lat, lng: active.lng } : null);

  const setSlot = (slot: "home" | "company", code: string) => {
    const next: Settings = {
      ...settings,
      districts: { ...settings.districts, [slot]: code || null },
      activeDistrict: code || settings.activeDistrict,
    };
    onSettings(next);
    const d = districtByCode(code);
    toast(
      d
        ? L(
            `${slot === "home" ? "屋企" : "公司"}已設為${d.name.zh}，並切換到呢區`,
            `${slot === "home" ? "Home" : "Company"} set to ${d.name.en} and now active`,
          )
        : L("已清除", "Cleared"),
    );
  };

  const toggleFrequent = (code: string) => {
    const frequent = toggleInList(settings.districts.frequent, code).slice(0, 6);
    onSettings({ ...settings, districts: { ...settings.districts, frequent } });
    const d = districtByCode(code);
    toast(
      frequent.includes(code)
        ? L(`已加入常用地區：${d?.name.zh}`, `Added to frequent: ${d?.name.en}`)
        : L(`已移除常用地區：${d?.name.zh}`, `Removed from frequent: ${d?.name.en}`),
    );
  };

  const activate = (code: string | null) => {
    onSettings({ ...settings, activeDistrict: code });
    onGps(null);
    const d = districtByCode(code);
    toast(
      d
        ? L(`已切換到${d.name.zh}（地區中心約數）`, `Now showing ${d.name.en} (approximate district centre)`)
        : L("已清除地區，顯示全港", "District cleared — showing territory-wide"),
    );
  };

  const locate = () => {
    if (!("geolocation" in navigator)) {
      toast(L("呢部裝置／瀏覽器唔支援定位，請揀地區。", "Location is not supported here — please pick a district."));
      return;
    }
    setLocating(true);
    toast(L("定位中…請容許位置權限", "Locating… please allow location access"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        onGps(here);
        const nearestDistrict = nearest(
          DISTRICTS.map((d) => ({ ...d })),
          here.lat,
          here.lng,
        );
        toast(
          L(
            `已定位${nearestDistrict ? `，最近地區中心係${nearestDistrict.item.name.zh}（約 ${fmtKm(nearestDistrict.km, "zh")}）` : ""}。座標只留喺裝置，唔會上傳。`,
            `Located${nearestDistrict ? `; nearest district centre is ${nearestDistrict.item.name.en} (about ${fmtKm(nearestDistrict.km, "en")})` : ""}. Coordinates stay on this device.`,
          ),
        );
      },
      (err) => {
        setLocating(false);
        toast(
          err.code === err.PERMISSION_DENIED
            ? L("位置權限被拒。瀏覽器可能攞唔到定位——請喺下面揀地區，一樣做到本地化。", "Location permission denied. The browser may not provide location — pick a district below instead; localisation works the same.")
            : L("暫時攞唔到位置，請喺下面揀地區。", "Location unavailable right now — please pick a district below."),
        );
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  };

  /* localised lines */
  const lines: { card: CardId; zh: string; en: string }[] = [];
  if (point) {
    const labelZh = gpsPoint ? "你位置" : (active?.name.zh ?? "");
    const labelEn = gpsPoint ? "your location" : (active?.name.en ?? "");
    const w = dash.weather.data;
    if (w) {
      const stationEn = active ? DISTRICT_WEATHER_STATION[active.code] : null;
      const station = stationEn
        ? w.stations.find((s) => s.name.en === stationEn)
        : w.stations.find((s) => s.name.en === "Hong Kong Observatory");
      if (station) {
        lines.push({
          card: "weather",
          zh: `${labelZh}代表氣溫站 ${station.name.zh}：${station.temp != null ? `${station.temp}°C` : "無讀數"}${w.humidity != null ? `，濕度 ${w.humidity}%` : ""}`,
          en: `Representative station for ${labelEn}: ${station.name.en} ${station.temp != null ? `${station.temp}°C` : "no reading"}${w.humidity != null ? `, humidity ${w.humidity}%` : ""}`,
        });
      }
    }
    if (dash.rain.data) {
      const local = rainAtPoint(dash.rain.data, point.lat, point.lng);
      if (local) {
        lines.push({
          card: "rain",
          zh: `${labelZh}降雨：${rainSummary("zh", local.values, dash.rain.data.steps.map((s) => s.end))}`,
          en: `Rain at ${labelEn}: ${rainSummary("en", local.values, dash.rain.data.steps.map((s) => s.end))}`,
        });
      }
    }
    const places = dash.places.data;
    const aqhi = dash.aqhi.data;
    if (places && aqhi) {
      const nearStation = nearest(places.aqhiStations, point.lat, point.lng);
      const reading = nearStation
        ? aqhi.stations.find(
            (s) =>
              s.name.en.toLowerCase().includes(nearStation.item.name.en.toLowerCase()) ||
              nearStation.item.name.en.toLowerCase().includes(s.name.en.toLowerCase()),
          )
        : null;
      if (nearStation) {
        lines.push({
          card: "aqhi",
          zh: `最近 AQHI 站 ${nearStation.item.name.zh}（約 ${fmtKm(nearStation.km, "zh")}）${reading ? `：AQHI ${reading.aqhiLabel}，${reading.risk.zh}` : "：暫無對應讀數"}`,
          en: `Nearest AQHI station ${nearStation.item.name.en} (about ${fmtKm(nearStation.km, "en")})${reading ? `: AQHI ${reading.aqhiLabel}, ${reading.risk.en}` : ": no matching reading"}`,
        });
      }
    }
    if (dash.parking.data) {
      const nearParks = dash.parking.data.carparks
        .filter((p) => p.lat != null && p.lng != null && p.vacancy != null)
        .map((p) => ({
          p,
          km: haversineKm(point.lat, point.lng, p.lat as number, p.lng as number),
        }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3);
      if (nearParks.length > 0) {
        lines.push({
          card: "parking",
          zh: `附近停車場：${nearParks.map(({ p, km }) => `${p.name.zh} ${p.vacancy} 個空位（${fmtKm(km, "zh")}）`).join("；")}`,
          en: `Nearby parking: ${nearParks.map(({ p, km }) => `${p.name.en} ${p.vacancy} vacancies (${fmtKm(km, "en")})`).join("; ")}`,
        });
      }
    }
    if (places && dash.ae.data) {
      const nearHosp = nearest(places.hospitals, point.lat, point.lng);
      const reading = nearHosp
        ? dash.ae.data.hospitals.find(
            (h) =>
              h.name.en.toLowerCase().includes(nearHosp.item.name.en.toLowerCase().split(" (")[0] ?? "") ||
              nearHosp.item.name.en.toLowerCase().includes(h.name.en.toLowerCase()),
          )
        : null;
      if (nearHosp) {
        lines.push({
          card: "ae",
          zh: `最近醫院 ${nearHosp.item.name.zh}（約 ${fmtKm(nearHosp.km, "zh")}）${reading ? `：急症室第4/5類半數等候 ${reading.t45p50.zh}` : ""}`,
          en: `Nearest hospital ${nearHosp.item.name.en} (about ${fmtKm(nearHosp.km, "en")})${reading ? `: A&E Cat 4/5 median wait ${reading.t45p50.en}` : ""}`,
        });
      }
    }
    const keywords = active?.keywords ?? [];
    if (dash.water.data && keywords.length > 0) {
      const mine = dash.water.data.notices.filter(
        (n) => n.active && keywords.some((k) => n.raw.includes(k)),
      );
      lines.push({
        card: "water",
        zh: mine.length > 0 ? `⚠ ${labelZh}有 ${mine.length} 則現正／即將停水通告` : `${labelZh}暫無現正／即將停水通告`,
        en: mine.length > 0 ? `⚠ ${mine.length} current/upcoming water suspension notice(s) in ${labelEn}` : `No current/upcoming water suspension notices in ${labelEn}`,
      });
    } else if (dash.water.error && !dash.water.data) {
      lines.push({
        card: "water",
        zh: "停水來源暫時攞唔到，未能確認你地區有無停水",
        en: "Water source unavailable — cannot confirm suspensions in your district",
      });
    }
    if (dash.traffic.data && keywords.length > 0) {
      const mine = dash.traffic.data.messages.filter((m) =>
        keywords.some((k) => m.text.zh.includes(k) || m.text.en.includes(k)),
      );
      lines.push({
        card: "traffic",
        zh: mine.length > 0
          ? `${labelZh}相關交通消息 ${mine.length} 則：${(mine[0]?.text.zh ?? "").slice(0, 50)}…`
          : `${labelZh}暫無相關特別交通消息`,
        en: mine.length > 0
          ? `${mine.length} traffic item(s) mentioning ${labelEn}: ${(mine[0]?.text.en ?? "").slice(0, 70)}…`
          : `No special traffic news mentioning ${labelEn}`,
      });
    }
  }

  const districtSelect = (
    id: string,
    label: string,
    value: string | null,
    onChange: (code: string) => void,
  ) => (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="w-16 shrink-0 font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
      >
        <option value="">{L("未設定", "Not set")}</option>
        {DISTRICTS.map((d) => (
          <option key={d.code} value={d.code}>
            {bi(lang, d.name)}
          </option>
        ))}
      </select>
    </div>
  );

  const savedChips: { code: string; role: string }[] = [];
  if (settings.districts.home)
    savedChips.push({ code: settings.districts.home, role: L("屋企", "Home") });
  if (settings.districts.company)
    savedChips.push({ code: settings.districts.company, role: L("公司", "Company") });
  for (const code of settings.districts.frequent) {
    if (!savedChips.some((c) => c.code === code))
      savedChips.push({ code, role: L("常用", "Frequent") });
  }

  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "揀屋企／公司／常用地區，成版會本地化：代表氣溫站、最近 AQHI 站、附近停車場、最近醫院、該區停水同交通消息。地區中心係約數；定位座標只留喺裝置，唔會上傳或儲存。",
          "Save home / company / frequent districts and the dashboard localises: representative temperature station, nearest AQHI station, nearby parking, nearest hospital, and water/traffic notices for the area. District centres are approximate; GPS coordinates stay on this device and are never uploaded or stored.",
        )}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {districtSelect("district-home", L("屋企", "Home"), settings.districts.home, (c) => setSlot("home", c))}
        {districtSelect("district-company", L("公司", "Company"), settings.districts.company, (c) => setSlot("company", c))}
      </div>
      <div className="mt-3">
        <span className="font-medium">{L("常用地區（最多 6 個）", "Frequent districts (up to 6)")}</span>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {DISTRICTS.map((d) => {
            const on = settings.districts.frequent.includes(d.code);
            return (
              <button
                key={d.code}
                type="button"
                aria-pressed={on}
                onClick={() => toggleFrequent(d.code)}
                className="rounded-full px-3 py-1.5 text-sm font-medium"
                style={
                  on
                    ? { background: "var(--accent)", color: "var(--on-accent)" }
                    : { background: "var(--mist)", color: "var(--text)" }
                }
              >
                {on ? "✓ " : ""}{bi(lang, d.name)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="font-medium">{L("而家睇緊：", "Showing:")}</span>
        <button
          type="button"
          aria-pressed={!active && !gpsPoint}
          onClick={() => activate(null)}
          className="rounded-full px-3.5 py-1.5 font-medium"
          style={
            !active && !gpsPoint
              ? { background: "var(--accent)", color: "var(--on-accent)" }
              : { background: "var(--mist)", color: "var(--text)" }
          }
        >
          {L("全港", "Territory-wide")}
        </button>
        {savedChips.map(({ code, role }) => {
          const d = districtByCode(code);
          if (!d) return null;
          const on = settings.activeDistrict === code && !gpsPoint;
          return (
            <button
              key={code}
              type="button"
              aria-pressed={on}
              onClick={() => activate(code)}
              className="rounded-full px-3.5 py-1.5 font-medium"
              style={
                on
                  ? { background: "var(--accent)", color: "var(--on-accent)" }
                  : { background: "var(--mist)", color: "var(--text)" }
              }
            >
              {role} · {bi(lang, d.name)}
            </button>
          );
        })}
        <button
          type="button"
          onClick={locate}
          disabled={locating}
          aria-pressed={Boolean(gpsPoint)}
          className="rounded-full border border-[var(--border)] px-3.5 py-1.5 font-medium disabled:opacity-60"
        >
          {locating ? L("定位中…", "Locating…") : gpsPoint ? L("✓ 已定位（再㩒更新）", "✓ Located (tap to update)") : L("用我位置", "Use my location")}
        </button>
        {gpsPoint && (
          <button
            type="button"
            onClick={() => {
              onGps(null);
              toast(L("已清除定位，返去地區模式", "Location cleared — back to district mode"));
            }}
            className="rounded-full border border-[var(--border)] px-3.5 py-1.5 font-medium"
          >
            {L("清除定位", "Clear location")}
          </button>
        )}
      </div>
      {lines.length > 0 && (
        <ul className="mt-3 space-y-1" aria-label={L("地區本地資訊", "Localised district information")}>
          {lines.map((line, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => scrollToCard(line.card)}
                className="flex w-full items-start gap-2 rounded-xl bg-[var(--mist)] px-3 py-2 text-left leading-relaxed"
              >
                <span className="flex-1">{lang === "zh" ? line.zh : line.en}</span>
                <span aria-hidden className="opacity-60">›</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!point && (
        <p className="mt-3 text-sm text-[var(--dim)]">
          {L("未揀地區——揀上面任何一個，或者用定位，呢度會即刻顯示本地資訊。", "No district chosen yet — pick one above or use location and local information appears here.")}
        </p>
      )}
    </div>
  );
}

/* ------------------------------- map ------------------------------- */

type MapLayer = "parking" | "aqhi" | "hospitals" | "boundary" | "cctv" | "water" | "roadworks" | `fac-${string}`;

export function MapPanel({
  lang,
  dash,
  point,
  pointLabel,
  favourites,
  onLoadFacilityType,
  toast,
}: {
  lang: Lang;
  dash: Dash;
  point: { lat: number; lng: number } | null;
  pointLabel: string;
  favourites: Favourites;
  onLoadFacilityType?: (type: string) => void;
  toast: (msg: string) => void;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [layers, setLayers] = useState<MapLayer[]>(["parking", "aqhi"]);
  const [unavailable, setUnavailable] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  const layerMeta: { id: MapLayer; label: string; cap: number }[] = [
    { id: "parking", label: L("停車場", "Parking"), cap: 60 },
    { id: "aqhi", label: "AQHI", cap: 30 },
    { id: "hospitals", label: L("醫院", "Hospitals"), cap: 30 },
    { id: "boundary", label: L("口岸", "Boundary"), cap: 12 },
    { id: "cctv", label: "CCTV", cap: 60 },
    { id: "water", label: L("停水", "Water"), cap: 30 },
    { id: "fac-toilet", label: L("公廁", "Toilets"), cap: 60 },
    { id: "fac-water", label: L("飲水機", "Water dispensers"), cap: 60 },
    { id: "fac-library", label: L("圖書館", "Libraries"), cap: 60 },
    { id: "fac-sports", label: L("體育館", "Sports centres"), cap: 60 },
    { id: "fac-clinic", label: L("診所", "Clinics"), cap: 60 },
    { id: "fac-recycling", label: L("回收點", "Recycling"), cap: 60 },
    { id: "fac-postbox", label: L("郵筒", "Post boxes"), cap: 60 },
    { id: "fac-aed", label: L("AED（民安隊）", "AED (CAS only)"), cap: 60 },
    { id: "fac-school", label: L("學校", "Schools"), cap: 60 },
    { id: "roadworks", label: L("道路工程", "Roadworks"), cap: 60 },
  ];

  const pins = useMemo(() => {
    // Place pins also carry the place so the selected-pin detail (and
    // the list fallback) can render the name as a Google Maps route
    // link, same as the cards (facilities walking v2026.12.31-8;
    // parking / hospitals / boundary generalised v2026.12.31-9).
    const out: {
      label: string;
      lat: number;
      lng: number;
      detail: string;
      routePlace?: RoutePlace;
      routeWalking?: boolean;
      routeRest?: string;
    }[] = [];
    const origin = point ?? { lat: 22.35, lng: 114.15 };
    const byDistance = <T extends { lat: number | null; lng: number | null }>(items: T[]) =>
      items
        .filter((i) => i.lat != null && i.lng != null)
        .map((i) => ({ i, km: haversineKm(origin.lat, origin.lng, i.lat as number, i.lng as number) }))
        .sort((a, b) => a.km - b.km);
    if (layers.includes("parking") && dash.parking.data) {
      const favs = dash.parking.data.carparks.filter((p) => favourites.carparks.includes(p.id));
      const rest = byDistance(dash.parking.data.carparks.filter((p) => !favourites.carparks.includes(p.id)));
      for (const p of favs) {
        if (p.lat != null && p.lng != null)
          out.push({
            label: `🅿 ${bi(lang, p.name)}`,
            lat: p.lat,
            lng: p.lng,
            detail: L(`${p.name.zh}：${p.vacancy ?? "無資料"} 個空位（收藏）`, `${p.name.en}: ${p.vacancy ?? "no data"} vacancies (favourite)`),
            routePlace: p,
            routeRest: L(
              `${p.vacancy ?? "無資料"} 個空位（收藏）`,
              `${p.vacancy ?? "no data"} vacancies (favourite)`,
            ),
          });
      }
      for (const { i: p, km } of rest.slice(0, 60)) {
        out.push({
          label: `🅿 ${bi(lang, p.name)}`,
          lat: p.lat as number,
          lng: p.lng as number,
          detail: L(`${p.name.zh}：${p.vacancy ?? "無資料"} 個空位，約 ${fmtKm(km, "zh")}`, `${p.name.en}: ${p.vacancy ?? "no data"} vacancies, about ${fmtKm(km, "en")}`),
          routePlace: p,
          routeRest: L(
            `${p.vacancy ?? "無資料"} 個空位，約 ${fmtKm(km, "zh")}`,
            `${p.vacancy ?? "no data"} vacancies, about ${fmtKm(km, "en")}`,
          ),
        });
      }
    }
    if (layers.includes("aqhi") && dash.places.data) {
      for (const s of dash.places.data.aqhiStations) {
        if (s.lat == null || s.lng == null) continue;
        const reading = dash.aqhi.data?.stations.find(
          (r) => r.name.en.toLowerCase().includes(s.name.en.toLowerCase()) || s.name.en.toLowerCase().includes(r.name.en.toLowerCase()),
        );
        out.push({
          label: `AQHI ${bi(lang, s.name)}${reading ? ` ${reading.aqhiLabel}` : ""}`,
          lat: s.lat,
          lng: s.lng,
          detail: reading
            ? L(`${s.name.zh} AQHI ${reading.aqhiLabel}（${reading.risk.zh}）`, `${s.name.en} AQHI ${reading.aqhiLabel} (${reading.risk.en})`)
            : L(`${s.name.zh} AQHI 站`, `${s.name.en} AQHI station`),
        });
      }
    }
    if (layers.includes("hospitals") && dash.places.data) {
      for (const h of dash.places.data.hospitals) {
        if (h.lat == null || h.lng == null) continue;
        const reading = dash.ae.data?.hospitals.find(
          (r) => r.name.en.toLowerCase().includes(h.name.en.toLowerCase().split(" (")[0] ?? "") || h.name.en.toLowerCase().includes(r.name.en.toLowerCase()),
        );
        out.push({
          label: `🏥 ${bi(lang, h.name)}`,
          lat: h.lat,
          lng: h.lng,
          detail: reading
            ? L(`${h.name.zh}：急症室第4/5類半數等候 ${reading.t45p50.zh}`, `${h.name.en}: A&E Cat 4/5 median wait ${reading.t45p50.en}`)
            : bi(lang, h.name),
          routePlace: h,
          routeRest: reading
            ? L(
                `急症室第4/5類半數等候 ${reading.t45p50.zh}`,
                `A&E Cat 4/5 median wait ${reading.t45p50.en}`,
              )
            : "",
        });
      }
    }
    if (layers.includes("boundary") && dash.places.data) {
      for (const c of dash.places.data.controlPoints) {
        if (c.lat == null || c.lng == null) continue;
        out.push({
          label: `🛂 ${bi(lang, c.name)}`,
          lat: c.lat,
          lng: c.lng,
          detail: bi(lang, c.name),
          routePlace: c,
          routeRest: "",
        });
      }
    }
    if (layers.includes("cctv") && dash.cctv.data) {
      const favs = dash.cctv.data.cameras.filter((c) => favourites.cctv.includes(c.key));
      const rest = byDistance(dash.cctv.data.cameras.filter((c) => !favourites.cctv.includes(c.key)));
      for (const c of favs) {
        if (c.lat != null && c.lng != null)
          out.push({ label: `📷 ${c.key}`, lat: c.lat, lng: c.lng, detail: L(`鏡頭 ${c.key}：${c.desc.zh}（收藏）`, `Camera ${c.key}: ${c.desc.en} (favourite)`) });
      }
      for (const { i: c, km } of rest.slice(0, 60)) {
        out.push({
          label: `📷 ${c.key}`,
          lat: c.lat as number,
          lng: c.lng as number,
          detail: L(`鏡頭 ${c.key}：${c.desc.zh}，約 ${fmtKm(km, "zh")}`, `Camera ${c.key}: ${c.desc.en}, about ${fmtKm(km, "en")}`),
        });
      }
    }
    if (layers.includes("water")) {
      // Water notices carry no coordinates in the open feed; show district
      // centres for districts named in notices, labelled as approximate.
      const notices = dash.water.data?.notices ?? [];
      for (const d of DISTRICTS) {
        const count = notices.filter((n) => n.active && d.keywords.some((k) => n.raw.includes(k))).length;
        if (count > 0) {
          out.push({
            label: `🚱 ${bi(lang, d.name)} ×${count}`,
            lat: d.lat,
            lng: d.lng,
            detail: L(`${d.name.zh}有 ${count} 則現正／即將停水通告（圖釘喺地區中心，約數）`, `${count} current/upcoming water notice(s) in ${d.name.en} (pin at approximate district centre)`),
          });
        }
      }
    }
    const facilityIcons: Record<string, string> = {
      toilet: "🚻", water: "🚰", library: "📚", sports: "🏸",
      clinic: "🩺", recycling: "♻️", postbox: "📮", aed: "❤️", school: "🏫",
    };
    if (layers.includes("roadworks") && dash.roadworks.data) {
      for (const { i: r, km } of byDistance(dash.roadworks.data.items).slice(0, 60)) {
        const rest = [
          bi(lang, r.status),
          bi(lang, r.description),
          r.start || r.end ? `${r.start ?? "—"} → ${r.end ?? "—"}` : "",
          L(`約 ${fmtKm(km, "zh")}`, `about ${fmtKm(km, "en")}`),
        ].filter(Boolean).join(" · ");
        out.push({
          label: `🚧 ${bi(lang, r.road)}`,
          lat: r.lat as number,
          lng: r.lng as number,
          detail: [bi(lang, r.road), rest].filter(Boolean).join(" · "),
          routePlace: { name: r.road, lat: r.lat, lng: r.lng },
          routeRest: rest,
        });
      }
    }
    for (const layer of layers) {
      if (!layer.startsWith("fac-") || !dash.facilities.data) continue;
      const type = layer.slice(4);
      const items = dash.facilities.data.items.filter((i) => i.type === type);
      for (const { i, km } of byDistance(items).slice(0, 60)) {
        const rest = [
          bi(lang, i.address),
          bi(lang, i.hours),
          L(`約 ${fmtKm(km, "zh")}`, `about ${fmtKm(km, "en")}`),
          type === "aed"
            ? L("只涵蓋民安隊辦事處／訓練中心，唔係全港所有 AED；緊急打 999", "CAS offices/training centres only, not all AEDs; call 999 in an emergency")
            : "",
        ].filter(Boolean).join(" · ");
        out.push({
          label: `${facilityIcons[type] ?? "📍"} ${bi(lang, i.name)}`,
          lat: i.lat as number,
          lng: i.lng as number,
          detail: [bi(lang, i.name), rest].filter(Boolean).join(" · "),
          routePlace: i,
          routeWalking: true,
          routeRest: rest,
        });
      }
    }
    return out;
  }, [layers, dash, point, favourites, lang]);

  const toggleLayer = (id: MapLayer, label: string) => {
    setSelected(null);
    if (id.startsWith("fac-") && !layers.includes(id)) {
      onLoadFacilityType?.(id.slice(4));
    }
    setLayers((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      toast(
        prev.includes(id)
          ? L(`已隱藏地圖圖層：${label}`, `Map layer hidden: ${label}`)
          : L(`已顯示地圖圖層：${label}`, `Map layer shown: ${label}`),
      );
      return next;
    });
  };

  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `圖層可開關；為咗快，停車場、CCTV 同設施只顯示${pointLabel ? `離${pointLabel}` : "離全港中心"}最近 60 個（收藏優先）。AED 圖層只涵蓋民安隊辦事處／訓練中心。持牌食肆同藥房名單無座標，所以無地圖圖釘。㩒圖釘睇詳情。`,
          `Toggle layers; for speed, parking, CCTV and facilities show only the 60 nearest to ${pointLabel || "the territory centre"} (favourites first). The AED layer covers CAS offices/training centres only. Licensed restaurant and pharmacy lists carry no coordinates, so they have no map pins. Tap a pin for details.`,
        )}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={L("地圖圖層", "Map layers")}>
        {layerMeta.map(({ id, label }) => {
          const on = layers.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => toggleLayer(id, label)}
              className="rounded-full px-3.5 py-1.5 font-medium"
              style={
                on
                  ? { background: "var(--accent)", color: "var(--on-accent)" }
                  : { background: "var(--mist)", color: "var(--text)" }
              }
            >
              {on ? "✓ " : ""}{label}
            </button>
          );
        })}
      </div>
      {unavailable ? (
        <div className="mt-3 rounded-xl bg-[var(--mist)] px-4 py-3" role="status">
          <p className="font-semibold">
            {L("地圖暫時載入唔到，改用清單顯示同一批地點：", "The map could not load — here is the same set of places as a list:")}
          </p>
          <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto text-sm">
            {pins.slice(0, 80).map((p, i) => (
              <li key={i}>
                {p.routePlace ? (
                  <>
                    <PlaceRouteLink
                      lang={lang}
                      place={p.routePlace}
                      walking={p.routeWalking}
                      className="py-0.5 font-medium"
                    />
                    {p.routeRest ? ` · ${p.routeRest}` : ""}
                  </>
                ) : (
                  p.detail
                )}
              </li>
            ))}
            {pins.length === 0 && <li>{L("未揀圖層或無地點。", "No layers selected or no places.")}</li>}
          </ul>
        </div>
      ) : (
        <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--border)]">
          <MapViewer
            places={pins.map((p) => ({ label: p.label, lat: p.lat, lng: p.lng }))}
            center={point ?? { lat: 22.35, lng: 114.15 }}
            zoom={point ? 12 : 10}
            selectedIndex={selected}
            onSelectPlace={(index) => {
              setSelected(index);
              if (index != null && pins[index]) toast(pins[index].detail);
            }}
            onUnavailable={() => {
              setUnavailable(true);
              toast(L("地圖載入唔到，已改用清單顯示", "Map unavailable — switched to list view"));
            }}
            style={{ height: 380, width: "100%" }}
          />
        </div>
      )}
      {selected != null && pins[selected] && (
        <p className="mt-2 rounded-xl bg-[var(--mist)] px-3 py-2 font-medium" role="status">
          {pins[selected].routePlace ? (
            <>
              <PlaceRouteLink
                lang={lang}
                place={pins[selected].routePlace}
                walking={pins[selected].routeWalking}
                className="py-0.5"
              />
              {pins[selected].routeRest ? ` · ${pins[selected].routeRest}` : ""}
              <span className="mt-0.5 block text-sm font-normal text-[var(--dim)]">
                {pins[selected].routeWalking
                  ? L("撳設施名開 Google Maps 步行路線。", "Tap the facility name for walking directions in Google Maps.")
                  : L("撳名開 Google Maps 路線（交通方式由 Google Maps 決定）。", "Tap the name for directions in Google Maps (travel mode is Google Maps' choice).")}
              </span>
            </>
          ) : (
            pins[selected].detail
          )}
        </p>
      )}
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L(
          `顯示緊 ${pins.length} 個圖釘。停水圖釘喺地區中心（通告本身無座標），係約數。`,
          `Showing ${pins.length} pins. Water pins sit at district centres (notices carry no coordinates) and are approximate.`,
        )}
      </p>
    </div>
  );
}

/* ---------------------------- data health ---------------------------- */

export function DataHealthPanel({
  lang,
  dash,
  busySource,
  onRetrySource,
  onFaultInject,
  toast,
}: {
  lang: Lang;
  dash: Dash;
  busySource: SourceId | null;
  onRetrySource: (source: SourceId) => void;
  onFaultInject: (source: SourceId) => void;
  toast: (msg: string) => void;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [injectSource, setInjectSource] = useState<SourceId>("aqhi");
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "每個來源嘅狀態、最後成功擷取時間、更新頻率同數據集連結。某個來源失敗嗰陣，嗰張卡保留上次成功資料並標明，其餘照常。",
          "Status, last successful fetch, update frequency and dataset link for every source. When one source fails, its card keeps the last good data with a badge; the rest keep working.",
        )}
      </p>
      <ul className="mt-3 divide-y divide-[var(--border)]">
        {ALL_SOURCES.map((source) => {
          const result = dash[source];
          const ok = !result.error && result.data != null;
          const meta = SOURCE_META[source];
          return (
            <li key={source} className="flex items-start gap-2 py-2.5">
              <span
                aria-hidden
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                style={{ background: ok ? "#2e9e5b" : result.data ? "#e8a13a" : "#c73e2e", color: ok || !result.data ? "#fff" : "#231a05" }}
              >
                {ok ? "✓" : "!"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {bi(lang, meta.name)}{" "}
                  <span className="text-sm font-semibold" style={{ color: ok ? "#2e9e5b" : "#c73e2e" }}>
                    {ok
                      ? L("正常", "OK")
                      : result.data
                        ? L("更新失敗，顯示上次資料", "Update failed — last good data shown")
                        : L("未能取得資料", "No data")}
                  </span>
                </div>
                <div className="text-xs leading-relaxed text-[var(--dim)]">
                  {L("更新頻率", "Updates")} {bi(lang, meta.freq)} · {t(lang, "sourceUpdated")}：
                  {result.sourceUpdatedAt ? fmtTime(result.sourceUpdatedAt, lang) : t(lang, "noSourceTime")} ·{" "}
                  {t(lang, "fetched")}：{fmtTime(result.fetchedAt, lang)} ({ageLabel(result.fetchedAt, lang)})
                  {result.route === "snapshot"
                    ? ` · ${L(`經 GitHub 快照（${fmtTime(result.archiveTime ?? null, lang)}），唔係即時`, `via GitHub snapshot (${fmtTime(result.archiveTime ?? null, lang)}), not real-time`)}`
                    : result.route === "archive"
                      ? ` · ${L(`經歷史檔案（快照 ${fmtTime(result.archiveTime ?? null, lang)}），唔係即時`, `via Historical Archive (snapshot ${fmtTime(result.archiveTime ?? null, lang)}), not real-time`)}`
                      : ""}
                  {result.error ? ` · ${errorText(lang, result.error)}` : ""}
                </div>
                <a
                  href={meta.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-[var(--accent)] underline"
                >
                  {L("數據集／來源連結", "Dataset / source link")}
                </a>
              </div>
              <button
                type="button"
                disabled={busySource === source}
                onClick={() => {
                  toast(L(`重試緊：${meta.name.zh}…`, `Retrying: ${meta.name.en}…`));
                  onRetrySource(source);
                }}
                className="shrink-0 rounded-full border border-[var(--border)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                aria-label={`${t(lang, "retryCard")} ${bi(lang, meta.name)}`}
              >
                {busySource === source ? t(lang, "refreshing") : L("重試", "Retry")}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 rounded-xl bg-[var(--mist)] px-4 py-3">
        <h3 className="font-semibold">{L("單一來源失敗測試", "Single-source failure test")}</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L(
            "模擬一個來源擷取失敗，驗證其他卡照常運作、受影響卡顯示上次成功資料加警告徽章。測試完㩒「更新」或者該來源「重試」即恢復。",
            "Simulates one source failing to fetch, verifying the other cards keep working and the affected card shows last good data with a warning badge. Press Refresh or that source's Retry afterwards to restore.",
          )}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="fault-source">
            {L("模擬失敗嘅來源", "Source to fail")}
          </label>
          <select
            id="fault-source"
            value={injectSource}
            onChange={(e) => setInjectSource(e.target.value as SourceId)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
          >
            {ALL_SOURCES.map((s) => (
              <option key={s} value={s}>
                {bi(lang, SOURCE_META[s].name)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busySource != null}
            onClick={() => {
              toast(
                L(
                  `模擬「${SOURCE_META[injectSource].name.zh}」失敗中…`,
                  `Simulating failure of ${SOURCE_META[injectSource].name.en}…`,
                ),
              );
              onFaultInject(injectSource);
            }}
            className="rounded-full px-4 py-2 font-semibold disabled:opacity-60"
            style={{ background: "#c73e2e", color: "#fff" }}
          >
            {L("模擬失敗", "Simulate failure")}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- customise ----------------------------- */

export function CustomisePanel({
  lang,
  settings,
  onSettings,
  toast,
}: {
  lang: Lang;
  settings: Settings;
  onSettings: (next: Settings) => void;
  toast: (msg: string) => void;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const order: CardId[] = [
    ...settings.cardOrder.filter((c): c is CardId => CARD_ORDER.includes(c as CardId)),
    ...CARD_ORDER.filter((c) => !settings.cardOrder.includes(c)),
  ];

  const move = (card: CardId, dir: -1 | 1) => {
    const idx = order.indexOf(card);
    const swap = idx + dir;
    if (swap < 0 || swap >= order.length) return;
    const next = [...order];
    const a = next[idx] as CardId;
    next[idx] = next[swap] as CardId;
    next[swap] = a;
    onSettings({ ...settings, cardOrder: next });
    toast(
      L(
        `「${t("zh", card)}」已${dir < 0 ? "上移" : "下移"}（第 ${swap + 1} 位）`,
        `${t("en", card)} moved ${dir < 0 ? "up" : "down"} (position ${swap + 1})`,
      ),
    );
  };

  const toggleHidden = (card: CardId) => {
    const hidden = toggleInList(settings.hiddenCards, card);
    onSettings({ ...settings, hiddenCards: hidden });
    toast(
      hidden.includes(card)
        ? L(`已隱藏「${t("zh", card)}」`, `${t("en", card)} hidden`)
        : L(`已顯示「${t("zh", card)}」`, `${t("en", card)} shown`),
    );
  };

  const toggleRow = (
    id: string,
    label: string,
    desc: string,
    checked: boolean,
    onChange: (v: boolean) => void,
  ) => (
    <div className="flex items-start gap-3 py-2">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0"
      />
      <label htmlFor={id} className="flex-1">
        <span className="font-medium">{label}</span>
        <span className="block text-sm text-[var(--dim)]">{desc}</span>
      </label>
    </div>
  );

  const th = settings.thresholds;
  const setThresholds = (next: Settings["thresholds"], msg: string) => {
    onSettings({ ...settings, thresholds: next });
    toast(msg);
  };

  return (
    <div>
      <h3 className="font-semibold">{L("卡片次序同顯示", "Card order & visibility")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L(
          "上下移排序、隱藏唔想睇嘅卡。揀咗情境模式嗰陣，情境次序優先；返去「全部」就用你呢度嘅次序。置頂卡永遠最前。",
          "Move cards up/down and hide ones you don't want. A scenario's order takes priority while selected; back on All, your order here applies. Pinned cards always come first.",
        )}
      </p>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {order.map((card, i) => {
          const hidden = settings.hiddenCards.includes(card);
          return (
            <li key={card} className="flex items-center gap-1.5 py-2">
              <span className={`flex-1 font-medium ${hidden ? "text-[var(--dim)] line-through" : ""}`}>
                {i + 1}. {t(lang, card)}
              </span>
              <button
                type="button"
                disabled={i === 0}
                onClick={() => move(card, -1)}
                aria-label={`${t(lang, "moveUp")} ${t(lang, card)}`}
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium disabled:opacity-40"
              >
                ↑
              </button>
              <button
                type="button"
                disabled={i === order.length - 1}
                onClick={() => move(card, 1)}
                aria-label={`${t(lang, "moveDown")} ${t(lang, card)}`}
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium disabled:opacity-40"
              >
                ↓
              </button>
              <button
                type="button"
                aria-pressed={hidden}
                onClick={() => toggleHidden(card)}
                aria-label={`${hidden ? t(lang, "show") : t(lang, "hide")} ${t(lang, card)}`}
                className="rounded-lg px-3 py-1.5 font-medium"
                style={
                  hidden
                    ? { background: "var(--mist)", color: "var(--text)" }
                    : { background: "var(--accent)", color: "var(--on-accent)" }
                }
              >
                {hidden ? t(lang, "show") : t(lang, "hide")}
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => {
          onSettings({ ...settings, cardOrder: [], hiddenCards: [] });
          toast(L("已還原預設次序，全部卡顯示", "Default order restored; all cards shown"));
        }}
        className="mt-2 rounded-full border border-[var(--border)] px-4 py-2 font-medium"
      >
        {L("還原預設", "Reset to default")}
      </button>

      <h3 className="mt-5 font-semibold">{L("顯示同數據", "Display & data")}</h3>
      <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label={L("密度", "Density")}>
        {(
          [
            ["comfortable", L("舒適", "Comfortable")],
            ["compact", L("緊湊", "Compact")],
          ] as [Settings["density"], string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={settings.density === value}
            onClick={() => {
              onSettings({ ...settings, density: value });
              toast(L(`密度：${label}`, `Density: ${label}`));
            }}
            className="rounded-full px-4 py-1.5 font-medium"
            style={
              settings.density === value
                ? { background: "var(--accent)", color: "var(--on-accent)" }
                : { background: "var(--mist)", color: "var(--text)" }
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <span className="font-medium">{L("主題（深色模式）", "Theme (dark mode)")}</span>
        <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label={L("主題", "Theme")}>
          {(
            [
              ["system", L("跟系統", "Follow system")],
              ["light", L("淺色", "Light")],
              ["dark", L("深色", "Dark")],
            ] as [Settings["theme"], string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={settings.theme === value}
              onClick={() => {
                onSettings({ ...settings, theme: value });
                toast(L(`主題：${label}（已記住）`, `Theme: ${label} (remembered)`));
              }}
              className="rounded-full px-4 py-1.5 font-medium"
              style={
                settings.theme === value
                  ? { background: "var(--accent)", color: "var(--on-accent)" }
                  : { background: "var(--mist)", color: "var(--text)" }
              }
            >
              {settings.theme === value ? "✓ " : ""}{label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("狀態顏色喺淺／深色都配圖示同文字，唔只靠顏色。", "Status colours pair with icons and text in both themes, never colour alone.")}
        </p>
      </div>
      {toggleRow(
        "opt-datasaver",
        L("慳數據模式", "Data saver"),
        L("CCTV 快拍唔自動載入，㩒先載入；弱網時建議開。", "CCTV snapshots never auto-load; tap to load. Recommended on weak networks."),
        settings.dataSaver,
        (v) => {
          onSettings({ ...settings, dataSaver: v });
          toast(v ? L("慳數據模式已開", "Data saver on") : L("慳數據模式已關", "Data saver off"));
        },
      )}
      {toggleRow(
        "opt-motion",
        L("減少動畫", "Reduce motion"),
        L("關閉平滑捲動同過渡動畫（亦跟隨系統設定）。", "Turns off smooth scrolling and transitions (system setting is also respected)."),
        settings.reduceMotion,
        (v) => {
          onSettings({ ...settings, reduceMotion: v });
          toast(v ? L("減少動畫已開", "Reduce motion on") : L("減少動畫已關", "Reduce motion off"));
        },
      )}

      <h3 className="mt-5 font-semibold">{t(lang, "alerts")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L(
          "只喺 app 入面以橫額顯示，唔會主動推送通知。",
          "Shown as in-app banners only — no proactive notifications are sent.",
        )}
      </p>
      <div className="mt-1 grid gap-2 sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <label htmlFor="th-parking" className="flex-1 font-medium">
            {L("收藏停車場空位低過", "Favourite parking below")}
          </label>
          <input
            id="th-parking"
            type="number"
            min={0}
            max={999}
            value={th.parkingBelow ?? ""}
            placeholder={L("關", "Off")}
            onChange={(e) => {
              const v = e.target.value === "" ? null : Math.max(0, Math.min(999, Number(e.target.value) || 0));
              setThresholds(
                { ...th, parkingBelow: v },
                v == null
                  ? L("停車場空位提醒已關", "Parking vacancy alert off")
                  : L(`收藏停車場空位低過 ${v} 時提醒`, `Alert when favourite parking falls below ${v}`),
              );
            }}
            className="w-24 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="th-aqhi" className="flex-1 font-medium">
            {L("AQHI 達到或高過", "AQHI at or above")}
          </label>
          <input
            id="th-aqhi"
            type="number"
            min={1}
            max={11}
            value={th.aqhiAtLeast ?? ""}
            placeholder={L("關", "Off")}
            onChange={(e) => {
              const v = e.target.value === "" ? null : Math.max(1, Math.min(11, Number(e.target.value) || 1));
              setThresholds(
                { ...th, aqhiAtLeast: v },
                v == null
                  ? L("AQHI 提醒已關", "AQHI alert off")
                  : L(`AQHI 達到 ${v} 或以上時提醒`, `Alert when AQHI reaches ${v} or above`),
              );
            }}
            className="w-24 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
          />
        </div>
      </div>
      {toggleRow(
        "th-boundary",
        L("口岸非常繁忙", "Boundary very busy"),
        L("任何口岸居民通道「非常繁忙」時提醒。", "Alert when any resident channel is Very busy."),
        th.boundaryWorsen,
        (v) => setThresholds({ ...th, boundaryWorsen: v }, v ? L("口岸提醒已開", "Boundary alert on") : L("口岸提醒已關", "Boundary alert off")),
      )}
      {toggleRow(
        "th-warning",
        L("天氣警告生效", "Weather warning in force"),
        L("天文台有警告生效時提醒。", "Alert while Observatory warnings are in force."),
        th.warningInForce,
        (v) => setThresholds({ ...th, warningInForce: v }, v ? L("警告提醒已開", "Warning alert on") : L("警告提醒已關", "Warning alert off")),
      )}
      {toggleRow(
        "th-rain",
        L("就嚟落雨", "Rain soon"),
        L("未來一小時預計落雨時提醒（臨近預報）。", "Alert when rain is expected within the hour (nowcast)."),
        th.rainSoon,
        (v) => setThresholds({ ...th, rainSoon: v }, v ? L("落雨提醒已開", "Rain alert on") : L("落雨提醒已關", "Rain alert off")),
      )}
    </div>
  );
}

/* ---------------------------- share image ---------------------------- */

export async function generateShareImage(
  titleZh: string,
  titleEn: string,
  lines: { zh: string; en: string }[],
  footer: string,
): Promise<Blob | null> {
  const width = 1080;
  const lineHeight = 44;
  const wrapped: { text: string; bold: boolean }[] = [];
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = (size: number, weight = 400) =>
    `${weight} ${size}px "Noto Sans TC", "PingFang TC", "PingFang HK", system-ui, sans-serif`;
  const wrap = (text: string, size: number, weight: number, maxWidth: number) => {
    ctx.font = font(size, weight);
    const out: string[] = [];
    let current = "";
    for (const ch of text) {
      if (ctx.measureText(current + ch).width > maxWidth && current) {
        out.push(current);
        current = ch.trimStart();
      } else {
        current += ch;
      }
    }
    if (current) out.push(current);
    return out;
  };
  for (const line of lines.slice(0, 10)) {
    for (const part of wrap(`• ${line.zh}`, 34, 500, width - 140)) wrapped.push({ text: part, bold: false });
    for (const part of wrap(`  ${line.en}`, 28, 400, width - 140)) wrapped.push({ text: part, bold: false });
    wrapped.push({ text: "", bold: false });
  }
  const height = 300 + wrapped.length * lineHeight + 140;
  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = "#0b5563";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.font = font(52, 700);
  ctx.fillText(titleZh, 70, 110);
  ctx.font = font(34, 500);
  ctx.globalAlpha = 0.85;
  ctx.fillText(titleEn, 70, 165);
  ctx.globalAlpha = 1;
  ctx.fillRect(70, 200, width - 140, 3);
  let y = 280;
  for (const row of wrapped) {
    if (row.text) {
      const isEn = row.text.startsWith("  ");
      ctx.font = font(isEn ? 28 : 34, isEn ? 400 : 500);
      ctx.globalAlpha = isEn ? 0.8 : 1;
      ctx.fillText(row.text, 70, y);
      ctx.globalAlpha = 1;
    }
    y += lineHeight;
  }
  ctx.font = font(26, 400);
  ctx.globalAlpha = 0.75;
  for (const part of wrap(footer, 26, 400, width - 140)) {
    ctx.fillText(part, 70, y + 20);
    y += 36;
  }
  ctx.globalAlpha = 1;
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
