import { useState } from "react";
import { Dialog } from "./Navigation";
import { titleOf, type Endpoint } from "./model";

export function EndpointDocs({
  ep,
  onClose,
}: {
  ep: Endpoint;
  onClose: () => void;
}) {
  const [section, setSection] = useState(
    ep.inputs.length ? "inputs" : "fields",
  );
  const input = section === "inputs";
  return (
    <Dialog wide title={titleOf(ep) + " · 接口文档"} onClose={onClose}>
      <div className="dialog-content endpoint-docs">
        <div className="field-top">
          <code className="tag">{ep.api}</code>
          {ep.limit && (
            <span>单次参考上限 {ep.limit.toLocaleString("zh-CN")} 行</span>
          )}
        </div>
        <div
          className="view-switch doc-switch"
          role="group"
          aria-label="文档内容"
        >
          <button aria-pressed={input} onClick={() => setSection("inputs")}>
            输入参数（{ep.inputs.length}）
          </button>
          <button aria-pressed={!input} onClick={() => setSection("fields")}>
            输出字段（{ep.fields.length}）
          </button>
        </div>
        {input && !ep.inputs.length ? (
          <p>此接口可按默认条件查询。</p>
        ) : (
          <table
            className="schema-table"
            aria-label={input ? "输入参数说明" : "输出字段说明"}
          >
            <thead>
              <tr>
                <th scope="col">标识</th>
                <th scope="col">说明</th>
                <th scope="col">{input ? "输入要求" : "返回方式"}</th>
              </tr>
            </thead>
            <tbody>
              {input
                ? ep.inputs.map((i) => (
                    <tr key={i.key}>
                      <td>
                        <code>{i.key}</code>
                      </td>
                      <td>
                        {i.label}
                        {i.hint && i.hint !== i.label && (
                          <small>{i.hint}</small>
                        )}
                        {i.options?.length ? (
                          <small>
                            {i.options
                              .map((o) =>
                                o.label === o.value
                                  ? o.value
                                  : o.value + "（" + o.label + "）",
                              )
                              .join("、")}
                          </small>
                        ) : null}
                      </td>
                      <td>
                        {i.required ? "必填" : "选填"}
                        {i.type && <small>{i.type}</small>}
                      </td>
                    </tr>
                  ))
                : ep.fields.map((f) => (
                    <tr key={f.key}>
                      <td>
                        <code>{f.key}</code>
                      </td>
                      <td>{f.label}</td>
                      <td>
                        {f.default === true
                          ? "默认"
                          : f.default === false
                            ? "按需选择"
                            : "—"}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        )}
      </div>
    </Dialog>
  );
}
