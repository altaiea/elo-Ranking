/* ======================================================
   DUO NETWORK
   Every pairing of players, for any window of time, drawn as a globe
   of deep, dark metal you can turn any way you like.

   This file owns the data, the pop-up, the sliders and the side panel.
   The 3D drawing itself is js/duoNetwork3d.js (with js/duoPaths.js and js/duoIce.js).

   Opening it: on a computer the 3D code is downloaded a moment after the site
   loads, and pointing at DUOS builds the pop-up while it is still hidden
   (warmUp). On a phone everything waits for the tap. Until 22 Dec 2026 it was
   built on every visit, which froze the page for a moment just after it loaded.
====================================================== */
import { getPlayerName } from "./config.js";
import { loadAllHistory } from "./data.js";

const MODE_SHORT = { Hardpoint: "HP", SND: "S&amp;D", Overload: "OVL" };

/* ---------- colours ---------- */
export const RIM = "#efe6d0", NAMES = "#f3dfa6";      // the ring round each player's black sphere, and the players' names
// Every line is in one of three deep, dark metals, by the duo's win rate, led by the purple
// of the Premier winner's crown.
export const COLOURS = {
    best: "#5a2ab8",     // duos that win BEST_FROM or more of their maps (the crown's purple)
    win: "#0e7545",      // duos that win at least half (deep emerald)
    loss: "#7d0f1c"      // duos that lose more than they win (deep ruby)
};
// The same three, light enough to read as words and numbers. Also the cracks and glow in the ice.
export const INK = { best: "#a98cf2", win: "#4cbd89", loss: "#e2606b" };
const BEST_FROM = 0.57;
// A win rate as a whole number, never rounded up over a colour's edge: 49.6% is a losing record, so it reads 49.
export const whole = wr => { const n = Math.round(wr * 100); return wr < 0.5 ? Math.min(49, n) : wr < BEST_FROM ? Math.min(Math.ceil(BEST_FROM * 100) - 1, n) : n; };
export const band = wr => wr < 0.5 ? "loss" : wr >= BEST_FROM ? "best" : "win";

// The best and worst duos: what the globe opens on, and the lists in the side panel.
// Ranked by win rate, but counted as if every duo had also played TRUST maps and won half, so that
// 6-4 does not rank above 43-28: a short record has to be extreme to beat a long one.
const TRUST = 20, LEAST_MAPS = 8, HIGHLIGHTS = 4;
function bestAndWorst(agg) {
    const score = p => (p.w + TRUST / 2) / (p.d + TRUST);
    const ranked = [...agg.values()].filter(p => p.g >= S.min && p.d >= LEAST_MAPS).sort((x, y) => score(y) - score(x));
    return { best: ranked.filter(p => p.w / p.d >= 0.5).slice(0, HIGHLIGHTS), worst: ranked.reverse().filter(p => p.w / p.d < 0.5).slice(0, HIGHLIGHTS) };
}

const h = html => { const d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstChild; };
const nm = id => getPlayerName(id);
const key = (a, b) => Math.min(a, b) + "-" + Math.max(a, b);
const fmtDay = d => { const t = new Date(d + "T00:00:00"); return isNaN(t) ? d : t.toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
const pct = (w, d) => d ? whole(w / d) + "%" : "–";

let S = null;        // everything the network knows, once the data has loaded
let loading = null;

/* ---------- data ---------- */
async function loadData() {
    if (S) return S;
    if (loading) return loading;
    loading = (async () => {
        const days = (await loadAllHistory()).filter(d => d && d.date);
        const seen = new Set(), events = [], dates = days.map(d => d.date);
        days.forEach((day, di) => (day.maps || []).forEach(m => {
            if (!m || !m.game || seen.has(m.mapId)) return;
            seen.add(m.mapId);
            const win = m.game.result && m.game.result.winningTeam;
            [["A", 1], ["B", 2]].forEach(([k, w]) => {
                const ids = ((m.game.teams || {})[k] || []).map(p => Number(p.playerId)).sort((a, b) => a - b);
                for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++)
                    events.push({ di, a: ids[i], b: ids[j], won: win === w ? 1 : win ? 0 : -1, mode: m.gameMode || m.game.gameMode });
            });
        }));
        // fixed order: busiest players first, so nobody jumps about while you scrub through time
        const total = new Map();
        events.forEach(e => { total.set(e.a, (total.get(e.a) || 0) + 1); total.set(e.b, (total.get(e.b) || 0) + 1); });
        const ids = [...total.keys()].sort((a, b) => total.get(b) - total.get(a) || a - b);
        // spread the players evenly over the globe (a spiral from top to bottom)
        const pos = {}, n = ids.length;
        ids.forEach((id, i) => {
            const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
            pos[id] = [r * Math.cos(a), y, r * Math.sin(a)];
        });
        S = {
            dates, events, ids, pos, names: Object.fromEntries(ids.map(id => [id, nm(id)])),
            lo: 0, hi: dates.length - 1, min: 5, selA: null, selB: null, playing: null,
            edges: {}, nodes: {}     // what the 3D drawing should show; filled in by update()
        };
        return S;
    })();
    return loading;
}

function aggregate(lo, hi) {
    const pairs = new Map();
    S.events.forEach(e => {
        if (e.di < lo || e.di > hi) return;
        const k = e.a + "-" + e.b;
        let p = pairs.get(k);
        if (!p) pairs.set(k, p = { a: e.a, b: e.b, g: 0, w: 0, d: 0, modes: {} });
        p.g++; if (e.won >= 0) { p.d++; p.w += e.won; }
        const m = p.modes[e.mode] || (p.modes[e.mode] = { g: 0, w: 0, d: 0 });
        m.g++; if (e.won >= 0) { m.d++; m.w += e.won; }
    });
    return pairs;
}

/* ---------- the pop-up ---------- */
let box = null, icon = null, building = null;

function buildUi() {
    const ui = h(`
<div class="duo-ui">
  <div class="duo-stage"><div class="duo-tip"></div><div class="duo-hint"><span class="mouse">Drag to spin &nbsp;·&nbsp; drag outside the globe to roll &nbsp;·&nbsp; scroll to zoom</span><span class="touch">Drag to spin &nbsp;·&nbsp; two fingers to roll and zoom</span></div></div>
  <header class="duo-top">
    <h2>DUO <b>NETWORK</b></h2>
    <button type="button" class="duo-btn duo-reset">RESET VIEW</button>
    <button type="button" class="duo-btn duo-close" aria-label="Close">&#10005;</button>
  </header>
  <aside class="duo-side" id="duoSide"></aside>
  <footer class="duo-bottom">
    <div class="duo-legend" id="duoLegend"></div>
    <div class="duo-controls">
      <button type="button" class="duo-btn duo-play">&#9654; REPLAY</button>
      <div class="duo-range">
        <div class="duo-range-labels"><span id="duoFrom"></span><span id="duoTo"></span></div>
        <div class="duo-track"><div class="duo-fill" id="duoFill"></div>
          <input type="range" id="duoLo" min="0" step="1" aria-label="From"><input type="range" id="duoHi" min="0" step="1" aria-label="To"></div>
      </div>
      <label class="duo-min">MIN MAPS <select id="duoMin"><option>1</option><option>3</option><option selected>5</option><option>10</option><option>20</option></select></label>
      <button type="button" class="duo-btn duo-all">ALL TIME</button>
    </div>
  </footer>
</div>`);
    box.appendChild(ui);
    S.ui = ui;
    const lo = ui.querySelector("#duoLo"), hi = ui.querySelector("#duoHi");
    lo.max = hi.max = S.dates.length - 1; lo.value = S.lo; hi.value = S.hi;
    const onRange = which => {
        let a = +lo.value, b = +hi.value;
        if (a > b) { if (which === "lo") { a = b; lo.value = a; } else { b = a; hi.value = b; } }
        stopPlay(); S.lo = a; S.hi = b; update({ pulse: true });
    };
    lo.addEventListener("input", () => onRange("lo")); hi.addEventListener("input", () => onRange("hi"));
    ui.querySelector("#duoMin").addEventListener("change", e => { S.min = +e.target.value; update({ pulse: true }); });
    ui.querySelector(".duo-all").addEventListener("click", () => { stopPlay(); S.lo = 0; S.hi = S.dates.length - 1; lo.value = 0; hi.value = S.hi; update({ pulse: true }); });
    ui.querySelector(".duo-play").addEventListener("click", togglePlay);
    ui.querySelector(".duo-close").addEventListener("click", close);
    ui.querySelector(".duo-reset").addEventListener("click", () => { if (S.gl) S.gl.reset(); });
    // the small box that follows the mouse over a line; k is "lowId-highId", or null to hide it
    const tip = ui.querySelector(".duo-tip"), stage = ui.querySelector(".duo-stage");
    S.showTip = (k, x, y) => {
        const p = k && S.agg.get(k);
        if (!p || p.g < S.min) { tip.style.display = "none"; return; }
        const r = stage.getBoundingClientRect();
        tip.innerHTML = `<b>${nm(p.a)} + ${nm(p.b)}</b><br>${p.g} maps &nbsp;·&nbsp; ${p.w}–${p.d - p.w} (${pct(p.w, p.d)})`;
        tip.style.display = "block"; tip.style.left = tip.style.top = "0px";
        // one CSS pixel of the box, measured on screen (phones enlarge the box), then kept inside the stage
        const at0 = tip.getBoundingClientRect(); tip.style.left = "100px";
        const px = (tip.getBoundingClientRect().left - at0.left) / 100 || 1;
        const fit = (want, size, room) => Math.max(0, Math.min(want, room - size - 6)) / px + "px";
        tip.style.left = fit(x - r.left + 14, at0.width, r.width); tip.style.top = fit(y - r.top + 14, at0.height, r.height);
    };
    return stage;
}

// Reads the data, downloads the 3D code and builds everything, hidden. Safe to call more than once.
function warmUp() {
    if (building) return building;
    building = (async () => {
        const [, three] = await Promise.all([loadData(), import("./duoNetwork3d.js").catch(err => { console.warn("Duo network: 3D is not available.", err); return null; })]);
        const stage = buildUi();
        S.gl = three && three.createGlobe3D(stage, S, {
            pickNode,
            pickEdge: k => { const [a, b] = k.split("-").map(Number); S.selA = a; S.selB = b; update({ pulse: true, picked: true }); },
            hoverEdge: (k, x, y) => S.showTip(k, x, y)
        });
        if (!S.gl) stage.insertAdjacentHTML("beforeend", "<div class='duo-nogl'>This browser cannot draw the 3D globe. The lists on the right still work.</div>");
        update();
        box.classList.add("ready");
        if (!box.hidden && S.gl) S.gl.open();
    })();
    building.catch(err => { console.error(err); building = null; box.classList.add("failed"); });
    return building;
}

function open() {
    box.hidden = false; box.classList.remove("failed");
    document.documentElement.classList.add("dn-open");
    if (S && S.gl) S.gl.open();          // already built: on screen in this same frame
    else warmUp();                        // clicked before the warm-up finished: it appears the moment it is ready
    const x = box.querySelector(".duo-close"); if (x) x.focus();
}
function close() {
    box.hidden = true;
    document.documentElement.classList.remove("dn-open");
    if (S) { stopPlay(); if (S.gl) S.gl.close(); }
    icon.focus();
}

function pickNode(id) {
    if (S.selA === null || S.selB !== null) { S.selA = id; S.selB = null; }
    else if (S.selA === id) { S.selA = null; }
    else { S.selB = id; }
    update({ pulse: true, picked: true });
}

function stopPlay() { if (S.playing) { clearInterval(S.playing); S.playing = null; S.ui.querySelector(".duo-play").innerHTML = "&#9654; REPLAY"; } }
function togglePlay() {
    if (S.playing) { stopPlay(); return; }
    const lo = S.ui.querySelector("#duoLo"), hi = S.ui.querySelector("#duoHi");
    S.lo = 0; S.hi = 0; lo.value = 0; hi.value = 0; S.selB = null;
    S.ui.querySelector(".duo-play").innerHTML = "&#10074;&#10074; PAUSE";
    update({ pulse: true });
    S.playing = setInterval(() => {
        if (S.hi >= S.dates.length - 1) { stopPlay(); return; }
        S.hi++; hi.value = S.hi; update({ pulse: true });
    }, 900);
}

/* ---------- work out what to show ---------- */
// Fills S.edges and S.nodes for the 3D drawing, then redraws the labels, legend and side panel.
function update(opts) {
    const agg = S.agg = aggregate(S.lo, S.hi);
    const shown = [...agg.values()].filter(p => p.g >= S.min);
    const maxG = Math.max(10, ...shown.map(p => p.g));
    const top = S.top = bestAndWorst(agg), stars = new Set([...top.best, ...top.worst].map(p => p.a + "-" + p.b));
    const focus = S.selA, duo = S.selA !== null && S.selB !== null ? key(S.selA, S.selB) : null;
    const played = {};
    S.edges = {};
    shown.forEach(p => {
        const k = p.a + "-" + p.b, touches = focus !== null && (p.a === focus || p.b === focus);
        played[p.a] = (played[p.a] || 0) + p.g; played[p.b] = (played[p.b] || 0) + p.g;
        S.edges[k] = {
            a: p.a, b: p.b,
            weight: Math.sqrt(p.g / maxG),                       // 0 to 1: how thick the line is
            wr: p.d ? p.w / p.d : 0.5,
            // with a duo picked, the first player's other lines dim. star, rest: the highlights, and everyone else round them
            state: k === duo ? "duo" : touches ? (duo ? "faint" : "lit") : focus !== null ? "dim" : stars.has(k) ? "star" : "rest"
        };
    });
    const maxPlayed = Math.max(1, ...Object.values(played));
    S.ids.forEach(id => {
        const picked = id === S.selA || id === S.selB;
        const linked = focus !== null && S.edges[key(id, focus)];
        S.nodes[id] = { picked, faded: focus !== null && !picked && (duo !== null || !linked), size: Math.sqrt((played[id] || 0) / maxPlayed), played: played[id] || 0 };
    });
    if (S.gl) S.gl.sync(opts);
    const ui = S.ui, last = S.dates.length - 1;
    ui.querySelector("#duoFrom").textContent = fmtDay(S.dates[S.lo]);
    ui.querySelector("#duoTo").textContent = fmtDay(S.dates[S.hi]);
    const f = ui.querySelector("#duoFill"); f.style.left = (last ? S.lo / last * 100 : 0) + "%"; f.style.width = (last ? (S.hi - S.lo) / last * 100 : 100) + "%";
    const swatch = Object.fromEntries(Object.keys(COLOURS).map(c => [c, `linear-gradient(${INK[c]}, ${COLOURS[c]} 55%)`]));     // lit from above, like the lines
    const sw = (c, t) => `<span><i style="background:${c}"></i>${t}</span>`;
    const extra = focus === null ? "The best and worst duos are frozen" : "Thicker line = more maps together";
    ui.querySelector("#duoLegend").innerHTML = sw(swatch.best, `Wins ${Math.round(BEST_FROM * 100)}%+`) + sw(swatch.win, "Wins half or more") + sw(swatch.loss, "Loses more than wins") + `<span class='duo-extra'>${extra}</span>`;
    ui.style.setProperty("--duo-name", NAMES);
    const legend = ui.querySelector("#duoLegend");      // the legend ices over when it changes too
    if (S.legendFor !== undefined && S.legendFor !== extra) { legend.classList.remove("icing"); void legend.offsetWidth; legend.classList.add("icing"); }
    S.legendFor = extra;
    renderSide(agg);
}

// The panel arrives with the ice: its pieces freeze into view one after another, and a duo's numbers count up
// while the line between them freezes. Only when the pick changes, not on every step of the slider.
function arrive(side, colour) {
    const pick = `${S.selA}|${S.selB}`;
    side.style.setProperty("--ice", colour || "transparent");
    side.classList.toggle("frozen", !!colour);
    side.classList.remove("arriving", "freezing");
    if (S.panelFor === pick) return;
    const first = S.panelFor === undefined; S.panelFor = pick;
    if (first || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const isDuo = S.selA !== null && S.selB !== null;
    void side.offsetWidth;      // restarts the CSS animations
    side.classList.add(isDuo ? "freezing" : "arriving");
    side.querySelectorAll(".duo-kicker, .duo-title, .duo-big > div, .duo-note, .duo-row, .duo-li, .duo-clear").forEach((el, i) => el.style.setProperty("--i", i));
    if (!isDuo) return;
    side.querySelectorAll(".duo-big b").forEach((el, i) => {
        const end = el.textContent, start = performance.now() + 250 + i * 70, forMs = 1450;
        const step = t => {
            if (!el.isConnected) return;
            const x = Math.max(0, Math.min(1, (t - start) / forMs)), k = 1 - (1 - x) ** 3;
            el.textContent = x >= 1 ? end : end.replace(/\d+/g, n => Math.round(n * k));
            if (x < 1) requestAnimationFrame(step);
        };
        step(performance.now());
    });
}

function renderSide(agg) {
    const side = S.ui.querySelector("#duoSide");
    let ice = null;
    const range = `${fmtDay(S.dates[S.lo])} – ${fmtDay(S.dates[S.hi])}`;
    const name = id => `<b>${nm(id)}</b>`;
    const wrColour = (w, d) => INK[band(d ? w / d : 0.5)];
    let totalPairs = 0; agg.forEach(p => { totalPairs += p.g; });
    const mapCount = Math.round(totalPairs / 12);                 // a 4v4 map makes 6 pairs on each side
    if (S.selA !== null && S.selB !== null) {
        const a = Math.min(S.selA, S.selB), b = Math.max(S.selA, S.selB), p = agg.get(a + "-" + b) || { g: 0, w: 0, d: 0, modes: {} };
        ice = COLOURS[band(p.d ? p.w / p.d : 0.5)];
        const ranked = [...agg.values()].sort((x, y) => y.g - x.g);
        const rank = ranked.findIndex(x => x.a === a && x.b === b) + 1;
        // every tile is the same shape: the number on top, a one-word label under it
        const tile = (value, label, colour) => `<div><b${colour ? ` style="color:${colour}"` : ""}>${value}</b><small>${label}</small></div>`;
        const modes = ["Hardpoint", "SND", "Overload"].map(mname => { const m = p.modes[mname]; return m && m.g ? tile(`${m.w}–${m.d - m.w}`, MODE_SHORT[mname], wrColour(m.w, m.d)) : tile("–", MODE_SHORT[mname]); }).join("");
        side.innerHTML = `
<div class="duo-kicker">DUO &nbsp;·&nbsp; ${range}</div>
<div class="duo-title">${name(a)} <span>+</span> ${name(b)}</div>
<div class="duo-big">${tile(`${p.w}–${p.d - p.w}`, "record")}${tile(pct(p.w, p.d), "win rate", wrColour(p.w, p.d))}</div>
<div class="duo-big">${modes}</div>
<div class="duo-note">${p.g ? `${p.g} maps · #${rank} most played of ${ranked.length} duos` : "No maps together in this window"}</div>
<button type="button" class="duo-btn duo-clear">CLEAR</button>`;
    } else if (S.selA !== null) {
        const me = S.selA;
        const rows = [...agg.values()].filter(p => p.a === me || p.b === me).map(p => ({ o: p.a === me ? p.b : p.a, g: p.g, w: p.w, d: p.d })).sort((x, y) => y.g - x.g);
        side.innerHTML = `
<div class="duo-kicker">PARTNERS &nbsp;·&nbsp; ${range}</div>
<div class="duo-title">${name(me)}</div>
<div class="duo-list">${rows.map(r => `<button type="button" class="duo-row${r.g < S.min ? " faint" : ""}" data-o="${r.o}"><span class="duo-rn">${nm(r.o)}</span><span class="duo-rg">${r.g}</span><span class="duo-rr">${r.w}–${r.d - r.w}</span><span class="duo-rw" style="color:${wrColour(r.w, r.d)}">${pct(r.w, r.d)}</span></button>`).join("") || "<div class='duo-note'>No maps in this window.</div>"}</div>
<button type="button" class="duo-btn duo-clear">CLEAR</button>`;
        side.querySelectorAll(".duo-row").forEach(r => r.addEventListener("click", () => { S.selB = +r.dataset.o; update({ pulse: true, picked: true }); }));
    } else {
        const list = (ps, way) => ps.map(p => ({ ...p, wr: p.w / p.d })).sort((x, y) => way * (y.wr - x.wr)), top = list(S.top.best, 1), bot = list(S.top.worst, -1);
        const most = [...agg.values()].sort((x, y) => y.g - x.g).slice(0, 3);
        const li = (p, f) => `<button type="button" class="duo-li" data-k="${p.a}-${p.b}"><span>${name(p.a)} + ${name(p.b)}</span><i>${f(p)}</i></button>`;
        const wrText = q => `<em style="color:${INK[band(q.wr)]}">${whole(q.wr)}%</em> · ${q.g} maps`;
        const block = (title, list, f) => `<div class="duo-block"><div class="duo-kicker">${title}</div>${list.map(p => li(p, f)).join("") || "<div class='duo-note'>–</div>"}</div>`;
        side.innerHTML = `
<div class="duo-kicker">${range}</div>
<div class="duo-title">${mapCount} <span>maps</span></div>
<div class="duo-note">Tap a player, then a second one to see the duo.</div>
<div class="duo-blocks">${block("BEST DUOS", top, wrText)}${block("WORST DUOS", bot, wrText)}${block("MOST PLAYED", most, q => q.g + " maps")}</div>`;
        side.querySelectorAll(".duo-li").forEach(li => li.addEventListener("click", () => { const [a, b] = li.dataset.k.split("-").map(Number); S.selA = a; S.selB = b; update({ pulse: true, picked: true }); }));
    }
    arrive(side, ice);
    const clr = side.querySelector(".duo-clear");
    if (clr) clr.addEventListener("click", () => { S.selA = S.selB = null; update({ pulse: true }); });
}

/* ---------- mount ---------- */
// A small icon on the Leaderboard / Monthly / History line opens the network full screen.
function mount() {
    const head = document.getElementById("subRow");
    if (!head || document.getElementById("duoNet")) return;
    icon = h(`<button type="button" class="dn-icon" id="duoIcon" aria-label="Open the duo network" title="Duo network">
<svg viewBox="0 0 48 48" aria-hidden="true"><g class="dn-icon-spin"><path d="M24 7 L9 33 M24 7 L39 33 M9 33 L39 33 M24 7 Q24 26 31 20 M9 33 Q24 24 31 20 M39 33 L31 20"/><circle cx="24" cy="7" r="3.4"/><circle cx="9" cy="33" r="3.4"/><circle cx="39" cy="33" r="3.4"/><circle cx="31" cy="20" r="2.6"/></g></svg>
<span>DUOS</span></button>`);
    head.appendChild(icon);
    box = h(`<div id="duoNet" class="duo-pop" role="dialog" aria-modal="true" aria-label="Duo network" hidden><div class="duo-wait">Loading the network…<button type="button" class="duo-btn duo-wait-close">CLOSE</button></div></div>`);
    document.body.appendChild(box);
    box.querySelector(".duo-wait-close").addEventListener("click", close);
    icon.addEventListener("click", open);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !box.hidden) close(); });
    // only the download, and only on a computer: building the globe is heavy, so it waits until it is wanted
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 1200));
    const start = () => idle(() => { import("./duoNetwork3d.js").catch(() => {}); }, { timeout: 3000 });
    if (matchMedia("(hover: hover)").matches) { if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true }); }
    icon.addEventListener("pointerenter", warmUp, { once: true });
}
export const setupDuoNetwork = mount;
export const closeDuoNetwork = () => { if (box && !box.hidden) close(); };
