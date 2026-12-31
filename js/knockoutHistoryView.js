/* ======================================================
   KNOCKOUT RESULTS (Results section of the Knockout tab)
   Every Captain's Cup series of the selected month, newest first. Opening one
   shows every player's series rating (the best is the series MVP,
   js/knockoutMvp.js) and its maps; opening a map shows both line-ups.
   Maps are found by the series' mapIds in history/ (the same maps the
   Knock-out Cards count). The winner is always on the left.
====================================================== */
import { getPlayerName } from "./config.js";
import { escapeHtml, showPopup } from "./ui.js";
import { tierName } from "./knockoutRules.js";
import { mapMatchRatings, seriesRatings } from "./knockoutMvp.js";
import { showKnockoutPanel } from "./knockoutPanels.js";

let stagesNow = new Map();      // "idA-idB" -> the name js/knockout.js gives that match
let endedNow = false;           // is the month shown over?
let seriesNow = [];
let mapsByIdNow = new Map();

const name = id => escapeHtml(getPlayerName(id));

// A rating out of 10: gold for 8+, white for a good game, muted below 5.
const ratingBand = r => r >= 8 ? "koh-r-top" : r >= 6.5 ? "koh-r-good" : r >= 5 ? "" : "koh-r-low";
const ratingTag = value => `<b class="koh-r10 ${ratingBand(value)}">${value.toFixed(1)}</b>`;

function roundName(series) {
    if (series.stage) return series.stage;      // "Qualifier" (from January 2027)
    if (series.final) return "Final";
    if (series.decider) return "Decider";        // everybody on the other side had forfeited
    const size = Array.isArray(series.tierPlayers) ? series.tierPlayers.length : 0;
    let total = 0;
    while ((1 << total) < size) total += 1;
    const round = Number(series.round) || 0;
    if (total && round === total - 1) return "Final";
    if (total && round === total - 2) return "Semi-final";
    return `Round ${round + 1}`;
}

// "2026-12-03" as "3 Dec", like the dates on the brackets.
const shortDate = key => new Date(`${key}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// The same series whichever way round its captains are listed.
export const seriesKey = captains => (captains || []).map(Number).sort((a, b) => a - b).join("-");

// How a series was played and, when the map score doesn't show it, how it was won:
// "Bo9", "2x Bo5 · sets 3–0, 3–2", "2x Bo5 · won on mode totals". Sets are from firstId's side.
export function seriesNote(series, firstId) {
    const format = String(series.format || "").replace("1x ", "");
    const parts = [format];
    if (series.decidedBy === "forfeit") parts.push("won by forfeit");
    else if (series.decidedBy === "mode aggregates") parts.push("won on mode totals");
    else if (series.decidedBy === "total margin") parts.push("won on total margin");
    else if ((series.sets || []).length > 1) {
        const flip = Number(series.captains?.[0]) !== Number(firstId);
        parts.push("sets " + series.sets.map(([a, b]) => flip ? `${b}–${a}` : `${a}–${b}`).join(", "));
    }
    return parts.filter(Boolean).join(" · ");
}

// Which side (A or B) a captain played on in one map.
function sideOf(map, playerId) {
    const teams = map?.game?.teams || {};
    if ((teams.A || []).some(p => Number(p.playerId) === playerId)) return "A";
    if ((teams.B || []).some(p => Number(p.playerId) === playerId)) return "B";
    return null;
}

function teamTable(players, captainId, ratings) {
    const rows = [...(players || [])]
        .map(p => ({ id: Number(p.playerId), kills: Number(p.kills) || 0, deaths: Number(p.deaths) || 0 }))
        .sort((a, b) => (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0))
        .map(p => `<tr${p.id === captainId ? ` class="koh-cap"` : ""}><th scope="row">${name(p.id)}</th><td>${p.kills}/${p.deaths}</td><td>${ratings.has(p.id) ? ratingTag(ratings.get(p.id)) : "–"}</td></tr>`).join("");
    return `<table class="koh-table"><thead><tr><th scope="col">${name(captainId)}'s team</th><th scope="col">K/D</th><th scope="col">Rating</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function mapRow(map, index, [left, right]) {
    if (!map) return `<div class="koh-map koh-missing"><span class="koh-n">${index + 1}</span><span>Map not found in history</span></div>`;
    const teams = map.game?.teams || {};
    const result = map.game?.result || {};
    // Each map is shown from the left captain's side, so the columns never swap.
    const s1 = sideOf(map, left) || "A";
    const s2 = s1 === "A" ? "B" : "A";
    const overtime = result.type === "overtime";
    const from = (overtime ? result.overtime : result.score) || {};
    const points = side => escapeHtml(from[side === "A" ? "teamA" : "teamB"] ?? "–");
    const winSide = Number(result.winningTeam) === 1 ? "A" : Number(result.winningTeam) === 2 ? "B" : null;
    const mode = map.gameMode || map.game?.gameMode || "Map";
    const ratings = mapMatchRatings(map);
    const winner = winSide === s1 ? left : winSide === s2 ? right : null;
    return `<details class="koh-map">
        <summary>
            <span class="koh-n">${index + 1}</span>
            <span class="koh-mode">${escapeHtml(mode === "SND" ? "S&D" : mode)}${overtime ? " <small>overtime</small>" : ""}</span>
            <span class="koh-score"><b class="${winSide === s1 ? "koh-win" : ""}">${points(s1)}</b><i>–</i><b class="${winSide === s2 ? "koh-win" : ""}">${points(s2)}</b></span>
            <span class="koh-mapwin">${winner == null ? "" : `${name(winner)} won`}</span>
        </summary>
        <div class="koh-teams">${teamTable(teams[s1], left, ratings)}${teamTable(teams[s2], right, ratings)}</div>
    </details>`;
}

// Everyone's series: maps, kills/deaths, KD and average rating, best first.
function playersTable(maps, captains, seriesIndex) {
    const ratings = seriesRatings(maps);
    if (!ratings.length) return "";
    const totals = new Map();
    maps.forEach(m => Object.values(m.game?.teams || {}).forEach(team => (team || []).forEach(p => {
        const t = totals.get(Number(p.playerId)) || { kills: 0, deaths: 0 };
        t.kills += Number(p.kills) || 0;
        t.deaths += Number(p.deaths) || 0;
        totals.set(Number(p.playerId), t);
    })));
    const rows = ratings.map((e, i) => {
        const t = totals.get(e.playerId) || { kills: 0, deaths: 0 };
        const tags = (i === 0 ? `<em class="koh-tag koh-tag-mvp">MVP</em>` : "") + (captains.includes(e.playerId) ? `<em class="koh-tag">Captain</em>` : "");
        return `<tr${i === 0 ? ` class="koh-top"` : ""}><th scope="row">${name(e.playerId)}${tags}</th><td>${e.maps}</td><td>${t.kills}/${t.deaths}</td><td>${(t.deaths ? t.kills / t.deaths : t.kills).toFixed(2)}</td><td>${ratingTag(e.rating)}</td></tr>`;
    }).join("");
    return `<div class="koh-subhead"><h4>Players</h4><button type="button" class="ko-link" data-koh-mvp="${seriesIndex}">How ratings work</button></div>
        <table class="koh-table koh-players"><thead><tr><th scope="col">Player</th><th scope="col">Maps</th><th scope="col">K/D</th><th scope="col">Ratio</th><th scope="col">Rating</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// A set given up has no maps of its own, but it counts in the score.
function forfeitNote(series) {
    const by = Number(series.forfeit?.by);
    const captains = series.captains.map(Number);
    if (!captains.includes(by)) return "";
    const other = captains.find(id => id !== by);
    const set = series.sets?.[series.forfeit.set - 1];
    const score = set ? `, so it counts as ${Math.max(...set)}–${Math.min(...set)} to ${name(other)}` : "";
    return `<p class="ko-small koh-forfeit">${name(by)} forfeited ${series.forfeit.set ? `set ${Number(series.forfeit.set)}` : "the series"}${score}.</p>`;
}

function seriesBlock(series, mapsById, seriesIndex) {
    const captains = series.captains.map(Number);
    const winner = captains.includes(Number(series.winner)) ? Number(series.winner) : null;
    const flip = winner !== null && captains[0] !== winner;
    const sides = flip ? [captains[1], captains[0]] : captains;
    const score = Array.isArray(series.score) ? (flip ? [series.score[1], series.score[0]] : series.score) : [];
    const dates = (series.dates || []).map(shortDate).join(" and ");
    const maps = (series.mapIds || []).map(id => mapsById.get(id));
    const found = maps.filter(Boolean);
    const tier = Number(series.tier) || 0;
    const stage = stagesNow.get(seriesKey(captains)) || roundName(series);
    return `<details class="koh-series" data-koh-series="${seriesKey(captains)}" style="--i:${seriesIndex};--c:var(--ko-tier-${tier <= 2 ? tier : "x"})">
        <summary>
            <span class="koh-where"><span class="ko-chip">${escapeHtml(stage === "Qualifier" ? stage : tierName(tier))}</span>${stage === "Qualifier" ? "" : escapeHtml(stage)}</span>
            <span class="koh-versus"><span class="${winner === null ? "" : "koh-win"}">${name(sides[0])}</span><span class="koh-sscore">${score[0] ?? "–"}–${score[1] ?? "–"}</span><span class="${winner === null ? "" : "koh-out"}">${name(sides[1])}</span></span>
            <span class="koh-note">${escapeHtml(winner === null ? `${seriesNote({ format: series.format })} · ${endedNow ? "abandoned" : "not finished"}` : seriesNote(series, sides[0]))}</span>
        </summary>
        <div class="koh-body">
            ${dates ? `<p class="ko-small">Played ${escapeHtml(dates)}</p>` : ""}
            ${found.length ? `${playersTable(found, captains, seriesIndex)}
                <div class="koh-subhead"><h4>Maps</h4><span class="ko-small">Open a map for the line-ups</span></div>
                <div class="koh-maps">${maps.map((m, i) => mapRow(m, i, sides)).join("")}</div>${forfeitNote(series)}`
            : `${forfeitNote(series)}<p class="ko-small">No maps recorded for this series yet.</p>`}
        </div>
    </details>`;
}

// Fills the Results section for one month. Called each time the month changes.
// stages: what each series' match is called on the brackets, so both sections agree.
// ended: the month is over, so a series without a winner was abandoned.
export function renderKnockoutHistory(cup, history, stages = new Map(), ended = false) {
    const panel = document.getElementById("koHistory");
    if (!panel) return;
    const mapsById = new Map();
    (history || []).forEach(day => (day.maps || []).forEach(m => mapsById.set(m.mapId, m)));
    const lastDate = s => String((s.dates || []).at(-1) || "");
    // The file lists series in the order they were imported, which settles two on the same day.
    seriesNow = [...(cup.series || [])].reverse()
        .filter(s => Array.isArray(s.captains) && s.captains.length === 2)
        .sort((a, b) => lastDate(b).localeCompare(lastDate(a)));
    mapsByIdNow = mapsById;
    stagesNow = stages;
    endedNow = ended;
    panel.innerHTML = seriesNow.length
        ? `<div class="ko-board"><div class="ko-board-head"><h3>Results</h3><span>Newest first</span></div>
            <div class="koh-cols" aria-hidden="true"><span>Tier</span><span>Result</span><span>How</span></div>
            ${seriesNow.map((s, i) => seriesBlock(s, mapsById, i)).join("")}</div>`
        : `<div class="ko-board"><div class="ko-board-head"><h3>Results</h3></div><div class="ko-empty">No series played this month.</div></div>`;
}

// Opens the Results section at one series ("Maps" on a bracket match).
export function openKnockoutSeries(key) {
    showKnockoutPanel("koHistory");
    const block = document.querySelector(`#koHistory [data-koh-series="${key}"]`);
    if (!block) return;
    block.open = true;
    block.scrollIntoView({ block: "start" });
    block.querySelector("summary").focus({ preventScroll: true });
}

// The popup behind "How ratings work": the rating explained, and the board.
function openMvpExplainer(seriesIndex) {
    const series = seriesNow[seriesIndex];
    if (!series) return;
    const maps = (series.mapIds || []).map(id => mapsByIdNow.get(id)).filter(Boolean);
    const list = seriesRatings(maps).map((e, i) => `<li><span>${i + 1}</span><b>${name(e.playerId)}${i === 0 ? `<em class="koh-tag koh-tag-mvp">MVP</em>` : ""}</b><small>${e.maps} map${e.maps === 1 ? "" : "s"}</small>${ratingTag(e.rating)}</li>`).join("");
    showPopup(`<div class="koh-explain">
        <h2>How ratings work</h2>
        <p class="koh-lead">A match rating out of 10, like a football player rating. Half of it is how you did against your <b>own teammates</b>, half against the <b>whole lobby</b>. It is <b>not Elo</b> and doesn't change anyone's Elo or card.</p>
        <div class="koh-scale"><span><b>8+</b> carried</span><span><b>7</b> good game</span><span><b>6</b> average</span><span><b>under 5</b> rough night</span></div>
        <ul class="ko-short">
            <li><b>1 · KD</b><div>Your KD on the map minus the average KD, once for your team and once for the whole lobby (S&amp;D KD counts up to 4).</div></li>
            <li><b>2 · Kills</b><div>Your share of the kills minus an even share: ¼ of your team's, ⅛ of the lobby's in a 4v4.</div></li>
            <li><b>3 · Map</b><div>Starts at 6.0 and moves with those two: 6 + 5 × (KD × 0.36 + kills × 2.5), done for team and lobby and split 50/50, kept between 1 and 10.</div></li>
            <li><b>4 · Series</b><div>The average of your map ratings, so steady games beat one big map. The best average is the Series MVP and adds one to the trophy count on their card.</div></li>
        </ul>
        <p class="koh-foot">Winning, losing and the score margin don't change it, so the best player on the losing team can still be MVP. Only Captain's Cup series count.</p>
        <section><h3>This series</h3><ol class="koh-plist">${list}</ol></section>
    </div>`, { className: "koh-popup" });
}

export function setupKnockoutHistory() {
    document.getElementById("koHistory").addEventListener("click", e => {
        const el = e.target.closest("[data-koh-mvp]");
        if (el) openMvpExplainer(Number(el.dataset.kohMvp));
    });
}
