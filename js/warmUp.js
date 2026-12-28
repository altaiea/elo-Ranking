// ======================================================
// THE OTHER PAGES, FETCHED QUIETLY
// ======================================================
// While the gold dust forms the loading screen, the network has nothing to do. That time, and the time
// on the first page after ENTER, is used to download what the other pages show first: Match Day's cards,
// the 3D cards of Players and Head-to-Head, and the Knockout. So each page opens already complete.
// A few files at a time and at low priority, so whatever the visitor opens always comes first.
// The browser keeps the files, so on a return visit this only checks that none of them has changed.
// Skipped when the phone asks to save data or the connection is very slow. Never the videos.

import { CARD_PLAYER_IDS, cardAssets } from "./config.js";
import { loadRebuiltDays } from "./data.js";

const AT_ONCE = 4;                                       // files downloading at the same time
const LAYERS = ["_scene.webp", "_figure.webp", "_depth.png", "_light.webp"];      // js/cards3d.js

const savingData = () => {
    const connection = navigator.connection;
    return Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType || "");
};

// The same request the page makes later (new Image()), so the page finds it in the browser's cache.
function fetchPicture(src) {
    return new Promise(done => {
        const img = new Image();
        img.fetchPriority = "low";
        img.onload = img.onerror = () => done();
        img.src = src;
    });
}

async function fetchAll(list) {
    const queue = [...new Set(list)];
    const worker = async () => { while (queue.length) await fetchPicture(queue.shift()); };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

// The Players hand from its first card outwards, both ways round: the order js/cards3d.js asks for them.
function handOrder() {
    const ids = [...document.querySelectorAll("#cardsHand [data-id]")].map(el => Number(el.dataset.id)).filter(Boolean);
    const list = ids.length ? ids : CARD_PLAYER_IDS, out = [];
    for (let i = 0; out.length < list.length; i++) {
        out.push(list[i]);
        if (i && out.length < list.length) out.push(list[list.length - i]);
    }
    return [...new Set(out)];
}

// The pictures a built (still hidden) page will need: its <img>s load by themselves, its backgrounds do not.
function backgroundsIn(root) {
    const urls = [];
    root.querySelectorAll("[style*='url(']").forEach(el => {
        for (const [, url] of el.style.backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)) urls.push(url);
    });
    return urls;
}

// screenUp: resolves once the loading screen has its own pictures. entered: once ENTER has been pressed.
// buildKnockout: builds the Knockout page while it is hidden and resolves when it is done.
export async function warmOtherPages({ screenUp, entered, buildKnockout }) {
    if (savingData()) return;
    await screenUp;
    try {
        // Match Day: its header and every player's card
        await fetchAll(["headers/match-trophy.webp", ...CARD_PLAYER_IDS.map(cardAssets.thumb)]);
        // Players and Head-to-Head: the 3D drawing, its frame and every card's layers
        import("./cards3d.js").catch(() => {});
        await fetchAll(["headers/players-cards.webp", "cards/3d/frame.webp", cardAssets.cardWings,
            ...handOrder().flatMap(id => LAYERS.map(layer => `cards/3d/${id}${layer}`))]);
        // Knockout: built after ENTER, when the intro is no longer playing, then its pictures
        await entered;
        await buildKnockout();
        await fetchAll(["knockout/hooded-warrior.webp", ...backgroundsIn(document.getElementById("knockoutPage"))]);
        // Monthly's May to September
        loadRebuiltDays();
    } catch (error) {
        console.warn("Fetching the other pages in the background stopped:", error);
    }
}
