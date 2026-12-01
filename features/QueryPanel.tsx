import {
  ChevronDown,
  Columns3,
  Download,
  ExternalLink,
  LoaderCircle,
  Play,
  Settings2,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import {
  descriptions,
  formats,
  fromControl,
  inputKind,
  inputList,
  labelOf,
  titleOf,
  toControl,
  type Endpoint,
  type Format,
  type InputSpec,
  type Settings,
} from "./model";
import { supportsDirectFile } from "./transfer";

function Parameter({
  ep,
  input,
  value,
  onChange,
}: {
  ep: Endpoint;
  input: InputSpec;
  value: string;
  onChange: (v: string) => void;
}) {
  const kind = inputKind(input, ep);
  const label = labelOf(input.key, ep.inputs);
  return (
    <label className="field" title={input.hint}>
      <span>
        {label}
        <small className="param-key">{input.key}</small>
      </span>
      {input.options?.length ? (
        <div className="select-wrap">
          <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label={label}
          >
            <option value="">接口默认</option>
            {input.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label} · {o.value}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </div>
      ) : (
        <div className={kind === "date" && value ? "date-wrap" : undefined}>
          <input
            aria-label={label}
            type={kind}
            className="mono"
            step={kind === "datetime-local" ? 1 : undefined}
            value={toControl(value, kind)}
            placeholder={
              input.key === "ts_code"
                ? "如 601555.SH"
                : input.hint?.slice(0, 45) || "输入" + label
            }
            onChange={(e) => onChange(fromControl(e.target.value, kind))}
          />
          {kind === "date" && value && (
            <span aria-hidden="true">{toControl(value, kind)}</span>
          )}
        </div>
      )}
    </label>
  );
}
interface Props {
  ep: Endpoint;
  form: Record<string, string>;
  extra: string;
  fields: string[];
  settings: Settings;
  format: Format;
  fav: boolean;
  busy: boolean;
  exporting: boolean;
  advanced: boolean;
  error: string;
  onForm: (k: string, v: string) => void;
  onExtra: (s: string) => void;
  onSettings: (s: Settings) => void;
  onFormat: (f: Format) => void;
  onFavorite: () => void;
  onFields: () => void;
  onAdvanced: () => void;
  onPreview: () => void;
  onDownload: () => void;
}
export function QueryPanel(p: Props) {
  const inputs = inputList(p.ep);
  const visible = inputs.filter((i, n) => n < 3 || i.required);
  const remaining = inputs.filter((i) => !visible.includes(i));
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    p.onSettings({ ...p.settings, [k]: v });
  const custom = !p.ep.doc;
  return (
    <section className="panel query-panel" aria-labelledby="query-heading">
      <div className="query-top">
        <div className="crumb">
          <span className="crumb-dot" />
          {p.ep.category}
          {p.ep.group && p.ep.group !== p.ep.category && (
            <>
              <span className="slash">/</span>
              {p.ep.group}
            </>
          )}
        </div>
        <div className="query-heading-row">
          <div className="heading-group">
            <h2 id="query-heading">{titleOf(p.ep)}</h2>
            <code className="api-tag">{p.ep.api}</code>
          </div>
          <div className="query-links">
            <button
              className={"icon-btn star " + (p.fav ? "on" : "")}
              aria-pressed={p.fav}
              aria-label={p.fav ? "取消收藏当前接口" : "收藏当前接口"}
              title={p.fav ? "取消收藏" : "收藏接口"}
              onClick={p.onFavorite}
            >
              <Star size={17} />
            </button>
            {!!p.ep.doc && (
              <a
                className="doc-link"
                target="_blank"
                rel="noreferrer"
                href={"https://tushare.pro/document/2?doc_id=" + p.ep.doc}
              >
                接口文档
                <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
        {Object.hasOwn(descriptions, p.ep.api) && (
          <p className="query-desc">{descriptions[p.ep.api]}</p>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          p.onPreview();
        }}
      >
        <div className="form-section">
          <h3 className="subheading">
            <SlidersHorizontal size={16} />
            查询参数
          </h3>
          {!!visible.length && (
            <div className="param-grid">
              {visible.map((input) => (
                <Parameter
                  key={input.key}
                  ep={p.ep}
                  input={input}
                  value={p.form[input.key] || ""}
                  onChange={(v) => p.onForm(input.key, v)}
                />
              ))}
            </div>
          )}
          {!visible.length && !custom && (
            <p className="hint">此接口可按默认条件查询，也可填写附加参数。</p>
          )}
          {p.advanced && !!remaining.length && (
            <div className="param-grid more-inputs">
              {remaining.map((input) => (
                <Parameter
                  key={input.key}
                  ep={p.ep}
                  input={input}
                  value={p.form[input.key] || ""}
                  onChange={(v) => p.onForm(input.key, v)}
                />
              ))}
            </div>
          )}
          {(p.advanced || custom) && (
            <label className="field extra-json">
              <span>
                附加参数 <small>JSON · 同名参数覆盖表单</small>
              </span>
              <textarea
                aria-label="附加 JSON 参数"
                className="mono"
                rows={3}
                spellCheck={false}
                value={p.extra}
                onChange={(e) => p.onExtra(e.target.value)}
                placeholder={'{"ts_code": "601555.SH"}'}
              />
            </label>
          )}
          {p.advanced && (
            <div className="advanced-box">
              <h3 className="subheading">
                <Settings2 size={15} />
                下载设置
              </h3>
              <div className="param-grid">
                <label className="field">
                  <span>每页提取行数</span>
                  <input
                    type="number"
                    min="1"
                    max="6000"
                    value={p.settings.pageSize}
                    onChange={(e) => set("pageSize", e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>起始偏移</span>
                  <input
                    type="number"
                    min="0"
                    value={p.settings.offset}
                    onChange={(e) => set("offset", e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>最多导出行数</span>
                  <input
                    type="number"
                    min="1"
                    placeholder="全部匹配行"
                    value={p.settings.maxRows}
                    onChange={(e) => set("maxRows", e.target.value)}
                  />
                </label>
              </div>
              <div className="check-options">
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={p.settings.single}
                    onChange={(e) => set("single", e.target.checked)}
                  />
                  每组仅取一页
                </label>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={p.settings.labels}
                    onChange={(e) => set("labels", e.target.checked)}
                  />
                  CSV / Excel 中文表头
                </label>
                {supportsDirectFile() && p.format !== "xlsx" && (
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={p.settings.stream}
                      onChange={(e) => set("stream", e.target.checked)}
                    />
                    直接写入本地文件
                  </label>
                )}
              </div>
              <div className="batch-grid">
                <label className="field">
                  <span>批量参数名</span>
                  <input
                    className="mono"
                    placeholder="例如 ts_code"
                    value={p.settings.batchKey}
                    onChange={(e) => set("batchKey", e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>批量参数值</span>
                  <textarea
                    className="mono"
                    rows={2}
                    placeholder="每行一个值，或用逗号分隔"
                    value={p.settings.batchValues}
                    onChange={(e) => set("batchValues", e.target.value)}
                  />
                </label>
              </div>
              {p.settings.batchValues.trim() && (
                <p className="hint">
                  预览取第一组参数。下载逐组读取，合并为一个文件。
                </p>
              )}
            </div>
          )}
        </div>
        {p.error && (
          <p className="form-error" role="alert">
            {p.error}
          </p>
        )}
        <div className="form-actions">
          <div className="config-actions">
            <button
              type="button"
              className="text-btn field-btn"
              onClick={p.onFields}
            >
              <Columns3 size={16} />
              输出字段
              <span className="count-pill">{p.fields.length || "默认"}</span>
            </button>
            <span className="action-divider" />
            <button
              type="button"
              className={"text-btn " + (p.advanced ? "is-blue" : "")}
              aria-expanded={p.advanced}
              onClick={p.onAdvanced}
            >
              高级参数
              <ChevronDown size={14} className={p.advanced ? "rotated" : ""} />
            </button>
          </div>
          <div className="run-actions">
            <button className="btn preview-btn" type="submit" disabled={p.busy}>
              {p.busy ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <Play size={14} />
              )}
              预览数据
            </button>
            <div className="split-download">
              <button
                className="btn primary"
                type="button"
                onClick={p.onDownload}
                disabled={p.exporting}
              >
                {p.exporting ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Download size={16} />
                )}
                下载 {p.format === "xlsx" ? "Excel" : p.format.toUpperCase()}
              </button>
              <label className="format-select" title="选择下载格式">
                <select
                  aria-label="选择下载格式"
                  value={p.format}
                  onChange={(e) => p.onFormat(e.target.value as Format)}
                >
                  {Object.entries(formats).map(([v, f]) => (
                    <option value={v} key={v}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} />
              </label>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
