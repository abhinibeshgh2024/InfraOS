import React, { useState } from 'react';
import { Plus, Wrench } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { InfraAsset, InspectionRecord } from '../types/infra';

interface MonitoringInspectionsProps {
  inspections: InspectionRecord[];
  assets: InfraAsset[];
  onRefresh: () => Promise<void>;
}

export const MonitoringInspections: React.FC<MonitoringInspectionsProps> = ({
  inspections,
  assets,
  onRefresh,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [assetId, setAssetId] = useState(assets[0]?.id ?? '');
  const [observedScore, setObservedScore] = useState('58');
  const [severity, setSeverity] = useState<InspectionRecord['severity']>('Moderate');
  const [checklist, setChecklist] = useState('Surface integrity, drainage flow, joint alignment');
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState('Schedule preventive maintenance');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleLogInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/inspections', {
        method: 'POST',
        body: JSON.stringify({
          asset_id: assetId,
          observed_condition_score: Number(observedScore),
          severity,
          checklist_summary: checklist,
          notes,
          follow_up_action: followUp,
        }),
      });
      setNotes('');
      setShowForm(false);
      setMsg('Dated inspection recorded. Historical condition timeline preserved without overwriting past entries.');
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to log inspection.');
    }
  };

  const handleRaiseWorkOrder = async (insp: InspectionRecord) => {
    setMsg(null);
    setErr(null);
    try {
      const res = await apiFetch<{ wo_code: string }>('/api/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          asset_id: insp.asset_id,
          source_inspection_id: insp.id,
          title: `Follow-up Repair from Inspection (${insp.inspection_date})`,
          description: `${insp.notes} | Action: ${insp.follow_up_action}`,
          assigned_team: 'Field Response Squad',
          priority: insp.severity === 'Critical' ? 'Emergency' : 'High',
          estimated_cost: 85000,
        }),
      });
      setMsg(`Created Work Order ${res.wo_code} linked to ${insp.asset_code}.`);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not create work order.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Monitoring &amp; Inspections</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-4 py-2 text-xs font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm ? 'Close Form' : 'Record New Inspection'}</span>
        </button>
      </div>

      {msg && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}

      {showForm && (
        <form onSubmit={handleLogInspection} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Log Field Inspection</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ins-asset" className="block text-xs font-medium text-slate-700 mb-1">
                Target Asset *
              </label>
              <select
                id="ins-asset"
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
            <div>
              <label htmlFor="ins-score" className="block text-xs font-medium text-slate-700 mb-1">
                Observed Condition Score (0–100)
              </label>
              <input
                id="ins-score"
                type="number"
                min={0}
                max={100}
                value={observedScore}
                onChange={(e) => setObservedScore(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="ins-sev" className="block text-xs font-medium text-slate-700 mb-1">
                Severity Level
              </label>
              <select
                id="ins-sev"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as InspectionRecord['severity'])}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              >
                <option value="None">None</option>
                <option value="Minor">Minor</option>
                <option value="Moderate">Moderate</option>
                <option value="Major">Major</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="ins-check" className="block text-xs font-medium text-slate-700 mb-1">
                Checklist Summary
              </label>
              <input
                id="ins-check"
                value={checklist}
                onChange={(e) => setChecklist(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ins-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Inspector Observations *
              </label>
              <input
                id="ins-notes"
                required
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Describe visible wear, drainage obstruction, or structural notes"
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="ins-follow" className="block text-xs font-medium text-slate-700 mb-1">
                Recommended Follow-Up
              </label>
              <input
                id="ins-follow"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs border rounded">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-blue-800 text-white rounded">
              Record Inspection
            </button>
          </div>
        </form>
      )}

      {/* Inspection History Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-3 font-medium">Date</th>
                <th className="py-2.5 px-3 font-medium">Asset</th>
                <th className="py-2.5 px-3 font-medium">Inspector &amp; Checklist</th>
                <th className="py-2.5 px-3 font-medium text-right">Observed Score</th>
                <th className="py-2.5 px-3 font-medium">Severity</th>
                <th className="py-2.5 px-3 font-medium text-right">Follow-Up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inspections.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">{i.inspection_date}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-mono text-xs font-semibold text-slate-900">{i.asset_code}</div>
                    <div className="text-xs text-slate-600">
                      {i.asset_name} · {i.district_name}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="text-xs font-medium text-slate-900">{i.inspector_name}</div>
                    <div className="text-xs text-slate-600">{i.checklist_summary}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{i.notes}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {i.observed_condition_score}/100
                  </td>
                  <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        i.severity === 'Critical' || i.severity === 'Major' ? 'text-red-700' : 'text-slate-700'
                      }`}
                    >
                      {i.severity} · {i.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleRaiseWorkOrder(i)}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-300 text-slate-800 rounded hover:bg-slate-100 inline-flex items-center gap-1"
                    >
                      <Wrench className="w-3 h-3" />
                      <span>Raise Work Order</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
