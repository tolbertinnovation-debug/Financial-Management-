/* Render the simplified wallet mark (assets/wallet-icon*.svg) to the small icon sizes.
 * Run: node pwa/render-small-icons.cjs   (needs Playwright with Chromium installed)
 * Large/home-screen icons come from the full artwork instead: python3 pwa/make-icons.py */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const svg = (name) => fs.readFileSync(path.join(root, 'assets', name), 'utf8');
const out = (name) => path.join(root, 'public', 'icons', name);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const render = async (source, size, file) => {
    await page.setViewportSize({ width: size, height: size });
    const src = `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`;
    await page.setContent(`<style>*{margin:0}</style><img src="${src}" width="${size}" height="${size}">`);
    await page.screenshot({ path: file, omitBackground: true });
  };
  await render(svg('wallet-icon-16.svg'), 16, out('favicon-16.png'));
  await render(svg('wallet-icon.svg'), 32, out('favicon-32.png'));
  await render(svg('wallet-icon.svg'), 48, out('favicon-48.png'));
  fs.copyFileSync(path.join(root, 'assets', 'wallet-icon.svg'), out('wallet.svg'));
  await browser.close();
  console.log('small icons written');
})();
