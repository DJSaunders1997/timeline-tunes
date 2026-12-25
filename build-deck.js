"use strict";
// Build the static DJ deck from curated song metadata. No network or audio.
const fs = require("node:fs");
const vm = require("node:vm");
const seed = require("./seed");
const existing = {window: {}};
vm.runInNewContext(fs.readFileSync("deck.js", "utf8"), existing);
const resolved = new Map((existing.window.DECK || []).filter(card => card.spotifyTrackUrl)
  .map(card => [`${card.title}\0${card.artist}\0${card.year}`, card.spotifyTrackUrl]));
const key = card => `${card.title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")}|${card.artist.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")}`;
const keys = new Map();
const deck = seed.filter(card => card.year >= 1960 && card.year <= 2029).flatMap(card => {
  const id = key(card);
  if (keys.has(id)) {
    if (keys.get(id) !== card.year) throw new Error(`Conflicting seed years: ${card.title} — ${card.artist}`);
    return [];
  }
  keys.set(id, card.year);
  if (!Number.isInteger(card.year) || card.year < 1960 || card.year > 2029) throw new Error(`Invalid year for ${card.title}`);
  const query = encodeURIComponent(`${card.title} ${card.artist}`);
  const result = {
    title: card.title, artist: card.artist, year: card.year,
    spotifySearchUrl: `https://open.spotify.com/search/${query}`,
    youtubeSearchUrl: `https://music.youtube.com/search?q=${query}`
  };
  const trackUrl = resolved.get(`${card.title}\0${card.artist}\0${card.year}`);
  if (trackUrl) result.spotifyTrackUrl = trackUrl;
  return [result];
});
for (const card of existing.window.DECK) {
  if (!keys.has(key(card))) throw new Error(`Refusing to remove existing song: ${card.title} — ${card.artist}`);
}
fs.writeFileSync("deck.js", `window.DECK =\n${JSON.stringify(deck, null, 2)};\n`);
console.log(`Built ${deck.length} songs without network requests or audio.`);
