import { handleQuery } from "../../../server/query.mjs";
import { TUSHARE_RELAY, TUSHARE_TOKEN } from "../../../server/relay-config.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleQuery(request, { origin: TUSHARE_RELAY, token: TUSHARE_TOKEN });
}
