(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GameLogic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const copy = value => JSON.parse(JSON.stringify(value));
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const playing = state => assert(state.phase === "playing", "Game is not in progress");
  function shuffle(items, random) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function fits(timeline, card, slot) {
    return Number.isInteger(slot) && slot >= 0 && slot <= timeline.length &&
      (!timeline[slot - 1] || timeline[slot - 1].year <= card.year) &&
      (!timeline[slot] || card.year <= timeline[slot].year);
  }
  function setup(cards, options = {}) {
    assert(Array.isArray(cards) && cards.length >= 2, "Deck needs at least two cards");
    const ids = new Set();
    const deck = cards.map((card, i) => {
      assert(card && Number.isInteger(card.year), "Each card needs a year");
      const id = card.id == null ? `card-${i + 1}` : String(card.id);
      assert(!ids.has(id), "Duplicate card id");
      ids.add(id);
      return {...copy(card), id};
    });
    const style = ["classics", "newer"].includes(options.style) ? options.style : "balanced";
    const pool = deck.filter(card => style === "balanced" ||
      (style === "classics" ? card.year < 1990 : card.year >= 1990));
    assert(pool.length >= 2, "Not enough songs for that style");
    const shuffled = shuffle(pool, options.random || Math.random);
    return {timeline: [shuffled.shift()], score: 0, deck: shuffled, discard: [], wrong: [], pending: null, phase: "playing", style};
  }
  function draw(state, random = Math.random) {
    playing(state);
    assert(!state.pending, "A song is already pending");
    if (!state.deck.length) {
      // When all songs were kept, recycle copies so the shared timeline stays intact.
      state.deck = shuffle(state.discard.length ? state.discard : state.timeline.map(copy), random);
      state.discard = [];
    }
    assert(state.deck.length, "No songs available");
    state.pending = {card: state.deck.shift(), slot: null};
    return copy(state.pending.card);
  }
  function skip(state, random = Math.random) {
    playing(state);
    assert(state.pending, "No song to skip");
    state.discard.push(state.pending.card);
    state.pending = null;
    return draw(state, random);
  }
  function place(state, slot) {
    playing(state);
    assert(state.pending, "No song to place");
    assert(Number.isInteger(slot) && slot >= 0 && slot <= state.timeline.length, "Invalid slot");
    state.pending.slot = slot;
  }
  function defaultYear(timeline, slot) {
    const years = timeline.map(card => Number(card.year)).sort((a, b) => a - b);
    const clamp = value => Math.max(1960, Math.min(2025, value));
    if (slot <= 0) return clamp(years[0] - 3);
    if (slot >= years.length) return clamp(years[years.length - 1] + 3);
    return clamp(Math.round((years[slot - 1] + years[slot]) / 2));
  }
  function normalizeAnswer(value) {
    return String(value == null ? "" : value).normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/\s*(?:\([^)]*(?:remaster|remix|live|feat\.?|ft\.?|featuring)[^)]*\)|\[[^\]]*(?:remaster|remix|live|feat\.?|ft\.?|featuring)[^\]]*\])\s*/g, " ")
      .replace(/\s+-\s+[^]*(?:remaster|remix|live).*$/g, "")
      .replace(/\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|remix|live)(?:\s+.*)?$/g, "")
      .replace(/\b(?:feat\.?|ft\.?|featuring)\b.*$/g, "")
      .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/).filter(word => word && !["the", "a", "an"].includes(word)).join(" ");
  }
  function compactAnswer(value) {
    return String(value == null ? "" : value).normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
  }
  function distance(a, b) {
    const row = Array.from({length: b.length + 1}, (_, i) => i);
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
  function answerMatches(answer, expected) {
    const a = normalizeAnswer(answer), b = normalizeAnswer(expected);
    if (!a || !b) return false;
    const compactA = a.replace(/\s/g, ""), compactB = b.replace(/\s/g, "");
    const rawCompactA = compactAnswer(answer), rawCompactB = compactAnswer(expected);
    if (rawCompactA && rawCompactA === rawCompactB) return true;
    if (compactA === compactB) return true;
    const initials = text => text.split(" ").filter(word => !["and", "of"].includes(word)).map(word => word[0]).join("");
    if ((b.split(" ").length > 1 && compactA.length >= 2 && compactA === initials(b)) ||
        (a.split(" ").length > 1 && compactB.length >= 2 && compactB === initials(a))) return true;
    const wordsA = a.split(" ").filter(word => !["and", "of"].includes(word));
    const wordsB = b.split(" ").filter(word => !["and", "of"].includes(word));
    const partial = (guess, answer) => {
      if (guess.length >= answer.length) return false;
      let cursor = 0, matched = 0, distinctive = false;
      for (const word of guess) {
        let found = -1;
        for (let i = cursor; i < answer.length; i++) {
          const candidate = answer[i], size = Math.max(word.length, candidate.length);
          if (candidate === word || (size >= 4 && 1 - distance(word, candidate) / size >= 0.75)) {
            found = i; break;
          }
        }
        if (found < 0) return false;
        cursor = found + 1; matched++;
        if (word.length >= 5) distinctive = true;
      }
      return matched >= 2 || (matched === 1 && distinctive && cursor < answer.length);
    };
    if (partial(wordsA, wordsB) || partial(wordsB, wordsA)) return true;
    if ((wordsA.length === 1 && wordsA[0].length >= 7 && wordsB.includes(wordsA[0])) ||
        (wordsB.length === 1 && wordsB[0].length >= 7 && wordsA.includes(wordsB[0]))) return true;
    const shorterWords = wordsA.length <= wordsB.length ? wordsA : wordsB;
    const longerWords = wordsA.length <= wordsB.length ? wordsB : wordsA;
    if (shorterWords.length >= 2 && shorterWords.length / longerWords.length >= 0.75 &&
        shorterWords.every(word => longerWords.includes(word))) return true;
    const short = Math.min(compactA.length, compactB.length), long = Math.max(compactA.length, compactB.length);
    if (wordsA.length >= 2 && wordsA.length === wordsB.length &&
        wordsA.some((word, i) => {
          const other = wordsB[i], size = Math.max(word.length, other.length);
          return size >= 4 && 1 - distance(word, other) / size <= 0.75;
        })) return false;
    if (wordsA.length === 1 && wordsB.length === 1) {
      const size = Math.max(wordsA[0].length, wordsB[0].length);
      if (size >= 4 && 1 - distance(wordsA[0], wordsB[0]) / size <= 0.75) return false;
    }
    const rawSize = Math.max(rawCompactA.length, rawCompactB.length);
    if (rawSize >= 4 && 1 - distance(rawCompactA, rawCompactB) / rawSize >= 0.75) return true;
    if (short < 5) return false;
    if (short >= 4 && short / long >= 0.65 && (compactA.includes(compactB) || compactB.includes(compactA))) return true;
    return short >= 4 && 1 - distance(compactA, compactB) / long >= 0.75;
  }
  function reveal(state, title, artist, yearGuess) {
    playing(state);
    assert(state.pending && state.pending.slot !== null, "Choose a slot first");
    const pending = state.pending, before = state.timeline.length;
    const time = fits(state.timeline, pending.card, pending.slot) ? 1 : 0;
    const song = answerMatches(title, pending.card.title) ? 1 : 0;
    const performer = answerMatches(artist, pending.card.artist) ? 1 : 0;
    const year = String(yearGuess == null ? "" : yearGuess).trim() === String(pending.card.year) ? 1 : 0;
    const yearDistance = Number.isFinite(Number(yearGuess)) ? Math.abs(Number(yearGuess) - pending.card.year) : null;
    if (time) state.timeline.splice(pending.slot, 0, pending.card);
    else { state.discard.push(pending.card); state.wrong.push(pending.card); }
    state.score += time + year + performer + song;
    state.pending = null;
    return {correct: !!time, card: copy(pending.card), time, year, yearDistance, artist: performer, song,
      points: time + year + performer + song, milestone: before < 10 && state.timeline.length >= 10};
  }
  return {setup, draw, skip, place, defaultYear, reveal, answerMatches, normalizeAnswer};
});
