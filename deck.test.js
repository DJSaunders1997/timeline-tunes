"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const seed = require("./seed");
const {validateCandidate, validateOembed} = require("./link-validation");
const cache = JSON.parse(fs.readFileSync(require.resolve("./spotify-resolution-cache.json"), "utf8"));
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(require.resolve("./deck.js"), "utf8"), context);
const deck = context.window.DECK;
test("deck has at least 200 unique seeded songs and both search links", () => {
  const keys = new Set();
  assert.ok(deck.length >= 200, `Only ${deck.length} songs`);
  for (const card of deck) {
    assert.ok(card.title && card.artist && Number.isInteger(card.year));
    assert.equal("previewUrl" in card, false);
    assert.ok(card.year >= 1960 && card.year <= 2029);
    const normalize = value => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const key = `${normalize(card.title)}|${normalize(card.artist)}`;
    assert.equal(keys.has(key), false);
    keys.add(key);
    assert.ok(seed.some(song => song.title === card.title && song.artist === card.artist && song.year === card.year));
    const youtube = new URL(card.youtubeSearchUrl);
    assert.equal(youtube.origin, "https://music.youtube.com");
    assert.equal(youtube.pathname, "/search");
    assert.equal(youtube.searchParams.get("q"), `${card.title} ${card.artist}`);
    const spotify = new URL(card.spotifySearchUrl);
    assert.equal(spotify.origin, "https://open.spotify.com");
    assert.equal(decodeURIComponent(spotify.pathname.slice("/search/".length)), `${card.title} ${card.artist}`);
    assert.ok(spotify.pathname.startsWith("/search/"));
  }
});
test("each decade from the 1960s to 2020s has at least 25 songs", () => {
  for (let decade = 1960; decade <= 2020; decade += 10) {
    const count = deck.filter(card => card.year >= decade && card.year < decade + 10).length;
    assert.ok(count >= 25, `${decade}s has only ${count} songs`);
  }
});
test("direct Spotify links, when present, use canonical cache-backed URLs", () => {
  const direct = deck.filter(card => card.spotifyTrackUrl != null);
  assert.ok(direct.length > 0, "expected at least one validated direct link");
  assert.equal(direct.length, Object.values(cache.entries).filter(entry => entry.status === "validated").length);
  for (const card of deck) {
    if (card.spotifyTrackUrl != null) {
      assert.match(card.spotifyTrackUrl, /^https:\/\/open\.spotify\.com\/track\/[a-zA-Z0-9]{22}$/);
      const evidence = cache.entries[`${card.title}\0${card.artist}\0${card.year}`];
      assert.equal(evidence && evidence.status, "validated");
      assert.equal(evidence.title, card.title);
      assert.equal(evidence.artist, card.artist);
      assert.equal(evidence.spotifyTrackUrl, card.spotifyTrackUrl);
      assert.ok(evidence.evidence && evidence.evidence.heading && evidence.evidence.snippet);
    }
  }
});
test("candidate validation accepts studio matches and rejects versions, covers and missing artist", () => {
  const url = "https://open.spotify.com/track/5R8dQOPq8haW94K7mgERlO";
  const song = {title: "Poker Face", artist: "Lady Gaga", year: 2008};
  const good = validateCandidate(song, {
    spotifyTrackUrl: url,
    heading: "Poker Face - Song, Lyrics, and Music Video by Lady Gaga | Spotify",
    snippet: "Poker Face Song # Poker Face Lady Gaga • The Fame • 2008 • Music video • 3:57"
  });
  assert.equal(good.ok, true);
  assert.equal(good.spotifyTrackUrl, url);
  assert.equal(good.evidenceYear, 2008);
  assert.equal(good.evidenceDuration, "3:57");
  assert.equal(validateOembed(song, {title: "Poker Face"}), true);
  for (const bad of [
    {spotifyTrackUrl: url, heading: "Poker Face - Live at Wembley", snippet: "Lady Gaga · Song · 2009"},
    {spotifyTrackUrl: url, heading: "Poker Face (Queen cover)", snippet: "Lady Gaga · Song · 2008"},
    {spotifyTrackUrl: url, heading: "Poker Face - song and lyrics by Lady Gaga", snippet: "Listen to Poker Face on Spotify. Song · 2008."},
    {spotifyTrackUrl: url, heading: "Poker Face (as made famous by Lady Gaga)", snippet: "Lady Gaga · Song · 2008"},
    {spotifyTrackUrl: "https://evil.example/track/5R8dQOPq8haW94K7mgERlO", heading: "Poker Face", snippet: "Lady Gaga · Song · 2008"},
    {spotifyTrackUrl: url, heading: "Poker Face (Remix)", snippet: "Lady Gaga · Song · 2008"}
  ]) assert.equal(validateCandidate(song, bad).ok, false, JSON.stringify(bad));
  assert.equal(validateOembed(song, {title: "Poker Face - Live"}), false);
});
test("known reissues and later hit years use the original release year", () => {
  for (const [title, artist, year] of [
    ["Go Your Own Way", "Fleetwood Mac", 1976],
    ["Be My Baby", "The Ronettes", 1963],
    ["Call Me Maybe", "Carly Rae Jepsen", 2011],
    ["Kill Bill", "SZA", 2022],
    ["Mr. Brightside", "The Killers", 2003],
    ["Crazy Little Thing Called Love", "Queen", 1979]
  ]) {
    const card = deck.find(item => item.title === title && item.artist === artist);
    assert.equal(card && card.year, year, `${title} by ${artist}`);
  }
});
