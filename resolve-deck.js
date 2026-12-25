"use strict";

const fs = require("node:fs");
const path = require("node:path");
const seed = require("./seed");

const deckPath = path.join(__dirname, "deck.js");
const delayMs = Math.max(0, Number(process.env.ITUNES_DELAY_MS || 1500));

function normalize(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function readExistingDeck() {
  if (!fs.existsSync(deckPath)) return [];
  const source = fs.readFileSync(deckPath, "utf8").replace(/^\uFEFF/, "");
  const match = source.match(/^\s*window\.DECK\s*=\s*([\s\S]*?)\s*;?\s*$/);
  if (!match) throw new Error("Existing deck.js is not a valid window.DECK assignment; refusing to overwrite it.");
  try {
    const deck = JSON.parse(match[1]);
    if (!Array.isArray(deck)) throw new Error("window.DECK is not an array.");
    return deck;
  } catch (error) {
    throw new Error(`Could not parse existing deck.js; refusing to overwrite it: ${error.message}`);
  }
}

function isValidCard(card) {
  return card && typeof card.title === "string" &&
    typeof card.artist === "string" && Number.isInteger(card.year) &&
    typeof card.previewUrl === "string" && /^https:\/\/audio-ssl\.itunes\.apple\.com\//.test(card.previewUrl);
}

function matches(song, result) {
  return normalize(song.title) === normalize(result.trackName) &&
    normalize(song.artist) === normalize(result.artistName);
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function searchArtist(artist) {
  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", artist);
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", "200");
  url.searchParams.set("country", "US");
  const response = await fetch(url, {
    headers: { "User-Agent": "TimelineTunesDeckResolver/1.0" },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) {
    const error = new Error(`iTunes HTTP ${response.status} ${response.statusText}`);
    error.status = response.status;
    throw error;
  }
  const payload = await response.json();
  return Array.isArray(payload.results) ? payload.results : [];
}

async function main() {
  const existing = readExistingDeck();
  const cache = new Map();
  for (const card of existing) {
    if (isValidCard(card)) cache.set(`${normalize(card.title)}|${normalize(card.artist)}`, card.previewUrl);
  }

  const resolved = new Map();
  const unresolved = [];
  for (const song of seed) {
    const key = `${normalize(song.title)}|${normalize(song.artist)}`;
    const cachedUrl = cache.get(key);
    if (cachedUrl) {
      resolved.set(key, { ...song, previewUrl: cachedUrl });
    } else {
      unresolved.push(song);
    }
  }

  const byArtist = new Map();
  for (const song of unresolved) {
    if (!byArtist.has(song.artist)) byArtist.set(song.artist, []);
    byArtist.get(song.artist).push(song);
  }

  let requests = 0;
  let stoppedBy = "";
  for (const [artist, songs] of byArtist) {
    if (requests > 0) await wait(delayMs);
    try {
      const results = await searchArtist(artist);
      requests++;
      for (const song of songs) {
        const hit = results.find(result => matches(song, result) && result.previewUrl);
        if (hit) resolved.set(`${normalize(song.title)}|${normalize(song.artist)}`, {
          ...song,
          previewUrl: hit.previewUrl
        });
      }
    } catch (error) {
      requests++;
      stoppedBy = error.message;
      if (error.status === 403 || error.status === 429) {
        console.error(`Stopping further iTunes requests after ${error.message}.`);
        break;
      }
      console.error(`Search failed for ${artist}: ${error.message}`);
    }
  }

  const deck = seed
    .map(song => resolved.get(`${normalize(song.title)}|${normalize(song.artist)}`))
    .filter(Boolean);
  const missing = seed.filter(song => !resolved.has(`${normalize(song.title)}|${normalize(song.artist)}`));

  console.log(`Seed songs: ${seed.length}`);
  console.log(`Resolved cards: ${deck.length}`);
  console.log(`Unresolved songs: ${missing.length}`);
  console.log(`iTunes requests attempted: ${requests}`);
  if (stoppedBy) console.log(`Last iTunes failure: ${stoppedBy}`);
  if (missing.length) {
    console.log("Unresolved seed entries:");
    for (const song of missing) console.log(`- ${song.year} | ${song.title} | ${song.artist}`);
    console.log("deck.js was not changed because the seed did not fully resolve.");
    process.exitCode = 1;
    return;
  }

  const output = `window.DECK =\n${JSON.stringify(deck, null, 2)};\n`;
  const temporary = `${deckPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, output, { encoding: "utf8", flag: "wx" });
  try {
    fs.renameSync(temporary, deckPath);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
  console.log(`Wrote complete deck atomically to ${deckPath}.`);
}

main().catch(error => {
  console.error(error.message);
  console.error("deck.js was not changed.");
  process.exitCode = 1;
});
