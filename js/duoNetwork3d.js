/* ======================================================
   DUO NETWORK: THE 3D DRAWING  (three.js)
   A globe of polished metal: every player is a black sphere in a bright rim, every
   duo a tube between two of them.
   js/duoNetwork.js owns the data, the buttons and the side panel, and tells
   this file what to show through S.edges and S.nodes.

   createGlobe3D(stage, S, on) returns { sync, open, close, reset } or null (no WebGL).
     stage : the .duo-stage box; the canvas fills it
     S     : duoNetwork.js's state
     on    : { pickNode(id), pickEdge("a-b"), hoverEdge("a-b" or null, x, y) }

   How the metal look is made: the tubes and spheres are given a shiny metal
   surface, and the scene is wrapped in an invisible softly lit room. The
   highlights you see running along the metal are that room being reflected.
   The spheres, their rims and the small tubes the lines join through reflect a photo
   studio of their own instead: js/duoStudio.js.

   How the ice works: nothing on the globe just appears. A line that arrives grows out of
   its two players as ice; a new colour first turns the line to black glass, then creeps
   along it with a ragged, frosted edge (the "front"), throwing up small crystals. After a
   moment the ice melts to polished metal. Only the line between two picked players stays
   frozen. The spheres themselves are always black. js/duoIce.js holds the graphics-card
   code that draws it.

   Where the lines run is worked out once in js/duoPaths.js, so that no two of them
   pass through each other.

   Turning: the globe's angle is kept as a quaternion (one rotation that can
   point any way), not as left/right and up/down angles. That is what lets it
   turn about all three axes with no pole to get stuck on.
====================================================== */
import * as T from "../vendor/three-duo.min.js";
import { COLOURS, INK, RIM, band, whole } from "./duoNetwork.js";
import { layOutPaths, spreadExits } from "./duoPaths.js";
import { iceTube } from "./duoIce.js";
import { RODS, blackBall, finish, studioLight, tubeShape, TUBE } from "./duoStudio.js";

const FIELD_OF_VIEW = 36;
const GLOBE_FILL = 0.72;           // the globe's radius as a share of half the stage's shorter side (the rest is room for names)
const ZOOM_MIN = 0.55, ZOOM_MAX = 2.6;
const AUTO_SPIN = 0.17;            // radians a second, until you touch it

/* ---------- timings, in seconds ---------- */
const LINE_GROW = 1.05;            // a line growing out of its players
const LINE_SHRINK = 0.45;          // ...and drawing back into them
const WAVE = 0.55;                 // how long a change takes to ripple across the globe
const DARKEN = 0.22;               // a line turning to black glass before a new colour...
const SPREAD = 1.15;               // ...freezes along it
const HOLD = 0.35, MELT = 2.6;     // how long the ice then stays, and how fast it melts (bigger is faster)
const DUO_WAIT = 0.25;             // two players picked: the line darkens...
const DUO_SPREAD = 1.5;            // ...then the ice runs along it until it meets in the middle
const DUO_MEET = DUO_WAIT + DUO_SPREAD;
const CRYSTALS = 230, SPARKS = 90;
const REST = 0.62, STAR_WAIT = 0.45;     // the highlights view: how much darker all the other lines are, and how long the highlights hold back
const FROST = 900;                 // short-lived crystals, shared by all the other lines

const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const easeInOut = x => x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2;
const unease = y => y < 0.5 ? Math.sqrt(y / 2) : 1 - Math.sqrt((1 - y) / 2);      // easeInOut read backwards
const easeOut = x => 1 - (1 - x) ** 3;
const springOut = x => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;      // goes a touch too far, then settles

export function createGlobe3D(stage, S, on) {
    let renderer;
    try { renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); }
    catch (_) { return null; }
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.outputColorSpace = T.SRGBColorSpace;
    const canvas = renderer.domElement;
    canvas.className = "duo-gl";
    const labels = document.createElement("div");
    labels.className = "duo-labels";
    stage.prepend(canvas, labels);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 40);
    const world = new T.Group();                    // everything that turns with the globe
    scene.add(world);
    // the softly lit room the metal reflects, plus a warm lamp in front and a cool one behind for the highlights
    scene.environment = new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(), 0.04).texture;
    const key = new T.DirectionalLight(0xfff1d6, 2.2); key.position.set(2.5, 3, 4); scene.add(key);
    const rim = new T.DirectionalLight(0xbfd0ff, 0.8); rim.position.set(-3, -2, -3); scene.add(rim);
    const studio = studioLight(T, renderer);       // what the spheres, rims and connection tubes reflect
    const turned = { value: new T.Matrix3() }, turnedBy = new T.Matrix4();       // the globe's turn, for the reflections in the spheres
    const HOME = world.quaternion.clone().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.32);
    world.quaternion.copy(HOME);

    const clock = { value: 0 };                     // seconds, shared by everything that shimmers
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // the same "random" picture every time

    const glowTexture = (() => {
        const c = document.createElement("canvas"); c.width = c.height = 128;
        const g = c.getContext("2d"), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.22, "rgba(255,255,255,.55)"); grad.addColorStop(0.55, "rgba(255,255,255,.12)"); grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
        return new T.CanvasTexture(c);
    })();
    const glowMaterial = (colour, opacity) => new T.SpriteMaterial({ map: glowTexture, color: colour, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity });
    const additive = (colour, opacity) => new T.MeshBasicMaterial({ color: colour, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false });

    /* ---------- scenery: a little dust in the rims' colour, drifting round the globe ---------- */
    const dust = new T.InstancedMesh(new T.SphereGeometry(1, 6, 4), additive(RIM, 0.7), 200), o = new T.Object3D();
    for (let i = 0; i < 200; i++) {
        const r = 1.45 + rnd() * 2.4, y = rnd() * 2 - 1, a = rnd() * Math.PI * 2, q = Math.sqrt(1 - y * y);
        o.position.set(r * q * Math.cos(a), r * y, r * q * Math.sin(a)); o.scale.setScalar(0.003 + rnd() * 0.006); o.updateMatrix();
        dust.setMatrixAt(i, o.matrix);
    }
    world.add(dust);

    /* ---------- players ---------- */
    // Each player is a glossy black sphere sitting in a metal rim. The rim always faces you.
    const ball = new T.SphereGeometry(1, 40, 28), hitBall = new T.SphereGeometry(1, 10, 8), hoop = new T.TorusGeometry(1.08, 0.12, 20, 72);
    const unseen = new T.MeshBasicMaterial({ visible: false });
    const rimMetal = () => finish(new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.24, envMap: studio }),
        { name: "rim", grain: "vec2(atan(vOwn.z, length(vOwn.xy) - 1.08) * 6., atan(vOwn.y, vOwn.x) * 5.)" });
    const nodes = {};
    S.ids.forEach(id => {
        const p = new T.Vector3(...S.pos[id]);
        const core = new T.Mesh(ball, new T.MeshPhysicalMaterial({ color: 0x17161a, metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, envMap: studio })); core.position.copy(p);
        const chrome = blackBall(T, core.material, turned); chrome.uOdd.value = id * 7.3;
        const ring = new T.Mesh(hoop, rimMetal()); ring.position.copy(p);
        const glow = new T.Sprite(glowMaterial(0xffffff, 0)); glow.position.copy(p);
        const hit = new T.Mesh(hitBall, unseen); hit.position.copy(p); hit.scale.setScalar(0.13); hit.userData.id = id;
        world.add(core, ring, glow, hit);
        const label = document.createElement("span");
        label.textContent = S.names[id]; label.dataset.id = id;
        label.setAttribute("role", "button"); label.tabIndex = 0;
        label.setAttribute("aria-label", `Select ${S.names[id]}`);
        labels.appendChild(label);
        nodes[id] = { id, p, core, chrome, ring, glow, hit, label, rimTo: new T.Color(0xffffff), glowTo: new T.Color(0xffffff), played: -1,
            w: 0, h: 0, r: 0.05, toR: 0.05, fade: 1, toFade: 1, lift: 0, toLift: 0, pulse: 0, depth: 0, sx: 0, sy: 0 };
    });

    /* ---------- duos ---------- */
    // Lines are only built for duos that are actually shown, and kept for next time. Each is built once: its
    // thickness, colour and how much of it is showing are numbers the graphics card reads, so changing them is free.
    const paths = layOutPaths(S.ids, S.pos), exits = spreadExits(S.ids, S.pos, paths);
    class Path extends T.QuadraticBezierCurve3 {     // the drawing library's curve, bent by two points instead of one
        constructor(q) { super(); this.q = q; }
        getPoint(t, out = new T.Vector3()) {
            const [a, b, c, d] = this.q, u = 1 - t, i = u * u * u, j = 3 * u * u * t, k = 3 * u * t * t, l = t * t * t;
            return out.set(a[0] * i + b[0] * j + c[0] * k + d[0] * l, a[1] * i + b[1] * j + c[1] * k + d[1] * l, a[2] * i + b[2] * j + c[2] * k + d[2] * l);
        }
    }
    const edges = {};
    function makeEdge(k) {
        const [a, b] = k.split("-").map(Number), curve = new Path(paths[k]), len = curve.getLength();
        const ice = iceTube(T, clock, len, rnd() * 50);
        const core = new T.Mesh(new T.TubeGeometry(curve, 64, 0.01, 12, false), ice.material); core.renderOrder = 2;
        const halo = new T.Mesh(new T.TubeGeometry(curve, 24, 0.034, 6, false), unseen);      // never drawn: a fatter copy that makes the line easier to click
        core.visible = halo.visible = false; halo.userData.k = k;
        world.add(core, halo);
        // grow: how much of the line is out of its players. front: how far the new colour has got. Both run 0 to 1.
        return edges[k] = { k, a, b, curve, len, core, halo, joins: [join(k, a, 0), join(k, b, 1)], u: ice.uniforms, r: 0, toR: 0.01, level: 1, toLevel: 1,
            grow: 0, toGrow: 0, growAt: 0, growFrom: 0, front: 1, frontAt: 0, frontFor: SPREAD, frontFrom: 0, ice: 0, toIce: 0, paint: "", drain: 0, iceEnd: 0, glint: 0, toGlint: 0 };
    }

    // Where a line leaves a sphere it passes through a small metal tube, standing straight up from the surface.
    const PAIRS = S.ids.length * (S.ids.length - 1), upright = new T.Vector3(0, 1, 0);
    const tubes = new T.InstancedMesh(tubeShape(T), finish(new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.25, envMap: studio }),
        { name: "tube", grain: "vec2(vOwn.y * 13., atan(vOwn.z, vOwn.x) * 1.5)", instanced: true, dark: "mix(.3, 1., smoothstep(0., .5, vOwn.y))" }), PAIRS);
    tubes.frustumCulled = false; tubes.count = 0; world.add(tubes);
    const steel = new T.Color(0x9c948a), shade = new T.Color();
    function join(k, id, end) {
        const out = new T.Vector3(...exits[k][end]);
        return { id, end, out, way: world.quaternion.clone().setFromUnitVectors(upright, out), room: 1, toRoom: 1 };
    }
    // How thick a line may be where it enters a sphere, as a share of the sphere's size, so that no two tubes touch.
    // Two neighbours share the gap between them equally, except that a picked duo's own line takes most of it.
    function shareRoom() {
        const at = Object.fromEntries(S.ids.map(id => [id, []]));
        Object.values(edges).forEach(g => { if (g.toGrow) g.joins.forEach(j => at[j.id].push({ j, pull: S.edges[g.k] && S.edges[g.k].state === "duo" ? 5 : 1 })); });
        Object.values(at).forEach(all => all.forEach(m => {
            m.j.toRoom = 1;
            all.forEach(o => { if (o !== m) m.j.toRoom = Math.min(m.j.toRoom, 0.94 * m.j.out.distanceTo(o.j.out) * m.pull / (m.pull + o.pull) / TUBE); });
        }));
    }
    // a line's thickness at a point along it: the same sum as in js/duoIce.js
    const slim = x => { const k = clamp01((x - 0.07) / 0.27); return k * k * (3 - 2 * k); };
    const thickAt = (g, s) => { const t = g.u.uTips.value, a = slim(s * g.len), b = slim((1 - s) * g.len); return Math.min(t.x + (g.r - t.x) * a, t.y + (g.r - t.y) * b); };
    function drawTubes(glide) {
        let n = 0;
        S.ids.forEach(id => { nodes[id].chrome.uCount.value = 0; });
        Object.values(edges).forEach(g => {
            const there = clamp01(g.grow * 6) * g.level;
            if (!g.core.visible) return;
            shade.copy(g.u.uOld.value).lerp(g.u.uNew.value, g.front);
            g.joins.forEach(j => {
                const node = nodes[j.id], c = node.chrome;
                j.room += (j.toRoom - j.room) * glide;
                const r = Math.min(g.r, j.room * node.r), wide = r * (0.55 + 0.45 * there);
                if (j.end) g.u.uTips.value.y = r; else g.u.uTips.value.x = r;
                if (there < 0.02) return;
                o.position.copy(node.p).addScaledVector(j.out, node.r * 0.985); o.quaternion.copy(j.way); o.scale.setScalar(wide); o.updateMatrix(); tubes.setMatrixAt(n, o.matrix);
                tone.copy(steel).multiplyScalar(g.toLevel < 1 ? 0.25 : g.toGlint ? 1 : 0.42); tubes.setColorAt(n++, tone);
                if (c.uCount.value < RODS) { const i = c.uCount.value++; c.uRods.value[i].set(j.out.x, j.out.y, j.out.z, r * 1.15 / node.r); c.uTints.value[i].copy(shade).multiplyScalar(there); }
            });
        });
        tubes.count = n; tubes.instanceMatrix.needsUpdate = true; if (tubes.instanceColor) tubes.instanceColor.needsUpdate = true;
    }

    /* ---------- the ice on a picked duo: crystals along the line, sparks off the moving fronts, a flash where they meet ---------- */
    const crystals = new T.InstancedMesh(new T.OctahedronGeometry(1, 0), new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.5 }), CRYSTALS);
    const sparks = new T.InstancedMesh(new T.OctahedronGeometry(1, 0), additive(0xffffff, 0.9), SPARKS);
    const flash = new T.Sprite(glowMaterial(0xffffff, 0));
    crystals.frustumCulled = sparks.frustumCulled = false; crystals.visible = sparks.visible = false;
    world.add(crystals, sparks, flash);
    const duo = { edge: null, at: 0, out: 0, growing: false, seeds: [], motes: [] };       // out: when it began to melt (0: it has not)

    function plantCrystals(g, colour) {
        const tan = new T.Vector3(), nor = new T.Vector3(), bi = new T.Vector3(), up = new T.Vector3(0, 1, 0), tint = new T.Color();
        const deep = new T.Color(COLOURS[colour]), pale = new T.Color(INK[colour]), white = new T.Color(0xffffff);
        const across = s => {                                              // a random direction straight out of the line at s
            g.curve.getTangentAt(s, tan);
            nor.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(tan).normalize();
            return nor;
        };
        duo.seeds = Array.from({ length: CRYSTALS }, (_, i) => {
            // thickest by the two players, thinning towards the middle, with a knot of long ones where the fronts meet
            const knot = i < 34, side = rnd() < 0.5 ? 0 : 1, near = 0.045 + 0.455 * rnd() ** 1.7;
            const s = knot ? 0.5 + (rnd() - 0.5) * 0.05 : side ? 1 - near : near;
            const p = g.curve.getPointAt(s), n = across(s).clone(), lean = knot ? (rnd() - 0.5) * 1.6 : (side ? -1 : 1) * (0.9 + rnd() * 1.6);      // swept along the way the ice ran
            bi.copy(n).addScaledVector(tan, lean).normalize();
            const q = world.quaternion.clone().setFromUnitVectors(up, bi), long = knot ? 0.012 + 0.036 * rnd() ** 2 : 0.006 + 0.022 * rnd() ** 3;
            tint.copy(deep).lerp(pale, 0.55 * rnd() ** 2).lerp(white, 0.3 * rnd() ** 4);
            crystals.setColorAt(i, tint);
            return { s, p, n, dir: bi.clone(), q, long, wide: long * (0.12 + 0.08 * rnd()), at: knot ? 1 : Math.min(s, 1 - s) * 2 };
        });
        crystals.instanceColor.needsUpdate = true;
        duo.motes = Array.from({ length: SPARKS }, (_, i) => {
            const burst = i < 40, along = rnd(), s = burst ? 0.5 : (i % 2 ? 1 - along / 2 : along / 2);
            const v = across(s).clone().multiplyScalar(burst ? 0.12 + rnd() * 0.34 : 0.03 + rnd() * 0.07);
            if (burst) v.addScaledVector(tan, (rnd() - 0.5) * 0.3);
            return { p: g.curve.getPointAt(s), v, born: burst ? 1 : along, life: burst ? 0.7 + rnd() * 1.1 : 0.5 + rnd() * 0.9, size: 0.0025 + rnd() * 0.0045, spin: rnd() * 6 };
        });
        flash.position.copy(g.curve.getPointAt(0.5)); flash.material.color.copy(pale);
        sparks.material.color.copy(pale).lerp(white, 0.4);
    }
    // t is the time since the second player was picked
    function drawCrystals(now) {
        const g = duo.edge;
        if (!g) return;
        const t = now - duo.at, melt = duo.out ? clamp01((now - duo.out) / 0.55) : 0, front = duoFront(t);
        crystals.visible = t > DUO_WAIT && melt < 1;
        if (melt >= 1) { duo.edge = null; sparks.visible = false; flash.material.opacity = 0; return; }
        if (duo.growing || melt) {
            duo.seeds.forEach((c, i) => {
                c.r = thickAt(g, c.s);
                // each one shoots up as the front passes it, and melts from the middle outwards
                const grown = springOut(clamp01((front - c.at * 0.97) * DUO_SPREAD / 0.42)), gone = clamp01(melt * 1.7 - (1 - c.at) * 0.7), k = Math.max(0.0001, (front > c.at * 0.97 ? grown : 0) * (1 - gone));
                o.position.copy(c.p).addScaledVector(c.n, c.r * 0.75).addScaledVector(c.dir, c.long * k * 0.62);
                o.quaternion.copy(c.q); o.scale.set(c.wide * k, c.long * k, c.wide * k); o.updateMatrix();
                crystals.setMatrixAt(i, o.matrix);
            });
            crystals.instanceMatrix.needsUpdate = true;
            duo.growing = t < DUO_MEET + 0.6;
        }
        sparks.visible = t < DUO_MEET + 2 && !melt;
        if (sparks.visible) {
            duo.motes.forEach((m, i) => {
                const age = t - (DUO_WAIT + DUO_SPREAD * frontTime(m.born)), x = age / m.life, k = x > 0 && x < 1 ? Math.sin(Math.PI * Math.min(1, x * 3 + 0.05) / 2) * (1 - x) : 0;
                o.position.copy(m.p).addScaledVector(m.v, easeOut(clamp01(x)) * m.life); o.position.y -= 0.03 * x * x;
                o.rotation.set(m.spin + age * 2, m.spin * 2, age * 3); o.scale.setScalar(Math.max(0.00001, m.size * k)); o.updateMatrix();
                sparks.setMatrixAt(i, o.matrix);
            });
            sparks.instanceMatrix.needsUpdate = true;
        }
        const f = t - DUO_MEET + 0.06;
        flash.material.opacity = melt ? 0 : f < 0 ? 0 : f < 0.1 ? f / 0.1 * 0.85 : 0.14 + 0.71 * Math.exp(-(f - 0.1) * 3.2);
        flash.scale.setScalar(f < 0 ? 0.01 : 0.16 + 0.34 * easeOut(clamp01(f / 0.5)));
    }
    // The other lines get smaller, short-lived crystals: they shoot up as the front goes by and melt soon after.
    const frost = new T.InstancedMesh(crystals.geometry, crystals.material, FROST), flakes = new Array(FROST).fill(null);
    frost.frustumCulled = false; frost.visible = false; world.add(frost);
    let nextFlake = 0, frostEnd = 0;
    function sprinkle(lines, now) {
        if (!lines.length) return;
        const each = Math.min(46, Math.floor(FROST / lines.length)), tan = new T.Vector3(), up = new T.Vector3(0, 1, 0), tint = new T.Color();
        lines.forEach(g => {
            const u = g.u, both = u.uEnds.value.x && u.uEnds.value.y;
            for (let n = 0; n < each; n++) {
                const i = nextFlake++ % FROST, s = 0.06 + 0.88 * rnd(), side = both ? s > 0.5 : !u.uEnds.value.x, way = both ? 2 * Math.min(s, 1 - s) : side ? 1 - s : s;
                g.curve.getTangentAt(s, tan);
                const n_ = new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(tan).normalize(), dir = n_.clone().addScaledVector(tan, (side ? -1 : 1) * (0.6 + rnd() * 1.4)).normalize(), long = 0.007 + 0.02 * rnd() ** 2;
                flakes[i] = { g, s, p: g.curve.getPointAt(s), n: n_, dir, q: world.quaternion.clone().setFromUnitVectors(up, dir), long, wide: long * 0.17, at: g.frontAt + g.frontFor * unease(way), stay: 0.45 + rnd() * 0.5 };
                frost.setColorAt(i, tint.copy(u.uNew.value).lerp(white, 0.15 + 0.4 * rnd() ** 2));
            }
            frostEnd = Math.max(frostEnd, g.frontAt + g.frontFor + 1.6);
        });
        frost.instanceColor.needsUpdate = true;
    }
    function drawFrost(now) {
        if (!(frost.visible = now < frostEnd)) return;
        flakes.forEach((c, i) => {
            const t = c ? now - c.at : -1, k = t > 0 ? springOut(clamp01(t / 0.3)) * (1 - clamp01((t - c.stay) / 0.5)) : 0;
            if (k <= 0 || !c.g.toGrow) o.scale.setScalar(0.00001);
            else { o.position.copy(c.p).addScaledVector(c.n, thickAt(c.g, c.s) * 0.75).addScaledVector(c.dir, c.long * k * 0.62); o.quaternion.copy(c.q); o.scale.set(c.wide * k, c.long * k, c.wide * k); }
            o.updateMatrix(); frost.setMatrixAt(i, o.matrix);
        });
        frost.instanceMatrix.needsUpdate = true;
    }
    // The ice eases off a little on its way to the middle. frontTime is the same curve read backwards.
    const duoFront = t => { const x = clamp01((t - DUO_WAIT) / DUO_SPREAD); return x * (1.35 - 0.35 * x); };
    const frontTime = f => (1.35 - Math.sqrt(1.8225 - 1.4 * f)) / 0.7;

    /* ---------- match what duoNetwork.js worked out ---------- */
    const black = new T.Color(0x000000), tone = new T.Color(), ivory = new T.Color(0xf4efe4), white = new T.Color(0xffffff);
    let picked = "", hovered = "", restZoom = 1;
    function sync(opts) {
        const now = clock.value, pick = `${S.selA}|${S.selB}`, wasPicked = picked, repicked = pick !== picked;
        picked = pick;
        const from = S.selA !== null ? nodes[S.selA] : wasPicked && nodes[wasPicked.split("|")[0]] || null;     // a change ripples out from here
        const wave = g => { if (calm) return 0; const m = g.curve.getPointAt(0.5); return WAVE * (from ? m.distanceTo(from.p) / 2 : (1.1 - (nodes[g.a].p.y + nodes[g.b].p.y) / 2) / 2.2); };

        let theDuo = null, freeze = false; const fresh = [];      // fresh: the lines whose colour is about to change
        Object.keys(S.edges).forEach(k => {
            const e = S.edges[k], g = edges[k] || makeEdge(k), isDuo = e.state === "duo", colour = band(e.wr);
            const star = e.state === "star", shade = e.state === "rest" ? REST : 0;
            g.toR = (0.0055 + 0.0145 * e.weight) * (isDuo ? 1.5 : 1); if (star) g.toR = Math.max(0.022, g.toR * 1.15); g.star = star;
            const shown = e.state !== "dim";
            if (shown !== !!g.toGrow) {                                      // growing out of its players, or drawing back in
                g.toGrow = shown ? 1 : 0; g.growFrom = g.grow; g.growAt = now + (shown && !isDuo ? wave(g) + (star ? STAR_WAIT : 0) : 0);
                if (shown && !g.grow) { g.r = g.toR; g.level = 1; }
                if (shown) { g.ice = 1; g.iceEnd = g.growAt + LINE_GROW; }
            }
            g.toLevel = e.state === "faint" ? 0.15 : 1;                       // with a duo picked, the first player's other lines go faint
            // the colour, spreading from the picked player (or from both ends)
            const name = colour + shade;
            tone.set(COLOURS[colour]).lerp(black, shade);
            if (isDuo) {
                theDuo = g;
                freeze = repicked || duo.edge !== g || duo.out > 0 || g.paint !== name;      // also when the time window brings the duo back, or changes its colour
                if (freeze) {                                                // it goes dark, then freezes
                    g.u.uOld.value.lerp(g.u.uNew.value, g.front); g.drain = now; g.u.uNew.value.copy(tone); g.paint = name;
                    g.u.uEnds.value.set(1, 1); g.front = 0; g.frontAt = now + DUO_WAIT; g.frontFor = DUO_SPREAD; g.ice = 0; g.toIce = 1;
                }
            } else {
                if (g.paint !== name) {
                    if (!g.grow || !g.paint || !shown) { g.u.uOld.value.copy(tone); g.u.uNew.value.copy(tone); g.front = 1; }
                    else {
                        const black = g.drain && g.front < 0.5;              // caught halfway through the last change: already dark
                        g.u.uOld.value.lerp(g.u.uNew.value, g.front); g.u.uNew.value.copy(tone); g.front = 0;
                        // out from the picked player; when a pick is cleared it draws back to them; with nobody picked, both ends at once
                        const end = from ? (g.a === from.id ? 1 : g.b === from.id ? -1 : 0) * (S.selA !== null ? 1 : -1) : 0;
                        g.u.uEnds.value.set(end >= 0 ? 1 : 0, end <= 0 ? 1 : 0);
                        g.frontAt = now + DARKEN + (end ? 0.3 * wave(g) : wave(g)); g.frontFor = SPREAD * (end ? 1 : 0.85);
                        g.drain = black ? now - 1 : g.frontAt - DARKEN; g.iceEnd = g.frontAt + g.frontFor; g.ice = 0;
                        fresh.push(g);
                    }
                    g.paint = name;
                }
                g.toIce = star ? 1 : 0;                                      // the highlights stay frozen, like a picked duo
            }
            g.toGlint = e.state === "lit" || star ? 1 : 0;
            tagFor(g, e.state === "lit" ? e : null);
            g.u.uPale.value.set(INK[colour]);
            if (calm) { g.drain = 0; g.grow = g.toGrow; g.front = 1; g.ice = g.toIce; }
        });
        Object.keys(edges).forEach(k => { const g = edges[k]; if (!S.edges[k]) { g.star = false; tagFor(g, null); } if (!S.edges[k] && g.toGrow) { g.toGrow = 0; g.growFrom = g.grow; g.growAt = now; g.toIce = 0; g.toGlint = 0; } });

        shareRoom();
        if (!calm) sprinkle(fresh, now);
        const colour = theDuo ? band(S.edges[theDuo.k].wr) : null;
        labels.style.setProperty("--pick", colour ? INK[colour] : "");
        if (duo.edge && duo.edge !== theDuo && !duo.out) duo.out = now;
        if (freeze) {
            Object.assign(duo, { edge: theDuo, at: calm ? now - 60 : now, out: 0, growing: true });
            plantCrystals(theDuo, colour);
        }
        S.ids.forEach(id => {
            const n = nodes[id], v = S.nodes[id];
            n.toR = (0.034 + 0.03 * v.size) * (v.picked ? 1.3 : 1);
            n.toFade = v.faded ? 0.2 : 1; n.toLift = v.picked ? 1 : 0;
            n.label.classList.toggle("sel", v.picked); n.label.classList.toggle("faded", v.faded);
            if (w) { n.w = n.label.offsetWidth; n.h = n.label.offsetHeight; }      // a picked name is larger, so measure again
            if (v.picked && (repicked || freeze) && !calm) n.pulse = 0.35;
            n.rimTo.set(RIM).multiplyScalar(0.5); n.glowTo.set(RIM);
            if (v.picked && colour) { n.rimTo.set(INK[colour]).lerp(ivory, 0.35).multiplyScalar(0.7); n.glowTo.set(INK[colour]); }
            if (opts && opts.pulse && !repicked && !freeze && !calm && n.played >= 0 && n.played !== v.played) n.pulse = Math.max(n.pulse, 0.35);     // only the players whose maps changed
            n.played = v.played;
        });
        if (repicked) theDuo ? face(theDuo) : (wasPicked && !wasPicked.endsWith("|null") && unface());
        if (!running) draw(0);          // hidden: still bring the picture up to date, so opening is instant
    }

    // With one player picked, each of their lines carries its win rate. No other line does.
    function tagFor(g, e) {
        if (!e) { if (g.tag) { const old = g.tag; g.tag = null; old.style.opacity = 0; setTimeout(() => old.remove(), 400); } return; }
        if (!g.tag) { g.tag = document.createElement("span"); g.tag.className = "duo-tag"; g.tag.dataset.k = g.k; g.tag.style.opacity = 0; labels.appendChild(g.tag); g.tagAt = 0; }
        g.tag.textContent = whole(e.wr) + "%"; g.tag.style.color = INK[band(e.wr)];
        g.tag.title = `${S.names[g.a]} + ${S.names[g.b]}`;
        g.tw = g.tag.offsetWidth; g.th = g.tag.offsetHeight;
    }

    /* ---------- turning to face a picked duo ---------- */
    // The globe swings round until the two players sit side by side with their line hanging between them.
    const goal = world.quaternion.clone(); let facing = false, sway = 0, spunBefore = false;
    function face(g) {
        const a = nodes[g.a].p, b = nodes[g.b].p, X = new T.Vector3(1, 0, 0);
        let best = 9;
        [1, -1].forEach(flip => {                                            // left-right either way round: take the shorter turn
            const across = b.clone().sub(a).multiplyScalar(flip).normalize(), out = a.clone().add(b);
            if (out.length() < 0.15) out.set(0, 1, 0);
            const q = world.quaternion.clone().setFromUnitVectors(across, X);
            out.applyQuaternion(q);
            const high = Math.asin(Math.min(0.72, 0.36 / Math.max(0.36, out.length() / 2)));      // two players close together would sit too near the top
            const q2 = world.quaternion.clone().setFromAxisAngle(X, high - Math.atan2(out.y, out.z)).invert();
            q2.multiply(q);
            const far = q2.angleTo(world.quaternion);
            if (far < best) { best = far; goal.copy(q2); }
        });
        if (!facing) { spunBefore = autoSpin; restZoom = toZoom; }
        facing = true; homing = false; autoSpin = false; coast.speed = 0; sway = 0;
        if (toZoom < 1.2) toZoom = 1.2;
        if (calm) world.quaternion.copy(goal);
    }
    function unface() { if (!facing) return; facing = false; toZoom = restZoom; autoSpin = spunBefore; }

    /* ---------- drawing ---------- */
    const v = new T.Vector3(), axis = new T.Vector3(), dq = world.quaternion.clone(), unturn = world.quaternion.clone(), Y = new T.Vector3(0, 1, 0);
    let raf = null, running = false, w = 0, h = 0, ratio = 0, globePx = 100, last = 0;
    let zoom = 1, toZoom = 1, intro = 1, homing = false;
    let autoSpin = !calm, spinAxis = new T.Vector3(0.22, 1, 0.1).normalize();
    const coast = { axis: new T.Vector3(0, 1, 0), speed: 0 };     // carries on turning after a flick (radians a frame at 60 frames a second)
    const pointers = new Map();
    const turn = (ax, angle) => { dq.setFromAxisAngle(ax, angle); world.quaternion.premultiply(dq); };

    function resize() {
        const cw = stage.clientWidth, ch = stage.clientHeight;
        // phones show the page shrunk, so there is no point drawing more pixels than the screen has
        const shrink = innerWidth > screen.width * 1.2 ? screen.width / innerWidth : 1;
        const pr = Math.max(1, Math.min(2, (window.devicePixelRatio || 1) * shrink));
        if (!cw || !ch || (cw === w && ch === h && pr === ratio)) return;
        w = cw; h = ch; ratio = pr;
        renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
        camera.aspect = w / h;
        S.ids.forEach(id => { const n = nodes[id]; n.w = n.label.offsetWidth; n.h = n.label.offsetHeight; });
    }

    // dt: seconds since the last picture, so everything moves at the same speed on every screen
    function draw(dt) {
        resize();
        if (!w) return;
        const now = clock.value += dt, near = rate => dt ? 1 - Math.exp(-rate * dt) : calm ? 1 : 0;     // the share of the way to go this frame
        // camera: far enough back that the globe fills GLOBE_FILL of the shorter side, then the zoom
        zoom += (toZoom - zoom) * near(facing ? 2.6 : 9);
        const half = Math.tan(FIELD_OF_VIEW * Math.PI / 360), fit = 1 / (GLOBE_FILL * half * Math.min(1, camera.aspect));
        camera.position.set(0, 0, fit / zoom);
        camera.near = Math.max(0.1, Math.min(1.4, camera.position.z - 1.4)); camera.updateProjectionMatrix();      // leaves out dust right in front of the lens
        globePx = h / 2 / (half * camera.position.z);
        // turning
        if (homing) { world.quaternion.slerp(HOME, near(9)); if (world.quaternion.angleTo(HOME) < 0.004) { world.quaternion.copy(HOME); homing = false; autoSpin = !calm; } }
        else if (!pointers.size) {
            if (coast.speed) { turn(coast.axis, coast.speed * dt * 60); coast.speed *= Math.pow(0.95, dt * 60); if (Math.abs(coast.speed) < 0.0003) coast.speed = 0; }
            else if (facing && !calm) {
                // swing round to the duo, then keep turning very slightly so the light moves over the ice
                sway += dt;
                dq.setFromAxisAngle(Y, 0.13 * Math.sin(sway * 0.45)); unturn.copy(dq).multiply(goal);
                world.quaternion.slerp(unturn, near(1.2 + 1.8 * clamp01(sway / 0.6)));
            }
            else if (autoSpin) turn(spinAxis, AUTO_SPIN * dt);
        }
        intro += (1 - intro) * near(3.2); world.scale.setScalar(intro);
        world.updateMatrixWorld();

        Object.values(edges).forEach(g => {
            if (g.grow !== g.toGrow) {
                const x = clamp01((now - g.growAt) / (g.toGrow ? LINE_GROW : LINE_SHRINK));
                g.grow = g.toGrow ? g.growFrom + (1 - g.growFrom) * x * (1.6 - 0.6 * x) : g.growFrom * (1 - easeInOut(x));
                if (x >= 1) g.grow = g.toGrow;
            }
            g.halo.visible = !!g.toGrow;
            if (!(g.core.visible = g.grow > 0.001)) return;
            g.r += (g.toR * (g.k === hovered ? 1.35 : 1) - g.r) * near(9); g.level += (g.toLevel - g.level) * near(6);
            const wet = g.toIce || now < g.iceEnd + HOLD;                     // frozen while it changes, then it melts to metal
            g.ice += ((wet ? 1 : 0) - g.ice) * near(wet ? 30 : MELT); if (g.ice < 0.012 && !wet) g.ice = 0; g.glint += (g.toGlint - g.glint) * near(3);
            if (g.front < 1) g.front = duo.edge === g && g.toIce ? duoFront(now - duo.at) : easeInOut(clamp01((now - g.frontAt) / g.frontFor));
            const u = g.u;
            u.uR.value = g.r; u.uGrow.value = g.grow; u.uFront.value = g.front; u.uIce.value = g.ice; u.uGlint.value = Math.max(g.glint, g.k === hovered ? 1 : 0);
            if (g.front >= 1) g.drain = 0;
            u.uDrain.value = g.drain ? clamp01((now - g.drain) / DARKEN) : 0;
            g.core.material.opacity = Math.min(1, g.level);
            g.core.material.depthWrite = g.level > 0.5;
        });

        const order = [];
        unturn.copy(world.quaternion).invert();          // undoes the globe's turn, so the rims stay facing you
        S.ids.forEach(id => {
            const n = nodes[id];
            n.pulse *= 1 - near(5);
            n.r += (n.toR * (1 + n.pulse) - n.r) * near(12);
            n.fade += (n.toFade - n.fade) * near(8); n.lift += (n.toLift - n.lift) * near(5);
            n.core.scale.setScalar(n.r); n.core.material.opacity = n.fade;
            n.ring.scale.setScalar(n.r); n.ring.material.opacity = n.fade; n.ring.quaternion.copy(unturn);
            n.ring.material.color.lerp(n.rimTo, near(4)); n.glow.material.color.lerp(n.glowTo, near(4));
            n.glow.scale.setScalar(n.r * 7); n.glow.material.opacity = n.fade * n.lift * (0.42 + 0.06 * Math.sin(now * 1.7 + id));      // only a picked player glows
            v.copy(n.p).applyMatrix4(world.matrixWorld);
            n.depth = v.z; n.persp = camera.position.z / (camera.position.z - v.z);
            v.project(camera);
            n.sx = (v.x * 0.5 + 0.5) * w; n.sy = (-v.y * 0.5 + 0.5) * h;
            order.push(n);
        });
        drawCrystals(now); drawFrost(now);
        placeLabels(order, near(5));
        drawTubes(near(9));
        turned.value.setFromMatrix4(turnedBy.makeRotationFromQuaternion(world.quaternion));
        renderer.render(scene, camera);
    }

    // Each name sits just outside its sphere, straight out from the middle of the globe, with a clear
    // gap so it never touches the ball. The name slides smoothly round its sphere as the globe turns and
    // never jumps to another spot. Picked players are placed first, then the nearest; a name that would land on one
    // already placed goes faint instead of moving.
    function placeLabels(order, glide) {
        order.sort((a, b) => (b.toLift - a.toLift) || b.depth - a.depth);
        const placed = [], pad = 6;
        if (duo.edge && !duo.out) for (let i = 1; i < 14; i++) {              // names keep off a picked duo's line
            duo.edge.curve.getPoint(i / 14, v); v.applyMatrix4(world.matrixWorld).project(camera);
            placed.push({ x: (v.x * 0.5 + 0.5) * w - 12, y: (-v.y * 0.5 + 0.5) * h - 9, w: 24, h: 18 });
        }
        const clash = (x, y, bw, bh) => placed.some(b => x < b.x + b.w && x + bw > b.x && y < b.y + b.h && y + bh > b.y);
        order.forEach(n => {
            let dx = n.sx - w / 2, dy = n.sy - h / 2; const len = Math.hypot(dx, dy);
            // near the middle, ease towards "above" instead of flipping
            const ease = Math.min(1, len / (globePx * 0.25));
            dx = len ? dx / len * ease : 0; dy = (len ? dy / len * ease : 0) - (1 - ease);
            const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
            // the sphere's size on screen, including its rim and the perspective
            const ball = n.r * 1.25 * globePx * n.persp;
            // from the name's middle to its edge, along the same line, so the gap is the same all the way round
            const edge = Math.min(Math.abs(dx) > 0.001 ? n.w / 2 / Math.abs(dx) : 1e9, Math.abs(dy) > 0.001 ? n.h / 2 / Math.abs(dy) : 1e9);
            const reach = ball + 6 + edge;                                                // to the middle of the name
            // At the edge of a narrow screen the name stops, and slides above or below its sphere instead of off the side.
            const free = n.sx + dx * reach - n.w / 2, x = Math.max(4, Math.min(w - n.w - 4, free)), held = Math.min(1, Math.abs(free - x) / (n.w * 0.35));
            const beside = dy * reach, over = (dy < 0 ? -1 : 1) * Math.max(Math.abs(beside), ball + 4 + n.h / 2);
            const y = n.sy + beside + (over - beside) * held - n.h / 2;
            const hidden = !n.toLift && clash(x - pad, y, n.w + pad * 2, n.h);
            if (!hidden) placed.push({ x: x - pad, y, w: n.w + pad * 2, h: n.h });
            const near = Math.max(0, Math.min(1, (n.depth + 1) / 2)), s = n.label.style;
            s.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
            s.opacity = (hidden ? 0.1 : (0.45 + 0.55 * near) * (n.toFade < 1 ? 0.35 : 1)).toFixed(2);
            s.zIndex = Math.round(near * 100);
        });
        placeTags(clash, placed, glide);
    }
    // A win rate sits past the middle of its line, towards the other player, where the lines have fanned out.
    // If a name or another win rate is there it slides along the line, and stays put until it has to move again.
    function placeTags(clash, placed, glide) {
        Object.values(edges).filter(g => g.tag).forEach(g => {
            const along = t => g.a === S.selA ? t : 1 - t, at = t => {
                g.curve.getPoint(along(t), v); v.applyMatrix4(world.matrixWorld).project(camera);
                return { x: (v.x * 0.5 + 0.5) * w - g.tw / 2, y: (-v.y * 0.5 + 0.5) * h - g.th / 2, w: g.tw, h: g.th };
            };
            const free = [g.tagTo || 0.62, 0.62, 0.7, 0.54, 0.77, 0.46, 0.84, 0.38, 0.3].find(t => { const b = at(t); return !clash(b.x, b.y, b.w, b.h); });
            g.tagTo = free || g.tagTo || 0.62;
            g.tagAt = g.tagAt ? g.tagAt + (g.tagTo - g.tagAt) * glide : g.tagTo;
            const spot = at(g.tagAt);
            const s = g.tag.style;
            s.opacity = free && g.grow > 0.98 && g.front > 0.9 ? 1 : 0;
            placed.push(spot); s.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`;
        });
    }

    function frame(t) {
        raf = null; if (!running) return;
        const dt = last ? Math.min(0.05, Math.max(0, (t - last) / 1000)) : 0.016; last = t;
        draw(dt);
        raf = requestAnimationFrame(frame);
    }
    function open() {
        running = true; last = 0;
        intro = calm ? 1 : 0.7;
        if (!calm) Object.values(edges).forEach(g => {                       // the lines grow from player to player, rippling down the globe
            if (!g.toGrow) return;
            if (g === duo.edge) { duo.at = clock.value + 0.35; g.drain = clock.value; g.front = 0; g.ice = 0; duo.growing = true; }      // a duo left picked freezes again
            g.ice = 1; g.grow = g.growFrom = 0; g.growAt = clock.value + WAVE * 1.6 * (1.1 - (nodes[g.a].p.y + nodes[g.b].p.y) / 2) / 2.2 + (g.star ? STAR_WAIT : 0); g.iceEnd = g.growAt + LINE_GROW;
        });
        if (raf) cancelAnimationFrame(raf);
        draw(0.016); raf = requestAnimationFrame(frame);                     // first picture straight away, not a frame later
    }
    function close() { running = false; if (raf) cancelAnimationFrame(raf); raf = null; pointers.clear(); }
    function reset() { homing = true; facing = false; toZoom = restZoom = 1; coast.speed = 0; }

    /* ---------- turning, zooming, picking ---------- */
    const ray = new T.Raycaster(), mouse = new T.Vector2();
    function under(e, what) {
        const r = canvas.getBoundingClientRect();
        mouse.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(mouse, camera);
        const hit = ray.intersectObjects(what, false)[0];
        return hit ? hit.object : null;
    }
    const nodeHits = S.ids.map(id => nodes[id].hit);
    const shownTubes = () => Object.values(edges).filter(g => g.toGrow && g.toLevel > 0.2).map(g => g.halo);
    const local = e => { const r = canvas.getBoundingClientRect(), k = w / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
    const angleAt = p => Math.atan2(p.y - h / 2, p.x - w / 2);
    let mode = "", moved = 0, pinch = null;

    canvas.addEventListener("pointerdown", e => {
        stage.classList.add("touched");                  // the "drag to spin" hint fades once you have tried it
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        const p = local(e);
        pointers.set(e.pointerId, p);
        coast.speed = 0; homing = false;
        if (pointers.size === 1) {
            moved = 0;
            // inside the globe: spin it like a ball. Outside it (or holding Shift): roll it like a steering wheel.
            mode = e.shiftKey || Math.hypot(p.x - w / 2, p.y - h / 2) > globePx * 1.1 ? "roll" : "spin";
        } else if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            mode = "pinch"; moved = 99; autoSpin = facing = false;
            pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, angle: Math.atan2(b.y - a.y, b.x - a.x) };
        }
    });
    canvas.addEventListener("pointermove", e => {
        const last = pointers.get(e.pointerId);
        if (!last) return;
        const p = local(e);
        pointers.set(e.pointerId, p);
        if (mode === "pinch" && pointers.size === 2) {
            // two fingers: spread to zoom, twist to roll
            const [a, b] = [...pointers.values()], dist = Math.hypot(a.x - b.x, a.y - b.y) || 1, angle = Math.atan2(b.y - a.y, b.x - a.x);
            toZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, toZoom * dist / pinch.dist));
            let d = angle - pinch.angle; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
            turn(axis.set(0, 0, 1), -d);
            pinch = { dist, angle };
            return;
        }
        if (pointers.size !== 1 || mode === "pinch") return;
        const dx = p.x - last.x, dy = p.y - last.y;
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved < 6) return;
        autoSpin = facing = false; canvas.classList.add("grabbing");
        if (mode === "roll") {
            let d = angleAt(p) - angleAt(last); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
            coast.axis.set(0, 0, 1); coast.speed = -d;
        } else {
            const len = Math.hypot(dx, dy); if (!len) return;
            coast.axis.set(dy / len, dx / len, 0); coast.speed = len / globePx;      // dragging the globe's own radius turns it one radian
        }
        turn(coast.axis, coast.speed);
    });
    const up = e => {
        if (!pointers.has(e.pointerId)) return;
        pointers.delete(e.pointerId);
        canvas.classList.remove("grabbing");
        if (pointers.size) { mode = "pinch"; return; }       // one finger of a pinch lifted: wait for the other
        const wasClick = moved < 6 && e.type === "pointerup" && mode !== "pinch";
        if (moved >= 6 && Math.abs(coast.speed) < 0.004) coast.speed = 0;      // let go while still: stay put
        mode = "";
        if (!wasClick) return;
        coast.speed = 0;
        const node = under(e, nodeHits);
        if (node) { on.pickNode(node.userData.id); return; }
        const tube = under(e, shownTubes());
        if (tube) on.pickEdge(tube.userData.k);
    };
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", e => {
        e.preventDefault();
        toZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, toZoom * Math.exp(-e.deltaY * 0.0012)));
    }, { passive: false });
    canvas.addEventListener("dblclick", reset);

    let hoverQueued = null;
    canvas.addEventListener("mousemove", e => {
        if (pointers.size) return;
        hoverQueued = e;
        requestAnimationFrame(() => {
            if (!hoverQueued) return;
            const ev = hoverQueued; hoverQueued = null;
            const node = under(ev, nodeHits), tube = node ? null : under(ev, shownTubes());
            const p = local(ev), outside = Math.hypot(p.x - w / 2, p.y - h / 2) > globePx * 1.1;
            canvas.style.cursor = node || tube ? "pointer" : outside ? "alias" : "";
            hovered = tube ? tube.userData.k : "";
            on.hoverEdge(hovered || null, ev.clientX, ev.clientY);
        });
    });
    canvas.addEventListener("mouseleave", () => { hoverQueued = null; hovered = ""; on.hoverEdge(null); });

    labels.addEventListener("click", e => { const l = e.target.closest("[data-id]"), t = e.target.closest("[data-k]"); if (l) on.pickNode(Number(l.dataset.id)); else if (t) on.pickEdge(t.dataset.k); });
    labels.addEventListener("keydown", e => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const l = e.target.closest("[data-id]");
        if (l) { e.preventDefault(); on.pickNode(Number(l.dataset.id)); }
    });

    try { renderer.compile(scene, camera); } catch (_) {}     // get the graphics card ready now, not on the first click
    return { sync, open, close, reset };
}
