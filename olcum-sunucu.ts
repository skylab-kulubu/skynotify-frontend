import { spawn } from "node:child_process";
import { E2E_CORE_PORT, E2E_PICTURE_ORIGIN, E2E_PORT, E2E_SERVER_ENV } from "./tests/e2e/fixtures/env";
const env = { ...process.env, ...E2E_SERVER_ENV };
spawn("node", ["tests/e2e/fixtures/fake-core.mjs", String(E2E_CORE_PORT), E2E_PICTURE_ORIGIN], { stdio: "inherit" });
spawn("node", [".yarn/releases/yarn-4.14.1.cjs", "build"], { env, stdio: "inherit" }).on("exit", () =>
  spawn("node", ["node_modules/next/dist/bin/next", "start", "--port", String(E2E_PORT)], { env, stdio: "inherit" }),
);
