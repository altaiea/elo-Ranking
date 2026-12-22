// ===============================
// LEADERBOARD TAB (Ranks > Leaderboard)
// ===============================
// The podium (top 3) and a tile per player, built from current_stats.json:
// Elo with today's change, W/L, record and K/D. Clicking a player opens their
// card; clicking the Elo number shows the rating in each mode and the +-.
// Players marked inactive in js/config.js are hidden unless "show inactive" is on.
import { cardNumbers } from "./cardNumbers.js";
import { INACTIVE_PLAYER_IDS, cardAssets } from "./config.js";
import { playerHasActivity, totalLosses, totalWins } from "./data.js";
import { kdColor, loadFailed } from "./ui.js";
import { lastMonthWinner } from "./monthWinner.js";

let players = [];
let showInactive = false;

// Arrow, colour class and dropdown text for a daily change.
function changeDisplay(p, change, digits) {
    if (!p.hasDailyComparison) return { thick: "—", cls: "arrow-none", thin: "No opening stats" };
    const shown = digits === null ? Math.abs(change) : Math.abs(change).toFixed(digits);
    if (change > 0) return { thick: "▲", cls: "arrow-up", thin: `↑ ${shown}` };
    if (change < 0) return { thick: "▼", cls: "arrow-down", thin: `↓ ${shown}` };
    return { thick: "—", cls: "arrow-none", thin: digits === null ? "– 0" : `– ${(0).toFixed(digits)}` };
}

function rowHtml(p) {
    const rank = changeDisplay(p, p.rankChange, null);
    const elo = changeDisplay(p, p.eloChange, 2);

    const wins = totalWins(p);
    const losses = totalLosses(p);
    const wl = losses === 0 ? wins : (wins / losses).toFixed(2);
    const kd = p.lifetimeDeaths === 0 ? p.lifetimeKills : (p.lifetimeKills / p.lifetimeDeaths).toFixed(2);

    // Medals (via CSS) replace the number for the top three.
    return `
<td class="rank">
    <div class="rank-container" data-dropdown>
        ${p.currentRank <= 3 ? "" : `<span class="rank-number" style="margin-right:6px;">${p.currentRank}</span>`}
        <span class="rank-arrow ${rank.cls} rank-arrow-btn" style="margin-left:6px;" data-dropdown-toggle>${rank.thick}</span>
        <div class="rank-dropdown"><div class="${rank.cls}">${rank.thin}</div></div>
    </div>
</td>
<td class="player-name" data-id="${p.id}">${p.name}</td>
<td class="elo-gold">
    <div class="elo-container" data-dropdown>
        <span class="elo-number">${p.elo.toFixed(2)}</span>
        <span class="elo-arrow ${elo.cls} elo-arrow-btn" data-dropdown-toggle>${elo.thick}</span>
        <div class="elo-dropdown"><div class="${elo.cls}">${elo.thin}</div></div>
    </div>
</td>
<td>
    <div class="wl-container" data-dropdown>
        <span class="wl-main" style="color:${wl >= 1 ? "#00ff00" : "#ff3c3c"}">${wl}</span>
        <span class="wl-arrow" data-dropdown-toggle>▼</span>
        <div class="wl-dropdown">
            <div class="wl-win">W ${wins}</div>
            <div class="wl-loss">L ${losses}</div>
        </div>
    </div>
</td>
<td><span class="kd-val" style="color:${kdColor(parseFloat(kd))}">${kd}</span></td>`;
}

function renderTable() {
    const tbody = document.getElementById("table-body");
    // Explicitly inactive players appear only when "Show Inactive Players" is on.
    // Their stored stats remain intact.
    const shown = players
        .filter(p => showInactive || (playerHasActivity(p) && !INACTIVE_PLAYER_IDS.has(p.id)))
        .sort((a, b) => a.currentRank - b.currentRank);

    tbody.replaceChildren(...shown.map(p => {
        const tr = document.createElement("tr");
        tr.innerHTML = rowHtml(p);
        return tr;
    }));
    renderPodiumAndTiles(shown);
}

// ---------------------------
// PODIUM AND TILES
// ---------------------------
// What you see: the top three as a podium, everyone else as a tile.
// The table above is still filled in but hidden (sharedLook.css); the card hand reads it.
function renderPodiumAndTiles(shown) {
    let box = document.getElementById("lbAlt");
    if (!box) {
        box = document.createElement("div");
        box.id = "lbAlt";
        document.getElementById("leaderboard").before(box);
        // A click anywhere on a podium spot or a tile (card picture, numbers or name) opens that player's card.
        box.addEventListener("click", e => {
            // Clicking the overall Elo shows the player's rating in each mode instead of opening the card.
            const eloNumber = e.target.closest("[data-modes]");
            if (eloNumber) { e.stopPropagation(); toggleModeRatings(eloNumber); return; }
            const item = e.target.closest(".lb-pod, .lb-tile");
            const cell = item && document.querySelector(`#table-body .player-name[data-id="${item.dataset.id}"]`);
            if (cell) cell.click();
        });
        box.addEventListener("keydown", e => {
            if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-modes]")) { e.preventDefault(); toggleModeRatings(e.target); }
        });
    }
    const numbers = p => {
        const wins = totalWins(p), losses = totalLosses(p);
        const wl = losses ? wins / losses : wins, kd = p.lifetimeDeaths ? p.lifetimeKills / p.lifetimeDeaths : p.lifetimeKills;
        // a change too small to show (0.0) counts as no change
        const today = !p.hasDailyComparison || Math.abs(p.eloChange) < .05 ? "<span></span>" :
            `<span class="${p.eloChange > 0 ? "arrow-up" : "arrow-down"}">${p.eloChange > 0 ? "▲" : "▼"} ${Math.abs(p.eloChange).toFixed(1)}</span>`;
        return { wins, losses, wl, kd, today };
    };
    const good = (value, text) => `<b style="color:${value >= 1 ? "#3ddc68" : "#ff5a4f"}">${text}</b>`;

    const podium = [shown[1], shown[0], shown[2]].filter(Boolean).map(p => {
        const n = numbers(p);
        // A podium spot: the card stands on top, the numbers under it, then the step with the place on it.
        // The steps are different heights (1st highest), so the three cards stand like a real podium.
        return `<div class="lb-pod lb-pod-${p.currentRank}" data-id="${p.id}">
            <span class="lb-mini lb-pod-card" data-mini="${p.id}"><img src="${cardAssets.thumb(p.id)}" alt="">${cardNumbers(p)}</span>
            <button type="button" class="lb-pod-name" data-id="${p.id}" aria-label="Open ${p.name} card">${p.name}</button>
            <span class="lb-pod-elo"><b class="lb-elo-num" data-modes="${p.id}" role="button" tabindex="0" title="Rating in each mode">${Math.round(p.elo)}</b> ${n.today}</span>
            <span class="lb-pod-stats"><span>${good(n.wl, n.wl.toFixed(2))}<i>W/L</i></span><span><b>${n.wins}-${n.losses}</b><i>RECORD</i></span><span>${good(n.kd, n.kd.toFixed(2))}<i>K/D</i></span></span>
            <span class="lb-pod-step"><span class="lb-pod-place">${p.currentRank}</span></span>
        </div>`;
    }).join("");

    // Elo meter: 12 blocks. The top player fills all of them; the scale starts a little under the lowest player.
    const BLOCKS = 12;
    const elos = shown.map(p => p.elo), low = Math.min(...elos) - 40, high = Math.max(...elos);
    const meter = p => {
        const lit = Math.max(1, Math.round((p.elo - low) / ((high - low) || 1) * BLOCKS));
        return `<span class="lb-bar">${Array.from({ length: BLOCKS }, (_, i) => `<i class="${i < lit ? "on" : ""}"></i>`).join("")}</span>`;
    };
    const tiles = shown.slice(3).map(p => {
        const n = numbers(p);
        return `<div class="lb-tile" data-id="${p.id}">
            <span class="lb-t-rank">${p.currentRank}</span>
            <span class="lb-mini lb-t-card" data-mini="${p.id}"><img src="${cardAssets.mini(p.id)}" alt="" loading="lazy">${cardNumbers(p)}</span>
            <button type="button" class="lb-t-name" data-id="${p.id}" aria-label="Open ${p.name} card">${p.name}</button>
            <span class="lb-t-elo"><b class="lb-elo-num" data-modes="${p.id}" role="button" tabindex="0" title="Rating in each mode">${Math.round(p.elo)}</b>${n.today}${meter(p)}</span>
            <span class="lb-t-stats"><span class="lb-t-stat">${good(n.wl, n.wl.toFixed(2))}<i>W/L</i></span><span class="lb-t-stat"><b>${n.wins}-${n.losses}</b><i>RECORD</i></span><span class="lb-t-stat">${good(n.kd, n.kd.toFixed(2))}<i>K/D</i></span></span>
        </div>`;
    }).join("");
    if (!shown.length) { box.innerHTML = `<div class="load-failed">No players yet.</div>`; return; }
    box.innerHTML = `<div class="lb-podium">${podium}</div><div class="lb-tiles">${tiles}</div>`;
    // last month's number one: wings on their mini card too
    lastMonthWinner().then(id => box.querySelectorAll(`.lb-mini[data-mini="${id}"]`).forEach(el => el.classList.add("winged")));
}

// ---------------------------
// RATING PER MODE (Model TR)
// ---------------------------
// The overall Elo is 41.6% Hardpoint + 33.7% S&D + 24.7% Overload. Clicking it shows the three,
// and the +- (how sure the rating is: about two times in three the real level is inside it).
const MODE_ROWS = [["Hardpoint", "HP"], ["SND", "S&D"], ["Overload", "OVL"]];
let modePopup = null;

function closeModeRatings() {
    if (modePopup) { modePopup.remove(); modePopup = null; }
}

function toggleModeRatings(anchor) {
    const id = Number(anchor.dataset.modes);
    if (modePopup && modePopup.dataset.player === String(id)) { closeModeRatings(); return; }
    closeModeRatings();
    const p = players.find(x => x.id === id);
    const modes = p && p.modeElo;
    if (!modes) return;
    modePopup = document.createElement("div");
    modePopup.className = "lb-mode-elo";
    modePopup.dataset.player = String(id);
    modePopup.innerHTML = `<div class="lb-mode-elo-title">${p.name} · ${Math.round(p.elo)}</div>` +
        MODE_ROWS.map(([key, label]) => `<div class="lb-mode-elo-row"><span>${label}</span><b>${Math.round(Number(modes[key]) || 0)}</b></div>`).join("") +
        (Number.isFinite(Number(p.skill?.uncertainty))
            ? `<div class="lb-mode-elo-row lb-mode-elo-sure"><span>±</span><b>${Math.round(Number(p.skill.uncertainty))}</b></div>` : "");
    document.body.appendChild(modePopup);
    const r = anchor.getBoundingClientRect(), own = modePopup.getBoundingClientRect();
    const w = own.width, zoom = own.width / modePopup.offsetWidth || 1;      // phones: the box is zoomed up (sharedLook.css)
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    // under the number, or above it when there is no room underneath
    const top = r.bottom + 6 + own.height > window.innerHeight ? r.top - own.height - 6 : r.bottom + 6;
    modePopup.style.left = `${left / zoom}px`;
    modePopup.style.top = `${top / zoom}px`;
}

document.addEventListener("click", e => {
    if (modePopup && !e.target.closest(".lb-mode-elo, [data-modes]")) closeModeRatings();
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModeRatings(); });
window.addEventListener("scroll", closeModeRatings, { passive: true });
window.addEventListener("resize", closeModeRatings);

export function setupLeaderboard() {
    const toggle = document.getElementById("toggleInactive");
    toggle.addEventListener("change", () => {
        showInactive = toggle.checked;
        renderTable();
    });
}

export function showLeaderboard(list) {
    players = list;
    renderTable();
}

export function showLeaderboardError(message) {
    // The table is hidden (sharedLook.css), so the message goes where the podium would be.
    document.getElementById("lbAlt")?.remove();
    const box = document.createElement("div");
    box.id = "lbAlt";
    box.append(loadFailed(message, () => location.reload()));
    document.getElementById("leaderboard").before(box);
}
