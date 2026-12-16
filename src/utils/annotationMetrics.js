// Pure JS quantitative clustering agreement metrics (ARI, NMI, Purity, Entropy, Jaccard)
// Computed directly from a 2D contingency matrix between Step A and Step B.

const comb2 = (n) => (n >= 2 ? (n * (n - 1)) / 2 : 0);

/**
 * Build contingency counts & agreement metrics for an adjacent pair (colA -> colB)
 * over already-filtered arrays of string labels.
 */
export function computePairMetrics(arrA, arrB) {
  const counts = new Map(); // `${a}|||${b}` -> count
  const rowTotals = new Map(); // a -> count
  const colTotals = new Map(); // b -> count
  let total = 0;

  for (let i = 0; i < arrA.length; i++) {
    const a = arrA[i];
    const b = arrB[i];
    if (
      !a ||
      a === "nan" ||
      a === "None" ||
      !b ||
      b === "nan" ||
      b === "None"
    ) {
      continue;
    }
    const key = `${a}|||${b}`;
    counts.set(key, (counts.get(key) || 0) + 1);
    rowTotals.set(a, (rowTotals.get(a) || 0) + 1);
    colTotals.set(b, (colTotals.get(b) || 0) + 1);
    total += 1;
  }

  const rowLabels = Array.from(rowTotals.keys()).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
  const colLabels = Array.from(colTotals.keys()).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

  if (total === 0) {
    return {
      total: 0,
      rowLabels,
      colLabels,
      counts,
      rowTotals,
      colTotals,
      ari: 0,
      nmi: 0,
      weightedPurity: 0,
      meanNormEntropy: 0,
      rowStats: new Map(),
      colStats: new Map(),
    };
  }

  // 1. Adjusted Rand Index (ARI)
  let sumCombIJ = 0;
  for (const nij of counts.values()) {
    sumCombIJ += comb2(nij);
  }
  let sumCombI = 0;
  for (const ai of rowTotals.values()) {
    sumCombI += comb2(ai);
  }
  let sumCombJ = 0;
  for (const bj of colTotals.values()) {
    sumCombJ += comb2(bj);
  }
  const combN = comb2(total);
  const expectedIndex = combN > 0 ? (sumCombI * sumCombJ) / combN : 0;
  const maxIndex = 0.5 * (sumCombI + sumCombJ);
  const denomAri = maxIndex - expectedIndex;
  const ari = denomAri !== 0 ? (sumCombIJ - expectedIndex) / denomAri : 1.0;

  // 2. Normalized Mutual Information (NMI, arithmetic mean normalization)
  let hA = 0;
  for (const ai of rowTotals.values()) {
    const p = ai / total;
    if (p > 0) hA -= p * Math.log(p);
  }
  let hB = 0;
  for (const bj of colTotals.values()) {
    const p = bj / total;
    if (p > 0) hB -= p * Math.log(p);
  }
  let mi = 0;
  for (const [key, nij] of counts.entries()) {
    const [a, b] = key.split("|||");
    const ai = rowTotals.get(a);
    const bj = colTotals.get(b);
    const p = nij / total;
    mi += p * Math.log((nij * total) / (ai * bj));
  }
  const nmi = hA + hB > 0 ? (2 * mi) / (hA + hB) : 1.0;

  // 3. Per-row Purity & Normalized Entropy (Step A -> Step B)
  const rowStats = new Map();
  let weightedPuritySum = 0;
  let weightedEntropySum = 0;
  const maxLogB = colLabels.length > 1 ? Math.log(colLabels.length) : 1;

  for (const a of rowLabels) {
    const ai = rowTotals.get(a) || 0;
    let maxNij = 0;
    let ent = 0;
    for (const b of colLabels) {
      const nij = counts.get(`${a}|||${b}`) || 0;
      if (nij > maxNij) maxNij = nij;
      if (nij > 0 && ai > 0) {
        const p = nij / ai;
        ent -= p * Math.log(p);
      }
    }
    const purity = ai > 0 ? maxNij / ai : 0;
    const normEntropy = colLabels.length > 1 ? ent / maxLogB : 0;
    rowStats.set(a, { total: ai, purity, normEntropy });
    weightedPuritySum += ai * purity;
    weightedEntropySum += ai * normEntropy;
  }

  // 4. Per-col Purity & Normalized Entropy (Step B <- Step A)
  const colStats = new Map();
  const maxLogA = rowLabels.length > 1 ? Math.log(rowLabels.length) : 1;
  for (const b of colLabels) {
    const bj = colTotals.get(b) || 0;
    let maxNij = 0;
    let ent = 0;
    for (const a of rowLabels) {
      const nij = counts.get(`${a}|||${b}`) || 0;
      if (nij > maxNij) maxNij = nij;
      if (nij > 0 && bj > 0) {
        const p = nij / bj;
        ent -= p * Math.log(p);
      }
    }
    const purity = bj > 0 ? maxNij / bj : 0;
    const normEntropy = rowLabels.length > 1 ? ent / maxLogA : 0;
    colStats.set(b, { total: bj, purity, normEntropy });
  }

  return {
    total,
    rowLabels,
    colLabels,
    counts,
    rowTotals,
    colTotals,
    ari: Math.max(-1, Math.min(1, ari)),
    nmi: Math.max(0, Math.min(1, nmi)),
    weightedPurity: weightedPuritySum / total,
    meanNormEntropy: weightedEntropySum / total,
    rowStats,
    colStats,
  };
}
