/* ======================================================
   KNOCK-OUT CARDS (Cards section of the Knockout tab)
   A card per player built from the chosen month's Captain's Cup maps only, with
   "KO" in the bottom right and the tier they fought in at the bottom left.
   The cards start again with every new Cup.
   It copies the existing card face (the same artwork and rating maths)
   without changing the popup, the card hands or Head-to-Head.
====================================================== */
import { getPlayerName } from "./config.js";
import { createEmptyPlayerStats } from "./data.js";
import { fillCard } from "./playerCard.js";
import { loadKnockoutCardPool } from "./knockoutCards.js";
import { escapeHtml, monthLabel } from "./ui.js";
import { showKnockoutPanel } from "./knockoutPanels.js";

let monthNow = null, endedNow = false;      // the month chosen at the top of the tab
let rendered = null;                        // the month the cards on the page belong to

// Called whenever another month is chosen. The cards follow it straight away if they are open.
export function setKnockoutCardsMonth(monthKey, ended) {
    monthNow = monthKey;
    endedNow = ended;
    if (!document.getElementById("koCards").hidden) openKnockoutCards();
}

function buildCard(p, pool, clickableModes = true) {
    const container = document.querySelector("#playerModal .container").cloneNode(true);
    container.classList.remove("winged");          // the popup's wings are for the player it last showed
    container.removeAttribute("id");
    const card = container.querySelector(".card");
    card.querySelector(".card-back-video")?.remove();
    // Mode circles open the mode wheel with Cup-only stats, same as the normal card.
    // The Series MVP trophy shows on these cards only.
    fillCard(card, p, pool.players, { clickableModes, cup: true }).forEach(el => { el.style.visibility = "visible"; });
    card.querySelector(".back").style.opacity = "1";
    card.classList.add("flipped");
    return container;
}

// Puts each captain's card into the [data-ko-vs="id"] places of the head to heads.
export async function fillVersusCards(box, monthKey) {
    const pool = await loadKnockoutCardPool(monthKey);
    if (monthKey !== monthNow) return;      // another month was picked meanwhile
    box.querySelectorAll("[data-ko-vs]").forEach(place => {
        const id = Number(place.dataset.koVs);
        const p = pool.byId.get(id) || { ...createEmptyPlayerStats(), id, name: getPlayerName(id), mapsPlayed: 0 };
        place.replaceChildren(buildCard(p, pool, false));
    });
}

const boardHtml = (title, body) => `<div class="ko-board"><div class="ko-board-head"><h3>${title}</h3></div><div class="ko-empty">${body}</div></div>`;

async function render(monthKey) {
    const box = document.getElementById("koCards");
    rendered = null;
    box.innerHTML = `<div class="ko-empty">Loading Knock-out Cards…</div>`;
    const pool = await loadKnockoutCardPool(monthKey);
    if (monthKey !== monthNow) return;
    rendered = monthKey;
    if (!pool.players.length) {
        box.innerHTML = boardHtml("Cards", endedNow ? `No Cup maps were played in ${monthLabel(monthKey)}.`
            : `No Knock-out Cards for ${monthLabel(monthKey)} yet. Each player gets one after their first Cup map this month.`);
        return;
    }
    const cardHtml = (p, i) => {
            const where = p.tier ? escapeHtml(p.tier.name) : "";
            return `<div class="ko-card-wrap" data-ko-card="${p.id}" data-ko-tier="${p.tier ? p.tier.index : ""}" style="--i:${i};--c:var(--ko-tier-${p.tier ? p.tier.index : "x"})">
                <div class="ko-card-stage">${where ? `<span class="ko-card-tag ko-card-tier"><span>${where}</span></span>` : ""}<span class="ko-card-tag ko-card-ko"><span>Knockout</span></span></div>
                <div class="ko-card-meta">${p.mapsPlayed} cup map${p.mapsPlayed === 1 ? "" : "s"}</div></div>`;
    };
    // One board per tier the players fought in that month, in page order.
    const tiers = [...new Set(pool.players.map(p => p.tier?.index ?? null))];
    box.innerHTML = tiers.map(index => {
        const group = pool.players.filter(p => (p.tier?.index ?? null) === index);
        return `<section class="ko-board" style="--c:var(--ko-tier-${index !== null && index <= 2 ? index : "x"})">
            <div class="ko-board-head"><h3>${index === null ? "No tier" : escapeHtml(group[0].tier.name)}</h3><span>${monthLabel(monthKey)}</span></div>
            <div class="ko-card-grid">${group.map(cardHtml).join("")}</div></section>`;
    }).join("");
    box.querySelectorAll(".ko-card-wrap").forEach(wrap => {
        const p = pool.byId.get(Number(wrap.dataset.koCard));
        wrap.querySelector(".ko-card-stage").prepend(buildCard(p, pool));
    });
}

// Opens the Knock-out Cards panel; with a player id, scrolls to their card.
export async function openKnockoutCards(playerId = null) {
    const box = document.getElementById("koCards");
    showKnockoutPanel("koCards");
    const monthKey = monthNow;
    try {
        if (rendered !== monthKey) await render(monthKey);
    } catch (error) {
        if (monthKey === monthNow) box.innerHTML = boardHtml("Cards", `Knock-out Cards could not be loaded. Refresh the page to try again. (${escapeHtml(error.message || error)})`);
        return;
    }
    if (monthKey !== monthNow) return;
    box.querySelector(".ko-nocard")?.remove();
    box.querySelectorAll(".ko-card-wrap.ko-picked").forEach(el => el.classList.remove("ko-picked"));
    const target = playerId === null ? null : box.querySelector(`[data-ko-card="${Number(playerId)}"]`);
    if (playerId !== null && !target && box.querySelector(".ko-card-wrap")) {
        box.insertAdjacentHTML("afterbegin", `<p class="ko-small ko-nocard">${escapeHtml(getPlayerName(Number(playerId)))} ${endedNow ? `played no Cup maps in ${monthLabel(monthKey)}, so there is no card.` : `has no Knock-out Card for ${monthLabel(monthKey)} yet. It appears after their first Cup map this month.`}</p>`);
    }
    if (!target) return;
    target.classList.add("ko-picked");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
}
