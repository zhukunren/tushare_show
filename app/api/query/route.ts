import { env } from "cloudflare:workers";
import { handleQuery } from "../../../server/query.mjs";

declare const __RELAY_ORIGIN__: string;
declare const __BUILT_RELAY_TOKEN__: string;

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  // 开发服务通过 Worker 绑定取值。部署时凭据仅编入服务端模块。
  const token =
    __BUILT_RELAY_TOKEN__ || (env as { RELAY_TOKEN: string }).RELAY_TOKEN;
  return handleQuery(request, { origin: __RELAY_ORIGIN__, token });
}
