// ======================================================
// SITE START-UP
// ======================================================
// Loads the leaderboard data, wires every tab, then fetches the card pictures
// quietly in the background. Each tab lives in its own file in js/.

import { cardAssets } from "./config.js";
import { setCardNumberPlayers } from "./cardNumbers.js";
import { loadPlayersQuick } from "./data.js";
import { showLastSeries } from "./lastSeries.js";
import { setupLeaderboard, showLeaderboard, showLeaderboardError } from "./leaderboard.js";
import { chemEnsure } from "./lineup.js";
import { openComparisons, setupComparisons, showComparisons } from "./headToHead.js";
import { openHistory } from "./history.js";
import { closeDuoNetwork, setupDuoNetwork } from "./duoNetwork.js";
import { showMonthlyRankings } from "./monthly.js";
import { fitPhone, setupMatchSetup, showMatchSetup } from "./matchSetup.js";
import { fitPhonePages, setLayoutPage, setupLayout, zoomBeforeBuilding } from "./layout.js";
import { redrawHands, setupLocker, showLocker } from "./locker.js";
import { setupFightNight, showFightNight, startComparison } from "./headToHeadPicker.js";
import { closePlayerModal, isPlayerModalOpen, setupPlayerModal } from "./playerCard.js";
import { closeModeModal, setupModeModal } from "./modeModal.js";
import { setupTabs } from "./tabs.js";
import { closePopup, isPopupOpen, setupDropdowns, setupPopup } from "./ui.js";
import { warmOtherPages } from "./warmUp.js";

let players = [];

function loadImage(src) {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = img.onerror = resolve;
        img.src = src;
    });
}

function whenIdle(fn, timeout = 3000) {
    if ("requestIdleCallback" in window) requestIdleCallback(fn, { timeout });
    else setTimeout(fn, 500);
}

// The Knockout tab's files are fetched once the first page is up, or when the tab is opened.
let knockoutFiles = null;
function loadKnockout() {
    if (!knockoutFiles) knockoutFiles = import("./knockout.js").catch(error => { knockoutFiles = null; throw error; });
    return knockoutFiles;
}

function openKnockout() {
    loadKnockout().then(knockout => knockout.showKnockout()).catch(error => {
        console.error("Could not load the knockout:", error);
        document.getElementById("koTiers").innerHTML = `<div class="ko-empty">The knockout could not be loaded. Refresh the page to try again.</div>`;
    });
}

// The loading screen: resolves once it has its pictures (the dust is forming), and once ENTER has taken it away.
function loadingScreenAt(classes) {
    return new Promise(done => {
        const box = document.getElementById("bootLoader");
        const check = () => { if (!box?.isConnected || box.matches(classes)) { observer.disconnect(); done(); } };
        const observer = new MutationObserver(check);
        if (box) observer.observe(box, { attributes: true, attributeFilter: ["class"] });
        check();
    });
}

// Going to another page (or Back) never leaves a pop-up from the last one on screen.
function closeEverything() {
    closeModeModal();
    closePlayerModal();
    closeDuoNetwork();
    if (isPopupOpen()) closePopup();
}

function start() {
    setupLayout();
    setupPopup();
    setupDropdowns();
    setupModeModal();
    setupPlayerModal(() => players);
    setupLeaderboard();
    setupComparisons();
    setupMatchSetup();
    setupDuoNetwork();
    setupFightNight();
    // Compare (under a hand of cards) opens Head-to-Head with that player as Player 1.
    let showTab = () => {};
    setupLocker({ onCompare: id => { startComparison(id); showTab("comparisonsPage"); }, showCards: () => showTab("cardsPage") });

    showTab = setupTabs(tab => {
        closeEverything();
        setLayoutPage(tab);   // phones: Match Day and Players use the phone layout
        if (tab === "teamsPage") {
            chemEnsure().catch(() => {});   // warm the chemistry data the first time Match Day opens
            requestAnimationFrame(fitPhone); // size the phone layout now the page is visible (also after a link or Back)
        }
        if (tab === "leaderboardPage" || tab === "cardsPage") redrawHands();
        if (tab === "monthlyPage") showMonthlyRankings();
        if (tab === "historyPage") openHistory();
        if (tab === "comparisonsPage") openComparisons();
        if (tab === "knockoutPage") openKnockout();
        requestAnimationFrame(fitPhonePages);   // phones: zoom the open page to fit the screen's width
    });

    // A new player whose small picture has not been made yet (tools/optimize_media.py): show the bigger one.
    document.addEventListener("error", e => {
        if (e.target.tagName === "IMG" && e.target.src.includes("_mini.webp")) e.target.src = e.target.src.replace("_mini.webp", "_thumb.webp");
    }, true);

    // Escape closes the top-most layer.
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        if (closeModeModal()) return;
        if (isPlayerModalOpen()) closePlayerModal();
    });

    // The leaderboard shows as soon as current_stats.json arrives; the daily
    // arrows are added when the history summary has downloaded.
    const playersLoaded = loadPlayersQuick().then(({ players: list, withArrows }) => {
        players = list;
        setCardNumberPlayers(players);
        showLastSeries(players).catch(error => console.warn("Could not work out the last series.", error));
        showLeaderboard(players);
        const others = [showMatchSetup, showComparisons, showFightNight, showLocker];
        // Opening on the leaderboard: let it appear first, then fill the other pages one at a time.
        if (document.getElementById("leaderboardPage").style.display === "none") others.forEach(show => show(players));
        else requestAnimationFrame(() => others.forEach(show => setTimeout(() => show(players))));
        withArrows.then(full => {
            if (!full) return;
            players = full;
            showLeaderboard(players);
            showLocker(players);
        });
    }).catch(error => {
        console.error("Could not load leaderboard:", error);
        showLeaderboardError("The leaderboard could not be loaded.");
    });

    playersLoaded.then(() => {
        // The loading screen waits only for the stats, never for card art, videos or the map history.
        if (window.loadingScreen) window.loadingScreen.ready();
        else document.getElementById("bootLoader")?.remove();
        // What the next clicks need, once the page is quiet: the card back and the Knockout tab's files.
        whenIdle(() => { loadImage(cardAssets.wings); loadKnockout().catch(() => {}); });
        // Then the other pages' pictures, in the background (js/warmUp.js).
        warmOtherPages({
            screenUp: loadingScreenAt(".forming, .in, .out"),
            entered: loadingScreenAt(".out").then(() => new Promise(done => whenIdle(done))),
            buildKnockout: () => loadKnockout().then(knockout => {
                zoomBeforeBuilding(document.querySelector(".ko-poster"));
                return knockout.showKnockout();
            })
        });
    });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
