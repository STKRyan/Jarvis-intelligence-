export interface ProfitOnlyAllocationInput {
  equityUsd: number;
  protectedPrincipalUsd: number;
  preferredStakeUsd: number;
  allocationPct?: number;
}

export interface ProfitOnlyAllocation {
  allowed: boolean;
  stakeUsd: number;
  profitBufferUsd: number;
  maxAllocationUsd: number;
  allocationPct: number;
  reason: string;
}

/**
 * Paper-trading allocation guard.
 * Only realized equity above the protected principal is eligible.
 * Position allocation is capped at 2–5% of current equity and by the configured
 * preferred stake. This is position notional, not a guarantee of maximum loss.
 */
export function calculateProfitOnlyAllocation(
  input: ProfitOnlyAllocationInput
): ProfitOnlyAllocation {
  const { equityUsd, protectedPrincipalUsd, preferredStakeUsd } = input;
  const requestedPct = input.allocationPct ?? 0.02;
  const allocationPct = Math.max(0.02, Math.min(0.05, requestedPct));

  const valid = [equityUsd, protectedPrincipalUsd, preferredStakeUsd, requestedPct]
    .every(Number.isFinite) &&
    equityUsd >= 0 &&
    protectedPrincipalUsd >= 0 &&
    preferredStakeUsd > 0;

  if (!valid) {
    return {
      allowed: false, stakeUsd: 0, profitBufferUsd: 0,
      maxAllocationUsd: 0, allocationPct,
      reason: 'Invalid bankroll inputs; trading halted.',
    };
  }

  const profitBufferUsd = Math.max(0, equityUsd - protectedPrincipalUsd);
  const maxAllocationUsd = equityUsd * allocationPct;
  const stakeUsd = Math.min(profitBufferUsd, maxAllocationUsd, preferredStakeUsd);

  if (profitBufferUsd <= 0) {
    return {
      allowed: false, stakeUsd: 0, profitBufferUsd,
      maxAllocationUsd, allocationPct,
      reason: 'No realized profit above protected principal; trading halted.',
    };
  }

  if (stakeUsd <= 0.01) {
    return {
      allowed: false, stakeUsd: 0, profitBufferUsd,
      maxAllocationUsd, allocationPct,
      reason: 'Profit buffer is too small for a viable paper allocation.',
    };
  }

  return {
    allowed: true,
    stakeUsd: Number(stakeUsd.toFixed(2)),
    profitBufferUsd: Number(profitBufferUsd.toFixed(2)),
    maxAllocationUsd: Number(maxAllocationUsd.toFixed(2)),
    allocationPct,
    reason: 'Allocation is limited to realized profit; protected principal is excluded.',
  };
}
