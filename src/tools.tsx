// v2026.12.31-4 tools: global search, on-device voice readout, and
// CSV / PDF export of the current dashboard. Speech uses the device's
// own voices only (nothing uploaded); exports are generated locally.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  bi,
  errorText,
  fmtTime,
  matchRoutePlace,
  pointName,
  queueLabel,
  isGenericVenue,
  stripVenueHall,
  t,
  VERSION,
  type CardId,
  type Dash,
  type Lang,
  type RoutePlace,
} from "./lib";
import { computeScores, FACILITY_TYPE_META } from "./newcards";
import { PlaceRouteLink } from "./routelink";
import { SOURCE_META, ALL_SOURCES } from "./panels";
import { longDateLabel } from "./lifecards";

type Bi = { zh: string; en: string };
const L2 = (lang: Lang) => (zh: string, en: string) => (lang === "zh" ? zh : en);

/* --------------------------- global search --------------------------- */

interface SearchResult {
  card: CardId;
  category: Bi;
  title: Bi;
  detail: Bi;
  haystack: string;
  // Place results render the name as a Google Maps route link
  // (facilities walking v2026.12.31-8; venues / car parks / hospitals /
  // boundary points / beaches / EV chargers generalised
  // v2026.12.31-9), with a separate jump-to-card control. Cultural
  // programmes and ferry routes keep their title plain and link the
  // venue / pier names in the detail line instead.
  routePlace?: RoutePlace;
  walking?: boolean;
  appendHongKong?: boolean;
  venue?: Bi;
  venueRest?: Bi;
  piers?: [Bi, Bi];
}

export function buildSearchIndex(dash: Dash): SearchResult[] {
  const out: SearchResult[] = [];
  const push = (
    card: CardId,
    category: Bi,
    title: Bi,
    detail: Bi,
    extra?: Partial<
      Pick<
        SearchResult,
        "routePlace" | "walking" | "appendHongKong" | "venue" | "venueRest" | "piers"
      >
    >,
  ) =>
    out.push({
      card,
      category,
      title,
      detail,
      ...extra,
      haystack: `${category.zh} ${category.en} ${title.zh} ${title.en} ${detail.zh} ${detail.en}`.toLowerCase(),
    });
  for (const p of dash.parking.data?.carparks ?? []) {
    push(
      "parking",
      { zh: "停車場", en: "Car park" },
      p.name,
      {
        zh: `${p.district.zh} ${p.address.zh} · ${p.vacancy ?? "無資料"} 個空位`,
        en: `${p.district.en} ${p.address.en} · ${p.vacancy ?? "no data"} vacancies`,
      },
      { routePlace: p },
    );
  }
  for (const h of dash.ae.data?.hospitals ?? []) {
    push(
      "ae",
      { zh: "醫院急症室", en: "Hospital A&E" },
      h.name,
      {
        zh: `第4/5類半數等候 ${h.t45p50.zh}`,
        en: `Cat 4/5 median wait ${h.t45p50.en}`,
      },
      {
        routePlace: {
          name: h.name,
          address: matchRoutePlace(h.name, dash.places.data?.hospitals)?.address,
          lat: matchRoutePlace(h.name, dash.places.data?.hospitals)?.lat,
          lng: matchRoutePlace(h.name, dash.places.data?.hospitals)?.lng,
        },
        appendHongKong: true,
      },
    );
  }
  for (const p of dash.boundary.data?.points ?? []) {
    push(
      "boundary",
      { zh: "陸路口岸", en: "Land boundary point" },
      { zh: pointName("zh", p.code), en: pointName("en", p.code) },
      {
        zh: `居民出境${queueLabel("zh", p.resident.dep, "resident").label}／入境${queueLabel("zh", p.resident.arr, "resident").label}`,
        en: `Residents out ${queueLabel("en", p.resident.dep, "resident").label} / in ${queueLabel("en", p.resident.arr, "resident").label}`,
      },
      {
        routePlace: {
          name: { zh: pointName("zh", p.code), en: pointName("en", p.code) },
          query: {
            zh: `${pointName("zh", p.code)}口岸`,
            en: `${pointName("en", p.code)} control point`,
          },
          address: matchRoutePlace(
            { zh: pointName("zh", p.code), en: pointName("en", p.code) },
            dash.places.data?.controlPoints,
          )?.address,
          lat: matchRoutePlace(
            { zh: pointName("zh", p.code), en: pointName("en", p.code) },
            dash.places.data?.controlPoints,
          )?.lat,
          lng: matchRoutePlace(
            { zh: pointName("zh", p.code), en: pointName("en", p.code) },
            dash.places.data?.controlPoints,
          )?.lng,
        },
        appendHongKong: true,
      },
    );
  }
  for (const c of dash.cctv.data?.cameras ?? []) {
    push(
      "driving",
      { zh: "交通快拍 CCTV", en: "Traffic camera" },
      { zh: `鏡頭 ${c.key} ${c.desc.zh}`, en: `Camera ${c.key} ${c.desc.en}` },
      { zh: `${c.region.zh} ${c.district.zh}`, en: `${c.region.en} ${c.district.en}` },
    );
  }
  for (const n of dash.water.data?.notices ?? []) {
    push(
      "water",
      { zh: "停水通告", en: "Water suspension" },
      n.address,
      {
        zh: `${n.district.zh} ${n.type.zh} ${n.start} 至 ${n.end} ${n.status.zh}`,
        en: `${n.district.en} ${n.type.en} ${n.start} to ${n.end} ${n.status.en}`,
      },
    );
  }
  for (const a of dash.food.data?.alerts ?? []) {
    push("food", { zh: "食物警報", en: "Food alert" }, a.title, a.desc);
  }
  for (const f of dash.facilities.data?.items ?? []) {
    const meta = FACILITY_TYPE_META[f.type];
    push(
      "facilities",
      meta ? meta.name : { zh: "設施", en: "Facility" },
      f.name,
      {
        zh: `${f.address.zh} ${f.district.zh} ${f.hours.zh} ${f.detail.zh}${f.type === "aed" ? "（只涵蓋民安隊辦事處／訓練中心）" : f.type === "restaurant" ? "（持牌處所，來源無座標）" : f.type === "pharmacy" ? "（獲授權毒藥銷售商，來源只有英文、無座標）" : ""}`,
        en: `${f.address.en} ${f.district.en} ${f.hours.en} ${f.detail.en}${f.type === "aed" ? " (CAS offices/training centres only)" : f.type === "restaurant" ? " (licensed premises; no coordinates in source)" : f.type === "pharmacy" ? " (Authorized Seller of Poisons; English-only source, no coordinates)" : ""}`,
      },
      { routePlace: f, walking: true },
    );
  }
  for (const r of dash.ferry.data?.routes ?? []) {
    push(
      "ferry",
      { zh: "渡輪航線", en: "Ferry route" },
      r.name,
      {
        zh: r.etas[0] ? `下一班預計 ${fmtTime(r.etas[0].eta, "zh")} 到` : "暫無 ETA",
        en: r.etas[0] ? `Next ETA ${fmtTime(r.etas[0].eta, "en")}` : "No ETA right now",
      },
      { piers: [r.origin, r.destination] },
    );
  }
  for (const e of dash.culture.data?.events ?? []) {
    push(
      "culture",
      { zh: "文化節目", en: "Cultural programme" },
      e.title,
      {
        zh: `${e.venue.zh} ${e.predate.zh}`,
        en: `${e.venue.en} ${e.predate.en}`,
      },
      { venue: e.venue, venueRest: e.predate },
    );
  }
  for (const b of dash.beach.data?.beaches ?? []) {
    push(
      "beach",
      { zh: "泳灘", en: "Beach" },
      b.name,
      {
        zh: b.grade != null ? `水質第${b.grade}級 · ${b.label.zh}` : "水質等級未明",
        en: b.grade != null ? `Grade ${b.grade} · ${b.label.en}` : "Grade not stated",
      },
      { routePlace: b, appendHongKong: true },
    );
  }
  for (const r of dash.roadworks.data?.items ?? []) {
    push(
      "traffic",
      { zh: "道路工程", en: "Roadworks" },
      r.road,
      {
        zh: `${r.district.zh} ${r.description.zh} ${r.status.zh} ${r.start ?? ""} 至 ${r.end ?? ""}`,
        en: `${r.district.en} ${r.description.en} ${r.status.en} ${r.start ?? ""} to ${r.end ?? ""}`,
      },
      { routePlace: { name: r.road, lat: r.lat, lng: r.lng }, appendHongKong: true },
    );
  }
  for (const i of dash.press.data?.itemsZh ?? []) {
    push(
      "press",
      { zh: "政府新聞公報", en: "Government press release" },
      { zh: i.title, en: `${i.title} (Chinese only)` },
      { zh: `${fmtTime(i.time, "zh")} ${i.desc}`, en: fmtTime(i.time, "en") },
    );
  }
  for (const i of dash.press.data?.itemsEn ?? []) {
    push(
      "press",
      { zh: "政府新聞公報", en: "Government press release" },
      { zh: `${i.title}（只有英文）`, en: i.title },
      { zh: fmtTime(i.time, "zh"), en: `${fmtTime(i.time, "en")} ${i.desc}` },
    );
  }
  for (const st of dash.pollutants.data?.stations ?? []) {
    push(
      "aqhi",
      { zh: "污染物濃度", en: "Pollutant concentrations" },
      st.name,
      {
        zh: `最新一小時 PM2.5 ${st.latest[5] ?? "—"}、PM10 ${st.latest[4] ?? "—"}、NO₂ ${st.latest[0] ?? "—"} µg/m³（${fmtTime(st.latestTime, "zh")}）`,
        en: `Latest hour PM2.5 ${st.latest[5] ?? "—"}, PM10 ${st.latest[4] ?? "—"}, NO₂ ${st.latest[0] ?? "—"} µg/m³ (${fmtTime(st.latestTime, "en")})`,
      },
    );
  }
  for (const c of dash.tdas.data?.corridors ?? []) {
    push(
      "driving",
      { zh: "TDAS 路線預測", en: "TDAS route forecast" },
      { zh: `${c.from.zh} → ${c.to.zh}`, en: `${c.from.en} → ${c.to.en}` },
      {
        zh: c.route ? `預測 ${c.route.minutes ?? "—"} 分鐘、平均車速 ${c.route.speedKmh ?? "—"} km/h（預測唔係實測）` : "今次查詢失敗",
        en: c.route ? `Forecast ${c.route.minutes ?? "—"} min, average speed ${c.route.speedKmh ?? "—"} km/h (forecast, not measured)` : "Query failed this time",
      },
    );
  }
  if (dash.hibor.data) {
    push(
      "fx",
      { zh: "港元拆息 HIBOR", en: "HIBOR" },
      { zh: `HIBOR 定息 ${dash.hibor.data.date}`, en: `HIBOR fixing ${dash.hibor.data.date}` },
      {
        zh: dash.hibor.data.rates.map((r) => `${r.name.zh} ${r.rate ?? "—"}%`).join("；"),
        en: dash.hibor.data.rates.map((r) => `${r.name.en} ${r.rate ?? "—"}%`).join("; "),
      },
    );
  }
  for (const e of dash.urbtix.data?.events ?? []) {
    push(
      "culture",
      { zh: "城市售票網公開發售", en: "URBTIX on sale" },
      e.title,
      {
        zh: `${e.venue.zh} ${e.category.zh} 下一場 ${e.nextPerf ?? "見節目頁"}（公開發售中）`,
        en: `${e.venue.en} ${e.category.en} next ${e.nextPerf ?? "see event page"} (on sale)`,
      },
      { venue: e.venue, venueRest: { zh: `下一場 ${e.nextPerf ?? ""}`, en: `Next ${e.nextPerf ?? ""}` } },
    );
  }
  for (const i of dash.programmes.data?.items ?? []) {
    push(
      "culture",
      { zh: "康體活動", en: "Recreation programme" },
      i.name,
      {
        zh: `${i.venue.zh} ${i.district.zh} ${i.type.zh} ${i.startDate} 至 ${i.endDate} 剩餘名額 ${i.placesLeft ?? "—"}`,
        en: `${i.venue.en} ${i.district.en} ${i.type.en} ${i.startDate} to ${i.endDate} places left ${i.placesLeft ?? "—"}`,
      },
      { venue: i.venue, venueRest: { zh: `${i.startDate} 至 ${i.endDate}`, en: `${i.startDate} to ${i.endDate}` } },
    );
  }
  for (const i of dash.library.data?.noticesZh ?? []) {
    push(
      "culture",
      { zh: "圖書館通告", en: "Library notice" },
      { zh: i.title, en: `${i.title} (Chinese only)` },
      { zh: fmtTime(i.time, "zh"), en: fmtTime(i.time, "en") },
    );
  }
  for (const i of dash.library.data?.noticesEn ?? []) {
    push(
      "culture",
      { zh: "圖書館通告", en: "Library notice" },
      { zh: `${i.title}（只有英文）`, en: i.title },
      { zh: fmtTime(i.time, "zh"), en: fmtTime(i.time, "en") },
    );
  }
  for (const j of dash.vacancies.data?.jobs ?? []) {
    push(
      "jobs",
      { zh: "政府職位空缺", en: "Government vacancy" },
      j.title,
      {
        zh: `${j.dept.zh} ${j.closing ? `截止 ${j.closing}` : "無特定截止日期"} ${j.salary.zh}`,
        en: `${j.dept.en} ${j.closing ? `closes ${j.closing}` : "no specific closing date"} ${j.salary.en}`,
      },
    );
  }
  if (dash.property.data) {
    const all = dash.property.data.price.series.find((x) => x.key === "ALL");
    const allRent = dash.property.data.rent.series.find((x) => x.key === "ALL");
    push(
      "fx",
      { zh: "樓市指數", en: "Property indices" },
      {
        zh: `私人住宅售價指數（所有類別）${dash.property.data.price.month}`,
        en: `Private domestic price index (all classes) ${dash.property.data.price.month}`,
      },
      {
        zh: `售價 ${all?.value ?? "—"}；租金 ${allRent?.value ?? "—"}（差餉物業估價署，每月，最新月份臨時數字）`,
        en: `Price ${all?.value ?? "—"}; rent ${allRent?.value ?? "—"} (RVD, monthly, latest month provisional)`,
      },
    );
  }
  if (dash.stats.data?.cpi || dash.stats.data?.unemployment || dash.stats.data?.population) {
    const st = dash.stats.data;
    push(
      "fx",
      { zh: "政府統計處數字", en: "C&SD statistics" },
      { zh: "消費物價指數／失業率／人口", en: "CPI / unemployment / population" },
      {
        zh: `綜合 CPI 按年 ${st.cpi?.yoy ?? "—"}%（${st.cpi?.period ?? ""}）；基本 CPI 按年 ${st.underlying?.yoy ?? "—"}%；失業率 ${st.unemployment?.saur ?? "—"}%（${st.unemployment?.period ?? ""}）；人口 ${st.population?.valueThousands != null ? Math.round(st.population.valueThousands * 1000).toLocaleString("en-HK") : "—"}（${st.population?.period ?? ""}）`,
        en: `Composite CPI YoY ${st.cpi?.yoy ?? "—"}% (${st.cpi?.period ?? ""}); underlying ${st.underlying?.yoy ?? "—"}%; unemployment ${st.unemployment?.saur ?? "—"}% (${st.unemployment?.period ?? ""}); population ${st.population?.valueThousands != null ? Math.round(st.population.valueThousands * 1000).toLocaleString("en-HK") : "—"} (${st.population?.period ?? ""})`,
      },
    );
  }
  if (dash.hkmax.data?.composite || dash.hkmax.data?.mortgage) {
    const h = dash.hkmax.data;
    push(
      "fx",
      { zh: "金管局綜合利率／按揭", en: "HKMA composite rate / mortgage" },
      { zh: "綜合利率同住宅按揭統計", en: "Composite rate & residential mortgage survey" },
      {
        zh: `綜合利率 ${h.composite?.rate ?? "—"}%（${h.composite?.month ?? ""}）；未償還按揭 HK$${h.mortgage?.outstandingAmt != null ? Math.round(h.mortgage.outstandingAmt / 1000).toLocaleString("en-HK") : "—"} 十億（${h.mortgage?.month ?? ""}）`,
        en: `Composite rate ${h.composite?.rate ?? "—"}% (${h.composite?.month ?? ""}); outstanding mortgages HK$${h.mortgage?.outstandingAmt != null ? Math.round(h.mortgage.outstandingAmt / 1000).toLocaleString("en-HK") : "—"}bn (${h.mortgage?.month ?? ""})`,
      },
    );
  }
  if (dash.healthx.data?.vaccination || dash.healthx.data?.respiratory) {
    const h = dash.healthx.data;
    push(
      "health",
      { zh: "疫苗／呼吸道病原體", en: "Vaccination / respiratory pathogens" },
      { zh: "政府防疫注射計劃劑數同呼吸道病原體檢測", en: "Government Vaccination Programme doses & pathogen detection" },
      {
        zh: `流感疫苗累計 ${h.vaccination?.fluDoses?.toLocaleString("en-HK") ?? "—"} 劑、肺炎球菌 ${h.vaccination?.pneumoDoses?.toLocaleString("en-HK") ?? "—"} 劑（截至 ${longDateLabel("zh", h.vaccination?.asAt ?? null)}）；呼吸道檢測第 ${h.respiratory?.week ?? "—"} 周（${h.respiratory?.dateRange ?? ""}，每季公布）`,
        en: `Flu vaccine ${h.vaccination?.fluDoses?.toLocaleString("en-HK") ?? "—"} doses, pneumococcal ${h.vaccination?.pneumoDoses?.toLocaleString("en-HK") ?? "—"} (as at ${longDateLabel("en", h.vaccination?.asAt ?? null)}); respiratory detection week ${h.respiratory?.week ?? "—"} (${h.respiratory?.dateRange ?? ""}, quarterly)`,
      },
    );
  }
  for (const c of dash.clpev.data?.stations ?? []) {
    push(
      "ev",
      { zh: "中電電動車充電站", en: "CLP EV charger" },
      c.name,
      {
        zh: `${c.address.zh} · ${c.totalChargers} 個充電器${c.statusKnown ? `，狀態可用 ${c.available} 個（中電回傳，唔保證有位）` : ""}`,
        en: `${c.address.en} · ${c.totalChargers} chargers${c.statusKnown ? `, ${c.available} reported available (as returned by CLP)` : ""}`,
      },
      { routePlace: c },
    );
  }
  for (const c of dash.ev.data?.chargers ?? []) {
    push(
      "ev",
      { zh: "電動車充電站", en: "EV charger" },
      c.name,
      {
        zh: `${c.address.zh} ${c.district.zh} · ${c.total} 個充電器（位置參考，唔係即時空位）`,
        en: `${c.address.en} ${c.district.en} · ${c.total} chargers (location reference, not live occupancy)`,
      },
      { routePlace: c },
    );
  }
  return out;
}

export function GlobalSearchPanel({
  lang,
  dash,
  onJump,
  toast,
}: {
  lang: Lang;
  dash: Dash;
  onJump: (card: CardId) => void;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [query, setQuery] = useState("");
  const index = useMemo(() => buildSearchIndex(dash), [dash]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return index.filter((r) => r.haystack.includes(q)).slice(0, 50);
  }, [index, query]);
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `一個搜尋框搵晒停車場、醫院、口岸、CCTV、停水、食物警報、設施、渡輪、文化節目、泳灘同電動車充電站（共 ${index.length} 項），中文英文都配對到。㩒結果跳去嗰張卡（隱藏咗會自動開返）；設施名係 Google Maps 步行路線連結，停車場／醫院／口岸／泳灘／充電站／文化場地／渡輪碼頭名係 Google Maps 路線連結（交通方式由 Google Maps 決定）。`,
          `One search across car parks, hospitals, boundary points, CCTV, water notices, food alerts, facilities, ferries, cultural programmes, beaches and EV chargers (${index.length} items), matching Chinese and English. Tap a result to jump to its card (unhidden automatically if needed); a facility name is a Google Maps walking-directions link, and car park / hospital / boundary point / beach / charger / venue / ferry pier names are Google Maps directions links (travel mode is Google Maps' choice).`,
        )}
      </p>
      <label className="sr-only" htmlFor="global-search">{L("全域搜尋", "Global search")}</label>
      <input
        id="global-search"
        type="search"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={L("例如：沙田停車場、公廁、Queen Mary、羅湖…", "e.g. Sha Tin parking, toilet, Queen Mary, Lo Wu…")}
        className="mt-3 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-lg"
      />
      {query.trim() && (
        <p className="mt-2 text-sm text-[var(--dim)]" role="status">
          {L(`搵到 ${results.length} 項${results.length >= 50 ? "（顯示頭 50 項）" : ""}`, `${results.length} result(s)${results.length >= 50 ? " (first 50 shown)" : ""}`)}
        </p>
      )}
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {results.map((r, i) => {
          const jump = () => {
            onJump(r.card);
            toast(
              L(
                `跳到「${t("zh", r.card)}」：${r.title.zh}`,
                `Jumped to ${t("en", r.card)}: ${r.title.en}`,
              ),
            );
          };
          const chip = (
            <span
              className="mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-bold"
              style={{ background: "var(--mist)", color: "var(--text)" }}
            >
              {bi(lang, r.category)}
            </span>
          );
          // Place result: the name itself is the Google Maps route
          // link, so it cannot sit inside the jump button — the jump
          // becomes its own small control underneath. Cultural
          // programmes / ferry routes link the venue / pier names in
          // the detail line the same way.
          if (r.routePlace || r.venue || r.piers) {
            const pierLink = (pier: Bi) => (
              <PlaceRouteLink
                lang={lang}
                place={{
                  name: pier,
                  query: { zh: `${pier.zh}碼頭`, en: `${pier.en} Ferry Pier` },
                }}
                appendHongKong
                className="py-0.5"
              />
            );
            return (
              <li key={i} className="flex items-start gap-2 py-2.5">
                {chip}
                <span className="min-w-0 flex-1">
                  {r.routePlace ? (
                    <PlaceRouteLink
                      lang={lang}
                      place={r.routePlace}
                      walking={r.walking}
                      appendHongKong={r.appendHongKong}
                      className="block py-0.5 font-medium leading-relaxed"
                    />
                  ) : (
                    <span className="block font-medium leading-relaxed">{bi(lang, r.title)}</span>
                  )}
                  {r.venue ? (
                    <span className="block text-sm text-[var(--dim)]">
                      {bi(lang, r.venue) && !isGenericVenue(r.venue) ? (
                        <PlaceRouteLink
                          lang={lang}
                          place={{ name: r.venue, query: stripVenueHall(r.venue) }}
                          appendHongKong
                          className="py-0.5"
                        />
                      ) : (
                        bi(lang, r.venue) || L("場地未明", "Venue not stated")
                      )}
                      {r.venueRest && bi(lang, r.venueRest)
                        ? ` · ${bi(lang, r.venueRest)}`
                        : ""}
                    </span>
                  ) : r.piers ? (
                    <>
                      <span className="block text-sm text-[var(--dim)]">
                        {pierLink(r.piers[0])} → {pierLink(r.piers[1])}
                      </span>
                      <span className="block text-sm text-[var(--dim)]">{bi(lang, r.detail)}</span>
                    </>
                  ) : (
                    <span className="block text-sm text-[var(--dim)]">{bi(lang, r.detail)}</span>
                  )}
                  <button
                    type="button"
                    onClick={jump}
                    className="block py-0.5 text-left text-xs text-[var(--accent)]"
                  >
                    {L(`去「${t("zh", r.card)}」卡 ›`, `Go to ${t("en", r.card)} ›`)}
                  </button>
                </span>
              </li>
            );
          }
          return (
            <li key={i}>
              <button
                type="button"
                onClick={jump}
                className="flex w-full items-start gap-2 py-2.5 text-left"
              >
                {chip}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-relaxed">{bi(lang, r.title)}</span>
                  <span className="block text-sm text-[var(--dim)]">{bi(lang, r.detail)}</span>
                  <span className="block text-xs text-[var(--accent)]">
                    {L(`去「${t("zh", r.card)}」卡 ›`, `Go to ${t("en", r.card)} ›`)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {query.trim() && results.length === 0 && (
          <li className="py-4 text-[var(--dim)]">
            {L("搵唔到，試吓短啲嘅關鍵字或英文名。", "No matches — try a shorter keyword or the English name.")}
          </li>
        )}
      </ul>
    </div>
  );
}

/* --------------------------- voice readout --------------------------- */

export function VoiceButton({
  lang,
  text,
  toast,
}: {
  lang: Lang;
  text: string;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [speaking, setSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const stop = (announce: boolean) => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    utteranceRef.current = null;
    setSpeaking(false);
    if (announce) toast(L("已停止朗讀", "Readout stopped"));
  };

  useEffect(() => {
    // Stop on language change / unmount so the wrong language never plays.
    return () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, [lang]);

  const pickVoice = (): SpeechSynthesisVoice | null => {
    const voices = window.speechSynthesis.getVoices();
    if (lang === "zh") {
      return (
        voices.find((v) => /^yue/i.test(v.lang)) ??
        voices.find((v) => /^zh[-_]HK/i.test(v.lang)) ??
        voices.find((v) => /cantonese|粵語|廣東/i.test(v.name)) ??
        null
      );
    }
    return (
      voices.find((v) => /^en[-_]HK/i.test(v.lang)) ??
      voices.find((v) => /^en[-_](GB|US|AU)/i.test(v.lang)) ??
      voices.find((v) => /^en/i.test(v.lang)) ??
      null
    );
  };

  const play = () => {
    if (!("speechSynthesis" in window)) {
      toast(
        L(
          "呢部裝置／瀏覽器唔支援語音朗讀（speech synthesis）。",
          "This device/browser does not support speech synthesis.",
        ),
      );
      return;
    }
    if (!text.trim()) {
      toast(L("未有摘要可以朗讀，請等數據載入。", "No summary to read yet — wait for data to load."));
      return;
    }
    const start = () => {
      const voice = pickVoice();
      if (!voice) {
        toast(
          lang === "zh"
            ? "裝置上搵唔到廣東話（yue／zh-HK）語音，唔會用普通話或英文扮。請喺系統設定加廣東話語音再試。"
            : "No English voice found on this device, so nothing will be read in the wrong language. Add an English voice in system settings and try again.",
        );
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.95;
      utterance.onend = () => {
        setSpeaking(false);
        toast(L("朗讀完畢", "Readout finished"));
      };
      utterance.onerror = () => {
        setSpeaking(false);
        toast(L("朗讀出問題，已停止。", "Readout hit a problem and stopped."));
      };
      utteranceRef.current = utterance;
      setSpeaking(true);
      toast(
        L(
          `朗讀緊摘要（裝置語音：${voice.name}，唔上傳）`,
          `Reading the summary (device voice: ${voice.name}, nothing uploaded)`,
        ),
      );
      window.speechSynthesis.speak(utterance);
    };
    if (window.speechSynthesis.getVoices().length === 0) {
      // Voices often load asynchronously; wait once, then re-check.
      toast(L("載入裝置語音中…", "Loading device voices…"));
      const onVoices = () => {
        window.speechSynthesis.removeEventListener("voiceschanged", onVoices);
        start();
      };
      window.speechSynthesis.addEventListener("voiceschanged", onVoices);
      window.setTimeout(() => {
        window.speechSynthesis.removeEventListener("voiceschanged", onVoices);
        if (!utteranceRef.current) start();
      }, 1500);
    } else {
      start();
    }
  };

  return speaking ? (
    <button
      type="button"
      onClick={() => stop(true)}
      aria-label={L("停止朗讀摘要", "Stop reading summary")}
      className="shrink-0 rounded-full px-3.5 py-1.5 font-semibold"
      style={{ background: "#c73e2e", color: "#fff" }}
    >
      ⏹ {L("停止朗讀", "Stop readout")}
    </button>
  ) : (
    <button
      type="button"
      onClick={play}
      aria-label={L("用廣東話朗讀摘要", "Read summary aloud in English")}
      className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold"
    >
      🔊 {L("朗讀摘要", "Read aloud")}
    </button>
  );
}

/* ------------------------------ export ------------------------------ */

export interface SummaryLineLike {
  zh: string;
  en: string;
}

const csvCell = (value: string | number | null | undefined): string => {
  const s = value == null ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function buildCsv(
  dash: Dash,
  lang: Lang,
  summary: SummaryLineLike[],
  point: { lat: number; lng: number } | null,
): string {
  const zh = lang === "zh";
  const header = zh
    ? ["類別 Category", "項目 Item", "數值／內容 Value", "來源 Source", "來源更新 Source updated", "擷取時間 Fetched"]
    : ["Category 類別", "Item 項目", "Value 數值／內容", "Source 來源", "Source updated 來源更新", "Fetched 擷取時間"];
  const rows: string[][] = [header];
  const sourceCols = (source: keyof typeof SOURCE_META) => [
    `${SOURCE_META[source].name.zh} / ${SOURCE_META[source].name.en}`,
    dash[source].sourceUpdatedAt ?? (zh ? "來源無提供時間" : "No time from source"),
    dash[source].fetchedAt ?? "",
  ];
  const add = (
    category: Bi,
    item: string,
    value: string,
    source: keyof typeof SOURCE_META,
  ) => rows.push([zh ? `${category.zh} ${category.en}` : `${category.en} ${category.zh}`, item, value, ...sourceCols(source)]);

  add(
    { zh: "匯出資訊", en: "Export info" },
    zh ? "全港即時生活儀表板" : "Hong Kong Live Dashboard",
    `${VERSION} · ${new Date().toISOString()} · GitHub version`,
    "weather",
  );
  for (const line of summary) {
    add({ zh: "出門摘要", en: "Head-out summary" }, zh ? line.zh : line.en, zh ? line.en : line.zh, "weather");
  }
  for (const s of computeScores(dash, point)) {
    add(
      { zh: "出門決策分數", en: "Outing score" },
      bi(lang, s.name),
      `${s.score}/100${s.missing.length ? (zh ? "（部分數據）" : " (partial)") : ""}; ${s.deductions.map((d) => `-${d.points} ${zh ? d.zh : d.en}`).join("; ") || (zh ? "無扣分" : "no deductions")}`,
      "weather",
    );
  }
  const w = dash.weather.data;
  if (w) {
    for (const warning of w.warnings) {
      add({ zh: "天氣警告", en: "Weather warning" }, bi(lang, warning.name), bi(lang, warning.type), "weather");
    }
    for (const station of w.stations) {
      add({ zh: "氣溫站", en: "Temperature station" }, bi(lang, station.name), station.temp == null ? "" : `${station.temp}°C`, "weather");
    }
    add({ zh: "濕度", en: "Humidity" }, zh ? "香港天文台" : "Hong Kong Observatory", w.humidity == null ? "" : `${w.humidity}%`, "weather");
    for (const f of w.forecast9) {
      add(
        { zh: "九天預報", en: "9-day forecast" },
        f.date,
        `${bi(lang, f.weather)} ${f.minTemp ?? "—"}-${f.maxTemp ?? "—"}°C ${bi(lang, f.wind)}`,
        "weather",
      );
    }
  }
  for (const s of dash.aqhi.data?.stations ?? []) {
    add({ zh: "AQHI", en: "AQHI" }, bi(lang, s.name), `${s.aqhiLabel} ${bi(lang, s.risk)}`, "aqhi");
  }
  for (const h of dash.ae.data?.hospitals ?? []) {
    add(
      { zh: "急症室等候", en: "A&E wait" },
      bi(lang, h.name),
      zh
        ? `第3類半數 ${h.t3p50.zh}；第4/5類半數 ${h.t45p50.zh}；第4/5類九成半 ${h.t45p95.zh}`
        : `Cat3 median ${h.t3p50.en}; Cat4/5 median ${h.t45p50.en}; Cat4/5 95th ${h.t45p95.en}`,
      "ae",
    );
  }
  for (const p of dash.boundary.data?.points ?? []) {
    add(
      { zh: "陸路口岸", en: "Land boundary" },
      pointName(lang, p.code),
      zh
        ? `居民出境${queueLabel("zh", p.resident.dep, "resident").label}／入境${queueLabel("zh", p.resident.arr, "resident").label}；訪客出境${queueLabel("zh", p.visitor.dep, "visitor").label}／入境${queueLabel("zh", p.visitor.arr, "visitor").label}`
        : `Residents out ${queueLabel("en", p.resident.dep, "resident").label} / in ${queueLabel("en", p.resident.arr, "resident").label}; visitors out ${queueLabel("en", p.visitor.dep, "visitor").label} / in ${queueLabel("en", p.visitor.arr, "visitor").label}`,
      "boundary",
    );
  }
  for (const p of dash.parking.data?.carparks ?? []) {
    add(
      { zh: "停車場空位", en: "Parking vacancy" },
      bi(lang, p.name),
      `${bi(lang, p.district)} · ${p.vacancy ?? ""} · EV ${p.ev ?? ""} · ${p.lastUpdate ?? ""}`,
      "parking",
    );
  }
  for (const m of dash.traffic.data?.messages ?? []) {
    add({ zh: "特別交通消息", en: "Special traffic news" }, m.time ?? "", bi(lang, m.text), "traffic");
  }
  for (const r of dash.journey.data?.routes ?? []) {
    add(
      { zh: "行車時間", en: "Journey time" },
      `${bi(lang, r.from)} → ${bi(lang, r.to)}`,
      r.minutes == null ? "" : `${r.minutes} min`,
      "journey",
    );
  }
  for (const n of dash.water.data?.notices.filter((x) => x.active) ?? []) {
    add(
      { zh: "停水通告", en: "Water suspension" },
      bi(lang, n.address),
      `${bi(lang, n.district)} ${n.start} - ${n.end} ${bi(lang, n.status)}`,
      "water",
    );
  }
  for (const a of dash.food.data?.alerts ?? []) {
    add({ zh: "食物警報", en: "Food alert" }, bi(lang, a.title), `${a.date ?? ""} ${bi(lang, a.desc)}`, "food");
  }
  for (const part of dash.facilities.data?.parts ?? []) {
    const meta = FACILITY_TYPE_META[part.type];
    add(
      { zh: "附近設施數量", en: "Facility count" },
      meta ? bi(lang, meta.name) : part.type,
      `${part.count}${part.error ? ` · ${errorText(lang, part.error)}` : ""} · ${bi(lang, part.note)}`,
      "facilities",
    );
  }
  for (const r of dash.ferry.data?.routes ?? []) {
    add(
      { zh: "港九小輪", en: "HKKF ferry" },
      bi(lang, r.name),
      r.etas.map((e) => `${zh ? (e.direction === "outbound" ? "去程" : "回程") : e.direction} ${e.session} ETA ${e.eta}`).join("; ") ||
        (zh ? "暫無 ETA" : "No ETA right now"),
      "ferry",
    );
  }
  for (const s of dash.crossferry.data?.sailings ?? []) {
    add(
      { zh: "跨境渡輪", en: "Cross-boundary ferry" },
      `${zh ? (s.kind === "arr" ? "抵港" : "離港") : s.kind} ${bi(lang, s.place)}`,
      `${s.time} ${bi(lang, s.operator)} ${bi(lang, s.terminalName)} ${s.berth} ${bi(lang, s.status)}`,
      "crossferry",
    );
  }
  for (const f of dash.fuel.data?.fuels ?? []) {
    for (const p of f.prices) {
      add({ zh: "車用燃油牌價", en: "Pump price" }, `${bi(lang, f.type)} ${bi(lang, p.vendor)}`, p.price == null ? "" : `HK$${p.price}/L`, "fuel");
    }
  }
  for (const p of dash.pricewatch.data?.products ?? []) {
    add(
      { zh: "超市格價", en: "Supermarket price" },
      `${bi(lang, p.brand)} ${bi(lang, p.name)}`,
      p.prices.map((pr) => `${pr.shop} $${pr.price}`).join("; "),
      "pricewatch",
    );
  }
  for (const e of dash.culture.data?.events ?? []) {
    add(
      { zh: "文化節目", en: "Cultural programme" },
      bi(lang, e.title),
      `${bi(lang, e.venue)} · ${e.district ? bi(lang, e.district) : zh ? "地區未明" : "district not stated"} · ${bi(lang, e.predate)} · ${bi(lang, e.price)}`,
      "culture",
    );
  }
  if (dash.fx.data) {
    for (const r of dash.fx.data.rates) {
      add(
        { zh: "匯率（金管局參考）", en: "Exchange rate (HKMA reference)" },
        `${r.code} ${bi(lang, r.name)}`,
        `HK$${r.rate ?? ""} · ${dash.fx.data.date}`,
        "fx",
      );
    }
  }
  if (dash.wind.data) {
    for (const st of dash.wind.data.stations) {
      add(
        { zh: "分區風速", en: "District wind" },
        bi(lang, st.name),
        zh
          ? `${st.direction.zh} ${st.speed ?? "—"} km/h，陣風 ${st.gust ?? "—"} km/h（10 分鐘平均）`
          : `${st.direction.en} ${st.speed ?? "—"} km/h, gust ${st.gust ?? "—"} km/h (10-min mean)`,
        "wind",
      );
    }
    const ltn = dash.wind.data.lightning;
    add(
      { zh: "閃電次數", en: "Lightning count" },
      zh ? "上一個完整小時" : "Last complete hour",
      ltn
        ? zh
          ? `雲對地 ${ltn.cloudGround ?? "—"}、雲間 ${ltn.cloudCloud ?? "—"}（${ltn.periodStart ?? ""} 至 ${ltn.periodEnd ?? ""}）`
          : `Cloud-to-ground ${ltn.cloudGround ?? "—"}, cloud-to-cloud ${ltn.cloudCloud ?? "—"} (${ltn.periodStart ?? ""} to ${ltn.periodEnd ?? ""})`
        : zh ? "未能取得" : "Unavailable",
      "wind",
    );
  }
  for (const st of dash.pollutants.data?.stations ?? []) {
    add(
      { zh: "污染物濃度", en: "Pollutant concentrations" },
      bi(lang, st.name),
      `NO2 ${st.latest[0] ?? ""}; O3 ${st.latest[1] ?? ""}; SO2 ${st.latest[2] ?? ""}; CO ${st.latest[3] ?? ""}; PM10 ${st.latest[4] ?? ""}; PM2.5 ${st.latest[5] ?? ""} µg/m³ · ${st.latestTime ?? ""}`,
      "pollutants",
    );
  }
  if (dash.roadworks.data) {
    if (dash.roadworks.data.items.length === 0) {
      add(
        { zh: "道路工程", en: "Roadworks" },
        zh ? "來源無回傳紀錄" : "Source returned no records",
        zh
          ? "只涵蓋 70 km/h 或以上道路封線工程；更新曾因系統維護暫停，唔代表全港無工程"
          : "Lane-closure works on >=70 km/h roads only; updates were suspended for maintenance — not proof of no roadworks",
        "roadworks",
      );
    }
    for (const r of dash.roadworks.data.items) {
      add(
        { zh: "道路工程", en: "Roadworks" },
        bi(lang, r.road),
        `${bi(lang, r.district)} · ${bi(lang, r.description)} · ${bi(lang, r.status)} · ${r.start ?? ""} - ${r.end ?? ""}`,
        "roadworks",
      );
    }
  }
  for (const c of dash.tdas.data?.corridors ?? []) {
    add(
      { zh: "TDAS 路線預測", en: "TDAS route forecast" },
      `${bi(lang, c.from)} → ${bi(lang, c.to)}`,
      c.route
        ? zh
          ? `預測 ${c.route.minutes ?? "—"} 分鐘，平均車速 ${c.route.speedKmh ?? "—"} km/h，距離 ${c.route.distanceKm ?? "—"} km（預測唔係實測）`
          : `Forecast ${c.route.minutes ?? "—"} min, average speed ${c.route.speedKmh ?? "—"} km/h, distance ${c.route.distanceKm ?? "—"} km (forecast, not measured)`
        : zh ? "查詢失敗" : "Query failed",
      "tdas",
    );
  }
  for (const i of (zh ? dash.press.data?.itemsZh : dash.press.data?.itemsEn) ?? []) {
    add(
      { zh: "政府新聞公報", en: "Government press release" },
      i.title,
      `${i.time ?? ""} ${i.desc} ${i.link}`,
      "press",
    );
  }
  if (dash.hibor.data) {
    for (const r of dash.hibor.data.rates) {
      add(
        { zh: "港元拆息 HIBOR", en: "HIBOR" },
        bi(lang, r.name),
        `${r.rate ?? ""}% · ${dash.hibor.data.date}`,
        "hibor",
      );
    }
  }
  for (const e of dash.urbtix.data?.events ?? []) {
    add(
      { zh: "城市售票網公開發售", en: "URBTIX on sale" },
      bi(lang, e.title),
      `${bi(lang, e.venue)} · ${bi(lang, e.category)} · ${zh ? "下一場" : "next"} ${e.nextPerf ?? ""} · ${e.link}`,
      "urbtix",
    );
  }
  for (const i of dash.programmes.data?.items ?? []) {
    add(
      { zh: "康體活動", en: "Recreation programme" },
      bi(lang, i.name),
      `${bi(lang, i.venue)} · ${bi(lang, i.district)} · ${i.startDate} ${zh ? "至" : "to"} ${i.endDate} · ${zh ? "剩餘名額" : "places left"} ${i.placesLeft ?? ""}/${i.quota ?? ""} · ${zh ? "費用" : "fee"} HK$${i.fee ?? ""} · ${zh ? i.linkZh : i.linkEn}`,
      "programmes",
    );
  }
  for (const i of (zh ? dash.library.data?.noticesZh : dash.library.data?.noticesEn) ?? []) {
    add({ zh: "圖書館通告", en: "Library notice" }, i.title, `${i.time ?? ""} ${i.link}`, "library");
  }
  for (const i of (zh ? dash.library.data?.eresZh : dash.library.data?.eresEn) ?? []) {
    add({ zh: "圖書館電子資源推介", en: "Library e-resource highlight" }, i.title, `${i.desc} ${i.link}`, "library");
  }
  for (const i of (zh ? dash.library.data?.newZh : dash.library.data?.newEn) ?? []) {
    add({ zh: "圖書館新書上架", en: "Library new addition" }, i.title, `${i.desc} ${i.link}`, "library");
  }
  for (const j of dash.vacancies.data?.jobs ?? []) {
    add(
      { zh: "政府職位空缺", en: "Government vacancy" },
      bi(lang, j.title),
      `${bi(lang, j.dept)} · ${j.closing ? `${zh ? "截止" : "closes"} ${j.closing}` : zh ? "無特定截止日期" : "no specific closing date"} · ${bi(lang, j.salary)} · ${j.link}`,
      "vacancies",
    );
  }
  if (dash.property.data) {
    for (const s of dash.property.data.price.series) {
      add(
        { zh: "樓市售價指數", en: "Property price index" },
        bi(lang, s.label),
        `${s.value ?? ""} · ${dash.property.data.price.month}${s.remark === "P" ? (zh ? "（臨時數字）" : " (provisional)") : ""}`,
        "property",
      );
    }
    for (const s of dash.property.data.rent.series) {
      add(
        { zh: "樓市租金指數", en: "Property rental index" },
        bi(lang, s.label),
        `${s.value ?? ""} · ${dash.property.data.rent.month}${s.remark === "P" ? (zh ? "（臨時數字）" : " (provisional)") : ""}`,
        "property",
      );
    }
    if (dash.property.data.sales) {
      const sales = dash.property.data.sales;
      add(
        { zh: "住宅買賣合約", en: "Domestic sales agreements" },
        sales.month,
        zh
          ? `一手 ${sales.primaryNo ?? ""} 宗 HK$${sales.primaryConsideration ?? ""} 百萬；二手 ${sales.secondaryNo ?? ""} 宗 HK$${sales.secondaryConsideration ?? ""} 百萬`
          : `Primary ${sales.primaryNo ?? ""} agreements HK$${sales.primaryConsideration ?? ""}m; secondary ${sales.secondaryNo ?? ""} HK$${sales.secondaryConsideration ?? ""}m`,
        "property",
      );
    }
  }
  if (dash.stats.data) {
    const st = dash.stats.data;
    if (st.cpi) add({ zh: "消費物價指數", en: "CPI" }, zh ? "綜合消費物價指數" : "Composite CPI", `${st.cpi.index ?? ""} · ${zh ? "按年" : "YoY"} ${st.cpi.yoy ?? ""}% · ${st.cpi.period}`, "stats");
    if (st.underlying) add({ zh: "消費物價指數", en: "CPI" }, zh ? "基本消費物價指數" : "Underlying Composite CPI", `${st.underlying.index ?? ""} · ${zh ? "按年" : "YoY"} ${st.underlying.yoy ?? ""}% · ${st.underlying.period}`, "stats");
    if (st.unemployment) add({ zh: "失業率", en: "Unemployment" }, zh ? "經季節性調整失業率" : "Seasonally adjusted unemployment rate", `${st.unemployment.saur ?? ""}% · ${st.unemployment.period}${st.unemployment.provisional ? (zh ? "（臨時數字）" : " (provisional)") : ""}`, "stats");
    if (st.population) add({ zh: "人口", en: "Population" }, zh ? "人口" : "Population", `${st.population.valueThousands != null ? Math.round(st.population.valueThousands * 1000) : ""} · ${st.population.period}${st.population.provisional ? (zh ? "（臨時數字）" : " (provisional)") : ""}`, "stats");
  }
  if (dash.healthx.data?.vaccination) {
    const v = dash.healthx.data.vaccination;
    add({ zh: "疫苗接種劑數", en: "Vaccination doses" }, zh ? "季節性流感疫苗（累計）" : "Seasonal influenza (cumulative)", `${v.fluDoses ?? ""} · ${zh ? "截至" : "as at"} ${longDateLabel(zh ? "zh" : "en", v.asAt)}`, "healthx");
    add({ zh: "疫苗接種劑數", en: "Vaccination doses" }, zh ? "肺炎球菌疫苗（累計）" : "Pneumococcal (cumulative)", `${v.pneumoDoses ?? ""} · ${zh ? "截至" : "as at"} ${longDateLabel(zh ? "zh" : "en", v.asAt)}`, "healthx");
  }
  if (dash.healthx.data?.respiratory) {
    const r = dash.healthx.data.respiratory;
    add(
      { zh: "呼吸道病原體檢測", en: "Respiratory pathogen detection" },
      `${zh ? "第" : "Week"} ${r.week ?? ""} ${r.dateRange}`,
      zh
        ? `檢測 ${r.tested ?? ""} 個；甲型流感 ${r.fluAPct ?? ""}%；乙型流感 ${r.fluBPct ?? ""}%；${r.pathogens.map((p) => `${p.label.zh} ${p.pct ?? ""}%`).join("；")}（每季公布）`
        : `Tested ${r.tested ?? ""}; flu A ${r.fluAPct ?? ""}%; flu B ${r.fluBPct ?? ""}%; ${r.pathogens.map((p) => `${p.label.en} ${p.pct ?? ""}%`).join("; ")} (quarterly)`,
      "healthx",
    );
  }
  if (dash.hkmax.data?.composite) {
    add({ zh: "綜合利率", en: "Composite interest rate" }, dash.hkmax.data.composite.month, `${dash.hkmax.data.composite.rate ?? ""}%`, "hkmax");
  }
  if (dash.hkmax.data?.mortgage) {
    const m = dash.hkmax.data.mortgage;
    add(
      { zh: "住宅按揭統計", en: "Residential mortgage survey" },
      m.month,
      zh
        ? `未償還 HK$${m.outstandingAmt ?? ""} 百萬（按月 ${m.outstandingMomPct?.toFixed(2) ?? ""}%）；新批核 HK$${m.newApprovedAmt ?? ""} 百萬；拖欠比率 ${m.delinquencyRatio ?? ""}%`
        : `Outstanding HK$${m.outstandingAmt ?? ""}m (MoM ${m.outstandingMomPct?.toFixed(2) ?? ""}%); new approvals HK$${m.newApprovedAmt ?? ""}m; delinquency ${m.delinquencyRatio ?? ""}%`,
      "hkmax",
    );
  }
  for (const c of dash.clpev.data?.stations ?? []) {
    add(
      { zh: "中電電動車充電站", en: "CLP EV charger" },
      bi(lang, c.name),
      `${bi(lang, c.address)} · ${c.totalChargers} ${zh ? "個充電器" : "chargers"}${c.statusKnown ? ` · ${zh ? "狀態可用" : "reported available"} ${c.available}` : ""}`,
      "clpev",
    );
  }
  for (const source of ALL_SOURCES) {
    add(
      { zh: "數據健康", en: "Data health" },
      bi(lang, SOURCE_META[source].name),
      dash[source].error
        ? errorText(lang, dash[source].error)
        : dash[source].data
          ? zh
            ? "正常"
            : "OK"
          : zh
            ? "無資料"
            : "No data",
      source,
    );
  }
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

/** Render export lines to canvas pages and wrap them in a minimal PDF
 * (JPEG pages), so Chinese text renders with device fonts. */
export async function buildPdf(
  dash: Dash,
  lang: Lang,
  summary: SummaryLineLike[],
  point: { lat: number; lng: number } | null,
): Promise<Blob | null> {
  const zh = lang === "zh";
  const lines: { text: string; bold?: boolean; size?: number }[] = [
    { text: zh ? "全港即時生活儀表板" : "Hong Kong Live Dashboard", bold: true, size: 44 },
    { text: `${VERSION} · ${fmtTime(new Date().toISOString(), lang)} HKT · GitHub version`, size: 26 },
    { text: "" },
    { text: zh ? "而家出門要注意咩" : "Before you head out", bold: true, size: 34 },
    ...summary.map((l) => ({ text: `• ${zh ? l.zh : l.en}` })),
    { text: "" },
    { text: zh ? "出門決策分數" : "Outing decision scores", bold: true, size: 34 },
    ...computeScores(dash, point).map((s) => ({
      text: `${bi(lang, s.name)}: ${s.score}/100${s.missing.length ? (zh ? "（部分數據）" : " (partial)") : ""}${s.deductions.length ? ` — ${s.deductions.map((d) => `-${d.points} ${zh ? d.zh : d.en}`).join("; ")}` : ""}`,
    })),
    { text: "" },
    { text: zh ? "來源狀態" : "Source status", bold: true, size: 34 },
    ...ALL_SOURCES.map((source) => ({
      text: `${bi(lang, SOURCE_META[source].name)}: ${dash[source].error ? errorText(lang, dash[source].error) : dash[source].data ? (zh ? "正常" : "OK") : zh ? "無資料" : "No data"} · ${zh ? "來源更新" : "source"} ${dash[source].sourceUpdatedAt ? fmtTime(dash[source].sourceUpdatedAt, lang) : zh ? "無提供時間" : "no time"} · ${zh ? "擷取" : "fetched"} ${fmtTime(dash[source].fetchedAt, lang)}`,
      size: 24,
    })),
    { text: "" },
    {
      text: zh
        ? "完整數據（停車場、格價、文化節目、康體活動、職位空缺等逐項）請用 CSV 匯出。AED 清單只涵蓋民安隊辦事處／訓練中心。匯率同 HIBOR 係金管局參考／定息，公布可能滯後；綜合利率同按揭統計、樓市指數、消費物價／失業率／人口、疫苗劑數同呼吸道病原體檢測都係按參考期公布，唔係即時數字。TDAS 係預測唔係實測。持牌食肆／藥房名單無座標。道路工程只涵蓋 70 km/h 或以上道路封線工程。城市售票網清單無售罄標示；圖書館新書 RSS 現回傳服務暫停頁；中電充電站 API 連唔上時只顯示環保署位置清單。"
        : "For full item-by-item data (parking, prices, programmes, vacancies) use the CSV export. The AED list covers CAS offices/training centres only. Exchange rates and HIBOR are HKMA reference/fixing rates and publication may lag; composite rate / mortgage survey, property indices, CPI / unemployment / population, vaccination doses and pathogen detection are published by reference period, not real-time. TDAS is a forecast, not measured. Licensed restaurant/pharmacy lists carry no coordinates. Roadworks cover lane closures on >=70 km/h roads only. The URBTIX feed has no sold-out flag; the library new-additions RSS currently returns a suspension page; when the CLP charger API is unreachable only the EPD location list is shown.",
      size: 24,
    },
  ];
  const width = 1240;
  const height = 1754;
  const margin = 80;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = (size: number, bold = false) =>
    `${bold ? 700 : 400} ${size}px "Noto Sans TC", "PingFang TC", "PingFang HK", system-ui, sans-serif`;
  const wrap = (text: string, size: number, bold: boolean): string[] => {
    if (!text) return [""];
    ctx.font = font(size, bold);
    const out: string[] = [];
    let current = "";
    for (const ch of text) {
      if (ctx.measureText(current + ch).width > width - margin * 2 && current) {
        out.push(current);
        current = ch.trimStart();
      } else current += ch;
    }
    if (current) out.push(current);
    return out;
  };
  const pages: Uint8Array[] = [];
  let y = margin + 40;
  const newPage = async () => {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88),
    );
    if (blob) pages.push(new Uint8Array(await blob.arrayBuffer()));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    y = margin + 40;
  };
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#10222a";
  for (const line of lines) {
    const size = line.size ?? 28;
    for (const part of wrap(line.text, size, Boolean(line.bold))) {
      if (y > height - margin) await newPage();
      ctx.fillStyle = "#10222a";
      ctx.font = font(size, Boolean(line.bold));
      if (part) ctx.fillText(part, margin, y);
      y += Math.round(size * 1.45);
    }
  }
  await newPage();
  if (pages.length === 0) return null;
  return assemblePdf(pages, width, height);
}

function assemblePdf(pages: Uint8Array[], widthPx: number, heightPx: number): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const pageW = 595;
  const pageH = Math.round((heightPx / widthPx) * pageW);
  const objectCount = 2 + pages.length * 3;
  push("%PDF-1.4\n");
  const beginObject = (id: number) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
  };
  beginObject(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  beginObject(2);
  push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);
  pages.forEach((jpeg, i) => {
    const pageId = 3 + i * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    beginObject(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im${i} Do Q`;
    beginObject(contentId);
    push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
    beginObject(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    );
    push(jpeg);
    push("\nendstream\nendobj\n");
  });
  const xrefAt = length;
  push(`xref\n0 ${objectCount + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= objectCount; id++) {
    push(`${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}
