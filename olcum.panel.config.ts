import { defineConfig } from "@playwright/test";
import panel from "./playwright.panel.config";
export default defineConfig({ ...panel, reporter: [["dot"], ["json"]], use: { ...panel.use, trace: JSON.parse(process.env.T ?? '"off"') } });
