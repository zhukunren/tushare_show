import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { handleDownload } from "../server/download.mjs";

const config = { token: "test-token", origin: "http://upstream.test" };
const rows = [
  ["000001", 8.7],
  ["000002", 10],
  ["000003", 17],
];
const fields = ["id", "close"];
function reply(items, offset, more) {
  return Response.json({
    code: 0,
    data: {
      fields,
      items,
      offset,
      has_more: more,
      next_offset: more ? offset + items.length : null,
    },
  });
}
function upstream(_url, options) {
  const { params } = JSON.parse(options.body);
  const data = rows.slice(params.offset, params.offset + params.limit);
  return reply(data, params.offset, params.offset + data.length < rows.length);
}
function request(search) {
  return new Request("http://host.test/api/download?" + search);
}

test("CSV 直链合并多页，支持字段顺序、无缓存及附件下载", async () => {
  const r = await handleDownload(
    request("api=daily&format=csv&fields=close,id&page_size=2"),
    config,
    upstream,
  );
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Content-Disposition"), /^attachment;/);
  assert.match(r.headers.get("Cache-Control"), /no-store/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.subarray(0, 3).toString("hex"), "efbbbf");
  assert.equal(
    buf.toString().trim(),
    "close,id\r\n8.7,000001\r\n10,000002\r\n17,000003",
  );
});

test("GET 与 POST 的批量、偏移和全局导出上限一致", async () => {
  const options = {
    api: "daily",
    format: "json",
    params: {},
    fields: ["id"],
    batch_key: "ts_code",
    batch_values: ["A", "B"],
    offset: 1,
    max_rows: 3,
    page_size: 1,
  };
  const get = request(
    "api=daily&format=json&fields=id&batch_key=ts_code&batch_value=A&batch_value=B&offset=1&max_rows=3&page_size=1",
  );
  const post = new Request("http://host.test/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
  });
  for (const req of [get, post]) {
    const r = await handleDownload(req, config, upstream);
    assert.deepEqual(await r.json(), [
      { id: "000002" },
      { id: "000003" },
      { id: "000002" },
    ]);
  }
});

test("JSONL 和流式工作簿保留数据类型与代码前导零", async () => {
  const jsonl = await handleDownload(
    request("api=daily&format=jsonl&page_size=2"),
    config,
    upstream,
  );
  assert.equal(
    (await jsonl.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))[0].id,
    "000001",
  );
  const xlsx = await handleDownload(
    request("api=daily&format=xlsx&page_size=2"),
    config,
    upstream,
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
  const sheet = workbook.getWorksheet("查询结果");
  assert.equal(sheet.rowCount, 4);
  assert.equal(sheet.getCell("A2").value, "000001");
  assert.equal(sheet.getCell("B2").value, 8.7);
});

test("头部、无数据、参数和权限错误不会发出错误附件", async () => {
  let calls = 0;
  const none = () => {
    calls++;
    return reply([], 0, false);
  };
  const head = await handleDownload(
    new Request("http://host.test/api/download?api=daily", { method: "HEAD" }),
    config,
    none,
  );
  assert.equal(head.status, 200);
  assert.equal(calls, 0);
  for (const search of [
    "api=p_delete",
    "api=daily&page_size=0",
    "api=daily&format=bad",
    "api=daily&batch_value=A",
    "api=daily&params=null",
  ]) {
    const r = await handleDownload(request(search), config, none);
    assert.ok(r.status >= 400);
    assert.equal(r.headers.get("Content-Disposition"), null);
  }
  assert.equal(calls, 0);
  const empty = await handleDownload(request("api=daily"), config, none);
  assert.equal(empty.status, 404);
  const denied = await handleDownload(request("api=daily"), config, () =>
    Response.json({
      code: 2002,
      msg: "来自 TuShare 的权限说明 https://tushare.pro/ " + config.token,
    }),
  );
  assert.equal(denied.status, 403);
  assert.doesNotMatch(await denied.text(), /tushare|https?:|test-token/i);
});

test("中途分页失败时终止传输，避免完成有缺页的文件", async () => {
  const broken = (_url, opt) =>
    JSON.parse(opt.body).params.offset
      ? Response.json({ code: 2002, msg: "权限不足" })
      : reply(rows.slice(0, 1), 0, true);
  for (const format of ["csv", "xlsx"]) {
    const r = await handleDownload(
      request("api=daily&format=" + format + "&page_size=1"),
      config,
      broken,
    );
    assert.equal(r.status, 200);
    await assert.rejects(r.arrayBuffer());
  }
});

test("中途出现临时错误时仅重试失败页", async () => {
  const offsets = [];
  function transient(url, opts) {
    const offset = JSON.parse(opts.body).params.offset;
    offsets.push(offset);
    if (offset === 2 && offsets.length === 2)
      return Promise.resolve(new Response("Bad gateway", { status: 502 }));
    return upstream(url, opts);
  }
  const response = await handleDownload(
    request("api=daily&format=json&page_size=2"),
    config,
    transient,
  );
  assert.equal((await response.json()).length, 3);
  assert.deepEqual(offsets, [0, 2, 2]);
});
