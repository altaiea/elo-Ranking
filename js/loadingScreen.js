// ======================================================
// LOADING SCREEN
// ======================================================
// The last series, shown while the site loads behind it, until ENTER is pressed.
// A plain script, not a module: index.html runs it right after the empty screen, so the
// pictures of the series saved on the last visit are asked for straight away.
// Gold dust pours in while they download (js/introParticles.js). When all of them are ready it flies together
// into the cards, maps and score, and the real screen fades in over it. Without WebGL it only fades in.
// js/lastSeries.js works out the newest series and calls draw() again if it has changed.

window.loadingScreen = (() => {
    const SAVED = "lastSeries";                        // what this browser showed last time
    const LONGEST_WAIT = 5000;                         // ms: on a very slow connection it comes in with what it has
    const FADE = 300;                                  // ms: an older series fading out (loadingScreen.css)
    const box = document.getElementById("bootLoader");
    let dust = null, shown = "", turn = 0, ready = false, wanted = false, failed = false;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    const pause = ms => new Promise(done => setTimeout(done, ms));
    // Resolves when the picture could be drawn without a hitch. A missing one falls back (onerror), which loads too.
    const pictureReady = img => new Promise(done => {
        const here = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => { img.classList.add("here"); done(); });
        if (img.complete && img.naturalWidth) here();
        else img.addEventListener("load", here, { once: true });
    });

    function card(player) {
        const node = el("div", "ls-card"), pic = el("div", "ls-pic"), img = el("img");
        if (player.gold) {                             // last month's number one: gold frame and wings
            const wings = el("img", "ls-wings");
            wings.src = "card_wings.webp"; wings.alt = "";
            pic.append(wings);
        }
        img.alt = player.name;
        img.decoding = "sync";
        img.fetchPriority = "high";
        // a new player whose loading picture has not been made yet: the normal small card
        img.onerror = () => { img.onerror = null; img.className = "plain"; img.src = `cards/web/${player.id}_mini.webp`; };
        img.src = `cards/loading/${player.id}${player.gold ? "_gold" : ""}.webp`;
        pic.append(img);
        pic.insertAdjacentHTML("beforeend", player.numbers || "");
        node.append(pic, el("div", `ls-elo ${player.change >= 0 ? "up" : "down"}`, `${player.change >= 0 ? "+" : "−"}${Math.abs(player.change).toFixed(1)}`));
        return node;
    }

    // One map: its picture and name, with each team's score on its own side.
    function row(game) {
        const node = el("div", "ls-row"), map = el("div", "ls-map");
        const file = String(game.map || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        map.dataset.map = file;
        map.dataset.mode = String(game.mode).toLowerCase();
        if (game.picture) {
            const src = new URL(`maps/${file}.webp`, document.baseURI).href;
            map.style.setProperty("--pic", `url("${src}")`);
            node.picture = new Image();                // the same file, only to know when it has arrived
            node.picture.src = src;
        }
        const name = el("div", "", game.map || game.mode);
        if (game.map) name.prepend(el("small", "", game.mode));
        map.append(name);
        // overtime maps have no score
        const [left, right] = game.score || (game.won ? ["W", "L"] : ["L", "W"]);
        node.append(el("b", game.won ? "w" : "", left), map, el("b", game.won ? "" : "w", right));
        return node;
    }

    async function draw(series) {
        const text = JSON.stringify(series);
        if (!box || text === shown) return;
        const [won, lost] = ["won", "lost"].map(side => { const team = el("div", `ls-team ${side}`); team.append(...series[side].map(card)); return team; });
        const score = el("div", "ls-score"), maps = el("div", "ls-maps");
        score.append(el("span", "won", series.wins[0]), el("i"), el("span", "lost", series.wins[1]));
        maps.style.setProperty("--maps", series.games.length);
        maps.classList.toggle("many", series.games.length > 5);
        const rows = series.games.map(row);
        maps.append(...rows);
        shown = text;
        try { localStorage.setItem(SAVED, text); } catch (_) { /* private window: worked out again next time */ }

        const mine = ++turn;
        const pictures = [...won.querySelectorAll("img"), ...lost.querySelectorAll("img"), ...rows.map(r => r.picture).filter(Boolean)];
        const font = document.fonts ? document.fonts.load('400 20px "Black Ops One"').catch(() => {}) : null;
        await Promise.race([Promise.all([font, ...pictures.map(pictureReady)]), pause(LONGEST_WAIT)]);
        if (mine !== turn || !box.isConnected) return;     // a newer series took over, or ENTER was pressed
        if (box.matches(".in, .forming")) {                // an older series is up: it fades out first
            box.classList.remove("in", "forming");
            clearDust();
            await pause(FADE);
            if (mine !== turn || !box.isConnected) return;
        }
        box.querySelector(".ls-team.won").replaceWith(won);
        box.querySelector(".ls-team.lost").replaceWith(lost);
        box.querySelector(".ls-score").replaceWith(score);
        box.querySelector(".ls-maps").replaceWith(maps);
        box.querySelector(".ls-date").textContent = new Date(`${series.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
        show();
    }

    function clearDust() {
        dust?.stop();
        dust = null;
    }

    // The dust forms the screen, then the real one fades in over it. No dust: everything eases in together.
    // The first frame is drawn hidden, so the browser has something to ease from.
    async function show() {
        const mine = turn, cloud = dust;
        if (cloud && shown) {
            box.classList.add("forming");
            void box.offsetWidth;
            try { await cloud.form(); } catch (_) { box.classList.remove("forming"); }
            if (mine !== turn || !box.isConnected || cloud !== dust) return;
        }
        void box.offsetWidth;
        requestAnimationFrame(() => {
            if (mine !== turn) return;
            box.classList.add("in");
            setTimeout(() => { if (cloud === dust) clearDust(); }, shown ? 200 : 0);
        });
    }

    // ---------- ENTER ----------
    const button = box?.querySelector(".ls-enter");
    function leave() {
        document.removeEventListener("keydown", keys, true);
        turn++;
        clearDust();
        box.classList.add("out");                      // fades away over the site
        setTimeout(() => box.remove(), 450);
    }
    function enter() {
        if (failed) return location.reload();
        if (ready) return leave();
        wanted = true;                                 // pressed early: goes in by itself as soon as the site is ready
        button.classList.add("waiting");
        button.textContent = "LOADING";
    }
    // The site behind must not scroll or be tabbed into while this is up.
    function keys(event) {
        if (event.ctrlKey || event.metaKey || event.altKey || /^F\d/.test(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if ((event.key === "Enter" || event.key === " ") && !event.repeat && box.classList.contains("in")) enter();
    }
    if (box) {
        try { dust = window.introParticles?.start(box) || null; } catch (_) { /* no dust: it fades in */ }
        button.addEventListener("click", enter);
        document.addEventListener("keydown", keys, true);
        ["wheel", "touchmove"].forEach(type => box.addEventListener(type, event => event.preventDefault(), { passive: false }));
        try { const saved = localStorage.getItem(SAVED); if (saved) draw(JSON.parse(saved)).catch(() => {}); } catch (_) { /* nothing saved, or an old shape */ }
        setTimeout(() => { if (!box.matches(".in, .forming")) show(); }, LONGEST_WAIT + 1000);      // ENTER always turns up
    }

    return {
        draw,
        // The site is loaded: ENTER opens it.
        ready() {
            if (!box || !box.isConnected) return;
            ready = true;
            if (failed) { failed = false; button.textContent = "ENTER"; }
            if (wanted) leave();
        },
        // Something did not download: ENTER becomes a reload.
        fail() {
            if (!box || !box.isConnected || ready) return;
            failed = true;
            button.classList.remove("waiting");
            button.textContent = "TRY AGAIN";
            box.querySelector(".ls-date").textContent = "The site could not load.";
            show();
        }
    };
})();
