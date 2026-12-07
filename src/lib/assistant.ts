import type {
  AuthUser,
  CVJob,
  District,
  FinanceTransaction,
  InfraAsset,
  InfraProject,
  InspectionRecord,
  MLModelRecord,
  ScenarioRun,
  WorkOrder,
} from '../types/infra';

export type AgentName =
  | 'Data Agent'
  | 'Analytics Agent'
  | 'Project Agent'
  | 'Asset Agent'
  | 'Finance Agent'
  | 'GIS Agent'
  | 'Vision Agent'
  | 'Reporting Agent'
  | 'Workflow Agent';

export interface AssistantSection {
  epistemicLabel:
    | 'Verified Fact'
    | 'Calculated Metric'
    | 'Estimate'
    | 'Model Output'
    | 'Simulation'
    | 'Recommendation';
  title: string;
  body: string;
  evidenceRefs: string[];
}

export interface AssistantDraftAction {
  actionType: 'Approve Work Order' | 'Budget Reallocation' | 'Assign Contractor' | 'Close Work Order';
  targetEntityType: string;
  targetEntityId: string;
  summary: string;
  payload: Record<string, unknown>;
}

export interface AssistantResponse {
  agent: AgentName;
  query: string;
  sections: AssistantSection[];
  draftAction?: AssistantDraftAction;
  scopeNotice: string;
}

export interface AssistantContext {
  user: AuthUser;
  districts: District[];
  assets: InfraAsset[];
  projects: InfraProject[];
  inspections: InspectionRecord[];
  workOrders: WorkOrder[];
  transactions: FinanceTransaction[];
  models: MLModelRecord[];
  cvJobs: CVJob[];
  scenarios: ScenarioRun[];
}

export function routeAgent(query: string, explicitAgent?: AgentName): AgentName {
  if (explicitAgent) return explicitAgent;
  const q = query.toLowerCase();
  if (q.includes('pothole') || q.includes('crack') || q.includes('vision') || q.includes('image') || q.includes('photo')) {
    return 'Vision Agent';
  }
  if (q.includes('budget') || q.includes('cost') || q.includes('spend') || q.includes('finance') || q.includes('variance')) {
    return 'Finance Agent';
  }
  if (q.includes('project') || q.includes('milestone') || q.includes('delay') || q.includes('contractor')) {
    return 'Project Agent';
  }
  if (q.includes('district') || q.includes('map') || q.includes('gis') || q.includes('spatial') || q.includes('flood')) {
    return 'GIS Agent';
  }
  if (q.includes('model') || q.includes('ml') || q.includes('dataset') || q.includes('missing') || q.includes('clean')) {
    return 'Data Agent';
  }
  if (q.includes('approve') || q.includes('assign') || q.includes('close') || q.includes('work order') || q.includes('workflow')) {
    return 'Workflow Agent';
  }
  if (q.includes('report') || q.includes('briefing') || q.includes('summary')) {
    return 'Reporting Agent';
  }
  if (q.includes('trend') || q.includes('correlation') || q.includes('analytics')) {
    return 'Analytics Agent';
  }
  return 'Asset Agent';
}

export function runScopedAssistant(query: string, ctx: AssistantContext, explicitAgent?: AgentName): AssistantResponse {
  const agent = routeAgent(query, explicitAgent);
  const q = query.toLowerCase();
  const sections: AssistantSection[] = [];
  let draftAction: AssistantDraftAction | undefined;

  const scopeNotice = `Scoped to organization "${ctx.user.org_name}" under role "${ctx.user.role}". Local deterministic engine only (no external LLM/API key).`;

  const criticalAssets = ctx.assets.filter((a) => a.condition_score < 50 || a.risk_category === 'Severe' || a.risk_category === 'High');
  const openWOs = ctx.workOrders.filter((w) => w.status !== 'Closed');
  const delayedProjects = ctx.projects.filter((p) => p.status === 'Delayed');

  if (agent === 'Finance Agent') {
    if (!ctx.user.permissions.includes('finance:read') && !ctx.user.permissions.includes('*')) {
      return {
        agent,
        query,
        scopeNotice,
        sections: [
          {
            epistemicLabel: 'Verified Fact',
            title: 'Permission Check Denied',
            body: `Role "${ctx.user.role}" does not hold finance:read permission. Financial ledger metrics are withheld.`,
            evidenceRefs: ['RBAC Policy'],
          },
        ],
      };
    }

    const totalApproved = ctx.projects.reduce((s, p) => s + p.approved_budget, 0);
    const totalActual = ctx.projects.reduce((s, p) => s + p.actual_expenditure, 0);
    const utilization = totalApproved > 0 ? Math.round((totalActual / totalApproved) * 1000) / 10 : 0;

    sections.push({
      epistemicLabel: 'Calculated Metric',
      title: 'Portfolio Budget Utilisation',
      body: `Across ${ctx.projects.length} stored projects in ${ctx.user.org_name}, approved budgets total ₹${totalApproved.toLocaleString()} against actual expenditure of ₹${totalActual.toLocaleString()} (${utilization}% utilised).`,
      evidenceRefs: ctx.projects.slice(0, 4).map((p) => p.project_code),
    });

    const overBudget = ctx.projects.filter((p) => p.actual_expenditure > p.approved_budget * 0.9);
    if (overBudget.length > 0) {
      sections.push({
        epistemicLabel: 'Recommendation',
        title: 'Near-Ceiling Budget Review',
        body: `${overBudget.length} project(s) exceed 90% budget consumption (${overBudget.map((p) => p.project_code).join(', ')}). Recommend Finance Officer variance audit before additional commitments.`,
        evidenceRefs: overBudget.map((p) => p.project_code),
      });
    }
  } else if (agent === 'Project Agent') {
    sections.push({
      epistemicLabel: 'Verified Fact',
      title: 'Active & Delayed Project Inventory',
      body: `${ctx.projects.length} projects are recorded: ${delayedProjects.length} marked Delayed (${delayedProjects.map((p) => `${p.project_code}: ${p.title}`).join('; ') || 'none'}).`,
      evidenceRefs: ctx.projects.map((p) => p.project_code),
    });
    const avgProgress =
      ctx.projects.length > 0
        ? Math.round((ctx.projects.reduce((s, p) => s + p.progress_pct, 0) / ctx.projects.length) * 10) / 10
        : 0;
    sections.push({
      epistemicLabel: 'Calculated Metric',
      title: 'Mean Schedule Progress',
      body: `Average completion across portfolio projects is ${avgProgress}%.`,
      evidenceRefs: ctx.projects.slice(0, 5).map((p) => p.project_code),
    });
  } else if (agent === 'Vision Agent') {
    const pending = ctx.cvJobs.filter((c) => c.reviewer_status === 'Pending Review');
    const confirmed = ctx.cvJobs.filter((c) => c.reviewer_status === 'Confirmed');
    sections.push({
      epistemicLabel: 'Model Output',
      title: 'Computer Vision Queue Summary',
      body: `${ctx.cvJobs.length} local CV jobs logged (${pending.length} pending human review, ${confirmed.length} confirmed). All CV detections are preliminary visual observations requiring civil engineer review.`,
      evidenceRefs: ctx.cvJobs.slice(0, 4).map((c) => c.asset_code),
    });
  } else if (agent === 'GIS Agent') {
    const byDistrict = ctx.districts.map((d) => {
      const distAssets = ctx.assets.filter((a) => a.district_id === d.id);
      const avgCond = distAssets.length
        ? Math.round((distAssets.reduce((s, a) => s + a.condition_score, 0) / distAssets.length) * 10) / 10
        : 0;
      return `${d.name}: ${distAssets.length} assets, mean condition ${avgCond}/100, drainage index ${d.drainage_capacity_index}`;
    });
    sections.push({
      epistemicLabel: 'Calculated Metric',
      title: 'District Spatial Condition Comparison',
      body: byDistrict.join(' | '),
      evidenceRefs: ctx.districts.map((d) => d.code),
    });
    if (ctx.scenarios.length > 0) {
      const latest = ctx.scenarios[0];
      sections.push({
        epistemicLabel: 'Simulation',
        title: `Latest Recorded Synthetic Scenario: ${latest.name}`,
        body: latest.explanation,
        evidenceRefs: [latest.id],
      });
    }
  } else if (agent === 'Data Agent' || agent === 'Analytics Agent') {
    const registeredModels = ctx.models.filter((m) => m.status === 'Registered');
    sections.push({
      epistemicLabel: 'Verified Fact',
      title: 'Registered Local ML Models',
      body:
        registeredModels.length > 0
          ? `${registeredModels.length} local model(s) registered: ${registeredModels.map((m) => `${m.name} v${m.version} (${m.algorithm})`).join('; ')}.`
          : 'No ML models are currently registered in production status.',
      evidenceRefs: registeredModels.map((m) => `${m.name}@${m.version}`),
    });
    const missingInstallYears = ctx.assets.filter((a) => a.installation_year === null).length;
    sections.push({
      epistemicLabel: 'Calculated Metric',
      title: 'Asset Register Completeness Check',
      body: `Out of ${ctx.assets.length} asset records, ${missingInstallYears} record(s) have missing installation_year values (intentionally preserved for data-cleaning verification).`,
      evidenceRefs: ['Asset Register'],
    });
  } else if (agent === 'Workflow Agent') {
    const requested = ctx.workOrders.filter((w) => w.status === 'Requested');
    sections.push({
      epistemicLabel: 'Verified Fact',
      title: 'Open Work Orders Awaiting Action',
      body: `${openWOs.length} open work orders exist; ${requested.length} remain in "Requested" status awaiting human approval.`,
      evidenceRefs: openWOs.slice(0, 5).map((w) => w.wo_code),
    });

    if (requested.length > 0 && (q.includes('approve') || q.includes('draft') || q.includes('priorit'))) {
      const target = requested[0];
      draftAction = {
        actionType: 'Approve Work Order',
        targetEntityType: 'work_order',
        targetEntityId: target.id,
        summary: `Draft approval for ${target.wo_code} (${target.title} on ${target.asset_code}, est. ₹${target.estimated_cost.toLocaleString()})`,
        payload: { nextStatus: 'Approved', wo_code: target.wo_code },
      };
      sections.push({
        epistemicLabel: 'Recommendation',
        title: 'Human-in-the-Loop Draft Prepared',
        body: `Prepared approval draft for ${target.wo_code}. This assistant cannot commit state changes directly; an authorized user must click Approve in the Approval Queue.`,
        evidenceRefs: [target.wo_code],
      });
    }
  } else {
    // Asset Agent or Reporting Agent
    const matched = ctx.assets.filter(
      (a) =>
        q.includes(a.asset_code.toLowerCase()) ||
        q.includes(a.name.toLowerCase()) ||
        q.includes(a.district_name.toLowerCase())
    );
    const focus = matched.length > 0 ? matched.slice(0, 4) : criticalAssets.slice(0, 4);
    sections.push({
      epistemicLabel: 'Verified Fact',
      title: matched.length > 0 ? 'Matched Asset Records' : 'Priority High-Risk / Critical Assets',
      body:
        focus.length > 0
          ? focus
              .map(
                (a) =>
                  `${a.asset_code} (${a.name}, ${a.district_name}): Condition ${a.condition_score}/100 [${a.condition_band}], Risk ${a.risk_category}, Status ${a.lifecycle_status}`
              )
              .join(' | ')
          : 'No matching critical assets found.',
      evidenceRefs: focus.map((a) => a.asset_code),
    });
    sections.push({
      epistemicLabel: 'Calculated Metric',
      title: 'Operational Snapshot',
      body: `Total assets: ${ctx.assets.length} | Open work orders: ${openWOs.length} | Inspections logged: ${ctx.inspections.length} | Delayed projects: ${delayedProjects.length}.`,
      evidenceRefs: ['Vizag Twin City DB'],
    });
  }

  return {
    agent,
    query,
    sections,
    draftAction,
    scopeNotice,
  };
}
