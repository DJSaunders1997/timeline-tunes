"use strict";

// Strict checks for search-index candidates before oEmbed title validation.
// Never fetches media; artist evidence comes from the search index snippet.
const normalize = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const versionWords = /\b(live|remix|acoustic|demo|instrumental|karaoke|cover|edit|version|mix|dub|mono|stereo|re-?record(?:ed|ing)?|tribute|commentary|backing track|acapella|a cappella|piano|orchestral|extended|radio)\b/i;
const safeVersion = /\s*(?:\((?:(?:19|20)\d{2}\s+)?remaster(?:ed)?\)|-\s*(?:(?:19|20)\d{2}\s+)?remaster(?:ed)?(?:\s+(?:19|20)\d{2})?|-?\s*(?:original\s+)?single\s+version)\s*/gi;
const coverPhrases = /(as made famous by|originally performed by|made famous by|in the style of|tribute to|karaoke version|soundmachine|ringtone masters|studio allstars|the rock heroes|guitar instrumentals|piano plays|piano instrumental|sing2piano|party city|jive bunny|smart baby lullaby)/i;
const recMarkers = /(recommended based on this song|fans also like|popular tracks by|popular releases by|similar tracks|recommended tracks|see more)/i;
const canonical = /^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]{22}$/;

function headingTitle(heading, artist) {
  let text = String(heading || "").trim()
    .replace(/\s*\|\s*spotify\s*$/i, "")
    .replace(/\s+-\s+spotify\s*$/i, "")
    .replace(/\s+-\s+song,?\s+lyrics,?\s+and\s+music\s+video\s+by\s+.*$/i, "")
    .replace(/\s+-\s+song\s+and\s+lyrics\s+by\s+.*$/i, "")
    .replace(/\s+-\s+song\s+and\s+lyrics\s+.*$/i, "")
    .replace(/\s+-\s+lyrics\s+by\s+.*$/i, "")
    .replace(/\s+-\s+track\s+by\s+.*$/i, "")
    .replace(safeVersion, " ");
  const artistName = normalize(artist);
  if (artistName) {
    const tail = ` - ${artistName}`;
    const plain = normalize(text);
    if (plain.endsWith(tail)) text = text.slice(0, text.length - (` - ${artist}`).length);
    const dash = text.lastIndexOf(" - ");
    if (dash > 0 && normalize(text.slice(dash + 3)) === artistName) text = text.slice(0, dash);
  }
  return text.trim();
}

function evidenceHead(snippet) {
  const text = String(snippet || "");
  const marker = text.search(recMarkers);
  return marker >= 0 ? text.slice(0, marker) : text;
}

function validateCandidate(song, candidate) {
  if (!candidate || typeof candidate !== "object") return {ok: false, reason: "no candidate"};
  const url = candidate.spotifyTrackUrl;
  if (!canonical.test(String(url || ""))) return {ok: false, reason: "non-canonical track URL"};
  const heading = String(candidate.heading || "");
  const title = headingTitle(heading, song.artist);
  if (normalize(title) !== normalize(song.title)) return {ok: false, reason: "title mismatch"};
  if (versionWords.test(title) && !versionWords.test(song.title)) return {ok: false, reason: "version in title"};
  if (coverPhrases.test(heading)) return {ok: false, reason: "cover/tribute/karaoke heading"};
  const head = evidenceHead(candidate.snippet || "");
  const headNorm = normalize(head);
  if (!headNorm.includes(normalize(song.artist))) return {ok: false, reason: "artist not confirmed"};
  if (coverPhrases.test(head)) return {ok: false, reason: "cover/tribute/karaoke evidence"};
  const yearMatch = head.match(/\b(19\d{2}|20\d{2})\b/);
  const evidenceYear = yearMatch ? Number(yearMatch[1]) : null;
  const durationMatch = head.match(/\b(\d{1,2}):([0-5]\d)\b/);
  if (durationMatch) {
    const minutes = Number(durationMatch[1]);
    if (minutes < 1 || minutes > 10) return {ok: false, reason: "implausible duration"};
  }
  return {
    ok: true, spotifyTrackUrl: url, heading, title, evidenceYear,
    evidenceDuration: durationMatch ? durationMatch[0] : null
  };
}

function validateOembed(song, oembed) {
  if (!oembed || typeof oembed !== "object") return false;
  const title = String(oembed.title || "");
  return normalize(headingTitle(title, "")) === normalize(song.title) &&
    !(versionWords.test(title) && !versionWords.test(song.title)) &&
    !coverPhrases.test(title);
}

module.exports = {normalize, headingTitle, validateCandidate, validateOembed, canonical, versionWords, coverPhrases};
