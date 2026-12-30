"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const G = require("./logic");
const card = (year, id = String(year)) => ({id, year, title: "Bohemian Rhapsody", artist: "The Beatles"});
const make = () => G.setup(Array.from({length: 16}, (_, i) => card(1900 + i, `id${i}`)), {random: () => 0});
function pending(s, year = 2000) {
  G.draw(s);
  s.pending.card = card(year, "pending");
  s.timeline = [card(1990, "old"), card(2010, "new")];
}
test("co-op starts with one shared card and zero points", () => {
  const s = make();
  assert.equal(s.timeline.length, 1); assert.equal(s.score, 0);
  assert.equal(s.phase, "playing"); assert.equal("players" in s, false);
  assert.equal("tokens" in s, false);
});
test("correct placement and two correct names score three", () => {
  const s = make(); pending(s); G.place(s, 1);
  const r = G.reveal(s, "bohemian rapsody", "beatles");
  assert.equal(r.time, 1); assert.equal(r.artist, 1); assert.equal(r.song, 1);
  assert.equal(r.points, 3); assert.equal(s.score, 3);
  assert.deepEqual(s.timeline.map(c => c.year), [1990, 2000, 2010]);
});
test("correct time only scores one and blank names have no penalty", () => {
  const s = make(); pending(s); G.place(s, 1); const r = G.reveal(s, "", "");
  assert.equal(r.points, 1); assert.equal(r.artist, 0); assert.equal(r.song, 0);
});
test("incorrect placement discards while correct names can earn two points", () => {
  const s = make(); pending(s); G.place(s, 0);
  const r = G.reveal(s, "Bohemian Rhapsody", "Beatles");
  assert.equal(r.time, 0); assert.equal(r.points, 2);
  assert.equal(s.timeline.length, 2); assert.equal(s.discard.at(-1).id, "pending");
});
test("wrong placement with blank guesses scores zero and game continues", () => {
  const s = make(); pending(s); G.place(s, 0); const r = G.reveal(s, "", "");
  assert.equal(r.points, 0); assert.equal(s.score, 0); assert.equal(s.phase, "playing");
  assert.ok(G.draw(s));
});
test("repeated wrong placements at zero points never end the game", () => {
  const s = make();
  for (let i = 0; i < 8; i++) {
    if (!s.pending) G.draw(s);
    s.pending.card.year = 3000;
    G.place(s, 0);
    G.reveal(s, "", "");
    assert.equal(s.score, 0);
    assert.equal(s.phase, "playing");
  }
});
test("all eight time, artist and title combinations score independently", () => {
  for (const time of [0, 1]) for (const artist of [0, 1]) for (const song of [0, 1]) {
    const s = make(); pending(s); G.place(s, time ? 1 : 0);
    const r = G.reveal(s, song ? "Bohemian Rhapsody" : "", artist ? "Beatles" : "");
    assert.equal(r.time, time); assert.equal(r.artist, artist); assert.equal(r.song, song);
    assert.equal(r.points, time + artist + song);
    assert.equal(s.score, time + artist + song);
  }
});
test("same year fits on either side", () => {
  for (const slot of [0, 1]) {
    const s = make(); pending(s, 1990); G.place(s, slot);
    assert.equal(G.reveal(s, "", "").time, 1);
  }
});
test("points add across songs without an end condition", () => {
  const s = make(); pending(s); G.place(s, 1); G.reveal(s, "", "");
  G.draw(s); G.place(s, 0); G.reveal(s, "Bohemian Rhapsody", "The Beatles");
  assert.equal(s.score, 4); assert.equal(s.phase, "playing");
});
test("ten cards is a one-time milestone and eleven continues", () => {
  const s = make(); G.draw(s);
  s.timeline = Array.from({length: 9}, (_, i) => card(1900 + i, `t${i}`));
  s.pending.card = card(2000, "tenth"); G.place(s, 9);
  assert.equal(G.reveal(s, "", "").milestone, true);
  assert.equal(s.timeline.length, 10); assert.equal(s.phase, "playing");
  G.draw(s); s.pending.card = card(2001, "eleventh"); G.place(s, 10);
  assert.equal(G.reveal(s, "", "").milestone, false);
  assert.equal(s.timeline.length, 11); assert.equal(s.phase, "playing");
});
test("free skip discards and draws replacement without changing points", () => {
  const s = make(); G.draw(s); const first = s.pending.card.id;
  const replacement = G.skip(s, () => 0);
  assert.notEqual(replacement.id, first); assert.equal(s.discard.at(-1).id, first);
  assert.equal(s.score, 0); assert.equal(s.timeline.length, 1);
});
test("discard pile reshuffles when the deck is exhausted", () => {
  const s = make(); G.draw(s); s.deck = []; s.discard = [card(1950, "discard")];
  const old = s.pending.card.id; const replacement = G.skip(s, () => 0);
  assert.ok([old, "discard"].includes(replacement.id));
  assert.equal(s.phase, "playing"); assert.equal(s.discard.length, 0);
  assert.equal(s.deck.length, 1);
});
test("the next draw reshuffles a wrongly placed last song", () => {
  const s = make(); pending(s); s.deck = []; G.place(s, 0);
  G.reveal(s, "", "");
  const next = G.draw(s, () => 0);
  assert.equal(next.id, "pending"); assert.equal(s.phase, "playing");
});
test("when every card is kept, recycle songs without ending or removing timeline cards", () => {
  const s = make(); s.deck = []; s.discard = [];
  const before = s.timeline.length, next = G.draw(s);
  assert.ok(next); assert.equal(s.phase, "playing"); assert.equal(s.timeline.length, before);
});
test("invalid slots and repeated draws are rejected", () => {
  const s = make(); G.draw(s);
  assert.throws(() => G.draw(s), /already pending/);
  assert.throws(() => G.place(s, -1), /Invalid slot/);
  assert.throws(() => G.reveal(s, "", ""), /Choose a slot/);
});
test("exact year scores one point and wrong or blank year does not", () => {
  const s = make(); G.draw(s); G.place(s, 1);
  const card = s.pending.card;
  assert.equal(G.reveal(s, "", "", String(card.year)).year, 1);
  G.draw(s); G.place(s, 1);
  const next = s.pending.card;
  assert.equal(G.reveal(s, "", "", String(next.year + 1)).year, 0);
});
test("year slider defaults to before, between, and after slot midpoints", () => {
  const timeline = [{year: 1965}, {year: 1976}, {year: 1989}];
  assert.equal(G.defaultYear(timeline, 0), 1962);
  assert.equal(G.defaultYear(timeline, 1), 1971);
  assert.equal(G.defaultYear(timeline, 2), 1983);
  assert.equal(G.defaultYear(timeline, 3), 1992);
  assert.equal(G.defaultYear([{year: 1960}], 0), 1960);
  assert.equal(G.defaultYear([{year: 2025}], 1), 2025);
});
test("near-miss year distances have exact boundaries", () => {
  const s = make();
  for (const [guess, expected] of [[2000, 0], [1998, 2], [1997, 3], [1995, 5], [1994, 6]]) {
    G.draw(s); s.pending.card = card(2000, `near-${guess}`); G.place(s, 1);
    assert.equal(G.reveal(s, "", "", guess).yearDistance, expected);
  }
});
for (const [given, expected] of [
  ["pokerface", "Poker Face"], ["beatles", "The Beatles"],
  ["bohemian", "Bohemian Rhapsody"],
  ["bohemian rapsody", "Bohemian Rhapsody"], ["beyonce", "Beyoncé"],
  ["red hot chili", "Red Hot Chili Peppers"], ["RHCP", "Red Hot Chili Peppers"],
  ["earth wind and fire", "Earth, Wind & Fire"], ["rihanna", "Rihanna featuring Calvin Harris"],
  ["dog days", "Dog Days Are Over"], ["florence", "Florence + The Machine"],
  ["aha", "a-ha"], ["a ha", "a-ha"], ["rem", "R.E.M."],
  ["florence and the machine", "Florence + The Machine"], ["pink", "P!nk"],
  ["acdc", "AC/DC"],
  ["Africa", "Africa (2018 Remaster)"], ["Hello", "Hello - Live at Wembley"],
  ["Hello", "Hello Live at Wembley"], ["Africa", "Africa 2018 Remaster"]
]) test(`fuzzy accepts ${given}`, () => assert.equal(G.answerMatches(given, expected), true));
for (const [given, expected] of [
  ["", "Poker Face"], ["Nirvana", "Beyoncé"], ["Wonderwall", "Bohemian Rhapsody"],
  ["Queen", "Dancing Queen"], ["Africa", "Poker Face"], ["Poker Game", "Poker Face"],
  ["Blur", "Blue"], ["love", "Love Is All Around"], ["dog night", "Dog Days Are Over"]
]) test(`fuzzy rejects ${given || "blank"} vs ${expected}`, () => assert.equal(G.answerMatches(given, expected), false));

test("style filters deck by era", () => {
  const cards = [1965, 1989, 1990, 2025].map((year, i) => ({id: String(i), title: "T", artist: "A", year}));
  const classics = G.setup(cards, {style: "classics", random: () => 0});
  assert.ok([classics.timeline[0], ...classics.deck].every(c => c.year < 1990));
  const newer = G.setup(cards, {style: "newer", random: () => 0});
  assert.ok([newer.timeline[0], ...newer.deck].every(c => c.year >= 1990));
});
