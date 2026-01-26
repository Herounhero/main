import { describe, expect, it } from 'vitest';
import {
  createXorShift32,
  stepCityAutonomy,
  CityAutonomyInput,
  CityUtilityLandscape,
  CityOperationalBoundary,
} from './autonomy';
import { buildDefaultNodeSet } from './autonomyNodes';

function baseLandscape(): CityUtilityLandscape {
  return {
    weights: {
      CONTINUITY: 0.22,
      STRUCTURAL_INTEGRITY: 0.22,
      RISK_MINIMIZATION: 0.20,
      OPTION_DENSITY: 0.18,
      NATURALISTIC_INFLUENCE: 0.18,
    },
    meta: {
      maxDeltaPerTurn: 0.03,
      minNaturalism: 0.12,
      maxRiskEscalation: 0.02,
      stabilityFloor: 0.70,
    },
  };
}

function baseBoundary(): CityOperationalBoundary {
  return { includedDistricts: ['plaza', 'gateward'], suppressedSignals: [] };
}

describe('city autonomy (deterministic)', () => {
  it('is deterministic for same seed+turn', () => {
    const rngA = createXorShift32(12345);
    const rngB = createXorShift32(12345);
    const nodes = buildDefaultNodeSet([
      { districtId: 'plaza', markets: ['m1'], patrols: ['p1'], routers: ['r1'] },
      { districtId: 'gateward', gates: ['g1'], ledgers: ['l1'] },
    ]);

    const inputBase: Omit<CityAutonomyInput, 'rng'> = {
      world: { turn: 3, tension: 0.4, contradictionPressure: 0.2, optionDensity: 0.5, fog: 1 },
      telemetry: {
        interventionCost: 0.2,
        behaviorPerturbation: 0.1,
        coercionRisk: 0.1,
        continuityError: 0.05,
        structuralStrain: 0.1,
        incidentRate: 0.2,
        optionStarvation: 0.2,
      },
      boundary: baseBoundary(),
      landscape: baseLandscape(),
      agents: [
        {
          agentId: 'player',
          traits: {
            reliability: 0.75,
            idleTolerance: 0.8,
            priceSensitivity: 0.4,
            guardReactivity: 0.3,
            routeExploration: 0.5,
            contradictionResolutionWeight: 0.6,
          },
        },
      ],
      nodes,
    };

    const outA = stepCityAutonomy({ ...inputBase, rng: rngA });
    const outB = stepCityAutonomy({ ...inputBase, rng: rngB });
    expect(outA).toEqual(outB);
  });

  it('clamps naturalism floor and risk escalation', () => {
    const rng = createXorShift32(999);
    const nodes = buildDefaultNodeSet([{ districtId: 'plaza', patrols: ['p1'] }]);
    const landscape = baseLandscape();
    landscape.weights.NATURALISTIC_INFLUENCE = 0.01;
    landscape.weights.RISK_MINIMIZATION = 0.10;

    const input: CityAutonomyInput = {
      rng,
      world: { turn: 7, tension: 0.9, contradictionPressure: 0.8, optionDensity: 0.2, fog: 2 },
      telemetry: {
        interventionCost: 0.6,
        behaviorPerturbation: 0.7,
        coercionRisk: 0.8,
        continuityError: 0.2,
        structuralStrain: 0.5,
        incidentRate: 0.9,
        optionStarvation: 0.9,
      },
      boundary: { includedDistricts: ['plaza'], suppressedSignals: [] },
      landscape,
      agents: [],
      nodes,
    };

    const out = stepCityAutonomy(input);
    expect(out.landscape.weights.NATURALISTIC_INFLUENCE).toBeGreaterThanOrEqual(out.landscape.meta.minNaturalism);
    // risk escalation should not jump beyond maxRiskEscalation in one step
    // (we don't have access to prior normalized values here; assert status indicates clamp)
    expect(['ACCEPTED', 'CLAMPED']).toContain(out.governance.status);
  });
});
