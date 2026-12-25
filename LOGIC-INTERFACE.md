# Game engine

`logic.js` exposes `GameLogic` in the browser and via `require("./logic")`.
The engine mutates the passed state; it has no UI dependencies.

- `setup(names, deck, options)` creates 2–10 uniquely named players. Optional
  `random`, `tokens`, and `targetCards` support testing; defaults are 2 tokens
  and a 10-card win target.
- `draw(state)` draws a hidden card into `state.pending.card`.
- `showDJ(state)`, `djDetails(state)` and `hideDJ(state)` control the private
  DJ screen. Details are null unless the DJ screen is explicitly open, and
  placing is blocked until it is hidden again. Year is never in DJ details.
- `skip(state)` spends one token, discards that card and draws another on the
  same turn. `boughtThisTurn` is preserved.
- `buy(state)` spends three tokens before placement and immediately inserts
  a separate revealed card in year order. It may immediately win.
- `place(state, playerId, slot)` records a slot without revealing or advancing.
- `challenge(state, challengerId, activeId, slot)` spends one challenger token,
  records one different slot in the active player's timeline.
- `guess(state, playerId, title, artist)` checks both answers once and awards
  one token (capped at five) only if both match. The UI calls this on reveal.
- `reveal(state)` returns `{correct, stolen, card, winner, state}`. It keeps,
  steals or discards the card and advances the turn, or ends the game.
- `validate` checks a slot including same-year ties; `answerMatches` and
  `normalizeAnswer` implement normalised, modest fuzzy matching.
- `phase` is `playing`, `won` or `ended`; `ended` is deck exhaustion, with
  `winner` or `tied` leaders. A last drawn card is resolved before exhaustion.
