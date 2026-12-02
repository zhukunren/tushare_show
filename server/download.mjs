import { once } from "node:events";
import { PassThrough, Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import {
  csvCell,
  downloadPages,
  fileName,
  textRows,
} from "../features/export-data.mjs";
import {
  errorResponse,
  fetchPage,
  noStore,
  Problem,
  readInput,
  validateQuery,
} from "./query.mjs";

const types = {
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
  jsonl: "application/x-ndjson; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const options = new Set([
  "api",
  "params",
  "fields",
  "format",
  "page_size",
  "offset",
  "max_rows",
  "single_page",
  "batch_key",
  "batch_value",
]);

function urlOptions(url) {
  const search = new URL(url).searchParams;
  const result = Object.create(null),
    params = Object.create(null);
  for (const [key, value] of search) {
    if (key === "batch_value") continue;
    const target = options.has(key) ? result : params;
    if (Object.hasOwn(target, key))
      throw new Problem("重复参数 " + key + "，多值请使用批量参数。");
    target[key] = value;
  }
  let extra = {};
  if (result.params) {
    try {
      extra = JSON.parse(result.params);
    } catch {
      throw new Problem("params 必须是 JSON 对象。");
    }
    if (!extra || typeof extra !== "object" || Array.isArray(extra))
      throw new Problem("params 必须是 JSON 对象。");
  }
  result.params = { ...extra, ...params };
  result.batch_values = search.getAll("batch_value");
  return result;
}

function whole(value, defaultValue, min, max = Number.MAX_SAFE_INTEGER) {
  if (value == null || value === "") return defaultValue;
  const number = Number(value);
  if (
    !/^\d+$/.test(String(value)) ||
    !Number.isSafeInteger(number) ||
    number < min ||
    number > max
  )
    throw new Problem("导出行数或分页偏移无效。");
  return number;
}

function downloadPlan(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Problem("下载配置必须是 JSON 对象。");
  const format = input.format ?? "csv";
  if (typeof format !== "string" || !Object.hasOwn(types, format))
    throw new Problem("支持 CSV、Excel（xlsx）、JSON 和 JSON Lines（jsonl）。");
  const fields =
    typeof input.fields === "string"
      ? input.fields
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : (input.fields ?? []);
  const pageSize = whole(input.page_size, 1000, 1, 6000),
    offset = whole(input.offset, 0, 0);
  const maxRows = whole(input.max_rows, null, 1);
  const query = validateQuery({
    api: input.api,
    params: input.params,
    fields,
    limit: pageSize,
    offset,
  });
  const batchKey = input.batch_key ?? "",
    batchValues = input.batch_values ?? [];
  if (
    !Array.isArray(batchValues) ||
    batchValues.some((v) => typeof v !== "string" || !v.trim())
  )
    throw new Problem("批量参数值应为非空字符串列表。");
  const values = [...new Set(batchValues.map((v) => v.trim()))];
  if (
    typeof batchKey !== "string" ||
    Boolean(batchKey) !== Boolean(values.length)
  )
    throw new Problem("批量查询需要同时提供参数名和参数值。");
  if (values.length)
    validateQuery({
      ...query,
      params: { ...query.params, [batchKey]: values[0] },
    });
  if (
    ![undefined, null, false, true, 0, 1, "0", "1", "true", "false"].includes(
      input.single_page,
    )
  )
    throw new Problem("single_page 应为布尔值。");
  const single = [true, 1, "1", "true"].includes(input.single_page);
  return {
    format,
    plan: {
      query: { api: query.api, params: query.params, fields: query.fields },
      offset,
      pageSize,
      maxRows,
      single,
      batchKey,
      values,
      labels: false,
      stream: false,
    },
  };
}

async function* textFile(format, columns, pages) {
  if (format === "csv")
    yield Buffer.from("\ufeff" + columns.map(csvCell).join(",") + "\r\n");
  if (format === "json") yield Buffer.from("[");
  let rows = 0;
  for await (const page of pages) {
    yield Buffer.from(textRows(format, page, rows));
    rows += page.rows.length;
  }
  if (format === "json") yield Buffer.from("\n]\n");
}

async function excelFile(columns, pages, signal) {
  const { default: ExcelJS } = await import("exceljs");
  const output = new PassThrough({ highWaterMark: 64 * 1024 });
  async function write() {
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: output,
      useSharedStrings: false,
      useStyles: false,
    });
    try {
      const sheet = workbook.addWorksheet("查询结果");
      sheet.addRow(columns).commit();
      let count = 0;
      for await (const page of pages) {
        if (count + page.rows.length > 1048575)
          throw new Error("超过 Excel 单表行数上限。");
        signal.throwIfAborted();
        for (const row of page.rows)
          sheet
            .addRow(
              row.map((v) =>
                v !== null && typeof v === "object" ? JSON.stringify(v) : v,
              ),
            )
            .commit();
        count += page.rows.length;
        if (output.writableNeedDrain) await once(output, "drain", { signal });
      }
      signal.throwIfAborted();
      sheet.commit();
      await workbook.commit();
    } catch (error) {
      workbook.zip.abort();
      throw error;
    }
  }
  setImmediate(() => write().catch((error) => output.destroy(error)));
  return output;
}

export async function handleDownload(request, config, fetchUpstream = fetch) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal.addEventListener("abort", abort, { once: true });
  if (request.signal.aborted) abort();
  const cleanup = () => {
    request.signal.removeEventListener("abort", abort);
    abort();
  };
  try {
    const input =
      request.method === "POST"
        ? await readInput(request)
        : urlOptions(request.url);
    const { format, plan } = downloadPlan(input);
    const name = fileName(plan, format);
    const headers = {
      ...noStore,
      "Cache-Control": noStore["Cache-Control"] + ", no-transform",
      "Content-Type": types[format],
      "Content-Disposition":
        'attachment; filename="' +
        name.replace(/[^A-Za-z0-9._-]/g, "_") +
        "\"; filename*=UTF-8''" +
        encodeURIComponent(name),
    };
    if (request.method === "HEAD") {
      cleanup();
      return new Response(null, { headers });
    }
    let sending = false;
    const pages = downloadPages(
      plan,
      controller.signal,
      async (q, offset, limit, signal) => {
        const read = () =>
          fetchPage({ ...q, offset, limit }, config, signal, fetchUpstream);
        try {
          return await read();
        } catch (error) {
          const wait =
            error.status === 429 && sending ? Number(error.retryAfter) : 0;
          if (
            ![502, 503, 504].includes(error.status) &&
            !(wait > 0 && wait <= 60)
          )
            throw error;
          await delay((wait || 1) * 1000, undefined, { signal });
          return read();
        }
      },
    );
    let entry = await pages.next();
    if (entry.done)
      throw new Problem("当前条件没有匹配记录，请调整查询参数。", 404);
    const columns = entry.value.page.fields;
    sending = true;
    async function* results() {
      try {
        while (!entry.done) {
          yield entry.value.page;
          entry = await pages.next();
        }
      } finally {
        await pages.return();
      }
    }
    const output =
      format === "xlsx"
        ? await excelFile(columns, results(), controller.signal)
        : Readable.from(textFile(format, columns, results()), {
            objectMode: false,
          });
    const stopOutput = () => output.destroy(new Error("下载已取消。"));
    controller.signal.addEventListener("abort", stopOutput, { once: true });
    output.once("close", () => {
      controller.signal.removeEventListener("abort", stopOutput);
      cleanup();
    });
    const body = Readable.toWeb(output, {
      strategy: { highWaterMark: 64 * 1024, size: (chunk) => chunk.byteLength },
    });
    if (controller.signal.aborted) stopOutput();
    return new Response(body, { headers });
  } catch (error) {
    cleanup();
    return errorResponse(error);
  }
}
