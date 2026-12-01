import { useState } from "react";
import {
  Braces,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Database,
  FileSearch,
  LoaderCircle,
  Table2,
} from "lucide-react";
import {
  labelOf,
  type Cell,
  type Endpoint,
  type PageData,
  type Query,
} from "./model";
import { asText } from "./transfer";
import { Dialog } from "./Navigation";

export interface Result {
  query: Query;
  offset: number;
  trail: number[];
  page: PageData;
  elapsed: number;
  limit: number;
}
interface Props {
  ep: Endpoint;
  result: Result | null;
  loading: boolean;
  error: string;
  dirty: boolean;
  size: number;
  onSize: (n: number) => void;
  onMove: (dir: -1 | 1) => void;
  onRun: () => void;
}
const numbers = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 12 });
const prices = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 10,
});
function display(field: string, cell: Cell) {
  if (cell === null) return "—";
  if (typeof cell === "number") {
    const pct = field === "pct_chg";
    if (pct) return (cell > 0 ? "+" : "") + prices.format(cell) + "%";
    return ["open", "close", "low", "high", "pre_close"].includes(field)
      ? prices.format(cell)
      : numbers.format(cell);
  }
  const text = asText(cell);
  if ((field === "date" || field.endsWith("_date")) && /^\d{8}$/.test(text))
    return text.slice(0, 4) + "-" + text.slice(4, 6) + "-" + text.slice(6);
  return text;
}
export function Preview(p: Props) {
  const [mode, setMode] = useState<"table" | "json">("table"),
    [detail, setDetail] = useState<{ name: string; value: string } | null>(
      null,
    );
  const result = p.result,
    rows = result?.page.rows || [],
    fields = result?.page.fields || [];
  return (
    <section
      className="panel preview-panel"
      aria-labelledby="preview-heading"
      aria-busy={p.loading}
    >
      <div className="preview-head">
        <div className="preview-title">
          <span className="panel-icon">
            <Table2 size={18} />
          </span>
          <h2 id="preview-heading">数据预览</h2>
          {result && !p.loading && !p.error && (
            <span className={"status-label " + (p.dirty ? "old" : "")}>
              {p.dirty ? "条件已修改" : rows.length ? "查询成功" : "查询完成"}
            </span>
          )}
        </div>
        <div className="view-switch" aria-label="预览显示方式">
          <button
            aria-pressed={mode === "table"}
            onClick={() => setMode("table")}
          >
            <Table2 size={14} />
            表格
          </button>
          <button
            aria-pressed={mode === "json"}
            onClick={() => setMode("json")}
          >
            <Braces size={14} />
            JSON
          </button>
        </div>
      </div>
      {p.error ? (
        <div className="empty error-state" role="alert">
          <CircleAlert />
          <h3>查询未完成</h3>
          <p>{p.error}</p>
          <button className="btn small" onClick={p.onRun}>
            重新查询
          </button>
        </div>
      ) : p.loading ? (
        <div className="empty">
          <LoaderCircle className="spin" />
          <p>正在向 TuShare 请求数据…</p>
        </div>
      ) : !result ? (
        <div className="empty">
          <FileSearch />
          <h3>等待查询</h3>
          <p>设置参数后点击「预览数据」，查看上游返回的记录。</p>
        </div>
      ) : !rows.length ? (
        <div className="empty">
          <Database />
          <h3>没有匹配记录</h3>
          <p>可以调整日期、证券代码或其他查询条件。</p>
        </div>
      ) : mode === "json" ? (
        <pre className="json-output" tabIndex={0}>
          {JSON.stringify(
            rows.map((row) =>
              Object.fromEntries(fields.map((f, i) => [f, row[i]])),
            ),
            null,
            2,
          )}
        </pre>
      ) : (
        <div
          className="table-scroll"
          role="region"
          aria-label="查询结果表格"
          tabIndex={0}
        >
          <table className="market-table">
            <thead>
              <tr>
                {fields.map((f) => (
                  <th key={f} scope="col">
                    {labelOf(f, p.ep.fields)}
                    <code>
                      {f}
                      {p.ep.api === "daily" && f === "vol"
                        ? " · 手"
                        : p.ep.api === "daily" && f === "amount"
                          ? " · 千元"
                          : ""}
                    </code>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {fields.map((f, j) => {
                    const v = row[j],
                      txt = display(f, v);
                    const sign =
                      (f === "pct_chg" || f === "change") &&
                      typeof v === "number"
                        ? v > 0
                          ? "positive"
                          : v < 0
                            ? "negative"
                            : ""
                        : "";
                    return (
                      <td
                        className={
                          (typeof v === "number" ? "numeric " : "") +
                          sign +
                          (f === "ts_code" ? " security" : "")
                        }
                        key={f}
                      >
                        {txt.length > 42 ? (
                          <button
                            className="cell-detail"
                            title={txt}
                            onClick={() =>
                              setDetail({
                                name: labelOf(f, p.ep.fields),
                                value: txt,
                              })
                            }
                          >
                            {txt}
                          </button>
                        ) : (
                          txt
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result && !p.error && !p.loading && (
        <div className="pager result-pager">
          <span>
            {rows.length
              ? "第 " +
                (result.offset + 1) +
                "–" +
                (result.offset + rows.length) +
                " 行"
              : "0 行"}
            <small>
              <Clock3 size={13} />
              {(result.elapsed / 1000).toFixed(2)} 秒
            </small>
          </span>
          <div>
            <label className="page-size">
              <select
                aria-label="每页预览行数"
                value={p.size}
                onChange={(e) => p.onSize(Number(e.target.value))}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option value={n} key={n}>
                    {n} 行 / 页
                  </option>
                ))}
              </select>
              <ChevronDown size={13} />
            </label>
            <button
              aria-label="上一页数据"
              className="icon-btn"
              disabled={!result.trail.length || p.dirty}
              onClick={() => p.onMove(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="page-number">{result.trail.length + 1}</span>
            <button
              aria-label="下一页数据"
              className="icon-btn"
              disabled={result.page.nextOffset === null || p.dirty}
              onClick={() => p.onMove(1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
      {detail && (
        <Dialog title={detail.name} onClose={() => setDetail(null)}>
          <pre className="cell-text">{detail.value}</pre>
        </Dialog>
      )}
    </section>
  );
}
