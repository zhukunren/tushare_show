import { csvCell, downloadPages, fileName, textRows } from "./export-data.mjs";
export { asText } from "./export-data.mjs";
import type { SheetData } from "write-excel-file/browser";
import {
  formats,
  labelOf,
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
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<{
    createWritable: () => Promise<FileSystemWritableFileStream>;
  }>;
}
export function supportsDirectFile() {
  return (
    typeof window !== "undefined" &&
    typeof (window as FilePickerWindow).showSaveFilePicker === "function"
  );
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
  const progress: Progress = {
    rows: 0,
    pages: 0,
    part: 1,
    total: Math.max(1, plan.values.length),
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
    const read = (q: Query, o: number, n: number, signal: AbortSignal) =>
      exportPage(q, o, n, signal, report);
    for await (const { page, part } of downloadPages(plan, signal, read)) {
      progress.part = part;
      if (!columns) {
        columns = page.fields;
        const header = columns.map((f) =>
          plan.labels ? labelOf(f, endpoint.fields) + " (" + f + ")" : f,
        );
        if (format === "csv")
          await write("\ufeff" + header.map(csvCell).join(",") + "\r\n");
        if (format === "xlsx")
          sheet.push(header.map((value) => ({ value, fontWeight: "bold" })));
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
      } else {
        await write(textRows(format, page, progress.rows));
      }
      progress.rows += page.rows.length;
      progress.pages++;
      report("正在读取");
    }
    if (!progress.rows) throw Error("当前条件没有匹配记录，请调整参数后下载。");
    report("正在生成文件");
    signal.throwIfAborted();
    if (format === "json") await write("\n]\n");
    if (format === "xlsx") {
      const { default: writeExcelFile } =
        await import("write-excel-file/browser");
      const blob = await writeExcelFile(sheet, { sheet: "查询结果" }).toBlob();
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
