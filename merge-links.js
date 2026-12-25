"use strict";

// Merge search-index chunk results into the resumable cache, confirm each
// accepted candidate with Spotify's single-URL oEmbed metadata, then write deck.js.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {validateCandidate, validateOembed} = require("./link-validation");

const cachePath = path.join(__dirname, "spotify-resolution-cache.json");
const deckPath = path.join(__dirname, "deck.js");
const outDir = process.env.TT_OUT_DIR || "C:\\Users\\DJSau\\AppData\\Local\\Temp\\opencode";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const keyOf = song => `${song.title}\0${song.artist}\0${song.year}`;
const headers = {"User-Agent": "TimelineTunes/1.0 (https://github.com/DJSaunders1997/timeline-tunes)"};

async function main() {
  const context = {window: {}};
  vm.runInNewContext(fs.readFileSync(deckPath, "utf8"), context);
  const songs = context.window.DECK;
  const byKey = new Map(songs.map(song => [keyOf(song), song]));
  const cache = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  if (cache.stopped && cache.resumeAfter && Date.now() < Date.parse(cache.resumeAfter)) {
    console.log(`Paused until ${cache.resumeAfter}: ${cache.stopped}`);
    return;
  }

  const chunks = fs.readdirSync(outDir).filter(name => /^tt-(?:out|retry-out|small-out)-\d+\.json$/.test(name)).sort();
  if (chunks.length === 0) throw new Error("No chunk outputs found");
  const rows = chunks.flatMap(name => JSON.parse(fs.readFileSync(path.join(outDir, name), "utf8")));
  const rowMap = new Map();
  for (const row of rows) {
    if (!byKey.has(row.key)) continue;
    const previous = rowMap.get(row.key);
    if (!previous || (row.status === "candidate" && previous.status !== "candidate")) rowMap.set(row.key, row);
  }

  // David's phone-verified Poker Face track.
  const pokerKey = `Poker Face\u0000Lady Gaga\u00002008`;
  rowMap.set(pokerKey, {
    key: pokerKey,
    title: "Poker Face", artist: "Lady Gaga", year: 2008,
    status: "candidate",
    spotifyTrackUrl: "https://open.spotify.com/track/5R8dQOPq8haW94K7mgERlO",
    heading: "Poker Face - Song, Lyrics, and Music Video by Lady Gaga | Spotify",
    snippet: "Poker Face Song # Poker Face Lady Gaga • The Fame • 2008 • Music video • 3:57",
    evidenceYear: 2008, evidenceDuration: "3:57"
  });

  let accepted = 0, oembedOk = 0, oembedReject = 0, unresolved = 0;
  let stopped = null;
  const unresolvedList = [];

  for (const song of songs) {
    const key = keyOf(song);
    const existing = cache.entries[key];
    if (existing?.status === "validated") { accepted++; oembedOk++; continue; }
    const row = rowMap.get(key);
    const checked = validateCandidate(song, row);
    if (!checked.ok) {
      cache.entries[key] = {status: "unresolved", reason: checked.reason, source: "websearch-index"};
      unresolved++;
      unresolvedList.push({title: song.title, artist: song.artist, year: song.year, reason: checked.reason});
      continue;
    }
    accepted++;
    const url = `https://open.spotify.com/oembed?url=${encodeURIComponent(checked.spotifyTrackUrl)}`;
    let response;
    try {
      response = await fetch(url, {headers, signal: AbortSignal.timeout(12000), redirect: "error"});
    } catch (error) {
      stopped = `oEmbed network error: ${error.message}`;
      break;
    }
    cache.http["spotify-oembed"] = {status: response.status, retryAfter: response.headers.get("retry-after"), at: new Date().toISOString()};
    if (response.status === 429 || response.status === 403 || response.status >= 500) {
      stopped = `oEmbed HTTP ${response.status}; paused without retrying.`;
      break;
    }
    let embed = null;
    try { if (response.ok) embed = await response.json(); } catch { /* leave unvalidated */ }
    if (validateOembed(song, embed)) {
      cache.entries[key] = {
        status: "validated", spotifyTrackUrl: checked.spotifyTrackUrl, title: song.title, artist: song.artist,
        source: "websearch-index + Spotify oEmbed", oembedTitle: embed.title,
        evidence: {heading: checked.heading, snippet: String(row.snippet || "").slice(0, 300),
          year: checked.evidenceYear, duration: checked.evidenceDuration}
      };
      oembedOk++;
    } else {
      cache.entries[key] = {status: "oembed-mismatch", candidate: checked.spotifyTrackUrl, oembedTitle: embed?.title || null};
      oembedReject++;
      unresolved++;
      unresolvedList.push({title: song.title, artist: song.artist, year: song.year, reason: "oembed-mismatch"});
    }
    await sleep(1100);
  }

  cache.route = "websearch-index + Spotify oEmbed";
  cache.stopped = stopped;
  if (stopped) cache.resumeAfter = new Date(Date.now() + 60000).toISOString();
  fs.writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`);

  const result = songs.map(song => {
    const entry = cache.entries[keyOf(song)];
    return entry?.status === "validated" && entry.title === song.title && entry.artist === song.artist &&
      /^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]{22}$/.test(entry.spotifyTrackUrl || "")
      ? {...song, spotifyTrackUrl: entry.spotifyTrackUrl} : song;
  });
  if (result.some((song, index) => song.title !== songs[index].title ||
      song.artist !== songs[index].artist || song.year !== songs[index].year)) {
    throw new Error("Deck identity/order changed; refusing to write.");
  }
  fs.writeFileSync(deckPath, `window.DECK =\n${JSON.stringify(result, null, 2)};\n`);
  fs.writeFileSync(path.join(outDir, "tt-unresolved.json"), JSON.stringify(unresolvedList, null, 2));
  console.log(JSON.stringify({
    chunkFiles: chunks.length, rows: rows.length, acceptedLocally: accepted,
    validated: oembedOk, oembedReject, unresolved, unresolvedList,
    stopped, deckTotal: result.length,
    deckDirect: result.filter(song => song.spotifyTrackUrl).length
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
