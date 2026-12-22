// ======================================================
// RATING NUMBERS ON THE SMALL CARDS
// ======================================================
// The card pictures are artwork only. The popup, Head-to-Head and Knock-out Cards write
// their numbers with fillCard (playerCard.js); every smaller card uses this file: the
// leaderboard, the hand on the Cards page, the pickers and the line-ups. Same ratings,
// colours, sizes, places and carved look as the full card (style.css "NEW CARD TEMPLATE"),
// shrunk with the picture. Change the numbers there and here together.

import { cardRatings } from "./ratings.js";
import { ratingColor } from "./ui.js";

const W = 321, H = 500;                 // the full card
const FONT = '"Black Ops One", sans-serif';
// middle of each number, its size, and how far its light and dark edges sit from it
const SPOTS = [
    { key: "overall", x: 53.5, y: 62.5, size: 34, edge: 2, light: .3, tall: 1 },
    { key: "hp", x: 72, y: 329.8, size: 23, edge: 1.5, light: .35, tall: 1.03 },
    { key: "overload", x: 160, y: 368.8, size: 23, edge: 1.5, light: .35, tall: 1.03 },
    { key: "snd", x: 247, y: 329.8, size: 23, edge: 1.5, light: .35, tall: 1.03 }
];
const DROP = .36;                       // from the middle of a number to the line it stands on, in font sizes

let players = [], ratings = new Map();
export function setCardNumberPlayers(list) { players = list; ratings = new Map(); }

function numbersFor(p) {
    if (!ratings.has(p.id)) {
        const r = cardRatings(p, players);
        ratings.set(p.id, { overall: r.overall, hp: r.hp.rating, overload: r.overload.rating, snd: r.snd.rating });
    }
    return ratings.get(p.id);
}

// The three layers of a number, back to front: light edge below, dark edge above, the number.
const layers = (s, color) => [[s.edge, `rgba(255,255,255,${s.light})`], [-s.edge, "rgba(0,0,0,.9)"], [0, color]];

// Laid over a card picture. "slice" crops exactly like the picture's object-fit: cover, so the numbers stay on their orbs.
export function cardNumbers(p) {
    if (!p) return "";
    const n = numbersFor(p);
    return `<svg class="cn" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${SPOTS.map(s =>
        `<g transform="translate(${s.x} ${s.y}) scale(1 ${s.tall})" font-size="${s.size}">${layers(s, ratingColor(n[s.key])).map(([dy, fill]) =>
            `<text y="${(s.size * DROP + dy).toFixed(2)}" fill="${fill}">${n[s.key]}</text>`).join("")}</g>`).join("")}</svg>`;
}

// The same numbers painted on a canvas, for the 3D cards of the line-up animation.
export function paintCardNumbers(g, w, h, p) {
    const n = numbersFor(p);
    g.save();
    g.scale(w / W, h / H);
    g.textAlign = "center";
    SPOTS.forEach(s => {
        g.save();
        g.translate(s.x, s.y); g.scale(1, s.tall);
        g.font = `400 ${s.size}px ${FONT}`;
        layers(s, ratingColor(n[s.key])).forEach(([dy, fill]) => { g.fillStyle = fill; g.fillText(n[s.key], 0, s.size * DROP + dy); });
        g.restore();
    });
    g.restore();
}
