/** @typedef {import("./model").ExportPlan} ExportPlan */
/** @typedef {import("./model").PageData} PageData */
/** @typedef {import("./model").Query} Query */
/** @typedef {import("./model").Cell} Cell */

/** @param {ExportPlan} plan @returns {Query[]} */
export function variants(plan) {
  return plan.values.length
    ? plan.values.map((v) => ({
        ...plan.query,
        params: { ...plan.query.params, [plan.batchKey]: v },
      }))
    : [plan.query];
}

/** @param {Cell} cell */
export function asText(cell) {
  return cell === null
    ? ""
    : typeof cell === "object"
      ? JSON.stringify(cell)
      : String(cell);
}

/** @param {Cell} cell */
export function csvCell(cell) {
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

/** @param {ExportPlan} plan @param {string} format */
export function fileName(plan, format) {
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

// 每页仅保留校验值和偏移。出现碰撞时重新比较完整记录。
function pageKey(rows) {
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

/** @param {string} format @param {PageData} page @param {number} previousRows */
export function textRows(format, page, previousRows) {
  if (format === "csv")
    return page.rows.map((row) => row.map(csvCell).join(",") + "\r\n").join("");
  const lines = page.rows.map((row) =>
    JSON.stringify(
      Object.fromEntries(page.fields.map((field, i) => [field, row[i]])),
    ),
  );
  return format === "jsonl"
    ? lines.join("\n") + "\n"
    : (previousRows ? ",\n" : "\n") + lines.join(",\n");
}

/**
 * @param {ExportPlan} plan
 * @param {AbortSignal} signal
 * @param {(query:Query,offset:number,limit:number,signal:AbortSignal)=>Promise<PageData>} readPage
 */
export async function* downloadPages(plan, signal, readPage) {
  let count = 0,
    columns = null;
  for (const [part, query] of variants(plan).entries()) {
    const seen = new Map();
    let offset = plan.offset;
    while (true) {
      signal.throwIfAborted();
      const limit = Math.min(
        plan.pageSize,
        plan.maxRows === null ? Infinity : plan.maxRows - count,
      );
      const page = await readPage(query, offset, limit, signal);
      signal.throwIfAborted();
      if (!page.rows.length) break;
      if (columns && JSON.stringify(columns) !== JSON.stringify(page.fields))
        throw Error("分页过程中字段或顺序改变，请指定输出字段后重试。");
      columns = page.fields;
      const key = pageKey(page.rows),
        prior = seen.get(key);
      if (prior) {
        const full = { ...query, fields: [] };
        const previous = await readPage(
          full,
          prior.offset,
          prior.limit,
          signal,
        );
        const current = query.fields.length
          ? await readPage(full, offset, limit, signal)
          : page;
        if (JSON.stringify(previous.rows) === JSON.stringify(current.rows))
          throw Error("数据服务重复返回相同分页，请缩小区间或使用单页模式。");
      } else {
        seen.set(key, { offset, limit });
      }
      yield { page, part: part + 1 };
      count += page.rows.length;
      if (plan.maxRows !== null && count >= plan.maxRows) return;
      if (page.nextOffset === null || plan.single) break;
      if (page.nextOffset <= offset)
        throw Error("分页未前进，请缩小日期区间。");
      offset = page.nextOffset;
    }
  }
}
