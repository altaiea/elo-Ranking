/* ======================================================
   DUO NETWORK: WHERE THE LINES RUN
   Every line is a smooth curve from one player to another. Drawn the simple way they
   all leave a player through the same spot and all cross in the middle of the globe,
   where they pass straight through each other. So:
     1. each line sets off towards its own partner, which fans them out round the sphere;
     2. any two that come too close are eased apart until there is a gap between them.
   Worked out once for every possible duo, so a line never moves while you scrub through time.

   layOutPaths(ids, pos) returns { "a-b": [start, bend, bend, end] }, each point [x, y, z].
====================================================== */
const GAP = 0.047;            // the least distance between two lines' centres (the thickest line is 0.04 across)
const BALL_GAP = 0.105;       // ...and between a line and somebody else's sphere
const STEPS = 12;             // points checked along each line
const ROUNDS = 60;            // at most this many passes; it stops as soon as nothing is too close

export function layOutPaths(ids, pos) {
    const lines = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const a = Math.min(ids[i], ids[j]), b = Math.max(ids[i], ids[j]), A = pos[a], B = pos[b];
        const len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
        // towards the partner, leaning in to the middle of the globe so the line has a graceful bend
        const bend = (P, Q) => {
            const d = [0, 1, 2].map(n => (Q[n] - P[n]) / len - 0.55 * P[n]), l = Math.hypot(...d);
            return d.map((x, n) => P[n] + x / l * len * 0.36);
        };
        lines.push({ a, b, q: [A, bend(A, B), bend(B, A), B], pts: new Float32Array((STEPS + 1) * 3), push: new Float32Array(6) });
    }
    // how much each of the curve's four points counts at each step along it
    const mix = Array.from({ length: STEPS + 1 }, (_, i) => { const t = i / STEPS, u = 1 - t; return [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; });
    const walk = l => {
        for (let i = 0; i <= STEPS; i++) for (let n = 0; n < 3; n++)
            l.pts[i * 3 + n] = l.q[0][n] * mix[i][0] + l.q[1][n] * mix[i][1] + l.q[2][n] * mix[i][2] + l.q[3][n] * mix[i][3];
    };
    // move a line's bends so that the point at step i shifts by about (x, y, z)
    const nudge = (l, i, x, y, z) => {
        const m = mix[i][1], n = mix[i][2], k = 1 / (m * m + n * n + 0.05);
        l.push[0] += x * m * k; l.push[1] += y * m * k; l.push[2] += z * m * k;
        l.push[3] += x * n * k; l.push[4] += y * n * k; l.push[5] += z * n * k;
    };
    lines.forEach(walk);
    let near = null;                                     // the pairs worth checking: re-chosen every tenth pass
    for (let round = 0; round < ROUNDS; round++) {
        let tooClose = 0;
        const all = round % 10 === 0, next = all ? lines.map(() => []) : near;
        for (let i = 0; i < lines.length; i++) {
            const L = lines[i], p = L.pts;
            for (let n = all ? i + 1 : 0; n < (all ? lines.length : near[i].length); n++) {
                const j = all ? n : near[i][n];
                const M = lines[j], q = M.pts, shareStart = L.a === M.a || L.a === M.b, shareEnd = L.b === M.a || L.b === M.b;
                // the closest the two come, away from any player they share
                let best = 1, bu = 0, bv = 0, bi = 0, bj = 0;
                const from = shareStart ? 4 : 1, to = shareEnd ? STEPS - 4 : STEPS - 1;
                for (let s = from; s < to; s++) {
                    const x = p[s * 3], y = p[s * 3 + 1], z = p[s * 3 + 2], dx = p[s * 3 + 3] - x, dy = p[s * 3 + 4] - y, dz = p[s * 3 + 5] - z, dd = dx * dx + dy * dy + dz * dz;
                    for (let t = 1; t < STEPS - 1; t++) {
                        const rx = x - q[t * 3], ry = y - q[t * 3 + 1], rz = z - q[t * 3 + 2];
                        if (rx * rx + ry * ry + rz * rz > 0.09) continue;           // nowhere near
                        const ex = q[t * 3 + 3] - q[t * 3], ey = q[t * 3 + 4] - q[t * 3 + 1], ez = q[t * 3 + 5] - q[t * 3 + 2];
                        const ee = ex * ex + ey * ey + ez * ez, de = dx * ex + dy * ey + dz * ez, dr = dx * rx + dy * ry + dz * rz, er = ex * rx + ey * ry + ez * rz, det = dd * ee - de * de;
                        let u = det > 1e-9 ? (de * er - ee * dr) / det : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
                        let w = (de * u + er) / ee; w = w < 0 ? 0 : w > 1 ? 1 : w;
                        u = (de * w - dr) / dd; u = u < 0 ? 0 : u > 1 ? 1 : u;
                        const gx = rx + dx * u - ex * w, gy = ry + dy * u - ey * w, gz = rz + dz * u - ez * w, d = gx * gx + gy * gy + gz * gz;
                        if (d < best) { best = d; bi = s; bj = t; bu = u; bv = w; }
                    }
                }
                if (all && best < 0.0225) next[i].push(j);
                if (best >= GAP * GAP) continue;
                tooClose++;
                const at = (r, s, u, n) => r[s * 3 + n] + (r[s * 3 + 3 + n] - r[s * 3 + n]) * u;
                let x = at(p, bi, bu, 0) - at(q, bj, bv, 0), y = at(p, bi, bu, 1) - at(q, bj, bv, 1), z = at(p, bi, bu, 2) - at(q, bj, bv, 2);
                let d = Math.sqrt(best);
                if (d < 1e-4) { x = ((i * 7 + j) % 5) - 2.1; y = ((i + j * 3) % 7) - 3.1; z = 1; d = Math.hypot(x, y, z); }      // dead on: any way will do
                const f = (GAP * 1.08 - Math.sqrt(best)) * 0.3 / d;
                nudge(L, bi + (bu > 0.5 ? 1 : 0), x * f, y * f, z * f); nudge(M, bj + (bv > 0.5 ? 1 : 0), -x * f, -y * f, -z * f);
            }
            ids.forEach(id => {
                if (id === L.a || id === L.b) return;
                const c = pos[id];
                for (let s = 1; s < STEPS; s++) {
                    const x = p[s * 3] - c[0], y = p[s * 3 + 1] - c[1], z = p[s * 3 + 2] - c[2], d = Math.hypot(x, y, z);
                    if (d < BALL_GAP) { tooClose++; const f = (BALL_GAP - d) * 0.5 / (d || 1); nudge(L, s, x * f, y * f, z * f); }
                }
            });
        }
        near = next;
        if (!tooClose) { if (all) break; round += 9 - round % 10; continue; }      // clear so far: check every pair once more to be sure
        lines.forEach(l => {
            for (let n = 0; n < 3; n++) { l.q[1][n] += Math.max(-0.03, Math.min(0.03, l.push[n])); l.q[2][n] += Math.max(-0.03, Math.min(0.03, l.push[n + 3])); }
            l.push.fill(0); walk(l);
        });
    }
    return Object.fromEntries(lines.map(l => [l.a + "-" + l.b, l.q]));
}
