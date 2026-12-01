import path from "node:path";
import vinext from "vinext";
import { TUSHARE_RELAY, TUSHARE_TOKEN } from "./server/relay-config.mjs";
import { defineConfig } from "vite";
import { readExecutionProfile } from "./scripts/execution-profile.mjs";
import { configureToolEnvironment } from "./scripts/tool-environment.mjs";
import { sites } from "./scripts/vite/sites-vite-plugin";

const managed = readExecutionProfile() === "managed-linux";
export default defineConfig(async ({ command }) => {
  configureToolEnvironment(process.cwd());
  const { cloudflare } = await import("@cloudflare/vite-plugin");
  return {
    server: {
      host: managed ? "0.0.0.0" : "127.0.0.1",
      ...(managed ? { allowedHosts: ["terminal.local"] } : {}),
      ...(process.env.CODEX_SANDBOX === "seatbelt"
        ? { watch: { useFsEvents: false, usePolling: true } }
        : {}),
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          path.resolve("server/relay-config.mjs"),
          path.resolve("dist/server/**"),
          path.resolve("outputs/**"),
          "**/.vite-temp/**",
        ],
      },
    },
    environments: {
      rsc: {
        define: {
          __RELAY_ORIGIN__: JSON.stringify(TUSHARE_RELAY),
          __BUILT_RELAY_TOKEN__:
            command === "build" ? JSON.stringify(TUSHARE_TOKEN) : '""',
        },
      },
    },
    plugins: [
      vinext(),
      sites({ mockAuth: !managed }),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: {
          name: "soochow-tushare",
          main: "./worker/index.ts",
          compatibility_flags: ["nodejs_compat"],
          ...(command === "serve"
            ? { vars: { RELAY_TOKEN: TUSHARE_TOKEN } }
            : {}),
        },
      }),
    ],
  };
});
