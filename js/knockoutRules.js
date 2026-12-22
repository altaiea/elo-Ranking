// ===============================
// CAPTAIN'S CUP (KNOCKOUT) RULES
// ===============================
// The rules and bracket maths for the monthly knockout. No page code, so the
// Three.js game (and a port in the parser) can use exactly the same numbers.
//
// How a month works:
//   - Tiers come from the PREVIOUS month's final Monthly Rankings (qualified
//     players only).
//   - From January 2027: ranks 5 and 6 play a Qualifier. Premier is ranks 1-4
//     plus the Qualifier winner (seed 5, so seeds 1-3 get byes and 4 plays 5).
//     Swing is ranks 7-9 plus the Qualifier loser (seed 4). Everyone else is
//     one bottom tier (Challenger). The month's tiers[0] stays ranks 1-6;
//     buildDraws() turns the tiers into the brackets.
//   - Up to December 2026: Premier was ranks 1-6, then tiers of 4 (Swing,
//     Challenger, ...). One to three players left over joined the last tier,
//     which then got byes for its top seeds.
//   - Each tier is a tennis-seeded knockout: seeds 1 and 2 sit in opposite
//     halves, so they can only meet in the final.
//   - Every round before the final is played as 2x Bo5, 1x Bo7 or 1x Bo9
//     (captains' choice, Bo9 preferred) and must be done by the end of week 3.
//     The final is a Bo9 in the last week.
//   - Elo works as normal for everyone. For the two captains a cup series is
//     counted as one result: their Elo changes from every map in the series
//     (both sets for 2x Bo5) are added up, and that series total is
//     multiplied by 1.5 (win or loss). There is no wager (dropped 17 Nov 2026).
//   - The tier winner gets +20 Elo.

export const KNOCKOUT_RULES = {
    premierSize: 6,
    tierSize: 4,
    tierNames: ["Premier", "Swing", "Challenger"],
    captainMultiplier: 1.5,
    wagerMultiplier: 1.5,     // no 2x wager any more (17 Nov 2026): every series is 1.5x
    tierWinnerBonus: 20,
    earlyRoundFormats: ["2x Bo5", "1x Bo7", "1x Bo9"],
    preferredEarlyFormat: "1x Bo9",
    finalFormat: "1x Bo9",
    earlyRoundsDeadlineDay: 21,  // end of week 3; the final is played from the 22nd
    qualifierFrom: "2027-01",    // from this month on, ranks 5 and 6 play a Qualifier
    swingSize: 3                 // Swing before the Qualifier loser joins
};

export const tierName = index => KNOCKOUT_RULES.tierNames[index] || `Tier ${index + 1}`;
export const tierKey = index => tierName(index).toLowerCase().replace(/[^a-z0-9]+/g, "-");

// "2026-11" -> "2026-10"
export function previousMonthKey(monthKey) {
    const [y, m] = String(monthKey).split("-").map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Does this month use the Qualifier draw? (January 2027 on, with a full Premier of 6.)
export function isQualifierMonth(monthKey, tiers = null, rules = KNOCKOUT_RULES) {
    if (!monthKey || String(monthKey) < rules.qualifierFrom) return false;
    if (!tiers) return true;
    const premier = tiers[0]?.playerIds || tiers[0] || [];
    return premier.length === rules.premierSize;
}

// rankedIds: player ids in final monthly-ranking order (qualified players only).
// monthKey: the cup month (decides the Qualifier format). Returns [{ index, key, name, playerIds }].
export function buildTiers(rankedIds, rules = KNOCKOUT_RULES, monthKey = null) {
    const ids = rankedIds.map(Number);
    const groups = [];
    if (isQualifierMonth(monthKey, null, rules) && ids.length >= rules.premierSize) {
        const swingEnd = rules.premierSize + rules.swingSize;
        [ids.slice(0, rules.premierSize), ids.slice(rules.premierSize, swingEnd), ids.slice(swingEnd)]
            .filter(g => g.length).forEach(g => groups.push(g));
        return groups.map((playerIds, index) => ({ index, key: tierKey(index), name: tierName(index), playerIds }));
    }
    if (ids.length) groups.push(ids.slice(0, rules.premierSize));
    for (let i = rules.premierSize; i < ids.length; i += rules.tierSize) groups.push(ids.slice(i, i + rules.tierSize));
    // A short last group (1-3 players) joins the tier above it, unless that is Premier.
    const last = groups[groups.length - 1];
    if (groups.length > 2 && last.length < rules.tierSize) groups[groups.length - 2].push(...groups.pop());
    return groups.map((playerIds, index) => ({ index, key: tierKey(index), name: tierName(index), playerIds }));
}

// Slot order for a bracket of `size` (a power of two), tennis style:
// 4 -> [1,4,2,3], 8 -> [1,8,4,5,2,7,3,6]. The first half of the list is the
// top half of the draw.
export function seedOrder(size) {
    let order = [1];
    while (order.length < size) {
        const n = order.length * 2;
        order = order.flatMap(s => [s, n + 1 - s]);
    }
    return order;
}

const samePair = (a, b) => a.length === 2 && b.length === 2 &&
    ((a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]));

// Builds the rounds of one tier and fills in results.
// series: [{ captains: [idA, idB], winner: id, score?: [a, b], format?, multiplier? }]
// Returns { size, rounds: [[match...]...], champion } where a match is
// { round, index, slots: [{ seed, playerId } | null, ...], bye, series, winner }.
// forfeits: players who give up their next match this month (the month file's
// "forfeits"). Once their opponent is known, the opponent goes through.
// If both players of a match give up it is void: nobody goes through, and whoever
// would have met the winner goes straight through too (match.walkover).
// A playerIds entry may be { tbd: "Qualifier winner" }: seeded, but not known yet.
// Its slot is { seed, playerId: null, tbd } and its match waits.
const NOBODY = { seed: null, playerId: null, nobody: true };      // the place left by a void match

export function buildBracket(playerIds, series = [], forfeits = []) {
    const n = playerIds.length;
    const gaveUp = new Set((forfeits || []).map(Number));
    if (!n) return { size: 0, rounds: [], champion: null, forfeits: [...gaveUp] };
    let size = 1;
    while (size < n) size *= 2;
    const entry = seed => {
        if (seed > n) return null;
        const p = playerIds[seed - 1];
        return p && typeof p === "object" ? { seed, playerId: null, tbd: p.tbd } : { seed, playerId: Number(p) };
    };

    const rounds = [];
    let current = seedOrder(size).map(entry);
    if (size === 1) return { size, rounds: [], champion: current[0], forfeits: [...gaveUp] };

    for (let round = 0; current.length > 1; round += 1) {
        const matches = [];
        const next = [];
        for (let i = 0; i < current.length; i += 2) {
            const slots = [current[i], current[i + 1]];
            const present = slots.filter(s => s && !s.nobody);
            const match = { round, index: i / 2, slots, bye: false, series: null, winner: null, forfeit: null, walkover: false, void: false };
            if (present.length === 1 && round === 0) {
                // A seed with no opponent in the first round goes straight through.
                match.bye = true;
                match.winner = present[0];
            } else if (slots.some(s => s?.nobody)) {
                match.walkover = true;
                const other = slots.find(s => !s?.nobody);         // undefined: both sides are empty for good
                if (other === undefined || (other && gaveUp.has(other.playerId))) match.void = true;
                else if (other?.playerId != null) match.winner = other;
            } else if (present.length === 2 && present.every(s => s.playerId != null)) {
                const pair = present.map(s => s.playerId);
                match.series = series.find(s => samePair((s.captains || []).map(Number), pair)) || null;
                const winnerId = Number(match.series?.winner);
                match.winner = present.find(s => s.playerId === winnerId) || null;
                const quit = present.filter(s => gaveUp.has(s.playerId));
                if (!match.winner && quit.length === 1) {
                    match.forfeit = quit[0].playerId;
                    match.winner = present.find(s => s !== quit[0]);
                }
                match.void = !match.winner && quit.length === 2;
            }
            matches.push(match);
            next.push(match.void ? NOBODY : match.winner);
        }
        rounds.push(matches);
        current = next;
    }
    return { size, rounds, champion: current[0]?.nobody ? null : current[0] || null, forfeits: [...gaveUp] };
}

// Multiplier on a captain's series total Elo change (always 1.5: the wager was dropped).
export function captainMultiplier(seriesEntry, rules = KNOCKOUT_RULES) {
    return seriesEntry?.wager ? rules.wagerMultiplier : rules.captainMultiplier;
}

// The month's Qualifier (ranks 5 v 6): { winner, loser } as player ids, or nulls while undecided.
// isVoid: both forfeited, so nobody joins Premier or Swing from it.
export function qualifierResult(tiers, series = [], forfeits = []) {
    const pair = (tiers[0]?.playerIds || tiers[0] || []).slice(4, 6).map(Number);
    const bracket = buildBracket(pair, series, forfeits);
    const winner = bracket.champion?.playerId ?? null;
    if (winner == null) return { pair, winner: null, loser: null, isVoid: bracket.rounds[0][0].void };
    return { pair, winner, loser: pair.find(id => id !== winner), isVoid: false };
}

// Every bracket of a cup month, in page order:
// [{ index, key, name, qualifier, playerIds, tierPlayers, bracket }].
// tiers: [{ index, key, name, playerIds }] as buildTiers gives them.
// Up to December 2026 that is one bracket per tier. Qualifier months add the
// Qualifier first, then Premier = seeds 1-4 + its winner, Swing = 7-9 + its loser
// (nobody joins them when both Qualifier players forfeit).
export function buildDraws(tiers, series = [], forfeits = [], monthKey = null) {
    const draw = (tier, name, playerIds, qualifier = false) => ({
        index: tier.index, key: qualifier ? "qualifier" : tier.key, name, qualifier, playerIds,
        tierPlayers: playerIds.filter(p => typeof p !== "object").map(Number),
        bracket: buildBracket(playerIds, series, forfeits)
    });
    if (!isQualifierMonth(monthKey, tiers)) return tiers.map(t => draw(t, t.name, t.playerIds));
    const { pair, winner, loser, isVoid } = qualifierResult(tiers, series, forfeits);
    const joins = (id, tbd) => isVoid ? [] : [id ?? { tbd }];
    const premier = tiers[0];
    const swing = tiers[1] || { index: 1, key: tierKey(1), name: tierName(1), playerIds: [] };
    return [
        draw(premier, "Qualifier", pair, true),
        draw(premier, premier.name, [...premier.playerIds.slice(0, 4), ...joins(winner, "Qualifier winner")]),
        draw(swing, swing.name, [...swing.playerIds, ...joins(loser, "Qualifier loser")]),
        ...tiers.slice(2).map(t => draw(t, t.name, t.playerIds))
    ];
}

// Where everyone plays this month: Map id -> tier. While the Qualifier is
// undecided, ranks 5 and 6 are in Premier; then the loser moves to Swing.
export function effectiveTierOf(tiers, series = [], forfeits = [], monthKey = null) {
    const out = new Map();
    tiers.forEach(t => t.playerIds.forEach(id => out.set(Number(id), t)));
    if (isQualifierMonth(monthKey, tiers)) {
        const { loser } = qualifierResult(tiers, series, forfeits);
        if (loser != null) out.set(loser, tiers[1] || { index: 1, key: tierKey(1), name: tierName(1), playerIds: [] });
    }
    return out;
}
