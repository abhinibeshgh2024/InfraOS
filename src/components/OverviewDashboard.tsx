import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Globe2, Eye, Wrench, ClipboardCheck, FolderKanban } from 'lucide-react';
import type {
  District,
  InfraAsset,
  InfraProject,
  InspectionRecord,
  ModuleId,
  WorkOrder,
} from '../types/infra';

interface OverviewDashboardProps {
  districts: District[];
  assets: InfraAsset[];
  projects: InfraProject[];
  inspections: InspectionRecord[];
  workOrders: WorkOrder[];
  onNavigate: (module: ModuleId) => void;
  showOnboarding: boolean;
  onDismissOnboarding: () => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  districts,
  assets,
  projects,
  inspections,
  workOrders,
  onNavigate,
  showOnboarding,
  onDismissOnboarding,
}) => {
  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [assetTypeFilter, setAssetTypeFilter] = useState<string>('ALL');
  const [projectStatusFilter, setProjectStatusFilter] = useState<string>('ALL');

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (districtFilter !== 'ALL' && a.district_id !== districtFilter) return false;
      if (assetTypeFilter !== 'ALL' && a.asset_type !== assetTypeFilter) return false;
      return true;
    });
  }, [assets, districtFilter, assetTypeFilter]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (districtFilter !== 'ALL' && p.district_id !== districtFilter) return false;
      if (projectStatusFilter !== 'ALL' && p.status !== projectStatusFilter) return false;
      return true;
    });
  }, [projects, districtFilter, projectStatusFilter]);

  const filteredWorkOrders = useMemo(() => {
    const assetSet = new Set(filteredAssets.map((a) => a.id));
    return workOrders.filter((w) => assetSet.has(w.asset_id));
  }, [workOrders, filteredAssets]);

  const filteredInspections = useMemo(() => {
    const assetSet = new Set(filteredAssets.map((a) => a.id));
    return inspections.filter((i) => assetSet.has(i.asset_id));
  }, [inspections, filteredAssets]);

  const kpis = useMemo(() => {
    const totalAssets = filteredAssets.length;
    const avgCond = totalAssets
      ? (filteredAssets.reduce((s, a) => s + a.condition_score, 0) / totalAssets).toFixed(1)
      : '0.0';
    const approvedBudget = filteredProjects.reduce((s, p) => s + p.approved_budget, 0);
    const actualSpend = filteredProjects.reduce((s, p) => s + p.actual_expenditure, 0);
    const budgetUtil = approvedBudget > 0 ? Math.round((actualSpend / approvedBudget) * 100) : 0;
    const overdueWOs = filteredWorkOrders.filter((w) => w.status !== 'Closed' && w.due_date < '2026-12-07').length;
    const inspectedIds = new Set(filteredInspections.map((i) => i.asset_id));
    const inspectionCoverage = totalAssets ? Math.round((inspectedIds.size / totalAssets) * 100) : 0;

    return {
      totalAssets,
      avgCond,
      activeProjects: filteredProjects.filter((p) => p.status === 'In Progress' || p.status === 'Delayed').length,
      delayedProjects: filteredProjects.filter((p) => p.status === 'Delayed').length,
      approvedBudget,
      actualSpend,
      budgetUtil,
      openWorkOrders: filteredWorkOrders.filter((w) => w.status !== 'Closed').length,
      overdueWOs,
      inspectionCoverage,
    };
  }, [filteredAssets, filteredProjects, filteredWorkOrders, filteredInspections]);

  const conditionBands = useMemo(() => {
    const counts = { Good: 0, Fair: 0, Poor: 0, Critical: 0 };
    for (const a of filteredAssets) {
      counts[a.condition_band] = (counts[a.condition_band] ?? 0) + 1;
    }
    return [
      { band: 'Good (75–100)', count: counts.Good, color: 'bg-emerald-600' },
      { band: 'Fair (55–74)', count: counts.Fair, color: 'bg-blue-600' },
      { band: 'Poor (40–54)', count: counts.Poor, color: 'bg-amber-600' },
      { band: 'Critical (<40)', count: counts.Critical, color: 'bg-red-600' },
    ];
  }, [filteredAssets]);

  const districtStats = useMemo(() => {
    return districts.map((d) => {
      const distAssets = assets.filter((a) => a.district_id === d.id);
      const meanCond = distAssets.length
        ? Math.round((distAssets.reduce((s, a) => s + a.condition_score, 0) / distAssets.length) * 10) / 10
        : 0;
      const openWOs = workOrders.filter(
        (w) => w.status !== 'Closed' && distAssets.some((a) => a.id === w.asset_id)
      ).length;
      return { district: d, assetCount: distAssets.length, meanCond, openWOs };
    });
  }, [districts, assets, workOrders]);

  const assetTypes = Array.from(new Set(assets.map((a) => a.asset_type))).sort();

  return (
    <div className="space-y-6">
      {/* Header & Guided Onboarding */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Vizag Twin City · DEMO/SYNTHETIC</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">Overview Dashboard</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('digital-twin')}
            className="px-4 py-2 text-sm font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Globe2 className="w-4 h-4" />
            <span>Open Digital Twin City</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('computer-vision')}
            className="px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-800 rounded-md hover:bg-slate-50 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Eye className="w-4 h-4" />
            <span>Computer Vision</span>
          </button>
        </div>
      </div>

      {showOnboarding && (
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Guided Walkthrough — Vizag Twin City Test Environment
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Explore the five end-to-end operational modules immediately using coherent synthetic municipal records.
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissOnboarding}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 self-start sm:self-center whitespace-nowrap"
            >
              Dismiss guide
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
            {[
              { label: '1. Asset Inspection', desc: 'Log condition & checklists', target: 'inspections' as ModuleId, icon: ClipboardCheck },
              { label: '2. Capital Project', desc: 'Milestones & budget variance', target: 'projects' as ModuleId, icon: FolderKanban },
              { label: '3. Work Order', desc: 'Approve & close maintenance', target: 'maintenance' as ModuleId, icon: Wrench },
              { label: '4. Digital Twin', desc: 'Interactive map & scenarios', target: 'digital-twin' as ModuleId, icon: Globe2 },
              { label: '5. Computer Vision', desc: 'Detect surface distress locally', target: 'computer-vision' as ModuleId, icon: Eye },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <button
                  key={step.target}
                  type="button"
                  onClick={() => onNavigate(step.target)}
                  className="text-left p-3 rounded-md border border-slate-200 hover:border-blue-600 hover:bg-blue-50/40 transition-colors group"
                >
                  <div className="flex items-center justify-between text-slate-900 font-medium text-sm">
                    <span className="flex items-center gap-1.5">
                      <Icon className="w-4 h-4 text-blue-700" />
                      {step.label}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700" />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{step.desc}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="ov-district" className="text-xs font-medium text-slate-600">
            District
          </label>
          <select
            id="ov-district"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="text-sm border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50"
          >
            <option value="ALL">All Districts ({districts.length})</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="ov-asset-type" className="text-xs font-medium text-slate-600">
            Asset Type
          </label>
          <select
            id="ov-asset-type"
            value={assetTypeFilter}
            onChange={(e) => setAssetTypeFilter(e.target.value)}
            className="text-sm border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50"
          >
            <option value="ALL">All Types</option>
            {assetTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="ov-proj-status" className="text-xs font-medium text-slate-600">
            Project Status
          </label>
          <select
            id="ov-proj-status"
            value={projectStatusFilter}
            onChange={(e) => setProjectStatusFilter(e.target.value)}
            className="text-sm border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50"
          >
            <option value="ALL">All Statuses</option>
            <option value="In Progress">In Progress</option>
            <option value="Delayed">Delayed</option>
            <option value="Completed">Completed</option>
            <option value="Proposed">Proposed</option>
          </select>
        </div>
        {(districtFilter !== 'ALL' || assetTypeFilter !== 'ALL' || projectStatusFilter !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setDistrictFilter('ALL');
              setAssetTypeFilter('ALL');
              setProjectStatusFilter('ALL');
            }}
            className="text-xs font-medium text-blue-700 hover:underline ml-auto"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Registered Infrastructure Assets</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">{kpis.totalAssets}</div>
          <div className="text-xs text-slate-600 mt-1 tabular-nums">
            Mean condition {kpis.avgCond}/100 · Coverage {kpis.inspectionCoverage}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Active &amp; Delayed Projects</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">{kpis.activeProjects}</div>
          <div className="text-xs text-amber-700 mt-1 tabular-nums font-medium">
            {kpis.delayedProjects} delayed · {filteredProjects.length} total in scope
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Capital Budget Utilisation</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">{kpis.budgetUtil}%</div>
          <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
            ₹{kpis.actualSpend.toLocaleString()} / ₹{kpis.approvedBudget.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Open Maintenance Work Orders</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">{kpis.openWorkOrders}</div>
          <div className={`text-xs mt-1 tabular-nums font-medium ${kpis.overdueWOs > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {kpis.overdueWOs} overdue past 2026-12-07
          </div>
        </div>
      </div>

      {/* Condition Distribution & District Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Asset Condition Distribution</h2>
            <span className="text-xs text-slate-500 tabular-nums">{filteredAssets.length} assets</span>
          </div>
          <div className="space-y-3.5">
            {conditionBands.map((b) => {
              const pct = filteredAssets.length ? Math.round((b.count / filteredAssets.length) * 100) : 0;
              return (
                <div key={b.band}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700">{b.band}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {b.count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                    <div className={`h-full ${b.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Recent Inspection Activity</h3>
            <div className="space-y-2">
              {filteredInspections.slice(0, 3).map((ins) => (
                <div key={ins.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                  <div className="min-w-0 pr-2">
                    <span className="font-mono text-slate-800 font-medium">{ins.asset_code}</span>
                    <span className="text-slate-500 ml-1.5 truncate">{ins.severity} severity</span>
                  </div>
                  <span className="font-mono tabular-nums text-slate-600 shrink-0">
                    {ins.observed_condition_score}/100 · {ins.inspection_date}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Vizag District Comparison</h2>
            <button
              type="button"
              onClick={() => onNavigate('digital-twin')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Inspect on Digital Twin
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-3 font-medium">District</th>
                  <th className="py-2 px-3 font-medium text-right">Assets</th>
                  <th className="py-2 px-3 font-medium text-right">Mean Condition</th>
                  <th className="py-2 px-3 font-medium text-right">Drainage Index</th>
                  <th className="py-2 pl-3 font-medium text-right">Open Work Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {districtStats.map((row) => (
                  <tr key={row.district.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-medium text-slate-900">
                      {row.district.name}
                      <span className="text-xs text-slate-400 font-mono ml-1.5">{row.district.code}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{row.assetCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span className={row.meanCond < 55 ? 'text-red-700 font-semibold' : 'text-slate-800'}>
                        {row.meanCond}/100
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.district.drainage_capacity_index}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-700">{row.openWOs}</td>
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
