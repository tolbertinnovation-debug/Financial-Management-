// Layout check: every page, on phones from 320px wide up to desktop.
// Fails if anything is wider than the screen (which pushes the bottom menu off-screen on phones)
// or if any menu button can't be tapped. Run: npm run build && npm run test:layout
// Against a deployed site instead: LAYOUT_URL=https://example.com/app/ npm run test:layout
import { chromium, devices } from 'playwright';
import { preview } from 'vite';

const VIEWPORTS = [
  { name: '320px phone', ...devices['Galaxy S9+'], viewport: { width: 320, height: 658 } },
  { name: '360px phone', ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 } },
  { name: 'iPhone 13', ...devices['iPhone 13'] },
  { name: 'Pixel 7', ...devices['Pixel 7'] },
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
];
const ROUTES = ['dashboard', 'transactions', 'recurring', 'accounts', 'budgets', 'goals', 'settings'];

const server = process.env.LAYOUT_URL ? null : await preview({ preview: { port: 4199, strictPort: true }, logLevel: 'silent' });
const URL = process.env.LAYOUT_URL || 'http://localhost:4199/';
const browser = await chromium.launch();
const failures = [];

for (const { name, ...device } of VIEWPORTS) {
  const ctx = await browser.newContext(device);
  ctx.setDefaultTimeout(5000);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error ${e.message}`));
  await page.goto(URL);
  await page.click('text=Explore with demo data');

  for (const route of ROUTES) {
    await page.evaluate((r) => (location.hash = `#/${r}`), route);
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const width = window.visualViewport?.width ?? innerWidth;
      const height = window.visualViewport?.height ?? innerHeight;
      // Every visible menu button must sit on screen and be the thing a tap lands on.
      const badLinks = [...document.querySelectorAll('.sidebar a, .sidebar button')]
        .filter((el) => el.offsetParent !== null)
        .filter((el) => {
          const b = el.getBoundingClientRect();
          const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return b.right > width + 0.5 || b.bottom > height + 0.5 || !el.contains(hit);
        })
        .map((el) => el.textContent.trim());
      return { docWidth: document.documentElement.scrollWidth, width, badLinks };
    });
    if (r.docWidth > r.width + 0.5) failures.push(`${name} #/${route}: page is ${r.docWidth}px wide on a ${r.width}px screen`);
    if (r.badLinks.length) failures.push(`${name} #/${route}: menu items off-screen or covered: ${r.badLinks.join(', ')}`);
  }

  if (name !== 'desktop') try {
    // More panel reaches the pages that aren't in the bottom bar.
    for (const target of ['accounts', 'goals', 'settings']) {
      await page.click('.nav-bar button');
      await page.click(`.more-sheet a[href="#/${target}"]`);
      if ((await page.evaluate(() => location.hash)) !== `#/${target}`) failures.push(`${name}: More → ${target} did not navigate`);
    }
    // Tapping a transaction opens it for editing.
    await page.evaluate(() => (location.hash = '#/transactions'));
    await page.click('.data-table tbody tr >> nth=0');
    if (!(await page.isVisible('.modal'))) failures.push(`${name}: tapping a transaction did not open it`);
  } catch (e) {
    failures.push(`${name}: ${e.message.split('\n')[0]} (at ${await page.evaluate(() => location.hash)})`);
  }
  await ctx.close();
}

await browser.close();
if (server) await new Promise((resolve) => server.httpServer.close(resolve));
if (failures.length) {
  console.error('Layout check failed:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(`Layout check passed: ${ROUTES.length} pages × ${VIEWPORTS.length} screen sizes.`);
