"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const GameLogic = require("./logic");

function harness({unsafe = false, spotifyUrl} = {}) {
  const callbacks = {};
  const root = {
    innerHTML: "",
    addEventListener(type, fn) { callbacks[type] = fn; }
  };
  const inputs = [{value: "Alice"}, {value: "Bob"}];
  const names = {innerHTML: "", querySelectorAll: () => inputs};
  const count = {value: "2", addEventListener() {}};
  let submit;
  const form = {addEventListener(type, fn) { if (type === "submit") submit = fn; }};
  const error = {textContent: ""};
  const document = {getElementById(id) { return ({app: root, count, names, setup: form, "setup-error": error})[id]; }};
  const cards = Array.from({length: 8}, (_, i) => ({
    title: unsafe ? `<img src=x onerror=alert(${i})>` : `HiddenUniqueTitle${i}`, artist: `UniqueArtist${i}`, year: 1960 + i,
    youtubeSearchUrl: `https://music.youtube.com/search?q=song${i}`, spotifyUrl
  }));
  let pending;
  const logic = {...GameLogic, draw(...args) { pending = GameLogic.draw(...args); return pending; }};
  vm.runInNewContext(fs.readFileSync(require.resolve("./app.js"), "utf8"), {
    document, window: {DECK: cards}, GameLogic: logic, encodeURIComponent
  });
  submit({preventDefault() {}});
  const click = (action, slot) => callbacks.click({
    target: {closest() { return {dataset: {action, slot: String(slot)}}; }}
  });
  return {root, click, pending: () => pending};
}

test("DJ view is explicit, hides again, and exposes no audio player", () => {
  const h = harness(), card = h.pending();
  assert.ok(!h.root.innerHTML.includes(card.title));
  assert.ok(!h.root.innerHTML.includes(card.artist));
  assert.ok(!h.root.innerHTML.includes(card.youtubeSearchUrl));
  h.click("show-dj");
  assert.ok(h.root.innerHTML.includes(card.title));
  assert.ok(h.root.innerHTML.includes(card.artist));
  assert.ok(h.root.innerHTML.includes("Search Spotify"));
  assert.ok(h.root.innerHTML.includes("Search YouTube Music"));
  assert.ok(!h.root.innerHTML.includes(String(card.year)));
  assert.doesNotMatch(h.root.innerHTML, /<(?:audio|iframe|video)\b/i);
  h.click("hide-dj");
  assert.ok(!h.root.innerHTML.includes(card.title));
  assert.ok(!h.root.innerHTML.includes(card.artist));
  h.click("slot", 0);
  h.click("place");
  assert.ok(!h.root.innerHTML.includes(card.title));
  h.click("reveal");
  assert.ok(h.root.innerHTML.includes(card.title));
});

test("DJ view escapes untrusted metadata and links", () => {
  const h = harness({unsafe: true});
  h.click("show-dj");
  assert.doesNotMatch(h.root.innerHTML, /<img/i);
  assert.match(h.root.innerHTML, /&lt;img/);
});

test("DJ uses labelled searches rather than embedded players or track claims", () => {
  const direct = harness({spotifyUrl: "https://open.spotify.com/track/1234567890"});
  direct.click("show-dj");
  assert.match(direct.root.innerHTML, /Search Spotify/);
  assert.doesNotMatch(direct.root.innerHTML, /https:\/\/open\.spotify\.com\/track\/1234567890/);
  const unsafe = harness({spotifyUrl: "javascript:alert(1)"});
  unsafe.click("show-dj");
  assert.match(unsafe.root.innerHTML, /Search Spotify/);
  assert.doesNotMatch(unsafe.root.innerHTML, /javascript:/);
});
