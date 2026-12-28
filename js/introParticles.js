// ======================================================
// INTRO PARTICLES
// ======================================================
// Gold dust pours in from the top left corner and spreads across the loading screen while the pictures
// download. When they are ready, form() gives every speck a spot and a colour copied from the real cards,
// maps and score, and the stream pours into them, corner to corner; js/loadingScreen.js then fades the real screen in over them.
// The graphics card moves the specks (one small WebGL program), so it stays smooth while the site loads.
// Without WebGL, or with "reduce motion" on, start() returns null and the screen just fades in.

window.introParticles = (() => {
    const LIFE = 3.6;                                   // seconds a speck drifts from the corner before it starts again
    const FLY = 1.15, SWEEP = 0.75, JITTER = 0.35;      // seconds: one flight; how much later the far corner fills; scatter
    const f = n => n.toFixed(2);
    const VERTEX = `
        attribute vec2 to; attribute vec4 paint; attribute vec4 seed;
        uniform vec2 screen; uniform float time, go, cell, dot;
        varying vec4 color; varying float landed;
        // The stream at q: 0 = outside the top left corner, 1 = the far corner. It starts narrow and fast, then spreads and slows.
        vec2 stream(float q, float side, float strand, float pace) {
            float len = length(screen), wide = screen.x * screen.y / len;
            vec2 along = screen / len, across = vec2(-along.y, along.x);
            float d = (1. - pow(1. - min(q, 1.), 1.7)) * (pace - .3 * side * side);      // the middle leads, so the front is ragged and round
            float wave = sin(d * 6. - time * .9 + strand * 2.1) * .16 + sin(d * 13. - time * 1.4 + strand * 4.7) * .05;
            return along * len * mix(-.06, 1.08, d) + across * wide * (side * mix(.13, .95, d) + wave * (.3 + d));
        }
        void main() {
            float strand = floor(seed.w * 5.);
            float side = (seed.y + fract(seed.y * 57.) + fract(seed.y * 313.)) / 1.5 - 1.;      // most near the middle of the stream
            // only some specks are seen while it loads; the rest wait outside and pour in when it forms
            float age = (time - go) / ${f(LIFE)} - seed.x;
            float seen = step(seed.z, .42) * step(0., age);
            float q = seen * (fract(age) + go / ${f(LIFE)});
            vec2 from = stream(q, side, strand, .62 + .5 * fract(seed.w * 37.));
            float far = (to.x / screen.x + to.y / screen.y) * .5;
            float e = clamp((go - far * ${f(SWEEP)} - fract(seed.z * 91.) * ${f(JITTER)}) / ${f(FLY)}, 0., 1.);
            // a drifting speck sets off gently; one from outside comes in at full speed, so the stream never breaks
            float s = mix(1. - pow(1. - e, 2.6), e * e * e * (e * (e * 6. - 15.) + 10.), seen);
            vec2 path = to - from;
            float bend = (sin(strand * 2.1 + 1.) * .16 + side * .22) * sin(3.1416 * s);
            vec2 at = from + path * s + vec2(-path.y, path.x) * bend;
            gl_Position = vec4(at / screen * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
            float big = 1.5 + 2.6 * pow(fract(seed.x * 71.), 3.);
            float glint = .7 + .3 * sin(time * 2.2 + seed.x * 90.);
            vec3 gold = mix(vec3(.72, .5, .16), vec3(1., .86, .52), fract(seed.w * 5.));
            float dust = seen * glint * smoothstep(0., .04, q) * smoothstep(1., .6, q);
            color = vec4(mix(gold, paint.rgb, smoothstep(.45, .9, e)), mix(dust, paint.a, smoothstep(.01, .3, e)));
            landed = smoothstep(.75, .97, e);
            gl_PointSize = dot * mix(big, cell * 1.25, smoothstep(.4, .97, e));
        }`;
    const FRAGMENT = `
        precision mediump float; varying vec4 color; varying float landed;
        void main() {
            float edge = smoothstep(.5, .28, length(gl_PointCoord - .5));
            float a = color.a * mix(edge, 1., landed);
            gl_FragColor = vec4(color.rgb * a, a);
        }`;

    // ---------- where every speck goes ----------
    // The screen is drawn very small, one pixel per speck, and every pixel that is not empty becomes a target.
    // parts: [{ dim, bend(x, y), steps: [draw(ctx)] }], from targets() below. A frame between the parts keeps the dust moving.
    // (The pictures are already decoded and the canvas is tiny, so a part's steps take a millisecond or two together:
    // one frame per part, not per step, lets the dust start forming about a third of a second sooner.)
    const nextFrame = () => new Promise(requestAnimationFrame);
    async function sample(parts, W, H, cell) {
        const w = Math.ceil(W / cell), h = Math.ceil(H / cell), out = [];
        const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
        const g = canvas.getContext("2d", { willReadFrequently: true });
        g.imageSmoothingQuality = "medium";
        for (const part of parts) {
            g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
            g.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0);
            for (const step of part.steps) step(g);
            const px = g.getImageData(0, 0, w, h).data;
            for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
                if (px[i + 3] < 70) continue;
                const [tx, ty] = part.bend((x + .5) * cell, (y + .5) * cell);
                out.push(tx, ty, px[i] * part.dim, px[i + 1] * part.dim, px[i + 2] * part.dim, px[i + 3]);
            }
            await nextFrame();
        }
        return out;
    }

    // Reads the finished (still invisible) loading screen: each picture, each map and the score, where it really is.
    // The small print is finer than a speck, so it only fades in.
    function targets(box) {
        const flat = (el, top) => { let x = 0, y = 0; for (let e = el; e && e !== top; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return [x, y, el.offsetWidth, el.offsetHeight]; };
        const team = (el, dim) => {
            const x0 = el.offsetLeft, y0 = el.offsetTop, cx = el.offsetWidth / 2, cy = el.offsetHeight / 2;
            const m = new DOMMatrix(getComputedStyle(el).transform);      // the teams are tilted towards the middle
            return {
                dim,
                bend(x, y) {
                    const u = x - x0 - cx, v = y - y0 - cy, k = m.m14 * u + m.m24 * v + m.m44;
                    return [x0 + cx + (m.m11 * u + m.m21 * v + m.m41) / k, y0 + cy + (m.m12 * u + m.m22 * v + m.m42) / k];
                },
                steps: [...el.querySelectorAll(".ls-pic")].map(pic => g => pic.querySelectorAll("img").forEach(img => {
                    const [x, y, w, h] = flat(img, el);
                    if (img.complete && img.naturalWidth) g.drawImage(img, x0 + x, y0 + y, w, h);
                }))
            };
        };
        const words = (g, el) => {
            const range = document.createRange(); range.selectNodeContents(el);
            const r = range.getBoundingClientRect(), style = getComputedStyle(el);
            g.font = `400 ${style.fontSize} "Black Ops One", sans-serif`; g.fillStyle = style.color; g.textAlign = "center";
            const m = g.measureText(el.textContent), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
            g.fillText(el.textContent, r.left + r.width / 2, r.top + r.height * up / (up + down));
        };
        const middle = {
            dim: 1, bend: (x, y) => [x, y],
            steps: [g => {
                box.querySelectorAll(".ls-row").forEach(row => {
                    const map = row.querySelector(".ls-map"), r = map.getBoundingClientRect(), pic = row.picture;
                    g.save(); g.beginPath(); g.rect(r.left, r.top, r.width, r.height); g.clip();
                    g.fillStyle = "#100d09"; g.fillRect(r.left, r.top, r.width, r.height);
                    if (pic && pic.complete && pic.naturalWidth) {                         // cropped as in loadingScreen.css: cover, --y
                        const k = Math.max(r.width / pic.naturalWidth, r.height / pic.naturalHeight), w = pic.naturalWidth * k, h = pic.naturalHeight * k;
                        const y = (parseFloat(getComputedStyle(map).getPropertyValue("--y")) || 40) / 100;
                        g.drawImage(pic, r.left + (r.width - w) / 2, r.top + (r.height - h) * y, w, h);
                        g.fillStyle = "rgba(8, 7, 6, .3)"; g.fillRect(r.left, r.top, r.width, r.height);
                    }
                    g.restore();
                });
            }, g => {
                box.querySelectorAll(".ls-score span").forEach(span => words(g, span));
                const b = box.querySelector(".ls-enter").getBoundingClientRect();
                g.fillStyle = "#e0b04c"; g.fillRect(b.left, b.top, b.width, b.height);
            }]
        };
        return [team(box.querySelector(".ls-team.won"), 1), team(box.querySelector(".ls-team.lost"), .6), middle];
    }

    function start(box) {
        if (!box || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
        const canvas = document.createElement("canvas");
        canvas.className = "ls-dust";
        const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
        if (!gl) return null;
        const program = gl.createProgram();
        [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(([type, source]) => {
            const shader = gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
        });
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
        gl.useProgram(program);

        const W = box.clientWidth, H = box.clientHeight, phone = screen.width <= 700, N = phone ? 24000 : 34000;
        // real screen pixels per CSS pixel (phones draw the page wide and shrink it), at most 2
        const dot = Math.min(2, (window.devicePixelRatio || 1) * Math.min(1, screen.width / innerWidth));
        canvas.width = Math.round(W * dot); canvas.height = Math.round(H * dot);
        gl.viewport(0, 0, canvas.width, canvas.height);
        const at = name => gl.getAttribLocation(program, name), u = name => gl.getUniformLocation(program, name);
        const fill = (name, data, size, type, normal) => {
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(at(name)); gl.vertexAttribPointer(at(name), size, type, normal, 0, 0);
        };
        const seeds = new Float32Array(N * 4).map(Math.random);
        fill("seed", seeds, 4, gl.FLOAT, false);
        fill("to", new Float32Array(N * 2), 2, gl.FLOAT, false);
        fill("paint", new Uint8Array(N * 4), 4, gl.UNSIGNED_BYTE, true);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(u("screen"), W, H); gl.uniform1f(u("cell"), 3);
        // on a phone the page is wide, so a speck needs more CSS pixels to be the same size on the glass
        const grain = Math.max(1, innerWidth / screen.width);
        gl.uniform1f(u("dot"), dot * grain);
        const time = u("time"), go = u("go");

        let frame = 0, formed = null, formAt = 0;
        const t0 = performance.now();
        const draw = () => {
            frame = requestAnimationFrame(draw);
            const now = performance.now(), t = (now - t0) / 1000, g = formAt ? (now - formAt) / 1000 : 0;
            gl.uniform1f(time, t); gl.uniform1f(go, g);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.drawArrays(gl.POINTS, 0, N);
            if (formed && g > FLY * .88 + SWEEP + JITTER) { const done = formed; formed = null; done(); }
        };
        frame = requestAnimationFrame(draw);
        box.prepend(canvas);

        function stop() {
            canvas.style.opacity = 0;                    // loadingScreen.css: fades
            setTimeout(() => { cancelAnimationFrame(frame); canvas.remove(); gl.getExtension("WEBGL_lose_context")?.loseContext(); }, 450);
        }

        return {
            // Resolves when the specks have all but landed. Throws if the screen cannot be read.
            async form() {
                // the speck size at which N of them cover everything about once (the characters stick out of their cards)
                let area = 0;
                box.querySelectorAll(".ls-pic, .ls-map, .ls-enter").forEach(el => { area += el.offsetWidth * el.offsetHeight * (el.className === "ls-pic" ? 1.1 : 1); });
                const cell = Math.sqrt(area * 1.04 / N), spots = await sample(targets(box), W, H, cell);
                const K = spots.length / 6, to = new Float32Array(N * 2), paint = new Uint8Array(N * 4);
                if (!K) throw new Error("nothing to form");
                const order = Uint32Array.from({ length: Math.max(K, N) }, (_, i) => i % K);
                for (let i = order.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0, o = order[i]; order[i] = order[j]; order[j] = o; }
                for (let i = 0; i < N; i++) {
                    const s = order[i] * 6;
                    to[i * 2] = spots[s]; to[i * 2 + 1] = spots[s + 1];
                    for (let c = 0; c < 4; c++) paint[i * 4 + c] = spots[s + 2 + c];
                }
                fill("to", to, 2, gl.FLOAT, false);
                fill("paint", paint, 4, gl.UNSIGNED_BYTE, true);
                gl.uniform1f(u("cell"), cell / grain);
                return new Promise(done => { formed = done; formAt = performance.now(); });
            },
            stop
        };
    }

    return { start };
})();
