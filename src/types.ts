// Data shapes for the 40 dashboard sources, converted mechanically
// from the zod schemas in the Muse space's server/src/actions.ts
// (v2026.12.31-12, lines 212-992): z.object -> interface, z.array ->
// Array<>, .nullable() -> | null, z.enum -> string union; runtime
// constraints (.max/.min/.int) and .default(...) values dropped —
// defaults live in ./api.ts where prefs are assembled. No zod at
// runtime in the GitHub port; fetchers already return these shapes.

export interface BiShape { zh: string; en: string }

export interface WeatherShape {
  stations: Array<{ name: BiShape; temp: number | null }>;
  humidity: number | null;
  rainfall: Array<{ place: BiShape; max: number }>;
  rainStart: string | null;
  rainEnd: string | null;
  warningMessage: BiShape;
  warnings: Array<
    { code: string; name: BiShape; type: BiShape; issueTime: string | null }
  >;
  localForecast: { period: BiShape; desc: BiShape; outlook: BiShape; general: BiShape };
  forecast9: Array<
    {
      date: string;
      week: BiShape;
      wind: BiShape;
      weather: BiShape;
      minTemp: number | null;
      maxTemp: number | null;
      minRh: number | null;
      maxRh: number | null;
    }
  >;
  uv: { place: BiShape; value: number | null; desc: BiShape }
     | null;
}

export interface AqhiShape {
  stations: Array<
    {
      name: BiShape;
      type: ("general" | "roadside");
      aqhi: number | null;
      aqhiLabel: string;
      risk: BiShape;
      riskLevel: number;
    }
  >;
  forecast: Array<
    {
      type: string;
      date: string;
      time: string;
      riskMin: string;
      riskMax: string;
    }
  >;
}

export interface AeShape {
  hospitals: Array<
    {
      id: string;
      name: BiShape;
      t1: BiShape;
      t2: BiShape;
      t3p50: BiShape;
      t3p95: BiShape;
      t45p50: BiShape;
      t45p95: BiShape;
      t3p50Min: number | null;
      t45p50Min: number | null;
    }
  >;
}

export interface QueuePairShape { arr: number | null; dep: number | null }
export interface BoundaryShape {
  points: Array<
    { code: string; resident: QueuePairShape; visitor: QueuePairShape }
  >;
}

export interface ParkingShape {
  carparks: Array<
    {
      id: string;
      name: BiShape;
      district: BiShape;
      address: BiShape;
      lat: number | null;
      lng: number | null;
      height: number | null;
      status: string;
      vacancy: number | null;
      ev: number | null;
      dis: number | null;
      lastUpdate: string | null;
    }
  >;
}

export interface TrafficShape {
  messages: Array<
    { id: string; text: BiShape; time: string | null }
  >;
}


export interface RainShape {
  steps: Array<
    {
      end: string | null;
      territoryMax: number;
      wetPct: number;
    }
  >;
  grid: Array<Array<number | null>>;
}

export interface JourneyShape {
  routes: Array<
    {
      id: string;
      from: BiShape;
      to: BiShape;
      minutes: number | null;
      colour: number;
      capture: string | null;
    }
  >;
}

export interface CctvShape {
  cameras: Array<
    {
      key: string;
      region: BiShape;
      district: BiShape;
      desc: BiShape;
      lat: number | null;
      lng: number | null;
      url: string;
    }
  >;
}

export interface StreetAggShape {
  id: string;
  kind: ("metered" | "sensor");
  street: BiShape;
  section: BiShape;
  district: BiShape;
  vacant: number;
  occupied: number;
  unavailable: number;
  lat: number | null;
  lng: number | null;
  updated: string | null;
}
export interface StreetShape {
  metered: Array<StreetAggShape>;
  sensor: Array<StreetAggShape>;
  meteredSpaces: number;
  sensorSpaces: number;
  // GitHub archive route only: occupancy snapshot not from today, so
  // vacant/occupied counts are suppressed (locations still shown).
  occupancySuppressed?: boolean;
  occupancyArchiveTime?: string | null;
}

export interface WaterShape {
  notices: Array<
    {
      id: string;
      district: BiShape;
      address: BiShape;
      type: BiShape;
      cause: BiShape;
      status: BiShape;
      active: boolean;
      start: string;
      end: string;
      raw: string;
    }
  >;
  // "direct" = live WSD CSV; "archive" = DATA.GOV.HK Historical Archive
  // latest version (archiveTime is that version's timestamp; HKT).
  route: ("direct" | "archive" | "snapshot");
  archiveTime: string | null;
}

export interface OutdoorsShape {
  stations: Array<
    {
      name: BiShape;
      date: string;
      time: string;
      height: number | null;
    }
  >;
  extremes: Array<{ time: string; height: number | null }>;
  sunToday: { date: string; rise: string; transit: string; set: string }
     | null;
  sunTomorrow: { date: string; rise: string; transit: string; set: string }
     | null;
  todayLabel: string;
}

export interface FoodShape {
  alerts: Array<
    {
      id: string;
      title: BiShape;
      desc: BiShape;
      link: BiShape;
      date: string | null;
    }
  >;
}

export interface EvShape {
  chargers: Array<
    {
      id: string;
      name: BiShape;
      address: BiShape;
      district: BiShape;
      lat: number | null;
      lng: number | null;
      total: number;
      breakdown: Array<{ type: string; count: number }>;
    }
  >;
}

export interface BeachShape {
  beaches: Array<
    {
      id: string;
      name: BiShape;
      grade: number | null;
      label: BiShape;
      lat: number | null;
      lng: number | null;
      link: string;
    }
  >;
}

export interface HealthShape {
  sop: Array<
    { cluster: BiShape; specialty: BiShape; category: BiShape; value: BiShape }
  >;
  sopFrom: string | null;
  sopTo: string | null;
  flu: {
      year: number | null;
      week: number | null;
      from: string;
      to: string;
      iliFmc: number | null;
      iliFmcPrev: number | null;
      iliPmp: number | null;
      iliPmpPrev: number | null;
      positivity: number | null;
      positivityPrev: number | null;
      admAll: number | null;
      admAllPrev: number | null;
      severe: number;
    }
     | null;
}

export interface HolidaysShape {
  holidays: Array<{ date: string; name: BiShape }>;
}

export interface PlaceRowShape {
  name: BiShape;
  address: BiShape;
  lat: number | null;
  lng: number | null;
}
export interface PlacesShape {
  aqhiStations: Array<PlaceRowShape>;
  hospitals: Array<PlaceRowShape>;
  controlPoints: Array<PlaceRowShape>;
}


export interface FacilitiesShape {
  items: Array<
    {
      id: string;
      type: string;
      name: BiShape;
      address: BiShape;
      district: BiShape;
      hours: BiShape;
      detail: BiShape;
      lat: number | null;
      lng: number | null;
    }
  >;
  parts: Array<
    {
      type: string;
      count: number;
      updatedAt: string | null;
      error: string | null;
      note: BiShape;
    }
  >;
}

export interface FerryShape {
  routes: Array<
    {
      id: string;
      name: BiShape;
      origin: BiShape;
      destination: BiShape;
      etas: Array<
        { direction: string; session: string; eta: string }
      >;
      etaError: string | null;
    }
  >;
}

export interface CrossFerryShape {
  sailings: Array<
    {
      kind: string;
      time: string;
      place: BiShape;
      operator: BiShape;
      terminal: string;
      terminalName: BiShape;
      berth: string;
      status: BiShape;
    }
  >;
}

export interface FuelShape {
  fuels: Array<
    {
      type: BiShape;
      prices: Array<{ vendor: BiShape; price: number | null }>;
    }
  >;
}

export interface PriceWatchShape {
  products: Array<
    {
      code: string;
      brand: BiShape;
      name: BiShape;
      category: BiShape;
      prices: Array<{ shop: string; price: number }>;
      offers: Array<{ shop: string; text: BiShape }>;
      minPrice: number | null;
    }
  >;
  date: string;
  previousDay: { date: string; minPrices: Record<string, number> }
     | null;
}

export interface CultureShape {
  events: Array<
    {
      id: string;
      title: BiShape;
      venue: BiShape;
      district: BiShape | null;
      predate: BiShape;
      price: BiShape;
      ageLimit: BiShape;
      presenter: BiShape;
      desc: BiShape;
      nextDates: Array<string>;
      lastDate: string;
      dateCount: number;
    }
  >;
  totalUpcoming: number;
  districtMatched: number;
}

export interface FxShape {
  date: string;
  prevDate: string | null;
  rates: Array<
    {
      code: string;
      name: BiShape;
      rate: number | null;
      prevRate: number | null;
    }
  >;
}


export interface WindShape {
  windTime: string | null;
  stations: Array<
    { name: BiShape; direction: BiShape; speed: number | null; gust: number | null }
  >;
  lightning: {
      periodStart: string | null;
      periodEnd: string | null;
      cloudGround: number | null;
      cloudCloud: number | null;
      regions: Array<{ name: BiShape; count: number }>;
    }
     | null;
}

export type PollutantValuesShape = Array<number | null>;
export interface PollutantsShape {
  stations: Array<
    {
      name: BiShape;
      latestTime: string | null;
      latest: PollutantValuesShape;
      hours: Array<{ time: string; values: PollutantValuesShape }>;
    }
  >;
}

export interface RoadworksShape {
  count: number;
  note: string;
  items: Array<
    {
      id: string;
      road: BiShape;
      district: BiShape;
      description: BiShape;
      worksType: BiShape;
      status: BiShape;
      bound: BiShape;
      lane: BiShape;
      remark: BiShape;
      start: string | null;
      end: string | null;
      lat: number | null;
      lng: number | null;
    }
  >;
}

export interface TdasRouteShape {
  speedKmh: number | null;
  distanceKm: number | null;
  minutes: number | null;
  tunnel: string | null;
  alternates: Array<
    {
      tunnel: string | null;
      distanceKm: number | null;
      minutes: number | null;
    }
  >;
}

export interface TdasShape {
  corridors: Array<
    {
      from: BiShape;
      to: BiShape;
      route: TdasRouteShape | null;
      error: string | null;
    }
  >;
}

export interface PressItemShape {
  id: string;
  title: string;
  desc: string;
  link: string;
  time: string | null;
}
export interface PressShape {
  itemsZh: Array<PressItemShape>;
  itemsEn: Array<PressItemShape>;
}

export interface HiborShape {
  date: string;
  prevDate: string | null;
  rates: Array<
    {
      key: string;
      name: BiShape;
      rate: number | null;
      prevRate: number | null;
    }
  >;
}

export interface UrbtixShape {
  batchDate: string;
  total: number;
  events: Array<
    {
      id: string;
      title: BiShape;
      venue: BiShape;
      category: BiShape;
      region: BiShape;
      startDate: string;
      endDate: string;
      nextPerf: string | null;
      perfCount: number;
      link: string;
    }
  >;
}

export interface ProgrammesShape {
  totalUpcoming: number;
  items: Array<
    {
      id: string;
      name: BiShape;
      type: BiShape;
      district: BiShape;
      venue: BiShape;
      day: BiShape;
      target: BiShape;
      startDate: string;
      endDate: string;
      startTime: string;
      endTime: string;
      fee: number | null;
      quota: number | null;
      placesLeft: number | null;
      method: string;
      enrolStart: string;
      enrolEnd: string;
      ballotStart: string;
      ballotEnd: string;
      openStart: string;
      openEnd: string;
      linkZh: string;
      linkEn: string;
    }
  >;
}

export interface LibraryItemShape {
  title: string;
  link: string;
  desc: string;
  time: string | null;
}
export interface LibraryShape {
  noticesZh: Array<LibraryItemShape>;
  noticesEn: Array<LibraryItemShape>;
  eresZh: Array<LibraryItemShape>;
  eresEn: Array<LibraryItemShape>;
  newZh: Array<LibraryItemShape>;
  newEn: Array<LibraryItemShape>;
}

export interface VacanciesShape {
  total: number;
  jobs: Array<
    {
      id: string;
      title: BiShape;
      dept: BiShape;
      division: BiShape;
      salary: BiShape;
      minPayMonthly: number | null;
      closing: string | null;
      noClosing: boolean;
      pubDate: string;
      isCivilService: boolean;
      link: string;
    }
  >;
}

export interface PropertyIndexShape {
  month: string;
  prevMonth: string | null;
  series: Array<
    {
      key: string;
      label: BiShape;
      value: number | null;
      prevValue: number | null;
      remark: string;
    }
  >;
}
export interface PropertyShape {
  price: PropertyIndexShape;
  rent: PropertyIndexShape;
  sales: {
      month: string;
      primaryNo: number | null;
      primaryConsideration: number | null;
      secondaryNo: number | null;
      secondaryConsideration: number | null;
      prevMonth: string | null;
      prevPrimaryNo: number | null;
      prevSecondaryNo: number | null;
    }
     | null;
}

export interface StatsShape {
  cpi: {
      period: string;
      index: number | null;
      yoy: number | null;
      prevPeriod: string | null;
      prevYoy: number | null;
    }
     | null;
  underlying: {
      period: string;
      index: number | null;
      yoy: number | null;
      prevPeriod: string | null;
      prevYoy: number | null;
    }
     | null;
  unemployment: {
      period: string;
      saur: number | null;
      ur: number | null;
      prevPeriod: string | null;
      prevSaur: number | null;
      provisional: boolean;
    }
     | null;
  population: {
      period: string;
      valueThousands: number | null;
      prevPeriod: string | null;
      prevValueThousands: number | null;
      provisional: boolean;
    }
     | null;
}

export interface HealthxShape {
  vaccination: {
      asAt: string;
      fluDoses: number | null;
      pneumoDoses: number | null;
      prevAsAt: string | null;
      prevFluDoses: number | null;
      prevPneumoDoses: number | null;
    }
     | null;
  respiratory: {
      week: number | null;
      dateRange: string;
      tested: number | null;
      fluAPos: number | null;
      fluAPct: number | null;
      fluBPos: number | null;
      fluBPct: number | null;
      pathogens: Array<
        {
          key: string;
          label: BiShape;
          pos: number | null;
          pct: number | null;
        }
      >;
    }
     | null;
}

export interface HkmaxShape {
  composite: {
      month: string;
      rate: number | null;
      prevMonth: string | null;
      prevRate: number | null;
    }
     | null;
  mortgage: {
      month: string;
      outstandingAmt: number | null;
      outstandingMomPct: number | null;
      outstandingYoyPct: number | null;
      newApprovedAmt: number | null;
      newApprovedMomPct: number | null;
      delinquencyRatio: number | null;
      shareHiborPct: number | null;
      shareBlrPct: number | null;
      shareFixedPct: number | null;
      shareOtherPct: number | null;
    }
     | null;
}

export interface ClpevShape {
  total: number;
  stations: Array<
    {
      id: string;
      name: BiShape;
      address: BiShape;
      lat: number | null;
      lng: number | null;
      totalChargers: number;
      available: number;
      statusKnown: boolean;
      chargers: Array<
        {
          type: string;
          status: string;
          lastUpdate: string | null;
        }
      >;
    }
  >;
}

export interface SettingsShape {
  districts: {
      home: string | null;
      company: string | null;
      frequent: Array<string>;
    }

  activeDistrict: string | null;
  scenario: ("all" | "commute" | "driving" | "hiking" | "border" | "medical")

  cardOrder: Array<string>;
  hiddenCards: Array<string>;
  theme: ("system" | "light" | "dark");
  density: ("compact" | "comfortable");
  dataSaver: boolean;
  reduceMotion: boolean;
  thresholds: {
      parkingBelow: number | null;
      aqhiAtLeast: number | null;
      boundaryWorsen: boolean;
      warningInForce: boolean;
      rainSoon: boolean;
    }

  lastFoodSeenAt: string | null;
}

export interface FavouritesShape {
  pinnedCards: Array<string>;
  hospitals: Array<string>;
  points: Array<string>;
  carparks: Array<string>;
  cctv: Array<string>;
  journey: Array<string>;
  ferry: Array<string>;
}
