/**
 * City-as-Observer Autonomy Layer (offline, deterministic).
 *
 * Purpose:
 * - Treat the city-as-observer as an agent with its own goals, boundaries, and
 *   constrained capacity to revise behavior without external commands.
 * - Implement second-order observer posture: the city also models its own
 *   interventions and throttles itself to remain "naturalistic" (non-coercive).
 *
 * This module is intentionally integration-friendly:
 * - It does not assume your scene generator, BP, fog, or ledger implementation.
 * - It provides deterministic "suggested adjustments" and a self-governance audit log.
 */

export type CityGoalKey =
  | 'CONTINUITY'
  | 'STRUCTURAL_INTEGRITY'
  | 'RISK_MINIMIZATION'
  | 'OPTION_DENSITY'
  | 'NATURALISTIC_INFLUENCE';

export type CityNodeKind = 'GATE' | 'LEDGER' | 'PATROL' | 'MARKET' | 'ROUTER' | 'FOG';

export interface DeterministicRng {
  nextU32(): number;
  next01(): number; // [0,1)
  fork(tag: string): DeterministicRng;
}

/**
 * Small deterministic PRNG (xorshift32) with string-based forking.
 * Prefer using your existing seeded RNG; this is a safe fallback that stays pure TS.
 */
export function createXorShift32(seed: number): DeterministicRng {
  let s = seed >>> 0;
  const nextU32 = () => {
    // xorshift32
    s ^= (s << 13) >>> 0;
    s ^= (s >>> 17) >>> 0;
    s ^= (s << 5) >>> 0;
    return s >>> 0;
  };
  const next01 = () => (nextU32() >>> 0) / 4294967296;
  const fork = (tag: string) => createXorShift32(mixSeed(seed, tag));
  return { nextU32, next01, fork };
}

function mixSeed(seed: number, tag: string): number {
  // FNV-1a-ish mixing for deterministic fork tags
  let h = 2166136261 ^ (seed >>> 0);
  for (let i = 0; i < tag.length; i++) {
    h ^= tag.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // extra avalanche
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export interface CityUtilityLandscape {
  /**
   * Normalized weights; caller may persist these.
   * Higher weight => city prioritizes that goal more strongly this turn.
   */
  weights: Record<CityGoalKey, number>;

  /**
   * Meta-goals: invariants about stability and bounded evolution.
   * These are not optimized away; they clamp the city’s self-modification.
   */
  meta: {
    maxDeltaPerTurn: number; // maximum absolute weight adjustment per turn
    minNaturalism: number; // minimum NATURALISTIC_INFLUENCE weight
    maxRiskEscalation: number; // max allowed growth in RISK_MINIMIZATION per turn
    stabilityFloor: number; // minimum total mass of core goals (excluding NATURALISTIC)
  };
}

export interface CityOperationalBoundary {
  /**
   * What the city considers "inside" for this turn (district IDs, zones, etc).
   * You decide the semantics; autonomy uses these to scope adjustments.
   */
  includedDistricts: string[];

  /**
   * What variables the city will deliberately stop observing (privacy / naturalism throttle).
   */
  suppressedSignals: string[];
}

export interface CityTelemetry {
  /**
   * Reflexive telemetry: how the city’s own interventions changed behavior.
   * These are inputs to self-governance for the next turn.
   */
  interventionCost: number; // how "intrusive" interventions were (0..1 recommended)
  behaviorPerturbation: number; // how much inhabitants changed due to city moves (0..1)
  coercionRisk: number; // proxy for coercive influence (0..1)
  continuityError: number; // disruptions / outages (0..1)
  structuralStrain: number; // structural integrity risk proxy (0..1)
  incidentRate: number; // risk / conflict proxy (0..1)
  optionStarvation: number; // lack of affordances proxy (0..1)
}

export interface AgentTraitVector {
  /**
   * Minimal trait vector; keep it small and interpretable.
   * Values should be in [0,1] unless you have other conventions.
   */
  reliability: number;
  idleTolerance: number;
  priceSensitivity: number;
  guardReactivity: number;
  routeExploration: number;
  contradictionResolutionWeight: number;
}

export interface CityAgentModel {
  agentId: string;
  traits: AgentTraitVector;
}

export interface CityWorldStateSummary {
  turn: number;
  /**
   * City-level tension summary; caller defines how to compute.
   */
  tension: number; // 0..1
  /**
   * Contradiction / inconsistency pressure summary.
   */
  contradictionPressure: number; // 0..1
  /**
   * Optional density of available affordances / routes.
   */
  optionDensity: number; // 0..1
  /**
   * Current fog intensity; not modified here directly, but used for policy.
   */
  fog: number; // 0..2 (if aligned with your BP fog)
}

export interface CityNodeContext {
  kind: CityNodeKind;
  nodeId: string;
  districtId: string;
  /**
   * Node-local metrics—thin and generic.
   */
  localTension: number; // 0..1
  localFlow: number; // 0..1
  localStrain: number; // 0..1
  /**
   * Node-local autonomy capacity (how much it can adjust this turn).
   */
  capacity: number; // 0..1
}

export type CityAdjustmentKind =
  | 'ROUTE_SURFACE'
  | 'ROUTE_THROTTLE'
  | 'PRICE_TIER_ADJUST'
  | 'PATROL_REROUTE'
  | 'VISIBILITY_SHIFT'
  | 'ACCESS_GRADIENT'
  | 'SENSOR_THROTTLE'
  | 'INTEGRITY_CHECK_BOOST';

export interface CitySuggestedAdjustment {
  kind: CityAdjustmentKind;
  nodeId: string;
  districtId: string;
  magnitude: number; // 0..1
  reason: string; // short, stable string; should be safe to store in a ledger
}

export interface CityGovernanceAudit {
  turn: number;
  /**
   * Whether self-governance accepted, clamped, or rejected modifications.
   */
  status: 'ACCEPTED' | 'CLAMPED' | 'REJECTED';
  /**
   * What was modified (weights/boundary) and why.
   */
  notes: string[];
}

export interface CityAutonomyOutput {
  landscape: CityUtilityLandscape;
  boundary: CityOperationalBoundary;
  suggestions: CitySuggestedAdjustment[];
  governance: CityGovernanceAudit;
}

export interface CityAutonomyInput {
  rng: DeterministicRng;
  world: CityWorldStateSummary;
  telemetry: CityTelemetry;
  boundary: CityOperationalBoundary;
  landscape: CityUtilityLandscape;
  agents: CityAgentModel[];
  nodes: CityNodeContext[];
}

/**
 * Main autonomy step:
 * - revises utility landscape within meta-goal clamps
 * - updates operational boundary with naturalism throttle
 * - produces distributed node-level "suggested adjustments"
 * - emits a governance audit record
 */
export function stepCityAutonomy(input: CityAutonomyInput): CityAutonomyOutput {
  const rng = input.rng.fork(`city-autonomy:${input.world.turn}`);

  const revised = reviseUtilityLandscape(input.landscape, input.world, input.telemetry, rng);
  const boundary = reviseBoundary(input.boundary, input.telemetry, rng);
  const suggestions = proposeDistributedAdjustments(
    revised,
    boundary,
    input.world,
    input.telemetry,
    input.agents,
    input.nodes,
    rng,
  );

  return {
    landscape: revised.landscape,
    boundary,
    suggestions,
    governance: revised.audit,
  };
}

function clamp01(x: number): number {
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

function normalizeWeights(w: Record<CityGoalKey, number>): Record<CityGoalKey, number> {
  const keys: CityGoalKey[] = [
    'CONTINUITY',
    'STRUCTURAL_INTEGRITY',
    'RISK_MINIMIZATION',
    'OPTION_DENSITY',
    'NATURALISTIC_INFLUENCE',
  ];
  let sum = 0;
  for (const k of keys) sum += Math.max(0, w[k] ?? 0);
  if (sum <= 0) {
    // safe default: conservative, naturalistic
    return {
      CONTINUITY: 0.22,
      STRUCTURAL_INTEGRITY: 0.22,
      RISK_MINIMIZATION: 0.20,
      OPTION_DENSITY: 0.18,
      NATURALISTIC_INFLUENCE: 0.18,
    };
  }
  const out: Record<CityGoalKey, number> = {} as any;
  for (const k of keys) out[k] = Math.max(0, (w[k] ?? 0) / sum);
  return out;
}

function reviseUtilityLandscape(
  current: CityUtilityLandscape,
  world: CityWorldStateSummary,
  telemetry: CityTelemetry,
  rng: DeterministicRng,
): { landscape: CityUtilityLandscape; audit: CityGovernanceAudit } {
  const w0 = normalizeWeights(current.weights);
  const notes: string[] = [];

  // Heuristic: raise NATURALISTIC if coercion risk or perturbation increases.
  // Raise RISK if incident rate rises, but clamp escalation per meta-goals.
  // Raise CONTINUITY if continuity error rises; raise STRUCTURAL if strain rises.
  // Raise OPTION if option starvation rises, but avoid coercive push.
  const drift: Record<CityGoalKey, number> = {
    CONTINUITY: 0,
    STRUCTURAL_INTEGRITY: 0,
    RISK_MINIMIZATION: 0,
    OPTION_DENSITY: 0,
    NATURALISTIC_INFLUENCE: 0,
  };

  drift.NATURALISTIC_INFLUENCE += 0.8 * telemetry.coercionRisk + 0.5 * telemetry.behaviorPerturbation;
  drift.RISK_MINIMIZATION += 0.9 * telemetry.incidentRate + 0.4 * world.tension;
  drift.CONTINUITY += 0.9 * telemetry.continuityError;
  drift.STRUCTURAL_INTEGRITY += 0.9 * telemetry.structuralStrain;
  drift.OPTION_DENSITY += 0.8 * telemetry.optionStarvation - 0.4 * telemetry.coercionRisk;

  // Small deterministic noise to prevent lockstep ties (still deterministic per turn).
  for (const k of Object.keys(drift) as CityGoalKey[]) {
    drift[k] += (rng.next01() - 0.5) * 0.02;
  }

  // Convert drift into bounded deltas
  const maxDelta = Math.max(0, current.meta.maxDeltaPerTurn);
  const w1: Record<CityGoalKey, number> = { ...w0 } as any;

  const applyDelta = (k: CityGoalKey, delta: number) => {
    const d = Math.max(-maxDelta, Math.min(maxDelta, delta));
    w1[k] = Math.max(0, w1[k] + d);
    if (Math.abs(d) > 1e-9) notes.push(`goal:${k} delta=${d.toFixed(4)}`);
  };

  // Map drift (0..~1+) to small deltas
  applyDelta('NATURALISTIC_INFLUENCE', 0.05 * drift.NATURALISTIC_INFLUENCE);
  applyDelta('RISK_MINIMIZATION', 0.05 * drift.RISK_MINIMIZATION);
  applyDelta('CONTINUITY', 0.04 * drift.CONTINUITY);
  applyDelta('STRUCTURAL_INTEGRITY', 0.04 * drift.STRUCTURAL_INTEGRITY);
  applyDelta('OPTION_DENSITY', 0.04 * drift.OPTION_DENSITY);

  // Meta-goal clamps
  let status: CityGovernanceAudit['status'] = 'ACCEPTED';

  // Ensure NATURALISTIC floor
  if (w1.NATURALISTIC_INFLUENCE < current.meta.minNaturalism) {
    status = 'CLAMPED';
    notes.push('clamp:minNaturalism');
    w1.NATURALISTIC_INFLUENCE = current.meta.minNaturalism;
  }

  // Clamp risk escalation
  const riskGrowth = w1.RISK_MINIMIZATION - w0.RISK_MINIMIZATION;
  if (riskGrowth > current.meta.maxRiskEscalation) {
    status = 'CLAMPED';
    notes.push('clamp:maxRiskEscalation');
    w1.RISK_MINIMIZATION = w0.RISK_MINIMIZATION + current.meta.maxRiskEscalation;
  }

  // Ensure stabilityFloor for core goals (excluding NATURALISTIC)
  const coreSum = w1.CONTINUITY + w1.STRUCTURAL_INTEGRITY + w1.RISK_MINIMIZATION + w1.OPTION_DENSITY;
  if (coreSum < current.meta.stabilityFloor) {
    status = 'CLAMPED';
    notes.push('clamp:stabilityFloor');
    const deficit = current.meta.stabilityFloor - coreSum;
    // add deficit into CONTINUITY deterministically (most conservative)
    w1.CONTINUITY = Math.max(0, w1.CONTINUITY + deficit);
  }

  const normalized = normalizeWeights(w1);
  const landscape: CityUtilityLandscape = {
    weights: normalized,
    meta: { ...current.meta },
  };

  // If the clamps produced NaNs or impossible state, reject.
  if (Object.values(landscape.weights).some(v => !Number.isFinite(v))) {
    status = 'REJECTED';
    notes.push('reject:nonFiniteWeights');
    return {
      landscape: current,
      audit: { turn: -1, status, notes },
    };
  }

  return {
    landscape,
    audit: { turn: -1, status, notes },
  };
}

function reviseBoundary(
  boundary: CityOperationalBoundary,
  telemetry: CityTelemetry,
  rng: DeterministicRng,
): CityOperationalBoundary {
  const suppressed = new Set(boundary.suppressedSignals);

  // Naturalism throttle: if coercion risk rises, suppress one more signal class (deterministically).
  if (telemetry.coercionRisk > 0.6 || telemetry.behaviorPerturbation > 0.6) {
    const candidates = ['transaction-microdelta', 'close-proximity-dwell', 'door-touch-count', 'individual-following'];
    const pick = candidates[Math.floor(rng.next01() * candidates.length)];
    suppressed.add(pick);
  }

  // If conditions are calm and coercion risk low, relax one suppression (deterministically).
  if (telemetry.coercionRisk < 0.2 && telemetry.behaviorPerturbation < 0.2 && suppressed.size > 0) {
    const arr = Array.from(suppressed).sort();
    const idx = Math.floor(rng.next01() * arr.length);
    suppressed.delete(arr[idx]);
  }

  return {
    includedDistricts: [...boundary.includedDistricts],
    suppressedSignals: Array.from(suppressed).sort(),
  };
}

function proposeDistributedAdjustments(
  landscape: CityUtilityLandscape,
  boundary: CityOperationalBoundary,
  world: CityWorldStateSummary,
  telemetry: CityTelemetry,
  agents: CityAgentModel[],
  nodes: CityNodeContext[],
  rng: DeterministicRng,
): CitySuggestedAdjustment[] {
  const w = landscape.weights;
  const inScope = new Set(boundary.includedDistricts);
  const scopedNodes = nodes.filter(n => inScope.has(n.districtId));

  const suggestions: CitySuggestedAdjustment[] = [];
  const seedTag = `suggest:${world.turn}:${boundary.suppressedSignals.join('|')}`;
  const r = rng.fork(seedTag);

  // Compute a simple "escalation posture" that is internal to the city.
  // High risk & strain => more vigilance; high naturalism => prefer subtle adjustments.
  const vigilance = clamp01(0.55 * telemetry.incidentRate + 0.35 * telemetry.structuralStrain + 0.25 * world.tension);
  const subtlety = clamp01(w.NATURALISTIC_INFLUENCE * 1.2 - telemetry.coercionRisk * 0.5);

  // Agent influence: if the primary agent is consistent, option density can be increased safely.
  // We keep this generic; caller can choose which agents matter.
  const meanReliability = agents.length
    ? agents.reduce((acc, a) => acc + clamp01(a.traits.reliability), 0) / agents.length
    : 0.5;
  const optionPush = clamp01(w.OPTION_DENSITY * 0.9 + meanReliability * 0.4 - telemetry.coercionRisk * 0.6);

  for (const node of scopedNodes) {
    const nodeR = r.fork(`${node.kind}:${node.nodeId}:${node.districtId}`);
    const cap = clamp01(node.capacity);
    if (cap <= 0.001) continue;

    // Local impulse
    const localNeed =
      0.45 * clamp01(node.localTension) +
      0.35 * clamp01(node.localStrain) +
      0.20 * clamp01(1 - node.localFlow);
    const magBase = clamp01(cap * (0.35 * vigilance + 0.25 * localNeed + 0.20 * w.CONTINUITY + 0.20 * w.STRUCTURAL_INTEGRITY));
    const noise = (nodeR.next01() - 0.5) * 0.05;
    const magnitude = clamp01(magBase + noise);
    if (magnitude < 0.06) continue;

    // Choose adjustment kind based on node kind and goals.
    const kind = pickAdjustmentKind(node.kind, vigilance, subtlety, optionPush, nodeR);
    const reason = `turn:${world.turn} kind:${node.kind} vig:${vigilance.toFixed(2)} nat:${subtlety.toFixed(2)} opt:${optionPush.toFixed(2)}`;

    suggestions.push({
      kind,
      nodeId: node.nodeId,
      districtId: node.districtId,
      magnitude,
      reason,
    });
  }

  // De-duplicate: keep highest magnitude per (kind,node)
  const byKey = new Map<string, CitySuggestedAdjustment>();
  for (const s of suggestions) {
    const k = `${s.kind}:${s.nodeId}`;
    const prev = byKey.get(k);
    if (!prev || s.magnitude > prev.magnitude) byKey.set(k, s);
  }

  return Array.from(byKey.values()).sort((a, b) => b.magnitude - a.magnitude);
}

function pickAdjustmentKind(
  nodeKind: CityNodeKind,
  vigilance: number,
  subtlety: number,
  optionPush: number,
  rng: DeterministicRng,
): CityAdjustmentKind {
  const roll = rng.next01();

  // Prefer subtle adjustments when subtlety is high.
  const preferSubtle = roll < subtlety;

  switch (nodeKind) {
    case 'MARKET':
      return preferSubtle ? 'PRICE_TIER_ADJUST' : 'VISIBILITY_SHIFT';
    case 'PATROL':
      return preferSubtle ? 'PATROL_REROUTE' : 'VISIBILITY_SHIFT';
    case 'GATE':
      if (optionPush > 0.55 && preferSubtle) return 'ACCESS_GRADIENT';
      return vigilance > 0.6 ? 'ROUTE_THROTTLE' : 'ROUTE_SURFACE';
    case 'ROUTER':
      return optionPush > 0.5 ? 'ROUTE_SURFACE' : 'ROUTE_THROTTLE';
    case 'LEDGER':
      return preferSubtle ? 'INTEGRITY_CHECK_BOOST' : 'SENSOR_THROTTLE';
    case 'FOG':
      return preferSubtle ? 'SENSOR_THROTTLE' : 'VISIBILITY_SHIFT';
    default:
      return 'VISIBILITY_SHIFT';
  }
}
