// ======================================================
// LAYOUT: side menu, and the bottom bar on phones
// ======================================================
// Phones get the menu as a bar along the bottom (.phone-bar). index.html lays the
// page out 1150px wide and the phone shrinks it to fit its screen; the phone layout
// (.is-phone) then zooms each page's content back up and restyles it for the narrow
// screen, so text stays readable.
// PHONE_LAYOUT = false shows the shrunk desktop pages instead, except on the pages in
// PHONE_LAYOUT_PAGES. (Ranks and Knockout used that until 27 Nov 2026; their text came
// out about a third of normal size on a phone.)
const PHONE_LAYOUT = true;
const PHONE_PAGE_WIDTH = 1150;   // keep in step with the viewport script in index.html
const PHONE_LAYOUT_PAGES = new Set(["teamsPage", "cardsPage", "comparisonsPage"]);
let openPage = null;
let refit = () => {};

// What gets zoomed to fit on a phone.
//   max:    zoom it up to the phone zoom, but no further than it still fits
//   design: draw it at this many px wide (the desktop look) and zoom it to fill the width
const PHONE_FIT = [
    { sel: "#monthlyRoot", max: true },
    { sel: "#historyList", max: true },
    { sel: "#historyViewer", max: true },
    { sel: ".ko-poster", max: true },
    { sel: ".h2h-sections", max: true },
    { sel: ".lb-podium", design: 545 }
];
// Parts that are wider than their box when something does not fit.
const WIDE_PARTS = "table, .ko-bracket, .ko-tier, .ko-top, .ko-standings, .history-table-wrap, .lb-tiles";

let uiZoom = 1;
const isPhone = () => document.documentElement.classList.contains("is-phone");

// How much wider than its box the element's content is (1 = fits).
function overflowRatio(el) {
    const box = el.getBoundingClientRect();
    if (!box.width) return 1;
    let right = box.left + Math.max(el.scrollWidth * (box.width / el.clientWidth || 1), box.width);
    el.querySelectorAll(WIDE_PARTS).forEach(part => {
        const r = part.getBoundingClientRect();
        if (r.width) right = Math.max(right, r.right, r.left + part.scrollWidth * (r.width / (part.clientWidth || r.width)));
    });
    return (right - box.left) / box.width;
}

function fitOne(item) {
    document.querySelectorAll(item.sel).forEach(el => {
        if (!isPhone()) { el.style.zoom = ""; if (item.design) el.style.width = ""; return; }
        if (!el.offsetParent) return;                     // on a page that is not open
        if (item.design) {
            el.style.width = item.design + "px";
            el.style.zoom = "";
            const room = el.parentElement.clientWidth;
            if (room) el.style.zoom = String(Math.min(2.2, room / item.design));
            return;
        }
        let zoom = uiZoom;
        el.style.zoom = String(zoom);
        for (let i = 0; i < 6; i++) {
            const ratio = overflowRatio(el);
            if (ratio <= 1.005 || zoom <= 0.5) break;
            zoom = Math.max(0.5, zoom / ratio - 0.01);
            el.style.zoom = String(zoom);
        }
    });
}

// A page built while it is hidden (js/warmUp.js) gets the zoom it will open with first, so its text is laid out
// exactly as if it had been built on screen. fitOne() still fits it properly when it opens.
export function zoomBeforeBuilding(el) {
    if (el && isPhone() && !el.offsetParent && !el.style.zoom) el.style.zoom = String(uiZoom);
}

// Called when a page opens (js/main.js), so Match Day and Players switch to the phone layout.
export function setLayoutPage(tabId) {
    if (tabId === openPage) return;
    openPage = tabId;
    refit();
}

export function fitPhonePages() {
    PHONE_FIT.forEach(fitOne);
}

export function setupLayout() {
    const html = document.documentElement;
    const rail = document.getElementById("rail");
    const head = document.getElementById("pageHead");
    if (!rail) return;
    const fit = () => {
        // a phone on its side gets the computer layout: there the bottom bar would cover half the screen
        const sw = screen.width, small = sw <= 700 && innerWidth > sw * 1.2 && innerHeight > innerWidth;
        const phone = small && (PHONE_LAYOUT || PHONE_LAYOUT_PAGES.has(openPage));
        // the page width index.html asks phones for; innerWidth can briefly read wider while a page swaps
        const pageW = small ? Math.min(innerWidth, PHONE_PAGE_WIDTH) : innerWidth;
        uiZoom = phone ? Math.min(2.2, pageW / sw) : 1;
        html.classList.toggle("is-phone", phone);
        html.classList.toggle("phone-bar", small);
        // the bottom bar is sized to the phone's real width, then zoomed up to the page
        rail.style.width = small ? sw + "px" : "";
        rail.style.zoom = small ? String(pageW / sw) : "";
        if (head) head.style.zoom = phone ? String(uiZoom) : "";
        html.style.setProperty("--ui-zoom", String(uiZoom));   // for locker.css
        fitPhonePages();
    };
    refit = fit;
    fit();
    addEventListener("resize", fit);

    // Refit when a page draws new content (a month picked, a day opened, the podium redrawn).
    let queued = 0;
    const shell = document.getElementById("shell");
    if (shell) new MutationObserver(() => {
        if (!isPhone() || queued) return;
        queued = requestAnimationFrame(() => { queued = 0; fitPhonePages(); });
    }).observe(shell, { childList: true, subtree: true });
}
