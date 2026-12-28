// ======================================================
// CARDS IN 3D (the hand on the Cards page, and the two Head-to-Head cards)
// ======================================================
// js/cardHand.js and js/headToHead.js decide where the cards are and what can be done with them. This file
// only draws them, on a see-through canvas: the frame of each card is a window and the art behind it is a
// small scene with depth. The player always stays inside the frame. As a card tips, the player moves
// against the background, foil runs over the frame, and light moves across both.
//
// Pictures, all in cards/3d/ (a player without them simply shows their normal flat picture):
//   N_scene.webp   the background, painted in where the player used to stand
//   N_figure.webp  the player, cut out
//   N_depth.png    how far back each part is (white = far): left half the player, right half the background
//   N_light.webp   which way each bit of the player faces, so light can move across them
//   frame.webp     the empty frame. The name and the live ratings are written on it here
//
// Until a card's pictures are in, or if the graphics card can't do this, the page's own flat card shows.

import { paintCardNumbers } from "./cardNumbers.js";
import { cardAssets, getPlayerName } from "./config.js";
import { reduceMotion } from "./ui.js";

const DIR = "cards/3d/", FONT = '"Black Ops One", sans-serif';

/* ---------- sizes: 1 unit = 1000 pixels of the card template ---------- */
const CARD = { w: 1.107, h: 1.723 };
const WINDOW = { l: -.5125, r: .5115, t: .8225, b: -.3615 };                    // the hole in the frame
const SCENE = { l: -.7705, r: .7695, t: 1.0405, b: -.4795 };                    // the background reaches further, so its end is never seen
const FIGURE = { l: -.6205, r: .6195, t: .8605, b: -.4795 };                    // so does the player, so no arm is cut off
const WINGS = { l: -.8406, r: .8406, t: 1.1255, b: -1.1555 };                    // card_wings.webp, lined up as in sharedLook.css, with .14 all round for its glow
const GLOW = { l: -.82, r: .82, t: 1.13, b: -1.13 };
const EYE = 3.75;                                                               // how far away you stand
const SCENE_DEPTH = .738, FIGURE_DEPTH = .185;                                  // the depth picture's black-to-white range
const STEEP = .5;                                                               // tipped further than this (a slope), the depth flattens out
const THICK = .024;
const GRID_X = 96, GRID_Y = 111;                                                // points in each bent sheet
const TIP = { top: .30, side: .42 };                                            // furthest the mouse can tip the middle card (radians)
const SEEN = 7;                                                                 // cards either side of the middle that can be on screen
const AT_ONCE = 3;                                                              // cards downloading at the same time
const EMBERS = 40;
const EMBER_COLORS = {
    1: "#c84a16", 2: "#d98a2b", 3: "#c9701f", 4: "#c9962e", 5: "#a8281a", 6: "#c41e14", 7: "#c7a25a", 8: "#3f7fd0", 9: "#d0431a",
    10: "#b0121a", 11: "#8a4a9e", 12: "#3fae2c", 13: "#b8401a", 14: "#d4500f", 15: "#c08a2a", 16: "#2f8f9c", 17: "#9c4a22"
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wait = ms => new Promise(done => setTimeout(done, ms));

/* ---------- shaders ---------- */
// uCard puts a point of the flat card on the screen. Anything behind the card is drawn where the line from
// the eye to it crosses the card, so the art always sits exactly in the frame.
const VERTEX = `
    attribute vec3 at; attribute vec2 uv; uniform mat4 uCard; uniform vec3 uEye; uniform float uFlat;
    varying vec3 vPos; varying vec2 vUv;
    void main() {
        vUv = uv;
        float z = at.z * uFlat;
        vPos = vec3(at.xy * (${EYE} - z) / ${EYE}, z);                          // seen from straight ahead this is the painted card
        float reach = uEye.z / (uEye.z - z);
        gl_Position = uCard * vec4(uEye.xy + (vPos.xy - uEye.xy) * reach, 0., 1.) / reach;
        gl_Position.z = -z * gl_Position.w;
    }`;
const HEAD = `
    precision highp float;
    uniform sampler2D uMap, uLight; uniform vec3 uEye, uColor; uniform vec2 uTilt; uniform float uShow;
    varying vec3 vPos; varying vec2 vUv;
    vec4 pick(vec2 p) { vec4 c = texture2D(uMap, p); if (c.a < .01) discard; return vec4(c.rgb / c.a, c.a); }
    void put(vec3 rgb, float a) { a *= uShow; gl_FragColor = vec4(clamp(rgb, 0., 1.) * a, a); }
    bool outside() {
        vec2 p = uEye.xy + (vPos.xy - uEye.xy) * uEye.z / (uEye.z - vPos.z);
        return p.x < ${WINDOW.l} || p.x > ${WINDOW.r} || p.y < ${WINDOW.b} || p.y > ${WINDOW.t};
    }
    vec3 rainbow(float t) { return .5 + .5 * cos(6.2832 * (t + vec3(0., .33, .67))); }
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }`;
const FRAGMENTS = {
    scene: `
        void main() {
            if (outside()) discard;
            vec3 c = texture2D(uMap, vUv).rgb;
            // foil: soft bands of colour that slide as the card tips
            float t = dot(vPos.xy, vec2(.55, .8)) + dot(uTilt, vec2(1.7, 1.3)) + noise(vPos.xy * 2.6 + uTilt * 1.5) * .9;
            float band = pow(.5 + .5 * sin(t * 5.5), 3.);
            c += rainbow(t * .8) * band * .5 * (.10 + dot(c, vec3(.3, .59, .11)) * .55) * clamp(length(uTilt) * 2.4, .12, 1.);
            put(c, 1.);
        }`,
    figure: `
        void main() {
            if (outside()) discard;
            vec4 c = pick(vUv);
            // from straight ahead nothing changes: this only adds the difference the tilt makes
            vec3 n = normalize(texture2D(uLight, vUv).rgb * 2. - 1.);
            vec2 tip = uTilt * 2.6;
            float turned = dot(n, normalize(vec3(-.25 - tip.x, .45 - tip.y, .85))) - dot(n, normalize(vec3(-.25, .45, .85)));
            put(c.rgb * (1. + clamp(turned * 1.1, -.12, .8) * .6), c.a);
        }`,
    // The frame, the orbs and the name plate: painted relief that catches the light, plus foil.
    frame: `
        uniform float uGold, uFoil; uniform vec2 uPixel;
        float lum(vec2 p) { return dot(texture2D(uMap, p).rgb, vec3(.35, .5, .15)); }
        void main() {
            vec4 c = pick(vUv);
            vec2 slope = vec2(lum(vUv + vec2(uPixel.x, 0.)) - lum(vUv - vec2(uPixel.x, 0.)), lum(vUv - vec2(0., uPixel.y)) - lum(vUv + vec2(0., uPixel.y)));
            float light = dot(c.rgb, vec3(.35, .5, .15)), metal = smoothstep(.04, .28, c.r - c.b);      // metal: the gold parts
            float glint = max(0., 1. - length(vPos.xy * vec2(.9, .55) - uTilt * 2.6 - vec2(-.15, .35)));
            vec2 tip = uTilt * 2.2 + vec2(-.25, .35);
            c.rgb += (metal * vec3(1., .82, .45) + .10) * max(0., dot(-slope, normalize(tip)) * 1.5) * (.35 + glint) * uFoil;
            c.rgb += c.rgb * glint * glint * (.22 + metal * .55) * uFoil;
            float t = dot(vPos.xy, vec2(.5, .75)) + dot(uTilt, vec2(2.1, 1.6)) + noise(vPos.xy * 3. + uTilt) * .7;
            float band = pow(.5 + .5 * sin(t * 6.), 2.), foil = uFoil * (.5 + .25 * uGold);
            vec3 shine = mix(rainbow(t * .9), vec3(1., .78, .32) * (.7 + .5 * band), uGold * .7);
            c.rgb += shine * band * foil * (.05 + light * .8) * clamp(.25 + length(uTilt) * 2.2, 0., 1.);
            // last month's number one: the blue in the frame turns to gold
            float ring = max(step(.507, abs(vPos.x)), step(.818, abs(vPos.y)));
            c.rgb = mix(c.rgb, vec3(1.25, .86, .30) * (.10 + light * 1.7), uGold * ring * .85);
            put(c.rgb, c.a);
        }`,
    // The card's thickness, seen past the front when it tips.
    edge: `
        void main() { put(uColor * (.55 + .45 * sin(vPos.y * 7. + vPos.x * 5.)), step(.5, texture2D(uMap, vUv).a)); }`,
    wings: `
        uniform float uTime;
        void main() { vec4 c = pick(vUv); put(c.rgb * (1.4 + .2 * sin(uTime * 2.4)), c.a); }`,
    // A soft shadow round each card, gold round the one in the middle.
    glow: `
        uniform float uGlow;
        void main() {
            vec2 q = abs(vPos.xy) - vec2(${CARD.w / 2 - .02}, ${CARD.h / 2 - .02});
            float away = length(max(q, 0.));
            float dark = .55 * exp(-away * 22.), gold = uGlow * .75 * exp(-away * 13.) * smoothstep(.26, .1, away);
            put(vec3(1., .80, .38) * gold / max(gold + dark, .001), min(1., gold + dark));
        }`
};
const EMBER_VERTEX = `
    attribute vec4 seed; uniform mat4 uCard; uniform vec3 uEye; uniform float uTime, uSize, uFlat; varying float vGlow; varying vec3 vPos;
    void main() {
        float life = fract(seed.w + uTime * (.03 + seed.x * .05));
        vPos = vec3(seed.x * 1.5 - .75 + sin(uTime * .5 + seed.y * 40.) * .05, mix(-.55, 1.1, life), (-.05 - seed.z * .6) * uFlat);
        vGlow = smoothstep(0., .15, life) * smoothstep(1., .6, life) * (.45 + .55 * sin(uTime * 3. + seed.y * 60.));
        float reach = uEye.z / (uEye.z - vPos.z);
        gl_Position = uCard * vec4(uEye.xy + (vPos.xy - uEye.xy) * reach, 0., 1.) / reach;
        gl_Position.z = 0.;
        gl_PointSize = uSize * (.5 + seed.y);
    }`;
const EMBER_FRAGMENT = `
    void main() {
        if (outside()) discard;
        float glow = pow(max(0., 1. - length(gl_PointCoord - .5) * 2.), 2.) * vGlow * uShow;
        gl_FragColor = vec4(mix(uColor, vec3(1.), .35) * glow, 0.);             // adds light, covers nothing
    }`;

/* ---------- small helpers ---------- */
const loadImage = src => new Promise((done, fail) => {
    const img = new Image();
    img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => done(img));
    img.onerror = () => fail(new Error("Could not load " + src));
    img.src = src;
});
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

// ======================================================
// createCards3d(root, view)
//   root            where the mouse and fingers are followed
//   view.box()      the element the canvas goes into, and view.size() how big it is there: { w, h }
//   view.list()     the cards on screen now: { id, el, x, y, w, turn, away, offset, show, pos, gold, wings }
//                   el is the page's own card, which gets .is-3d (and hides) once it is drawn here. x, y is the middle
//                   and w the width, in the canvas's own pixels; turn is in radians; away is the distance from the middle
//                   of the hand in cards, offset the same with its side, pos where the hand is; gold and wings are for last month's number one
//   view.player     id => that player's stats, or undefined while they are still loading
//   view.stacked    the cards overlap, so each gets a shadow (gold in the middle) and all of them tip with the middle one
//   view.resting    () => true while something covers the cards
//   view.onTip      (el, side, top) how far a card is tipped this frame, for anything the page lays over it
// Returns null when the browser can't do it.
// ======================================================
export function createCards3d(root, { box = () => root, size, list, player, stacked = false, resting = () => false, onTip = null }) {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl) return null;
    canvas.className = "cards-3d";
    canvas.setAttribute("aria-hidden", "true");

    function program(vertex, fragment) {
        const p = gl.createProgram();
        [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, HEAD + fragment]].forEach(([type, source]) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s);
        });
        ["at", "uv", "seed"].forEach((name, i) => gl.bindAttribLocation(p, i, name));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("3D cards: " + gl.getProgramInfoLog(p));
        const u = {};
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
        gl.useProgram(p);
        gl.uniform1i(u.uMap, 0); if (u.uLight) gl.uniform1i(u.uLight, 1);
        return { p, u };
    }
    let programs;
    try {
        programs = Object.fromEntries(Object.entries(FRAGMENTS).map(([name, source]) => [name, program(VERTEX, source)]));
        programs.embers = program(EMBER_VERTEX, "varying float vGlow;" + EMBER_FRAGMENT);
    } catch (error) { console.warn(error); return null; }

    function texture(image) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(side => gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE));
        const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
        if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        return t;
    }

    // Every shape is a grid of points: flat ones have four, the bent sheets take their depth from the depth picture.
    function indexes(nx, ny, step) {
        const list = [], xs = [], ys = [];
        for (let i = 0; i < nx - 1; i += step) xs.push(i); xs.push(nx - 1);
        for (let j = 0; j < ny - 1; j += step) ys.push(j); ys.push(ny - 1);
        for (let j = 1; j < ys.length; j++) for (let i = 1; i < xs.length; i++) {
            const a = ys[j - 1] * nx + xs[i - 1], b = ys[j - 1] * nx + xs[i], c = ys[j] * nx + xs[i - 1], d = ys[j] * nx + xs[i];
            list.push(a, c, b, b, c, d);
        }
        const buffer = gl.createBuffer();
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(list), gl.STATIC_DRAW);
        return { buffer, count: list.length };
    }
    const FLAT = indexes(2, 2, 1), FINE = indexes(GRID_X, GRID_Y, 1), COARSE = indexes(GRID_X, GRID_Y, 3);      // COARSE: for the cards mostly covered by others
    function sheet(r, nx = 2, ny = 2, depth = () => 0) {
        const data = [];
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const u = i / (nx - 1), v = j / (ny - 1);
            data.push(r.l + (r.r - r.l) * u, r.t + (r.b - r.t) * v, depth(i, j), u, v);
        }
        const vao = gl.createVertexArray(), buffer = gl.createBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
        gl.bindVertexArray(null);
        return vao;
    }
    const face = { l: -CARD.w / 2, r: CARD.w / 2, t: CARD.h / 2, b: -CARD.h / 2 };
    const shapes = { face: sheet(face), edge: sheet(face, 2, 2, () => -THICK), wings: sheet(WINGS, 2, 2, () => -THICK - .006), glow: sheet(GLOW) };
    const embers = gl.createVertexArray();
    gl.bindVertexArray(embers);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(EMBERS * 4).map(() => Math.random()), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);

    /* ---------- the pictures ---------- */
    const still = reduceMotion();
    const states = new Map();                                                   // id -> what is loaded for that card
    const stateOf = id => states.get(id) || states.set(id, { id, art: null, loading: false, show: 0, live: 0, look: { x: 0, y: 0 }, phase: id * 1.7 }).get(id);
    let frameImage = null, wings = null, gone = false;

    // The front: the frame (or the whole flat picture), the name and the ratings.
    function paintFront(card) {
        const w = stacked ? 554 : 720, h = Math.round(w * CARD.h / CARD.w), s = w / 1107, c = document.createElement("canvas");
        c.width = w; c.height = h;
        const g = c.getContext("2d");
        g.drawImage(card.flat || frameImage, 0, 0, w, h);
        if (!card.flat) {
            // places and sizes from the card template's own notes
            const text = (words, x, capTop, capH, maxW) => {
                let size = capH / .72;
                g.font = `400 ${size}px ${FONT}`;
                size *= Math.min(1, maxW / g.measureText(words).width);
                g.font = `400 ${size}px ${FONT}`; g.textAlign = "center"; g.fillStyle = "#fff";
                g.shadowColor = "rgba(0,0,0,.65)"; g.shadowOffsetX = 2 * s; g.shadowOffsetY = 3 * s; g.shadowBlur = 3 * s;
                g.fillText(words, x, capTop + capH / 2 + size * .36);
            };
            g.save(); g.scale(s, s); g.translate(-147, -109);
            text(getPlayerName(card.id).replace("\u017d", "Z"), 696, 1611, 90, 700);
            [["HARDPOINT", 394.5, 1333], ["S&D", 997.5, 1333], ["OVERLOAD", 696, 1467]].forEach(([words, x, top]) => text(words, x, top + 22, 26, 196));
            g.restore();
        }
        const p = player(card.id);
        if (p) paintCardNumbers(g, w, h, p);
        return texture(c);
    }

    // The wings with their blue glow (the same two as the flat card's, sharedLook.css).
    function paintWings(image) {
        const c = document.createElement("canvas"), s = .7;                     // 1 unit = 700 pixels here
        c.width = Math.round((WINGS.r - WINGS.l) * 1000 * s); c.height = Math.round((WINGS.t - WINGS.b) * 1000 * s);
        const g = c.getContext("2d"), edge = .14 * 1000 * s;
        [["rgba(40, 120, 255, .8)", 60], ["rgba(90, 170, 255, .95)", 17], ["transparent", 0]].forEach(([color, blur]) => {
            g.shadowColor = color; g.shadowBlur = blur;
            g.drawImage(image, edge, edge, c.width - 2 * edge, c.height - 2 * edge);
        });
        return texture(c);
    }

    async function load(card) {
        card.loading = true;
        const src = DIR + card.id;
        const pictures = await Promise.all([src + "_scene.webp", src + "_figure.webp", src + "_depth.png", src + "_light.webp"].map(loadImage)).catch(() => null);
        if (!pictures) card.flat = await loadImage(cardAssets.thumb(card.id)).catch(() => null);
        if (gone || (!pictures && !card.flat)) return;
        const art = {};
        if (pictures) {
            const [scene, figure, depthPicture, light] = pictures;
            const c = document.createElement("canvas"); c.width = GRID_X * 2; c.height = GRID_Y;
            const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(depthPicture, 0, 0, c.width, c.height);
            const depth = g.getImageData(0, 0, c.width, c.height).data;
            const far = (offset, range) => (i, j) => -depth[(j * GRID_X * 2 + i + offset) * 4] / 255 * range;
            art.scene = texture(scene); art.figure = texture(figure); art.light = texture(light);
            art.sceneSheet = sheet(SCENE, GRID_X, GRID_Y, far(GRID_X, SCENE_DEPTH));
            art.figureSheet = sheet(FIGURE, GRID_X, GRID_Y, far(0, FIGURE_DEPTH));
        }
        art.front = paintFront(card);
        card.art = art;
        wake();
    }
    // Nearest to the middle first, a few at a time.
    function loadNext(places) {
        if (!frameImage) return;
        let room = AT_ONCE - [...states.values()].filter(card => card.loading && !card.art && !card.failed).length;
        places.forEach(({ card }) => {
            if (room > 0 && !card.loading) { room--; load(card).then(() => { if (!card.art) card.failed = true; }); }
        });
    }

    /* ---------- drawing ---------- */
    let W = 0, H = 0, ratio = 1, quality = 1, slow = 0;
    function resize() {
        const { w, h } = size();
        // phones show the page shrunk, so there is no point drawing more pixels than the screen has
        const shrink = innerWidth > screen.width * 1.2 ? screen.width / innerWidth : 1;
        const pr = clamp((window.devicePixelRatio || 1) * shrink, 1, 2) * quality;
        if (w === W && h === H && pr === ratio) return;
        W = w; H = h; ratio = pr;
        canvas.style.width = W + "px"; canvas.style.height = H + "px";
        canvas.width = Math.round(W * pr); canvas.height = Math.round(H * pr);
    }

    const mouse = { x: 0, y: 0, on: false };
    let time = 0, swing = 0, before = null;

    function drawCard(card, at, order) {
        const near = smooth(1 - at.away), look = card.look, live = smooth(card.live), sway = still ? 0 : live, share = (.25 + .75 * near) * live;
        // how the card is tipped: the mouse or finger, the swing of the hand, and a slow drift so it is never dead
        const side = share * (look.x * TIP.side + Math.sin(time * .7 + card.phase) * .11 * sway) + swing;
        const top = share * (-look.y * TIP.top + Math.cos(time * .55 + card.phase) * .06 * sway);
        const cx = Math.cos(top), sx = Math.sin(top), cy = Math.cos(side), sy = Math.sin(side), cz = Math.cos(at.turn), sz = Math.sin(at.turn);
        // tip it (side, then top), stand back by EYE, turn it to its place in the fan, and put it on the screen
        const px = at.w / CARD.w, kx = 2 / W, ky = 2 / H, ox = at.x * kx - 1, oy = 1 - at.y * ky;
        const column = (x, y, z) => {                                           // where the card's own x or y axis goes
            const X = (x * cz + y * sz) * px * kx * EYE, Y = (y * cz - x * sz) * px * ky * EYE, w = -z;
            return [X + ox * w, Y + oy * w, 0, w];
        };
        const matrix = [...column(cy, sx * sy, -cx * sy), ...column(0, cx, sx), 0, 0, 0, 0, ox * EYE, oy * EYE, 0, EYE];
        // where you are, seen from the card. Cards out to the side are seen a little from the side
        const lean = clamp(at.offset, -4, 4) * .10;
        const eye = [-cx * sy * EYE - lean, sx * EYE, cx * cy * EYE], far = Math.hypot(...eye);
        const tilt = [eye[0] / far, eye[1] / far], flat = Math.min(1, STEEP * eye[2] / Math.max(.001, Math.hypot(eye[0], eye[1])));
        const gold = at.gold, show = card.show * at.show, art = card.art;

        const layer = (name, shape, map, index, set = {}) => {
            const { p, u } = programs[name];
            gl.useProgram(p);
            gl.uniformMatrix4fv(u.uCard, false, matrix);
            gl.uniform3fv(u.uEye, eye); gl.uniform2fv(u.uTilt, tilt); gl.uniform1f(u.uFlat, flat); gl.uniform1f(u.uShow, show);
            Object.entries(set).forEach(([key, v]) => v.length === 3 ? gl.uniform3fv(u[key], v) : v.length === 2 ? gl.uniform2fv(u[key], v) : gl.uniform1f(u[key], v));
            if (map) gl.bindTexture(gl.TEXTURE_2D, map);
            gl.bindVertexArray(shape);
            if (!index) return gl.drawArrays(gl.POINTS, 0, EMBERS);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index.buffer);
            gl.drawElements(gl.TRIANGLES, index.count, gl.UNSIGNED_SHORT, 0);
        };
        const grid = at.away < 1.6 ? FINE : COARSE;
        if (onTip) onTip(at.el, side, top);
        gl.disable(gl.DEPTH_TEST);
        if (stacked) layer("glow", shapes.glow, null, FLAT, { uGlow: near });
        if (at.wings && wings) layer("wings", shapes.wings, wings, FLAT, { uTime: time });
        layer("edge", shapes.edge, art.front, FLAT, { uColor: rgb(gold ? "#e0a93a" : "#7d5f2a") });
        if (art.scene) {
            // each sheet gets its own slice of the depth range, in front of everything drawn so far
            const slice = k => gl.depthRange(1 - (order * 2 + k + 1) / (SEEN * 4 + 2), 1 - (order * 2 + k) / (SEEN * 4 + 2));
            gl.enable(gl.DEPTH_TEST);
            slice(0);
            layer("scene", art.sceneSheet, art.scene, grid);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, art.light); gl.activeTexture(gl.TEXTURE0);
            slice(1);
            layer("figure", art.figureSheet, art.figure, grid);
            gl.disable(gl.DEPTH_TEST);
            if (near > .02 && !still) layer("embers", embers, null, null, { uTime: time, uSize: at.w * ratio * .055, uColor: rgb(EMBER_COLORS[card.id] || "#f2c14e").map(c => c * near) });
        }
        layer("frame", shapes.face, art.front, FLAT, { uGold: gold && art.scene ? 1 : 0, uFoil: art.scene ? 1 : 0, uPixel: [1 / 554, 1 / 862] });
    }

    function draw(dt) {
        resize();
        const places = list().filter(at => at.away < SEEN).map(at => ({ card: stateOf(at.id), at })).sort((a, b) => a.at.away - b.at.away);
        if (!places.length || !W) return;
        loadNext(places);
        time += dt;
        const middle = places[0].at, ease = rate => dt ? 1 - Math.exp(-dt * rate) : 0;
        // the hand's speed tips every card into the turn
        const turned = before === null || !dt ? 0 : (middle.pos - before) / dt;
        before = middle.pos;
        swing += (clamp(turned * .05, -.34, .34) - swing) * ease(9);
        const near = mouse.on && mouse.x > 0 && mouse.x < W && mouse.y > 0 && mouse.y < H;

        let ready = true;
        places.forEach(({ card, at }) => {
            const from = stacked ? middle : at, look = card.look;
            look.x += ((near ? clamp((mouse.x - from.x) / (from.w * 1.6), -1, 1) : 0) - look.x) * ease(7);
            look.y += ((near ? clamp((from.y - mouse.y) / (from.w * 1.1), -1, 1) : 0) - look.y) * ease(7);
            // In a stack a card is drawn here only once every card in front of it is, or it would cover them.
            ready = (ready || !stacked) && !!card.art;
            card.show = ready ? Math.min(1, card.show + (still ? 1 : dt * 4)) : 0;
            card.live = card.show === 1 ? Math.min(1, card.live + (still ? 1 : dt * 1.6)) : 0;     // starts flat, so nothing jumps
            at.el.classList.toggle("is-3d", card.show === 1);
        });
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        places.reverse().forEach(({ card, at }, order) => { if (card.show) drawCard(card, at, order); });
    }

    /* ---------- the clock: only runs while the hand can be seen ---------- */
    let frame = 0, last = 0, onScreen = true, held = false;
    const visible = () => onScreen && !!root.offsetParent && !!box();
    const covered = () => resting() || document.documentElement.classList.contains("dn-open");      // dn-open: the Duo network is up
    function tick(now) {
        frame = 0;
        if (gone || held || !visible()) return;
        const gap = now - last;
        last = now;
        if (!covered()) {
            draw(clamp(gap / 1000, 0, .05));
            // a graphics card that can't keep up gets fewer pixels to draw
            slow = clamp(slow + (gap > 34 && gap < 400 ? 1 : -1), 0, 45);
            if (slow === 45 && quality > .5) { quality *= .75; slow = 0; }
        }
        frame = requestAnimationFrame(tick);
    }
    function wake() {
        if (!gone && box() && canvas.parentNode !== box()) box().append(canvas);           // the page may have been rebuilt round it
        if (!frame && !gone && !held && frameImage && visible()) { last = performance.now(); frame = requestAnimationFrame(tick); }
    }

    const seen = "IntersectionObserver" in window && new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; wake(); });
    if (seen) seen.observe(canvas);
    const follow = e => {
        const r = canvas.getBoundingClientRect();
        mouse.x = (e.clientX - r.left) * W / (r.width || 1); mouse.y = (e.clientY - r.top) * H / (r.height || 1);
        mouse.on = true;
    };
    const leave = () => { mouse.on = false; };
    root.addEventListener("pointermove", follow);
    root.addEventListener("pointerdown", follow);
    root.addEventListener("pointerleave", leave);
    ["pointerup", "pointercancel"].forEach(type => root.addEventListener(type, e => { if (e.pointerType !== "mouse") leave(); }));

    // The graphics card took its memory back (it can happen on a phone): show the flat cards again.
    canvas.addEventListener("webglcontextlost", () => {
        gone = true;
        cancelAnimationFrame(frame);
        if (seen) seen.disconnect();
        canvas.remove();
        root.querySelectorAll(".is-3d").forEach(el => { el.classList.remove("is-3d"); if (onTip) onTip(el, 0, 0); });
    });

    wake();
    Promise.all([loadImage(DIR + "frame.webp"), loadImage(cardAssets.cardWings).catch(() => null), Promise.race([document.fonts.load(`40px ${FONT}`), wait(3000)])]).then(([frameImg, wingsImg]) => {
        if (gone) return;
        frameImage = frameImg;
        wings = wingsImg && paintWings(wingsImg);
        wake();
    }).catch(error => console.warn(error));

    return {
        wake,
        // the ratings changed: write them again
        repaint: () => states.forEach(card => { if (card.art) { gl.deleteTexture(card.art.front); card.art.front = paintFront(card); } }),
        // for tests: move the clock by hand
        hold: () => { held = true; cancelAnimationFrame(frame); frame = 0; },
        advance: (s, step = 1 / 30) => { for (; s > 0; s -= step) draw(step); },
        point: (x, y) => { mouse.x = x; mouse.y = y; mouse.on = true; },
        drawn: () => [...states.values()].filter(card => card.show === 1).map(card => card.id)
    };
}
