import { defineConfig } from "@playwright/test";
import site from "./playwright.config";
export default defineConfig({ ...site, webServer: undefined, reporter: [["dot"], ["json"]], use: { ...site.use, trace: JSON.parse(process.env.T ?? '"off"') } });
