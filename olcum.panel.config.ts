import { defineConfig } from "@playwright/test";
import base from "./playwright.panel.config";
export default defineConfig({
  ...base,
  webServer: undefined,
  reporter: [["dot"], ["json"]],
  use: {
    ...base.use,
    trace: JSON.parse(process.env.T ?? '"off"'),
    launchOptions: { args: JSON.parse(process.env.ARGS ?? "[]") },
    ...(process.env.DUZ ? { extraHTTPHeaders: { "Accept-Encoding": "identity" } } : {}),
  },
});
