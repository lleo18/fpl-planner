"use strict";
/* The comments on the Teksti-TV page. Add your own lines here: one is picked for each event, and it stays the same.
   {name} player   {club} his club   {opp} opponent   {pts} points for your team   {raw} points before the armband
   {xg} expected goals   {n} how many   {mins} minutes   {actions} tackles, blocks and so on   {other} the player he replaced
   Only say what FPL reports. It counts chances (xG), so "he had good chances" is fine, "he hit the post" is not. */
const FPLComments = {
  goal: ["{name} scores. You always believed in him. Always.", "GOAL. {name} does the one thing you bought him for.", "{name} finds the net and {opp} find out.", "{name} scores. Please act like you expected it.", "Ball, net, {name}. Football is simple.", "{name} scores. Somewhere, a manager who sold him is very quiet.", "{name} delivers. Coffee is on him."],
  brace: ["{name} again! One goal was apparently just the starter.", "Two for {name}. {opp} would like him to stop now.", "{name} has two. Put the phone down and breathe.", "Second goal for {name}. You may now send one screenshot to the group chat."],
  hattrick: ["HAT-TRICK. {name} is taking the ball home.", "THREE for {name}. Frame this page.", "{name} hat-trick. Torille!"],
  goal4: ["Goal number {n} for {name}. This is no longer a match, it is a hobby.", "{n} goals. {name} is bullying {opp} and you are paid for it."],
  assist: ["{name} with the assist. Someone has to do the thinking.", "{name} sets it up. Generous man.", "Assist for {name}. Not the headline, but FPL counts it.", "{name} serves, a teammate finishes. Teamwork, allegedly."],
  assist2: ["Another assist for {name}. He is basically catering.", "{name} keeps handing out goals like leaflets.", "Assist number {n} for {name}. Buy that man a pulla."],
  haul: ["{name} is on {raw} points. Name a street after him.", "{raw} points from {name}. This is why you put up with the rest of them.", "{name}: {raw} points. Nobody touch anything."],
  clean: ["Clean sheet for {name}. {opp} brought nothing and left with it.", "{name} keeps {opp} out. Beautifully boring.", "Zero conceded. {name} locked the door and lost the key.", "Clean sheet for {name}. Somewhere a defensive coach is crying happy tears."],
  saves: ["{n} saves from {name}. Busy evening, grateful manager.", "{name} has made {n} saves. His defenders owe him dinner.", "{n} saves. {name} is playing {opp} on his own."],
  pensave: ["{name} SAVES A PENALTY. Run around the living room.", "Penalty saved by {name}! Statue, please."],
  defcon: ["{name} reaches {actions} defensive actions. Two points for honest work.", "Defensive points for {name}: {actions} tackles, blocks and other dirty jobs.", "{name} cleans up {actions} times. Ugly points are still points."],
  bonusmaybe: ["{name} is set for {n} bonus. Don't spend it yet, FPL hasn't confirmed.", "Expected bonus for {name}: {n}. Keep your fingers crossed."],
  bonus: ["{n} bonus for {name}, confirmed. Signed, stamped, yours.", "{name} collects {n} bonus. The spreadsheet loves him."],
  subin: ["{name} comes off your bench for {other}. Exactly as you planned, of course.", "Automatic sub: {name} in, {other} out. Genius or luck? Say genius."],
  chances: ["{name} has had chances worth {xg} goals. Goals scored: none. Lovely.", "Chances worth {xg} goals for {name} and nothing to show for it. Your sofa has done as much.", "{name}: {xg} expected goals, 0 actual goals. The goal is the big white thing.", "{name} had the chances, {xg} goals' worth of them. The net remains untouched.", "Expected goals {xg}, real goals 0. {name} is saving them for when you sell him."],
  penmiss: ["{name} MISSES A PENALTY. From eleven metres. Nobody in front of him but one man.", "Penalty missed by {name}. Please move breakable things away from the sofa.", "{name} from the spot. No. Just no."],
  owngoal: ["Own goal, {name}. Great finish, wrong end.", "{name} scores! For {opp}. We need to talk."],
  red: ["RED CARD. {name} gets an early shower and you get the bill.", "{name} is sent off. Perkele."],
  yellow: ["Yellow card for {name}. One point, gone, for what?", "{name} is booked. Thanks for nothing.", "{name} collects a yellow card. He should collect points instead.", "Booking for {name}. The referee plays in your mini-league, clearly."],
  conceded: ["{n} conceded with {name} on the pitch. The defence is on a coffee break.", "{n} conceded, and {name} had a great view of all of them.", "That's {n} conceded for {name}. Look away."],
  capblank: ["Your captain {name} blanked. The armband has asked for a transfer.", "No goal, no assist, all armband. Thank you, captain {name}.", "Captain {name} finishes with nothing special. We do not speak of this again."],
  blank: ["{name} blanked. He was there, we have witnesses.", "No goal or assist from {name}. He did get some fresh air.", "Nothing from {name} against {opp}. Lovely haircut, though.", "{name}: a full shift, no goal, no assist. Like a Monday.", "{name} kept it quiet. Very quiet."],
  cameo: ["{name} came on for {mins} min. Blink and you missed him.", "{mins} minutes for {name}. He barely got his socks dirty."],
  early: ["{name} started but played only {mins} min. The second appearance point stays in the changing room.", "Only {mins} minutes from {name}. Sixty was the target. Sixty."],
  absent: ["{name} did not play. Hope the seat was comfortable.", "0 minutes for {name}. An expensive spectator.", "{name} never got on. You could have picked the kit man."],
  near: ["{name} stops at {actions} defensive actions, one short of two points. ONE.", "One more tackle, {name}. That was all. {actions} is not enough."],
  benchpain: ["{name} has {raw} points. On your bench. Don't scroll further.", "{raw} points for {name}, and every one of them is on your bench.", "Your bench is having a great day: {name}, {raw} points. Sorry."],
  benchluck: ["{name} has {raw} points, safely on your bench. Masterclass.", "{raw} for {name}, and he is on your bench. You genius."],
};
if (typeof module !== "undefined") module.exports = FPLComments;
