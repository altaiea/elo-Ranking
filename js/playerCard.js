// ===============================
// PLAYER CARD POPUP
// ===============================
// The card opens hovering on a corner, wings side up, with the player's
// headline numbers beside it (js/cardTape.js). Tapping the card straightens it
// and turns it over to the player.

import {
    CARDS_WITH_WINGS_UNDERLAY, CARD_PLAYER_IDS, DATE_BOX_RIGHT_SIDE, INTRO_VIDEO_CLASSES, cardAssets
} from "./config.js";
import { cardRatings, ratingTierClass } from "./ratings.js";
import { reduceMotion, setRatingColor } from "./ui.js";
import { hideCardTape, showCardTape } from "./cardTape.js";
import { openModeModal } from "./modeModal.js";
import { loadModeStreaks, streakTier } from "./streaks.js";
import { lastMonthWinner } from "./monthWinner.js";

// Gold trophy for the Captain's Cup MVP badge (series MVPs won).
// Each copy gets its own gradient id: a shared id can paint nothing when the
// first copy on the page sits inside a hidden popup.
let trophyCount = 0;
const trophySvg = () => { const id = `mvpGold${++trophyCount}`; return TROPHY_SVG.replaceAll("mvpGold", id); };
const TROPHY_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="mvpGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a3"/><stop offset=".5" stop-color="#f2c14e"/><stop offset="1" stop-color="#a8741f"/></linearGradient></defs><path fill="url(#mvpGold)" d="M6 2h12v2h3v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13 15.9V18h3v2H8v-2h3v-2.1A6 6 0 0 1 7.6 12 5 5 0 0 1 3 7V4h3V2Zm0 4H5v1a3 3 0 0 0 1.4 2.5A6 6 0 0 1 6 8V6Zm12 0v2c0 .5 0 1-.1 1.5A3 3 0 0 0 19 7V6h-1Z"/><rect x="6" y="21" width="12" height="2" rx=".6" fill="#f1ead9"/></svg>`;

// Shows "trophy xN" on a card once the player has won a Cup series MVP.
// It sits in the top corner opposite the rating banner. Only the Knock-out
// Cards show it (fillCard's cup option), counting that month's series; every other card has none.
function updateMvpBadge(card, n, right) {
    let badge = card.querySelector(".mvp-badge");
    if (!badge) {
        badge = document.createElement("div");
        badge.className = "mvp-badge";
        card.querySelector(".back").appendChild(badge);
    }
    badge.classList.toggle("mvp-badge-left", right);
    badge.hidden = !n;
    badge.title = n ? `Captain's Cup series MVP ×${n}` : "";
    badge.innerHTML = n ? `${trophySvg()}<b>×${n}</b>` : "";
    return badge;
}

// Streak fire on the orbs: one animated layer per mode with a 3+ win streak
// (streaks.js). It sits on top of the card art but under the numbers, and is
// see-through over the orb glass so the orb still shows.
const STREAK_ORBS = [["hp", "streak-hp", "Hardpoint"], ["overload", "streak-overload", "Overload"], ["snd", "streak-snd", "Search & Destroy"]];

function updateStreakFire(card, p, cup) {
    const back = card.querySelector(".back");
    card.dataset.streakFor = String(p.id);
    back.querySelectorAll(".streak-fire").forEach(el => el.remove());
    (cup ? Promise.resolve(new Map([[Number(p.id), p.streaks]])) : loadModeStreaks()).then(streaks => {
        if (card.dataset.streakFor !== String(p.id)) return;     // another player was opened meanwhile
        back.querySelectorAll(".streak-fire").forEach(el => el.remove());
        const rec = streaks.get(Number(p.id));
        if (!rec) return;
        STREAK_ORBS.forEach(([mode, cls, label]) => {
            const wins = rec[mode]?.current || 0, tier = streakTier(wins);
            if (!tier) return;
            const img = document.createElement("img");
            img.className = `streak-fire ${cls} streak-${tier}`;
            img.src = cardAssets.streakFire(tier);
            img.alt = "";
            img.title = `${wins}-win ${label} streak`;
            img.draggable = false;
            back.prepend(img);       // first child: the numbers paint over it
        });
    });
}

const ADJUST_CLASSES = CARD_PLAYER_IDS.map(id => `player${id}-adjust`);
const TIER_CLASSES = ["rating-80", "rating-90", "rating-98"];
const VIDEO_CLASSES = Object.values(INTRO_VIDEO_CLASSES);
const VIDEO_WAIT_MS = 6000;     // never hold the flip longer than this for a slow video

let getPlayers = () => [];
let loadToken = 0;

export function backgroundFor(id) {
    return CARDS_WITH_WINGS_UNDERLAY.has(id)
        ? `url('${cardAssets.art(id)}'), url('${cardAssets.wings}')`
        : `url('${cardAssets.art(id)}')`;
}

/* ---------------------------
   MEDIA WARMING
   A player's art and intro are fetched ahead of the click, for the card in
   the middle of the hand (js/locker.js). Until 22 Dec 2026 all 17 were fetched
   in the background on every visit, about 3 MB.
---------------------------- */
const warmed = new Set();

export function warmPlayerMedia(id) {
    id = Number(id);
    if (!id || warmed.has(id)) return;
    warmed.add(id);
    const img = new Image();
    img.decoding = "async";
    img.src = cardAssets.art(id);
    const intro = cardAssets.intro(id);
    if (intro) {
        const video = document.createElement("video");
        video.preload = "auto";
        video.muted = true;
        video.src = intro;
        video.load();
    }
}

function waitForImage(src) {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(resolve);
        img.onerror = resolve;
        img.src = src;
    });
}

// Ready once the browser expects to play to the end without stalling. The
// videos are encoded to start while they download, so this no longer waits for
// the whole file.
function waitForVideo(video, src) {
    return new Promise(resolve => {
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            ["canplaythrough", "error", "abort"].forEach(e => video.removeEventListener(e, finish));
            resolve();
        };
        const timer = setTimeout(finish, VIDEO_WAIT_MS);
        ["canplaythrough", "error", "abort"].forEach(e => video.addEventListener(e, finish));
        video.preload = "auto";
        video.src = src;
        video.load();
        if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) finish();
    });
}

/* ---------------------------
   FLOATING CARD
---------------------------- */
let cardEnterAnim = null, cardFloatAnim = null, cardTapHandler = null, cardTapBox = null, cardPulseAnim = null;

// Everything is laid out for a 1100 x 700 window and scaled to fit the real one.
function floatLayout(box) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const s = Math.min(vh / 700, vw / 1100);
    // The card floats in the middle of the screen with the tale of the tape (js/cardTape.js) to its
    // right. On a phone held upright the tape goes underneath, and the card is as big as the rest leaves room for.
    const phone = document.documentElement.classList.contains("is-phone") && vh > vw;
    box.style.zoom = box.style.margin = box.style.top = "";
    if (phone) {
        const TOP = 165, TAPE = 540;      // under the close button; the gap and the tape below the card
        const bw = box.offsetWidth, bh = box.offsetHeight;
        const zoom = Math.min(860 / bw, Math.max(420, vh - TOP - TAPE - 50) / bh);
        const spare = Math.max(0, vh - TOP - TAPE - 50 - bh * zoom), top = TOP + spare * 0.35;
        // zoom, not scale(): the card is drawn at its real size, so it stays sharp
        box.style.margin = "0 auto";
        box.style.zoom = String(zoom);
        box.style.top = top / zoom + "px";
        const at = (size, dy, rz, rx, ry) =>
            `translateY(${dy / zoom}px) perspective(1100px) scale(${size}) rotateZ(${rz}deg) rotateX(${rx}deg) rotateY(${ry}deg)`;
        return {
            place: { cx: vw / 2, cy: top + bh * zoom / 2, w: bw * zoom, h: bh * zoom, s, under: true },
            a: at(0.84, -9, -1, 19, -3), b: at(0.84, 9, 1, 15, 3), ua: at(1, -8, -1, 0, -3), ub: at(1, 8, 1, 0, 3)
        };
    }
    const cardCenter = vh * 0.5;
    const boxCenter = box.offsetTop + box.offsetHeight / 2;
    const ty = cardCenter - boxCenter, sc = 0.8 * s;
    const pose = (dy, rz, rx, ry) =>
        `translateY(${ty + dy * s}px) perspective(1100px) scale(${sc}) rotateZ(${rz}deg) rotateX(${rx}deg) rotateY(${ry}deg)`;
    // After the card has turned over it keeps levitating, upright and a touch larger.
    const scUp = 0.95 * s;
    const up = (dy, rz, ry) =>
        `translateY(${ty + dy * s}px) perspective(1100px) scale(${scUp}) rotateZ(${rz}deg) rotateX(0deg) rotateY(${ry}deg)`;
    const place = { cx: vw / 2, cy: cardCenter, w: box.offsetWidth * scUp, h: box.offsetHeight * scUp, s };
    return { place, a: pose(-9, -1, 19, -3), b: pose(9, 1, 15, 3), ua: up(-10, -1.2, -3), ub: up(10, 1.2, 3) };
}

function stopCardFloat() {
    if (cardEnterAnim) { cardEnterAnim.cancel(); cardEnterAnim = null; }
    if (cardFloatAnim) { cardFloatAnim.cancel(); cardFloatAnim = null; }
    if (cardTapBox && cardTapHandler) cardTapBox.removeEventListener("click", cardTapHandler);
    if (cardPulseAnim) { cardPulseAnim.cancel(); cardPulseAnim = null; }
    if (cardTapBox) cardTapBox.classList.remove("floating-card", "awaiting-tap");
    cardTapHandler = cardTapBox = null;
    hideCardTape();
}

// Swing in from the card hand and settle into the floating pose. Resolves when it is hovering.
function startCardFloat(box) {
    stopCardFloat();
    const L = floatLayout(box);
    box.__floatPoses = L;
    cardEnterAnim = box.animate([
        { opacity: 0, transform: "perspective(1100px) rotateY(-180deg) scale(0.6)", offset: 0 },
        { opacity: 1, offset: 0.2 },
        { opacity: 1, transform: L.a, offset: 1 }
    ], { duration: 900, easing: "cubic-bezier(.25,.8,.25,1)", fill: "forwards" });
    const enter = cardEnterAnim;
    return enter.finished.then(() => {
        if (cardEnterAnim !== enter) return false;
        cardFloatAnim = box.animate([{ transform: L.a }, { transform: L.b }],
            { duration: 2600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
        enter.cancel(); cardEnterAnim = null;
        return true;
    }).catch(() => false);
}

// Wait for a tap on the floating card, then straighten it while it turns over.
function armCardReveal(box, onReveal) {
    cardTapBox = box;
    box.classList.add("floating-card", "awaiting-tap");
    // the card breathes (and its glow pulses, see style.css) to say "click me"
    const pulseEl = box.querySelector(".container");
    if (pulseEl) {
        cardPulseAnim = pulseEl.animate(
            [{ transform: "scale(1)" }, { transform: "scale(1.055)" }, { transform: "scale(1)" }],
            { duration: 1500, iterations: Infinity, easing: "ease-in-out" });
    }
    cardTapHandler = () => {
        box.removeEventListener("click", cardTapHandler);
        box.classList.remove("floating-card", "awaiting-tap");
        if (cardPulseAnim) {
            const from = pulseEl ? getComputedStyle(pulseEl).transform : "none";
            cardPulseAnim.cancel(); cardPulseAnim = null;
            if (pulseEl && from !== "none") pulseEl.animate([{ transform: from }, { transform: "none" }], { duration: 160, easing: "ease-out" });
        }
        const current = getComputedStyle(box).transform;
        if (cardFloatAnim) { cardFloatAnim.cancel(); cardFloatAnim = null; }
        // straighten up while turning over, then keep levitating above the hands until the popup is closed
        const L = box.__floatPoses;
        const settle = box.animate([{ transform: current === "none" ? L.a : current }, { transform: L.ua }],
            { duration: 1000, easing: "cubic-bezier(.3,.7,.2,1)", fill: "forwards" });
        cardEnterAnim = settle;
        settle.finished.then(() => {
            if (cardEnterAnim !== settle) return;
            cardFloatAnim = box.animate([{ transform: L.ua }, { transform: L.ub }],
                { duration: 2800, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
            settle.cancel(); cardEnterAnim = null;
        }).catch(() => {});
        cardTapHandler = cardTapBox = null;
        onReveal();
    };
    box.addEventListener("click", cardTapHandler);
}

// Elastic flip: the card turns over past the finish, springs back and settles, flexing a little as a real card does.
function elasticFlip(card) {
    card.style.transition = "none";
    const dur = 1300, count = 40, frames = [];
    for (let i = 0; i < count; i++) {
        const t = i / (count - 1), sec = t * dur / 1000;
        const p = i === count - 1 ? 1 : 1 - Math.exp(-6.5 * sec) * Math.cos(9 * sec);   // spring: overshoots, then settles at 1
        const bend = Math.sin(Math.PI * p);                                              // strongest at the edge-on moment
        frames.push({
            transform: `rotateY(${180 * p}deg) skewY(${-9 * bend}deg) scale(${1 - 0.07 * Math.abs(bend)})`,
            offset: t
        });
    }
    const anim = card.animate(frames, { duration: dur, easing: "linear" });
    const done = () => { try { anim.cancel(); } catch (_) {} card.style.transition = ""; };
    anim.finished.then(done).catch(done);
}

/* ---------------------------
   CARD FACE
   Fills the shared card markup (#playerModal .container) for one player.
   Used by the popup, the Head-to-Head cards and the Knock-out Cards.
---------------------------- */
// cup: a Knock-out Card. p is one month's Cup stats with its own .mvps and .streaks (js/knockoutCards.js);
// a mode not played that month shows a dash and stays out of the overall rating.
export function fillCard(card, p, players, { clickableModes = false, cup = false } = {}) {
    const ratings = cardRatings(p, players);
    const unplayed = mode => cup && mode.wins + mode.losses === 0;
    if (cup) {
        const played = [ratings.hp, ratings.overload, ratings.snd].filter(mode => !unplayed(mode));
        ratings.overall = played.length ? Math.round(played.reduce((sum, mode) => sum + mode.rating, 0) / played.length) : "–";
    }

    card.classList.remove(...TIER_CLASSES, ...ADJUST_CLASSES);
    const tier = ratingTierClass(ratings.overall);
    if (tier) card.classList.add(tier);
    // Every player has an independent coordinate override class (style.css).
    if (CARD_PLAYER_IDS.includes(p.id)) card.classList.add(`player${p.id}-adjust`);

    const ratingEl = card.querySelector(".rating");
    ratingEl.textContent = ratings.overall;
    setRatingColor(ratingEl, ratings.overall);

    const dateBox = card.querySelector(".date-box");
    const right = DATE_BOX_RIGHT_SIDE.has(p.id);
    // Centred on the new template's banner (style.css "NEW CARD TEMPLATE").
    dateBox.style.left = right ? "auto" : "33px";
    dateBox.style.right = right ? "33px" : "auto";
    dateBox.style.top = "27px";

    const circles = [
        [card.querySelector(".col1.row1"), "Hardpoint", ratings.hp],
        [card.querySelector(".col2.row1"), "Overload", ratings.overload],
        [card.querySelector(".col3.row1"), "Search & Destroy", ratings.snd]
    ];
    circles.forEach(([el, name, mode]) => {
        const blank = unplayed(mode), clickable = clickableModes && !blank;
        el.textContent = blank ? "–" : mode.rating;
        setRatingColor(el, blank ? NaN : mode.rating);
        el.onclick = clickable ? () => openModeModal(name, mode, p) : null;
        el.classList.toggle("mode-click", clickable);   // pointer cursor (sharedLook.css)
    });

    card.querySelector(".back").style.backgroundImage = backgroundFor(p.id);
    updateStreakFire(card, p, cup);
    const statEls = [ratingEl, ...circles.map(([el]) => el)];
    if (!cup) {
        // The trophy belongs to the Knock-out Cards only: drop any copy on this card.
        card.querySelector(".mvp-badge")?.remove();
        return statEls;
    }
    return [...statEls, updateMvpBadge(card, p.mvps || 0, right)];
}

/* ---------------------------
   OPEN / CLOSE
---------------------------- */
export function openPlayerModal(playerId) {
    const modal = document.getElementById("playerModal");
    const players = getPlayers();
    const p = players.find(x => x.id === Number(playerId));
    if (!modal || !p) return;

    modal.style.display = "block";

    // Entrance: the card swings in from the card hand and settles in front.
    const modalBox = modal.querySelector(".modal-content");
    const motion = !reduceMotion();
    modalBox.classList.remove("modal-enter");
    void modalBox.offsetWidth;                 // restart the backdrop fade
    modalBox.classList.add("modal-enter");
    const floatReady = motion ? startCardFloat(modalBox) : (stopCardFloat(), Promise.resolve(false));
    // The tale of the tape slides out beside the card (where the card floats, or where it stands without motion).
    const still = motion ? null : floatLayout(modalBox).place;
    const rect = modalBox.getBoundingClientRect();
    showCardTape(p, players, motion ? modalBox.__floatPoses.place : still.under ? still
        : { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, w: rect.width, h: rect.height, s: 1 });

    const card = modal.querySelector(".card");
    const video = document.getElementById("cardBackVideo");

    // Last month's number one opens with the wings round their card.
    const holder = modal.querySelector(".container");
    holder.classList.remove("winged");
    holder.dataset.wingsFor = String(p.id);
    lastMonthWinner().then(id => { if (holder.dataset.wingsFor === String(p.id)) holder.classList.toggle("winged", id === p.id); });

    // The same modal is reused for every player, so clear what the last one left behind.
    card.classList.remove("flipped");
    video.pause();
    video.onended = null;
    video.style.display = "none";
    video.classList.remove(...VIDEO_CLASSES);

    const statEls = fillCard(card, p, players, { clickableModes: true });
    const setStatsVisible = visible => statEls.forEach(el => { el.style.visibility = visible ? "visible" : "hidden"; });

    // Intro cards keep their numbers off the video until it has finished.
    const introSrc = cardAssets.intro(p.id);
    setStatsVisible(!introSrc);
    if (introSrc && INTRO_VIDEO_CLASSES[p.id]) video.classList.add(INTRO_VIDEO_CLASSES[p.id]);

    // The wings side stays up while the art and video load; the card is never
    // turned over before both are ready.
    const token = ++loadToken;
    const imageReady = waitForImage(cardAssets.art(p.id));
    const videoReady = introSrc ? waitForVideo(video, introSrc) : Promise.resolve();

    const revealCard = () => {
        card.classList.add("flipped");
        if (motion) elasticFlip(card);
        if (!introSrc) return;
        if (!video.error && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            try { video.currentTime = 0; } catch (_) {}
            video.style.display = "block";
            const playing = video.play();
            if (playing && playing.catch) playing.catch(() => {});
            video.onended = () => {
                // Remove the intro first, exposing the card art, then reveal stats.
                video.style.display = "none";
                setStatsVisible(true);
            };
        } else {
            // The intro failed to load: show the card without it.
            setStatsVisible(true);
        }
    };

    Promise.all([imageReady, videoReady, floatReady]).then(([, , hovering]) => {
        // The visitor may have opened a different player, or closed the card, meanwhile.
        if (token !== loadToken || modal.style.display === "none") return;
        // The card hovers on its wings side until it is tapped, then it turns over.
        if (hovering) armCardReveal(modalBox, () => { if (token === loadToken) revealCard(); });
        else revealCard();
    });
}

export function closePlayerModal() {
    const modal = document.getElementById("playerModal");
    const video = document.getElementById("cardBackVideo");
    if (!modal || modal.style.display === "none") return;
    loadToken++;       // cancels any readiness callback from the card being closed
    stopCardFloat();
    modal.style.display = "none";
    video.pause();
    video.onended = null;
    video.style.display = "none";
    modal.querySelector(".card").classList.remove("flipped");
    modal.querySelectorAll(".rating, .col1.row1, .col2.row1, .col3.row1").forEach(el => {
        el.style.visibility = "visible";
    });
}

export function isPlayerModalOpen() {
    const modal = document.getElementById("playerModal");
    return !!modal && modal.style.display === "block";
}

export function setupPlayerModal(playersGetter) {
    getPlayers = playersGetter;
    const modal = document.getElementById("playerModal");
    modal.addEventListener("click", e => { if (e.target === modal) closePlayerModal(); });
    document.getElementById("cardClose").addEventListener("click", closePlayerModal);
}
