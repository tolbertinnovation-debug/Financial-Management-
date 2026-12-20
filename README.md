# Ledgerly — Personal Finance Manager

A private, local-first personal financial management platform. Track accounts, transactions, budgets and savings goals, all in your browser. No sign-up and no server: your data never leaves your device.

![Dashboard: net worth, cash flow, spending and budgets](docs/dashboard.png)

## Features

- **Dashboard**: net worth, monthly income/spending, savings rate, 6-month cash flow, 12-month net-worth trend, spending by category, budget alerts, recent activity
- **Transactions**: income, expenses and transfers; search and filters; CSV import from your bank; CSV export
- **Accounts**: checking, savings, credit cards, investments, cash, loans, with balances computed live
- **Budgets**: monthly limits per category with on-track / near-limit / over-budget status
- **Goals**: savings targets with the monthly amount needed to hit your date
- **Settings**: currency, light/dark theme, custom categories, JSON backup and restore, demo data

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests for the finance logic
npm run build    # static site in dist/; host anywhere
```

Click **Explore with demo data** on first launch to see a year of sample activity.

See [PLAN.md](PLAN.md) for the architecture decisions and roadmap.
