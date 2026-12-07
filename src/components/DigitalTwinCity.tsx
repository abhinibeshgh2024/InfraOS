import React, { useMemo, useState } from 'react';
import { Layers, RotateCcw, Play, Save, X, FileWarning, Wrench, ClipboardCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ScenarioSimulationOutput, ScenarioType } from '../lib/simulation';
import type {
  District,
  InfraAsset,
  InfraProject,
  InspectionRecord,
  ModuleId,
  ScenarioRun,
  WorkOrder,
} from '../types/infra';

interface DigitalTwinCityProps {
  districts: District[];
  assets: InfraAsset[];
  projects: InfraProject[];
  inspections: InspectionRecord[];
  workOrders: WorkOrder[];
  scenarios: ScenarioRun[];
  onRefresh: () => Promise<void>;
  onNavigate: (module: ModuleId) => void;
}

const SCENARIO_TYPES: ScenarioType[] = [
  'Heavy Rainfall',
  'Drainage Overload',
  'Road Deterioration',
  'Project Delays',
  'Budget Pressure',
  'Water Leakage Surge',
  'Maintenance Backlog',
];

export const DigitalTwinCity: React.FC<DigitalTwinCityProps> = ({
  districts,
  assets,
  projects,
  inspections,
  workOrders,
  scenarios,
  onRefresh,
  onNavigate,
}) => {
  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [conditionFilter, setConditionFilter] = useState<string>('ALL');
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [layerMode, setLayerMode] = useState<'all' | 'roads-bridges' | 'water-drainage' | 'civic'>('all');

  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(assets[0]?.id ?? null);
  const [scenarioType, setScenarioType] = useState<ScenarioType>('Heavy Rainfall');
  const [intensityPct, setIntensityPct] = useState<number>(70);
  const [targetDistrictId, setTargetDistrictId] = useState<string>('');
  const [simulation, setSimulation] = useState<ScenarioSimulationOutput | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simMessage, setSimMessage] = useState<string | null>(null);

  const visibleAssets = useMemo(() => {
    return assets.filter((a) => {
      if (districtFilter !== 'ALL' && a.district_id !== districtFilter) return false;
      if (typeFilter !== 'ALL' && a.asset_type !== typeFilter) return false;
      if (conditionFilter !== 'ALL' && a.condition_band !== conditionFilter) return false;
      if (riskFilter !== 'ALL' && a.risk_category !== riskFilter) return false;
      if (layerMode === 'roads-bridges' && a.asset_type !== 'Road' && a.asset_type !== 'Bridge' && a.asset_type !== 'Streetlight') {
        return false;
      }
      if (layerMode === 'water-drainage' && a.asset_type !== 'Drainage' && a.asset_type !== 'Water Pipeline' && a.asset_type !== 'Reservoir') {
        return false;
      }
      if (
        layerMode === 'civic' &&
        !['Building', 'School', 'Hospital', 'Park', 'Public Facility', 'Waste Facility'].includes(a.asset_type)
      ) {
        return false;
      }
      return true;
    });
  }, [assets, districtFilter, typeFilter, conditionFilter, riskFilter, layerMode]);

  const affectedMap = useMemo(() => {
    const m = new Map<string, ScenarioSimulationOutput['affectedAssets'][number]>();
    if (simulation) {
      for (const item of simulation.affectedAssets) {
        m.set(item.asset_id, item);
      }
    }
    return m;
  }, [simulation]);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) ?? null,
    [assets, selectedAssetId]
  );

  const selectedInspections = useMemo(
    () => inspections.filter((i) => i.asset_id === selectedAssetId),
    [inspections, selectedAssetId]
  );

  const selectedWorkOrders = useMemo(
    () => workOrders.filter((w) => w.asset_id === selectedAssetId),
    [workOrders, selectedAssetId]
  );

  const selectedProjects = useMemo(
    () => projects.filter((p) => p.asset_id === selectedAssetId),
    [projects, selectedAssetId]
  );

  const handleRunSimulation = async () => {
    setSimLoading(true);
    setSimMessage(null);
    try {
      const res = await apiFetch<{ simulation: ScenarioSimulationOutput }>('/api/scenarios/simulate', {
        method: 'POST',
        body: JSON.stringify({
          scenarioType,
          intensityPct,
          targetDistrictId: targetDistrictId || null,
        }),
      });
      setSimulation(res.simulation);
    } catch (err) {
      setSimMessage(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimLoading(false);
    }
  };

  const handleSaveScenario = async () => {
    if (!simulation) return;
    try {
      await apiFetch('/api/scenarios/save', {
        method: 'POST',
        body: JSON.stringify({
          name: `${scenarioType} (${intensityPct}%)`,
          scenarioType,
          intensityPct,
          targetDistrictId: targetDistrictId || null,
          before: simulation.before,
          after: simulation.after,
          affectedAssets: simulation.affectedAssets,
          explanation: simulation.explanation,
        }),
      });
      setSimMessage('Saved synthetic scenario report to database.');
      await onRefresh();
    } catch (err) {
      setSimMessage(err instanceof Error ? err.message : 'Could not save scenario report.');
    }
  };

  const handleResetBaseline = () => {
    setSimulation(null);
    setSimMessage('Simulation overlay cleared. Showing stored baseline records.');
  };

  const conditionColor = (score: number) => {
    if (score >= 75) return '#16a34a';
    if (score >= 55) return '#2563eb';
    if (score >= 40) return '#d97706';
    return '#dc2626';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">Vizag Twin City · DEMO/SYNTHETIC</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">Digital Twin City</h1>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Layers className="w-4 h-4 text-blue-700" />
          <span className="tabular-nums">{visibleAssets.length} of {assets.length} mapped assets visible</span>
        </div>
      </div>

      {/* Filters & Layer Switcher */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {[
            { id: 'all', label: 'All Layers' },
            { id: 'roads-bridges', label: 'Transport & Lighting' },
            { id: 'water-drainage', label: 'Water & Drainage' },
            { id: 'civic', label: 'Civic Facilities' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setLayerMode(tab.id as typeof layerMode)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                layerMode === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter map by district"
          value={districtFilter}
          onChange={(e) => setDistrictFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50"
        >
          <option value="ALL">All Districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter map by asset type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50"
        >
          <option value="ALL">All Asset Types</option>
          {Array.from(new Set(assets.map((a) => a.asset_type))).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter map by condition band"
          value={conditionFilter}
          onChange={(e) => setConditionFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50"
        >
          <option value="ALL">All Conditions</option>
          <option value="Good">Good</option>
          <option value="Fair">Fair</option>
          <option value="Poor">Poor</option>
          <option value="Critical">Critical</option>
        </select>

        <select
          aria-label="Filter map by risk category"
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50"
        >
          <option value="ALL">All Risk Levels</option>
          <option value="Low">Low</option>
          <option value="Moderate">Moderate</option>
          <option value="High">High</option>
          <option value="Severe">Severe</option>
        </select>
      </div>

      {/* Main Split: Interactive Map + Connected Asset Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-medium text-slate-700">Schematic GIS Map</div>
            {simulation && (
              <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                SIMULATION: {scenarioType}
              </span>
            )}
          </div>

          <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-100">
            <svg
              viewBox="0 0 980 640"
              className="w-full h-auto block"
              role="img"
              aria-label="Interactive Vizag Twin City schematic map"
              data-testid="vizag-twin-map"
            >
              {/* Basin background & Meghadrigedda River + Vizag Bay */}
              <rect x="0" y="0" width="980" height="640" fill="#f1f5f9" />
              {/* Schematic grid */}
              {Array.from({ length: 12 }, (_, i) => (
                <line
                  key={`gx-${i}`}
                  x1={i * 85}
                  y1="0"
                  x2={i * 85}
                  y2="640"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
              ))}
              {Array.from({ length: 8 }, (_, i) => (
                <line
                  key={`gy-${i}`}
                  x1="0"
                  y1={i * 85}
                  x2="980"
                  y2={i * 85}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
              ))}

              {/* Synthetic River & Harbor */}
              <path
                d="M 20 340 C 210 300, 310 430, 520 385 C 690 350, 820 310, 980 340 L 980 385 C 820 355, 690 395, 520 430 C 310 475, 210 345, 20 385 Z"
                fill="#bae6fd"
                stroke="#7dd3fc"
                strokeWidth="1.5"
              />
              <text x="160" y="368" fontSize="11" fill="#0369a1" fontWeight="600">
                Meghadrigedda &amp; Harbour Basin (Synthetic)
              </text>

              {/* 6 District Zones */}
              {districts.map((d) => (
                <g key={d.id}>
                  <rect
                    x={d.map_x}
                    y={d.map_y}
                    width={d.map_w}
                    height={d.map_h}
                    rx="6"
                    fill={d.color_hex}
                    fillOpacity="0.08"
                    stroke={d.color_hex}
                    strokeOpacity="0.45"
                    strokeWidth="1.5"
                  />
                  <text
                    x={d.map_x + 10}
                    y={d.map_y + 20}
                    fontSize="12"
                    fontWeight="700"
                    fill="#1e293b"
                  >
                    {d.name} ({d.code})
                  </text>
                </g>
              ))}

              {/* Schematic Arterial Corridors */}
              <path d="M 165 165 L 450 265 L 720 260 L 855 385" fill="none" stroke="#64748b" strokeWidth="3" strokeDasharray="6 4" />
              <path d="M 315 395 L 450 265 L 495 105" fill="none" stroke="#475569" strokeWidth="3" />
              <path d="M 450 265 L 790 515" fill="none" stroke="#64748b" strokeWidth="2.5" />

              {/* Interactive Asset Nodes */}
              {visibleAssets.map((asset) => {
                const simHit = affectedMap.get(asset.id);
                const displayScore = simHit ? simHit.after_condition : asset.condition_score;
                const isSelected = asset.id === selectedAssetId;
                const fill = conditionColor(displayScore);
                return (
                  <g
                    key={asset.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedAssetId(asset.id)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Select asset ${asset.asset_code} ${asset.name}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedAssetId(asset.id);
                    }}
                  >
                    {isSelected && (
                      <circle cx={asset.map_x} cy={asset.map_y} r="17" fill="none" stroke="#0f172a" strokeWidth="2.5" />
                    )}
                    {simHit && (
                      <circle
                        cx={asset.map_x}
                        cy={asset.map_y}
                        r="14"
                        fill="none"
                        stroke="#dc2626"
                        strokeWidth="2"
                        strokeDasharray="3 2"
                      />
                    )}
                    {/* 2.5D extruded plinth shadow */}
                    <polygon
                      points={`${asset.map_x - 8},${asset.map_y + 4} ${asset.map_x + 8},${asset.map_y + 4} ${asset.map_x + 11},${asset.map_y + 9} ${asset.map_x - 5},${asset.map_y + 9}`}
                      fill="#0f172a"
                      fillOpacity="0.22"
                    />
                    <circle cx={asset.map_x} cy={asset.map_y} r="9" fill={fill} stroke="#ffffff" strokeWidth="2" />
                    <text
                      x={asset.map_x + 12}
                      y={asset.map_y + 4}
                      fontSize="10"
                      fontFamily="monospace"
                      fontWeight={isSelected ? '700' : '500'}
                      fill="#0f172a"
                    >
                      {asset.asset_code}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Map Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Good
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" /> Fair
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" /> Poor
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> Critical
            </span>
          </div>
        </div>

        {/* Connected Asset Detail Inspector */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col">
          {selectedAsset ? (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {selectedAsset.asset_code} · DEMO/SYNTHETIC
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-0.5">{selectedAsset.name}</h2>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {selectedAsset.asset_type} · {selectedAsset.district_name} · {selectedAsset.ward}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAssetId(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Close asset detail panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 py-3 border-b border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500">Condition Score</span>
                  <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                    {affectedMap.get(selectedAsset.id)
                      ? `${affectedMap.get(selectedAsset.id)!.after_condition}/100 (Sim)`
                      : `${selectedAsset.condition_score}/100`}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Criticality / Risk</span>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedAsset.criticality} / {selectedAsset.risk_category}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Estimated Value</span>
                  <div className="font-mono font-medium text-slate-900 tabular-nums">
                    ₹{selectedAsset.estimated_value.toLocaleString()}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Lifecycle Status</span>
                  <div className="font-medium text-slate-900">{selectedAsset.lifecycle_status}</div>
                </div>
              </div>

              <div className="py-3 space-y-3 text-xs flex-1 overflow-y-auto max-h-96">
                <p className="text-slate-600 leading-relaxed">{selectedAsset.notes}</p>

                <div>
                  <div className="font-semibold text-slate-800 mb-1 flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5 text-blue-700" />
                    <span>Inspection History ({selectedInspections.length})</span>
                  </div>
                  {selectedInspections.length === 0 ? (
                    <p className="text-slate-500">No inspections recorded yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedInspections.map((i) => (
                        <li key={i.id} className="p-2 rounded bg-slate-50 border border-slate-100">
                          <div className="flex justify-between font-medium text-slate-800">
                            <span>{i.inspection_date}</span>
                            <span className="font-mono tabular-nums">{i.observed_condition_score}/100 · {i.severity}</span>
                          </div>
                          <div className="text-slate-600 mt-0.5">{i.notes}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <div className="font-semibold text-slate-800 mb-1 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-blue-700" />
                    <span>Maintenance Work Orders ({selectedWorkOrders.length})</span>
                  </div>
                  {selectedWorkOrders.length === 0 ? (
                    <p className="text-slate-500">No linked work orders.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedWorkOrders.map((w) => (
                        <li key={w.id} className="p-2 rounded bg-slate-50 border border-slate-100">
                          <div className="flex justify-between font-medium text-slate-800">
                            <span className="font-mono">{w.wo_code}</span>
                            <span>{w.status}</span>
                          </div>
                          <div className="text-slate-600 mt-0.5">{w.title}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {selectedProjects.length > 0 && (
                  <div>
                    <div className="font-semibold text-slate-800 mb-1">
                      Associated Capital Projects ({selectedProjects.length})
                    </div>
                    {selectedProjects.map((p) => (
                      <div key={p.id} className="p-2 rounded bg-slate-50 border border-slate-100">
                        <div className="font-mono font-medium text-slate-900">
                          {p.project_code} · {p.status}
                        </div>
                        <div className="text-slate-600">{p.title}</div>
                        <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                          Spend ₹{p.actual_expenditure.toLocaleString()} / ₹{p.approved_budget.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('inspections')}
                  className="flex-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800"
                >
                  Log Inspection
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('computer-vision')}
                  className="flex-1 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 rounded hover:bg-slate-50"
                >
                  Run Vision Check
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-500 text-sm">
              Select any asset node on the Vizag Twin City map to inspect its connected InfraOS lifecycle records.
            </div>
          )}
        </div>
      </div>

      {/* Synthetic Scenario Simulation Engine */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Scenario Simulation</h2>
            <p className="text-xs text-slate-500 mt-0.5">Simulations only — baseline data stays unchanged.</p>
          </div>
          {simulation && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveScenario}
                className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Scenario Report</span>
              </button>
              <button
                type="button"
                onClick={handleResetBaseline}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded hover:bg-slate-50 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Baseline</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-4 items-end">
          <div>
            <label htmlFor="scn-type" className="block text-xs font-medium text-slate-700 mb-1">
              Scenario Event
            </label>
            <select
              id="scn-type"
              value={scenarioType}
              onChange={(e) => setScenarioType(e.target.value as ScenarioType)}
              className="w-full text-sm border border-slate-200 rounded-md px-3 py-2 bg-slate-50"
            >
              {SCENARIO_TYPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="scn-district" className="block text-xs font-medium text-slate-700 mb-1">
              Target Scope
            </label>
            <select
              id="scn-district"
              value={targetDistrictId}
              onChange={(e) => setTargetDistrictId(e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-md px-3 py-2 bg-slate-50"
            >
              <option value="">All Vizag Districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="scn-intensity" className="block text-xs font-medium text-slate-700 mb-1 tabular-nums">
              Stress Intensity: {intensityPct}%
            </label>
            <input
              id="scn-intensity"
              type="range"
              min={15}
              max={100}
              step={5}
              value={intensityPct}
              onChange={(e) => setIntensityPct(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          <button
            type="button"
            disabled={simLoading}
            onClick={handleRunSimulation}
            className="px-4 py-2 text-sm font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>{simLoading ? 'Running Simulation...' : 'Run Simulation'}</span>
          </button>
        </div>

        {simMessage && (
          <div className="mt-3 text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded px-3 py-2">
            {simMessage}
          </div>
        )}

        {simulation && (
          <div className="mt-5 space-y-4">
            <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <FileWarning className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{simulation.explanation}</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                {
                  label: 'Mean Condition Score',
                  before: `${simulation.before.avgConditionScore}`,
                  after: `${simulation.after.avgConditionScore}`,
                },
                {
                  label: 'Critical Assets (<45)',
                  before: `${simulation.before.criticalAssetsCount}`,
                  after: `${simulation.after.criticalAssetsCount}`,
                },
                {
                  label: 'Delayed Projects',
                  before: `${simulation.before.delayedProjectsCount}`,
                  after: `${simulation.after.delayedProjectsCount}`,
                },
                {
                  label: 'Projected Backlog Cost',
                  before: `₹${simulation.before.projectedBacklogCost.toLocaleString()}`,
                  after: `₹${simulation.after.projectedBacklogCost.toLocaleString()}`,
                },
              ].map((m) => (
                <div key={m.label} className="p-3 border border-slate-200 rounded-md bg-slate-50">
                  <div className="text-xs text-slate-500">{m.label}</div>
                  <div className="mt-1 text-sm font-mono tabular-nums">
                    <span className="text-slate-600">{m.before}</span>
                    <span className="mx-1.5 text-slate-400">→</span>
                    <span className="font-bold text-red-700">{m.after}</span>
                  </div>
                </div>
              ))}
            </div>

            {simulation.affectedAssets.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Asset</th>
                      <th className="py-2 px-3">District</th>
                      <th className="py-2 px-3 text-right">Before</th>
                      <th className="py-2 px-3 text-right">After (Sim)</th>
                      <th className="py-2 pl-3">Simulated Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {simulation.affectedAssets.slice(0, 8).map((a) => (
                      <tr key={a.asset_id}>
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          <span className="font-mono">{a.asset_code}</span> · {a.name}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{a.district_name}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{a.before_condition}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-red-700 font-semibold">
                          {a.after_condition} ({a.after_risk})
                        </td>
                        <td className="py-2 pl-3 text-slate-600">{a.impact_note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {scenarios.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Saved Simulation Reports ({scenarios.length})</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {scenarios.slice(0, 4).map((sc) => (
                <div key={sc.id} className="p-2.5 rounded border border-slate-200 bg-slate-50">
                  <div className="font-medium text-slate-900">
                    {sc.name} · {sc.created_at.slice(0, 10)}
                  </div>
                  <div className="text-slate-600 mt-0.5 truncate">{sc.explanation}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
