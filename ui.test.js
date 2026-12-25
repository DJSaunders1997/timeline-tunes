"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const GameLogic = require("./logic");

function harness({unsafe = false, spotifyUrl, storage = new Map(), blocked = false, throwOpen = false, denyStorage = false} = {}) {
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
  const opened = [];
  const logic = {
    ...GameLogic,
    draw(...args) { pending = GameLogic.draw(...args); return pending; },
    skip(...args) { pending = GameLogic.skip(...args); return pending; }
  };
  const window = {
    DECK: cards,
    localStorage: {
      getItem(key) { if (denyStorage) throw new Error("storage denied"); return storage.has(key) ? storage.get(key) : null; },
      setItem(key, value) { if (denyStorage) throw new Error("storage denied"); storage.set(key, value); }
    },
    open(...args) { opened.push(args); if (throwOpen) throw new Error("blocked"); return blocked ? null : {}; }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("./app.js"), "utf8"), {
    document, window, GameLogic: logic, encodeURIComponent
  });
  const setupHtml = root.innerHTML;
  submit({preventDefault() {}});
  const click = (action, slot) => callbacks.click({
    target: {closest() { return {dataset: {action, slot: String(slot)}}; }}
  });
  const setting = checked => callbacks.change({target: {id: "auto-open-spotify", checked}});
  return {root, click, pending: () => pending, opened, setting, setupHtml, storage};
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

test("DJ reveal auto-opens the correct Spotify search on the same click by default", () => {
  const h = harness(), card = h.pending();
  assert.match(h.setupHtml, /id="auto-open-spotify" checked/);
  assert.equal(h.opened.length, 0);
  assert.ok(!h.root.innerHTML.includes(card.title));
  h.click("show-dj");
  assert.equal(h.opened.length, 1);
  assert.equal(h.opened[0][0], `https://open.spotify.com/search/${encodeURIComponent(`${card.title} ${card.artist}`)}`);
  assert.equal(h.opened[0][1], "_blank");
  assert.ok(h.root.innerHTML.includes("Search Spotify"));
  assert.ok(h.root.innerHTML.includes("Search YouTube Music"));
});

test("auto-open toggle persists off and can be turned back on", () => {
  const storage = new Map();
  const first = harness({storage});
  first.setting(false);
  assert.equal(storage.get("timeline-tunes-auto-open-spotify"), "false");
  const second = harness({storage});
  assert.doesNotMatch(second.setupHtml, /id="auto-open-spotify" checked/);
  second.click("show-dj");
  assert.equal(second.opened.length, 0);
  second.click("hide-dj");
  second.setting(true);
  second.click("show-dj");
  assert.equal(second.opened.length, 1);
  assert.equal(storage.get("timeline-tunes-auto-open-spotify"), "true");
});

test("blocked or failed popup keeps the DJ's manual links available", () => {
  for (const options of [{blocked: true}, {throwOpen: true}]) {
    const h = harness(options);
    h.click("show-dj");
    assert.equal(h.opened.length, 1);
    assert.match(h.root.innerHTML, /Search Spotify/);
    assert.match(h.root.innerHTML, /Search YouTube Music/);
    assert.match(h.root.innerHTML, /Hide song &amp; return to players/);
  }
});

test("skip redraw opens the replacement song during that click, not the skipped song", () => {
  const h = harness(), old = h.pending();
  h.click("skip");
  const replacement = h.pending();
  assert.notEqual(replacement.title, old.title);
  assert.equal(h.opened.length, 1);
  assert.equal(h.opened[0][0], `https://open.spotify.com/search/${encodeURIComponent(`${replacement.title} ${replacement.artist}`)}`);
  assert.ok(h.root.innerHTML.includes(replacement.title));
  assert.match(h.root.innerHTML, /Search Spotify/);
  assert.match(h.root.innerHTML, /Search YouTube Music/);
});

test("skip redraw does not open Spotify when auto-open is off", () => {
  const h = harness({storage: new Map([["timeline-tunes-auto-open-spotify", "false"]])});
  h.click("skip");
  assert.equal(h.opened.length, 0);
  assert.match(h.root.innerHTML, /Search Spotify/);
  assert.match(h.root.innerHTML, /Search YouTube Music/);
});

test("unavailable localStorage does not prevent setup or changing the preference", () => {
  const h = harness({denyStorage: true});
  h.setting(false);
  h.click("show-dj");
  assert.equal(h.opened.length, 0);
  assert.match(h.root.innerHTML, /Search Spotify/);
});
