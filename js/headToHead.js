/* ======================================================
   HEAD-TO-HEAD TAB (Players > Head-to-Head)
   Two players side by side, from the top down:
     1. their cards, with their record between them: every map the two played on
        opposite teams (since 29 May, rebuilt maps included), overall and per mode
     2. where each one wins: their three biggest leads over the other
     3. one mode at a time, a bar per stat leaning towards whoever leads
     4. one line of lifetime numbers
   How big a lead is: the gap between the two, measured against how much that stat
   usually differs from player to player (its standard deviation). So 0.1 deaths a map
   is a tie, 24 seconds of hill time is not, and stats in different units can be compared.
   Colours as on every other page: names and bars are gold, the better number is green.
   The two players come from the hidden <select>s, filled by the card picker above
   (js/headToHeadPicker.js).
====================================================== */
import { INACTIVE_PLAYER_IDS, MODES } from "./config.js";
import { loadAllHistory, loadRebuiltDays, totalLosses, totalWins } from "./data.js";
import { lastMonthWinner } from "./monthWinner.js";
import { fillCard } from "./playerCard.js";

let players = [];

// ---------------------------
// EXTRA STATS (Nov 2026)
// ---------------------------
// Per-map averages of the extra stats the video parser reads (scoreboard photos
// fill the same ones). Only maps where a player's stat was read count, and a row
// is shown only when both players have it.
//   [label, key, group]: group is where the row sits in the mode panel (see GROUPS)
const EXTRA_ROWS = {
    hp: [["SCORE / MAP", "score", "obj"], ["OBJ SCORE / MAP", "objScore", "obj"], ["HILL TIME / MAP (S)", "time", "obj"],
         ["CAPTURES / MAP", "captures", "obj"], ["OBJ KILLS / MAP", "objectiveKills", "fight"]],
    snd: [["SCORE / MAP", "score", "obj"], ["OBJ SCORE / MAP", "objScore", "obj"], ["PLANTS / MAP", "plants", "obj"],
          ["DEFUSES / MAP", "defuses", "obj"], ["OBJ KILLS / MAP", "objectiveKills", "fight"]],
    overload: [["SCORE / MAP", "score", "obj"], ["OBJ SCORE / MAP", "objScore", "obj"], ["OVERLOADS / MAP", "overloads", "obj"],
               ["OBJ KILLS / MAP", "objectiveKills", "fight"]]
};
// The small headings inside a mode, in order.
const GROUPS = { record: "RECORD", fight: "GUNFIGHTS", obj: "OBJECTIVE" };
const GAME_MODE_PREFIX = { Hardpoint: "hp", SND: "snd", Overload: "overload" };
let extraAverages = null;      // prefix -> playerId -> stat -> { total, maps }
let extraLoading = null;

// ---------------------------
// MAPS AGAINST EACH OTHER (27 Nov 2026)
// ---------------------------
// Every map two players played on opposite teams, and who won it, overall and per mode
// (g = maps, d = maps with a known winner, w = the lower id's wins). Covers every map since
// 29 May 2026: the site history (20 Sep on) and the 462 maps rebuilt from the stats
// snapshots (data/rebuilt-days.json).
let pairRecords = null;        // "low-high" -> { g, w, d, modes: { prefix: {g, w, d} } }
let pairLoading = null, pairFailed = false;

function loadPairRecords() {
    if (pairLoading) return pairLoading;
    pairLoading = Promise.all([loadAllHistory(), loadRebuiltDays()]).then(([days, rebuilt]) => {
        const out = new Map(), seen = new Set();
        const add = (rec, mode, won) => {
            mode = GAME_MODE_PREFIX[mode] || mode;          // "SND" -> "snd", keyed like MODES[].prefix
            const m = rec.modes[mode] || (rec.modes[mode] = { g: 0, w: 0, d: 0 });
            rec.g++; m.g++;
            if (won >= 0) { rec.d++; rec.w += won; m.d++; m.w += won; }
        };
        const pair = (x, y) => {
            const k = Math.min(x, y) + "-" + Math.max(x, y);
            return out.get(k) || out.set(k, { g: 0, w: 0, d: 0, modes: {} }).get(k);
        };
        const count = (id, mode, A, B, win) => {
            if (!id || seen.has(id)) return;
            seen.add(id);
            A.forEach(x => B.forEach(y => {              // opposite teams; "won" from the lower id's side
                const lowOnA = Math.min(x, y) === x;
                add(pair(x, y), mode, !win ? -1 : (win === 1) === lowOnA ? 1 : 0);
            }));
        };
        rebuilt.concat(days).forEach(day => (day.maps || []).forEach(map => {
            const g = map.game || {}, teams = g.teams || {};
            count(map.mapId, map.gameMode || g.gameMode, (teams.A || []).map(p => Number(p.playerId)),
                (teams.B || []).map(p => Number(p.playerId)), g.result && g.result.winningTeam);
        }));
        pairRecords = out; pairFailed = false;
        render();
    }).catch(error => {
        console.warn("Head-to-head map record unavailable:", error);
        pairLoading = null;          // try again the next time the page is opened
        pairFailed = true;
        render();
    });
    return pairLoading;
}

// a's wins and b's wins in a set of maps against each other (q = a record or one mode of it)
function winsOf(q, a, b) {
    return a.id < b.id ? [q.w, q.d - q.w] : [q.d - q.w, q.w];
}

// The two players' record on opposite teams, or null if they never met.
function versus(a, b) {
    const rec = pairRecords && pairRecords.get(Math.min(a.id, b.id) + "-" + Math.max(a.id, b.id));
    return rec && rec.d ? rec : null;
}

function loadExtraAverages() {
    if (extraLoading) return extraLoading;
    extraLoading = loadAllHistory().then(days => {
        const out = { hp: {}, snd: {}, overload: {} };
        days.forEach(day => (day.maps || []).forEach(map => {
            const prefix = GAME_MODE_PREFIX[map.gameMode || map.game?.gameMode];
            const stats = map.extras?.players;
            if (!prefix || !stats) return;
            Object.entries(stats).forEach(([id, values]) => {
                const player = out[prefix][id] || (out[prefix][id] = {});
                EXTRA_ROWS[prefix].forEach(([, key]) => {
                    const value = Number(values?.[key]);
                    if (values?.[key] === null || values?.[key] === undefined || !Number.isFinite(value)) return;
                    const cell = player[key] || (player[key] = { total: 0, maps: 0 });
                    cell.total += value; cell.maps += 1;
                });
            });
        }));
        extraAverages = out;
        render();
    }).catch(error => {
        console.warn("Head-to-head extra stats unavailable:", error);
        extraLoading = null;
    });
    return extraLoading;
}

const count = value => Number(value || 0).toLocaleString();
// A per-map average, always to the same places for its size: 4,972 / 43.7 / 7.80
const avg = value => {
    const n = Number(value) || 0, size = Math.abs(n), places = size >= 100 ? 0 : size >= 10 ? 1 : 2;
    return n.toLocaleString(undefined, { minimumFractionDigits: places, maximumFractionDigits: places });
};
// How far ahead (or behind) their team usually finishes: always with its sign.
const margin = value => { const text = avg(value); return Number(text) === 0 ? "0" : (value > 0 ? "+" : "") + text; };
const percent = value => `${(Number(value || 0) * 100).toFixed(1)}%`;
const FORMATS = { avg, margin, percent };

// ---------------------------
// THE STATS OF ONE MODE
// ---------------------------
// One entry per row: { label, group, type, lower (true when less is better), of(player) }.
// of() gives null when the player has no maps to work it out from.
function statsOf(mode) {
    const get = (p, key) => Number(p[mode.prefix + key] || 0);
    const maps = p => get(p, "Wins") + get(p, "Losses");
    const per = (x, y) => y ? x / y : null;
    const extra = key => p => {
        const cell = extraAverages?.[mode.prefix]?.[String(p.id)]?.[key];
        return cell && cell.maps ? cell.total / cell.maps : null;
    };
    return [
        { label: "MAP WIN %", group: "record", type: "percent", of: p => per(get(p, "Wins"), maps(p)) },
        // same AvgM conversion as the mode panel
        { label: mode.unitLabel, group: "record", type: "margin", of: p => maps(p) ? (per(get(p, "MarginTotal"), get(p, "MarginCount")) || 0) * mode.marginScale : null },
        { label: "KILLS / MAP", group: "fight", type: "avg", of: p => per(get(p, "Kills"), maps(p)) },
        { label: "DEATHS / MAP", group: "fight", type: "avg", lower: true, of: p => per(get(p, "Deaths"), maps(p)) },
        { label: "DAMAGE SHARE", group: "fight", type: "percent", of: p => per(get(p, "LifetimeDamage"), get(p, "LifetimeTeamDamage")) },
        ...EXTRA_ROWS[mode.prefix].map(([label, key, group]) => ({ label, group, type: "avg", of: extra(key) }))
    ];
}

const EVEN = 0.2;              // leads smaller than this (in standard deviations) are too close to call
const FULL_BAR = 2.5;          // a lead this big fills the whole bar
const ENOUGH_MAPS = 20;        // with fewer maps in a mode, a player's numbers there are mostly luck: they are shown, but
                               // do not count towards how much a stat usually differs, or as one of their biggest leads
const hasEnough = (p, mode) => Number(p[mode.prefix + "Wins"] || 0) + Number(p[mode.prefix + "Losses"] || 0) >= ENOUGH_MAPS;

// How much a stat differs from player to player.
function spread(stat, mode) {
    const values = players
        .filter(p => !INACTIVE_PLAYER_IDS.has(p.id) && hasEnough(p, mode))
        .map(stat.of).filter(v => v !== null);
    if (values.length < 3) return 0;
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

// Every stat both players have in a mode, with its lead: above 0 for a, below 0 for b, exactly 0 when too close to call.
function compareMode(mode, a, b) {
    return statsOf(mode).map(stat => ({ ...stat, mode, x: stat.of(a), y: stat.of(b) }))
        .filter(row => row.x !== null && row.y !== null)
        .map(row => {
            const usual = spread(row, mode), gap = (row.x - row.y) * (row.lower ? -1 : 1), lead = usual ? gap / usual : 0;
            return { ...row, lead: Math.abs(lead) < EVEN ? 0 : lead };
        });
}

// ---------------------------
// THE PIECES OF THE PAGE
// ---------------------------
let openMode = MODES[0].prefix;          // the mode whose stats are showing

const side = lead => lead > 0 ? "a" : lead < 0 ? "b" : "even";

// Two totals as one bar, split where they meet. The bigger share is gold, the other dark.
const tug = (x, y) => `<div class="h2h-tug ${side(x - y)}" style="--a:${((x + y ? x / (x + y) : 0.5) * 100).toFixed(1)}%"><i></i></div>`;

// The panel between the cards: the maps the two played against each other.
function recordPanel(a, b) {
    const rec = versus(a, b);
    if (!rec) return `<div class="h2h-record none"><div class="h2h-vs">VS</div><p>${pairRecords ? "They have never played against each other." : pairFailed ? "Their record could not be loaded." : "Counting their maps…"}</p></div>`;
    const [x, y] = winsOf(rec, a, b);
    return `<div class="h2h-record">
        <div class="h2h-kicker">MAPS AGAINST EACH OTHER</div>
        <div class="h2h-score"><b class="a${x < y ? " behind" : ""}">${x}</b><span>–</span><b class="b${y < x ? " behind" : ""}">${y}</b></div>
        ${tug(x, y)}
        <div class="h2h-modes">${MODES.map(mode => {
            const q = rec.modes[mode.prefix];
            if (!q || !q.d) return "";
            const [m, n] = winsOf(q, a, b);
            return `<div class="h2h-mode"><b class="${m < n ? "behind" : ""}">${m}</b><span>${mode.name.toUpperCase()}</span><b class="${n < m ? "behind" : ""}">${n}</b>${tug(m, n)}</div>`;
        }).join("")}</div>
    </div>`;
}

// The three biggest leads one player has over the other, in any mode.
function bestAt(p, mine, all) {
    const sign = mine === "a" ? 1 : -1;
    const best = all.filter(row => row.lead * sign > 0).sort((r, s) => (s.lead - r.lead) * sign).slice(0, 3);
    return `<div class="h2h-best ${mine}">
        <h3>WHERE ${p.name} WINS</h3>
        ${best.map(row => {
            const show = FORMATS[row.type], [own, other] = mine === "a" ? [row.x, row.y] : [row.y, row.x];
            return `<div class="h2h-lead"><span><b>${row.label}</b><small>${row.mode.name}</small></span><strong>${show(own)}</strong><em>vs ${show(other)}</em></div>`;
        }).join("") || `<p>${all.length ? "No clear lead in any stat." : "Not enough maps to say yet."}</p>`}
    </div>`;
}

function statRow(row) {
    const show = FORMATS[row.type], who = side(row.lead);
    const length = Math.min(1, Math.abs(row.lead) / FULL_BAR) * 50;
    return `<div class="h2h-row ${who}">
        <b class="x">${show(row.x)}</b>
        <span>${row.label}</span>
        <b class="y">${show(row.y)}</b>
        <div class="h2h-lean"><i style="--long:${length.toFixed(1)}%"></i></div>
    </div>`;
}

function modePanel(rows, a, b) {
    if (!rows.length) return `<p class="h2h-none">They have not both played this mode yet.</p>`;
    const wins = who => rows.filter(row => side(row.lead) === who).length;
    return `<div class="h2h-tally"><b class="a">${a.name} ${wins("a")}</b><b class="b">${wins("b")} ${b.name}</b></div>
        <div class="h2h-groups">${Object.keys(GROUPS).map(g => {
            const list = rows.filter(row => row.group === g);
            return list.length ? `<div><h4>${GROUPS[g]}</h4>${list.map(statRow).join("")}</div>` : "";
        }).join("")}</div>`;
}

function lifetimeLine(p, who) {
    const wins = totalWins(p), maps = wins + totalLosses(p), deaths = Number(p.lifetimeDeaths || 0);
    return `<div class="${who}"><b>${p.name}</b> ${count(maps)} maps · ${percent(maps ? wins / maps : 0)} won · ${avg(deaths ? p.lifetimeKills / deaths : p.lifetimeKills)} K/D</div>`;
}

function cardStage(p, who) {
    return `
        <div class="comparison-card-wrap ${who}">
            <div class="comparison-card-name">${p.name}</div>
            <div class="comparison-card-stage" data-player-id="${p.id}"></div>
        </div>`;
}

// A face-up copy of the popup card, without the intro video.
function buildCard(p) {
    const container = document.querySelector("#playerModal .container").cloneNode(true);
    container.classList.remove("winged");          // the popup's wings are for the player it last showed
    container.removeAttribute("id");
    const card = container.querySelector(".card");
    card.querySelector(".card-back-video")?.remove();
    fillCard(card, p, players).forEach(el => { el.style.visibility = "visible"; });
    card.querySelector(".back").style.opacity = "1";
    card.classList.add("flipped");
    return container;
}

// ---------------------------
// THE TWO CARDS IN 3D (js/cards3d.js)
// ---------------------------
// Drawn under the page's own cards, which keep their glow and streak fire on top and tip along with it.
const EDGE = 50;                         // --edge in locker.css
const EYE = 3.75 / 1.107 * 321;          // how far away you stand (js/cards3d.js), on a card 321 px wide
let view3d = null, asked3d = false, goldId = null;

function start3d() {
    if (view3d) view3d.wake();
    const root = document.getElementById("comparisonContent");
    if (asked3d || !root.offsetParent) return;           // fetched once two cards are on screen. Without it they stay flat
    asked3d = true;
    lastMonthWinner().then(id => { goldId = id; });
    const pair = () => root.querySelector(".comparison-card-pair");
    // Where the two cards are on the canvas, measured from the space the page keeps for them (it does not tip).
    const list = () => {
        const box = pair().getBoundingClientRect(), scale = pair().offsetWidth / (box.width || 1);
        return [...root.querySelectorAll(".comparison-card-stage")].map(stage => {
            const r = stage.getBoundingClientRect(), id = Number(stage.dataset.playerId);
            return {
                id, el: stage.firstElementChild, gold: id === goldId, w: r.width * scale, turn: 0, away: 0, offset: 0, show: 1, pos: 0,
                x: (r.left + r.width / 2 - box.left) * scale + EDGE, y: (r.top + r.height / 2 - box.top) * scale + EDGE
            };
        });
    };
    import("./cards3d.js").then(({ createCards3d }) => {
        view3d = createCards3d(root, {
            box: pair, list, player: id => players.find(p => p.id === id),
            size: () => ({ w: pair().offsetWidth + 2 * EDGE, h: Math.ceil(Math.max(...list().map(card => card.y + card.w * .78))) + EDGE }),
            onTip: (el, side, top) => { el.style.transform = `perspective(${EYE}px) rotateX(${-top}rad) rotateY(${side}rad)`; }
        });
        letCardsMove(root);
    }).catch(error => console.warn("The cards stay flat: the 3D drawing did not load.", error));
}

// Click (or touch) and drag a card to tip it round; let go and it swings back. Dragging up or down with a
// finger still scrolls the page (touch-action in locker.css).
function letCardsMove(root) {
    let drag = null;
    root.addEventListener("pointerdown", e => {
        const stage = e.target.closest(".comparison-card-stage");
        if (!stage || drag || e.button) return;
        drag = { id: e.pointerId, card: Number(stage.dataset.playerId), x: e.clientX, y: e.clientY, w: stage.getBoundingClientRect().width || 1, on: false };
    });
    root.addEventListener("pointermove", e => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.on) {
            if (Math.hypot(dx, dy) < 5) return;
            drag.on = true;
            root.classList.add("grabbing");
            try { root.setPointerCapture(e.pointerId); } catch (_) {}
        }
        view3d.grab(drag.card, dx / drag.w, dy / drag.w);
    });
    ["pointerup", "pointercancel"].forEach(type => root.addEventListener(type, e => {
        if (!drag || e.pointerId !== drag.id) return;
        drag = null;
        root.classList.remove("grabbing");
        view3d.letGo();
    }));
    root.addEventListener("dragstart", e => { if (e.target.closest(".comparison-card-stage")) e.preventDefault(); });
}

function render() {
    const aId = Number(document.getElementById("comparePlayerA").value);
    const bId = Number(document.getElementById("comparePlayerB").value);
    const empty = document.getElementById("comparisonEmpty");
    const content = document.getElementById("comparisonContent");

    const a = players.find(p => p.id === aId);
    const b = players.find(p => p.id === bId);
    if (!a || !b || aId === bId) {
        empty.textContent = aId && bId && aId === bId
            ? "Select two different players to compare."
            : "Select two players to begin.";
        empty.style.display = "block";
        content.style.display = "none";
        return;
    }

    empty.style.display = "none";
    content.style.display = "grid";

    const rows = Object.fromEntries(MODES.map(mode => [mode.prefix, compareMode(mode, a, b)]));
    const all = MODES.filter(mode => hasEnough(a, mode) && hasEnough(b, mode)).flatMap(mode => rows[mode.prefix]);

    content.innerHTML = `
        <div class="comparison-card-pair">
            ${cardStage(a, "a")}
            ${recordPanel(a, b)}
            ${cardStage(b, "b")}
        </div>
        <div class="h2h-sections">
            <div class="h2h-bests">${bestAt(a, "a", all)}${bestAt(b, "b", all)}</div>
            <div class="h2h-stats">
                <div class="sub-tabs h2h-tabs" role="group" aria-label="Game mode">${MODES.map(mode =>
                    `<button type="button" data-mode="${mode.prefix}">${mode.name}</button>`).join("")}</div>
                <div id="h2hMode"></div>
            </div>
            <div class="h2h-lifetime">${lifetimeLine(a, "a")}<span>LIFETIME</span>${lifetimeLine(b, "b")}</div>
        </div>
    `;

    const showMode = prefix => {
        openMode = prefix;
        content.querySelectorAll(".h2h-tabs button").forEach(tab => {
            tab.classList.toggle("on", tab.dataset.mode === prefix);
            tab.setAttribute("aria-pressed", String(tab.dataset.mode === prefix));
        });
        document.getElementById("h2hMode").innerHTML = modePanel(rows[prefix], a, b);
    };
    content.querySelectorAll(".h2h-tabs button").forEach(tab => tab.addEventListener("click", () => showMode(tab.dataset.mode)));
    showMode(openMode);

    content.querySelectorAll(".comparison-card-stage").forEach(stage => {
        const p = players.find(x => x.id === Number(stage.dataset.playerId));
        if (p) stage.replaceChildren(buildCard(p));
    });
    start3d();
}

export function setupComparisons() {
    ["comparePlayerA", "comparePlayerB"].forEach(id =>
        document.getElementById(id).addEventListener("change", render));
}

// The history behind the per-map averages and the map wins is read when the page is first opened.
export function openComparisons() {
    start3d();
    loadExtraAverages();
    loadPairRecords();
}

export function showComparisons(list) {
    players = list;
    if (view3d) view3d.repaint();
    const sorted = list.slice().sort((x, y) => x.name.localeCompare(y.name));
    ["comparePlayerA", "comparePlayerB"].forEach(id => {
        const select = document.getElementById(id);
        const selected = select.value;
        select.innerHTML = `<option value="">Select player</option>` +
            sorted.map(p => `<option value="${p.id}"${String(p.id) === selected ? " selected" : ""}>${p.name}</option>`).join("");
    });
    render();
}
