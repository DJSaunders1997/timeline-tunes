"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const seed = require("./seed");
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(require.resolve("./deck.js"), "utf8"), context);
const deck = context.window.DECK;
test("deck contains unique seeded songs without preview audio URLs", () => {
  const keys = new Set();
  for (const card of deck) {
    assert.ok(card.title && card.artist && Number.isInteger(card.year));
    assert.equal("previewUrl" in card, false);
    const key = `${card.title.toLowerCase()}|${card.artist.toLowerCase()}`;
    assert.equal(keys.has(key), false);
    keys.add(key);
    assert.ok(seed.some(song => song.title === card.title && song.artist === card.artist && song.year === card.year));
    const url = new URL(card.youtubeUrl);
    assert.equal(url.origin, "https://music.youtube.com");
    assert.equal(url.pathname, "/search");
    assert.equal(url.searchParams.get("q"), `${card.title} ${card.artist}`);
  }
});
