// Two-device sync check against a fake Dropbox (no real Dropbox account needed).
// A laptop and a phone share one in-memory "Dropbox file"; the test checks that the file is encrypted,
// that a wrong passphrase is refused, that adds and deletes reach the other device, that recurring
// bills aren't posted twice, and that a save race (409 conflict) is retried.
// Run: npm run test:sync   (builds with a test app key into dist-synctest/)
import { chromium, devices } from 'playwright';
import { build, preview } from 'vite';

const OUT = 'dist-synctest';
const PASS = 'correct horse battery staple';
process.env.VITE_DROPBOX_APP_KEY = 'test-key';
await build({ logLevel: 'warn', build: { outDir: OUT, emptyOutDir: true } });
const server = await preview({ preview: { port: 4198, strictPort: true }, build: { outDir: OUT }, logLevel: 'silent' });
const URL = 'http://localhost:4198/';

// ---- fake Dropbox ----
const cloud = { file: null, rev: 0, uploads: 0, conflicts: 0, forceConflict: false };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Expose-Headers': 'Dropbox-API-Result' };
const json = (route, status, body, headers = {}) => route.fulfill({ status, headers: { ...cors, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

async function fakeDropbox(ctx) {
  await ctx.route('https://www.dropbox.com/oauth2/authorize**', (route) => {
    const u = new globalThis.URL(route.request().url());
    const back = `${u.searchParams.get('redirect_uri')}?code=test-code&state=${u.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { Location: back } });
  });
  await ctx.route(/https:\/\/(api|content)\.dropboxapi\.com\/.*/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new globalThis.URL(req.url()).pathname;
    const arg = JSON.parse(req.headers()['dropbox-api-arg'] ?? '{}');
    switch (path) {
      case '/oauth2/token':
        return json(route, 200, { access_token: 'access', refresh_token: 'refresh', expires_in: 14400 });
      case '/2/users/get_current_account':
        return json(route, 200, { name: { display_name: 'Test User' } });
      case '/2/files/download':
        if (!cloud.file) return json(route, 409, { error_summary: 'path/not_found/..' });
        return route.fulfill({ status: 200, headers: { ...cors, 'Dropbox-API-Result': JSON.stringify({ rev: `r${cloud.rev}` }) }, body: cloud.file });
      case '/2/files/upload': {
        cloud.uploads++;
        if (cloud.forceConflict) {
          // Simulate another device saving between this device's download and upload.
          cloud.forceConflict = false;
          cloud.rev++;
        }
        const ok = arg.mode === 'add' ? !cloud.file : arg.mode?.update === `r${cloud.rev}`;
        if (!ok) {
          cloud.conflicts++;
          return json(route, 409, { error_summary: 'path/conflict/file/..' });
        }
        cloud.file = req.postData();
        cloud.rev++;
        return json(route, 200, { rev: `r${cloud.rev}` });
      }
      case '/2/files/delete_v2':
        cloud.file = null;
        return json(route, 200, {});
      case '/2/auth/token/revoke':
        return json(route, 200, null);
    }
    return json(route, 404, {});
  });
}

// ---- helpers ----
const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); else console.log(`  ✓ ${msg}`); };
const readState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ledgerly:v1')));
const goto = (page, route) => page.evaluate((r) => (location.hash = `#/${r}`), route);
async function waitSynced(page) {
  await page.locator('.sync-status', { hasText: 'Synced' }).waitFor({ timeout: 20000 });
}
async function connect(page) {
  await goto(page, 'settings');
  await page.click('text=Connect Dropbox');
  await page.waitForURL((u) => !u.search.includes('code='), { timeout: 10000 });
  await page.locator('#sync-title').waitFor();
}

const browser = await chromium.launch();
try {
  const laptop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const phone = await browser.newContext(devices['Pixel 7']);
  for (const ctx of [laptop, phone]) {
    ctx.setDefaultTimeout(10000);
    await fakeDropbox(ctx);
  }
  const L = await laptop.newPage();
  const P = await phone.newPage();
  for (const [name, p] of [['laptop', L], ['phone', P]]) {
    p.on('pageerror', (e) => failures.push(`${name}: page error ${e.message}`));
    p.on('dialog', (d) => d.accept());
  }

  console.log('Laptop turns on sync with existing data');
  await L.goto(URL);
  await L.click('text=Explore with demo data');
  const before = await readState(L);
  await connect(L);
  await L.fill('input[autocomplete="new-password"] >> nth=0', PASS);
  await L.fill('input[autocomplete="new-password"] >> nth=1', PASS);
  await L.click('text=Turn on sync');
  await waitSynced(L);
  check(cloud.file !== null, 'laptop uploaded a sync file');
  const env = JSON.parse(cloud.file);
  check(env.format === 'ledgerly-sync' && env.cipher === 'AES-GCM' && env.kdf.iterations >= 600000, 'file is an AES-GCM envelope with a strong key derivation');
  const leaks = [before.accounts[0].name, before.transactions[0].description].filter((s) => cloud.file.includes(s));
  check(leaks.length === 0, 'no account names or descriptions appear in the cloud file');
  check(await L.locator('text=Test User').count() > 0, 'shows the connected Dropbox account');
  check(await L.locator('button', { hasText: 'Load demo data' }).isDisabled(), 'demo data is disabled while syncing');

  console.log('Phone joins');
  await P.goto(URL);
  await connect(P);
  check(await P.locator('text=Enter the passphrase you chose').waitFor().then(() => true, () => false), 'phone is asked for the existing passphrase');
  await P.fill('input[type="password"]', 'wrong passphrase!!');
  await P.click('text=Unlock and sync');
  await P.locator('.error', { hasText: 'doesn’t match' }).waitFor();
  check(true, 'wrong passphrase is refused');
  await P.fill('input[type="password"]', PASS);
  await P.click('text=Unlock and sync');
  await waitSynced(P);
  let phoneState = await readState(P);
  let laptopState = await readState(L);
  check(phoneState.transactions.length === laptopState.transactions.length && phoneState.accounts.length === laptopState.accounts.length, `phone received all data (${phoneState.transactions.length} transactions)`);
  const ids = phoneState.transactions.map((t) => t.id);
  check(new Set(ids).size === ids.length, 'no duplicate transactions on the phone');

  console.log('Phone deletes a transaction; laptop adds one');
  const victim = phoneState.transactions.find((t) => !t.id.startsWith('rec:')) ?? phoneState.transactions[0];
  await P.evaluate(() => (location.hash = '#/transactions'));
  await P.locator('.data-table tbody tr', { hasText: victim.description }).first().click();
  await P.click('.modal button:has-text("Delete")');
  const uploads = cloud.uploads;
  await goto(P, 'settings');
  for (let i = 0; i < 40 && cloud.uploads === uploads; i++) await P.waitForTimeout(250); // auto-sync after ~3s
  await waitSynced(P);
  check(cloud.uploads > uploads, 'the phone synced its change automatically');

  await L.click('[aria-label="Quick add transaction"]');
  await L.fill('label:has-text("Amount") input', '12.34');
  await L.fill('label:has-text("Description") input', 'Synced coffee');
  await L.click('.modal button[type="submit"]');
  await goto(L, 'settings');
  cloud.forceConflict = true; // the laptop's next upload loses a race and must merge again
  await L.click('text=Sync now');
  await L.waitForTimeout(300);
  await waitSynced(L);
  laptopState = await readState(L);
  check(cloud.conflicts >= 1, 'a save race was detected');
  check(!laptopState.transactions.some((t) => t.id === victim.id), 'the phone’s delete reached the laptop');
  check(laptopState.deleted?.[victim.id] > 0, 'the delete is remembered so it isn’t undone');
  check(laptopState.transactions.some((t) => t.description === 'Synced coffee'), 'the laptop kept its new transaction after the retry');

  await goto(P, 'settings');
  await P.click('text=Sync now');
  await P.waitForTimeout(300);
  await waitSynced(P);
  phoneState = await readState(P);
  check(phoneState.transactions.some((t) => t.description === 'Synced coffee'), 'the laptop’s new transaction reached the phone');
  check(phoneState.transactions.length === laptopState.transactions.length, 'both devices hold the same transactions');
  const recKeys = phoneState.transactions.filter((t) => t.recurringId).map((t) => `${t.recurringId}@${t.date}`);
  check(new Set(recKeys).size === recKeys.length, 'recurring bills are posted once, not once per device');

  console.log('Turning off sync');
  await P.click('text=Turn off sync…');
  await P.click('text=Delete cloud copy too');
  await P.locator('text=Connect Dropbox').waitFor();
  check(cloud.file === null, 'the cloud copy was deleted');
  check((await readState(P)).transactions.length === phoneState.transactions.length, 'data stays on the phone after turning sync off');
} catch (e) {
  failures.push(`test crashed: ${e.stack ?? e}`);
} finally {
  await browser.close();
  server.httpServer.close();
}

if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nSync test passed.');
