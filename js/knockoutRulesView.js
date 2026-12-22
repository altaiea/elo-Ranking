/* ======================================================
   KNOCKOUT RULES (Rules section of the Knockout tab)
   One short line per rule. Numbers come from js/knockoutRules.js, and the
   tiers and draw are the ones the selected month really uses, so the page can
   never disagree with the brackets. How ratings are worked out is explained
   in Results ("How ratings work").
====================================================== */
import { KNOCKOUT_RULES as R } from "./knockoutRules.js";
import { MIN_MAPS_FOR_RANKING } from "./monthly.js";
import { ordinal } from "./ui.js";

const deadline = ordinal(R.earlyRoundsDeadlineDay);
const finalsFrom = ordinal(R.earlyRoundsDeadlineDay + 1);
const plain = format => format.replace("1x ", "");
const chip = index => `<span class="ko-chip" style="--c:var(--ko-tier-${index})">${R.tierNames[index]}</span>`;
const tier = (index, who) => `<span class="ko-rule-tier">${chip(index)} ${who}</span>`;

// qualifier: does the selected month use the Qualifier draw (January 2027 on)?
export function renderKnockoutRules(qualifier, month) {
    const swingFrom = R.premierSize + 1;
    const formats = R.earlyRoundFormats.map(plain);
    const rules = [
        ["Tiers", qualifier
            ? tier(0, "ranks 1–4 and the Qualifier winner") + tier(1, `ranks ${swingFrom}–${R.premierSize + R.swingSize} and the Qualifier loser`) + tier(2, "everyone else")
            : tier(0, `ranks 1–${R.premierSize}`) + tier(1, `the next ${R.tierSize}`) + tier(2, "everyone else")],
        ["Ranks", `Last month's final Monthly Rankings. You need ${MIN_MAPS_FOR_RANKING} maps that month.`],
        qualifier && ["Qualifier", "5th plays 6th. Play it early, as Premier and Swing wait for it."],
        ["Draw", `Seeded by rank, so the top two can only meet in the final. ${qualifier ? "In Premier the top three skip round 1." : "Top seeds skip round 1 when there are spare places."}`],
        ["Early rounds", `${formats.slice(0, -1).join(", ")} or ${formats.at(-1)}, captains' choice. Done by the ${deadline}.`],
        ["Final", `${plain(R.finalFormat)}, from the ${finalsFrom} to the end of the month.`],
        ["Split 2x Bo5", "One set each? Add up the points in each mode over both sets: whoever wins more modes goes through. Still level, the bigger total margin wins."],
        ["Forfeits", "Your opponent goes through. If you both forfeit, nobody does."],
        ["Elo", `Every map counts as normal. Captains get ${R.captainMultiplier}x their series total, win or lose, and each tier's winner gets +${R.tierWinnerBonus}. The other players cover the extra, so no Elo is created.`],
        ["Series MVP", "The best average rating in the series, even on the losing team. Ratings never change Elo."],
        ["Cards", "Knock-out Cards count that month's Cup maps only, so they start again every month."]
    ].filter(Boolean);
    document.getElementById("koRules").innerHTML = `<div class="ko-board">
        <div class="ko-board-head"><h3>Cup rules</h3><span>${month}</span></div>
        <ul class="ko-short">${rules.map(([label, text], i) => `<li style="--i:${i}"><b>${label}</b><div>${text}</div></li>`).join("")}</ul></div>`;
}
