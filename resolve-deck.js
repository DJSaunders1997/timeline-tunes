"use strict";

// Credential-free, metadata-only resolver. It never requests Spotify pages,
// audio, artwork, or non-official search results.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const cachePath = path.join(__dirname, "spotify-resolution-cache.json");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const normalize = value => String(value).normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const versionWords = /\b(live|remix|remastered|acoustic|demo|instrumental|karaoke|cover|edit|version|mono|stereo|re-recorded|re-recording)\b/i;
const headers = {"User-Agent": "TimelineTunes/1.0 (https://github.com/DJSaunders1997/timeline-tunes)"};
const initialCache = () => ({version: 3, nextIndex: 0, entries: {}, http: {}, stopped: null, route: "metadata-only"});
const loadCache = () => {
  try { return {...initialCache(), ...JSON.parse(fs.readFileSync(cachePath, "utf8"))}; }
  catch (error) {
    if (error.code === "ENOENT") return initialCache();
    throw new Error(`Cannot read cache; refusing to overwrite it: ${error.message}`);
  }
};
const saveCache = cache => {
  const tmp = `${cachePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(cache, null, 2)}\n`);
  fs.renameSync(tmp, cachePath);
};
const keyOf = song => `${song.title}\0${song.artist}\0${song.year}`;
let lastMusicBrainzRequest = 0;

async function request(url, service, cache) {
  if (service.startsWith("musicbrainz")) {
    const remaining = 1100 - (Date.now() - lastMusicBrainzRequest);
    if (remaining > 0) await sleep(remaining);
    lastMusicBrainzRequest = Date.now();
  }
  let response;
  try {
    response = await fetch(url, {headers, signal: AbortSignal.timeout(12000), redirect: "error"});
  } catch (error) {
    cache.http[service] = {status: "network-error", message: error.message, at: new Date().toISOString()};
    cache.stopped = `Network error from ${service}: ${error.message}`;
    cache.resumeAfter = new Date(Date.now() + 60000).toISOString();
    return null;
  }
  cache.http[service] = {status: response.status, retryAfter: response.headers.get("retry-after"), at: new Date().toISOString()};
  if (response.status === 429) {
    const raw = response.headers.get("retry-after");
    const date = raw ? Date.parse(raw) : NaN;
    const seconds = raw && /^\d+$/.test(raw) ? Number(raw) : Number.isFinite(date) ? Math.max(0, (date - Date.now()) / 1000) : 60;
    cache.stopped = `HTTP 429 from ${service}; Retry-After=${raw || "missing"}, paused rather than retrying inline.`;
    cache.resumeAfter = new Date(Date.now() + Math.max(1, seconds) * 1000).toISOString();
    return null;
  }
  if ([502, 503, 504].includes(response.status)) {
    cache.stopped = `HTTP ${response.status} from ${service}; service unavailable, paused without retrying inline.`;
    const raw = response.headers.get("retry-after");
    const seconds = raw && /^\d+$/.test(raw) ? Math.max(1, Number(raw)) : 60;
    cache.resumeAfter = new Date(Date.now() + seconds * 1000).toISOString();
    return null;
  }
  if ([401, 403].includes(response.status)) {
    cache.stopped = `HTTP ${response.status} from ${service}; stopped without attempting another route.`;
    return null;
  }
  if (!response.ok) return null;
  try { return await response.json(); } catch {
    cache.http[service].status = `${response.status}-invalid-json`;
    cache.stopped = `Invalid JSON from ${service}`;
    cache.resumeAfter = new Date(Date.now() + 60000).toISOString();
    return null;
  }
}

function findSpotifyUrls(value, urls = []) {
  if (!value || typeof value !== "object") return urls;
  if (Array.isArray(value)) {
    for (const item of value) findSpotifyUrls(item, urls);
    return urls;
  }
  for (const [key, item] of Object.entries(value)) {
    if (key === "resource" || key === "url") {
      const track = validTrackUrl(item);
      if (track) urls.push(track);
    }
    if (item && typeof item === "object") findSpotifyUrls(item, urls);
  }
  return urls;
}

function validTrackUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "open.spotify.com" &&
      /^\/track\/[A-Za-z0-9]{22}\/?$/.test(url.pathname) && !url.search && !url.hash
      ? `https://open.spotify.com${url.pathname.replace(/\/$/, "")}` : null;
  } catch { return null; }
}

function spotifyUrlFromId(id) {
  return /^[A-Za-z0-9]{22}$/.test(id || "") ? `https://open.spotify.com/track/${id}` : null;
}

async function findViaMusicBrainz(song, cache) {
  const url = new URL("https://musicbrainz.org/ws/2/recording/");
  url.searchParams.set("query", `recording:"${song.title}" AND artist:"${song.artist}"`);
  url.searchParams.set("fmt", "json");
  url.searchParams.set("limit", "10");
  const data = await request(url, "musicbrainz", cache);
  if (!data) return [];
  const found = [];
  let lookups = 0;
  for (const recording of data.recordings || []) {
    const title = recording.title || "";
    const artistCredit = (recording["artist-credit"] || []).map(item => item.name || item.artist?.name || "").join("");
    if (normalize(title) !== normalize(song.title) || normalize(artistCredit) !== normalize(song.artist)) continue;
    if (versionWords.test(title)) continue;
    if (!/^[0-9a-f-]{36}$/i.test(recording.id || "") || lookups >= 3) continue;
    lookups++;
    const lookup = new URL(`https://musicbrainz.org/ws/2/recording/${recording.id}`);
    lookup.search = new URLSearchParams({inc: "url-rels", fmt: "json"});
    const details = await request(lookup, "musicbrainz-recording", cache);
    if (!details) break;
    found.push(...findSpotifyUrls(details.relations || []));
  }
  return [...new Set(found)];
}

async function spotifyOembed(trackUrl, song, cache) {
  const url = new URL("https://open.spotify.com/oembed");
  url.searchParams.set("url", trackUrl);
  const embed = await request(url, "spotify-oembed", cache);
  if (!embed) return false;
  return normalize(embed.title || "") === normalize(song.title) &&
    normalize(embed.author_name || "") === normalize(song.artist) &&
    !versionWords.test(embed.title || "");
}

function spotifyFromItunes(value) {
  try {
    const url = new URL(value);
    if (!["itunes.apple.com", "music.apple.com"].includes(url.hostname)) return null;
    const id = url.searchParams.get("i") || url.pathname.match(/\/(?:id)?(\d{6,})\/?$/)?.[1];
    return id ? `https://song.link/i/${encodeURIComponent(id)}` : null;
  } catch { return null; }
}

function strictMatch(song, result) {
  if (!result || normalize(song.title) !== normalize(result.trackName || "")) return false;
  const expectedArtist = normalize(song.artist);
  const actual = (result.artistName || "").split(/[,/&;]/).map(normalize);
  if (!actual.includes(expectedArtist) && normalize(result.artistName || "") !== expectedArtist) return false;
  const title = result.trackName || "";
  const collection = result.collectionName || "";
  if (versionWords.test(title) || versionWords.test(collection)) return false;
  return true;
}

const suppliedCandidates = new Map([
  ["Bohemian Rhapsody\0Queen", "1KRpJeeB2JEG6AW6Uri3QX"],
  ["Billie Jean\0Michael Jackson", "6vR5u5b8JeRESx5nZaIWx6"],
  ["Dancing Queen\0ABBA", "0GjEhVFGZW8afUYGChu3Rr"],
  ["Poker Face\0Lady Gaga", "1QV6tiMFM6fSOKOGLMHYYg"],
  ["Africa\0Toto", "4POsy1rEON6leL8oUPNL35"]
]);

async function findViaDeezer(song, cache) {
  const search = new URL("https://api.deezer.com/search/track");
  search.searchParams.set("q", `track:"${song.title}" artist:"${song.artist}"`);
  const data = await request(search, "deezer-search", cache);
  if (!data) return [];
  const rows = (data.data || []).filter(row =>
    normalize(row.title || "") === normalize(song.title) &&
    normalize(row.artist?.name || "") === normalize(song.artist) &&
    !row.title_version && !versionWords.test(row.title || ""));
  return [...new Set(rows.map(row => row.isrc).filter(Boolean))];
}

async function resolveSong(song, cache) {
  const candidateId = suppliedCandidates.get(`${song.title}\0${song.artist}`);
  if (candidateId && !cache.entries[keyOf(song)]?.candidate) {
    const url = spotifyUrlFromId(candidateId);
    const embed = await request(new URL(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`), "spotify-oembed", cache);
    if (cache.stopped) return;
    const titleMatches = embed && normalize(embed.title || "") === normalize(song.title) && !versionWords.test(embed.title || "");
    // Spotify's current oEmbed response does not expose an authoritative artist field.
    cache.entries[keyOf(song)] = {status: titleMatches ? "spotify-artist-unverified" : "spotify-title-mismatch", candidate: url, spotifyTitle: embed?.title || null, artistFieldPresent: Boolean(embed?.author_name)};
  }

  // MusicBrainz public metadata can expose official Spotify recording URLs.
  const mbCandidates = await findViaMusicBrainz(song, cache);
  if (cache.stopped) return;
  for (const trackUrl of mbCandidates) {
    cache.spotifyCandidateCount = (cache.spotifyCandidateCount || 0) + 1;
    if (await spotifyOembed(trackUrl, song, cache)) {
      cache.entries[keyOf(song)] = {status: "validated", spotifyTrackUrl: trackUrl, title: song.title, artist: song.artist, source: "MusicBrainz recording URL relation + Spotify oEmbed"};
      return;
    }
    if (cache.stopped) return;
  }

  const deezerIsrcs = await findViaDeezer(song, cache);
  if (cache.stopped) return;
  for (const isrc of deezerIsrcs) {
    const deezerUrl = `https://api.deezer.com/track/isrc:${encodeURIComponent(isrc)}`;
    const deezer = await request(deezerUrl, "deezer-isrc", cache);
    if (!deezer) return;
    if (deezer.isrc !== isrc || normalize(deezer.artist?.name || "") !== normalize(song.artist) ||
        normalize(deezer.title || "") !== normalize(song.title) || versionWords.test(deezer.title || "")) continue;
    // ISRC is not a Spotify ID; without an official crosswalk to a Spotify URL, do not infer one.
  }

  const itunesUrl = new URL("https://itunes.apple.com/search");
  itunesUrl.search = new URLSearchParams({term: `${song.title} ${song.artist}`, entity: "song", limit: "10", country: "gb"});
  const search = await request(itunesUrl, "itunes", cache);
  if (!search) return;
  const exact = (search.results || []).filter(result => strictMatch(song, result));
  const links = [...new Set(exact.map(result => spotifyFromItunes(result.trackViewUrl)).filter(Boolean))];
  if (!links.length) {
    cache.entries[keyOf(song)] = {status: "not-found", candidates: 0};
    return;
  }
  cache.entries[keyOf(song)] = {status: "no-validated-spotify-match", candidates: links.length};
}

async function main() {
  const cache = loadCache();
  // The documented public Odesli API returned 401 PUBLIC_API_ACCESS_DEPRECATED.
  // Do not retry it; continue solely using metadata relations and oEmbed.
  if (cache.stopped && cache.resumeAfter && Date.now() < Date.parse(cache.resumeAfter)) {
    console.log(`Paused: ${cache.stopped} Resume after ${cache.resumeAfter}`);
    return;
  }
  cache.stopped = null;
  const context = {window: {}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "deck.js"), "utf8"), context);
  const songs = context.window.DECK;
  if (!Number.isInteger(cache.nextIndex) || cache.nextIndex < 0 || cache.nextIndex >= songs.length) cache.nextIndex = 0;
  const supplied = [
    ["Bohemian Rhapsody", "Queen", "1KRpJeeB2JEG6AW6Uri3QX"],
    ["Billie Jean", "Michael Jackson", "6vR5u5b8JeRESx5nZaIWx6"],
    ["Dancing Queen", "ABBA", "0GjEhVFGZW8afUYGChu3Rr"],
    ["Poker Face", "Lady Gaga", "1QV6tiMFM6fSOKOGLMHYYg"],
    ["Africa", "Toto", "4POsy1rEON6leL8oUPNL35"]
  ];
  for (const [title, artist, id] of supplied) {
    const song = songs.find(item => item.title === title && item.artist === artist);
    if (!song || cache.entries[keyOf(song)]?.candidate) continue;
    const trackUrl = spotifyUrlFromId(id);
    const embed = await request(new URL(`https://open.spotify.com/oembed?url=${encodeURIComponent(trackUrl)}`), "spotify-oembed-candidates", cache);
    if (!embed) break;
    cache.entries[keyOf(song)] = {
      status: normalize(embed.title || "") === normalize(title) && !versionWords.test(embed.title || "")
        ? "spotify-artist-unverified" : "spotify-title-mismatch",
      candidate: trackUrl, spotifyTitle: embed.title || null,
      artistFieldPresent: Boolean(embed.author_name)
    };
    await sleep(1100);
  }
  saveCache(cache);
  let completed = 0;
  for (let index = cache.nextIndex || 0; index < songs.length; index++) {
    if (cache.stopped) break;
    const song = songs[index];
    if (cache.entries[keyOf(song)]?.status === "validated") { cache.nextIndex = index + 1; continue; }
    await resolveSong(song, cache);
    cache.nextIndex = cache.stopped ? index : index + 1;
    saveCache(cache);
    completed++;
    if (cache.stopped) break;
    await sleep(1100);
    if (completed >= 24) break; // short batches; rerun to resume
  }
  const validated = Object.values(cache.entries).filter(entry => entry.status === "validated").length;
  const titleOnly = Object.values(cache.entries).filter(entry => entry.status === "spotify-artist-unverified").length;
  console.log(`Batch checked ${completed}; validated ${validated}/${songs.length}; Spotify candidates with title-only oEmbed ${titleOnly}; MusicBrainz Spotify URL relations seen ${cache.spotifyCandidateCount || 0}; next index ${cache.nextIndex}.`);
  if (cache.stopped) console.log(`Stopped: ${cache.stopped}${cache.resumeAfter ? ` Resume after ${cache.resumeAfter}` : ""}`);
  saveCache(cache);
  applyValidated(cache, songs);
}

function applyValidated(cache, songs) {
  const deckPath = path.join(__dirname, "deck.js");
  const context = {window: {}};
  vm.runInNewContext(fs.readFileSync(deckPath, "utf8"), context);
  const current = context.window.DECK;
  const result = current.map(song => {
    const entry = cache.entries[keyOf(song)];
    return entry?.status === "validated" && entry.title === song.title && entry.artist === song.artist &&
      validTrackUrl(entry.spotifyTrackUrl) ? {...song, spotifyTrackUrl: entry.spotifyTrackUrl} : song;
  });
  if (result.some((song, index) => song.title !== current[index].title ||
      song.artist !== current[index].artist || song.year !== current[index].year)) {
    throw new Error("Deck identity/order changed; refusing to write.");
  }
  fs.writeFileSync(deckPath, `window.DECK =\n${JSON.stringify(result, null, 2)};\n`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
