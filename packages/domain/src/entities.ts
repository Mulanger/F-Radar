import { NowcastSchema } from './nowcast';
import { UtilityCoverageReportSchema } from './utility-coverage';
import { z } from 'zod';
import {
  DataKindSchema,
  DataOriginSchema,
  DataStatusSchema,
  FreshnessSchema,
  GeographicRelevanceSchema,
  IsoDateTimeSchema,
  MeasurementSchema,
  PropertyStatusSchema,
  SeveritySchema,
  SourceIdSchema,
} from './common';
import { PropertyMonitoringContextSchema } from './monitoring';
import { RiskIndexSchema } from './risk-index';
import { PropertyUtilityStatusSchema } from './utility-outages';
import { PositionSourceSchema } from './api';

/* ------------------------------------------------------------------ */
/* Property & portfolio                                                */
/* ------------------------------------------------------------------ */

export const LatLonSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type LatLon = z.infer<typeof LatLonSchema>;

export const PropertySchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  name: z.string().min(1),
  /** Full confirmed street address. */
  address: z.string().min(1),
  /** District/area label shown in the UI (e.g. "Hammarby Sjöstad"). */
  area: z.string(),
  municipality: z.string().nullable().optional(),
  countyCode: z.string().nullable().optional(),
  /** The organization's own groups this property is in (ids from `Portfolio.groups`; S-20). */
  groupIds: z.array(z.string()),
  /** User-confirmed WGS84 point (EPSG:4326). An address point is not a property boundary. */
  location: LatLonSchema,
  positionSource: PositionSourceSchema.optional(),
  geocode: z.object({
    provider: z.enum(['geoapify', 'manual_pin', 'demo_fixture']),
    precision: z.enum(['building', 'street', 'approximate', 'unknown']),
    confirmedAt: IsoDateTimeSchema.nullable(),
  }),
  /** Descriptive, customer-provided building facts (not fetched from any register). Null = not provided. */
  building: z
    .object({
      type: z.string(),
      floors: z.number().int().positive(),
      unitsLabel: z.string(),
    })
    .nullable(),
  status: PropertyStatusSchema,
  statusReason: z.string().nullable().optional(),
  origin: DataOriginSchema,
});
export type Property = z.infer<typeof PropertySchema>;

/* ------------------------------------------------------------------ */
/* Measurements                                                        */
/* ------------------------------------------------------------------ */

export const METRIC_KEYS = [
  'weather.air_temperature',
  'weather.apparent_temperature',
  'weather.precipitation_24h',
  /** Precipitation per forecast interval (mm per 1 h step) – used for the forecast chart. */
  'weather.precipitation_1h',
  'weather.precipitation_probability',
  'weather.thunder_probability',
  'weather.wind_speed',
  'weather.wind_gust',
  'weather.wind_direction',
  'weather.relative_humidity',
  'air_quality.index',
  'air_quality.pm25',
  'air_quality.no2',
  'air_quality.pm10',
  'air_quality.o3',
  'water.level_relative_to_mean',
] as const;
export const MetricKeySchema = z.enum(METRIC_KEYS);
export type MetricKey = z.infer<typeof MetricKeySchema>;

export const EnvironmentalMetricSchema = MeasurementSchema.extend({
  propertyId: z.string(),
  metricKey: MetricKeySchema,
});
export type EnvironmentalMetric = z.infer<typeof EnvironmentalMetricSchema>;

/* ------------------------------------------------------------------ */
/* Forecast time series                                                */
/* ------------------------------------------------------------------ */

export const ForecastPointSchema = z.object({
  validAt: IsoDateTimeSchema,
  value: z.number().nullable(),
  min: z.number().nullable().optional(),
  max: z.number().nullable().optional(),
});

export const ForecastDaySchema = z.object({
  from: IsoDateTimeSchema, to: IsoDateTimeSchema,
  temperatureMin: z.number().nullable(), temperatureMax: z.number().nullable(),
  precipitationMean: z.number().nullable(), precipitationMin: z.number().nullable(), precipitationMax: z.number().nullable(),
  windGustMax: z.number().nullable(), snowPercent: z.number().nullable(),
});

export const ForecastSeriesSchema = z.object({
  metricKey: MetricKeySchema,
  unit: z.string(),
  /** Documented meaning of each point, e.g. "mm per hour, non-overlapping intervals". */
  intervalNote: z.string().optional(),
  points: z.array(ForecastPointSchema),
});
export type ForecastSeries = z.infer<typeof ForecastSeriesSchema>;

export const WeatherForecastSchema = z.object({
  propertyId: z.string(),
  sourceId: SourceIdSchema,
  issuedAt: IsoDateTimeSchema.nullable(),
  fetchedAt: IsoDateTimeSchema.nullable(),
  freshness: FreshnessSchema,
  availability: DataStatusSchema,
  geo: GeographicRelevanceSchema,
  origin: DataOriginSchema,
  series: z.array(ForecastSeriesSchema),
  days: z.array(ForecastDaySchema).optional(),
});
export type WeatherForecast = z.infer<typeof WeatherForecastSchema>;

/* ------------------------------------------------------------------ */
/* Official warnings                                                   */
/* ------------------------------------------------------------------ */

/** Original warning levels as published (SMHI yellow/orange/red, VMA, informational). */
export const WarningLevelSchema = z.enum(['Yellow', 'Orange', 'Red', 'VMA', 'Info']);
export type WarningLevel = z.infer<typeof WarningLevelSchema>;

export const OfficialWarningSchema = z.object({
  id: z.string(),
  sourceId: SourceIdSchema,
  /** Name of the issuing authority as shown to users. */
  sourceLabel: z.string(),
  externalId: z.string().nullable(),
  level: WarningLevelSchema,
  /** Unmodified official headline/type. */
  type: z.string(),
  summary: z.string(),
  region: z.string(),
  validFrom: IsoDateTimeSchema.nullable(),
  /** `null` = until further notice. */
  validTo: IsoDateTimeSchema.nullable(),
  issuedAt: IsoDateTimeSchema.nullable(),
  sourceUrl: z.string().nullable(),
  geo: GeographicRelevanceSchema,
  origin: DataOriginSchema,
});
export type OfficialWarning = z.infer<typeof OfficialWarningSchema>;

/* ------------------------------------------------------------------ */
/* Geographic events (crisis, traffic, local notices)                  */
/* ------------------------------------------------------------------ */

export const EventCategorySchema = z.enum(['Crisis', 'Traffic', 'Water', 'Air', 'Weather', 'Info', 'Power', 'Heating', 'WaterSupply']);
export type EventCategory = z.infer<typeof EventCategorySchema>;

export const GeographicEventSchema = z.object({
  id: z.string(),
  sourceId: SourceIdSchema,
  sourceLabel: z.string(),
  kind: DataKindSchema,
  category: EventCategorySchema,
  severity: SeveritySchema,
  title: z.string(),
  location: LatLonSchema.nullable(),
  geo: GeographicRelevanceSchema,
  validFrom: IsoDateTimeSchema.nullable(),
  validTo: IsoDateTimeSchema.nullable(),
  /** Pre-formatted validity label (fixtures only; live data must derive it from validFrom/validTo). */
  timeLabel: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  /**
   * Ids of every source message folded into this event (Trafikverket's duplicates of one closure –
   * both directions, cause and effect). A feed row about any of them belongs to this event.
   */
  memberIds: z.array(z.string()).optional(),
  /** "Nattarbete 21–04" when the work only happens at night (rarely affects the property in daytime). */
  nightWork: z.string().nullable().optional(),
  origin: DataOriginSchema,
});
export type GeographicEvent = z.infer<typeof GeographicEventSchema>;

/* ------------------------------------------------------------------ */
/* Flood exposure & water                                              */
/* ------------------------------------------------------------------ */

export const ExposureClassSchema = z.enum(['High', 'Medium', 'Low', 'unknown']);
export type ExposureClass = z.infer<typeof ExposureClassSchema>;

export const WatercourseSchema = z.object({
  stationId:z.string(), stationName:z.string(), distanceMeters:z.number().nonnegative(), measurement:MeasurementSchema,
  classification:z.string().nullable(), trendLabel:z.string().nullable(), note:z.string(),
  reference:z.object({p75:z.number(),p95:z.number(),samples:z.number(),years:z.number(),month:z.number(),fetchedAt:IsoDateTimeSchema}).nullable().optional(),
});
export const FloodExposureSchema = z.object({
  watercourse: WatercourseSchema.nullable().optional(),
  propertyId: z.string(),
  /** Static mapped scenario exposure (MCF). This is NOT a current water level. */
  mapped: z.object({
    sourceId: SourceIdSchema,
    exposureClass: ExposureClassSchema,
    scenario: z.string().nullable(),
    distanceToZoneMeters: z.number().nonnegative().nullable(),
    availability: DataStatusSchema,
    geo: GeographicRelevanceSchema,
    origin: DataOriginSchema,
  }),
  /** Nearby water body level relative to mean (e.g. SMHI oceanography), when covered. */
  waterBody: z
    .object({
      name: z.string(),
      stationName: z.string().optional(),
      referenceSystem: z.enum(['RW','RH2000']).optional(),
      level: MeasurementSchema,
      trendLabel: z.string().nullable(),
      stationId: z.string().optional(),
    })
    .nullable(),
});
export type FloodExposure = z.infer<typeof FloodExposureSchema>;

/* ------------------------------------------------------------------ */
/* Data source status                                                  */
/* ------------------------------------------------------------------ */

export const SourceRuntimeStatusSchema = z.enum([
  'ok',
  'degraded',
  'stale',
  'source_unavailable',
  'access_required',
  'pending_access',
  'disabled',
  'not_implemented',
  'demo',
]);
export type SourceRuntimeStatus = z.infer<typeof SourceRuntimeStatusSchema>;

export const DataSourceStatusSchema = z.object({
  sourceId: SourceIdSchema,
  label: z.string(),
  status: SourceRuntimeStatusSchema,
  lastSuccessAt: IsoDateTimeSchema.nullable(),
  lastCheckedAt: IsoDateTimeSchema.nullable(),
  freshness: FreshnessSchema,
  errorCode: z.string().nullable(),
  note: z.string().nullable().optional(),
  /** Phase 3 runtime health (collector jobs). Optional so fixtures stay valid. */
  dataClass: z.string().optional(),
  expectedIntervalSeconds: z.number().int().positive().nullable().optional(),
  nextRunAt: IsoDateTimeSchema.nullable().optional(),
  lastErrorAt: IsoDateTimeSchema.nullable().optional(),
  attribution: z.string().optional(),
});
export type DataSourceStatus = z.infer<typeof DataSourceStatusSchema>;

/* ------------------------------------------------------------------ */
/* Alert rules                                                         */
/* ------------------------------------------------------------------ */

export const RuleOperatorSchema = z.enum(['gt', 'gte', 'lt', 'lte', 'eq', 'any']);

export const QuietHoursSchema = z.object({
  enabled: z.boolean(),
  from: z.string().regex(/^\d{2}:\d{2}$/),
  to: z.string().regex(/^\d{2}:\d{2}$/),
  timezone: z.string(),
});

export const AlertRuleSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  propertyId: z.string().nullable(),
  /** Two-letter code shown in the design (RN, WD, OW, CR, FL). */
  code: z.string().max(4),
  name: z.string(),
  conditionLabel: z.string(),
  sourceId: SourceIdSchema,
  metricKey: z.string(),
  operator: RuleOperatorSchema,
  threshold: z.number().nullable(),
  unit: z.string().nullable(),
  aggregationWindow: z.string().nullable(),
  channel: z.literal('sms'),
  enabled: z.boolean(),
  cooldownMinutes: z.number().int().nonnegative(),
  quietHours: QuietHoursSchema.nullable(),
});
export type AlertRule = z.infer<typeof AlertRuleSchema>;

/* ------------------------------------------------------------------ */
/* Demo-only presentation values                                       */
/* ------------------------------------------------------------------ */

/**
 * Legacy hand-picked demo values from before the risk method existed. Not displayed any more:
 * the dashboard shows `riskIndex` (docs/decisions/0003-riskindex.md) in both live and demo mode.
 */
export const DemoRiskAssessmentSchema = z.object({
  method: z.literal('unspecified_demo_value'),
  score: z.number().min(0).max(100),
  factors: z.object({
    weather: z.number(),
    water: z.number(),
    crisis: z.number(),
    traffic: z.number(),
    air: z.number(),
  }),
});
export type DemoRiskAssessment = z.infer<typeof DemoRiskAssessmentSchema>;

/* ------------------------------------------------------------------ */
/* Aggregates consumed by the dashboard                                */
/* ------------------------------------------------------------------ */

export const PropertySnapshotSchema = z.object({
  property: PropertySchema,
  metrics: z.array(EnvironmentalMetricSchema),
  forecast: WeatherForecastSchema.nullable(),
  warnings: z.array(OfficialWarningSchema),
  events: z.array(GeographicEventSchema),
  flood: FloodExposureSchema,
  alertRules: z.array(AlertRuleSchema),
  sms: z.object({
    enabled: z.boolean(),
    /** Masked recipient summary – never a full phone number. */
    recipientsLabel: z.string(),
    recipientCount: z.number().int().nonnegative(),
  }),
  activeAlertCount: z.number().int().nonnegative(),
  demoRisk: DemoRiskAssessmentSchema.nullable(),
  /** Riskindex v1 (docs/decisions/0003-riskindex.md). Absent in old payloads. */
  riskIndex: RiskIndexSchema.nullable().optional(),
  /** Live monitoring context (Phase 3). Absent in demo fixtures. */
  monitoring: PropertyMonitoringContextSchema.nullable().optional(),
  nowcast: NowcastSchema.nullable().optional(),
  measuredRain: z.object({sourceId:z.literal('smhi_observations'),stationName:z.string(),distanceMeters:z.number(),observedAt:IsoDateTimeSchema.nullable(),fetchedAt:IsoDateTimeSchema,qualityNote:z.string(),
    totals:z.array(z.object({hours:z.number(),from:IsoDateTimeSchema,to:IsoDateTimeSchema,coverage:z.number(),totalMm:z.number().nullable(),complete:z.boolean()})),
  }).nullable().optional(),
  /** Grid operator outages for this property (docs/plans/stromavbrott.md). Absent in demo/old payloads. */
  utilityOutages: z.array(PropertyUtilityStatusSchema.partial({ operator: true, coverage: true, updatedAt: true })).optional(),
});
export type PropertySnapshot = z.infer<typeof PropertySnapshotSchema>;

export const FeedItemSchema = z.object({
  id: z.string(),
  publishedAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema.optional(),
  /** The newest traffic revision, present only until this viewer opens it. */
  unreadUpdateId: z.string().optional(),
  /** A revision in the acknowledgement workflow. The update label also applies after it is opened. */
  acknowledgementUpdate: z.boolean().optional(),
  /** The start or escalation of an active alarm that this viewer has yet to see. */
  unreadAlarmId: z.string().optional(),
  /** A merged traffic card opens the member containing the most recent revision. */
  updatedEventId: z.string().optional(),
  title: z.string(),
  sourceLabel: z.string(),
  sourceId: SourceIdSchema,
  severity: PropertyStatusSchema,
  propertyId: z.string(),
  /** The source event behind the row, when there is one (lets the dashboard open it on the map). */
  eventId: z.string().optional(),
  /** Identifies a source event revision and change type across property matches. */
  eventGroupId: z.string().optional(),
  /** The event has ended but its stretch is still stored: it can be shown on the map, greyed out. */
  eventEndedOnMap: z.boolean().optional(),
  /** A current utility outage with a drawable area: it can be shown on the map. */
  outageOnMap: z.boolean().optional(),
  /** "Nattarbete 21–04" when the event only happens at night – a moon on the card. */
  nightWork: z.string().nullable().optional(),
  /** Someone in the organization must acknowledge this row (warnings, VMA, critical, outages). */
  ackRequired: z.boolean().optional(),
  /** When this specific feed row was acknowledged. */
  acknowledgedAt: IsoDateTimeSchema.nullable().optional(),
  /** new | updated | ended | cancelled – "Ändrat sedan sist" lists updates. */
  changeType: z.string().optional(),
  /** The source event version this row is about (the notice that is read and acknowledged). */
  eventVersion: z.number().int().optional(),
  /** What this notice changed, most important first: "Förlängd" · "Ny beräknad sluttid 16:30, tidigare 14:00". */
  change: z.object({ label: z.string(), text: z.string() }).optional(),
  /** The source's own time for the notice, when it gives one (otherwise `publishedAt` is when it was registered). */
  sourceIssuedAt: IsoDateTimeSchema.optional(),
  /** Where the event stands: planned, under way or over. */
  phase: z.enum(['upcoming', 'ongoing', 'ended']).optional(),
  /** This person has not opened this notice yet (on any of their devices). */
  unread: z.boolean().optional(),
  origin: DataOriginSchema,
});
export type FeedItem = z.infer<typeof FeedItemSchema>;

export const UpcomingConditionSchema = z.object({
  kind: z.literal('outage').optional(),
  sourceName: z.string().optional(),
  sourceUrl: z.string().url().optional(),
  id: z.string(),
  label: z.string(),
  where: z.string(),
  /** The property the condition applies to (portfolio-level rows without one are shown unfiltered). */
  propertyId: z.string().optional(),
  when: z.string(),
  value: z.string(),
  tone: z.enum(['monitor', 'critical', 'warning', 'cold']),
  explanation: z.string().optional(),
  sourceId: SourceIdSchema.optional(),
  validAt: IsoDateTimeSchema.optional(),
  /** End of the condition, when known (drawn as a bar from validAt to validTo on the 48 h timeline). */
  validTo: IsoDateTimeSchema.optional(),
  sourceUpdatedAt: IsoDateTimeSchema.nullable().optional(),
  official: z.boolean().optional(),
  origin: DataOriginSchema,
});
export type UpcomingCondition = z.infer<typeof UpcomingConditionSchema>;

export const PortfolioSchema = z.object({
  utilityCoverage: z.array(UtilityCoverageReportSchema).optional(),
  organizationId: z.string(),
  organizationName: z.string(),
  /** Snapshot reference time (source clock for demo data). */
  generatedAt: IsoDateTimeSchema,
  origin: DataOriginSchema,
  regionLabel: z.string(),
  /** The organization's property groups (docs/plans/skalning.md, Fas 4 / S-20), by name. */
  groups: z.array(z.object({ id: z.string(), label: z.string() })),
  properties: z.array(PropertySnapshotSchema),
  feed: z.array(FeedItemSchema),
  activeAlarms: z.array(FeedItemSchema).optional(),
  upcoming: z.array(UpcomingConditionSchema),
  sources: z.array(DataSourceStatusSchema),
  /** Free-text narrative shown on the hero card (demo copy from the approved design). */
  narrative: z.object({ headline: z.string(), detail: z.string() }).nullable(),
  /** Demo-only trend annotations ("+6 since yesterday" etc.). Null in live mode until history exists. */
  demoTrends: z
    .object({
      riskDeltaLabel: z.string(),
      alertsDeltaLabel: z.string(),
      alertsSince: z.string(),
      alertsSparkWeights: z.array(z.number()),
    })
    .nullable(),
  viewer: z.object({ displayName: z.string(), role: z.string(), initials: z.string() }),
  /** Organization settings that change what is shown (live only; Inställningar). */
  settings: z.object({ trafficRadiusM: z.number().int().positive() }).optional(),
});
export type Portfolio = z.infer<typeof PortfolioSchema>;
