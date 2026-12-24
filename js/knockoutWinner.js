/* ======================================================
   TIER WINNERS (top of the Knockout tab)
   When the match that decides a tier has been played, its head to head stays
   up and its winner is declared: VS turns into the score, the other captain is
   crossed out, and the winner's card surges forward with a ribbon and a crown.
   The same for every tier, in the tier's own colour. The look and the timing
   are in knockout.css (MOTION); js/knockout.js decides which matches to show.
====================================================== */
import { escapeHtml } from "./ui.js";

const STAGGER = 2.8;        // seconds between tiers that play at the same time
const SPARKS = 16;
const CROWNS = ["premier", "swing", "challenger"];     // knockout/crown-*.webp

// Laid over a captain's card. tierIndex picks the crown: purple for Premier, silver for Swing, copper-penny bronze below.
export function winnerCardHtml(won, tierIndex) {
    if (!won) {
        const stroke = d => `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${d}"/></svg>`;
        return `<span class="ko-vs-slash" aria-hidden="true">${stroke("M4 3 L96 97")}${stroke("M96 3 L4 97")}</span>`;
    }
    // The sparks fly from the bottom edge, fanned out; the steps of 7 and 5 keep them from looking lined up.
    const sparks = Array.from({ length: SPARKS }, (_, i) => {
        const x = (i + .5) / SPARKS * 100;
        return `<span class="ko-vs-spark" style="--x:${x.toFixed(0)}%;--w:${2 + i * 7 % 3}px;--dx:${((x - 50) * .9).toFixed(0)}px;--dy:${-(90 + i * 7 % 16 * 9)}px;--life:${(.9 + i * 5 % 8 * .1).toFixed(1)}s;--late:${(i * 7 % 10 * .04).toFixed(2)}s"></span>`;
    }).join("");
    // The crown is worn on the card's corner: its back half goes behind the card, its front half over it.
    const crown = half => `<img class="ko-vs-crown ko-vs-crown-${half}" src="knockout/crown-${CROWNS[tierIndex] || CROWNS.at(-1)}-${half}.webp" width="360" height="350" alt="">`;
    return `<span class="ko-vs-rays"></span><span class="ko-vs-ring"></span><span class="ko-vs-glow"></span>${crown("back")}${sparks}${crown("front")}<span class="ko-vs-ribbon">WINNER</span>`;
}

// The heading: "Final", then "SION wins".
export const winnerHeadHtml = (stage, name) =>
    `<span class="ko-vs-name"><i aria-hidden="true">${escapeHtml(stage)}</i><b>${escapeHtml(name)} wins</b></span>`;

// Between the cards: VS, then the maps won and, when those did not settle it, what did.
export function winnerMidHtml(match, scoreA, scoreB) {
    const how = { "mode aggregates": "mode totals", "total margin": "total margin" }[match.series?.decidedBy] || "maps";
    const part = (mine, other) => mine < other ? `<span class="ko-vs-less">${mine}</span>` : mine;
    const score = scoreA === null || scoreB === null ? `<small>Forfeit</small>` : `<b class="ko-vs-score">${part(scoreA, scoreB)}–${part(scoreB, scoreA)}</b><small>${how}</small>`;
    return `<i aria-hidden="true">VS</i>${score}`;
}

let watcher = null;

// Plays each win once its board is on screen, and again whenever the section is reopened.
// Tiers that come into view together go one at a time, the lowest first, so Premier is last.
export function playTierWins(box) {
    watcher?.disconnect();
    watcher = new IntersectionObserver(entries => {
        const seen = entries.filter(e => e.isIntersecting && !e.target.classList.contains("ko-play")).map(e => e.target);
        seen.sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1);
        seen.forEach((board, i) => {
            board.style.setProperty("--wait", `${i * STAGGER}s`);
            board.classList.add("ko-play");
        });
        // A closed section takes up no room; scrolling past one does not reset it.
        entries.filter(e => !e.isIntersecting && !e.target.offsetParent).forEach(e => e.target.classList.remove("ko-play"));
    }, { threshold: .4 });
    box.querySelectorAll(".ko-vs-decided").forEach(board => watcher.observe(board));
}
