# Ledgerly — Personal Finance Manager

A private, local-first personal financial management platform. Track accounts, transactions, budgets and savings goals, all in your browser. No sign-up and no server: your data never leaves your device.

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
- **Settings**: currency, light/dark theme, custom categories, JSON backup and restore, demo data

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests for the finance logic
npm run test:layout  # after a build: every page on phones 320px wide up to desktop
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

## Deployment

Every push is built and tested by GitHub Actions (`.github/workflows/deploy.yml`). Pushes to the
repository's default branch are also published to GitHub Pages, usually within a minute or two.

One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Installed copies of the app notice a new version on their own and show a "Reload" prompt.

See [PLAN.md](PLAN.md) for the architecture decisions and roadmap.
