"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const G = require("./logic");
const card = (year, id = String(year)) => ({ id, year, title: "Test Song", artist: "Test Artist" });
const make = (options = {}) => G.setup(["Alex", "Sam"], Array.from({length: 15}, (_, i) => card(1900 + i, `id${i}`)), {random: () => 0, ...options});
function pending(s, year = 2000) {
  G.draw(s);
  s.pending.card = card(year, "pending");
  s.players[0].timeline = [card(1990, "old"), card(2010, "new")];
}
test("setup validates player counts and names", () => {
  assert.throws(() => G.setup(["A"], [card(1)]), /2–10/);
  assert.throws(() => make().constructor && G.setup(["A", "A"], [card(1), card(2)]), /unique/);
  const s = make();
  assert.equal(s.targetCards, 10); assert.equal(s.players[0].tokens, 2);
  assert.equal(s.players[0].timeline.length, 1);
  assert.equal(G.setup(["美咲", "太郎"], [card(1), card(2), card(3)]).players.length, 2);
});
test("ten players receive starting cards", () => {
  const s = G.setup(Array.from({length: 10}, (_, i) => `P${i}`), Array.from({length: 11}, (_, i) => card(i)));
  assert.equal(s.players.length, 10); assert.ok(s.players.every(p => p.timeline.length === 1));
});
test("correct placement keeps card without awarding token", () => {
  const s = make(); pending(s); G.place(s, 0, 1);
  assert.equal(s.players[0].timeline.length, 2);
  assert.equal(G.reveal(s).correct, true);
  assert.deepEqual(s.players[0].timeline.map(c => c.year), [1990, 2000, 2010]);
  assert.equal(s.players[0].tokens, 2); assert.equal(s.currentPlayer, 1);
});
test("wrong placement discards card", () => {
  const s = make(); pending(s); G.place(s, 0, 0);
  const r = G.reveal(s); assert.equal(r.correct, false); assert.equal(r.stolen, false);
  assert.equal(s.discard.at(-1).id, "pending"); assert.equal(s.players[0].timeline.length, 2);
});
test("same-year slots are legal on both sides", () => {
  const s = make(); pending(s, 1990);
  assert.equal(G.validate(s, 0, 0), true); assert.equal(G.validate(s, 0, 1), true);
});
test("skip costs one and draws for same player", () => {
  const s = make(); pending(s); G.skip(s);
  assert.equal(s.players[0].tokens, 1); assert.equal(s.currentPlayer, 0);
  assert.notEqual(s.pending.card.id, "pending"); assert.equal(s.discard.at(-1).id, "pending");
});
test("buy places a separate card in sorted order and costs three", () => {
  const s = make(); pending(s); s.players[0].tokens = 5;
  const bought = G.buy(s);
  assert.equal(s.players[0].tokens, 2); assert.equal(s.pending.card.id, "pending");
  assert.ok(s.players[0].timeline.some(c => c.id === bought.id));
  assert.deepEqual(s.players[0].timeline.map(c => c.year), [...s.players[0].timeline.map(c => c.year)].sort((a,b) => a-b));
  assert.throws(() => G.buy(s), /per turn/);
  G.skip(s); assert.throws(() => G.buy(s), /per turn/);
});
test("buy after placement is rejected", () => {
  const s = make(); pending(s); s.players[0].tokens = 3; G.place(s, 0, 1);
  assert.throws(() => G.buy(s), /before placing/);
});
test("challenge steals only when active slot wrong and alternative right", () => {
  const s = make(); pending(s); G.place(s, 0, 0); G.challenge(s, 1, 0, 1);
  assert.equal(s.players[1].tokens, 1); assert.throws(() => G.challenge(s, 1, 0, 2), /one challenge/);
  const r = G.reveal(s); assert.equal(r.correct, false); assert.equal(r.stolen, true);
  assert.equal(s.players[0].timeline.length, 2);
  assert.ok(s.players[1].timeline.some(c => c.id === "pending"));
  assert.deepEqual(s.players[1].timeline.map(c => c.year), [...s.players[1].timeline.map(c => c.year)].sort((a,b)=>a-b));
});
test("correct active placement defeats a challenge", () => {
  const s = make(); pending(s); G.place(s, 0, 1); G.challenge(s, 1, 0, 0);
  const r = G.reveal(s); assert.equal(r.correct, true); assert.equal(r.stolen, false);
  assert.ok(s.players[0].timeline.some(c => c.id === "pending")); assert.equal(s.players[1].timeline.length, 1);
});
test("wrong placement and wrong challenge discard", () => {
  const s = make(); pending(s); G.place(s, 0, 0); G.challenge(s, 1, 0, 2);
  const r = G.reveal(s); assert.equal(r.stolen, false); assert.equal(s.discard.at(-1).id, "pending");
});
test("only other player can challenge a different slot with a token", () => {
  const s = make(); pending(s); G.place(s, 0, 0);
  assert.throws(() => G.challenge(s, 0, 0, 1), /cannot challenge/);
  assert.throws(() => G.challenge(s, 1, 0, 0), /alternate/);
  s.players[1].tokens = 0; assert.throws(() => G.challenge(s, 1, 0, 1), /costs/);
});
test("fuzzy matching, cap, and one guess per song", () => {
  const s = make(); pending(s); s.players[0].tokens = 5;
  const result = G.guess(s, 0, "Test Son", "Test Artist");
  assert.equal(result.correct, true); assert.equal(result.tokenAwarded, false);
  assert.equal(s.players[0].tokens, 5); assert.throws(() => G.guess(s, 0, "Test Song", "Test Artist"), /already/);
  assert.equal(G.answerMatches("Beyonce", "Beyoncé"), true);
  assert.equal(G.answerMatches("", ""), false);
});
test("incorrect guess earns no token", () => {
  const s = make(); pending(s); assert.equal(G.guess(s, 0, "wrong", "Test Artist").correct, false);
  assert.equal(s.players[0].tokens, 2);
});
test("correct guess reports an actually awarded token", () => {
  const s = make(); pending(s); const guess = G.guess(s, 0, "Test Song", "Test Artist");
  assert.equal(guess.tokenAwarded, true); assert.equal(s.players[0].tokens, 3);
});
test("buy wins immediately", () => {
  const s = make({targetCards: 3}); pending(s); s.players[0].tokens = 3;
  G.buy(s); assert.equal(s.phase, "won"); assert.equal(s.winner, 0);
});
test("correct placement wins immediately", () => {
  const s = make({targetCards: 3}); pending(s); G.place(s, 0, 1);
  G.reveal(s); assert.equal(s.phase, "won"); assert.equal(s.winner, 0);
});
test("steal wins immediately", () => {
  const s = make({targetCards: 3}); pending(s); s.players[1].timeline.push(card(1950, "extra"));
  G.place(s, 0, 0); G.challenge(s, 1, 0, 1);
  G.reveal(s); assert.equal(s.phase, "won"); assert.equal(s.winner, 1);
});
test("last card resolves before exhaustion and leaders win", () => {
  const s = make(); pending(s); s.deck = []; G.endByExhaustion(s);
  assert.equal(s.phase, "playing"); G.place(s, 0, 1); G.reveal(s);
  assert.equal(s.phase, "ended"); assert.equal(s.winner, 0);
});
test("exhausted deck can end in a tie", () => {
  const s = G.setup(["A", "B"], [card(1), card(2)]);
  assert.equal(s.phase, "ended"); assert.deepEqual(s.tied, [0,1]);
});
test("DJ metadata is hidden, deliberately shown, then hidden again", () => {
  const s = make(); pending(s);
  assert.equal(G.djDetails(s), null);
  G.showDJ(s);
  assert.deepEqual(G.djDetails(s), {title: "Test Song", artist: "Test Artist", storeUrl: undefined, spotifyUrl: undefined, youtubeUrl: undefined});
  assert.equal("year" in G.djDetails(s), false);
  assert.throws(() => G.place(s, 0, 1), /Hide the DJ screen/);
  G.hideDJ(s);
  assert.equal(G.djDetails(s), null);
  G.place(s, 0, 1);
  assert.equal(G.reveal(s).card.id, "pending");
  assert.equal(G.djDetails(s), null);
});
test("DJ visibility resets when skipping and between turns", () => {
  const s = make(); pending(s); G.showDJ(s); G.hideDJ(s); G.skip(s);
  assert.equal(G.djDetails(s), null); assert.equal(s.pending.djVisible, false);
  G.showDJ(s); G.hideDJ(s); G.place(s, 0, 0); G.reveal(s); G.draw(s);
  assert.equal(G.djDetails(s), null); assert.equal(s.pending.djVisible, false);
});
