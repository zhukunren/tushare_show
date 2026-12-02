import { handleDownload } from "../../../server/download.mjs";
import { TUSHARE_RELAY, TUSHARE_TOKEN } from "../../../server/relay-config.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function download(request: Request) {
  return handleDownload(request, {
    origin: TUSHARE_RELAY,
    token: TUSHARE_TOKEN,
  });
}

export { download as GET, download as HEAD, download as POST };
