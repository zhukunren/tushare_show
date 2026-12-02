"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  CircleAlert,
  FileCheck2,
  LoaderCircle,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  buildPlan,
  customEndpoint,
  daily,
  defaultFields,
  formDefaults,
  messageOf,
  readLocal,
  saveLocal,
  settingsFor,
  titleOf,
  variants,
  type Endpoint,
  type Format,
  type HistoryItem,
  type Query,
  type Settings,
  type View,
} from "./model";
import {
  Banner,
  CustomDialog,
  Directory,
  FieldPicker,
  Guide,
  Header,
  HistoryView,
  SideNav,
} from "./Navigation";
import { Preview, type Result } from "./Preview";
import { QueryPanel } from "./QueryPanel";
import { EndpointDocs } from "./EndpointDocs";
import { exportData, queryPage, RelayError, type Progress } from "./transfer";

type Modal = "fields" | "help" | "custom" | "docs" | null;
type Notice = { ok: boolean; message: string };
type Permission = Record<string, "ok" | "denied">;

function currentView(): View {
  const hash = location.hash.slice(1);
  return hash === "catalog" || hash === "history" ? hash : "work";
}
export default function Workbench() {
  const [db, setDb] = useState<Endpoint[]>([daily]),
    [catalogError, setCatalogError] = useState(false),
    [catalogReady, setCatalogReady] = useState(false);
  const [api, setApi] = useState("daily"),
    [form, setForm] = useState(formDefaults("daily")),
    [extra, setExtra] = useState("");
  const [fields, setFields] = useState<string[]>(defaultFields),
    [settings, setSettings] = useState<Settings>(settingsFor(daily));
  const [format, setFormat] = useState<Format>("csv"),
    [advanced, setAdvanced] = useState(false),
    [formError, setFormError] = useState("");
  const [view, setView] = useState<View>("work"),
    [modal, setModal] = useState<Modal>(null),
    [category, setCategory] = useState("全部"),
    [focusSearch, setFocusSearch] = useState(0);
  const [fav, setFav] = useState<string[]>([]),
    [history, setHistory] = useState<HistoryItem[]>([]),
    [permission, setPermission] = useState<Permission>({});
  const [connection, setConnection] = useState<"pending" | "yes" | "no">(
    "pending",
  );
  const [result, setResult] = useState<Result | null>(null),
    [previewError, setPreviewError] = useState(""),
    [loading, setLoading] = useState(false),
    [dirty, setDirty] = useState(false),
    [size, setSize] = useState(10);
  const [progress, setProgress] = useState<Progress | null>(null),
    [notice, setNotice] = useState<Notice | null>(null);
  const previewController = useRef<AbortController | null>(null),
    downloadController = useRef<AbortController | null>(null);
  const ep = db.find((x) => x.api === api) || customEndpoint(api);
  const rememberAccess = useCallback((api: string, ok: boolean) => {
    setPermission((p) => ({ ...p, [api]: ok ? "ok" : "denied" }));
    setConnection("yes");
  }, []);
  const runQuery = useCallback(
    async (
      q: Query,
      offset: number,
      limit: number,
      trail: number[],
      previous?: Result,
    ) => {
      previewController.current?.abort();
      const ctl = new AbortController();
      previewController.current = ctl;
      setLoading(true);
      setPreviewError("");
      setDirty(false);
      const start = performance.now();
      try {
        const page = await queryPage(q, offset, limit, ctl.signal);
        if (ctl.signal.aborted) return;
        rememberAccess(q.api, true);
        if (previous && !page.rows.length && offset > previous.offset) {
          setResult({
            ...previous,
            page: { ...previous.page, nextOffset: null },
          });
          return;
        }
        if (
          previous &&
          page.rows.length &&
          offset > previous.offset &&
          JSON.stringify(page.rows) === JSON.stringify(previous.page.rows)
        ) {
          let repeated = true;
          if (q.fields.length) {
            const full = { ...q, fields: [] };
            const earlier = await queryPage(
              full,
              previous.offset,
              limit,
              ctl.signal,
            );
            const later = await queryPage(full, offset, limit, ctl.signal);
            repeated =
              JSON.stringify(earlier.rows) === JSON.stringify(later.rows);
          }
          if (repeated) {
            setResult({
              ...previous,
              page: { ...previous.page, nextOffset: null },
            });
            setNotice({
              ok: false,
              message: "上游重复返回了上一页。请缩小区间或按单页提取。",
            });
            return;
          }
        }
        if (!ctl.signal.aborted)
          setResult({
            query: q,
            offset,
            limit,
            page,
            trail,
            elapsed: performance.now() - start,
          });
      } catch (e) {
        if (!ctl.signal.aborted) {
          setPreviewError(messageOf(e));
          setResult(null);
          if (e instanceof RelayError && e.status === 403)
            rememberAccess(q.api, false);
          else
            setConnection(
              e instanceof RelayError && [422, 429].includes(e.status)
                ? "yes"
                : "no",
            );
        }
      } finally {
        if (previewController.current === ctl) {
          setLoading(false);
          previewController.current = null;
        }
      }
    },
    [rememberAccess],
  );

  useEffect(() => {
    const ctl = new AbortController();
    fetch("/catalog.json", { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((catalog) => {
        if (!Array.isArray(catalog) || !catalog.length) throw Error();
        setDb(catalog);
        setCatalogReady(true);
      })
      .catch(() => {
        if (!ctl.signal.aborted) setCatalogError(true);
      });
    setFav(
      readLocal<string[]>("favorites", []).filter((s) => typeof s === "string"),
    );
    setHistory(
      readLocal<HistoryItem[]>("history", [])
        .filter((i) => i && i.id && i.settings && i.fields && i.form)
        .slice(0, 40),
    );
    setView(currentView());
    if (currentView() === "work")
      void runQuery(
        { api: "daily", params: formDefaults("daily"), fields: defaultFields },
        0,
        10,
        [],
      );
    const onHash = () => setView(currentView());
    window.addEventListener("hashchange", onHash);
    return () => {
      ctl.abort();
      previewController.current?.abort();
      downloadController.current?.abort();
      window.removeEventListener("hashchange", onHash);
    };
  }, [runQuery]);
  function navigate(v: View) {
    setView(v);
    if (currentView() !== v)
      window.history.pushState(
        null,
        "",
        v === "work" ? location.pathname + location.search : "#" + v,
      );
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function directory(cat = "全部") {
    setCategory(cat);
    setFocusSearch((n) => n + 1);
    navigate("catalog");
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setModal(null);
        directory();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  function star(name: string) {
    setFav((prev) => {
      const next = prev.includes(name)
        ? prev.filter((x) => x !== name)
        : [...prev, name];
      saveLocal("favorites", next);
      return next;
    });
  }
  function selectEndpoint(selected: Endpoint, item?: HistoryItem) {
    setModal(null);
    navigate("work");
    if (selected.api === api && !item) return;
    previewController.current?.abort();
    previewController.current = null;
    setLoading(false);
    setResult(null);
    setPreviewError("");
    setDirty(false);
    setFormError("");
    setApi(selected.api);
    const values = item?.form ?? formDefaults(selected.api);
    const selectedFields =
      item?.fields ?? (selected.api === "daily" ? defaultFields : []);
    setForm(values);
    setExtra(item?.extra ?? "");
    setFields(selectedFields);
    setSettings({ ...settingsFor(selected), ...item?.settings });
    setAdvanced(!!selected.custom || !!item);
    if (item) setFormat(item.format);
    if (!item && Object.keys(values).length)
      void runQuery(
        { api: selected.api, params: values, fields: selectedFields },
        0,
        size,
        [],
      );
  }
  function changed() {
    setFormError("");
    setDirty(true);
  }
  function preview(n = size) {
    try {
      const plan = buildPlan(ep, form, extra, fields, settings);
      setFormError("");
      void runQuery(variants(plan)[0], plan.offset, n, []);
    } catch (e) {
      setFormError(messageOf(e));
    }
  }
  function move(dir: -1 | 1) {
    if (!result || dirty) return;
    const offset = dir === 1 ? result.page.nextOffset : result.trail.at(-1);
    if (offset == null) return;
    void runQuery(
      result.query,
      offset,
      result.limit,
      dir === 1 ? [...result.trail, result.offset] : result.trail.slice(0, -1),
      result,
    );
  }
  async function download() {
    if (downloadController.current) return;
    let plan;
    try {
      plan = buildPlan(ep, form, extra, fields, settings);
      setFormError("");
    } catch (e) {
      setFormError(messageOf(e));
      return;
    }
    const ctl = new AbortController();
    downloadController.current = ctl;
    setNotice(null);
    setProgress({
      rows: 0,
      pages: 0,
      part: 1,
      total: Math.max(1, plan.values.length),
      note: "准备下载",
    });
    try {
      const finished = await exportData(
        plan,
        ep,
        format,
        ctl.signal,
        setProgress,
      );
      rememberAccess(ep.api, true);
      const item: HistoryItem = {
        id:
          Date.now().toString(36) +
          "-" +
          Math.random().toString(36).slice(2, 8),
        api: ep.api,
        title: titleOf(ep),
        time: new Date().toISOString(),
        format,
        form: { ...form },
        extra,
        fields: [...fields],
        settings: { ...settings },
        ...finished,
      };
      setHistory((prev) => {
        const next = [item, ...prev].slice(0, 40);
        saveLocal("history", next);
        return next;
      });
      setNotice({
        ok: true,
        message:
          "已导出 " +
          finished.rows.toLocaleString("zh-CN") +
          " 行 · " +
          finished.filename,
      });
    } catch (e) {
      if (
        ctl.signal.aborted ||
        (e instanceof DOMException && e.name === "AbortError")
      )
        setNotice({ ok: true, message: "已取消下载。" });
      else {
        if (e instanceof RelayError && e.status === 403)
          rememberAccess(ep.api, false);
        setNotice({ ok: false, message: messageOf(e) });
      }
    } finally {
      downloadController.current = null;
      setProgress(null);
    }
  }
  return (
    <>
      <Header
        view={view}
        onView={(v) => (v === "catalog" ? directory() : navigate(v))}
        onHelp={() => setModal("help")}
        connection={connection}
      />
      <Banner view={view} />
      {catalogError && (
        <div className="wrap catalog-err" role="alert">
          接口目录暂未载入。
          <button className="text-btn" onClick={() => location.reload()}>
            重新载入
          </button>
        </div>
      )}
      {view === "work" && (
        <main className="wrap workspace content-area">
          <SideNav
            db={db}
            ep={ep}
            fav={fav}
            onPick={selectEndpoint}
            onDirectory={directory}
          />
          <div className="work-main">
            <button className="btn mobile-catalog" onClick={() => directory()}>
              <Search size={16} />
              选择或搜索数据接口
              <ChevronRight size={15} />
            </button>
            <QueryPanel
              ep={ep}
              form={form}
              extra={extra}
              fields={fields}
              settings={settings}
              format={format}
              advanced={advanced}
              fav={fav.includes(api)}
              busy={loading}
              exporting={!!progress}
              error={formError}
              onForm={(k, v) => {
                setForm((prev) => ({ ...prev, [k]: v }));
                changed();
              }}
              onExtra={(s) => {
                setExtra(s);
                changed();
              }}
              onSettings={(s) => {
                setSettings(s);
                changed();
              }}
              onFormat={setFormat}
              onFavorite={() => star(api)}
              onDocs={() => setModal("docs")}
              onFields={() => setModal("fields")}
              onAdvanced={() => setAdvanced((s) => !s)}
              onPreview={() => preview()}
              onDownload={download}
            />
            <Preview
              ep={ep}
              result={result}
              dirty={dirty}
              loading={loading}
              error={previewError}
              size={size}
              onRun={() => preview()}
              onMove={move}
              onSize={(n) => {
                setSize(n);
                preview(n);
              }}
            />
            <div className="relay-note">
              <ShieldCheck size={16} />
              数据经中转服务实时提取，下载文件在本地生成。
            </div>
          </div>
        </main>
      )}
      {view === "catalog" && (
        <Directory
          db={db}
          category={category}
          onCategory={setCategory}
          fav={fav}
          onStar={star}
          onPick={selectEndpoint}
          onCustom={() => setModal("custom")}
          focusSearch={focusSearch}
          permission={permission}
        />
      )}
      {view === "history" && (
        <HistoryView
          items={history}
          onRestore={(i) =>
            selectEndpoint(
              db.find((e) => e.api === i.api) || customEndpoint(i.api),
              i,
            )
          }
          onClear={() => {
            setHistory([]);
            saveLocal("history", []);
          }}
        />
      )}
      <footer className="footer">
        <div className="wrap">
          <span>
            东吴证券 <i /> 金融数据下载台
          </span>
          {catalogReady && <span>{db.length} 个数据接口</span>}
        </div>
      </footer>
      {modal === "help" && (
        <Guide
          onClose={() => setModal(null)}
          onDirectory={() => {
            setModal(null);
            directory();
          }}
        />
      )}
      {modal === "docs" && (
        <EndpointDocs ep={ep} onClose={() => setModal(null)} />
      )}
      {modal === "custom" && (
        <CustomDialog
          onClose={() => setModal(null)}
          onChoose={(s) =>
            selectEndpoint(db.find((e) => e.api === s) || customEndpoint(s))
          }
        />
      )}
      {modal === "fields" && (
        <FieldPicker
          ep={ep}
          value={fields}
          onClose={() => setModal(null)}
          onSave={(f) => {
            setFields(f);
            changed();
            setModal(null);
          }}
        />
      )}
      {progress ? (
        <div className="toast transfer-toast" role="status">
          <LoaderCircle size={20} className="spin" />
          <div>
            <strong>{progress.note}</strong>
            <small>
              {progress.rows.toLocaleString("zh-CN")} 行 · {progress.pages} 页
              {progress.total > 1
                ? " · 第 " + progress.part + "/" + progress.total + " 组"
                : ""}
            </small>
          </div>
          <button
            className="text-btn"
            onClick={() => downloadController.current?.abort()}
          >
            取消
          </button>
        </div>
      ) : (
        notice && (
          <div
            className={"toast " + (notice.ok ? "success" : "failure")}
            role={notice.ok ? "status" : "alert"}
          >
            {notice.ok ? <FileCheck2 size={20} /> : <CircleAlert size={20} />}
            <span>{notice.message}</span>
            <button
              className="icon-btn"
              aria-label="关闭通知"
              onClick={() => setNotice(null)}
            >
              <X size={16} />
            </button>
          </div>
        )
      )}
    </>
  );
}
