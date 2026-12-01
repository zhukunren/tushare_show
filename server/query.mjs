const namePattern = /^[a-z][a-z0-9_]{0,63}$/i;
const fieldPattern = /^[a-zA-Z0-9_]+$/;
const reserved = new Set([
  "token",
  "api_name",
  "fields",
  "http_url",
  "url",
  "offset",
  "limit",
  "__proto__",
  "constructor",
  "prototype",
]);
const maxBody = 65536;
const noStore = {
  "Cache-Control": "private, no-store, max-age=0",
  "CDN-Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

class Problem extends Error {
  constructor(message, status = 400, code = null, retryAfter = null) {
    super(message);
    Object.assign(this, { status, code, retryAfter });
  }
}

function plain(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function readBoundedText(message, maxBytes, sizeError) {
  if (!message.body) return "";
  const reader = message.body.getReader();
  const decoder = new TextDecoder();
  let length = 0,
    text = "";
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new Problem(sizeError, 413);
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return text + decoder.decode();
}

async function readInput(request) {
  if (request.method !== "POST") throw new Problem("请以 POST 提交查询。", 405);
  if (!/^application\/json\b/i.test(request.headers.get("content-type") || ""))
    throw new Problem("请求需要使用 JSON 格式。", 415);
  if (request.headers.get("sec-fetch-site") === "cross-site")
    throw new Problem("请从本站提交查询。", 403);
  const input = await readBoundedText(
    request,
    maxBody,
    "查询参数超过 64 KiB，请缩小单次请求。",
  );
  try {
    return JSON.parse(input);
  } catch {
    throw new Problem("查询参数不是有效的 JSON。");
  }
}

function validate(input) {
  if (!plain(input)) throw new Problem("请提交查询对象。");
  const { api, params = {}, fields = [], limit = 1000, offset = 0 } = input;
  if (typeof api !== "string" || !namePattern.test(api))
    throw new Problem("请输入有效的 TuShare 接口标识。");
  if (
    /(?:^|_)(?:save|delete|update|insert|remove|create|upload|drop|set|admin|login|register|token)(?:_|$)/i.test(
      api,
    )
  ) {
    throw new Problem("下载台仅支持数据读取接口。", 403);
  }
  if (!plain(params)) throw new Problem("接口参数应为 JSON 对象。");
  for (const key of Object.keys(params)) {
    if (!fieldPattern.test(key) || reserved.has(key.toLowerCase()))
      throw new Problem("查询参数名无效或由中转服务管理：" + key);
  }
  if (
    !Array.isArray(fields) ||
    fields.some((f) => typeof f !== "string" || !fieldPattern.test(f))
  ) {
    throw new Problem("输出字段应为接口字段名列表。");
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 6000)
    throw new Problem("单页行数范围为 1–6000。");
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw new Problem("起始偏移必须为非负整数。");
  return { api, params, fields: [...new Set(fields)], limit, offset };
}

function upstreamProblem(token, message, rawCode, httpStatus, retryAfter) {
  const code =
    rawCode != null && Number.isFinite(Number(rawCode))
      ? Number(rawCode)
      : null;
  const msg = String(message || "上游未提供详细说明")
    .replaceAll(token, "[已隐藏]")
    .slice(0, 420);
  if (
    httpStatus === 429 ||
    /频次|频率|每分钟|每小时|每秒|rate limit|too many|限流|限频/i.test(msg)
  ) {
    return new Problem("中转服务限频：" + msg, 429, code, retryAfter || "60");
  }
  if (
    [401, 403].includes(httpStatus) ||
    Number(code) === 2002 ||
    /权限|积分|无权|授权|token|认证|到期|过期/i.test(msg)
  ) {
    return new Problem("接口访问受限：" + msg, 403, code);
  }
  if (
    /参数|日期格式|字段|必填|不存在|invalid param/i.test(msg) ||
    httpStatus === 400 ||
    httpStatus === 404
  ) {
    return new Problem("上游查询失败：" + msg, 422, code);
  }
  return new Problem("中转服务返回错误：" + msg, 502, code);
}

function pageFrom(data, query) {
  const { fields, offset, limit } = query;
  if (!data || !Array.isArray(data.items) || !Array.isArray(data.fields)) {
    throw new Problem("上游返回的数据不含有效的字段与记录。", 502);
  }
  const sourceFields = data.fields;
  if (
    sourceFields.some((f) => typeof f !== "string") ||
    data.items.some(
      (row) => !Array.isArray(row) || row.length !== sourceFields.length,
    )
  ) {
    throw new Problem("上游记录与字段结构不一致，无法导出。", 502);
  }
  if (
    data.items.length &&
    Number.isSafeInteger(data.offset) &&
    data.offset !== offset
  ) {
    throw new Problem(
      "上游未接受分页偏移，请缩小查询范围或使用单页下载。",
      422,
    );
  }
  const columns = fields.length ? fields : sourceFields;
  const indices = columns.map((field) => sourceFields.indexOf(field));
  const missing = columns.filter((_, i) => indices[i] < 0);
  if (data.items.length && missing.length)
    throw new Problem(
      "上游未返回所选字段：" + missing.join("、") + "。请调整输出字段。",
      422,
    );

  const items = data.items.slice(0, limit);
  const rows = fields.length
    ? items.map((row) => indices.map((i) => row[i]))
    : items;
  let nextOffset = null;
  // 没有分页标志的接口需继续读取，直到出现空页。部分接口会静默降低每页上限。
  if (rows.length && (data.items.length > limit || data.has_more !== false)) {
    nextOffset =
      data.items.length <= limit && Number.isSafeInteger(data.next_offset)
        ? data.next_offset
        : offset + rows.length;
    if (
      !Number.isSafeInteger(nextOffset) ||
      nextOffset !== offset + rows.length
    ) {
      throw new Problem(
        "上游分页位置不连续，已停止读取。请缩小范围后重试。",
        422,
      );
    }
  }
  return { fields: columns, rows, nextOffset };
}

export async function handleQuery(request, config, fetchUpstream = fetch) {
  let timeout;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  try {
    const query = validate(await readInput(request));
    if (request.signal.aborted) throw new Problem("查询已取消。", 499);
    request.signal.addEventListener("abort", cancel, { once: true });
    timeout = setTimeout(cancel, 45000);
    const upstream = await fetchUpstream(config.origin + "/" + query.api, {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        api_name: query.api,
        token: config.token,
        params: { ...query.params, limit: query.limit, offset: query.offset },
        fields: query.fields.join(","),
      }),
    });
    if (upstream.status >= 300 && upstream.status < 400)
      throw new Problem("指定的中转地址返回了重定向。", 502);
    const raw = await readBoundedText(
      upstream,
      24 * 1024 * 1024,
      "上游单页超过 24 MiB，请调低每页行数或缩减字段。",
    );
    let result;
    try {
      result = JSON.parse(raw);
    } catch {
      if (controller.signal.aborted)
        throw new Problem("等待中转服务超时。", 504);
      throw upstreamProblem(
        config.token,
        "HTTP " + upstream.status + "，响应不是有效的 JSON",
        null,
        upstream.status,
        upstream.headers.get("Retry-After"),
      );
    }
    if (
      !upstream.ok ||
      !result ||
      result.code == null ||
      Number(result.code) !== 0
    ) {
      throw upstreamProblem(
        config.token,
        result?.msg ?? result?.message,
        result?.code,
        upstream.status,
        upstream.headers.get("Retry-After"),
      );
    }
    return Response.json(pageFrom(result.data, query), { headers: noStore });
  } catch (err) {
    const failure =
      err instanceof Problem
        ? err
        : controller.signal.aborted
          ? new Problem("等待中转服务超时或请求已取消。", 504)
          : new Problem("无法连接 TuShare 中转服务，请稍后重试。", 502);
    const headers = { ...noStore };
    if (failure.retryAfter) headers["Retry-After"] = failure.retryAfter;
    return Response.json(
      { error: failure.message, code: failure.code },
      { status: failure.status, headers },
    );
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", cancel);
  }
}
