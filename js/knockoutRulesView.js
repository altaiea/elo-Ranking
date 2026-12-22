/* ======================================================
   KNOCKOUT RULES (Rules section of the Knockout tab)
   The short version first, then each topic folded. Numbers come from
   js/knockoutRules.js, and the tiers and draw are the ones the selected
   month really uses, so the page can never disagree with the brackets.
====================================================== */
import { KNOCKOUT_RULES as R } from "./knockoutRules.js";
import { MIN_MAPS_FOR_RANKING } from "./monthly.js";
import { ordinal } from "./ui.js";

const [PREMIER, SWING, CHALLENGER] = R.tierNames;
const deadline = ordinal(R.earlyRoundsDeadlineDay);
const finalsFrom = ordinal(R.earlyRoundsDeadlineDay + 1);
const plain = format => format.replace("1x ", "");

const topic = (title, body) => `<details class="ko-rule"><summary>${title}</summary><div>${body}</div></details>`;

function whoPlays(qualifier) {
    if (!qualifier) return `<p><b>${PREMIER}</b> is ranks 1–${R.premierSize}. After that every ${R.tierSize} players make a tier: <b>${SWING}</b>, then <b>${CHALLENGER}</b>. One to three players left over join the last tier.</p>`;
    return `<p><b>Qualifier:</b> ranks 5 and 6 play each other first.</p>
        <p><b>${PREMIER}:</b> ranks 1–4 and the Qualifier winner.</p>
        <p><b>${SWING}:</b> ranks ${R.premierSize + 1}–${R.premierSize + R.swingSize} and the Qualifier loser.</p>
        <p><b>${CHALLENGER}:</b> everyone else.</p>`;
}

function theDraw(qualifier) {
    const seeds = `<p>Seeds follow the monthly rank inside each tier. Seeds 1 and 2 can only meet in the final. A bye means you skip round 1.</p>`;
    if (!qualifier) return `${seeds}<p>Six players: seeds 1 and 2 get byes, 3 plays 6 and 4 plays 5. Four players: straight to the semi-finals, 1 v 4 and 2 v 3.</p>`;
    return `${seeds}<p><b>${PREMIER}:</b> 1st, 2nd and 3rd get byes to the semi-finals. 4th plays the Qualifier winner in round 1.</p>
        <p><b>${SWING}:</b> the Qualifier loser is seed 4. Semi-finals are 1 v 4 and 2 v 3.</p>`;
}

// qualifier: does the selected month use the Qualifier draw (January 2027 on)?
export function renderKnockoutRules(qualifier) {
    document.getElementById("koRules").innerHTML = `
    <ul class="ko-short">
        <li><b>Who plays</b>Last month's Monthly Rankings set the tiers and seeds. You need ${MIN_MAPS_FOR_RANKING} maps that month.</li>
        ${qualifier ? `<li><b>Qualifier</b>5th plays 6th. The winner joins ${PREMIER}, the loser joins ${SWING}.</li>` : ""}
        <li><b>Early rounds</b>${R.earlyRoundFormats.map(plain).join(", ")}: the captains choose. Done by the ${deadline}.</li>
        <li><b>Final</b>Always a ${plain(R.finalFormat)}, from the ${finalsFrom} to the end of the month.</li>
        <li><b>Elo</b>Captains get ${R.captainMultiplier}x their series total, win or lose. Each tier's winner gets +${R.tierWinnerBonus}.</li>
    </ul>
    ${topic("Who plays where", `<p>On the 1st of the month, last month's final Monthly Rankings set the tiers. The Seeds section shows where everyone finished.</p>${whoPlays(qualifier)}`)}
    ${topic("The draw and byes", theDraw(qualifier))}
    ${topic("Series formats", `
        <p>Every series is first to a majority: Bo9 first to 5, Bo7 first to 4, Bo5 first to 3. Once someone clinches, it's over. ${plain(R.preferredEarlyFormat)} is preferred; the shorter ones are for anyone who can't fit nine maps into one night.</p>
        <p><b>2x Bo5:</b> win both sets and you win. If the sets are split, it goes to <b>mode totals</b>: HP points, S&amp;D rounds and Overload points added up across both sets. Win more modes and you win. If that's level too, the bigger total margin across all maps decides it.</p>`)}
    ${topic("Deadlines", `<p>Everything before the final${qualifier ? ", the Qualifier included," : ""} must be finished by the ${deadline}. Finals are played from the ${finalsFrom} to the end of the month.</p>
        ${qualifier ? `<p>Play the Qualifier early: ${PREMIER} round 1 and one ${SWING} semi-final wait for it.</p>` : ""}`)}
    ${topic("Elo", `
        <p>Every Cup map counts for Elo as normal, for every player.</p>
        <p><b>Captains:</b> your Elo changes from every map in the series are added up, and that total counts ${R.captainMultiplier}x, win or lose.</p>
        <p><b>Tier winners:</b> winning your tier's final is worth +${R.tierWinnerBonus} Elo.</p>
        <p><b>Nothing is created or lost.</b> The captains' extra is paid back by the other players in the series, by how many of its maps each played. The +${R.tierWinnerBonus} is split evenly across the rest of the winner's tier.</p>`)}
    ${topic("Knock-out Cards", `<p>Your Knock-out Card starts from zero, counts Cup maps only and compares you with everyone else's Cup maps. Your normal card still counts every map. The bottom left shows the tier you last fought in.</p>`)}
    ${topic("Series MVP and ratings", `
        <p>Every map gives you a rating out of 10 (6 is average, 8+ is a carry). Half compares your KD and kills with <b>your own team</b>, half with <b>the whole lobby</b>. Your series rating is the average of your maps, and the highest is the Series MVP, a trophy on their card.</p>
        <p><b>Example:</b> you go 9/5 in S&amp;D. Against your own team that's 8.5, against the lobby 6.5, so your rating is 7.5.</p>
        <p><b>Is this Elo?</b> No. It never adds or takes away Elo.</p>
        <p><b>I won. Why am I not MVP?</b> Winning doesn't count, only how you played compared with the others.</p>
        <p><b>Good KD, low rating?</b> It's relative. If your team or the lobby did even better, yours drops.</p>
        <p><b>What if two players tie?</b> Whoever played more maps in the series gets it.</p>
        <p>Everyone's ratings are in Results: open a series.</p>`)}`;
}
