import { defineConfig } from "@playwright/test";
import { assertTestDatabase } from "../helpers/database";

assertTestDatabase();

const baseURL = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: ".",
  workers: 1,
  use: { baseURL, browserName: "chromium" },
  webServer: {
    command: "npm start -- --hostname 127.0.0.1 --port 3101",
    url: baseURL + "/login",
  },
});
