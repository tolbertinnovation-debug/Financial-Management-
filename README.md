# Ledgerly — Personal Finance Manager

A private, local-first personal financial management platform. Track accounts, transactions, budgets and savings goals, all in your browser. No sign-up and no server: your data stays on your device unless you turn on end-to-end encrypted sync through your own Dropbox.

![Dashboard: net worth, cash flow, spending and budgets](docs/dashboard.png)

**Live app:** https://tolbertinnovation-debug.github.io/Financial-Management-/

## Features

- **Dashboard**: net worth, monthly income/spending, savings rate, 6-month cash flow, 12-month net-worth trend, spending by category, budget alerts, recent activity
- **Transactions**: income, expenses and transfers; search and filters; CSV import from your bank; CSV export
- **Recurring**: bills, paychecks and transfers recorded automatically when due (weekly to yearly), with record now, skip next, pause/resume, and a 30-day outlook
- **Accounts**: checking, savings, credit cards, investments, cash, loans, with balances computed live
- **Budgets**: monthly limits per category with on-track / near-limit / over-budget status
- **Goals**: savings targets with the monthly amount needed to hit your date
- **Installable app**: add it to your phone's home screen or your computer's dock; works offline, updates when you choose, with an "Add transaction" shortcut
- **Encrypted sync**: keep your phone and computer in step through your own Dropbox. Data is encrypted on the device with your passphrase (AES-256-GCM), so Dropbox only stores a file it can't read
- **Settings**: currency, light/dark theme, custom categories, JSON backup and restore, demo data

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests for the finance logic
npm run test:layout  # after a build: every page on phones 320px wide up to desktop
npm run test:sync    # two devices syncing through a fake Dropbox
npm run build    # static site in dist/; host anywhere
```

### Installing

Once deployed over HTTPS (or on `localhost`):
- **Android / Chrome / Edge**: click **Install app** in the sidebar or in Settings, or use the browser menu.
- **iPhone / iPad**: open in Safari, tap **Share**, then **Add to Home Screen**.

The service worker is generated at build time (`pwa/`), so `npm run dev` runs without it. Use `npm run build && npm run preview` to test offline mode.
Icons: the home-screen/install icons come from `assets/icon-source.png` (`python3 pwa/make-icons.py`, needs Pillow).
Browser-tab and sidebar icons use the simplified wallet in `assets/wallet-icon*.svg` (`node pwa/render-small-icons.cjs`, needs Playwright).

Click **Explore with demo data** on first launch to see a year of sample activity.

![Recurring: schedules and the next 30 days](docs/recurring.png)

## Android app (APK)

The same app is also packaged as a regular Android app with [Capacitor](https://capacitorjs.com) (`android/`).
Every push to `main` builds a signed APK in GitHub Actions (`.github/workflows/android.yml`) and publishes it at
https://github.com/tolbertinnovation-debug/Financial-Management-/releases/latest/download/Ledgerly.apk

- The web files are bundled inside the APK, so it works with no connection and has its own storage.
  Use encrypted sync, or backup and restore, to move data between it and the browser version.
- Signing: `android/ledgerly-release.p12` is encrypted; its password is the `ANDROID_KEYSTORE_PASSWORD` repository secret.
  Keep that password safe: updates must be signed with the same key.
- Icons and splash screens: `python3 pwa/make-android-icons.py`.
- Locally (needs Android Studio / the Android SDK): `npm run build && npx cap sync android && npx cap open android`.

## Encrypted sync (Dropbox)

Sync appears under **Settings → Cloud sync** once a Dropbox app key is set in `src/config.ts`
(or the `VITE_DROPBOX_APP_KEY` build variable). To create one:

1. At https://www.dropbox.com/developers/apps choose **Create app → Scoped access → App folder**.
2. Under **Permissions**, tick `files.content.write` and `files.content.read`, then **Submit**.
3. Under **Settings → OAuth 2 → Redirect URIs**, add the site's address (for example
   `https://tolbertinnovation-debug.github.io/Financial-Management-/`) and `http://localhost:5173/` for development.
4. Copy the **App key** (not the secret; it isn't needed) into `src/config.ts`.

How it works:
- Sign-in uses OAuth with PKCE, so there's no client secret. Ledgerly can only see its own folder (`Apps/<app name>`).
- Everything is encrypted in the browser: PBKDF2-SHA256 (600,000 rounds) turns your passphrase into an AES-256-GCM key.
  The key is kept on each device and can't be exported. The passphrase is never stored or sent.
- Each record carries a change time, and deletions are remembered, so edits on two devices merge record by record.
  Uploads only succeed if nobody else saved in the meantime; otherwise the device merges again and retries.
- On an installed iPhone app, Dropbox shows a code to paste back in, because Safari can't hand the sign-in to the app.
- Forgetting the passphrase doesn't lose data on your devices. Turn sync off, delete the cloud copy, and set it up again.

## Deployment

Every push is built and tested by GitHub Actions (`.github/workflows/deploy.yml`). Pushes to the
repository's default branch are also published to GitHub Pages, usually within a minute or two.

One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Installed copies of the app notice a new version on their own and show a "Reload" prompt.

See [PLAN.md](PLAN.md) for the architecture decisions and roadmap.
