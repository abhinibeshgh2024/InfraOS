export type ModuleId =
  | 'overview'
  | 'digital-twin'
  | 'registry'
  | 'planning'
  | 'projects'
  | 'inspections'
  | 'maintenance'
  | 'finance'
  | 'reports'
  | 'assistant'
  | 'computer-vision'
  | 'admin';

export type UserRole =
  | 'System Administrator'
  | 'ML & CV Trainer'
  | 'Chief Municipal Engineer'
  | 'Project Manager'
  | 'Field Inspector'
  | 'Finance Officer'
  | 'Data & ML Analyst'
  | 'Public Viewer';

export type AssetType =
  | 'Road'
  | 'Bridge'
  | 'Building'
  | 'Drainage'
  | 'Water Pipeline'
  | 'Reservoir'
  | 'Streetlight'
  | 'Public Facility'
  | 'Waste Facility'
  | 'School'
  | 'Hospital'
  | 'Park';

export type ConditionBand = 'Good' | 'Fair' | 'Poor' | 'Critical';
export type RiskCategory = 'Low' | 'Moderate' | 'High' | 'Severe';
export type LifecycleStatus = 'Operational' | 'Under Maintenance' | 'Under Construction' | 'Decommissioned' | 'Planned';

export interface AuthUser {
  id: string;
  org_id: string;
  org_name: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  permissions: string[];
}

export interface District {
  id: string;
  org_id: string;
  name: string;
  code: string;
  ward_count: number;
  population_est: number;
  area_sq_km: number;
  drainage_capacity_index: number;
  map_x: number;
  map_y: number;
  map_w: number;
  map_h: number;
  color_hex: string;
  is_synthetic: number;
}

export interface InfraAsset {
  id: string;
  org_id: string;
  asset_code: string;
  name: string;
  asset_type: AssetType;
  district_id: string;
  district_name: string;
  ward: string;
  location_label: string;
  ownership: string;
  installation_year: number | null;
  estimated_value: number;
  condition_score: number; // 0-100
  condition_band: ConditionBand;
  criticality: 'Low' | 'Medium' | 'High' | 'Critical';
  risk_category: RiskCategory;
  lifecycle_status: LifecycleStatus;
  length_km: number | null;
  map_x: number; // schematic 0..1000
  map_y: number; // schematic 0..640
  last_inspected_at: string | null;
  notes: string;
  is_synthetic: number;
  created_at: string;
}

export interface PlanningNeed {
  id: string;
  org_id: string;
  title: string;
  district_id: string;
  district_name: string;
  asset_type: AssetType;
  service_gap_summary: string;
  beneficiaries_est: number;
  estimated_cost: number;
  urgency_score: number; // 1-10 subjective criteria
  impact_score: number; // 1-10 subjective criteria
  equity_score: number; // 1-10 subjective criteria
  computed_priority_score: number;
  evidence_ref: string;
  status: 'Draft' | 'Under Review' | 'Approved for Project' | 'Deferred';
  converted_project_id: string | null;
  is_synthetic: number;
  created_at: string;
}

export interface ProjectMilestone {
  id: string;
  project_id: string;
  title: string;
  due_date: string;
  status: 'Pending' | 'In Progress' | 'Completed' | 'Delayed';
  completion_pct: number;
}

export interface InfraProject {
  id: string;
  org_id: string;
  project_code: string;
  title: string;
  district_id: string;
  district_name: string;
  asset_id: string | null;
  contractor_name: string;
  status: 'Proposed' | 'Approved' | 'In Progress' | 'Delayed' | 'Completed' | 'Closed';
  planned_budget: number;
  approved_budget: number;
  committed_amount: number;
  actual_expenditure: number;
  progress_pct: number;
  start_date: string;
  target_end_date: string;
  actual_end_date: string | null;
  risk_level: RiskCategory;
  approval_history: string;
  change_requests_notes: string;
  milestones?: ProjectMilestone[];
  is_synthetic: number;
}

export interface InspectionRecord {
  id: string;
  org_id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  district_name: string;
  inspector_name: string;
  inspection_date: string;
  status: 'Scheduled' | 'Completed' | 'Follow-up Required';
  observed_condition_score: number;
  severity: 'None' | 'Minor' | 'Moderate' | 'Major' | 'Critical';
  checklist_summary: string;
  notes: string;
  follow_up_action: string;
  evidence_label: string;
  is_synthetic: number;
}

export interface WorkOrder {
  id: string;
  org_id: string;
  wo_code: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  district_name: string;
  source_inspection_id: string | null;
  source_cv_job_id: string | null;
  title: string;
  description: string;
  assigned_team: string;
  priority: 'Low' | 'Medium' | 'High' | 'Emergency';
  status: 'Requested' | 'Approved' | 'Assigned' | 'In Progress' | 'Verification' | 'Closed';
  due_date: string;
  estimated_cost: number;
  actual_cost: number;
  is_recurring: number;
  completion_evidence: string;
  is_synthetic: number;
  created_at: string;
}

export interface FinanceTransaction {
  id: string;
  org_id: string;
  project_id: string | null;
  work_order_id: string | null;
  asset_id: string | null;
  district_name: string;
  contractor_name: string;
  category: 'Capital Works' | 'Routine Maintenance' | 'Emergency Repair' | 'Inspection & Survey';
  stage: 'Planned Estimate' | 'Approved Budget' | 'Committed' | 'Actual Spend';
  amount: number;
  tx_date: string;
  reference_note: string;
  is_synthetic: number;
}

export interface DatasetRecord {
  id: string;
  org_id: string;
  name: string;
  source_type: 'System Export' | 'CSV Upload' | 'Synthetic Seed';
  row_count: number;
  column_count: number;
  columns_json: string;
  rows_json: string;
  cleaning_log: string;
  status: 'Raw' | 'Validated' | 'Cleaned' | 'Approved';
  created_by: string;
  created_at: string;
}

export interface MLModelRecord {
  id: string;
  org_id: string;
  name: string;
  version: string;
  task_type: 'Regression (Maintenance Cost)' | 'Regression (Condition Score)' | 'Classification (High Risk Asset)';
  algorithm: string;
  dataset_id: string;
  target_column: string;
  feature_columns: string[];
  train_size: number;
  test_size: number;
  metrics_json: string;
  training_logs: string;
  limitations: string;
  status: 'Candidate' | 'Registered' | 'Deactivated';
  trained_by: string;
  trained_at: string;
}

export interface CVDetectionBox {
  label: string;
  confidence: number;
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  severity: 'Low' | 'Moderate' | 'Severe';
}

export interface CVJob {
  id: string;
  org_id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  media_name: string;
  media_type: 'image' | 'video-frame';
  task_type: 'Pothole Detection' | 'Road Surface Distress' | 'Visible Crack Identification' | 'Temporal Visual Comparison';
  model_name: string;
  model_version: string;
  is_demo_sample: number;
  detections_json: string;
  summary_note: string;
  limitations: string;
  reviewer_status: 'Pending Review' | 'Confirmed' | 'Rejected' | 'Edited';
  reviewer_notes: string;
  linked_inspection_id: string | null;
  linked_work_order_id: string | null;
  processed_at: string;
}

export interface CVTrainingSample {
  id: string;
  labelName: string;
  surfaceClass: 'pothole' | 'crack' | 'clean';
  hasDistress: 0 | 1;
  edgeDensityPct: number;
  darkPatchRatioPct: number;
  localContrast: number;
  textureRoughness: number;
  source: 'Synthetic Calibration' | 'Uploaded Image';
}

export interface CVModelConfig {
  edgeThreshold: number;
  darkFactor: number;
  edgeWeight: number;
  darkWeight: number;
  scoreCutoff: number;
  weights: {
    bias: number;
    edgeDensity: number;
    darkRatio: number;
    localContrast: number;
    textureRoughness: number;
  };
  featureMeans: [number, number, number, number];
  featureStds: [number, number, number, number];
}

export interface CVModelRecord {
  id: string;
  org_id: string;
  name: string;
  version: string;
  focus_task: 'All Surface Distress' | 'Pothole Detection' | 'Visible Crack Identification';
  algorithm: string;
  sample_count: number;
  train_size: number;
  val_size: number;
  metrics_json: string;
  config_json: string;
  training_logs: string;
  is_active: number;
  trained_by: string;
  trained_at: string;
}

export interface ScenarioRun {
  id: string;
  org_id: string;
  name: string;
  scenario_type:
    | 'Heavy Rainfall'
    | 'Drainage Overload'
    | 'Road Deterioration'
    | 'Project Delays'
    | 'Budget Pressure'
    | 'Water Leakage Surge'
    | 'Maintenance Backlog';
  intensity_pct: number;
  target_district_id: string | null;
  before_snapshot_json: string;
  after_snapshot_json: string;
  affected_assets_json: string;
  explanation: string;
  created_by: string;
  created_at: string;
}

export interface AuditEvent {
  id: string;
  org_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export interface ApprovalRequest {
  id: string;
  org_id: string;
  requested_by_agent: string;
  action_type: 'Approve Work Order' | 'Budget Reallocation' | 'Assign Contractor' | 'Close Work Order';
  target_entity_type: string;
  target_entity_id: string;
  summary: string;
  payload_json: string;
  status: 'Pending Human Approval' | 'Approved' | 'Rejected';
  reviewed_by: string | null;
  created_at: string;
}
