/* ======================================================
   KNOCK-OUT CARDS (Cards section of the Knockout tab)
   A card per player built from Captain's Cup maps only, with "KO" in the
   bottom right and the tier and month they fought in at the bottom left.
   It copies the existing card face (the same artwork and rating maths)
   without changing the popup, the card hands or Head-to-Head.
====================================================== */
import { getPlayerName } from "./config.js";
import { createEmptyPlayerStats } from "./data.js";
import { fillCard } from "./playerCard.js";
import { loadKnockoutCardPool } from "./knockoutCards.js";
import { escapeHtml } from "./ui.js";
import { showKnockoutPanel } from "./knockoutPanels.js";

let rendered = false;

function buildCard(p, pool, clickableModes = true) {
    const container = document.querySelector("#playerModal .container").cloneNode(true);
    container.classList.remove("winged");          // the popup's wings are for the player it last showed
    container.removeAttribute("id");
    const card = container.querySelector(".card");
    card.querySelector(".card-back-video")?.remove();
    // Mode circles open the mode wheel with Cup-only stats, same as the normal card.
    // The Series MVP trophy shows on these cards only.
    fillCard(card, p, pool.players, { clickableModes, mvpBadge: true }).forEach(el => { el.style.visibility = "visible"; });
    card.querySelector(".back").style.opacity = "1";
    card.classList.add("flipped");
    return container;
}

// Puts each captain's card into the [data-ko-vs="id"] places of Still to play.
export async function fillVersusCards(box) {
    const pool = await loadKnockoutCardPool();
    box.querySelectorAll("[data-ko-vs]").forEach(place => {
        const id = Number(place.dataset.koVs);
        const p = pool.byId.get(id) || { ...createEmptyPlayerStats(), id, name: getPlayerName(id), mapsPlayed: 0 };
        place.replaceChildren(buildCard(p, pool, false));
    });
}

async function render() {
    const box = document.getElementById("koCards");
    box.innerHTML = `<div class="ko-empty">Loading Knock-out Cards…</div>`;
    const pool = await loadKnockoutCardPool();
    if (!pool.players.length) {
        box.innerHTML = `<div class="ko-empty">No Knock-out Cards yet.</div>`;
        rendered = true;
        return;
    }
    const cardHtml = p => {
            const where = p.tier ? escapeHtml(p.tier.name) : "";
            return `<div class="ko-card-wrap" data-ko-card="${p.id}" data-ko-tier="${p.tier ? p.tier.index : ""}" style="--c:var(--ko-tier-${p.tier ? p.tier.index : "x"})">
                <div class="ko-card-stage">${where ? `<span class="ko-card-tag ko-card-tier"><span>${where}</span></span>` : ""}<span class="ko-card-tag ko-card-ko"><span>Knockout</span></span></div>
                <div class="ko-card-meta">${p.mapsPlayed} cup map${p.mapsPlayed === 1 ? "" : "s"}</div></div>`;
    };
    // One board per tier the players last fought in, in page order.
    const tiers = [...new Set(pool.players.map(p => p.tier?.index ?? null))];
    box.innerHTML = tiers.map(index => {
        const group = pool.players.filter(p => (p.tier?.index ?? null) === index);
        return `<section class="ko-board" style="--c:var(--ko-tier-${index !== null && index <= 2 ? index : "x"})">
            <div class="ko-board-head"><h3>${index === null ? "No tier" : escapeHtml(group[0].tier.name)}</h3><span>Cup maps only</span></div>
            <div class="ko-card-grid">${group.map(cardHtml).join("")}</div></section>`;
    }).join("");
    box.querySelectorAll(".ko-card-wrap").forEach(wrap => {
        const p = pool.byId.get(Number(wrap.dataset.koCard));
        wrap.querySelector(".ko-card-stage").prepend(buildCard(p, pool));
    });
    rendered = true;
}

// Opens the Knock-out Cards panel; with a player id, scrolls to their card.
export async function openKnockoutCards(playerId = null) {
    const box = document.getElementById("koCards");
    showKnockoutPanel("koCards");
    try {
        if (!rendered) await render();
    } catch (error) {
        box.innerHTML = `<div class="ko-empty">Knock-out Cards could not be loaded: ${escapeHtml(error.message || error)}</div>`;
        return;
    }
    box.querySelectorAll(".ko-card-wrap.ko-picked").forEach(el => el.classList.remove("ko-picked"));
    const target = playerId === null ? null : box.querySelector(`[data-ko-card="${Number(playerId)}"]`);
    if (!target) return;
    target.classList.add("ko-picked");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
}
