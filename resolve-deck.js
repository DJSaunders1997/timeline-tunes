"use strict";

const fs = require("node:fs");
const path = require("node:path");
const seed = require("./seed");

const deckPath = path.join(__dirname, "deck.js");
const cachePath = path.join(__dirname, "itunes-cache.json");
const delayMs = Math.max(1000, Number(process.env.ITUNES_DELAY_MS || 1500));
const maxRetries = 2;

function normalize(value) {
  return String(value).normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
function keyFor(song) {
  return `${normalize(song.title)}|${normalize(song.artist)}`;
}
function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
function readExistingDeck() {
  const source = fs.readFileSync(deckPath, "utf8").replace(/^\uFEFF/, "");
  const match = source.match(/^\s*window\.DECK\s*=\s*([\s\S]*?)\s*;?\s*$/);
  if (!match) throw new Error("Existing deck.js is not a valid window.DECK assignment; refusing to overwrite it.");
  const deck = JSON.parse(match[1]);
  if (!Array.isArray(deck)) throw new Error("window.DECK is not an array.");
  return deck;
}
function validAppleTrackUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)apple\.com$/i.test(url.hostname) &&
      /\/(album|song)\//i.test(url.pathname);
  } catch {
    return false;
  }
}
function youtubeMusicSearch(song) {
  return `https://music.youtube.com/search?q=${encodeURIComponent(`${song.title} ${song.artist}`)}`;
}
function readCache() {
  try {
    const data = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    return data && typeof data === "object" ? data : {};
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw new Error(`Could not read iTunes cache: ${error.message}`);
  }
}
function writeCache(cache) {
  const temporary = `${cachePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(cache, null, 2) + "\n", "utf8");
  fs.renameSync(temporary, cachePath);
}
function writeDeck(deck) {
  const temporary = `${deckPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `window.DECK =\n${JSON.stringify(deck, null, 2)};\n`, { encoding: "utf8", flag: "w" });
  fs.renameSync(temporary, deckPath);
}
function exactMatch(song, result) {
  return normalize(song.title) === normalize(result.trackName) &&
    normalize(song.artist) === normalize(result.artistName);
}
async function searchArtist(artist) {
  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", artist);
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", "200");
  url.searchParams.set("country", "US");
  const response = await fetch(url, {
    headers: { "User-Agent": "TimelineTunesDeckResolver/3.0 (metadata only)" },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) {
    const error = new Error(`iTunes HTTP ${response.status} ${response.statusText}`);
    error.status = response.status;
    const retryAfter = response.headers.get("retry-after");
    const retryDate = retryAfter ? Date.parse(retryAfter) : NaN;
    error.retryAfter = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000
      : Number.isFinite(retryDate) ? Math.max(0, retryDate - Date.now()) : 5000;
    throw error;
  }
  const payload = await response.json();
  return Array.isArray(payload.results) ? payload.results : [];
}
function uniqueEligibleSeeds() {
  const seen = new Set();
  return seed.filter(song => {
    if (!Number.isInteger(song.year) || song.year < 1960 || song.year > 2029) return false;
    const key = keyFor(song);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function sanitizeLegacy(oldDeck, seeds) {
  const seedByKey = new Map(seeds.map(song => [keyFor(song), song]));
  return oldDeck.map(old => {
    const seedSong = seedByKey.get(keyFor(old));
    const card = { ...old };
    delete card.previewUrl;
    if (seedSong) card.year = seedSong.year;
    if (!Number.isInteger(card.year)) return null;
    if (!validAppleTrackUrl(card.storeUrl)) delete card.storeUrl;
    card.youtubeUrl = youtubeMusicSearch(card);
    // The old deck has no retained API evidence. Preserve it as legacy, not as fresh validation.
    card.spotifyUrl = null;
    card.provenance = "legacy-unverified";
    return card;
  }).filter(Boolean);
}

async function main() {
  const existing = readExistingDeck();
  const requested = uniqueEligibleSeeds();
  const cache = readCache();
  const legacyCards = sanitizeLegacy(existing, requested);
  const cards = new Map(legacyCards.map(card => [keyFor(card), card]));
  const legacyKeys = new Set(cards.keys());
  const completedArtists = new Set();
  let requests = 0;
  let completedRequests = 0;
  let transientFailures = 0;
  let stoppedBy = "";

  // Strip previews and keep every pre-existing card even if API lookup is blocked.
  writeDeck([...cards.values()]);

  for (const song of requested) {
    const key = keyFor(song);
    const cached = cache[key];
    if (cached && cached.title === song.title && cached.artist === song.artist &&
        cached.year === song.year && validAppleTrackUrl(cached.storeUrl)) {
      cards.set(key, {
        title: song.title, artist: song.artist, year: song.year,
        storeUrl: cached.storeUrl, youtubeUrl: youtubeMusicSearch(song),
        spotifyUrl: null, provenance: "itunes-exact-match-cached"
      });
    }
  }
  writeDeck([...cards.values()]);

  const byArtist = new Map();
  const searchOrder = [...requested].sort((a, b) =>
    Number(cards.has(keyFor(a))) - Number(cards.has(keyFor(b))));
  for (const song of searchOrder) {
    const existingCard = cards.get(keyFor(song));
    if (existingCard && existingCard.provenance !== "legacy-unverified") continue;
    if (!byArtist.has(song.artist)) byArtist.set(song.artist, []);
    byArtist.get(song.artist).push(song);
  }
  for (const [artist, songs] of byArtist) {
    if (requests) await wait(delayMs);
    let results;
    for (let attempt = 0; ; attempt++) {
      requests++;
      try {
        results = await searchArtist(artist);
        completedRequests++;
        break;
      } catch (error) {
        if (error.status === 429 && attempt === 0 && error.retryAfter <= 30000) {
          console.error(`iTunes HTTP 429; waiting ${error.retryAfter} ms before one retry.`);
          await wait(error.retryAfter);
          continue;
        }
        if (error.status === 403 || error.status === 429) {
          stoppedBy = `HTTP ${error.status}; stopped to respect service limits`;
          console.error(`Stopping iTunes requests after ${stoppedBy}.`);
          break;
        }
        if (attempt >= maxRetries) {
          transientFailures++;
          console.error(`Giving up on ${artist} after ${attempt + 1} attempts: ${error.message}`);
          break;
        }
        const backoff = Math.min(30000, delayMs * (2 ** attempt));
        console.error(`${artist}: ${error.message}; retry ${attempt + 1}/${maxRetries} after ${backoff} ms.`);
        await wait(backoff);
      }
    }
    if (stoppedBy) break;
    if (!results) continue;
    completedArtists.add(artist);
    for (const song of songs) {
      const hit = results.find(result => exactMatch(song, result) && validAppleTrackUrl(result.trackViewUrl));
      if (!hit) continue;
      const card = {
        title: song.title,
        artist: song.artist,
        year: song.year,
        storeUrl: hit.trackViewUrl,
        youtubeUrl: youtubeMusicSearch(song),
        spotifyUrl: null,
        provenance: "itunes-exact-match"
      };
      cards.set(keyFor(song), card);
      cache[keyFor(song)] = {
        title: song.title, artist: song.artist, year: song.year, storeUrl: hit.trackViewUrl
      };
    }
    // Persist both the successful API metadata and merged deck after each artist.
    writeCache(cache);
    writeDeck([...cards.values()]);
  }

  const finalDeck = [...cards.values()];
  const counts = {
    legacyUnverified: finalDeck.filter(card => card.provenance === "legacy-unverified").length,
    newlyValidated: finalDeck.filter(card => card.provenance === "itunes-exact-match").length,
    cachedValidated: finalDeck.filter(card => card.provenance === "itunes-exact-match-cached").length,
    appleStoreUrls: finalDeck.filter(card => validAppleTrackUrl(card.storeUrl)).length,
    youtubeSearchUrls: finalDeck.filter(card => typeof card.youtubeUrl === "string" && card.youtubeUrl.startsWith("https://music.youtube.com/search?")).length,
    spotifyTrackUrls: finalDeck.filter(card => typeof card.spotifyUrl === "string" && /^https:\/\/open\.spotify\.com\/track\/[a-zA-Z0-9]+(?:\?.*)?$/i.test(card.spotifyUrl)).length
  };
  const unresolved = requested.filter(song => {
    const card = cards.get(keyFor(song));
    return !card || card.provenance === "legacy-unverified";
  });
  const decadeCounts = {};
  for (const song of requested) {
    if (!cards.has(keyFor(song))) continue;
    const decade = `${Math.floor(song.year / 10) * 10}s`;
    decadeCounts[decade] = (decadeCounts[decade] || 0) + 1;
  }
  console.log(`Seed songs (unique, 1960–2020s): ${requested.length}`);
  console.log(`Final deck records: ${finalDeck.length}`);
  console.log(`Provenance counts: ${JSON.stringify(counts)}`);
  console.log(`Deck records by seed decade (legacy + validated): ${JSON.stringify(decadeCounts)}`);
  console.log(`Unresolved seed songs: ${unresolved.length}`);
  console.log(`iTunes requests attempted/completed: ${requests}/${completedRequests}; transient failures after retries: ${transientFailures}`);
  if (stoppedBy) console.log(`Stop reason: ${stoppedBy}`);
  console.log(`iTunes successful artist searches: ${completedArtists.size}`);
  console.log("Spotify lookup was not attempted; spotifyUrl is null and no credentials are needed.");
  console.log("All legacy records were preserved but remain explicitly unverified; no previewUrl fields remain.");
  console.log("Partial validated successes and legacy cards are retained in deck.js; no audio was fetched.");
  if (unresolved.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  console.error("Existing deck was not intentionally discarded.");
  process.exitCode = 1;
});
