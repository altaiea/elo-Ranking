/* ======================================================
   MONTHLY RANKINGS (Ranks > Monthly)
   For every map a player personally played in the month: where they stood on
   the overall Elo leaderboard straight after it.
   - Every month except November 2026 (Altaie, 28 Nov 2026): ranked by average
     spot across those maps (lower is better), so weeks spent one place lower
     are not beaten by a handful of maps one place higher.
   - November 2026 only: ranked by maps in 1st, then 2nd, then 3rd, and so on,
     the rule it was played under. Its Cup games and the December Cup tiers it
     seeds stay on that rule.
   The Season view adds up each month's finish as F1-style points.
====================================================== */
import { getPlayerName } from "./config.js";
import { loadAllHistory, loadHistoryIndex, loadRebuiltDays } from "./data.js";
import { formatElo, monthKeyOf, monthLabel, ordinal } from "./ui.js";

const MIN_MAPS_FOR_RANKING = 10;

// Months still ranked by maps in 1st, 2nd, 3rd... Every other month uses average spot.
const POSITION_COUNT_MONTHS = new Set(["2026-11"]);
// Season points for a monthly finish (1st to 15th); lower finishes and unqualified months score 0.
const SEASON_POINTS = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export function monthlyRuleFor(monthKey) {
    return POSITION_COUNT_MONTHS.has(String(monthKey)) ? "positions" : "average";
}

// June to September 2026 (27 Nov 2026): the site history starts on 20 Sep, so the maps before it come
// from data/rebuilt-days.json (rebuilt from the stats snapshots, Model TR Elo). Each day carries its own
// opening leaderboard, so the months are worked out exactly as before.
async function allDays() {
    const [rebuilt, days] = await Promise.all([loadRebuiltDays(), loadAllHistory()]);
    return rebuilt.concat(days);
}

function emptyRecord(playerId) {
    return {
        playerId: Number(playerId),
        name: getPlayerName(Number(playerId)),
        wins: 0,
        losses: 0,
        mapsPlayed: 0,
        highestElo: null,
        positionCounts: {},
        positionSum: 0,
        averagePosition: null
    };
}

function positionVector(record, maxPosition) {
    const values = [];
    for (let position = 1; position <= maxPosition; position += 1) values.push(Number(record.positionCounts[position] || 0));
    return values;
}

function compareRecords(a, b, maxPosition) {
    const av = positionVector(a, maxPosition);
    const bv = positionVector(b, maxPosition);
    for (let i = 0; i < maxPosition; i += 1) {
        if (av[i] !== bv[i]) return bv[i] - av[i];
    }
    return String(a.name).localeCompare(String(b.name));
}

function compareAverage(a, b) {
    if (a.averagePosition !== b.averagePosition) return a.averagePosition - b.averagePosition;
    if (a.mapsPlayed !== b.mapsPlayed) return b.mapsPlayed - a.mapsPlayed;
    return String(a.name).localeCompare(String(b.name));
}

function sameStanding(a, b, maxPosition, rule) {
    if (!a || !b) return false;
    if (rule === "average") return Math.abs(a.averagePosition - b.averagePosition) < 1e-9;
    for (let position = 1; position <= maxPosition; position += 1) {
        if (Number(a.positionCounts[position] || 0) !== Number(b.positionCounts[position] || 0)) return false;
    }
    return true;
}

function teamForPlayer(game, playerId) {
    const teams = game?.teams || {};
    for (const key of ["A", "B"]) {
        if ((teams[key] || []).some(player => Number(player.playerId) === Number(playerId))) return key;
    }
    return null;
}

function teamWonMap(game, teamKey) {
    const winningTeam = Number(game?.result?.winningTeam);
    return (teamKey === "A" && winningTeam === 1) || (teamKey === "B" && winningTeam === 2);
}

// monthKey is "YYYY-MM" (or "YYYY" for a whole year). options.rule forces
// "average" or "positions"; by default the month's own rule is used.
export function buildMonthlyRankings(days, monthKey, options = {}) {
    const rule = options.rule || monthlyRuleFor(monthKey);
    const matchingDays = days.filter(day => String(day.date).startsWith(`${monthKey}-`));
    const records = new Map();
    const currentElo = new Map();
    const seenMaps = new Set();
    let mapCount = 0;
    let maxPosition = 0;

    for (const day of matchingDays) {
        // Each day records the complete leaderboard at its opening. Never use
        // today's current_stats.json as the baseline for an older month.
        const opening = day.openingElo;
        if (!opening || !Object.keys(opening).length) {
            throw new Error(`No opening leaderboard for ${day.date}; its monthly positions cannot be reconstructed reliably.`);
        }
        currentElo.clear();
        Object.entries(opening).forEach(([id, elo]) => {
            if (Number.isFinite(Number(elo))) currentElo.set(String(id), Number(elo));
        });
        if (!currentElo.size) throw new Error(`No valid opening ratings for ${day.date}.`);

        // The published per-day array keeps the engine's import order. Do not
        // re-sort it, or the Elo sequence would change.
        for (const map of day.maps) {
            const mapKey = String(map?.mapId || map?.fingerprint || "");
            if (mapKey && seenMaps.has(mapKey)) continue;
            if (mapKey) seenMaps.add(mapKey);
            const eloRows = Array.isArray(map?.elo) ? map.elo : [];
            if (!eloRows.length) continue;
            if (!String(map?.date || day.date).startsWith(`${monthKey}-`)) continue;

            const participants = new Set();
            for (const row of eloRows) {
                const playerId = Number(row?.playerId);
                const after = Number(row?.after);
                if (!Number.isInteger(playerId) || !Number.isFinite(after)) continue;
                participants.add(playerId);
                currentElo.set(String(playerId), after);
            }
            if (!participants.size) continue;
            mapCount += 1;

            // Same order as the main leaderboard: all ratings, descending, stable ties.
            const rankedIds = [...currentElo.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => Number(id));
            const rankById = new Map(rankedIds.map((id, index) => [id, index + 1]));
            maxPosition = Math.max(maxPosition, rankedIds.length);

            for (const row of eloRows) {
                const playerId = Number(row?.playerId);
                if (!participants.has(playerId)) continue;
                const teamKey = teamForPlayer(map?.game, playerId);
                if (!teamKey) continue; // Only actual participants earn map counts.
                if (!records.has(playerId)) records.set(playerId, emptyRecord(playerId));
                const record = records.get(playerId);
                const position = rankById.get(playerId);
                if (position) {
                    record.positionCounts[position] = (record.positionCounts[position] || 0) + 1;
                    record.positionSum += position;
                }
                record.mapsPlayed += 1;
                for (const value of [Number(row.before), Number(row.after)]) {
                    if (Number.isFinite(value) && (record.highestElo === null || value > record.highestElo)) record.highestElo = value;
                }
                if (teamWonMap(map.game, teamKey)) record.wins += 1;
                else record.losses += 1;
            }
        }
    }

    records.forEach(record => {
        const counted = Object.values(record.positionCounts).reduce((sum, n) => sum + Number(n), 0);
        record.averagePosition = counted ? record.positionSum / counted : null;
    });

    // Eligibility changes monthly placement only, never Elo or position counts.
    const sorted = [...records.values()].sort((a, b) => {
        const aQualified = a.mapsPlayed >= MIN_MAPS_FOR_RANKING;
        const bQualified = b.mapsPlayed >= MIN_MAPS_FOR_RANKING;
        if (aQualified !== bQualified) return aQualified ? -1 : 1;
        return rule === "average" ? compareAverage(a, b) : compareRecords(a, b, maxPosition);
    });
    let previous = null, displayedRank = 0, qualifiedIndex = 0;
    sorted.forEach(record => {
        record.qualified = record.mapsPlayed >= MIN_MAPS_FOR_RANKING;
        if (!record.qualified) { record.monthlyRank = null; return; }
        qualifiedIndex += 1;
        if (!sameStanding(record, previous, maxPosition, rule)) displayedRank = qualifiedIndex;
        record.monthlyRank = displayedRank;
        previous = record;
    });
    return { monthKey, rule, records: sorted, maxPosition, mapCount };
}

// The season: each month's final Monthly rank (under that month's own rule), worth
// SEASON_POINTS. Ties on points go to the better average spot over the whole year.
export function buildSeasonRankings(days, year, currentMonth) {
    const months = [...new Set(days.map(day => String(day.date).slice(0, 7)))]
        .filter(month => month.startsWith(`${year}-`) && month <= currentMonth).sort();
    const rows = new Map();
    const row = (record) => {
        if (!rows.has(record.playerId)) rows.set(record.playerId, { playerId: record.playerId, name: record.name, points: 0, finishes: {}, monthsQualified: 0 });
        return rows.get(record.playerId);
    };
    const counted = [];
    for (const month of months) {
        const monthly = buildMonthlyRankings(days, month);
        if (!monthly.records.some(record => record.qualified)) continue; // e.g. May 2026: 4 maps, nobody qualified
        counted.push(month);
        for (const record of monthly.records) {
            const entry = row(record);
            if (!record.qualified) continue;
            entry.finishes[month] = record.monthlyRank;
            entry.monthsQualified += 1;
            entry.points += SEASON_POINTS[record.monthlyRank - 1] || 0;
        }
    }
    const wholeYear = buildMonthlyRankings(days, String(year), { rule: "average" });
    const yearById = new Map(wholeYear.records.map(r => [r.playerId, r]));
    const sorted = [...rows.values()].map(entry => {
        const y = yearById.get(entry.playerId);
        return { ...entry, averagePosition: y ? y.averagePosition : null, mapsPlayed: y ? y.mapsPlayed : 0, wins: y ? y.wins : 0, losses: y ? y.losses : 0 };
    }).sort((a, b) => b.points - a.points
        || (a.averagePosition ?? Infinity) - (b.averagePosition ?? Infinity)
        || String(a.name).localeCompare(String(b.name)));
    sorted.forEach((entry, i) => { entry.seasonRank = i + 1; });
    return { year, months: counted, records: sorted };
}

function formatSpot(value) {
    return Number.isFinite(value) ? value.toFixed(2) : "—";
}

function positionBreakdown(record, maxPosition) {
    const largest = Math.max(1, ...Object.values(record.positionCounts || {}).map(Number));
    const lines = [];
    for (let position = 1; position <= maxPosition; position += 1) {
        const count = Number(record.positionCounts[position] || 0);
        if (!count) continue;
        lines.push(`<div class="monthly-position-line">
            <span>${ordinal(position)}</span>
            <div class="monthly-position-track"><div class="monthly-position-fill${position === 1 ? " monthly-position-first" : ""}" style="width:${(count / largest) * 100}%"></div></div>
            <strong>${count}</strong>
        </div>`);
    }
    return lines.join("") || "No counted positions.";
}

async function renderMonth(monthKey) {
    const content = document.getElementById("monthlyRankingsBody");
    if (!content) return;
    content.classList.remove("monthly-empty");
    content.innerHTML = `<div class="monthly-loading">Loading ${monthLabel(monthKey)}…</div>`;
    try {
        const days = await allDays();
        const monthly = buildMonthlyRankings(days, monthKey);
        const rebuilt = days.some(day => day.date.startsWith(`${monthKey}-`) && day.date < "2026-09-20");
        if (!monthly.records.length) {
            content.innerHTML = `<div class="monthly-empty">No maps in ${monthLabel(monthKey)}.</div>`;
            return;
        }
        const status = monthKey === monthKeyOf(new Date()) ? "In progress" : "Final";
        const average = monthly.rule === "average";
        const more = r => MIN_MAPS_FOR_RANKING - r.mapsPlayed;
        content.innerHTML = `
            <div class="monthly-summary"><span class="monthly-report-status">${status}</span> · ${average ? "Ranked by average spot" : "Ranked by maps in 1st, then 2nd, then 3rd"} · ${monthly.mapCount} map${monthly.mapCount === 1 ? "" : "s"}${rebuilt ? (monthKey === "2026-09" ? " · maps before 20 Sep rebuilt from the stats snapshots" : " · rebuilt from the stats snapshots") : ""}</div>
            <div class="monthly-table-wrap">
                <table class="monthly-table">
                    <thead><tr><th>Rank</th><th>Player</th><th>${average ? "Avg spot" : "Maps in 1st"}</th><th>W/L</th><th>Peak Elo</th></tr></thead>
                    <tbody>
                        ${monthly.records.map(record => `<tr class="monthly-player-row" data-monthly-player="${record.playerId}" tabindex="0" role="button" aria-expanded="false">
                                <td class="monthly-rank">${record.qualified ? record.monthlyRank : '<span class="monthly-provisional">Provisional</span>'}</td>
                                <td class="monthly-player-name">${record.name}</td>
                                <td class="monthly-first-count">${average ? formatSpot(record.averagePosition) : Number(record.positionCounts[1] || 0)}</td>
                                <td>${record.wins}–${record.losses}</td>
                                <td>${formatElo(record.highestElo)}</td>
                            </tr>
                            <tr class="monthly-breakdown-row" data-monthly-breakdown="${record.playerId}" hidden>
                                <td colspan="5">
                                    <div class="monthly-player-summary">${record.mapsPlayed} maps${average ? ` · average spot ${formatSpot(record.averagePosition)}` : ""}${record.qualified ? "" : ` · ${more(record)} more to qualify`}</div>
                                    <div class="monthly-position-breakdown">${positionBreakdown(record, monthly.maxPosition)}</div>
                                </td>
                            </tr>`).join("")}
                    </tbody>
                </table>
            </div>`;
        content.querySelectorAll(".monthly-player-row").forEach(row => {
            const toggle = () => {
                const detail = content.querySelector(`[data-monthly-breakdown="${row.dataset.monthlyPlayer}"]`);
                detail.hidden = !detail.hidden;
                row.setAttribute("aria-expanded", String(!detail.hidden));
            };
            row.addEventListener("click", toggle);
            row.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); }
            });
        });
    } catch (error) {
        content.textContent = `Monthly rankings could not be loaded: ${String(error.message || error)}`;
        content.classList.add("monthly-empty");
    }
}

const SEASON_PREFIX = "season-";

async function renderSeason(year) {
    const content = document.getElementById("monthlyRankingsBody");
    if (!content) return;
    content.classList.remove("monthly-empty");
    content.innerHTML = `<div class="monthly-loading">Loading the ${year} season…</div>`;
    try {
        const currentMonth = monthKeyOf(new Date());
        const season = buildSeasonRankings(await allDays(), year, currentMonth);
        if (!season.records.length) {
            content.innerHTML = `<div class="monthly-empty">No maps in ${year}.</div>`;
            return;
        }
        const status = String(year) === currentMonth.slice(0, 4) ? "In progress" : "Final";
        const shortMonth = month => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(undefined, { month: "short" });
        content.innerHTML = `
            <div class="monthly-summary"><span class="monthly-report-status">${status}</span> · Points for each monthly finish: ${SEASON_POINTS.join(", ")} (1st to 15th) · Not qualified scores 0</div>
            <div class="monthly-table-wrap">
                <table class="monthly-table">
                    <thead><tr><th>Rank</th><th>Player</th><th>Points</th>${season.months.map(m => `<th>${shortMonth(m)}</th>`).join("")}<th>Avg spot</th></tr></thead>
                    <tbody>
                        ${season.records.map(r => `<tr class="monthly-player-row">
                                <td class="monthly-rank">${r.seasonRank}</td>
                                <td class="monthly-player-name">${r.name}</td>
                                <td class="monthly-first-count">${r.points}</td>
                                ${season.months.map(m => `<td>${r.finishes[m] ? ordinal(r.finishes[m]) : "–"}</td>`).join("")}
                                <td>${formatSpot(r.averagePosition)}</td>
                            </tr>`).join("")}
                    </tbody>
                </table>
            </div>`;
    } catch (error) {
        content.textContent = `The season could not be loaded: ${String(error.message || error)}`;
        content.classList.add("monthly-empty");
    }
}

let shown = false;

// Fills the Monthly page the first time it is opened.
export async function showMonthlyRankings() {
    const root = document.getElementById("monthlyRoot");
    if (!root || shown) return;
    shown = true;
    try {
        const days = (await loadRebuiltDays()).concat(await loadHistoryIndex());
        const currentMonth = monthKeyOf(new Date());
        const months = [...new Set(days.map(day => String(day.date).slice(0, 7)))]
            .filter(month => /^\d{4}-\d{2}$/.test(month) && month <= currentMonth).sort().reverse();
        // On the first of every month the last completed month becomes the
        // default final report. The ongoing month remains selectable.
        const selected = months.find(month => month < currentMonth) || months[0] || currentMonth;
        const selectable = months.length ? months : [currentMonth];
        const seasons = [...new Set(selectable.map(month => month.slice(0, 4)))].sort().reverse();
        root.innerHTML = `
            <div class="monthly-rankings-popup">
                <div class="monthly-popup-header">
                    <p>Ranked by average leaderboard spot across your maps (November 2026: by maps in 1st, then 2nd, then 3rd). ${MIN_MAPS_FOR_RANKING} maps to qualify.</p>
                    <label class="monthly-month-label">Month
                        <select id="monthlyMonthSelect">${seasons.map(year => `<option value="${SEASON_PREFIX}${year}">${year} Season${year === currentMonth.slice(0, 4) ? " · In progress" : " · Final"}</option>`).join("")}${selectable.map(month => `<option value="${month}" ${month === selected ? "selected" : ""}>${monthLabel(month)}${month === currentMonth ? " · In progress" : " · Final"}</option>`).join("")}</select>
                    </label>
                </div>
                <div id="monthlyRankingsBody"></div>
            </div>`;
        const select = document.getElementById("monthlyMonthSelect");
        select.addEventListener("change", () => {
            if (select.value.startsWith(SEASON_PREFIX)) renderSeason(select.value.slice(SEASON_PREFIX.length));
            else renderMonth(select.value);
        });
        renderMonth(selected);
    } catch (error) {
        shown = false;      // try again the next time the page is opened
        root.innerHTML = `<div class="monthly-empty">Monthly rankings could not be loaded.</div>`;
        console.error("Could not open monthly rankings:", error);
    }
}
