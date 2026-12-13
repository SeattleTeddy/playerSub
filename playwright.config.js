const { defineConfig } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:4173';

module.exports = defineConfig({
    testDir: './tests',
    use: { baseURL, browserName: process.env.PLAYWRIGHT_BROWSER || 'chromium' },
    webServer: {
        command: 'python3 -m http.server 4173 --bind 127.0.0.1',
        url: baseURL,
        stderr: 'ignore',
    },
    projects: [
        { name: 'desktop' },
        { name: 'phone', use: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true } },
    ],
});
