"use strict";
const { defineConfig, devices } = require("@playwright/test");
// One dot per pixel: these phones draw the map without a graphics chip, and at full sharpness that takes minutes.
const phone = (name, engine, device) => ({ name, testMatch: /phone.*\.spec\.js/, use: { ...devices[device], browserName: engine, deviceScaleFactor: 1 } });
// Two copies of this project can run their tests at the same time if one of them sets another PORT.
// With an address in MAP, the tests look at a published map instead.
const PORT = process.env.PORT ?? 8123, home = process.env.MAP ?? `http://127.0.0.1:${PORT}/`;
module.exports = defineConfig({
  testDir: "tests", testMatch: /\.spec\.js/, timeout: 60000, workers: Number(process.env.WORKERS ?? 2), fullyParallel: true, reporter: "list",
  use: { baseURL: home, actionTimeout: 15000, permissions: ["geolocation"] },
  webServer: process.env.MAP ? undefined : { command: "node server/local.js", env: { PORT: String(PORT) }, url: home, reuseExistingServer: !process.env.CI },
  projects: [
    phone("android", "chromium", "Pixel 7"), phone("iphone", "webkit", "iPhone 15"),
    { name: "sizes", testMatch: "sizes.spec.js" },
    { name: "computer", testMatch: "computer.spec.js", use: { browserName: "chromium", viewport: { width: 1280, height: 800 } } },
  ],
});
