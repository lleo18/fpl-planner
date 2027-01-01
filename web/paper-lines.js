"use strict";
/* The texts of the mini-league newspaper. Add your own lines here: one is picked for each story, and it stays the same.
   Say first what happened, then an easy joke. Real friends read this, so tease the decision, never the person.
   {who} manager(s)   {pts} points   {second} the runner-up   {margin} "3 points"   {gw} gameweek
   {top} {toppts} best player on the bench   {cap} captain   {inn} {out} players bought and sold   {player} a player */
const FPLPaperLines = {
  /* headlines */
  win: ["{who} wins the week!", "{who} beats everybody!", "This week belongs to {who}!"],
  close: ["{who} wins by {margin}!", "{margin} decided it! {who} wins!"],
  big: ["{who} destroys everybody!", "Nobody could stop {who}!"],
  tie: ["{who} share the win!"],
  /* the end of the main story, by place in the league table */
  newtop: ["{who} is also the new number one. Annoying.", "And the new number one of the league is {who}. Somebody do something."],
  top: ["{who} is still number one. This is getting boring.", "{who} was already number one. Leave some points for the others!"],
  rest: ["In the table that means number {rank}. Watch out, everybody.", "{who} is now number {rank} in the table. Be careful up there."],
  bottom: ["{who} is still last in the table. But what a week!", "Last in the table, first in our hearts."],

  bench: ["Maybe play them next time?", "The bench was the better team.", "Those points are now watching Netflix.", "The bench wants a new manager."],
  nobench: ["Well done, everybody. Very boring for this newspaper."],
  captain: ["Next week, ask your grandmother.", "Somebody take the armband away.", "{cap} did not read the message.", "It looked like a good idea before the deadline."],
  triple: ["Ouch, ouch and ouch.", "That chip is not coming back."],
  goodcaptains: ["No bad captains this week. Who are you people?"],
  samecaptain: ["Very brave, all of you.", "Did you copy each other's homework?"],
  best: ["Genius. Or luck. Probably luck.", "Ask {who} for advice. Or don't, it will get worse.", "Please don't tell us about it all week."],
  worst: ["{out} says hello.", "Sometimes it is better to do nothing.", "The transfer button should ask “Are you sure?”"],
  last: ["The good news: next week can only be better.", "Somebody buy this manager a coffee.", "We don't talk about it. Except here."],
  solo: ["Everybody else says it was luck.", "How did you know? Tell us."],
  flop: ["At least you suffered together.", "Group therapy starts at eight."],
  up: ["The others should check their mirrors.", "Hold on to something."],
  down: ["Let's call it tactics.", "The view is nice from there too."],
  chip: ["Money well spent.", "Good to have it out of the way."],
};
if (typeof module !== "undefined") module.exports = FPLPaperLines;
