// Fast client-side co-expression statistics (Pearson r, Odds Ratio, 4 quadrants)
// and 2D spatial hash grid nearest-neighbor proximity check (Ch1+ -> Ch2+).

function medianOf(arr) {
  if (!arr.length) return null;
  const s = Float64Array.from(arr).sort();
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : 0.5 * (s[mid - 1] + s[mid]);
}

/**
 * Exact 2D Euclidean nearest-neighbor distances from queryPts -> targetPts
 * using an expanding-ring uniform spatial hash grid. Runs in <5 ms for ~20k cells.
 */
function computeNearestNeighborDists(qX, qY, tX, tY, excludeSameCoord = false) {
  const nQ = qX.length;
  const nT = tX.length;
  if (nQ === 0 || nT === 0) return [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < nT; i++) {
    if (tX[i] < minX) minX = tX[i];
    if (tX[i] > maxX) maxX = tX[i];
    if (tY[i] < minY) minY = tY[i];
    if (tY[i] > maxY) maxY = tY[i];
  }

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const area = spanX * spanY;
  const cellSize = Math.max(10, Math.sqrt(area / Math.max(1, nT)) * 1.4);
  const invCell = 1 / cellSize;

  // Build spatial hash map: "gx,gy" -> array of target indices
  const grid = new Map();
  for (let i = 0; i < nT; i++) {
    const gx = Math.floor((tX[i] - minX) * invCell);
    const gy = Math.floor((tY[i] - minY) * invCell);
    const key = `${gx},${gy}`;
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(i);
  }

  const maxGridDim = Math.ceil(Math.max(spanX, spanY) * invCell) + 2;
  const dists = new Float64Array(nQ);

  for (let q = 0; q < nQ; q++) {
    const x0 = qX[q];
    const y0 = qY[q];
    const gx0 = Math.floor((x0 - minX) * invCell);
    const gy0 = Math.floor((y0 - minY) * invCell);

    let bestDistSq = Infinity;

    for (let ring = 0; ring <= maxGridDim; ring++) {
      // Early stop: once ring's minimum possible distance exceeds bestDist, we have exact NN!
      if (ring > 1 && bestDistSq < Infinity) {
        const minRingDist = (ring - 1) * cellSize;
        if (minRingDist * minRingDist >= bestDistSq) break;
      }

      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dy) !== ring) {
            continue;
          }
          const bucket = grid.get(`${gx0 + dx},${gy0 + dy}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const ti = bucket[b];
            const ddx = x0 - tX[ti];
            const ddy = y0 - tY[ti];
            const d2 = ddx * ddx + ddy * ddy;
            if (excludeSameCoord && d2 === 0) continue;
            if (d2 < bestDistSq) bestDistSq = d2;
          }
        }
      }
    }

    dists[q] = bestDistSq < Infinity ? Math.sqrt(bestDistSq) : NaN;
  }

  const valid = [];
  for (let i = 0; i < dists.length; i++) {
    if (Number.isFinite(dists[i])) valid.push(dists[i]);
  }
  return valid;
}

/**
 * Compute full co-expression counts, Pearson r, Odds Ratio, FACS scatter points,
 * and Ch1+ -> Ch2+ nearest-neighbor spatial proximity vs. random baseline.
 */
export function computeCoExpressionAndProximity(
  indices,
  locX,
  locY,
  spec1,
  spec2,
) {
  const n = indices.length;
  if (n === 0 || !spec1 || !spec2) return null;

  const d1 = spec1.dense;
  const d2 = spec2.dense;
  const c1 = spec1.minCutoff;
  const c2 = spec2.minCutoff;

  let doublePos = 0;
  let ch1Only = 0;
  let ch2Only = 0;
  let doubleNeg = 0;

  let sum1 = 0;
  let sum2 = 0;
  let sum11 = 0;
  let sum22 = 0;
  let sum12 = 0;

  const ch1PosIndices = [];
  const ch2PosIndices = [];

  for (let k = 0; k < n; k++) {
    const idx = indices[k];
    const v1 = d1[idx];
    const v2 = d2[idx];
    const p1 = v1 > c1;
    const p2 = v2 > c2;

    if (p1 && p2) doublePos++;
    else if (p1) ch1Only++;
    else if (p2) ch2Only++;
    else doubleNeg++;

    if (p1) ch1PosIndices.push(idx);
    if (p2) ch2PosIndices.push(idx);

    sum1 += v1;
    sum2 += v2;
    sum11 += v1 * v1;
    sum22 += v2 * v2;
    sum12 += v1 * v2;
  }

  // Pearson r
  const num = n * sum12 - sum1 * sum2;
  const den1 = n * sum11 - sum1 * sum1;
  const den2 = n * sum22 - sum2 * sum2;
  const pearsonR = den1 > 0 && den2 > 0 ? num / Math.sqrt(den1 * den2) : 0;

  // Haldane-Anscombe corrected Odds Ratio
  const oddsRatio =
    ((doublePos + 0.5) * (doubleNeg + 0.5)) /
    ((ch1Only + 0.5) * (ch2Only + 0.5));

  // Spatial proximity: Ch1+ -> Ch2+ nearest-neighbor distance (subsample >2500 queries deterministically)
  let proximity = null;
  if (ch1PosIndices.length >= 5 && ch2PosIndices.length >= 5) {
    const stepQ = Math.max(1, Math.floor(ch1PosIndices.length / 2500));
    const qX = [];
    const qY = [];
    for (let i = 0; i < ch1PosIndices.length; i += stepQ) {
      const idx = ch1PosIndices[i];
      qX.push(locX[idx]);
      qY.push(locY[idx]);
    }

    const tX = new Float64Array(ch2PosIndices.length);
    const tY = new Float64Array(ch2PosIndices.length);
    for (let i = 0; i < ch2PosIndices.length; i++) {
      const idx = ch2PosIndices[i];
      tX[i] = locX[idx];
      tY[i] = locY[idx];
    }

    const obsDists = computeNearestNeighborDists(qX, qY, tX, tY, true);
    const medianDist = medianOf(obsDists);
    const meanDist =
      obsDists.length > 0
        ? obsDists.reduce((a, b) => a + b, 0) / obsDists.length
        : null;

    // Deterministic stride random baseline of same size n(Ch2+) across all sample cells
    const randCount = Math.min(n, ch2PosIndices.length);
    const randStep = n / Math.max(1, randCount);
    const rX = new Float64Array(randCount);
    const rY = new Float64Array(randCount);
    for (let i = 0; i < randCount; i++) {
      const idx = indices[Math.min(n - 1, Math.floor(i * randStep))];
      rX[i] = locX[idx];
      rY[i] = locY[idx];
    }
    const baseDists = computeNearestNeighborDists(qX, qY, rX, rY, true);
    const expectedMedian = medianOf(baseDists);

    // Adaptive radius thresholds based on coordinate scale (e.g., CosMx px vs µm)
    const refScale = expectedMedian || medianDist || 100;
    const rClose = refScale > 500 ? 150 : 25;
    const rMed = refScale > 500 ? 400 : 75;
    const pctClose =
      obsDists.length > 0
        ? (100 * obsDists.filter((d) => d <= rClose).length) / obsDists.length
        : 0;
    const pctMed =
      obsDists.length > 0
        ? (100 * obsDists.filter((d) => d <= rMed).length) / obsDists.length
        : 0;

    proximity = {
      medianDist,
      meanDist,
      expectedMedian,
      enrichmentRatio:
        medianDist && expectedMedian && medianDist > 0
          ? expectedMedian / medianDist
          : null,
      rClose,
      rMed,
      pctClose,
      pctMed,
      nCh1Pos: ch1PosIndices.length,
      nCh2Pos: ch2PosIndices.length,
    };
  }

  return {
    total: n,
    doublePos,
    ch1Only,
    ch2Only,
    doubleNeg,
    pctDoublePos: (100 * doublePos) / n,
    pctCh1Only: (100 * ch1Only) / n,
    pctCh2Only: (100 * ch2Only) / n,
    pctDoubleNeg: (100 * doubleNeg) / n,
    pearsonR,
    oddsRatio,
    proximity,
  };
}
