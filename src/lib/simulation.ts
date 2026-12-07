import type { District, InfraAsset, InfraProject, WorkOrder } from '../types/infra';

export type ScenarioType =
  | 'Heavy Rainfall'
  | 'Drainage Overload'
  | 'Road Deterioration'
  | 'Project Delays'
  | 'Budget Pressure'
  | 'Water Leakage Surge'
  | 'Maintenance Backlog';

export interface ScenarioMetricsSnapshot {
  avgConditionScore: number;
  criticalAssetsCount: number;
  atRiskAssetsCount: number;
  projectedBacklogCost: number;
  delayedProjectsCount: number;
  overdueWorkOrdersCount: number;
}

export interface AffectedAssetDelta {
  asset_id: string;
  asset_code: string;
  name: string;
  district_name: string;
  asset_type: string;
  before_condition: number;
  after_condition: number;
  before_risk: string;
  after_risk: string;
  impact_note: string;
}

export interface ScenarioSimulationOutput {
  before: ScenarioMetricsSnapshot;
  after: ScenarioMetricsSnapshot;
  affectedAssets: AffectedAssetDelta[];
  explanation: string;
}

export function runSyntheticScenarioSimulation(params: {
  scenarioType: ScenarioType;
  intensityPct: number;
  targetDistrictId: string | null;
  districts: District[];
  assets: InfraAsset[];
  projects: InfraProject[];
  workOrders: WorkOrder[];
}): ScenarioSimulationOutput {
  const { scenarioType, intensityPct, targetDistrictId, districts, assets, projects, workOrders } = params;
  const clampedIntensity = Math.max(10, Math.min(100, intensityPct));
  const factor = clampedIntensity / 100;

  const computeSnapshot = (
    assetList: Array<{ condition_score: number; risk_category: string }>,
    projectList: Array<{ status: string }>,
    woList: Array<{ status: string; estimated_cost: number }>
  ): ScenarioMetricsSnapshot => {
    const avg =
      assetList.length > 0
        ? Math.round((assetList.reduce((s, a) => s + a.condition_score, 0) / assetList.length) * 10) / 10
        : 0;
    return {
      avgConditionScore: avg,
      criticalAssetsCount: assetList.filter((a) => a.condition_score < 45).length,
      atRiskAssetsCount: assetList.filter((a) => a.risk_category === 'High' || a.risk_category === 'Severe').length,
      projectedBacklogCost: Math.round(
        woList.filter((w) => w.status !== 'Closed').reduce((s, w) => s + w.estimated_cost, 0)
      ),
      delayedProjectsCount: projectList.filter((p) => p.status === 'Delayed').length,
      overdueWorkOrdersCount: woList.filter((w) => w.status !== 'Closed').length,
    };
  };

  const before = computeSnapshot(assets, projects, workOrders);
  const districtMap = new Map(districts.map((d) => [d.id, d]));

  const simAssets = assets.map((a) => ({ ...a }));
  const simProjects = projects.map((p) => ({ ...p }));
  const simWorkOrders = workOrders.map((w) => ({ ...w }));
  const affectedAssets: AffectedAssetDelta[] = [];

  for (const asset of simAssets) {
    if (targetDistrictId && asset.district_id !== targetDistrictId) continue;

    const district = districtMap.get(asset.district_id);
    const drainFactor = district ? Math.max(0.4, 1 - district.drainage_capacity_index / 140) : 0.6;
    let delta = 0;
    let impactNote = '';

    if (scenarioType === 'Heavy Rainfall' && (asset.asset_type === 'Drainage' || asset.asset_type === 'Road' || asset.asset_type === 'Bridge')) {
      delta = -Math.round((8 + 14 * drainFactor) * factor);
      impactNote = `Simulated stormwater runoff stress (district drainage load multiplier ${drainFactor.toFixed(2)}).`;
    } else if (scenarioType === 'Drainage Overload' && (asset.asset_type === 'Drainage' || asset.asset_type === 'Waste Facility' || asset.asset_type === 'Road')) {
      delta = -Math.round(18 * factor * (asset.asset_type === 'Drainage' ? 1.25 : 0.75));
      impactNote = 'Simulated peak hydraulic surcharge in stormwater culverts and adjacent carriageways.';
    } else if (scenarioType === 'Road Deterioration' && (asset.asset_type === 'Road' || asset.asset_type === 'Bridge')) {
      delta = -Math.round(15 * factor);
      impactNote = 'Simulated accelerated axle-load fatigue and surface cracking.';
    } else if (scenarioType === 'Water Leakage Surge' && (asset.asset_type === 'Water Pipeline' || asset.asset_type === 'Reservoir' || asset.asset_type === 'Hospital')) {
      delta = -Math.round(16 * factor);
      impactNote = 'Simulated pressure drop and joint leakage escalation along trunk mains.';
    } else if (scenarioType === 'Maintenance Backlog' && asset.condition_score < 70) {
      delta = -Math.round(12 * factor);
      impactNote = 'Simulated deferred preventive maintenance compounding existing asset wear.';
    } else if (scenarioType === 'Budget Pressure' && asset.condition_score < 65) {
      delta = -Math.round(9 * factor);
      impactNote = 'Simulated capital deferral reducing routine rehabilitation coverage.';
    }

    if (delta < 0) {
      const beforeCond = asset.condition_score;
      const beforeRisk = asset.risk_category;
      const nextCond = Math.max(12, beforeCond + delta);
      asset.condition_score = nextCond;
      asset.risk_category = nextCond < 40 ? 'Severe' : nextCond < 60 ? 'High' : nextCond < 75 ? 'Moderate' : 'Low';
      affectedAssets.push({
        asset_id: asset.id,
        asset_code: asset.asset_code,
        name: asset.name,
        district_name: asset.district_name,
        asset_type: asset.asset_type,
        before_condition: beforeCond,
        after_condition: nextCond,
        before_risk: beforeRisk,
        after_risk: asset.risk_category,
        impact_note: impactNote,
      });
    }
  }

  // Project and work-order simulation adjustments
  for (const proj of simProjects) {
    if (targetDistrictId && proj.district_id !== targetDistrictId) continue;
    if (scenarioType === 'Project Delays' || scenarioType === 'Budget Pressure' || scenarioType === 'Heavy Rainfall') {
      if (proj.status === 'In Progress' && factor >= 0.4) {
        proj.status = 'Delayed';
      }
    }
  }

  for (const wo of simWorkOrders) {
    if (wo.status !== 'Closed') {
      const bump = scenarioType === 'Budget Pressure' || scenarioType === 'Maintenance Backlog' ? 1 + 0.35 * factor : 1 + 0.15 * factor;
      wo.estimated_cost = Math.round(wo.estimated_cost * bump);
    }
  }

  if (affectedAssets.length > 0 && (scenarioType === 'Maintenance Backlog' || scenarioType === 'Water Leakage Surge' || scenarioType === 'Drainage Overload')) {
    const extraCount = Math.min(4, Math.ceil(affectedAssets.length * 0.3));
    for (let i = 0; i < extraCount; i++) {
      simWorkOrders.push({
        ...simWorkOrders[0],
        id: `sim-wo-${i}`,
        status: 'Requested',
        estimated_cost: Math.round(45000 * factor),
      });
    }
  }

  const after = computeSnapshot(simAssets, simProjects, simWorkOrders);

  return {
    before,
    after,
    affectedAssets: affectedAssets.sort((a, b) => (a.after_condition - a.before_condition) - (b.after_condition - b.before_condition)),
    explanation: `SIMULATION ONLY (DEMO/SYNTHETIC): Evaluated "${scenarioType}" at ${clampedIntensity}% stress intensity${
      targetDistrictId ? ` within ${districtMap.get(targetDistrictId)?.name ?? 'selected district'}` : ' across all Vizag Twin City districts'
    }. Affected ${affectedAssets.length} infrastructure asset(s). Baseline database records remain untouched unless explicitly saved as a scenario report.`,
  };
}
