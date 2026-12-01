export interface InputSpec {
  key: string;
  label: string;
  required?: boolean;
  hint?: string;
  type?: string;
  options?: { value: string; label: string }[];
}
export interface FieldSpec {
  key: string;
  label: string;
  default?: boolean;
}
export interface Endpoint {
  api: string;
  name: string;
  category: string;
  group: string;
  doc: number;
  inputs: InputSpec[];
  fields: FieldSpec[];
  limit?: number;
}
export type Format = "csv" | "xlsx" | "json" | "jsonl";
export type View = "work" | "catalog" | "history";
export type Params = Record<string, unknown>;
export type Cell = string | number | boolean | null | object;
export interface PageData {
  fields: string[];
  rows: Cell[][];
  nextOffset: number | null;
}
export interface Query {
  api: string;
  params: Params;
  fields: string[];
}
export interface Settings {
  pageSize: string;
  offset: string;
  maxRows: string;
  single: boolean;
  batchKey: string;
  batchValues: string;
  stream: boolean;
  labels: boolean;
}
export interface ExportPlan {
  query: Query;
  offset: number;
  pageSize: number;
  maxRows: number | null;
  single: boolean;
  batchKey: string;
  values: string[];
  stream: boolean;
  labels: boolean;
}
export interface HistoryItem {
  id: string;
  api: string;
  title: string;
  time: string;
  format: Format;
  rows: number;
  filename: string;
  form: Record<string, string>;
  extra: string;
  fields: string[];
  settings: Settings;
}

export const names: Record<string, string> = {
  daily: "A 股日线行情",
  daily_basic: "每日估值指标",
  stock_basic: "股票基础信息",
  index_daily: "指数日线行情",
  income: "利润表",
  fund_daily: "ETF 日线行情",
};
export const descriptions: Record<string, string> = {
  daily: "沪深京 A 股未复权日线，包含开高低收、涨跌幅和成交量额。",
  daily_basic: "查询个股每日的估值、换手率、股本和市值指标。",
  stock_basic: "查询股票代码、名称、上市状态、所属行业与上市日期。",
  index_daily: "按指数代码提取历史日线、涨跌幅与成交量额。",
  income: "按公司或报告期提取营业收入、利润与每股收益等财报项目。",
  fund_daily: "查询场内基金的日线价格、涨跌幅与成交量额。",
};
export const popular = [
  "daily",
  "daily_basic",
  "stock_basic",
  "index_daily",
  "income",
];
export const defaultFields = [
  "ts_code",
  "trade_date",
  "open",
  "high",
  "low",
  "close",
  "pct_chg",
  "vol",
  "amount",
];
export const FIELD_LABELS: Record<string, string> = {
  ts_code: "证券代码",
  trade_date: "交易日期",
  open: "开盘价",
  high: "最高价",
  low: "最低价",
  close: "收盘价",
  pre_close: "昨收价",
  change: "涨跌额",
  pct_chg: "涨跌幅",
  vol: "成交量",
  amount: "成交额",
  name: "名称",
  start_date: "开始日期",
  end_date: "结束日期",
  period: "报告期",
  list_status: "上市状态",
  exchange: "交易所",
  ann_date: "公告日期",
  pe: "市盈率",
  pb: "市净率",
  turnover_rate: "换手率",
  total_mv: "总市值",
  circ_mv: "流通市值",
  month: "月份",
  freq: "频率",
  code: "代码",
};
export function titleOf(ep: Endpoint) {
  return Object.hasOwn(names, ep.api) ? names[ep.api] : ep.name;
}
export const daily: Endpoint = {
  api: "daily",
  name: "A 股日线行情",
  category: "股票数据",
  group: "行情数据",
  doc: 27,
  inputs: ["ts_code", "start_date", "end_date", "trade_date"].map((key) => ({
    key,
    label: FIELD_LABELS[key],
  })),
  fields: [...defaultFields, "pre_close", "change", "ah_vol", "ah_amount"].map(
    (key) => ({
      key,
      label:
        FIELD_LABELS[key] || (key === "ah_vol" ? "盘后成交量" : "盘后成交额"),
    }),
  ),
  limit: 6000,
};
export function customEndpoint(api: string): Endpoint {
  return {
    api,
    name: "自定义接口",
    category: "自定义",
    group: "",
    doc: 0,
    inputs: [],
    fields: [],
  };
}
export function labelOf(
  key: string,
  specs: { key: string; label: string }[] = [],
) {
  return (
    (Object.hasOwn(FIELD_LABELS, key) ? FIELD_LABELS[key] : undefined) ||
    specs.find((s) => s.key === key)?.label ||
    key
  );
}
export function formDefaults(api: string): Record<string, string> {
  switch (api) {
    case "daily":
      return {
        ts_code: "000001.SZ",
        start_date: "20180701",
        end_date: "20180718",
      };
    case "index_daily":
      return {
        ts_code: "000300.SH",
        start_date: "20180701",
        end_date: "20180718",
      };
    case "fund_daily":
      return {
        ts_code: "510300.SH",
        start_date: "20240902",
        end_date: "20240930",
      };
    case "income":
    case "balancesheet":
    case "cashflow":
    case "income_vip":
    case "fina_indicator":
      return { ts_code: "601555.SH", period: "20231231" };
    case "stock_basic":
      return { list_status: "L" };
    case "daily_basic":
    case "adj_factor":
    case "weekly":
    case "monthly":
    case "moneyflow":
      return {
        ts_code: "000001.SZ",
        start_date: "20240102",
        end_date: "20240131",
      };
    case "stk_mins":
      return {
        ts_code: "000001.SZ",
        freq: "5min",
        start_date: "2024-09-30 09:30:00",
        end_date: "2024-09-30 10:00:00",
      };
    case "cn_cpi":
      return { start_m: "202401", end_m: "202412" };
    default:
      return {};
  }
}
export function settingsFor(ep: Endpoint): Settings {
  return {
    pageSize: String(Math.min(ep.limit || 1000, 1000)),
    offset: "0",
    maxRows: "",
    single: false,
    batchKey: "",
    batchValues: "",
    stream: false,
    labels: false,
  };
}
export function inputList(ep: Endpoint) {
  const priority =
    ep.api === "stock_basic"
      ? ["ts_code", "exchange", "list_status"]
      : ["ts_code", "start_date", "end_date", "freq", "period", "trade_date"];
  const rank = (k: string) => {
    const n = priority.indexOf(k);
    return n < 0 ? 100 : n;
  };
  return ep.inputs
    .filter((x) => !["offset", "limit", "fields"].includes(x.key))
    .slice()
    .sort((a, b) => rank(a.key) - rank(b.key));
}
export function inputKind(
  input: InputSpec,
  ep: Endpoint,
): "date" | "datetime-local" | "text" {
  if (
    /(^|_)(time|datetime)$/.test(input.key) &&
    /(:|时分秒|时:分)/.test(input.hint || "")
  )
    return "datetime-local";
  if (
    /^((start|end|trade|ann|list|cal|f_ann|nav|pub|base)_date|date)$/.test(
      input.key,
    )
  ) {
    if (
      /HH[:：]|时:分|时分秒|\d{2}:\d{2}/i.test(input.hint || "") ||
      /(_mins|_min|_tick)$/.test(ep.api)
    )
      return "datetime-local";
    return "date";
  }
  return "text";
}
export function toControl(value: string, kind: string) {
  if (kind === "date" && /^\d{8}$/.test(value))
    return value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6);
  if (kind === "datetime-local") return value.replace(" ", "T");
  return value;
}
export function fromControl(value: string, kind: string) {
  if (kind === "date") return value.replaceAll("-", "");
  if (kind === "datetime-local")
    return value.replace("T", " ") + (value.length === 16 ? ":00" : "");
  return value;
}
function integer(
  value: string,
  title: string,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
) {
  const num = Number(value);
  if (
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(num) ||
    num < min ||
    num > max
  )
    throw Error(title + "超出有效范围。");
  return num;
}
export function buildPlan(
  ep: Endpoint,
  form: Record<string, string>,
  raw: string,
  fields: string[],
  s: Settings,
): ExportPlan {
  let extra: Params = {};
  if (raw.trim()) {
    try {
      extra = JSON.parse(raw);
    } catch {
      throw Error("附加参数的 JSON 格式有误。");
    }
    if (!extra || Array.isArray(extra) || typeof extra !== "object")
      throw Error("附加参数请填写 JSON 对象。");
  }
  const params: Params = {
    ...Object.fromEntries(
      Object.entries(form)
        .filter(([, v]) => v.trim())
        .map(([k, v]) => [k, v.trim()]),
    ),
    ...extra,
  };
  if (
    typeof params.start_date === "string" &&
    typeof params.end_date === "string" &&
    params.start_date > params.end_date
  )
    throw Error("开始日期须早于或等于结束日期。");
  if (fields.some((k) => !/^\w+$/.test(k)))
    throw Error("输出字段名只支持字母、数字和下划线。");
  const values = [
    ...new Set(
      s.batchValues
        .split(/[\n,，]+/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
  const batchKey = s.batchKey.trim();
  if (values.length && !/^[a-zA-Z][\w]*$/.test(batchKey))
    throw Error("请输入批量查询的参数名，例如 ts_code。");
  return {
    query: { api: ep.api, params, fields },
    offset: integer(s.offset || "0", "起始偏移", 0),
    pageSize: integer(s.pageSize, "单页行数", 1, 6000),
    maxRows: s.maxRows.trim() ? integer(s.maxRows, "导出上限", 1) : null,
    single: s.single,
    batchKey,
    values,
    stream: s.stream,
    labels: s.labels,
  };
}
export function variants(plan: ExportPlan): Query[] {
  return plan.values.length
    ? plan.values.map((v) => ({
        ...plan.query,
        params: { ...plan.query.params, [plan.batchKey]: v },
      }))
    : [plan.query];
}
export const formats: Record<Format, { label: string; mime: string }> = {
  csv: { label: "CSV", mime: "text/csv;charset=utf-8" },
  xlsx: {
    label: "Excel (.xlsx)",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  json: { label: "JSON", mime: "application/json" },
  jsonl: { label: "JSON Lines", mime: "application/x-ndjson" },
};
export function messageOf(e: unknown) {
  return e instanceof Error ? e.message : "操作未完成，请重试。";
}
export function saveLocal(key: string, value: unknown) {
  try {
    localStorage.setItem("soochow-v1-" + key, JSON.stringify(value));
  } catch {}
}
export function readLocal<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem("soochow-v1-" + key) || "null");
    return Array.isArray(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}
