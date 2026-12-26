"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const GameLogic = require("./logic");

function harness({storage = new Map(), blocked = false, throwOpen = false, denyStorage = false, direct = null} = {}) {
  const callbacks = {};
  const timers = [];
  const root = {innerHTML: "", addEventListener(type, fn) { callbacks[type] = fn; }};
  let currentGame;
  const document = {hidden: false, getElementById(id) { return id === "app" ? root : null; },
    addEventListener(type, fn) { callbacks[`document:${type}`] = fn; }};
  const cards = Array.from({length: 20}, (_, i) => ({
    title: `HiddenTitle${i}`, artist: `Artist${i}`, year: 1960 + i,
    ...(direct ? {spotifyTrackUrl: direct} : {})
  }));
  const logic = {...GameLogic, setup(deck, options) {
    currentGame = GameLogic.setup(deck, {...options, random: () => 0});
    return currentGame;
  }};
  const opened = [];
  const window = {
    DECK: cards,
    localStorage: {
      getItem(key) { if (denyStorage) throw new Error("storage denied"); return storage.has(key) ? storage.get(key) : null; },
      setItem(key, value) { if (denyStorage) throw new Error("storage denied"); storage.set(key, value); },
      removeItem(key) { if (denyStorage) throw new Error("storage denied"); storage.delete(key); }
    },
    open(...args) { opened.push(args); if (throwOpen) throw new Error("blocked"); if (blocked) return null;
      return {closed: false, close() { this.closed = true; }}; },
    focus() { opened.focused = true; },
    location: {href: "", assign(url) { this.href = url; }}
  };
  const setTimeout = (fn, delay) => { timers.push({fn, delay}); return timers.length; };
  vm.runInNewContext(fs.readFileSync(require.resolve("./app.js"), "utf8"), {
    document, window, GameLogic: logic, encodeURIComponent, setTimeout
  });
  const click = (action, data = {}) => callbacks.click({
    target: {closest() { return {dataset: {action, ...data}}; }}
  });
  const input = (id, value) => callbacks.input({target: {id, value}});
  return {root, click, input, opened, storage, state: () => currentGame, timers, document, callbacks, window};
}

test("setup is co-op only and ignores the old multiplayer save", () => {
  const storage = new Map([
    ["timeline-tunes-game-v1", JSON.stringify({version: 1, game: {players: [{}, {}]}})],
    ["timeline-tunes-coop-v1", JSON.stringify({version: 1, game: {timeline: [], tokens: 5}})]
  ]);
  const h = harness({storage});
  assert.match(h.root.innerHTML, /Timeline/);
  assert.match(h.root.innerHTML, /data-action="start"/);
  assert.doesNotMatch(h.root.innerHTML, /player|names|count|continue|tokens|challenge/i);
});
test("co-op starts with zero points, one shared card and no player UI", () => {
  const h = harness(); h.click("start");
  assert.match(h.root.innerHTML, /0 pts · 1 card/);
  assert.match(h.root.innerHTML, /data-action="play"/);
  assert.match(h.root.innerHTML, /Skip song/);
  assert.doesNotMatch(h.root.innerHTML, /player|turn|tokens|challenge|buy card/i);
  assert.doesNotMatch(h.root.innerHTML, /Song\?|Artist\?/);
  assert.ok(!h.root.innerHTML.includes(h.state().pending.card.title));
  assert.equal(h.opened.length, 0);
});
test("Play opens a validated direct track URL on the click", () => {
  const direct = "https://open.spotify.com/track/1234567890123456789012";
  const h = harness({direct}); h.click("start"); h.click("play");
  assert.equal(h.opened.length, 0); assert.equal(h.window.location.href, direct);
  assert.match(h.root.innerHTML, /Where does it go\?/);
  assert.ok(!h.root.innerHTML.includes(h.state().pending.card.title));
});
test("unresolved or unsafe URLs fall back to Spotify search", () => {
  for (const direct of [null, "https://evil.example/track/1234567890123456789012"]) {
    const h = harness({direct}); h.click("start");
    const card = h.state().pending.card;
    h.click("play");
    assert.equal(h.opened[0][0], `https://open.spotify.com/search/${encodeURIComponent(`${card.title} ${card.artist}`)}`);
  }
});
test("blocked popup shows small Spotify and YouTube fallback links", () => {
  for (const options of [{blocked: true}, {throwOpen: true}]) {
    const h = harness(options); h.click("start"); h.click("play");
    assert.match(h.root.innerHTML, /Spotify ↗/);
    assert.match(h.root.innerHTML, /YouTube Music ↗/);
  }
});
test("slot labels include years and guessing inputs appear only after choosing", () => {
  const h = harness(); h.click("start");
  h.state().timeline = [{year: 1975, title: "First", artist: "A"}, {year: 1989, title: "Second", artist: "B"}];
  h.click("play");
  assert.match(h.root.innerHTML, /← 1975/);
  assert.match(h.root.innerHTML, /1975–1989/);
  assert.match(h.root.innerHTML, /1989 →/);
  assert.doesNotMatch(h.root.innerHTML, /Song\?|Artist\?/);
  h.click("slot", {slot: "0"});
  assert.match(h.root.innerHTML, /Song\?/);
  assert.match(h.root.innerHTML, /Artist\?/);
  assert.match(h.root.innerHTML, /data-action="reveal"/);
});
test("year wheel shows a centred default and selects tapped years", () => {
  const h = harness(); h.click("start"); h.click("play"); h.click("slot", {slot: "0"});
  assert.match(h.root.innerHTML, /class="year-wheel"/);
  assert.match(h.root.innerHTML, /role="spinbutton"/);
  const year = h.state().pending.card.year;
  h.click("year", {year: "1960"});
  assert.match(h.root.innerHTML, /aria-valuenow="1960"/);
  h.click("year", {year: "2025"});
  assert.match(h.root.innerHTML, /aria-valuenow="2025"/);
});
test("year wheel contains the full range for native multi-year fling", () => {
  const h = harness(); h.click("start"); h.click("play"); h.click("slot", {slot: "0"});
  assert.equal((h.root.innerHTML.match(/class="wheel-year/g) || []).length, 66);
  assert.match(h.root.innerHTML, /data-year="1960"/);
  assert.match(h.root.innerHTML, /data-year="2025"/);
});
test("reveal displays three-point breakdown, then Next song", () => {
  const h = harness(); h.click("start"); const card = h.state().pending.card;
  h.click("play"); h.click("slot", {slot: "1"});
  h.input("guess-title", card.title); h.input("guess-artist", card.artist); h.click("reveal");
  assert.match(h.root.innerHTML, /\+1 time · \+0 year · \+1 artist · \+1 song = 3 pts/);
  assert.match(h.root.innerHTML, new RegExp(`Song: “${card.title}” → ${card.title} ✓`));
  assert.match(h.root.innerHTML, new RegExp(`Artist: “${card.artist}” → ${card.artist} ✓`));
  assert.ok(h.root.innerHTML.includes(card.title));
  assert.match(h.root.innerHTML, /Next song/);
  h.click("next");
  assert.match(h.root.innerHTML, /3 pts · 2 cards/);
  assert.match(h.root.innerHTML, /data-action="play"/);
});
test("wrong placement and partial guesses show the correct breakdown", () => {
  const h = harness(); h.click("start"); const card = h.state().pending.card;
  h.click("play"); h.click("slot", {slot: "0"});
  h.input("guess-title", "unrelated"); h.input("guess-artist", card.artist); h.click("reveal");
  assert.match(h.root.innerHTML, /\+0 time · \+0 year · \+1 artist · \+0 song = 1 pt/);
  assert.equal(h.state().score, 1);
});
test("result shows blank guesses as em dashes", () => {
  const h = harness(); h.click("start"); h.click("play"); h.click("slot", {slot: "1"}); h.click("reveal");
  assert.doesNotMatch(h.root.innerHTML, /Song:|Artist:/);
});
test("free skip opens the replacement directly and leaves points unchanged", () => {
  const direct = "https://open.spotify.com/track/1234567890123456789012";
  const h = harness({direct}); h.click("start"); const before = h.state().pending.card.id;
  h.click("skip");
  assert.notEqual(h.state().pending.card.id, before);
  assert.equal(h.window.location.href, direct); assert.equal(h.state().score, 0);
  assert.match(h.root.innerHTML, /Where does it go\?/);
});
test("ten-card target is a soft milestone and can continue past ten", () => {
  const h = harness(); h.click("start");
  h.state().timeline = Array.from({length: 9}, (_, i) => ({id: `t${i}`, year: 1900 + i, title: "Old", artist: "Old"}));
  h.state().pending.card.year = 2000;
  h.click("play"); h.click("slot", {slot: "9"}); h.click("reveal");
  assert.match(h.root.innerHTML, /10 cards — target hit, keep going\?/);
  assert.match(h.root.innerHTML, /Next song/);
  assert.doesNotMatch(h.root.innerHTML, /You win|Game over/);
  h.click("next");
  assert.match(h.root.innerHTML, /10 cards/);
  assert.equal(h.state().phase, "playing");
});
test("milestone offers a fresh game without requiring it", () => {
  const h = harness(); h.click("start");
  h.state().timeline = Array.from({length: 9}, (_, i) => ({id: `t${i}`, year: 1900 + i, title: "Old", artist: "Old"}));
  h.state().pending.card.year = 2000;
  h.click("play"); h.click("slot", {slot: "9"}); h.click("reveal");
  assert.match(h.root.innerHTML, /data-action="restart"/);
  h.click("restart");
  assert.match(h.root.innerHTML, /0 pts · 1 card/);
});
test("co-op save continues without opening Spotify, even if storage is unavailable", () => {
  const storage = new Map(), a = harness({storage}); a.click("start"); a.click("play"); a.click("slot", {slot: "0"});
  const b = harness({storage}); assert.match(b.root.innerHTML, /Continue/); b.click("continue");
  assert.match(b.root.innerHTML, /data-action="reveal"/); assert.equal(b.opened.length, 0);
  const c = harness({denyStorage: true}); c.click("start"); c.click("play");
  assert.match(c.root.innerHTML, /Where does it go\?/);
});
test("Continue keeps manual links when the popup was blocked", () => {
  const storage = new Map(), a = harness({storage, blocked: true});
  a.click("start"); a.click("play");
  const b = harness({storage}); b.click("continue");
  assert.match(b.root.innerHTML, /Spotify ↗/);
  assert.match(b.root.innerHTML, /YouTube Music ↗/);
  assert.equal(b.opened.length, 0);
});
