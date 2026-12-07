import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, Sliders } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AssetType, District, PlanningNeed } from '../types/infra';

interface PlanningNeedsProps {
  needs: PlanningNeed[];
  districts: District[];
  onRefresh: () => Promise<void>;
}

export const PlanningNeeds: React.FC<PlanningNeedsProps> = ({ needs, districts, onRefresh }) => {
  const [urgencyW, setUrgencyW] = useState(40);
  const [impactW, setImpactW] = useState(35);
  const [equityW, setEquityW] = useState(25);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [districtId, setDistrictId] = useState(districts[0]?.id ?? '');
  const [assetType, setAssetType] = useState<AssetType>('Drainage');
  const [gapSummary, setGapSummary] = useState('');
  const [beneficiaries, setBeneficiaries] = useState('24000');
  const [estCost, setEstCost] = useState('1450000');
  const [urgencyScore, setUrgencyScore] = useState('8');
  const [impactScore, setImpactScore] = useState('8');
  const [equityScore, setEquityScore] = useState('7');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const weightSum = Math.max(1, urgencyW + impactW + equityW);

  const rankedNeeds = useMemo(() => {
    return needs
      .map((n) => {
        const dynamicScore =
          ((n.urgency_score * urgencyW + n.impact_score * impactW + n.equity_score * equityW) / weightSum) * 10;
        return { ...n, dynamicScore: Math.round(dynamicScore * 10) / 10 };
      })
      .sort((a, b) => b.dynamicScore - a.dynamicScore);
  }, [needs, urgencyW, impactW, equityW, weightSum]);

  const handleSubmitNeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/planning', {
        method: 'POST',
        body: JSON.stringify({
          title,
          district_id: districtId,
          asset_type: assetType,
          service_gap_summary: gapSummary,
          beneficiaries_est: Number(beneficiaries),
          estimated_cost: Number(estCost),
          urgency_score: Number(urgencyScore),
          impact_score: Number(impactScore),
          equity_score: Number(equityScore),
          evidence_ref: evidenceRef || 'Field Assessment',
        }),
      });
      setTitle('');
      setGapSummary('');
      setEvidenceRef('');
      setShowForm(false);
      setMsg('Planning need captured and scored.');
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to create planning need.');
    }
  };

  const handleConvert = async (id: string) => {
    setMsg(null);
    setErr(null);
    try {
      const res = await apiFetch<{ projectCode: string }>(`/api/planning/${id}/convert`, { method: 'POST' });
      setMsg(`Converted planning proposal into Project ${res.projectCode}.`);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Conversion failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Planning &amp; Needs</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-4 py-2 text-xs font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm ? 'Close Form' : 'New Infrastructure Need'}</span>
        </button>
      </div>

      {msg && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}

      {/* Configurable Criteria Weights */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Sliders className="w-4 h-4 text-blue-700" />
            <span>Configurable Prioritisation Criteria Weights</span>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Normalized Weights: Urgency {Math.round((urgencyW / weightSum) * 100)}% · Impact{' '}
            {Math.round((impactW / weightSum) * 100)}% · Equity {Math.round((equityW / weightSum) * 100)}%
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label htmlFor="w-urg" className="block font-medium text-slate-700 mb-1 tabular-nums">
              Urgency / Safety Weight ({urgencyW})
            </label>
            <input
              id="w-urg"
              type="range"
              min={0}
              max={100}
              value={urgencyW}
              onChange={(e) => setUrgencyW(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>
          <div>
            <label htmlFor="w-imp" className="block font-medium text-slate-700 mb-1 tabular-nums">
              Service Impact Weight ({impactW})
            </label>
            <input
              id="w-imp"
              type="range"
              min={0}
              max={100}
              value={impactW}
              onChange={(e) => setImpactW(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>
          <div>
            <label htmlFor="w-eq" className="block font-medium text-slate-700 mb-1 tabular-nums">
              District Equity Weight ({equityW})
            </label>
            <input
              id="w-eq"
              type="range"
              min={0}
              max={100}
              value={equityW}
              onChange={(e) => setEquityW(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>
        </div>
      </section>

      {showForm && (
        <form onSubmit={handleSubmitNeed} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Capture Service Gap &amp; Proposal</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="pn-title" className="block text-xs font-medium text-slate-700 mb-1">
                Proposal Title *
              </label>
              <input
                id="pn-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Madhurawada Ward 4 Water Main Looping"
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="pn-dist" className="block text-xs font-medium text-slate-700 mb-1">
                District
              </label>
              <select
                id="pn-dist"
                value={districtId}
                onChange={(e) => setDistrictId(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              >
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pn-type" className="block text-xs font-medium text-slate-700 mb-1">
                Asset Type
              </label>
              <select
                id="pn-type"
                value={assetType}
                onChange={(e) => setAssetType(e.target.value as AssetType)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              >
                <option value="Drainage">Drainage</option>
                <option value="Road">Road</option>
                <option value="Bridge">Bridge</option>
                <option value="Water Pipeline">Water Pipeline</option>
                <option value="School">School</option>
                <option value="Hospital">Hospital</option>
              </select>
            </div>
            <div>
              <label htmlFor="pn-ben" className="block text-xs font-medium text-slate-700 mb-1">
                Estimated Beneficiaries
              </label>
              <input
                id="pn-ben"
                type="number"
                value={beneficiaries}
                onChange={(e) => setBeneficiaries(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="pn-cost" className="block text-xs font-medium text-slate-700 mb-1">
                Estimated Cost (₹)
              </label>
              <input
                id="pn-cost"
                type="number"
                value={estCost}
                onChange={(e) => setEstCost(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="pn-u" className="block text-xs font-medium text-slate-700 mb-1">
                Subjective Urgency (1–10)
              </label>
              <input
                id="pn-u"
                type="number"
                min={1}
                max={10}
                step="0.5"
                value={urgencyScore}
                onChange={(e) => setUrgencyScore(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="pn-i" className="block text-xs font-medium text-slate-700 mb-1">
                Subjective Impact (1–10)
              </label>
              <input
                id="pn-i"
                type="number"
                min={1}
                max={10}
                step="0.5"
                value={impactScore}
                onChange={(e) => setImpactScore(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="pn-e" className="block text-xs font-medium text-slate-700 mb-1">
                Subjective Equity (1–10)
              </label>
              <input
                id="pn-e"
                type="number"
                min={1}
                max={10}
                step="0.5"
                value={equityScore}
                onChange={(e) => setEquityScore(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pn-gap" className="block text-xs font-medium text-slate-700 mb-1">
                Service Gap &amp; Justification
              </label>
              <input
                id="pn-gap"
                value={gapSummary}
                onChange={(e) => setGapSummary(e.target.value)}
                placeholder="Describe documented demand or service deficit"
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="pn-ev" className="block text-xs font-medium text-slate-700 mb-1">
                Supporting Evidence Ref
              </label>
              <input
                id="pn-ev"
                value={evidenceRef}
                onChange={(e) => setEvidenceRef(e.target.value)}
                placeholder="e.g., INS-2026-AH04"
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs border rounded">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-blue-800 text-white rounded">
              Save Proposal
            </button>
          </div>
        </form>
      )}

      {/* Ranked Needs Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-3 font-medium">Priority Score</th>
                <th className="py-2.5 px-3 font-medium">Proposal &amp; Evidence</th>
                <th className="py-2.5 px-3 font-medium">District / Type</th>
                <th className="py-2.5 px-3 font-medium text-right">Beneficiaries</th>
                <th className="py-2.5 px-3 font-medium text-right">Est. Cost (₹)</th>
                <th className="py-2.5 px-3 font-medium">Criteria Breakdown</th>
                <th className="py-2.5 px-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rankedNeeds.map((n) => (
                <tr key={n.id} className="hover:bg-slate-50">
                  <td className="py-3 px-3 font-mono font-bold text-blue-800 tabular-nums">{n.dynamicScore}</td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900">{n.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{n.service_gap_summary}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Evidence: {n.evidence_ref}</div>
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                    {n.district_name} · {n.asset_type}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                    {n.beneficiaries_est.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                    {n.estimated_cost.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-xs font-mono text-slate-600 whitespace-nowrap">
                    U:{n.urgency_score} / I:{n.impact_score} / E:{n.equity_score}
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    {n.converted_project_id ? (
                      <span className="text-xs font-medium text-emerald-700">Converted to Project</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleConvert(n.id)}
                        className="px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 inline-flex items-center gap-1"
                      >
                        <span>Convert to Project</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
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
