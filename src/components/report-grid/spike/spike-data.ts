// TEMPORARY (delete at the end of step 6). Minimal "accumulator" used only to prove AG Grid can aggregate
// ratios from additive sums with the cohort-maturity mask. The real one lives in src/lib/metrics (step 3).
import { makeLargeSyntheticLeaves, type SyntheticLeaf } from "../../../../tests/fixtures/synthetic.ts";

export type SpikeLeaf = SyntheticLeaf;

export interface SpikeAcc {
  readonly costs: number;
  readonly installAtt: number;
  /** Σᵐ (Ad_rev_D7 + IAP_rev_D7) over leaves with cohort_age ≥ 7. */
  readonly matureRev7: number;
  /** Σᵐ install_att over leaves with cohort_age ≥ 7. */
  readonly matureInstalls7: number;
}

export interface SpikeAgg {
  readonly costs: number;
  readonly install_att: number;
  readonly ltv7: number | null;
  readonly __acc: SpikeAcc;
}

const MILESTONE = 7;
export const ZERO_ACC: SpikeAcc = { costs: 0, installAtt: 0, matureRev7: 0, matureInstalls7: 0 };

export function leafAcc(leaf: SpikeLeaf): SpikeAcc {
  const isMature = Number(leaf.cohort_age) >= MILESTONE;
  const installAtt = Number(leaf.install_att);
  return {
    costs: Number(leaf.costs),
    installAtt,
    matureRev7: isMature ? Number(leaf.Ad_rev_D7) + Number(leaf.IAP_rev_D7) : 0,
    matureInstalls7: isMature ? installAtt : 0,
  };
}

export const addAcc = (a: SpikeAcc, b: SpikeAcc): SpikeAcc => ({
  costs: a.costs + b.costs,
  installAtt: a.installAtt + b.installAtt,
  matureRev7: a.matureRev7 + b.matureRev7,
  matureInstalls7: a.matureInstalls7 + b.matureInstalls7,
});

export const toAgg = (acc: SpikeAcc): SpikeAgg => ({
  costs: acc.costs,
  install_att: acc.installAtt,
  ltv7: acc.matureInstalls7 > 0 ? acc.matureRev7 / acc.matureInstalls7 : null,
  __acc: acc,
});

export const makeSpikeRows = (): SpikeLeaf[] => makeLargeSyntheticLeaves();
