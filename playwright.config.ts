import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  use: {
    browserName: 'chromium',
    viewport: {width:1280, height:720},
    launchOptions: process.env.SNOWBOUND_CHROMIUM
      ? {executablePath:process.env.SNOWBOUND_CHROMIUM, args:['--disable-dev-shm-usage']}
      : {},
  },
});
