(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GameLogic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const DEFAULT_TOKENS = 2;
  const DEFAULT_TARGET = 10;
  const norm = (value) => String(value == null ? "" : value).normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  const year = (card) => Number(card.year);
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const shuffle = (items, random) => {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };
  const fits = (timeline, card, index) => Number.isInteger(index) && index >= 0 &&
    index <= timeline.length &&
    (!timeline[index - 1] || year(timeline[index - 1]) <= year(card)) &&
    (!timeline[index] || year(card) <= year(timeline[index]));

  function setup(players, cards, options = {}) {
    assert(Array.isArray(players) && players.length >= 2 && players.length <= 10, "Game requires 2–10 players");
    assert(Array.isArray(cards) && cards.length >= players.length, "Deck must contain at least one card per player");
    const names = players.map((p, i) => typeof p === "string" ? p : (p && p.name) || `Player ${i + 1}`);
    const nameKey = (name) => String(name).normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
    assert(names.every((n) => String(n).trim()) && new Set(names.map(nameKey)).size === names.length, "Player names must be nonempty and unique");
    const ids = new Set();
    const deck = cards.map((card, i) => {
      assert(card && Number.isFinite(year(card)), `Card ${i + 1} needs a numeric year`);
      const id = card.id == null ? `card-${i + 1}` : String(card.id);
      assert(!ids.has(id), `Duplicate card id: ${id}`);
      ids.add(id);
      return { ...copy(card), id };
    });
    const targetCards = options.targetCards == null ? DEFAULT_TARGET : options.targetCards;
    assert(Number.isInteger(targetCards) && targetCards >= 2, "Target must be at least 2 cards");
    const state = {
      players: names.map((name, id) => ({ id, name: String(name).trim(), tokens: options.tokens == null ? DEFAULT_TOKENS : options.tokens, timeline: [] })),
      deck: shuffle(deck, options.random || Math.random), discard: [], currentPlayer: 0, turn: 1,
      phase: "playing", pending: null, winner: null, tied: [], targetCards, lastAction: null, boughtThisTurn: false
    };
    state.players.forEach((p) => p.timeline.push(state.deck.shift()));
    if (!state.deck.length) endByExhaustion(state);
    return state;
  }
  function active(state, playerId) {
    assert(state.phase === "playing", "Game is not in progress");
    const p = state.players[state.currentPlayer];
    assert(playerId == null || playerId === p.id || playerId === p.name, "It is not this player's turn");
    return p;
  }
  function playerFor(state, id) {
    const p = state.players.find((x) => x.id === id || x.name === id);
    assert(p, `Unknown player: ${id}`);
    return p;
  }
  function draw(state, playerId) {
    const p = active(state, playerId);
    assert(!state.pending, "A song is already pending");
    assert(state.deck.length, "The deck is empty");
    state.pending = { card: state.deck.shift(), playerId: p.id, slot: null, djVisible: false };
    state.lastAction = "draw";
    return copy(state.pending.card);
  }
  function nextTurn(state, action) {
    state.pending = null;
    state.lastAction = action;
    state.boughtThisTurn = false;
    state.currentPlayer = (state.currentPlayer + 1) % state.players.length;
    if (state.currentPlayer === 0) state.turn++;
    if (!state.deck.length) endByExhaustion(state);
    return state;
  }
  function skip(state, playerId) {
    const p = active(state, playerId);
    assert(state.pending, "Draw a song before skipping");
    assert(state.pending.slot === null, "Skip before placing");
    assert(p.tokens >= 1, "Skipping costs 1 token");
    p.tokens--;
    state.discard.push(state.pending.card);
    state.pending = null;
    state.lastAction = "skip";
    if (!state.deck.length) endByExhaustion(state);
    else draw(state, p.id);
    return state.pending ? copy(state.pending.card) : null;
  }
  function buy(state, playerId) {
    const p = active(state, playerId);
    assert(state.pending, "Draw a song before buying");
    assert(state.pending.slot === null, "Buy before placing");
    assert(!state.boughtThisTurn, "Only one card may be bought per turn");
    assert(p.tokens >= 3, "Buying costs 3 tokens");
    assert(state.deck.length, "The deck is empty");
    p.tokens -= 3;
    const card = state.deck.shift();
    const index = p.timeline.findIndex(item => year(item) > year(card));
    p.timeline.splice(index < 0 ? p.timeline.length : index, 0, card);
    state.boughtThisTurn = true;
    state.lastAction = "buy";
    if (p.timeline.length >= state.targetCards) { state.phase = "won"; state.winner = p.id; }
    return copy(card);
  }
  function place(state, playerId, index) {
    const p = active(state, playerId);
    assert(state.pending && state.pending.playerId === p.id, "No drawn song to place");
    assert(!state.pending.djVisible, "Hide the DJ screen before placing");
    assert(!state.pending.challenge, "Cannot change a challenged placement");
    assert(Number.isInteger(index) && index >= 0 && index <= p.timeline.length, "Invalid timeline slot");
    state.pending.slot = index;
    state.lastAction = "place";
    return { placed: true, slot: index, state };
  }
  function challenge(state, challengerId, targetId, index) {
    assert(state.phase === "playing", "Game is not in progress");
    const challenger = playerFor(state, challengerId);
    assert(state.pending && state.pending.slot !== null, "Place the pending song before challenging");
    assert(!state.pending.challenge, "Only one challenge per turn");
    assert(challenger.id !== state.pending.playerId, "The active player cannot challenge themselves");
    const target = playerFor(state, targetId);
    assert(target.id === state.pending.playerId, "Challenge target must be the active player");
    assert(index !== state.pending.slot, "Challenge must use an alternate slot");
    assert(Number.isInteger(index) && index >= 0 && index <= target.timeline.length, "Invalid challenge slot");
    assert(challenger.tokens >= 1, "A challenge costs 1 token");
    challenger.tokens--;
    state.pending.challenge = { challengerId: challenger.id, targetId: target.id, index };
    state.lastAction = "challenge";
    return state.pending.challenge;
  }
  function finish(state, correct, challengeCorrect) {
    const pending = state.pending;
    const activePlayer = state.players[pending.playerId];
    let stolen = false;
    if (correct) {
      activePlayer.timeline.splice(pending.slot, 0, pending.card);
    } else if (pending.challenge && challengeCorrect) {
      const challenger = state.players[pending.challenge.challengerId];
      const index = challenger.timeline.findIndex(item => year(item) > year(pending.card));
      challenger.timeline.splice(index < 0 ? challenger.timeline.length : index, 0, pending.card);
      stolen = true;
    } else {
      state.discard.push(pending.card);
    }
    state.pending = null;
    state.lastAction = "reveal";
    const winner = state.players.find((p) => p.timeline.length >= state.targetCards);
    if (winner) { state.phase = "won"; state.winner = winner.id; }
    else nextTurn(state, "reveal");
    return { correct, stolen, card: copy(pending.card), winner: state.winner, state };
  }
  function reveal(state) {
    assert(state.phase === "playing", "Game is not in progress");
    assert(state.pending && state.pending.slot !== null, "Place a song before revealing");
    const pending = state.pending;
    const target = state.players[pending.playerId];
    return finish(state, fits(target.timeline, pending.card, pending.slot),
      !!pending.challenge && fits(target.timeline, pending.card, pending.challenge.index));
  }
  function guess(state, playerId, title, artist, aliases = {}) {
    const p = playerFor(state, playerId);
    assert(state.pending && state.pending.playerId === p.id, "No pending song for this player");
    assert(!state.pending.guess, "A guess has already been made");
    const titleOK = answerMatches(title, state.pending.card.title, aliases.title || []);
    const artistOK = answerMatches(artist, state.pending.card.artist, aliases.artist || []);
    const correct = titleOK && artistOK;
    const tokenAwarded = correct && p.tokens < 5;
    if (tokenAwarded) p.tokens++;
    state.pending.guess = { titleOK, artistOK, correct };
    return { titleOK, artistOK, correct, tokenAwarded, tokens: p.tokens };
  }
  function endByExhaustion(state) {
    if (state.phase !== "playing" || state.deck.length || state.pending) return;
    state.phase = "ended";
    const max = Math.max(...state.players.map((p) => p.timeline.length));
    const leaders = state.players.filter((p) => p.timeline.length === max);
    state.winner = leaders.length === 1 ? leaders[0].id : null;
    state.tied = leaders.length > 1 ? leaders.map((p) => p.id) : [];
  }
  function validate(state, playerId, index) {
    const p = playerFor(state, playerId);
    return !!state.pending && fits(p.timeline, state.pending.card, index);
  }
  function normalizeAnswer(value) { return norm(value); }
  function showDJ(state) {
    active(state);
    assert(state.pending, "No song to show");
    state.pending.djVisible = true;
  }
  function hideDJ(state) {
    active(state);
    assert(state.pending, "No song to hide");
    state.pending.djVisible = false;
  }
  function djDetails(state) {
    if (state.phase !== "playing" || !state.pending || !state.pending.djVisible) return null;
    const {title, artist, spotifySearchUrl, youtubeSearchUrl} = state.pending.card;
    return {title, artist, spotifySearchUrl, youtubeSearchUrl};
  }
  function distance(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0]; row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const old = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = old;
      }
    }
    return row[b.length];
  }
  function answerMatches(answer, expected, aliases = []) {
    const given = norm(answer);
    return [expected, ...aliases].some((value) => {
      const want = norm(value);
      return !!given && !!want && (given === want || (given.length >= 4 && want.length >= 4 &&
        distance(given, want) <= Math.max(1, Math.floor(want.length * 0.2))));
    });
  }
  function setTargetCards(state, count) {
    assert(Number.isInteger(count) && count >= 2, "Target must be at least 2 cards");
    state.targetCards = count; return state;
  }
  return {
    setup, draw, skip, buy, place, challenge, reveal, guess, validate,
    normalizeAnswer, answerMatches, showDJ, hideDJ, djDetails, currentPlayer: (state) => active(state),
    setTargetCards, endByExhaustion, DEFAULT_TOKENS, DEFAULT_TARGET
  };
});
