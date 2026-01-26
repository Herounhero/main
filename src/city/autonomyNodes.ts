import { CityNodeContext, CityNodeKind } from './autonomy';

/**
 * Convenience builders for a "federation of observers" design:
 * - many semi-independent nodes negotiate via shared suggestions and constraints
 * - no central controller required; the caller can still aggregate deterministically
 */

export interface NodeSeedSpec {
  districtId: string;
  gates?: string[];
  ledgers?: string[];
  patrols?: string[];
  markets?: string[];
  routers?: string[];
  fogs?: string[];
}

export function buildDefaultNodeSet(specs: NodeSeedSpec[]): CityNodeContext[] {
  const out: CityNodeContext[] = [];
  for (const s of specs) {
    push(out, 'GATE', s.districtId, s.gates);
    push(out, 'LEDGER', s.districtId, s.ledgers);
    push(out, 'PATROL', s.districtId, s.patrols);
    push(out, 'MARKET', s.districtId, s.markets);
    push(out, 'ROUTER', s.districtId, s.routers);
    push(out, 'FOG', s.districtId, s.fogs);
  }
  return out;
}

function push(out: CityNodeContext[], kind: CityNodeKind, districtId: string, ids?: string[]) {
  if (!ids || ids.length === 0) return;
  for (const id of ids) {
    out.push({
      kind,
      nodeId: id,
      districtId,
      localTension: 0.3,
      localFlow: 0.6,
      localStrain: 0.3,
      capacity: 0.5,
    });
  }
}

/**
 * Deterministic local-consensus combiner.
 * If multiple nodes propose conflicting adjustments on the same district,
 * this reduces them into a stable combined set without central arbitration.
 */
export interface LocalConsensusInput {
  districtId: string;
  tensions: number[]; // samples
  flows: number[];
  strains: number[];
}

export function applyLocalConsensus(nodes: CityNodeContext[], inputs: LocalConsensusInput[]): CityNodeContext[] {
  const byDistrict = new Map<string, LocalConsensusInput>();
  for (const i of inputs) byDistrict.set(i.districtId, i);

  return nodes.map(n => {
    const i = byDistrict.get(n.districtId);
    if (!i) return n;
    const avg = (xs: number[], dflt: number) =>
      xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : dflt;
    return {
      ...n,
      localTension: clamp01(avg(i.tensions, n.localTension)),
      localFlow: clamp01(avg(i.flows, n.localFlow)),
      localStrain: clamp01(avg(i.strains, n.localStrain)),
    };
  });
}

function clamp01(x: number): number {
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

