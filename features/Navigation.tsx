import { useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  ChartCandlestick,
  ChartSpline,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Database,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe2,
  History,
  Landmark,
  Layers3,
  LayoutGrid,
  Library,
  ListFilter,
  PanelLeft,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  customEndpoint,
  daily,
  formats,
  labelOf,
  popular,
  titleOf,
  type Endpoint,
  type HistoryItem,
  type View,
} from "./model";

const shortcutIcons: Record<string, LucideIcon> = {
  daily: ChartCandlestick,
  daily_basic: Activity,
  stock_basic: Building2,
  index_daily: ChartSpline,
  income: FileText,
};
const categoryIcons: Record<string, LucideIcon> = {
  股票数据: ChartCandlestick,
  指数专题: ChartSpline,
  ETF专题: Layers3,
  公募基金: Library,
  期货数据: BarChart3,
  债券专题: FileSpreadsheet,
  宏观经济: Landmark,
};
export function categoryIcon(category: string) {
  return categoryIcons[category] || Globe2;
}
export function categoriesOf(db: Endpoint[]) {
  const preferred = [
    "股票数据",
    "指数专题",
    "ETF专题",
    "公募基金",
    "期货数据",
    "债券专题",
    "港股数据",
    "美股数据",
    "宏观经济",
  ];
  return [...new Set([...preferred, ...db.map((e) => e.category)])].filter(
    (c) => db.some((e) => e.category === c),
  );
}
export function Header({
  view,
  onView,
  onHelp,
  connection,
}: {
  view: View;
  onView: (v: View) => void;
  onHelp: () => void;
  connection: "yes" | "no" | "pending";
}) {
  return (
    <header className="masthead">
      <div className="wrap mast-inner">
        <button
          className="brand"
          aria-label="东吴证券下载工作台首页"
          onClick={() => onView("work")}
        >
          <img
            src="/soochow-logo.png"
            width="160"
            height="35"
            alt="东吴证券 SOOCHOW SECURITIES"
          />
        </button>
        <nav className="topnav" aria-label="站内导航">
          {(
            [
              ["work", "下载工作台"],
              ["catalog", "接口目录"],
              ["history", "下载记录"],
            ] as const
          ).map(([id, title]) => (
            <button
              key={id}
              className={view === id ? "active" : ""}
              aria-current={view === id ? "page" : undefined}
              onClick={() => onView(id)}
            >
              {title}
            </button>
          ))}
        </nav>
        <div className="header-end">
          <span className={"connection " + connection} role="status">
            <i />
            {connection === "yes"
              ? "中转已连接"
              : connection === "no"
                ? "中转待重试"
                : "连接待测"}
          </span>
          <button className="help-button" onClick={onHelp}>
            <BookOpen size={17} />
            <span>使用指南</span>
          </button>
        </div>
      </div>
    </header>
  );
}
export function Banner({ view }: { view: View }) {
  const texts = {
    work: [
      "金融数据下载台",
      "选择数据接口，按证券、日期与字段提取研究所需的数据。",
    ],
    catalog: ["接口目录", "按数据类别、中文名称或接口标识查找数据。"],
    history: ["下载记录", "在本浏览器查看已完成的导出，复用历史查询条件。"],
  };
  return (
    <section className="banner">
      <div className="banner-photo" aria-hidden="true" />
      <div className="banner-shade" aria-hidden="true" />
      <div className="wrap banner-inner">
        <h1>{texts[view][0]}</h1>
        <p>{texts[view][1]}</p>
      </div>
    </section>
  );
}
export function SideNav({
  db,
  ep,
  fav,
  onPick,
  onDirectory,
}: {
  db: Endpoint[];
  ep: Endpoint;
  fav: string[];
  onPick: (e: Endpoint) => void;
  onDirectory: (cat?: string) => void;
}) {
  const cats = categoriesOf(db);
  return (
    <aside className="panel sidenav" aria-label="接口导航">
      <h2>
        <PanelLeft size={19} />
        接口导航
      </h2>
      <button className="side-search" onClick={() => onDirectory()}>
        <Search size={16} />
        <span>搜索数据接口</span>
        <kbd>⌘/Ctrl K</kbd>
      </button>
      <div className="side-label">常用接口</div>
      <div className="shortcut-list">
        {popular.map((api) => {
          const e =
            db.find((x) => x.api === api) || (api === "daily" ? daily : null);
          if (!e) return null;
          const Icon = shortcutIcons[api];
          return (
            <button
              key={api}
              onClick={() => onPick(e)}
              className={"shortcut " + (ep.api === api ? "chosen" : "")}
              aria-current={ep.api === api ? "true" : undefined}
            >
              <span className="shortcut-icon">
                <Icon size={19} />
              </span>
              <span>
                {titleOf(e)}
                <code>{api}</code>
              </span>
            </button>
          );
        })}
      </div>
      <button className="side-favorites" onClick={() => onDirectory("收藏")}>
        <Star size={16} />
        我的收藏<span>{fav.length}</span>
      </button>
      <div className="side-label cat-label">数据分类</div>
      <div className="cat-items">
        {cats.map((c) => {
          const Icon = categoryIcon(c);
          return (
            <button onClick={() => onDirectory(c)} key={c}>
              <Icon size={16} />
              <span>{c}</span>
              <em>{db.filter((e) => e.category === c).length}</em>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
export function Dialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      className={"dialog " + (wide ? "wide" : "")}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const bounds = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < bounds.left ||
          e.clientX > bounds.right ||
          e.clientY < bounds.top ||
          e.clientY > bounds.bottom
        )
          onClose();
      }}
      aria-label={title}
    >
      <div className="dialog-head">
        <h2>{title}</h2>
        <button className="icon-btn" aria-label="关闭弹窗" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Guide({
  onClose,
  onDirectory,
}: {
  onClose: () => void;
  onDirectory: () => void;
}) {
  return (
    <Dialog title="使用指南" onClose={onClose}>
      <div className="guide-body">
        <section>
          <Search />
          <div>
            <h3>选择数据接口</h3>
            <p>
              按中文名称、接口标识或数据类别搜索。星标可将常用接口加入本浏览器的收藏。打开接口文档可查看参数、可选值和输出字段。
            </p>
          </div>
        </section>
        <section>
          <ListFilter />
          <div>
            <h3>设置条件与输出字段</h3>
            <p>
              输入证券代码和日期后可先预览一页。附加 JSON
              支持接口专用参数，同名值优先于表单。批量提取可对同一参数逐值查询，例如多只股票的
              ts_code。
            </p>
          </div>
        </section>
        <section>
          <FileSpreadsheet />
          <div>
            <h3>下载到本地</h3>
            <p>
              下载按页读取全部匹配结果。CSV 支持 Excel 中文显示，XLSX
              保留数值和文本类型，JSON 与 JSON Lines
              使用原始字段名。大文件可在支持的浏览器中开启直接写入。
            </p>
          </div>
        </section>
        <section>
          <ShieldCheck />
          <div>
            <h3>数据与权限</h3>
            <p>
              每次预览和下载都实时请求中转服务。主机仅转发当次数据。文件在浏览器生成。接口权限、频次与可用历史由上游决定，下载记录仅在本浏览器保存查询配置。
            </p>
          </div>
        </section>
        <section>
          <Code2 />
          <div>
            <h3>在 Agent 中下载</h3>
            <p>安装 Skill 后，可直接用自然语言指定证券、日期和文件格式。</p>
            <a
              className="text-link"
              href="/agent/soochow-data-download.zip"
              download
            >
              下载 Agent Skill
            </a>
          </div>
        </section>
        <button type="button" className="text-link" onClick={onDirectory}>
          <LayoutGrid size={15} /> 浏览接口目录
        </button>
      </div>
    </Dialog>
  );
}
export function FieldPicker({
  ep,
  value,
  onSave,
  onClose,
}: {
  ep: Endpoint;
  value: string[];
  onSave: (f: string[]) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(
    value.filter((k) => ep.fields.some((f) => f.key === k)),
  );
  const [manual, setManual] = useState(
    value.filter((k) => !ep.fields.some((f) => f.key === k)).join(", "),
  );
  const [auto, setAuto] = useState(!value.length);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const visible = ep.fields.filter((f) =>
    (f.key + " " + f.label + " " + labelOf(f.key))
      .toLowerCase()
      .includes(search.toLowerCase().trim()),
  );
  function save() {
    const fields = [
      ...new Set([...selected, ...manual.split(/[\s,，]+/).filter(Boolean)]),
    ];
    if (!auto && (!fields.length || fields.some((x) => !/^\w+$/.test(x)))) {
      setError("请选择字段或填写有效的字段名。");
      return;
    }
    onSave(auto ? [] : fields);
  }
  return (
    <Dialog title="选择输出字段" wide onClose={onClose}>
      <div className="dialog-content">
        <div className="field-top">
          <code className="tag">{ep.api}</code>
          <span>
            {ep.fields.length
              ? ep.fields.length + " 个已收录字段"
              : "输入上游支持的字段名"}
          </span>
        </div>
        <label className="check-line auto-fields">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />
          使用接口默认字段
        </label>
        {!!ep.fields.length && (
          <>
            <div className="field-filter">
              <div className="searchbox">
                <Search size={16} />
                <input
                  aria-label="搜索字段"
                  placeholder="搜索中文名称或字段名"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button
                className="text-btn"
                onClick={() => {
                  setAuto(false);
                  setSelected([
                    ...new Set([...selected, ...visible.map((f) => f.key)]),
                  ]);
                }}
              >
                全选{search ? "匹配项" : ""}
              </button>
              <button
                className="text-btn"
                onClick={() => {
                  setSelected([]);
                  setManual("");
                  setAuto(false);
                }}
              >
                清空
              </button>
            </div>
            <div className="field-choices">
              {visible.map((f) => (
                <label key={f.key}>
                  <input
                    type="checkbox"
                    checked={auto ? false : selected.includes(f.key)}
                    onChange={(e) => {
                      setAuto(false);
                      setSelected((prev) =>
                        e.target.checked
                          ? [...new Set([...prev, f.key])]
                          : prev.filter((k) => k !== f.key),
                      );
                    }}
                  />
                  <span>
                    {labelOf(f.key, ep.fields)}
                    <code>{f.key}</code>
                  </span>
                </label>
              ))}
              {!visible.length && <p className="muted">未找到匹配字段。</p>}
            </div>
          </>
        )}
        <label className="field">
          <span>其他字段名</span>
          <input
            className="mono"
            placeholder="多个字段以英文逗号分隔"
            value={manual}
            onChange={(e) => {
              setManual(e.target.value);
              setAuto(false);
            }}
          />
        </label>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
      </div>
      <div className="dialog-foot">
        <span>
          {auto
            ? "接口默认字段"
            : "已选 " +
              new Set([
                ...selected,
                ...manual.split(/[\s,，]+/).filter(Boolean),
              ]).size +
              " 个字段"}
        </span>
        <button className="btn primary" onClick={save}>
          <Check size={16} />
          应用字段
        </button>
      </div>
    </Dialog>
  );
}
export function Directory({
  db,
  category,
  onCategory,
  fav,
  onStar,
  onPick,
  onCustom,
  focusSearch,
  permission,
}: {
  db: Endpoint[];
  category: string;
  onCategory: (c: string) => void;
  fav: string[];
  onStar: (api: string) => void;
  onPick: (e: Endpoint) => void;
  onCustom: () => void;
  focusSearch: number;
  permission: Record<string, "ok" | "denied">;
}) {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusSearch) ref.current?.focus({ preventScroll: true });
  }, [focusSearch]);
  useEffect(() => {
    setPage(0);
  }, [category, search]);
  const term = search.trim().toLowerCase();
  const entries =
    category === "收藏"
      ? [
          ...db,
          ...fav
            .filter((api) => !db.some((e) => e.api === api))
            .map(customEndpoint),
        ]
      : db;
  const results = entries.filter(
    (e) =>
      (category === "全部" ||
        (category === "收藏"
          ? fav.includes(e.api)
          : e.category === category)) &&
      (
        titleOf(e) +
        " " +
        e.name +
        " " +
        e.api +
        " " +
        e.group +
        " " +
        e.category
      )
        .toLowerCase()
        .includes(term),
  );
  const pages = Math.max(1, Math.ceil(results.length / 18)),
    current = Math.min(page, pages - 1);
  return (
    <div className="catalog-layout wrap content-area">
      <aside className="panel directory-cats">
        <h2>
          <LayoutGrid size={18} />
          数据分类
        </h2>
        {["全部", "收藏", ...categoriesOf(db)].map((c) => (
          <button
            className={category === c ? "current" : ""}
            key={c}
            onClick={() => onCategory(c)}
          >
            {c === "收藏" ? (
              <Star size={16} />
            ) : c === "全部" ? (
              <Database size={16} />
            ) : (
              <FolderOpen size={16} />
            )}
            <span>
              {c === "收藏" ? "我的收藏" : c === "全部" ? "全部接口" : c}
            </span>
            <em>
              {c === "全部"
                ? db.length
                : c === "收藏"
                  ? fav.length
                  : db.filter((e) => e.category === c).length}
            </em>
          </button>
        ))}
      </aside>
      <section className="panel directory-main">
        <div className="directory-head">
          <div>
            <h2>
              {category === "全部"
                ? "全部接口"
                : category === "收藏"
                  ? "我的收藏"
                  : category}
            </h2>
            <span className="muted">{results.length} 个接口</span>
          </div>
          <button className="btn" onClick={onCustom}>
            <Code2 size={16} />
            自定义接口
          </button>
        </div>
        <div className="searchbox catalog-search">
          <Search size={18} />
          <input
            ref={ref}
            aria-label="搜索数据接口"
            placeholder="搜索接口名称、标识或分类，如 daily、分钟"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              className="icon-btn"
              aria-label="清除搜索"
              onClick={() => setSearch("")}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <div className="directory-list">
          {results.slice(current * 18, (current + 1) * 18).map((e) => (
            <div key={e.api} className="directory-row">
              <button className="directory-entry" onClick={() => onPick(e)}>
                <span>
                  <strong>{titleOf(e)}</strong>
                  <code>{e.api}</code>
                  {permission[e.api] && (
                    <small className={"access " + permission[e.api]}>
                      {permission[e.api] === "ok" ? "本次已验证" : "权限受限"}
                    </small>
                  )}
                </span>
                <em>
                  {e.category}
                  {e.group !== e.category && e.group ? " / " + e.group : ""}
                </em>
              </button>
              <button
                className={"icon-btn star " + (fav.includes(e.api) ? "on" : "")}
                aria-label={
                  (fav.includes(e.api) ? "取消收藏 " : "收藏 ") + e.api
                }
                aria-pressed={fav.includes(e.api)}
                onClick={() => onStar(e.api)}
              >
                <Star size={17} />
              </button>
            </div>
          ))}
        </div>
        {!results.length && (
          <div className="empty">
            <Search />
            <h3>
              {category === "收藏" && !term
                ? "还没有收藏的接口"
                : "未找到匹配接口"}
            </h3>
            <p>
              {category === "收藏" && !term
                ? "点按接口旁的星标，即可在此快速访问。"
                : "试试其他关键词，或通过自定义接口输入标识。"}
            </p>
          </div>
        )}
        <div className="pager">
          <span>共 {results.length} 个接口</span>
          <div>
            <button
              className="icon-btn"
              aria-label="上一页接口"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>
              {current + 1} / {pages}
            </span>
            <button
              className="icon-btn"
              aria-label="下一页接口"
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
export function CustomDialog({
  onClose,
  onChoose,
}: {
  onClose: () => void;
  onChoose: (api: string) => void;
}) {
  const [name, setName] = useState(""),
    [error, setError] = useState("");
  return (
    <Dialog title="自定义数据接口" onClose={onClose}>
      <form
        className="dialog-content"
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^[a-z][a-z0-9_]{0,63}$/i.test(name.trim())) {
            setError("请输入由字母、数字和下划线组成的接口标识。");
            return;
          }
          onChoose(name.trim());
        }}
      >
        <label className="field">
          <span>数据接口标识</span>
          <input
            autoFocus
            className="mono"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如 stk_mins"
          />
        </label>
        <p className="hint">
          可使用中转服务支持的只读接口，在查询区填写 JSON 参数与输出字段。
        </p>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <button className="btn primary" type="submit">
          打开接口
        </button>
      </form>
    </Dialog>
  );
}
export function HistoryView({
  items,
  onRestore,
  onClear,
}: {
  items: HistoryItem[];
  onRestore: (i: HistoryItem) => void;
  onClear: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <main className="wrap content-area">
      <section className="panel history-card">
        <div className="directory-head">
          <div>
            <h2>
              <History size={20} />
              已完成的下载
            </h2>
            <span className="muted">本浏览器最近 {items.length} 条</span>
          </div>
          {!!items.length && (
            <button className="btn" onClick={() => setConfirm(true)}>
              <Trash2 size={15} />
              清空记录
            </button>
          )}
        </div>
        {!items.length ? (
          <div className="empty history-empty">
            <FileSpreadsheet />
            <h3>暂无下载记录</h3>
            <p>完成一次导出后，可在这里查看行数、格式并复用查询条件。</p>
          </div>
        ) : (
          <div className="history-list">
            {items.map((item) => (
              <div className="history-row" key={item.id}>
                <span className="file-icon">
                  <FileSpreadsheet />
                </span>
                <div className="history-name">
                  <strong>{item.filename}</strong>
                  <small>
                    {item.title} · {item.rows.toLocaleString("zh-CN")} 行 ·{" "}
                    {formats[item.format].label}
                  </small>
                </div>
                <time dateTime={item.time}>
                  {new Date(item.time).toLocaleString("zh-CN", {
                    hour12: false,
                  })}
                </time>
                <button className="btn small" onClick={() => onRestore(item)}>
                  <RotateCcw size={14} />
                  复用条件
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
      {confirm && (
        <Dialog title="清空本地下载记录？" onClose={() => setConfirm(false)}>
          <div className="dialog-content">
            <p>将移除本浏览器保存的 {items.length} 条查询配置。</p>
            <div className="button-line">
              <button className="btn" onClick={() => setConfirm(false)}>
                取消
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  onClear();
                  setConfirm(false);
                }}
              >
                清空记录
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </main>
  );
}
