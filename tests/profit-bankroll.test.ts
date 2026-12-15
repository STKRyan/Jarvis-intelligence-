import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateProfitOnlyAllocation } from '../src/lib/profitBankroll.ts';
import {
  isValidInstallationId,
  validatePaperLedgerSnapshot,
} from '../src/server/paper-ledger-store.ts';

test('halts when equity equals protected principal', () => {
  const result = calculateProfitOnlyAllocation({
    equityUsd: 100, protectedPrincipalUsd: 100, preferredStakeUsd: 10,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.stakeUsd, 0);
});

test('halts when equity is below protected principal', () => {
  const result = calculateProfitOnlyAllocation({
    equityUsd: 95, protectedPrincipalUsd: 100, preferredStakeUsd: 10,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.stakeUsd, 0);
});

test('limits stake to 2 percent of equity and realized profit', () => {
  const result = calculateProfitOnlyAllocation({
    equityUsd: 120, protectedPrincipalUsd: 100, preferredStakeUsd: 10,
  });
  assert.equal(result.allowed, true);
  assert.equal(result.stakeUsd, 2.4);
});

test('caps configured allocation at five percent', () => {
  const result = calculateProfitOnlyAllocation({
    equityUsd: 200, protectedPrincipalUsd: 100, preferredStakeUsd: 50,
    allocationPct: 0.5,
  });
  assert.equal(result.stakeUsd, 10);
  assert.equal(result.allocationPct, 0.05);
});

test('never allocates more than the available realized profit', () => {
  const result = calculateProfitOnlyAllocation({
    equityUsd: 101, protectedPrincipalUsd: 100, preferredStakeUsd: 50,
    allocationPct: 0.05,
  });
  assert.equal(result.stakeUsd, 1);
});

test('accepts UUID installation identifiers and rejects malformed values', () => {
  assert.equal(isValidInstallationId('87ca4c91-c3fd-4ca7-9ca8-a9e0261b4791'), true);
  assert.equal(isValidInstallationId('../ledger'), false);
  assert.equal(isValidInstallationId(null), false);
});

test('validates ledger snapshots and rejects invalid balances or oversized histories', () => {
  const validSnapshot = {
    trades5m: [],
    trades15m: [],
    cash5m: 20,
    cash15m: 20,
  };
  assert.equal(validatePaperLedgerSnapshot(validSnapshot), true);
  assert.equal(validatePaperLedgerSnapshot({ ...validSnapshot, cash5m: -1 }), false);
  assert.equal(
    validatePaperLedgerSnapshot({ ...validSnapshot, trades5m: Array(1001).fill({}) }),
    false,
  );
});
