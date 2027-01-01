"use strict";
/* The comments on the Text TV page. Add your own lines here: one is picked for each event, and it stays the same.
   Start with what happened ("Assist for {name}!"), then the joke. Keep the joke easy: many readers don't speak English first.
   {name} player   {club} his club   {opp} opponent   {pts} points for your team   {raw} points before the armband
   {xg} expected goals   {n} how many   {mins} minutes   {actions} tackles, blocks and so on   {other} the player he replaced
   {need} defensive actions that bring 2 points   {left} how many of them are missing
   Only say what FPL reports. It counts chances (xG), so "he had good chances" is fine, "he hit the post" is not. */
const FPLComments = {
  goal: ["GOAL for {name}! You always believed in him. Right?", "GOAL for {name}! This is why you bought him.", "{name} SCORES against {opp}! Time for a small victory dance.", "GOAL for {name}! Everyone who sold him is crying now.", "{name} SCORES! Act normal. You knew this would happen.", "GOAL for {name}! You are a genius. Tell everyone.", "{name} SCORES! Wake up the neighbours."],
  brace: ["SECOND GOAL for {name}! One was not enough for him.", "{name} SCORES AGAIN! {opp} want to go home.", "TWO GOALS for {name}! Send a screenshot to the group chat.", "Another GOAL for {name}! Can he play every day, please?"],
  hattrick: ["HAT-TRICK for {name}! Three goals! Torille!", "THREE GOALS for {name}! Put his picture on your wall.", "HAT-TRICK for {name}! Your friends hate you right now."],
  goal4: ["Goal number {n} for {name}! Somebody stop him. Actually, don't.", "{n} GOALS for {name}! {opp} will see him in their nightmares."],
  assist: ["Assist for {name}! Sharing is caring.", "Assist for {name}! His teammate scores, and you get the points.", "{name} sets up a goal! Not a goal, but we take it.", "Assist for {name}! What a nice guy.", "Assist for {name}! Good pass, good points, good evening."],
  assist2: ["Another assist for {name}! Christmas came back.", "Assist number {n} for {name}! He gives goals away like free candy.", "Assist number {n} for {name}! Buy this man a coffee."],
  haul: ["{raw} points for {name}! What a monster.", "{name} is on {raw} points! Name your dog after him.", "{raw} points for {name}! He is carrying your team on his back."],
  clean: ["Clean sheet for {name}! {opp} could not score at all.", "Clean sheet for {name}! The door was locked.", "No goals for {opp}, so a clean sheet for {name}! Boring match, beautiful points.", "Clean sheet for {name}! Hug a defender today."],
  saves: ["{n} saves for {name}! He is busy, and you are happy.", "{name} has made {n} saves! His defenders should buy him dinner.", "{n} saves for {name}! {opp} are getting angry."],
  pensave: ["{name} SAVES A PENALTY! Run around the living room!", "PENALTY SAVED by {name}! Build him a statue."],
  defcon: ["Defensive points for {name}! {actions} tackles, blocks and other hard work.", "{actions} defensive actions for {name}! Not pretty, but it gives you points.", "Defensive points for {name}! He works harder than you do on a Monday."],
  close: ["{name} has {actions} defensive actions. At {need} he gets 2 points. Tackle somebody!", "{name} needs {left} more for 2 defensive points. Kick the ball away, man!", "{actions} defensive actions for {name}, and {need} gives 2 points. Everybody attack him, please."],
  bonusmaybe: ["{n} bonus points coming for {name}! FPL will confirm them later.", "{name} should get {n} bonus. Don't celebrate yet, FPL has not confirmed it."],
  bonus: ["{n} bonus for {name}, now confirmed! Free points are the best points.", "{name} gets {n} bonus! It's official."],
  subin: ["{name} comes in from your bench because {other} did not play! Great planning. Or luck.", "Automatic sub: {name} in, {other} out. Say you planned it."],
  chances: ["{name} has had chances worth {xg} goals and scored zero. Your grandmother would have scored one.", "No goal for {name}, but chances worth {xg} goals. Somebody show him where the goal is.", "{name} is wasting chances: {xg} expected goals, 0 real goals. Aaargh!", "{name} should have scored by now. Chances worth {xg} goals, and nothing. Breathe.", "Good chances, zero goals: {name} has {xg} expected goals. He will score right after you sell him."],
  penmiss: ["{name} MISSES A PENALTY! Please don't throw your phone.", "PENALTY MISSED by {name}! One job. He had one job.", "{name} misses a penalty! You could have done that for free."],
  owngoal: ["OWN GOAL by {name}! Nice finish, wrong goal.", "{name} scores... an OWN GOAL. Oh no."],
  red: ["RED CARD for {name}! Perkele.", "RED CARD for {name}! He goes to the shower, and your points go with him."],
  yellow: ["Yellow card for {name}. There goes a point. Thanks a lot.", "{name} gets a yellow card. Calm down, man!", "Yellow card for {name}. He should collect points, not cards.", "Yellow card for {name}. The referee must be in your mini-league."],
  conceded: ["{n} goals against {name}'s team. The defence is sleeping.", "{opp} have scored {n} with {name} on the pitch. Close your eyes.", "{n} goals let in, and {name} loses points. Who picked this defence? Oh, you did."],
  capblank: ["Your captain {name} did nothing: no goal, no assist. Ouch.", "No goal and no assist from your captain {name}. Let's never talk about this.", "Your captain {name} blanked. You can still blame the planner."],
  blank: ["No goal and no assist from {name}. At least he got some exercise.", "{name} blanked against {opp}. Nice hair, though.", "Nothing from {name} today. Was he even there?", "No goal and no assist from {name}. Maybe next week. Maybe.", "{name} blanked. We are not angry, just disappointed."],
  cameo: ["{name} came on for only {mins} min. He didn't even get sweaty.", "Only {mins} minutes for {name} from the bench. One lonely point."],
  early: ["{name} started but played only {mins} min. He needed 60 for the second point.", "Only {mins} minutes for {name}. 60 would have given you one more point. Argh!"],
  absent: ["{name} did not play at all. Zero points. Hope he enjoyed the match.", "0 minutes for {name}. He had the best seat in the stadium."],
  near: ["{name} made {actions} defensive actions. One more would have given 2 points. ONE!", "So close! {name} was one tackle away from 2 extra points."],
  benchpain: ["{name} has {raw} points, and he is on YOUR BENCH. Sorry.", "{raw} points for {name}. On your bench. It's okay to cry.", "{name} is having a great day: {raw} points. Sadly, you benched him."],
  benchluck: ["{name} has {raw} points, but he is on your bench! Great decision.", "Only {raw} points for {name}, and he is on your bench. You are a genius."],
};
if (typeof module !== "undefined") module.exports = FPLComments;
