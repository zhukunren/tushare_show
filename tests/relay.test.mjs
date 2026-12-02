import test from "node:test";
import assert from "node:assert/strict";
import { handleQuery as relay } from "../server/query.mjs";

const TUSHARE_RELAY = "http://upstream.test";
const TUSHARE_TOKEN = "test-token";

const handleQuery = (req, upstream) =>
  relay(req, { origin: TUSHARE_RELAY, token: TUSHARE_TOKEN }, upstream);

const request = (body, headers = {}) =>
  new Request("http://localhost/api/query", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const ok = (data) => Response.json({ code: 0, data });
const read = (payload, data) =>
  handleQuery(request(payload), async () => ok(data));

test("每次请求独立中转，并按照用户字段顺序投影上游多余列", async () => {
  const q = {
    api: "daily",
    params: { ts_code: "000001.SZ" },
    fields: ["trade_date", "close"],
    limit: 1,
    offset: 5,
  };
  let calls = 0;
  async function upstream(url, options) {
    calls++;
    assert.equal(url, TUSHARE_RELAY + "/daily");
    assert.equal(options.redirect, "manual");
    assert.equal(options.cache, "no-store");
    const payload = JSON.parse(options.body);
    assert.ok(payload.token === TUSHARE_TOKEN);
    assert.deepEqual(payload.params, {
      ts_code: "000001.SZ",
      limit: 1,
      offset: 5,
    });
    return ok({
      fields: ["ts_code", "close", "trade_date"],
      items: [["SAMPLE", calls, "20000101"]],
      offset: 5,
      has_more: true,
      next_offset: 6,
    });
  }
  for (const count of [1, 2]) {
    const r = await handleQuery(request(q), upstream);
    assert.match(r.headers.get("Cache-Control"), /no-store/);
    assert.deepEqual(await r.json(), {
      fields: ["trade_date", "close"],
      rows: [["20000101", count]],
      nextOffset: 6,
    });
  }
  assert.equal(calls, 2);
});

test("无分页标志的短页继续读取，空页或明确结束时终止", async () => {
  const q = { api: "index_daily", offset: 2, limit: 10 };
  const page = { fields: ["a"], items: [[11], [12]] };
  assert.equal((await (await read(q, page)).json()).nextOffset, 4);
  assert.equal(
    (await (await read(q, { ...page, items: [] })).json()).nextOffset,
    null,
  );
  assert.equal(
    (await (await read(q, { ...page, has_more: false })).json()).nextOffset,
    null,
  );
});

test("上游超过每页行数时保留下一条正确偏移", async () => {
  const r = await read(
    { api: "daily", limit: 2, offset: 3 },
    { fields: ["a"], items: [[3], [4], [5]], has_more: false },
  );
  assert.deepEqual(await r.json(), {
    fields: ["a"],
    rows: [[3], [4]],
    nextOffset: 5,
  });
});

test("缺失列、错位记录和不连续游标均返回错误", async () => {
  for (const [q, d, status] of [
    [{ api: "daily", fields: ["x"] }, { fields: ["y"], items: [[1]] }, 422],
    [{ api: "daily" }, { fields: ["x"], items: [[1, 2]] }, 502],
    [
      { api: "daily", offset: 5 },
      { fields: ["x"], items: [[1]], offset: 0 },
      422,
    ],
    [
      { api: "daily" },
      { fields: ["x"], items: [[1]], has_more: true, next_offset: 8 },
      422,
    ],
  ])
    assert.equal((await read(q, d)).status, status);
});

test("支持以数字开头的输出字段", async () => {
  const r = await read(
    { api: "shibor", fields: ["1w"] },
    { fields: ["date", "1w"], items: [["20000101", 0.2]], has_more: false },
  );
  assert.deepEqual((await r.json()).rows, [[0.2]]);
});

test("阻止写入、非固定地址和保留参数，不向上游发送请求", async () => {
  let calls = 0;
  for (const q of [
    { api: "p_save" },
    { api: "p_delete" },
    { api: "https://example.com" },
    { api: "daily", params: { token: "other" } },
    { api: "daily", offset: -1 },
  ]) {
    const r = await handleQuery(request(q), async () => {
      calls++;
      return ok({});
    });
    assert.ok(r.status >= 400);
    assert.match(r.headers.get("Cache-Control"), /no-store/);
  }
  assert.equal(calls, 0);
});

test("保留限频与权限提示，清理上游可能回显的凭据", async () => {
  const r = await handleQuery(request({ api: "daily" }), async () =>
    Response.json({ code: 2002, msg: "权限不足 " + TUSHARE_TOKEN }),
  );
  assert.equal(r.status, 403);
  const message = (await r.json()).error;
  assert.match(message, /权限不足/);
  assert.ok(!message.includes(TUSHARE_TOKEN));
  const limited = await handleQuery(request({ api: "daily" }), async () =>
    Response.json(
      { code: -1, msg: "每分钟访问次数受限" },
      { headers: { "Retry-After": "3" } },
    ),
  );
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "3");
});

test("不跟随重定向，跨站提交或超长请求不进入下载流程", async () => {
  assert.equal(
    (
      await handleQuery(
        request({ api: "daily" }),
        async () =>
          new Response(null, {
            status: 302,
            headers: { Location: "https://example.com" },
          }),
      )
    ).status,
    502,
  );
  assert.equal(
    (
      await handleQuery(
        request({ api: "daily" }, { "Sec-Fetch-Site": "cross-site" }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await handleQuery(
        request({ api: "daily", params: { query: "a".repeat(66000) } }),
      )
    ).status,
    413,
  );
});
