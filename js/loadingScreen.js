// ======================================================
// LOADING SCREEN
// ======================================================
// The last series, shown while the site loads behind it, until ENTER is pressed.
// A plain script, not a module: index.html runs it right after the empty screen, so the
// series saved on the last visit is there with the very first picture the browser draws.
// js/lastSeries.js works out the newest series and calls draw() again if it has changed.

window.loadingScreen = (() => {
    const SAVED = "lastSeries";                        // what this browser showed last time
    const box = document.getElementById("bootLoader");
    let shown = "", ready = false, wanted = false, failed = false;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    function card(player) {
        const node = el("div", "ls-card"), pic = el("div", "ls-pic"), img = el("img");
        if (player.gold) {                             // last month's number one: gold frame and wings
            const wings = el("img", "ls-wings");
            wings.src = "card_wings.webp"; wings.alt = "";
            pic.append(wings);
        }
        img.alt = player.name;
        img.decoding = "sync";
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
        if (game.picture) map.style.setProperty("--pic", `url("${new URL(`maps/${file}.webp`, document.baseURI)}")`);
        const name = el("div", "", game.map || game.mode);
        if (game.map) name.prepend(el("small", "", game.mode));
        map.append(name);
        // overtime maps have no score
        const [left, right] = game.score || (game.won ? ["W", "L"] : ["L", "W"]);
        node.append(el("b", game.won ? "w" : "", left), map, el("b", game.won ? "" : "w", right));
        return node;
    }

    function draw(series) {
        const text = JSON.stringify(series);
        if (!box || text === shown) return;
        const [won, lost] = ["won", "lost"].map(side => { const team = el("div", `ls-team ${side}`); team.append(...series[side].map(card)); return team; });
        const score = el("div", "ls-score"), maps = el("div", "ls-maps");
        score.append(el("span", "won", series.wins[0]), el("i"), el("span", "lost", series.wins[1]));
        maps.style.setProperty("--maps", series.games.length);
        maps.classList.toggle("many", series.games.length > 5);
        maps.append(...series.games.map(row));
        box.querySelector(".ls-team.won").replaceWith(won);
        box.querySelector(".ls-team.lost").replaceWith(lost);
        box.querySelector(".ls-score").replaceWith(score);
        box.querySelector(".ls-maps").replaceWith(maps);
        box.querySelector(".ls-date").textContent = new Date(`${series.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
        shown = text;
        try { localStorage.setItem(SAVED, text); } catch (_) { /* private window: worked out again next time */ }
    }

    // ---------- ENTER ----------
    const button = box?.querySelector(".ls-enter");
    function leave() {
        document.removeEventListener("keydown", keys, true);
        box.remove();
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
        if ((event.key === "Enter" || event.key === " ") && !event.repeat) enter();
    }
    if (box) {
        button.addEventListener("click", enter);
        document.addEventListener("keydown", keys, true);
        ["wheel", "touchmove"].forEach(type => box.addEventListener(type, event => event.preventDefault(), { passive: false }));
        try { const saved = localStorage.getItem(SAVED); if (saved) draw(JSON.parse(saved)); } catch (_) { /* nothing saved, or an old shape */ }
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
        }
    };
})();
