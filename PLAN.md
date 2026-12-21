# Ledgerly — Personal Financial Management Platform

## 1. Goal

A personal finance platform that answers the questions people actually ask:

- **Where is my money?** — accounts, balances, net worth
- **Where did it go?** — transactions, spending by category, cash flow
- **Am I on track?** — monthly budgets, savings goals, savings rate

## 2. Key decisions

| Decision | Choice | Why |
|---|---|---|
| Architecture | **Local-first single-page app, no backend** | Financial data is sensitive. Keeping it in the browser means no server to breach, no accounts, no hosting cost, and it works offline. |
| Framework | **React 18 + TypeScript + Vite** | Mature, fast builds, type safety on money logic. |
| Storage | **`localStorage`**, versioned schema | Zero setup. JSON export/import gives backup and portability. |
| Charts | **Hand-built SVG** | No heavy chart library; full control over accessibility (tooltips, table views, light/dark palettes). |
| Money math | **Integer cents** internally | Avoids floating-point rounding errors (`0.1 + 0.2`). |
| Routing | Hash-based tabs | Works on any static host (GitHub Pages, Netlify, S3) with no server config. |
| Offline / install | **Hand-written service worker generated at build** | Caches the exact build files (versioned by content hash); no extra dependency. New versions wait for the user to click Reload. |
| Sync | **Optional, end-to-end encrypted, user's own Dropbox** | Keeps the no-backend design: a static site can't hold secrets, so Dropbox OAuth uses PKCE, and the file is encrypted with the user's passphrase before upload. Records merge individually (last change wins, deletions remembered). |
| Testing | **Vitest** on the finance logic | Balances, budgets and CSV parsing are where bugs cost money. |

## 3. Feature scope (v1 — built)

1. **Dashboard** — net worth, assets vs liabilities, this month's income/spending/savings rate, 6-month cash-flow chart, 12-month net-worth trend, top spending categories, budget alerts.
2. **Transactions** — add / edit / delete income, expenses and transfers; search, filter by month, account, category and type; CSV import.
3. **Accounts** — checking, savings, credit card, investment, cash, loan; live balances computed from transactions.
4. **Budgets** — monthly limit per category with progress and over-budget status.
5. **Goals** — savings targets with deadline and required monthly contribution.
6. **Recurring** (v1.1): repeating income, bills and transfers, posted automatically when due.
7. **Installable app** (v1.2): web app manifest, offline service worker, update prompt, home-screen shortcuts, persistent-storage request.
8. **Encrypted sync** (v1.3): phone and computer stay in step through the user's Dropbox; AES-256-GCM with a passphrase-derived key; per-record merge with retry on save races.
9. **Settings** — currency, light/dark theme, custom categories, JSON backup/restore, demo data, reset.

## 4. Data model

```
Account     { id, name, type, openingBalance (cents) }
Transaction { id, date (YYYY-MM-DD), description, amount (cents, >0),
              type: income | expense | transfer, category, accountId, toAccountId? }
Budget      { id, category, limit (cents / month) }
Goal        { id, name, target, saved, deadline? }
Settings    { currency, theme }
RecurringRule { id, template fields, frequency, startDate, endDate?, lastPosted?, active }
```

Every record also has `updatedAt`; the state keeps `deleted: { id → time }` and `prefsUpdatedAt`
for sync. Recurring postings use the id `rec:<ruleId>:<date>`, so two devices posting the same bill
produce the same transaction rather than a duplicate.

Recurring rules post every occurrence after `lastPosted` up to today, then advance `lastPosted`,
so running the check any number of times never posts a duplicate.

Account balance = opening balance + income − expenses − transfers out + transfers in.
Liability accounts (credit card, loan) carry negative balances; net worth is the sum.

## 5. Roadmap (v2+)

- Bank sync (Plaid / open banking) — requires a backend and auth; would move to a server + encrypted DB
- Change the sync passphrase without re-creating the cloud copy
- More sync providers (Google Drive, iCloud via WebDAV)
- Investment holdings & performance
- Reports export (PDF) and yearly summaries

## 6. Run it

```bash
npm install
npm run dev     # local dev server
npm test        # unit tests
npm run build   # static build in dist/
```
