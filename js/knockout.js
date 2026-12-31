/* ======================================================
   KNOCKOUT TAB (Captain's Cup)
   Each month's tiers come from the previous month's final Monthly Rankings
   (js/monthly.js). Sections: Bracket (the matches still to play and each tier's
   winner, then every tier left to right), Results, Seeds, Cards and Rules (js/knockoutPanels.js).
   Results come from knockout/YYYY-MM.json.
   The rules and bracket maths live in js/knockoutRules.js.
====================================================== */
import { getPlayerName } from "./config.js";
import { loadAllHistory, loadHistoryIndex } from "./data.js";
import { loadKnockoutMonth } from "./knockoutData.js";
import { MIN_MAPS_FOR_RANKING, buildMonthlyRankings } from "./monthly.js";
import { KNOCKOUT_RULES, buildDraws, buildTiers, effectiveTierOf, isQualifierMonth, previousMonthKey, tierKey, tierName } from "./knockoutRules.js";
import { escapeHtml, monthKeyOf, monthLabel, ordinal } from "./ui.js";
import { fillVersusCards, openKnockoutCards, setKnockoutCardsMonth } from "./knockoutCardsView.js";
import { renderKnockoutRules } from "./knockoutRulesView.js";
import { openKnockoutSeries, renderKnockoutHistory, seriesKey, seriesNote, setupKnockoutHistory } from "./knockoutHistoryView.js";
import { setupKnockoutPanels } from "./knockoutPanels.js";
import { playTierWins, winnerCardHtml, winnerHeadHtml, winnerMidHtml } from "./knockoutWinner.js";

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
// already paid, so the series still open are shown as abandoned.
const ENDED_EARLY = new Set(["2026-11"]);
const cupEnded = monthKey => monthKey < monthKeyOf(new Date()) || ENDED_EARLY.has(monthKey);
const pastDeadline = monthKey => monthKey === monthKeyOf(new Date()) && new Date().getDate() > DEADLINE;

let started = null;

// Builds the page the first time (js/warmUp.js may do that while it is still hidden). Resolves when it is built.
export function showKnockout() {
    if (!started) started = init().catch(showError);
    return started;
}

function showError(error) {
    console.error("Could not build the knockout:", error);
    document.getElementById("koStatus").textContent = "";
    document.getElementById("koNext").innerHTML = "";
    const text = `The knockout could not be loaded. Refresh the page to try again. (${escapeHtml(error.message || error)})`;
    document.getElementById("koTiers").innerHTML = `<div class="ko-empty">${text}</div>`;
    document.getElementById("koStandings").innerHTML = emptyBoard("Seeds", text);
    document.getElementById("koHistory").innerHTML = emptyBoard("Results", text);
    const monthKey = document.getElementById("koMonthSelect").value || monthKeyOf(new Date());
    renderKnockoutRules(isQualifierMonth(monthKey), monthLabel(monthKey));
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
    document.getElementById("koNext").addEventListener("keydown", e => {
        const card = (e.key === "Enter" || e.key === " ") && e.target.closest(".ko-vs-card");
        if (!card) return;
        e.preventDefault();
        openKnockoutCards(Number(card.dataset.koPlayer));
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
    setKnockoutCardsMonth(monthKey, cupEnded(monthKey));

    const [history, cup] = await Promise.all([loadAllHistory(), loadKnockoutMonth(monthKey)]);
    if (document.getElementById("koMonthSelect").value !== monthKey) return;    // another month was picked meanwhile
    // Months seeded before the site moved off Classic (up to November 2026) carry the ranking they were really
    // seeded from; later months are worked out from the history as before.
    const monthly = cup.seedRanking
        ? { ...cup.seedRanking, records: cup.seedRanking.records.map(r => ({ ...r, name: getPlayerName(r.playerId) })) }
        : buildMonthlyRankings(history, seedMonth);
    const ranked = monthly.records.filter(r => r.qualified);
    if (!ranked.length) {
        const text = `There are no final rankings for ${monthLabel(seedMonth)}, so ${monthLabel(monthKey)} has no knockout.`;
        status.textContent = "";
        tiersBox.innerHTML = `<div class="ko-empty">${text}</div>`;
        seedsBox.innerHTML = emptyBoard("Seeds", text);
        renderKnockoutHistory(cup, history, new Map(), cupEnded(monthKey));
        renderKnockoutRules(isQualifierMonth(monthKey), monthLabel(monthKey));
        return;
    }

    const tiers = Array.isArray(cup.tiers) && cup.tiers.length
        ? cup.tiers.map((ids, index) => ({ index, key: tierKey(index), name: tierName(index), playerIds: ids.map(Number) }))
        : buildTiers(ranked.map(r => r.playerId), KNOCKOUT_RULES, monthKey);
    // From January 2027 ranks 5 and 6 play a Qualifier first (js/knockoutRules.js buildDraws).
    const draws = buildDraws(tiers, cup.series, cup.forfeits, monthKey);
    const month = {
        key: monthKey, qualifier: draws.some(d => d.qualifier),
        qualifierPair: new Set(draws.find(d => d.qualifier)?.tierPlayers), label: monthLabel(monthKey), ended: cupEnded(monthKey), late: pastDeadline(monthKey),
        forfeits: new Set((cup.forfeits || []).map(Number)),
        rankOf: new Map(ranked.map(r => [r.playerId, r.monthlyRank]))
    };

    status.textContent = statusText(draws, month);
    renderKnockoutHistory(cup, history, stagesOf(draws), month.ended);
    renderKnockoutRules(month.qualifier, month.label);
    nextBox.innerHTML = nextMatches(draws, month);
    const cards = fillVersusCards(nextBox, monthKey).catch(error => console.error("Could not draw the cards:", error))     // the names stay
        .then(() => playTierWins(nextBox));
    tiersBox.innerHTML = draws.map(d => tierSection(d, month)).join("");
    seedsBox.innerHTML = seedsTable(monthly, seedMonth, effectiveTierOf(tiers, cup.series, cup.forfeits, monthKey), draws, month, cup.note);
    return cards;      // the page is already up; this only tells js/warmUp.js when the cards' pictures are known
}

/* ---------------------------
   MATCHES
---------------------------- */
const played = draw => draw.bracket.rounds.flat().filter(m => !m.bye);       // the real matches of a draw
const isFinal = (draw, match) => !draw.qualifier && match.round === draw.bracket.rounds.length - 1;
// The match that decides a tier: the final, or an earlier one when everybody on the other side forfeited.
const decides = (draw, match) => !draw.qualifier && !match.void && !match.walkover &&
    draw.bracket.rounds.slice(match.round + 1).every((round, i) => round[match.index >> (i + 1)].walkover);
// The +20 is paid with a series, so a tier won by forfeit has none.
const bonusPaid = match => Boolean(match.series && match.winner && match.forfeit == null);
const toPlay = draw => played(draw).filter(m => !m.void && !m.walkover);     // leaves out matches nobody can play
const known = match => match.slots.every(s => s && s.playerId != null);

function stageName(draw, round) {
    const total = draw.bracket.rounds.length;
    if (draw.qualifier) return "Qualifier";
    if (round === total - 1) return "Final";
    return round === total - 2 ? "Semi-final" : `Round ${round + 1}`;
}

// What a match is called in Still to play and Results.
const matchName = (draw, match) => decides(draw, match) && !isFinal(draw, match) ? "Decider" : stageName(draw, match.round);

// Map "idA-idB" -> what that series' match is called.
const stagesOf = draws => new Map(draws.flatMap(draw => played(draw).filter(m => m.series)
    .map(match => [seriesKey(match.series.captains), matchName(draw, match)])));

// The player in this match who gives it up, whether or not their opponent is known yet.
const quitterOf = (match, month) => match.forfeit ?? match.slots.find(s => s && month.forfeits.has(s.playerId))?.playerId ?? null;

// { kind, text } for the line under a match. kind: done, live, late, todo, wait or off.
function matchState(draw, match, month) {
    const series = match.series;
    const quitter = quitterOf(match, month);
    if (match.void) {
        const names = match.slots.filter(s => s?.playerId != null).map(s => getPlayerName(s.playerId));
        return { kind: "done", text: names.length === 2 ? "Both forfeited" : names.length ? `${names[0]} forfeited` : "Not played" };
    }
    if (match.walkover) return { kind: "wait", text: "Not needed, no opponent left" };
    if (match.winner) {
        return { kind: "done", text: match.forfeit != null ? `${getPlayerName(match.forfeit)} forfeited` : seriesNote(series, match.slots[0].playerId) };
    }
    if (month.ended) return { kind: "off", text: "Abandoned" };      // a new month started before it was decided (Altaie, 31 Dec 2026)
    if (quitter !== null) return { kind: "wait", text: `${getPlayerName(quitter)} forfeits` };
    if (!known(match)) return { kind: "wait", text: "" };
    const late = month.late && !decides(draw, match);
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
    const matches = draws.flatMap(toPlay);
    const done = matches.filter(m => m.winner).length;
    const dates = month.late ? `Finals are on now, until ${lastDay(month.key)} ${shortMonth(month.key)}.`
        : `Early rounds finish ${deadlineText(month.key)}, finals are ${finalsText(month.key)}.`;
    return done === matches.length ? "Every match has been played." : `${done} of ${matches.length} matches decided. ${dates}`;
}

// The head to heads above the brackets: every match still to play, and the match that decided each tier
// that has been won, which stays up with its winner declared (js/knockoutWinner.js).
function nextMatches(draws, month) {
    const shown = draws.flatMap(draw => toPlay(draw)
        .filter(m => known(m) && (m.winner ? decides(draw, m) : !month.ended))
        .map(match => ({ draw, match, state: matchState(draw, match, month) })));
    if (!shown.length) return "";
    const card = ({ draw, match, state }) => {
        const [a, b] = match.slots.map(s => s.playerId);
        const winner = match.winner?.playerId ?? null;
        const score = match.series ? `<b class="ko-vs-score">${scoreOf(match, a)}–${scoreOf(match, b)}</b><small>so far</small>` : `<b>VS</b>`;
        const when = isFinal(draw, match) ? `${KNOCKOUT_RULES.finalFormat.replace("1x ", "")} · ${finalsText(month.key)}`
            : decides(draw, match) ? `By ${lastDay(month.key)} ${shortMonth(month.key)}` : deadlineText(month.key);       // a decider can wait for finals week
        const stage = draw.qualifier ? "" : matchName(draw, match);
        const right = winner === null
            ? `<span class="ko-state ko-${state.kind}">${state.kind === "todo" ? when : escapeHtml([seriesNote({ format: match.series?.format }), state.kind === "late" ? "late" : ""].filter(Boolean).join(" · "))}</span>`
            : `<span class="ko-vs-prize">${bonusPaid(match) ? `+${KNOCKOUT_RULES.tierWinnerBonus} Elo` : "By forfeit"}</span>`;
        const card = id => `<div class="ko-vs-card${winner === null ? "" : winner === id ? " ko-vs-won" : " ko-vs-lost"}" role="button" tabindex="0" data-ko-player="${id}" aria-label="Open ${escapeHtml(getPlayerName(id))}'s Knock-out Card${winner === id ? ", tier winner" : ""}"><div class="ko-vs-face" data-ko-vs="${id}"><b>${escapeHtml(getPlayerName(id))}</b></div>${winner === null ? "" : winnerCardHtml(winner === id, draw.index)}</div>`;
        return `<li class="ko-board${winner === null ? "" : " ko-vs-decided"}" style="--c:${tierColour(draw.index)}">
            <div class="ko-board-head"><h3><span class="ko-chip">${escapeHtml(draw.name)}</span>${winner === null ? stage : winnerHeadHtml(stage, getPlayerName(winner))}</h3>${right}</div>
            <div class="ko-vs">${card(a)}<div class="ko-vs-mid">${winner === null ? score : winnerMidHtml(match, scoreOf(match, a), scoreOf(match, b))}</div>${card(b)}</div></li>`;
    };
    const won = shown.filter(({ match }) => match.winner).length;
    const title = !won ? "Still to play" : won === shown.length ? (won > 1 ? "Tier winners" : "Tier winner")
        : shown.every(({ draw, match }) => decides(draw, match)) ? "The finals" : "Finals and matches to play";
    return `<h3 class="ko-h3">${title}</h3><ul class="ko-nextlist">${shown.map(card).join("")}</ul>`;
}

/* ---------------------------
   BRACKETS
---------------------------- */
// "Ranks 1–4 + Qualifier winner". Tiers can be changed by hand, so the ranks are the players' own.
function rankText(draw, month) {
    if (draw.qualifier) return "Winner joins Premier, loser joins Swing";
    const joined = month.qualifier && draw.index < 2;
    const ids = joined ? draw.playerIds.filter(id => typeof id !== "object" && !month.qualifierPair.has(Number(id))) : draw.playerIds;
    const ranks = ids.map(id => month.rankOf.get(Number(id))).filter(Boolean).sort((a, b) => a - b);
    const run = ranks.length > 1 && ranks.at(-1) - ranks[0] === ranks.length - 1;
    const text = !ranks.length ? "" : `Rank${ranks.length > 1 ? "s" : ""} ${run ? `${ranks[0]}–${ranks.at(-1)}` : ranks.join(", ")}`;
    return joined && ids.length < draw.playerIds.length ? [text, `Qualifier ${draw.index ? "loser" : "winner"}`].filter(Boolean).join(" + ") : text;
}

function tierSection(draw, month) {
    const rounds = draw.bracket.rounds;
    const champion = !draw.qualifier && rounds.length && draw.bracket.champion;       // a captain alone in a tier wins nothing
    const paid = champion && played(draw).some(m => bonusPaid(m) && decides(draw, m));
    const prize = draw.qualifier || !rounds.length ? ""
        : champion ? `<span class="ko-prize ko-prize-won"><b>${escapeHtml(getPlayerName(champion.playerId))}</b> won the tier ${paid ? `· +${KNOCKOUT_RULES.tierWinnerBonus} Elo` : "by forfeit"}</span>`
        : `<span class="ko-prize">${month.ended || rounds.at(-1)[0].void ? "No winner" : `Winner +${KNOCKOUT_RULES.tierWinnerBonus} Elo`}</span>`;
    const alone = draw.tierPlayers[0];
    const body = rounds.length ? bracketHtml(draw, month)
        : `<div class="ko-empty">${alone == null ? "The Qualifier loser" : escapeHtml(getPlayerName(alone))} is the only captain in this tier, so there is nothing to play.</div>`;
    return `<section class="ko-tier ko-board" style="--c:${tierColour(draw.index)}">
        <div class="ko-board-head"><h3>${escapeHtml(draw.name)}</h3><span class="ko-ranks">${rankText(draw, month)}</span>${prize}</div>${body}</section>`;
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
        const name = draw.qualifier ? "5th v 6th" : stageName(draw, round) + (stageName(draw, round) === "Semi-final" && count > 1 ? "s" : "");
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
        const text = slot?.nobody ? "No opponent" : month.ended ? "Not decided" : slot?.tbd || feederText(draw, match, side);
        return `<div class="ko-row ko-tbd"><span class="ko-seed">${slot?.seed ?? ""}</span><span class="ko-pname">${escapeHtml(text)}</span><span></span></div>`;
    }
    const id = slot.playerId;
    const won = match.winner?.playerId === id;
    const bye = match.round === 1 && draw.bracket.rounds[0][match.index * 2 + side].bye;
    const score = scoreOf(match, id);
    // The Qualifier shows the monthly ranks (5 and 6), not the seeds inside its one match.
    const seed = draw.qualifier ? slot.seed + 4 : slot.seed;
    const lost = match.void || (match.winner && !won);
    return `<div class="ko-row${won ? " ko-won" : lost ? (draw.qualifier ? " ko-lost" : " ko-lost ko-outrow") : ""}">
        <span class="ko-seed" title="${draw.qualifier ? "Rank" : "Seed"} ${seed}">${seed}</span>
        <span class="ko-who">${playerButton(id)}${bye ? `<small title="Skipped round 1">bye</small>` : ""}</span>
        <span class="ko-score">${score ?? ""}</span></div>`;
}

// "Hamz or Safy": who can still take an empty place.
function feederText(draw, match, side) {
    const feeder = draw.bracket.rounds[match.round - 1][match.index * 2 + side];
    if (feeder.void) return "No opponent";
    if (known(feeder)) return feeder.slots.map(s => getPlayerName(s.playerId)).join(" or ");
    return `${stageName(draw, feeder.round)} winner`;
}

/* ---------------------------
   SEEDS
---------------------------- */
// Everyone who has lost a series this month, and anyone who forfeits.
// The Qualifier loser is not out: they play on in Swing.
function knockedOut(draws, forfeits) {
    const out = new Set(forfeits);
    draws.filter(d => !d.qualifier).flatMap(played).forEach(match => {
        if (match.winner) match.slots.forEach(slot => { if (slot && slot.playerId !== match.winner.playerId) out.add(slot.playerId); });
    });
    return out;
}

const emptyBoard = (title, text) => `<div class="ko-board"><div class="ko-board-head"><h3>${title}</h3></div><div class="ko-empty">${text}</div></div>`;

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
    const out = knockedOut(draws, month.forfeits);
    const qualifier = draws.find(d => d.qualifier);
    const waiting = new Set(qualifier && !qualifier.bracket.champion ? qualifier.tierPlayers : []);
    const rows = monthly.records.map((r, i) => {
        const tier = tierOf.get(r.playerId);
        const isOut = Boolean(tier) && out.has(r.playerId);
        const chip = tier
            ? `<span class="ko-chip">${escapeHtml(waiting.has(r.playerId) ? "Qualifier" : tier.name)}</span>`
            : `<span class="ko-chip ko-chip-off">Not qualified</span>`;
        return `<tr class="${tier ? (isOut ? "ko-outrow" : "") : "ko-off"}" style="--i:${i}${tier ? `;--c:${tierColour(tier.index)}` : ""}"${isOut ? ` title="Knocked out"` : ""}>
            <td class="ko-rank">${r.qualified ? r.monthlyRank : "–"}</td>
            <th scope="row">${tier ? playerButton(r.playerId) : escapeHtml(r.name)}</th>
            <td class="ko-num">${average ? (Number.isFinite(r.averagePosition) ? r.averagePosition.toFixed(2) : "–") : topFinish(r, monthly.maxPosition)}</td>
            <td>${chip}</td></tr>`;
    }).join("");
    // The month file's note, without its "12 Dec 2026 (Altaie): " stamp.
    const changed = note ? `<p class="ko-small">${escapeHtml(String(note).replace(/^\d{1,2} \w+ \d{4} \([^)]*\): /, ""))}</p>` : "";
    return `<div class="ko-board ko-seeds">
        <div class="ko-board-head"><h3>Seeds</h3><span>${monthLabel(seedMonth)} final rankings</span></div>
        <table class="ko-table"><thead><tr><th scope="col" title="Rank">#</th><th scope="col">Player</th><th scope="col">${average ? "Avg spot" : "Top finish"}</th><th scope="col">Tier</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="ko-small">${average ? "Average leaderboard spot, lower is better" : "Maps in 1st, then 2nd, then 3rd"}. ${MIN_MAPS_FOR_RANKING} maps to qualify.</p>${changed}</div>`;
}
