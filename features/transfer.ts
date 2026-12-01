import type { SheetData } from "write-excel-file/browser";
import {
  formats,
  labelOf,
  variants,
  type Cell,
  type Endpoint,
  type ExportPlan,
  type Format,
  type PageData,
  type Query,
} from "./model";

export class RelayError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter: number,
  ) {
    super(message);
  }
}

export async function queryPage(
  q: Query,
  offset: number,
  limit: number,
  signal: AbortSignal,
): Promise<PageData> {
  const response = await fetch("/api/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal,
    body: JSON.stringify({ ...q, offset, limit }),
  });
  const data = (await response.json().catch(() => null)) as
    (PageData & { error?: string }) | null;
  if (!response.ok || !data || !Array.isArray(data.rows)) {
    const retry = Number(response.headers.get("Retry-After"));
    throw new RelayError(
      data?.error || "下载台未返回有效数据（HTTP " + response.status + "）。",
      response.status,
      retry > 0 ? retry : 1,
    );
  }
  return data;
}

export interface Progress {
  rows: number;
  pages: number;
  part: number;
  total: number;
  note: string;
}
type ProgressFn = (progress: Progress) => void;

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(new DOMException("已取消", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
  });
}

async function exportPage(
  query: Query,
  offset: number,
  size: number,
  signal: AbortSignal,
  onWait: (s: string) => void,
) {
  try {
    return await queryPage(query, offset, size, signal);
  } catch (e) {
    if (
      !(e instanceof RelayError) ||
      ![429, 502, 503, 504].includes(e.status) ||
      e.retryAfter > 120
    )
      throw e;
    onWait("将在 " + e.retryAfter + " 秒后重试本页");
    await sleep(e.retryAfter * 1000, signal);
    onWait("正在读取");
    return queryPage(query, offset, size, signal);
  }
}

export function asText(cell: Cell) {
  return cell === null
    ? ""
    : typeof cell === "object"
      ? JSON.stringify(cell)
      : String(cell);
}

function csvCell(cell: Cell) {
  let value = asText(cell);
  if (
    typeof cell === "string" &&
    /^[\s]*[=+@-]/.test(value) &&
    !/^[+-]?\d+(\.\d+)?$/.test(value)
  )
    value = "'" + value;
  return /[",\r\n]/.test(value)
    ? '"' + value.replaceAll('"', '""') + '"'
    : value;
}

function fileName(plan: ExportPlan, format: Format) {
  const { api, params } = plan.query;
  const parts = [
    api,
    plan.values.length ? "batch" : params.ts_code,
    params.start_date,
    params.end_date,
    params.trade_date,
    params.period,
  ].filter((v) => v != null && v !== "");
  return (
    parts
      .join("_")
      .replace(/[^\p{L}\p{N}_.-]/gu, "-")
      .slice(0, 155) +
    "." +
    format
  );
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

interface FilePickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName: string;
  }) => Promise<{
    createWritable: () => Promise<FileSystemWritableFileStream>;
  }>;
}
export function supportsDirectFile() {
  return (
    typeof window !== "undefined" &&
    typeof (window as FilePickerWindow).showSaveFilePicker === "function"
  );
}

// 每页仅保留校验值和偏移。出现碰撞时重新比较完整记录。
function pageKey(rows: Cell[][]) {
  const text = JSON.stringify(rows);
  let h1 = 2166136261,
    h2 = 5381;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619);
    h2 = Math.imul(h2, 33) ^ code;
  }
  return [text.length, h1, h2].join("-");
}

export async function exportData(
  plan: ExportPlan,
  endpoint: Endpoint,
  format: Format,
  signal: AbortSignal,
  onProgress: ProgressFn,
) {
  const filename = fileName(plan, format);
  let file: FileSystemWritableFileStream | null = null;
  const chunks: BlobPart[] = [];
  const sheet: SheetData = [];
  const queries = variants(plan);
  const progress: Progress = {
    rows: 0,
    pages: 0,
    part: 1,
    total: queries.length,
    note: "正在读取",
  };
  const report = (note: string) => {
    progress.note = note;
    onProgress({ ...progress });
  };
  let columns: string[] | null = null;
  const write = async (part: string) => {
    if (file) await file.write(part);
    else chunks.push(part);
  };
  try {
    if (plan.stream && format !== "xlsx") {
      const picker = (window as FilePickerWindow).showSaveFilePicker;
      if (!picker)
        throw Error("当前浏览器不支持直接写入文件，请关闭此选项后重试。");
      const handle = await picker.call(window, { suggestedName: filename });
      file = await handle.createWritable();
    }
    signal.throwIfAborted();
    if (format === "json") await write("[");
    for (const [part, query] of queries.entries()) {
      progress.part = part + 1;
      let offset = plan.offset;
      const seen = new Map<string, { offset: number; limit: number }>();
      do {
        signal.throwIfAborted();
        report("正在读取");
        const limit = Math.min(
          plan.pageSize,
          plan.maxRows === null ? Infinity : plan.maxRows - progress.rows,
        );
        const page = await exportPage(query, offset, limit, signal, report);
        signal.throwIfAborted();
        if (!columns && (page.fields.length || page.rows.length)) {
          columns = page.fields;
          const header = columns.map((f) =>
            plan.labels ? labelOf(f, endpoint.fields) + " (" + f + ")" : f,
          );
          if (format === "csv")
            await write("\ufeff" + header.map(csvCell).join(",") + "\r\n");
          if (format === "xlsx")
            sheet.push(header.map((value) => ({ value, fontWeight: "bold" })));
        }
        progress.pages++;
        if (!page.rows.length) break;
        if (JSON.stringify(columns) !== JSON.stringify(page.fields))
          throw Error(
            "上游在分页过程中改变了字段或顺序。请指定输出字段后重试。",
          );

        const key = pageKey(page.rows);
        const prior = seen.get(key);
        if (prior) {
          const full = { ...query, fields: [] };
          const previous = await exportPage(
            full,
            prior.offset,
            prior.limit,
            signal,
            report,
          );
          const current = query.fields.length
            ? await exportPage(full, offset, limit, signal, report)
            : page;
          if (JSON.stringify(previous.rows) === JSON.stringify(current.rows)) {
            throw Error(
              "上游重复返回相同分页，已取消导出。请缩小查询区间或使用单页模式。",
            );
          }
        } else {
          seen.set(key, { offset, limit });
        }
        if (format === "xlsx") {
          if (sheet.length + page.rows.length > 1048576)
            throw Error(
              "数据超过 Excel 单表行数上限，请改用 CSV 或 JSON Lines。",
            );
          for (const row of page.rows)
            sheet.push(
              row.map((v) =>
                v !== null && typeof v === "object" ? JSON.stringify(v) : v,
              ),
            );
        } else if (format === "csv") {
          await write(
            page.rows
              .map((row) => row.map(csvCell).join(",") + "\r\n")
              .join(""),
          );
        } else {
          const lines = page.rows.map((row) =>
            JSON.stringify(
              Object.fromEntries(page.fields.map((f, i) => [f, row[i]])),
            ),
          );
          await write(
            format === "jsonl"
              ? lines.join("\n") + "\n"
              : (progress.rows ? ",\n" : "\n") + lines.join(",\n"),
          );
        }
        progress.rows += page.rows.length;
        report("正在读取");
        if (
          page.nextOffset === null ||
          plan.single ||
          (plan.maxRows !== null && progress.rows >= plan.maxRows)
        )
          break;
        if (page.nextOffset <= offset)
          throw Error("上游分页未前进，请缩小日期区间。");
        offset = page.nextOffset;
      } while (true);
      if (plan.maxRows !== null && progress.rows >= plan.maxRows) break;
    }
    if (!progress.rows) throw Error("当前条件没有匹配记录，请调整参数后下载。");
    report("正在生成文件");
    signal.throwIfAborted();
    if (format === "json") await write("\n]\n");
    if (format === "xlsx") {
      const { default: writeExcelFile } =
        await import("write-excel-file/browser");
      const blob = await writeExcelFile(sheet, { sheet: "TuShare" }).toBlob();
      signal.throwIfAborted();
      downloadBlob(blob, filename);
    } else if (file) {
      signal.throwIfAborted();
      await file.close();
      file = null;
    } else {
      signal.throwIfAborted();
      downloadBlob(new Blob(chunks, { type: formats[format].mime }), filename);
    }
    return { filename, rows: progress.rows };
  } finally {
    if (file) await file.abort().catch(() => {});
  }
}
