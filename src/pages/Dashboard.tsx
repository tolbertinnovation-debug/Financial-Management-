import { useMemo } from 'react';
import { GroupedColumns, HBars, LineArea, TableView } from '../components/charts';
import { Empty, PageHeader, Progress, StatTile, StatusBadge } from '../components/ui';
import { buildDemoState } from '../lib/demo';
import { currentMonth, todayISO, formatDate, lastMonths, monthLabel } from '../lib/dates';
import { budgetProgress, cashFlow, netWorth, netWorthSeries, savingsRate, spendingByCategory } from '../lib/finance';
import { useMoney } from '../lib/useMoney';
import { addDays, upcoming } from '../lib/recurring';
import { useStore } from '../store';
import { daysAway } from './Recurring';

export function Dashboard() {
  const { state, dispatch } = useStore();
  const fmt = useMoney();
  const month = currentMonth();

  const data = useMemo(() => {
    const flows = cashFlow(state.transactions, lastMonths(month, 6));
    const thisFlow = flows[flows.length - 1];
    const prevFlow = flows[flows.length - 2];
    return {
      nw: netWorth(state.accounts, state.transactions),
      nwSeries: netWorthSeries(state, lastMonths(month, 12)),
      flows,
      thisFlow,
      prevFlow,
      rate: savingsRate(thisFlow),
      categories: spendingByCategory(state.transactions, month),
      soon: upcoming(state.recurring, addDays(todayISO(), 14), 3),
      budgets: budgetProgress(state.budgets, state.transactions, month).sort((a, b) => b.ratio - a.ratio),
    };
  }, [state, month]);

  if (state.accounts.length === 0) {
    return (
      <>
        <PageHeader title="Welcome to Ledgerly" subtitle="A private, local-first home for your money." />
        <div className="card welcome">
          <Empty
            title="Let’s get started"
            action={
              <div className="row gap">
                <a className="btn primary" href="#/accounts">
                  Add your first account
                </a>
                <button className="btn" onClick={() => dispatch({ type: 'replace', state: buildDemoState(state.settings.currency) })}>
                  Explore with demo data
                </button>
              </div>
            }
          >
            Add your accounts, record transactions, set budgets and goals. Everything stays in this browser — nothing is sent to a server.
          </Empty>
        </div>
      </>
    );
  }

  const { nw, nwSeries, flows, thisFlow, prevFlow, rate, categories, budgets, soon } = data;
  const spendDelta = prevFlow.expense ? (thisFlow.expense - prevFlow.expense) / prevFlow.expense : null;
  const nwStart = nwSeries[0].net;
  const nwChange = nw.net - nwStart;
  const axis = (v: number) => fmt(v, { compact: true });
  const spentTotal = categories.reduce((s, c) => s + c.amount, 0);

  return (
    <>
      <PageHeader title="Dashboard" subtitle={monthLabel(month, 'long')} />

      <section className="stats">
        <StatTile
          label="Net worth"
          value={fmt(nw.net)}
          sub={`${fmt(nwChange, { sign: true })} over 12 months`}
          tone={nwChange >= 0 ? 'up' : 'down'}
        />
        <StatTile label="Income this month" value={fmt(thisFlow.income)} sub={`Last month ${fmt(prevFlow.income)}`} />
        <StatTile
          label="Spending this month"
          value={fmt(thisFlow.expense)}
          sub={spendDelta === null ? 'No spending last month' : `${spendDelta > 0 ? '▲' : '▼'} ${Math.abs(spendDelta * 100).toFixed(0)}% vs last month`}
          tone={spendDelta === null ? undefined : spendDelta > 0 ? 'down' : 'up'}
        />
        <StatTile
          label="Savings rate"
          value={rate === null ? '—' : `${Math.round(rate * 100)}%`}
          sub={`${fmt(thisFlow.net, { sign: true })} kept this month`}
          tone={thisFlow.net >= 0 ? 'up' : 'down'}
        />
      </section>

      <section className="grid-2">
        <div className="card">
          <h2 className="card-title">Cash flow</h2>
          <p className="card-sub">Income and spending, last 6 months. Transfers excluded.</p>
          <GroupedColumns
            data={flows as unknown as Record<string, number | string>[]}
            xKey="month"
            xLabel={(m) => monthLabel(m)}
            series={[
              { key: 'income', label: 'Income', color: 'var(--series-1)' },
              { key: 'expense', label: 'Spending', color: 'var(--series-2)' },
            ]}
            format={(v) => fmt(v)}
            formatAxis={axis}
            ariaLabel="Column chart of monthly income and spending"
          />
          <TableView
            caption="Monthly cash flow"
            headers={['Month', 'Income', 'Spending', 'Net']}
            rows={flows.map((f) => [monthLabel(f.month, 'long'), fmt(f.income), fmt(f.expense), fmt(f.net, { sign: true })])}
          />
        </div>

        <div className="card">
          <h2 className="card-title">Net worth</h2>
          <p className="card-sub">Assets minus liabilities at each month end.</p>
          <LineArea
            data={nwSeries as unknown as Record<string, number | string>[]}
            xKey="month"
            yKey="net"
            xLabel={(m) => monthLabel(m)}
            format={(v) => fmt(v)}
            formatAxis={axis}
            tooltipExtra={(d) => (
              <div className="tt-sub">
                Assets {fmt(Number(d.assets))} · Liabilities {fmt(Number(d.liabilities))}
              </div>
            )}
            ariaLabel="Line chart of net worth over 12 months"
          />
          <TableView
            caption="Net worth by month"
            headers={['Month', 'Assets', 'Liabilities', 'Net worth']}
            rows={nwSeries.map((r) => [monthLabel(r.month, 'long'), fmt(r.assets), fmt(r.liabilities), fmt(r.net)])}
          />
        </div>
      </section>

      {soon.length > 0 && (
        <section className="card upcoming-strip">
          <div className="card-title-row">
            <h2 className="card-title">Coming up · next 14 days</h2>
            <a href="#/recurring" className="link">Manage recurring</a>
          </div>
          <ul>
            {soon.slice(0, 6).map(({ rule, date }) => (
              <li key={rule.id + date}>
                <div className="small muted">{daysAway(todayISO(), date)}</div>
                <div className="tx-desc">{rule.description}</div>
                <span className={`amount ${rule.type}`}>
                  {rule.type === 'income' ? '+' : rule.type === 'expense' ? '−' : '⇄ '}
                  {fmt(rule.amount)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid-3">
        <div className="card">
          <h2 className="card-title">Where it went</h2>
          <p className="card-sub">
            {fmt(spentTotal)} spent in {monthLabel(month)}
          </p>
          {categories.length ? (
            <HBars rows={categories.slice(0, 7).map((c) => ({ label: c.category, value: c.amount }))} format={(v) => fmt(v)} />
          ) : (
            <p className="muted">No spending recorded this month.</p>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2 className="card-title">Budgets</h2>
            <a href="#/budgets" className="link">
              Manage
            </a>
          </div>
          {budgets.length ? (
            <ul className="mini-list">
              {budgets.slice(0, 5).map((b) => (
                <li key={b.budget.id}>
                  <div className="row between">
                    <span>{b.budget.category}</span>
                    <StatusBadge status={b.status} />
                  </div>
                  <Progress ratio={b.ratio} status={b.status} />
                  <div className="row between small muted">
                    <span>
                      {fmt(b.spent)} of {fmt(b.budget.limit)}
                    </span>
                    <span>{b.remaining >= 0 ? `${fmt(b.remaining)} left` : `${fmt(-b.remaining)} over`}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              No budgets yet. <a href="#/budgets">Create one</a>.
            </p>
          )}
        </div>

        <div className="card">
          <div className="card-title-row">
            <h2 className="card-title">Recent activity</h2>
            <a href="#/transactions" className="link">
              View all
            </a>
          </div>
          {state.transactions.length ? (
            <ul className="tx-mini">
              {state.transactions.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <div>
                    <div className="tx-desc">{t.description}</div>
                    <div className="small muted">
                      {formatDate(t.date)} · {t.category}
                    </div>
                  </div>
                  <span className={`amount ${t.type}`}>
                    {t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '⇄ '}
                    {fmt(t.amount)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No transactions yet.</p>
          )}
        </div>
      </section>
    </>
  );
}
