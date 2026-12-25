# Cooperative game logic

`logic.js` exposes `GameLogic` in the browser and via `require("./logic")`.

- `setup(cards, options)` starts a shared timeline with one card and zero points.
- `draw(state)` draws a hidden card, reshuffling discards when necessary.
- `skip(state)` discards the hidden card and draws a replacement at no cost.
- `place(state, slot)` records the chosen timeline position.
- `reveal(state, title, artist)` awards one point each for the correct position,
  artist and song title. It inserts the card only if its position is correct.
  Returned `milestone` is true on reaching ten cards; the game keeps going.
- `answerMatches` normalises and fuzzily compares optional guesses.

If every song is already in the timeline and no discards remain, timeline songs
are recycled without removing them. There are no players, tokens, challenge,
hard win or loss.
