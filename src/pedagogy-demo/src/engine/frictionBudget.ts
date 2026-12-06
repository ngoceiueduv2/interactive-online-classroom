import type { RuntimeGear } from "./contracts.ts";

export const FRICTION_COOLDOWN_MS = 45_000;
export const FRICTION_TAU_SEC = 45;
export const FRICTION_OVERLOAD_THRESHOLD = 1.35;
export const MAX_DEEP_STOPS_PER_PARAGRAPH = 1;

export type DownshiftReason =
  "PARAGRAPH_CAP_REACHED" | "COOLDOWN_ACTIVE" | "WORKING_MEMORY_OVERLOAD";

const GEAR_FRICTION_IMPULSE: Record<RuntimeGear, number> = {
  GEAR_2_GUIDED_DISCOVERY: 1.0,
  GEAR_3A_EPISODIC_RECALL: 0.45,
  GEAR_3B_MNEMONIC_LOCK: 0.4,
  GEAR_1_INSTANT_FLOW: 0.28,
  GUARD_LOCKED_BLANK: 0.15,
};

export interface FrictionBudgetState {
  unitCode: string;
  paragraphDeepStops: Record<string, number>;
  lastDeepStopAtMs: number | null;
  frictionPotential: number;
  lastInteractionAtMs: number | null;
}

export interface FrictionCheckResult {
  allowed: boolean;
  downshiftReason?: DownshiftReason;
  remainingCooldownSec: number;
  paragraphStopsUsed: number;
  paragraphMaxStops: number;
  decayedPotential: number;
}

export function computeParagraphMaxDeepStops(paragraphText?: string): number {
  if (!paragraphText) return MAX_DEEP_STOPS_PER_PARAGRAPH;
  const wordCount = paragraphText.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(2, Math.floor(wordCount / 95)));
}

export function createFrictionBudget(unitCode: string): FrictionBudgetState {
  return {
    unitCode,
    paragraphDeepStops: {},
    lastDeepStopAtMs: null,
    frictionPotential: 0,
    lastInteractionAtMs: null,
  };
}

export function computeDecayedPotential(
  state: FrictionBudgetState,
  nowMs: number,
): number {
  if (state.lastInteractionAtMs === null || state.frictionPotential <= 0) {
    return 0;
  }
  const dtSec = Math.max(0, (nowMs - state.lastInteractionAtMs) / 1000);
  return state.frictionPotential * Math.exp(-dtSec / FRICTION_TAU_SEC);
}

export function checkFrictionBudget(
  state: FrictionBudgetState,
  paragraphId: string,
  nowMs: number,
  paragraphText?: string,
): FrictionCheckResult {
  const paragraphStopsUsed = state.paragraphDeepStops[paragraphId] ?? 0;
  const paragraphMaxStops = computeParagraphMaxDeepStops(paragraphText);
  const elapsedSinceDeepMs =
    state.lastDeepStopAtMs === null
      ? Number.POSITIVE_INFINITY
      : Math.max(0, nowMs - state.lastDeepStopAtMs);
  const remainingCooldownSec =
    elapsedSinceDeepMs < FRICTION_COOLDOWN_MS
      ? Math.ceil((FRICTION_COOLDOWN_MS - elapsedSinceDeepMs) / 1000)
      : 0;
  const decayedPotential = computeDecayedPotential(state, nowMs);

  if (paragraphStopsUsed >= paragraphMaxStops) {
    return {
      allowed: false,
      downshiftReason: "PARAGRAPH_CAP_REACHED",
      remainingCooldownSec,
      paragraphStopsUsed,
      paragraphMaxStops,
      decayedPotential,
    };
  }

  if (remainingCooldownSec > 0) {
    return {
      allowed: false,
      downshiftReason: "COOLDOWN_ACTIVE",
      remainingCooldownSec,
      paragraphStopsUsed,
      paragraphMaxStops,
      decayedPotential,
    };
  }

  if (decayedPotential >= FRICTION_OVERLOAD_THRESHOLD) {
    return {
      allowed: false,
      downshiftReason: "WORKING_MEMORY_OVERLOAD",
      remainingCooldownSec: 0,
      paragraphStopsUsed,
      paragraphMaxStops,
      decayedPotential,
    };
  }

  return {
    allowed: true,
    remainingCooldownSec: 0,
    paragraphStopsUsed,
    paragraphMaxStops,
    decayedPotential,
  };
}

export function applyFrictionImpulse(
  state: FrictionBudgetState,
  gear: RuntimeGear,
  paragraphId: string,
  nowMs: number,
): FrictionBudgetState {
  const base = computeDecayedPotential(state, nowMs);
  const impulse = GEAR_FRICTION_IMPULSE[gear];
  const isDeep = gear === "GEAR_2_GUIDED_DISCOVERY";

  return {
    ...state,
    paragraphDeepStops: isDeep
      ? {
          ...state.paragraphDeepStops,
          [paragraphId]: (state.paragraphDeepStops[paragraphId] ?? 0) + 1,
        }
      : state.paragraphDeepStops,
    lastDeepStopAtMs: isDeep ? nowMs : state.lastDeepStopAtMs,
    frictionPotential: Number((base + impulse).toFixed(4)),
    lastInteractionAtMs: nowMs,
  };
}

export function recordCardClosed(
  state: FrictionBudgetState,
  wasDeepStop: boolean,
  nowMs: number = Date.now(),
): FrictionBudgetState {
  return {
    ...state,
    lastInteractionAtMs: nowMs,
    lastDeepStopAtMs: wasDeepStop ? nowMs : state.lastDeepStopAtMs,
  };
}

export function spendDeepStop(
  state: FrictionBudgetState,
  paragraphId: string,
  nowMs: number,
): FrictionBudgetState {
  return applyFrictionImpulse(
    state,
    "GEAR_2_GUIDED_DISCOVERY",
    paragraphId,
    nowMs,
  );
}

export function clearFrictionCooldown(
  state: FrictionBudgetState,
): FrictionBudgetState {
  return {
    ...state,
    lastDeepStopAtMs: null,
    frictionPotential: 0,
    lastInteractionAtMs: null,
  };
}
