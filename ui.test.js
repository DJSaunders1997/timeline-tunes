"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const GameLogic = require("./logic");

function harness({storage = new Map(), blocked = false, throwOpen = false, denyStorage = false, unsafe = false, targetCards = 10} = {}) {
  const callbacks = {}, inputs = Array.from({length: 10}, (_, i) => ({value: i === 0 ? "Alice" : i === 1 ? "Bob" : ""}));
  const root = {innerHTML: "", addEventListener(type, fn) { callbacks[type] = fn; }};
  let submit, currentGame;
  const form = {addEventListener(type, fn) { if (type === "submit") submit = fn; }};
  const setupError = {textContent: ""};
  const document = {getElementById(id) {
    if (id === "app") return root;
    if (id === "setup") return form;
    if (id === "setup-error") return setupError;
    if (/^name\d+$/.test(id)) return inputs[Number(id.slice(4))];
    return null;
  }};
  const cards = Array.from({length: 20}, (_, i) => ({
    title: unsafe ? `<img src=x onerror=alert(${i})>` : `HiddenTitle${i}`,
    artist: `Artist${i}`, year: 1960 + i
  }));
  const logic = {...GameLogic, setup(names, deck) {
    currentGame = GameLogic.setup(names, deck, {random: () => 0, targetCards});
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
    open(...args) { opened.push(args); if (throwOpen) throw new Error("blocked"); return blocked ? null : {}; }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("./app.js"), "utf8"), {
    document, window, GameLogic: logic, encodeURIComponent
  });
  const click = (action, data = {}) => callbacks.click({
    target: {closest() { return {dataset: {action, ...data}}; }}
  });
  const input = (id, value) => callbacks.input({target: {id, value}});
  const start = () => submit({preventDefault() {}});
  return {root, inputs, start, click, input, opened, storage, state: () => currentGame};
}

test("setup has a two-to-ten stepper, optional names, and no instructions or footer", () => {
  const h = harness();
  assert.match(h.root.innerHTML, /Timeline/);
  assert.match(h.root.innerHTML, /2 players/);
  assert.match(h.root.innerHTML, /data-action="count-down"/);
  assert.match(h.root.innerHTML, /data-action="count-up"/);
  assert.match(h.root.innerHTML, /placeholder="Player 1"/);
  assert.match(h.root.innerHTML, /placeholder="Player 2"/);
  assert.doesNotMatch(h.root.innerHTML, /data-action="continue"/);
  assert.doesNotMatch(h.root.innerHTML, /placeholder="Player 3"/);
  assert.doesNotMatch(h.root.innerHTML, /auto-open|How to play|<footer|DJ mode/i);
  h.click("count-up");
  assert.match(h.root.innerHTML, /3 players/);
  assert.match(h.root.innerHTML, /placeholder="Player 3"/);
  for (let i = 0; i < 20; i++) h.click("count-up");
  assert.match(h.root.innerHTML, /10 players/);
  for (let i = 0; i < 20; i++) h.click("count-down");
  assert.match(h.root.innerHTML, /2 players/);
});
test("empty names get player defaults", () => {
  const h = harness(); h.inputs[0].value = ""; h.inputs[1].value = ""; h.start();
  assert.equal(h.state().players[0].name, "Player 1");
  assert.equal(h.state().players[1].name, "Player 2");
});
test("turn starts with only active timeline, compact scores, and closed Tokens", () => {
  const h = harness(); h.start();
  const s = h.state(), hidden = s.pending.card;
  assert.match(h.root.innerHTML, /Alice's turn/);
  assert.match(h.root.innerHTML, /Bob 1\/10/);
  assert.match(h.root.innerHTML, /data-action="play"/);
  assert.match(h.root.innerHTML, /data-action="tokens" aria-expanded="false"/);
  assert.doesNotMatch(h.root.innerHTML, /data-action="skip"|data-action="buy"|YouTube/);
  assert.ok(!h.root.innerHTML.includes(hidden.title));
  assert.ok(!h.root.innerHTML.includes(hidden.artist));
  assert.equal(h.opened.length, 0);
});
test("play opens Spotify synchronously and displays slots even if blocked", () => {
  for (const options of [{}, {blocked: true}, {throwOpen: true}]) {
    const h = harness(options); h.start();
    const s = h.state(), hidden = s.pending.card, year = s.players[0].timeline[0].year;
    h.click("play");
    assert.equal(h.opened.length, 1);
    assert.equal(h.opened[0][0], `https://open.spotify.com/search/${encodeURIComponent(`${hidden.title} ${hidden.artist}`)}`);
    assert.equal(h.opened[0][1], "_blank");
    assert.match(h.root.innerHTML, /Where does it go\?/);
    assert.ok(h.root.innerHTML.includes(`Before ${year}`));
    assert.ok(h.root.innerHTML.includes(`After ${year}`));
    assert.ok(!h.root.innerHTML.includes(hidden.title));
    assert.ok(!h.root.innerHTML.includes(hidden.artist));
  }
});
test("slot then Reveal shows the answer and Next player advances", () => {
  const h = harness(); h.start(); const hidden = h.state().pending.card;
  h.click("play"); h.click("slot", {slot: "0"});
  assert.match(h.root.innerHTML, /data-action="reveal"/);
  assert.ok(!h.root.innerHTML.includes(hidden.title));
  h.click("reveal");
  assert.ok(h.root.innerHTML.includes(hidden.title));
  assert.ok(h.root.innerHTML.includes(hidden.artist));
  assert.ok(h.root.innerHTML.includes(String(hidden.year)));
  assert.match(h.root.innerHTML, /data-action="next"/);
  h.click("next");
  assert.match(h.root.innerHTML, /Bob's turn/);
  assert.match(h.root.innerHTML, /aria-expanded="false"/);
});
test("timeline slot labels include neighbouring years", () => {
  const h = harness(); h.start();
  h.state().players[0].timeline = [
    {year: 1975, title: "First", artist: "A"},
    {year: 1989, title: "Second", artist: "B"}
  ];
  h.click("play");
  assert.match(h.root.innerHTML, /Before 1975/);
  assert.match(h.root.innerHTML, /Between 1975–1989/);
  assert.match(h.root.innerHTML, /After 1989/);
});
test("Tokens opens and closes, with fallback search hidden until opened", () => {
  const h = harness(); h.start();
  h.click("tokens");
  assert.match(h.root.innerHTML, /aria-expanded="true"/);
  assert.match(h.root.innerHTML, /Skip · 1/);
  assert.match(h.root.innerHTML, /YouTube Music/);
  assert.match(h.root.innerHTML, /Spotify ↗/);
  h.click("cancel");
  assert.doesNotMatch(h.root.innerHTML, /YouTube Music/);
});
test("skip spends a token and opens the new song on the same click", () => {
  const h = harness(); h.start(); const before = h.state().pending.card;
  h.click("tokens"); h.click("skip");
  const after = h.state().pending.card;
  assert.notEqual(after.id, before.id);
  assert.equal(h.state().players[0].tokens, 1);
  assert.equal(h.opened.length, 1);
  assert.equal(h.opened[0][0], `https://open.spotify.com/search/${encodeURIComponent(`${after.title} ${after.artist}`)}`);
  assert.match(h.root.innerHTML, /Where does it go\?/);
  assert.doesNotMatch(h.root.innerHTML, /YouTube Music/);
});
test("Name it is staged, cancellable, and awards a token only at reveal", () => {
  const h = harness(); h.start(); const card = h.state().pending.card;
  h.click("tokens"); h.click("guess");
  assert.match(h.root.innerHTML, /Song title\?/);
  h.input("guess-title", card.title); h.click("name-next");
  assert.match(h.root.innerHTML, /Artist\?/);
  h.input("guess-artist", card.artist); h.click("name-done");
  assert.equal(h.state().players[0].tokens, 2);
  h.click("play"); h.click("slot", {slot: "0"}); h.click("reveal");
  assert.equal(h.state().players[0].tokens, 3);
  assert.match(h.root.innerHTML, /\+1 token/);
});
test("cancelling an incomplete name guess discards it", () => {
  const h = harness(); h.start(); const card = h.state().pending.card;
  h.click("tokens"); h.click("guess"); h.input("guess-title", card.title);
  h.click("name-next"); h.input("guess-artist", card.artist); h.click("cancel");
  h.click("play"); h.click("slot", {slot: "0"}); h.click("reveal");
  assert.equal(h.state().players[0].tokens, 2);
});
test("challenge is staged, charges the challenger, and rejects the same slot", () => {
  const h = harness(); h.start(); h.click("play"); h.click("slot", {slot: "0"});
  h.click("tokens"); h.click("challenge");
  assert.match(h.root.innerHTML, /Who's challenging\?/);
  h.click("challenge-player", {player: "1"});
  assert.match(h.root.innerHTML, /Choose a different slot/);
  assert.match(h.root.innerHTML, /data-action="challenge-slot"/);
  h.click("challenge-slot", {slot: "1"});
  assert.equal(h.state().players[1].tokens, 1);
  assert.equal(h.state().pending.challenge.index, 1);
  assert.match(h.root.innerHTML, /data-action="reveal"/);
});
test("buy places a revealed card and wins immediately at the target", () => {
  const h = harness({targetCards: 2}); h.start(); h.state().players[0].tokens = 3;
  h.click("tokens"); h.click("buy");
  assert.equal(h.state().phase, "won");
  assert.match(h.root.innerHTML, /Alice!/);
  assert.match(h.root.innerHTML, /Play again/);
});
test("buy shows the revealed card before returning to the same turn", () => {
  const h = harness(); h.start(); h.state().players[0].tokens = 3;
  h.click("tokens"); h.click("buy");
  assert.equal(h.state().players[0].tokens, 0);
  assert.equal(h.state().players[0].timeline.length, 2);
  assert.match(h.root.innerHTML, /aria-label="Bought card"/);
  h.click("cancel");
  assert.match(h.root.innerHTML, /Alice's turn/);
  assert.doesNotMatch(h.root.innerHTML, /aria-label="Bought card"/);
});
test("unfinished games can be continued without opening Spotify", () => {
  const storage = new Map();
  const a = harness({storage}); a.start(); a.click("play"); a.click("slot", {slot: "0"});
  const b = harness({storage});
  assert.match(b.root.innerHTML, /data-action="continue"/);
  b.click("continue");
  assert.match(b.root.innerHTML, /Alice's turn/);
  assert.match(b.root.innerHTML, /data-action="reveal"/);
  assert.equal(b.opened.length, 0);
});
test("Continue restores a result and next player", () => {
  const storage = new Map(), a = harness({storage});
  a.start(); a.click("play"); a.click("slot", {slot: "0"}); a.click("reveal");
  const b = harness({storage}); b.click("continue");
  assert.match(b.root.innerHTML, /Next player/);
  b.click("next");
  assert.match(b.root.innerHTML, /Bob's turn/);
});
test("unavailable storage does not prevent play", () => {
  const h = harness({denyStorage: true}); h.start(); h.click("play");
  assert.match(h.root.innerHTML, /Where does it go\?/);
  h.click("slot", {slot: "0"}); h.click("reveal");
  assert.match(h.root.innerHTML, /Next player/);
});
test("result escapes untrusted metadata", () => {
  const h = harness({unsafe: true}); h.start(); h.click("play");
  h.click("slot", {slot: "0"}); h.click("reveal");
  assert.doesNotMatch(h.root.innerHTML, /<img/i);
  assert.match(h.root.innerHTML, /&lt;img/);
});
