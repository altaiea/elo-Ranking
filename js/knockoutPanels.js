// ======================================================
// KNOCKOUT SECTIONS
// ======================================================
// Bracket, Results, Seeds, Cards and Rules on the Knockout tab. One shows at a time,
// in the same place, so nothing pushes the brackets down the page.
// Each section's button has the id of its panel + "Button".

const panels = ["koBracket", "koHistory", "koStandings", "koCards", "koRules"];

export function showKnockoutPanel(selected) {
    for (const id of panels) {
        const button = document.getElementById(id + "Button");
        const active = id === selected;
        document.getElementById(id).hidden = !active;
        button.classList.toggle("on", active);
        button.setAttribute("aria-selected", String(active));
        button.tabIndex = active ? 0 : -1;
    }
}

// onOpen: { panelId: function } for sections that need work when they open.
export function setupKnockoutPanels(onOpen = {}) {
    const open = id => { showKnockoutPanel(id); onOpen[id]?.(); };
    panels.forEach((id, i) => {
        const button = document.getElementById(id + "Button");
        button.addEventListener("click", () => open(id));
        button.addEventListener("keydown", event => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            const next = panels[(i + step + panels.length) % panels.length];
            open(next);
            document.getElementById(next + "Button").focus();
        });
    });
}
