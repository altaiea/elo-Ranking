/* ======================================================
   KNOCKOUT TAB (Captain's Cup)
   Each month's tiers come from the previous month's final Monthly Rankings
   (js/monthly.js). Sections: Bracket (what is still to play, then every tier
   left to right), Results, Seeds, Cards and Rules (js/knockoutPanels.js).
   Results come from knockout/YYYY-MM.json.
   The rules and bracket maths live in js/knockoutRules.js.
====================================================== */
import { getPlayerName } from "./config.js";
import { loadAllHistory, loadHistoryIndex } from "./data.js";
import { loadKnockoutMonth } from "./knockoutData.js";
import { MIN_MAPS_FOR_RANKING, buildMonthlyRankings } from "./monthly.js";
import { KNOCKOUT_RULES, buildDraws, buildTiers, effectiveTierOf, isQualifierMonth, previousMonthKey, tierKey, tierName } from "./knockoutRules.js";
import { escapeHtml, monthKeyOf, monthLabel, ordinal } from "./ui.js";
import { openKnockoutCards } from "./knockoutCardsView.js";
import { renderKnockoutRules } from "./knockoutRulesView.js";
import { openKnockoutSeries, renderKnockoutHistory, seriesKey, seriesNote, setupKnockoutHistory } from "./knockoutHistoryView.js";
import { setupKnockoutPanels } from "./knockoutPanels.js";

const tierColour = index => `var(--ko-tier-${index <= 2 ? index : "x"})`;   // Premier gold, Swing silver, Challenger bronze
const shortMonth = monthKey => {
    const [y, m] = monthKey.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
};
const lastDay = monthKey => {
    const [y, m] = monthKey.split("-").map(Number);
    return new Date(y, m, 0).getDate();
};
const DEADLINE = KNOCKOUT_RULES.earlyRoundsDeadlineDay;
const deadlineText = monthKey => `by ${DEADLINE} ${shortMonth(monthKey)}`;
const finalsText = monthKey => `${DEADLINE + 1}–${lastDay(monthKey)} ${shortMonth(monthKey)}`;

// A month's Cup is over once the month has ended. November 2026 was ended early
// (Altaie, 28 Nov 2026): every series that could be played was, and the Cup Elo was
// already paid, so the series still open are shown as not played.
const ENDED_EARLY = new Set(["2026-11"]);
const cupEnded = monthKey => monthKey < monthKeyOf(new Date()) || ENDED_EARLY.has(monthKey);
const pastDeadline = monthKey => monthKey === monthKeyOf(new Date()) && new Date().getDate() > DEADLINE;

let started = false;

export function showKnockout() {
    if (started) return;
    started = true;
    init().catch(showError);
}

function showError(error) {
    console.error("Could not build the knockout:", error);
    document.getElementById("koStatus").textContent = "";
    document.getElementById("koNext").innerHTML = "";
    document.getElementById("koTiers").innerHTML = `<div class="ko-empty">The knockout could not be loaded: ${escapeHtml(error.message || error)}</div>`;
}

async function init() {
    const days = await loadHistoryIndex();
    const currentMonth = monthKeyOf(new Date());
    const historyMonths = [...new Set(days.map(day => day.date.slice(0, 7)))].sort();
    // A knockout month needs a finished month before it with history.
    const months = [...new Set(historyMonths.map(m => {
        const [y, mo] = m.split("-").map(Number);
        const d = new Date(y, mo, 1);
        return monthKeyOf(d);
    }))].filter(m => m <= currentMonth).sort().reverse();
    const selected = months.includes(currentMonth) ? currentMonth : (months[0] || currentMonth);

    const select = document.getElementById("koMonthSelect");
    select.innerHTML = (months.length ? months : [selected]).map(m =>
        `<option value="${m}" ${m === selected ? "selected" : ""}>${monthLabel(m)}</option>`).join("");
    select.addEventListener("change", () => renderMonth(select.value).catch(showError));

    setupKnockoutPanels({ koCards: () => openKnockoutCards() });
    setupKnockoutHistory();
    // A captain's name opens their Knock-out Card; "Maps" on a match opens it in Results.
    document.querySelector(".ko-poster").addEventListener("click", e => {
        const series = e.target.closest("[data-ko-series]");
        if (series) return openKnockoutSeries(series.dataset.koSeries);
        const player = e.target.closest("[data-ko-player]");
        if (player) openKnockoutCards(Number(player.dataset.koPlayer));
    });
    await renderMonth(selected);
}

async function renderMonth(monthKey) {
    const tiersBox = document.getElementById("koTiers");
    const nextBox = document.getElementById("koNext");
    const status = document.getElementById("koStatus");
    const seedsBox = document.getElementById("koStandings");
    const seedMonth = previousMonthKey(monthKey);
    document.getElementById("koMonthName").textContent = monthLabel(monthKey);
    status.textContent = "Loading…";
    tiersBox.innerHTML = nextBox.innerHTML = seedsBox.innerHTML = "";

    const [history, cup] = await Promise.all([loadAllHistory(), loadKnockoutMonth(monthKey)]);
    if (document.getElementById("koMonthSelect").value !== monthKey) return;    // another month was picked meanwhile
    // Months seeded before the site moved off Classic (up to November 2026) carry the ranking they were really
    // seeded from; later months are worked out from the history as before.
    const monthly = cup.seedRanking
        ? { ...cup.seedRanking, records: cup.seedRanking.records.map(r => ({ ...r, name: getPlayerName(r.playerId) })) }
        : buildMonthlyRankings(history, seedMonth);
    const ranked = monthly.records.filter(r => r.qualified);
    renderKnockoutHistory(monthKey, cup, history);
    renderKnockoutRules(isQualifierMonth(monthKey));
    if (!ranked.length) {
        status.textContent = "";
        tiersBox.innerHTML = `<div class="ko-empty">There are no final rankings for ${monthLabel(seedMonth)}, so ${monthLabel(monthKey)} has no knockout.</div>`;
        return;
    }

    const tiers = Array.isArray(cup.tiers) && cup.tiers.length
        ? cup.tiers.map((ids, index) => ({ index, key: tierKey(index), name: tierName(index), playerIds: ids.map(Number) }))
        : buildTiers(ranked.map(r => r.playerId), KNOCKOUT_RULES, monthKey);
    // From January 2027 ranks 5 and 6 play a Qualifier first (js/knockoutRules.js buildDraws).
    const draws = buildDraws(tiers, cup.series, cup.forfeits, monthKey);
    const month = {
        key: monthKey, ended: cupEnded(monthKey), late: pastDeadline(monthKey),
        forfeits: new Set((cup.forfeits || []).map(Number)),
        rankOf: new Map(ranked.map(r => [r.playerId, r.monthlyRank]))
    };

    status.textContent = statusText(draws, month);
    nextBox.innerHTML = nextMatches(draws, month);
    tiersBox.innerHTML = draws.map(d => tierSection(d, month)).join("");
    seedsBox.innerHTML = seedsTable(monthly, seedMonth, effectiveTierOf(tiers, cup.series, cup.forfeits, monthKey), draws, month, cup.note);
}

/* ---------------------------
   MATCHES
---------------------------- */
const played = draw => draw.bracket.rounds.flat().filter(m => !m.bye);       // the real matches of a draw
const isFinal = (draw, match) => !draw.qualifier && match.round === draw.bracket.rounds.length - 1;
const known = match => match.slots.every(s => s && s.playerId != null);

function stageName(draw, round) {
    const total = draw.bracket.rounds.length;
    if (draw.qualifier) return "Qualifier";
    if (round === total - 1) return "Final";
    return round === total - 2 ? "Semi-final" : `Round ${round + 1}`;
}

// The player in this match who gives it up, whether or not their opponent is known yet.
const quitterOf = (match, month) => match.forfeit ?? match.slots.find(s => s && month.forfeits.has(s.playerId))?.playerId ?? null;

// { kind, text } for the line under a match. kind: done, live, late, todo, wait or off.
function matchState(draw, match, month) {
    const series = match.series;
    const quitter = quitterOf(match, month);
    if (match.winner) {
        return { kind: "done", text: match.forfeit != null ? `${getPlayerName(match.forfeit)} forfeited` : seriesNote(series, match.slots[0].playerId) };
    }
    if (month.ended) return { kind: "off", text: series ? "Not finished" : "Not played" };
    if (quitter !== null) return { kind: "wait", text: `${getPlayerName(quitter)} forfeits` };
    if (!known(match)) return { kind: "wait", text: "" };
    const late = month.late && !isFinal(draw, match);
    if (series) return { kind: late ? "late" : "live", text: `${seriesNote({ format: series.format })} · ${late ? "unfinished, late" : "in progress"}` };
    return late ? { kind: "late", text: `Late, was due ${DEADLINE} ${shortMonth(month.key)}` } : { kind: "todo", text: "To play" };
}

function scoreOf(match, playerId) {
    const i = (match.series?.captains || []).map(Number).indexOf(playerId);
    return i >= 0 ? match.series.score?.[i] ?? null : null;
}

const playerButton = id => `<button type="button" class="ko-pname" data-ko-player="${id}" title="Open ${escapeHtml(getPlayerName(id))}'s Knock-out Card">${escapeHtml(getPlayerName(id))}</button>`;

/* ---------------------------
   TOP OF THE PAGE
---------------------------- */
function statusText(draws, month) {
    if (month.ended) return "This Cup is finished.";
    const matches = draws.flatMap(played);
    const done = matches.filter(m => m.winner).length;
    const dates = month.late ? `Finals are on now, until ${lastDay(month.key)} ${shortMonth(month.key)}.`
        : `Early rounds finish ${deadlineText(month.key)}, finals are ${finalsText(month.key)}.`;
    return done === matches.length ? "Every match has been played." : `${done} of ${matches.length} matches decided. ${dates}`;
}

function nextMatches(draws, month) {
    if (month.ended) return "";
    const open = draws.flatMap(draw => played(draw)
        .filter(m => known(m) && !m.winner)
        .map(match => ({ draw, match, state: matchState(draw, match, month) })));
    if (!open.length) return "";
    const card = ({ draw, match, state }) => {
        const [a, b] = match.slots.map(s => s.playerId);
        const score = match.series ? `<b class="ko-next-score">${scoreOf(match, a)}–${scoreOf(match, b)}</b>` : `<i>v</i>`;
        const when = isFinal(draw, match) ? `${KNOCKOUT_RULES.finalFormat.replace("1x ", "")} · ${finalsText(month.key)}` : `Due ${deadlineText(month.key)}`;
        return `<li style="--c:${tierColour(draw.index)}">
            <span class="ko-next-where"><b>${escapeHtml(draw.name)}</b>${draw.qualifier ? "" : ` ${stageName(draw, match.round)}`}</span>
            <span class="ko-next-who">${playerButton(a)}${score}${playerButton(b)}</span>
            <span class="ko-state ko-${state.kind}">${state.kind === "todo" ? when : escapeHtml(state.text)}</span></li>`;
    };
    return `<h3 class="ko-h3">Still to play</h3><ul class="ko-nextlist">${open.map(card).join("")}</ul>`;
}

/* ---------------------------
   BRACKETS
---------------------------- */
// "Ranks 1–4 + Qualifier winner". Tiers can be changed by hand, so the ranks are the players' own.
function rankText(draw, month) {
    if (draw.qualifier) return "Ranks 5 and 6 · winner joins Premier, loser joins Swing";
    const qualifierMonth = isQualifierMonth(month.key) && draw.index < 2 && draw.bracket.size > 1;
    const ids = qualifierMonth ? draw.playerIds.slice(0, -1) : draw.playerIds;
    const ranks = ids.map(id => month.rankOf.get(Number(id))).filter(Boolean).sort((a, b) => a - b);
    const run = ranks.length > 1 && ranks.at(-1) - ranks[0] === ranks.length - 1;
    const text = !ranks.length ? "" : `Rank${ranks.length > 1 ? "s" : ""} ${run ? `${ranks[0]}–${ranks.at(-1)}` : ranks.join(", ")}`;
    return qualifierMonth ? `${text} + Qualifier ${draw.index ? "loser" : "winner"}` : text;
}

function tierSection(draw, month) {
    const champion = !draw.qualifier && draw.bracket.champion;
    const prize = draw.qualifier ? ""
        : champion ? `<span class="ko-prize ko-prize-won"><b>${escapeHtml(getPlayerName(champion.playerId))}</b> won the tier · +${KNOCKOUT_RULES.tierWinnerBonus} Elo</span>`
        : `<span class="ko-prize">${month.ended ? "No winner" : `Winner gets +${KNOCKOUT_RULES.tierWinnerBonus} Elo`}</span>`;
    const body = draw.bracket.rounds.length ? bracketHtml(draw, month)
        : `<div class="ko-empty">Only one captain in this tier.</div>`;
    return `<section class="ko-tier" style="--c:${tierColour(draw.index)}">
        <div class="ko-tier-head"><h3>${escapeHtml(draw.name)}</h3><span class="ko-ranks">${rankText(draw, month)}</span>${prize}</div>${body}</section>`;
}

// Where each real match goes: a column per round, and rows so that a match sits level with the middle of
// the matches feeding it. Byes take no space: that player simply starts a round later.
function placeMatches(bracket) {
    const feeders = m => m.round === 0 ? [] : [0, 1].map(i => bracket.rounds[m.round - 1][m.index * 2 + i]).filter(f => !f.bye);
    const height = m => { const f = feeders(m); return f.length ? f.length * Math.max(...f.map(height)) : 1; };
    const places = [];
    const place = (match, row, span, join) => {
        const f = feeders(match);
        places.push({ match, row, span, join, fed: f.length === 2 });
        f.forEach((m, i) => place(m, row + i * span / f.length, span / f.length, f.length === 1 ? "flat" : i ? "up" : "down"));
    };
    const final = bracket.rounds.at(-1)[0];
    place(final, 1, height(final), "");
    return places.sort((a, b) => a.match.round - b.match.round || a.row - b.row);
}

function bracketHtml(draw, month) {
    const places = placeMatches(draw.bracket);
    const rounds = draw.bracket.rounds.map((_, round) => {
        const last = round === draw.bracket.rounds.length - 1 && !draw.qualifier;
        const count = places.filter(p => p.match.round === round).length;
        const name = stageName(draw, round) + (stageName(draw, round) === "Semi-final" && count > 1 ? "s" : "");
        const when = last ? `${KNOCKOUT_RULES.finalFormat.replace("1x ", "")} · ${finalsText(month.key)}` : deadlineText(month.key);
        const cells = places.filter(p => p.match.round === round).map(p =>
            `<div class="ko-cell${p.join ? ` ko-join-${p.join}` : ""}${p.fed ? " ko-fed" : ""}" style="--col:${round + 1};--row:${p.row + 1};--span:${p.span}">${matchBox(draw, p.match, month)}</div>`).join("");
        return `<div class="ko-round" style="--col:${round + 1}"><b>${name}</b><span>${when}</span></div>${cells}`;
    }).join("");
    return `<div class="ko-bracket" style="--cols:${draw.bracket.rounds.length}">${rounds}</div>`;
}

function matchBox(draw, match, month) {
    const state = matchState(draw, match, month);
    const maps = match.series ? `<button type="button" class="ko-link" data-ko-series="${seriesKey(match.series.captains)}">Maps</button>` : "";
    const foot = state.text || maps ? `<div class="ko-foot"><span class="ko-state ko-${state.kind}">${escapeHtml(state.text)}</span>${maps}</div>` : "";
    return `<div class="ko-match${isFinal(draw, match) ? " ko-final" : ""}">${slotRow(draw, match, 0, month)}${slotRow(draw, match, 1, month)}${foot}</div>`;
}

function slotRow(draw, match, side, month) {
    const slot = match.slots[side];
    if (!slot || slot.playerId == null) {
        const text = slot?.tbd || (month.ended ? "Not decided" : feederText(draw, match, side));
        return `<div class="ko-row ko-tbd"><span class="ko-seed">${slot?.seed ?? ""}</span><span class="ko-pname">${escapeHtml(text)}</span><span></span></div>`;
    }
    const id = slot.playerId;
    const won = match.winner?.playerId === id;
    const bye = match.round === 1 && draw.bracket.rounds[0][match.index * 2 + side].bye;
    const score = scoreOf(match, id);
    // The Qualifier shows the monthly ranks (5 and 6), not the seeds inside its one match.
    const seed = draw.qualifier ? slot.seed + 4 : slot.seed;
    return `<div class="ko-row${won ? " ko-won" : match.winner ? " ko-lost" : ""}">
        <span class="ko-seed" title="${draw.qualifier ? "Rank" : "Seed"} ${seed}">${seed}</span>
        <span class="ko-who">${playerButton(id)}${bye ? `<small title="Skipped round 1">bye</small>` : ""}</span>
        <span class="ko-score">${score ?? ""}${won ? `<span class="ko-tick" title="Won" aria-label="won">✓</span>` : ""}</span></div>`;
}

// "Hamz or Safy": who can still take an empty place.
function feederText(draw, match, side) {
    const feeder = draw.bracket.rounds[match.round - 1][match.index * 2 + side];
    if (known(feeder)) return feeder.slots.map(s => getPlayerName(s.playerId)).join(" or ");
    return `${stageName(draw, feeder.round)} winner`;
}

/* ---------------------------
   SEEDS
---------------------------- */
// How a player's Cup is going: { kind, text }.
function playerStatus(playerId, draws, month) {
    let status = { kind: "off", text: "–" };
    for (const draw of draws) {
        for (const match of played(draw)) {
            if (!match.slots.some(s => s?.playerId === playerId)) continue;
            const stage = stageName(draw, match.round);
            if (match.winner?.playerId === playerId) {
                if (isFinal(draw, match)) return { kind: "win", text: `Won ${draw.name}` };
            } else if (match.winner) {
                if (draw.qualifier) continue;                  // not out: the Qualifier loser plays on in Swing
                return { kind: "out", text: match.forfeit === playerId ? "Forfeited" : `Out: ${stage}` };
            } else if (month.forfeits.has(playerId)) return { kind: "out", text: "Forfeits" };
            else status = { kind: month.ended ? "off" : "in", text: month.ended ? `${stage} not ${match.series ? "finished" : "played"}` : `In: ${stage}` };
        }
    }
    return status;
}

// The highest leaderboard position a player reached in the month, e.g. "2nd x17".
function topFinish(record, maxPosition) {
    for (let p = 1; p <= maxPosition; p += 1) {
        const count = Number(record.positionCounts[p] || 0);
        if (count) return `${ordinal(p)} <small>×${count}</small>`;
    }
    return "–";
}

function seedsTable(monthly, seedMonth, tierOf, draws, month, note) {
    // Rankings worked out on the site use average spot; a month's saved seedRanking keeps the old rule.
    const average = monthly.rule === "average";
    const rows = monthly.records.map(r => {
        const tier = tierOf.get(r.playerId);
        const status = playerStatus(r.playerId, draws, month);
        return `<tr${tier ? ` style="--c:${tierColour(tier.index)}"` : ` class="ko-off"`}>
            <td class="ko-rank">${r.qualified ? r.monthlyRank : "–"}</td>
            <th scope="row">${tier ? playerButton(r.playerId) : escapeHtml(r.name)}</th>
            <td>${average ? (Number.isFinite(r.averagePosition) ? r.averagePosition.toFixed(2) : "–") : topFinish(r, monthly.maxPosition)}</td>
            <td class="ko-tiername">${tier ? escapeHtml(tier.name) : "Not qualified"}</td>
            <td><span class="ko-cup ko-cup-${status.kind}">${escapeHtml(status.text)}</span></td></tr>`;
    }).join("");
    // The month file's note, without its "12 Dec 2026 (Altaie): " stamp.
    const changed = note ? `<p class="ko-small">${escapeHtml(String(note).replace(/^\d{1,2} \w+ \d{4} \([^)]*\): /, ""))}</p>` : "";
    return `<h3 class="ko-h3">${monthLabel(seedMonth)} final rankings</h3>
        <p class="ko-small">These set the tiers and seeds. Ranked by ${average ? "average leaderboard spot after each map (lower is better)" : "maps in 1st, then 2nd, then 3rd"}. ${MIN_MAPS_FOR_RANKING} maps to qualify.</p>${changed}
        <table class="ko-table"><thead><tr><th scope="col" title="Rank">#</th><th scope="col">Player</th><th scope="col">${average ? "Avg spot" : "Top finish"}</th><th scope="col">Tier</th><th scope="col">Cup</th></tr></thead><tbody>${rows}</tbody></table>`;
}
