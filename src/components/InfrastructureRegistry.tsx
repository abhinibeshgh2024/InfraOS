import React, { useMemo, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AssetType, District, InfraAsset } from '../types/infra';

interface InfrastructureRegistryProps {
  assets: InfraAsset[];
  districts: District[];
  globalSearch: string;
  onRefresh: () => Promise<void>;
}

const ASSET_TYPES: AssetType[] = [
  'Road',
  'Bridge',
  'Building',
  'Drainage',
  'Water Pipeline',
  'Reservoir',
  'Streetlight',
  'Public Facility',
  'Waste Facility',
  'School',
  'Hospital',
  'Park',
];

export const InfrastructureRegistry: React.FC<InfrastructureRegistryProps> = ({
  assets,
  districts,
  globalSearch,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [assetCode, setAssetCode] = useState('');
  const [assetType, setAssetType] = useState<AssetType>('Road');
  const [districtId, setDistrictId] = useState(districts[0]?.id ?? '');
  const [ward, setWard] = useState('Ward 1');
  const [locationLabel, setLocationLabel] = useState('');
  const [installYear, setInstallYear] = useState('2022');
  const [estValue, setEstValue] = useState('1200000');
  const [condScore, setCondScore] = useState('76');
  const [criticality, setCriticality] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('Medium');
  const [notes, setNotes] = useState('');

  const q = (search || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return assets.filter((a) => {
      if (typeFilter !== 'ALL' && a.asset_type !== typeFilter) return false;
      if (districtFilter !== 'ALL' && a.district_id !== districtFilter) return false;
      if (
        q &&
        !a.asset_code.toLowerCase().includes(q) &&
        !a.name.toLowerCase().includes(q) &&
        !a.district_name.toLowerCase().includes(q) &&
        !a.location_label.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [assets, typeFilter, districtFilter, q]);

  const handleRegisterAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    if (!name.trim() || !districtId) {
      setError('Asset name and district are required.');
      return;
    }
    try {
      const res = await apiFetch<{ asset_code: string }>('/api/assets', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          asset_code: assetCode.trim() || undefined,
          asset_type: assetType,
          district_id: districtId,
          ward,
          location_label: locationLabel.trim() || 'Municipal Sector',
          installation_year: installYear ? Number(installYear) : null,
          estimated_value: Number(estValue) || 500000,
          condition_score: Number(condScore) || 70,
          criticality,
          notes,
        }),
      });
      setStatusMsg(`Registered asset ${res.asset_code}.`);
      setName('');
      setAssetCode('');
      setLocationLabel('');
      setNotes('');
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register asset.');
    }
  };

  const handleExportCsv = () => {
    const header = [
      'asset_code',
      'name',
      'asset_type',
      'district',
      'ward',
      'installation_year',
      'estimated_value',
      'condition_score',
      'condition_band',
      'criticality',
      'risk_category',
      'lifecycle_status',
    ].join(',');
    const lines = filtered.map((a) =>
      [
        a.asset_code,
        `"${a.name.replace(/"/g, '""')}"`,
        a.asset_type,
        `"${a.district_name}"`,
        a.ward,
        a.installation_year ?? '',
        a.estimated_value,
        a.condition_score,
        a.condition_band,
        a.criticality,
        a.risk_category,
        a.lifecycle_status,
      ].join(',')
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vizag_twin_city_infrastructure_registry.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Infrastructure Registry</h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="px-4 py-2 text-xs font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showForm ? 'Close Form' : 'Register Asset'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}

      {showForm && (
        <form onSubmit={handleRegisterAsset} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Register New Infrastructure Asset</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1">
                Asset Name *
              </label>
              <input
                id="reg-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., MVP Colony East Storm Culvert"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="reg-code" className="block text-xs font-medium text-slate-700 mb-1">
                Unique Asset Code (optional)
              </label>
              <input
                id="reg-code"
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="Auto-generated if blank"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="reg-type" className="block text-xs font-medium text-slate-700 mb-1">
                Asset Type
              </label>
              <select
                id="reg-type"
                value={assetType}
                onChange={(e) => setAssetType(e.target.value as AssetType)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              >
                {ASSET_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="reg-district" className="block text-xs font-medium text-slate-700 mb-1">
                District *
              </label>
              <select
                id="reg-district"
                value={districtId}
                onChange={(e) => setDistrictId(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              >
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="reg-loc" className="block text-xs font-medium text-slate-700 mb-1">
                Location / Corridor
              </label>
              <input
                id="reg-loc"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="e.g., Sector 4 Junction"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="reg-year" className="block text-xs font-medium text-slate-700 mb-1">
                Installation Year
              </label>
              <input
                id="reg-year"
                type="number"
                value={installYear}
                onChange={(e) => setInstallYear(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="reg-val" className="block text-xs font-medium text-slate-700 mb-1">
                Estimated Value (₹)
              </label>
              <input
                id="reg-val"
                type="number"
                value={estValue}
                onChange={(e) => setEstValue(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="reg-cond" className="block text-xs font-medium text-slate-700 mb-1">
                Condition Score (0–100)
              </label>
              <input
                id="reg-cond"
                type="number"
                min={0}
                max={100}
                value={condScore}
                onChange={(e) => setCondScore(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="reg-crit" className="block text-xs font-medium text-slate-700 mb-1">
                Criticality
              </label>
              <select
                id="reg-crit"
                value={criticality}
                onChange={(e) => setCriticality(e.target.value as typeof criticality)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label htmlFor="reg-ward" className="block text-xs font-medium text-slate-700 mb-1">
                Ward
              </label>
              <input
                id="reg-ward"
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="reg-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Notes
              </label>
              <input
                id="reg-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Initial asset baseline remarks"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900"
            >
              Save Asset Record
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by code, asset name, or location..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md bg-slate-50"
          />
        </div>
        <select
          aria-label="Filter registry by type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded-md px-2.5 py-2 bg-slate-50"
        >
          <option value="ALL">All Types ({assets.length})</option>
          {ASSET_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter registry by district"
          value={districtFilter}
          onChange={(e) => setDistrictFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded-md px-2.5 py-2 bg-slate-50"
        >
          <option value="ALL">All Districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {/* Asset Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-3 font-medium">Asset Code</th>
                <th className="py-2.5 px-3 font-medium">Name &amp; Location</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium">District</th>
                <th className="py-2.5 px-3 font-medium text-right">Year</th>
                <th className="py-2.5 px-3 font-medium text-right">Value (₹)</th>
                <th className="py-2.5 px-3 font-medium text-right">Condition</th>
                <th className="py-2.5 px-3 font-medium">Risk &amp; Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {a.asset_code}
                    {a.is_synthetic === 1 && (
                      <div className="text-[10px] font-normal text-slate-400">DEMO/SYNTHETIC</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900">{a.name}</div>
                    <div className="text-xs text-slate-500">
                      {a.ward} · {a.location_label}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{a.asset_type}</td>
                  <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{a.district_name}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {a.installation_year ?? 'Missing'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {a.estimated_value.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    <span
                      className={`font-semibold ${
                        a.condition_score < 45
                          ? 'text-red-700'
                          : a.condition_score < 60
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {a.condition_score}/100 ({a.condition_band})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                    {a.risk_category} · {a.lifecycle_status}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-500">
                    No assets match your current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
