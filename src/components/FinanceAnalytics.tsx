import React, { useMemo } from 'react';
import type { FinanceTransaction, InfraAsset, InfraProject, WorkOrder } from '../types/infra';

interface FinanceAnalyticsProps {
  transactions: FinanceTransaction[];
  projects: InfraProject[];
  assets: InfraAsset[];
  workOrders: WorkOrder[];
}

export const FinanceAnalytics: React.FC<FinanceAnalyticsProps> = ({
  transactions,
  projects,
  assets,
  workOrders,
}) => {
  const totals = useMemo(() => {
    const planned = projects.reduce((s, p) => s + p.planned_budget, 0);
    const approved = projects.reduce((s, p) => s + p.approved_budget, 0);
    const committed = projects.reduce((s, p) => s + p.committed_amount, 0);
    const actualCap = projects.reduce((s, p) => s + p.actual_expenditure, 0);
    const maintSpend = workOrders.reduce((s, w) => s + w.actual_cost, 0);
    const totalRoadKm = assets.reduce((s, a) => s + (a.asset_type === 'Road' && a.length_km ? a.length_km : 0), 0);

    return {
      planned,
      approved,
      committed,
      actualCap,
      maintSpend,
      totalActual: actualCap + maintSpend,
      utilPct: approved > 0 ? Math.round((actualCap / approved) * 1000) / 10 : 0,
      costPerAsset: assets.length ? Math.round((actualCap + maintSpend) / assets.length) : 0,
      costPerKm: totalRoadKm > 0 ? Math.round(actualCap / totalRoadKm) : 0,
    };
  }, [projects, workOrders, assets]);

  const byContractor = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of projects) {
      map.set(p.contractor_name, (map.get(p.contractor_name) ?? 0) + p.actual_expenditure);
    }
    return Array.from(map.entries())
      .map(([contractor, spend]) => ({ contractor, spend }))
      .sort((a, b) => b.spend - a.spend);
  }, [projects]);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">Finance &amp; Cost Analytics</h1>

      {/* 4 Budget Stage Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Planned Estimate</div>
          <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            ₹{totals.planned.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Approved Budget</div>
          <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            ₹{totals.approved.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Committed Amount</div>
          <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            ₹{totals.committed.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Actual Spend (Cap + Maint)</div>
          <div className="text-xl font-bold text-blue-800 font-mono tabular-nums mt-1">
            ₹{totals.totalActual.toLocaleString()}
          </div>
          <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
            {totals.utilPct}% cap utilised · ₹{totals.costPerAsset.toLocaleString()}/asset
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Contractor Spend Breakdown */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-3">Contractor Expenditure Breakdown</h2>
          <div className="space-y-3">
            {byContractor.map((c) => {
              const pct = totals.actualCap > 0 ? Math.round((c.spend / totals.actualCap) * 100) : 0;
              return (
                <div key={c.contractor}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800">{c.contractor}</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      ₹{c.spend.toLocaleString()} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div className="h-full bg-blue-700" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Ledger Transactions */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-3">Recent Financial Ledger Entries</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 px-3 font-medium">District / Contractor</th>
                  <th className="py-2 px-3 font-medium">Category · Stage</th>
                  <th className="py-2 pl-3 font-medium text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 pr-3 font-mono text-slate-600 whitespace-nowrap">{t.tx_date}</td>
                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-900">{t.contractor_name}</div>
                      <div className="text-slate-500">
                        {t.district_name} · {t.reference_note}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                      {t.category} · {t.stage}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {t.amount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
