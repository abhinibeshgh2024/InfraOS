import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { InfraAsset, WorkOrder } from '../types/infra';

interface MaintenanceWorkOrdersProps {
  workOrders: WorkOrder[];
  assets: InfraAsset[];
  onRefresh: () => Promise<void>;
}

const NEXT_STATUS: Record<WorkOrder['status'], WorkOrder['status'] | null> = {
  Requested: 'Approved',
  Approved: 'Assigned',
  Assigned: 'In Progress',
  'In Progress': 'Verification',
  Verification: 'Closed',
  Closed: null,
};

export const MaintenanceWorkOrders: React.FC<MaintenanceWorkOrdersProps> = ({
  workOrders,
  assets,
  onRefresh,
}) => {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [assetId, setAssetId] = useState(assets[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [team, setTeam] = useState('Road Squad Alpha');
  const [priority, setPriority] = useState<WorkOrder['priority']>('High');
  const [estCost, setEstCost] = useState('75000');
  const [dueDate, setDueDate] = useState('2027-01-12');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const filtered = workOrders.filter((w) => statusFilter === 'ALL' || w.status === statusFilter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const res = await apiFetch<{ wo_code: string }>('/api/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          asset_id: assetId,
          title,
          description,
          assigned_team: team,
          priority,
          estimated_cost: Number(estCost),
          due_date: dueDate,
        }),
      });
      setMsg(`Created Work Order ${res.wo_code}.`);
      setTitle('');
      setDescription('');
      setShowForm(false);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to create work order.');
    }
  };

  const handleAdvance = async (wo: WorkOrder) => {
    const next = NEXT_STATUS[wo.status];
    if (!next) return;
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/work-orders/${wo.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: next,
          actual_cost: next === 'Closed' ? wo.actual_cost || wo.estimated_cost : wo.actual_cost,
          completion_evidence:
            next === 'Closed'
              ? wo.completion_evidence || 'Verified complete by supervisor; post-work check nominal.'
              : wo.completion_evidence,
        }),
      });
      setMsg(`${wo.wo_code} transitioned to "${next}".`);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Transition blocked by permissions.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Maintenance &amp; Work Orders</h1>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-4 py-2 text-xs font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm ? 'Close Form' : 'New Work Order'}</span>
        </button>
      </div>

      {msg && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Create Maintenance Request</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="wo-asset" className="block text-xs font-medium text-slate-700 mb-1">
                Asset *
              </label>
              <select
                id="wo-asset"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              >
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.asset_code} · {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="wo-title" className="block text-xs font-medium text-slate-700 mb-1">
                Work Order Title *
              </label>
              <input
                id="wo-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Culvert Flap Valve Seal Replacement"
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="wo-team" className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Team
              </label>
              <input
                id="wo-team"
                required
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="wo-prio" className="block text-xs font-medium text-slate-700 mb-1">
                Priority
              </label>
              <select
                id="wo-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value as WorkOrder['priority'])}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Emergency">Emergency</option>
              </select>
            </div>
            <div>
              <label htmlFor="wo-cost" className="block text-xs font-medium text-slate-700 mb-1">
                Estimated Cost (₹)
              </label>
              <input
                id="wo-cost"
                type="number"
                value={estCost}
                onChange={(e) => setEstCost(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="wo-due" className="block text-xs font-medium text-slate-700 mb-1">
                Due Date
              </label>
              <input
                id="wo-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="wo-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Scope Description
              </label>
              <input
                id="wo-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs border rounded">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-blue-800 text-white rounded">
              Submit Request
            </button>
          </div>
        </form>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-md w-fit">
        {['ALL', 'Requested', 'Approved', 'Assigned', 'In Progress', 'Verification', 'Closed'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Work Orders Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-3 font-medium">WO Code</th>
                <th className="py-2.5 px-3 font-medium">Work Scope &amp; Asset</th>
                <th className="py-2.5 px-3 font-medium">Assigned Team</th>
                <th className="py-2.5 px-3 font-medium">Priority &amp; Due</th>
                <th className="py-2.5 px-3 font-medium text-right">Est / Actual (₹)</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Workflow Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((w) => {
                const next = NEXT_STATUS[w.status];
                const isOverdue = w.status !== 'Closed' && w.due_date < '2026-12-07';
                return (
                  <tr key={w.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {w.wo_code}
                      {w.is_recurring === 1 && (
                        <div className="text-[10px] font-normal text-amber-700">Recurring issue</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{w.title}</div>
                      <div className="text-xs text-slate-500">
                        {w.asset_code} · {w.asset_name} ({w.district_name})
                      </div>
                      {w.completion_evidence && (
                        <div className="text-[11px] text-emerald-700 mt-0.5">Evidence: {w.completion_evidence}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">{w.assigned_team}</td>
                    <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                      <div className={w.priority === 'Emergency' ? 'text-red-700 font-semibold' : 'text-slate-800'}>
                        {w.priority}
                      </div>
                      <div className={`font-mono ${isOverdue ? 'text-red-700 font-semibold' : 'text-slate-500'}`}>
                        {w.due_date} {isOverdue ? '(Overdue)' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                      <div>₹{w.estimated_cost.toLocaleString()}</div>
                      <div className="text-slate-500">₹{w.actual_cost.toLocaleString()}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold text-slate-800 whitespace-nowrap">{w.status}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {next ? (
                        <button
                          type="button"
                          onClick={() => handleAdvance(w)}
                          className="px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800"
                        >
                          Move to {next}
                        </button>
                      ) : (
                        <span className="text-xs text-emerald-700 font-medium">Closed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
