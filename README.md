# Timeline Tunes

An unofficial pass-and-play music timeline game for 2–10 players, with an external DJ. No audio files, streaming players or music credentials are included.

## Play

On the shared device, players look away while a DJ taps **DJ only — tap to see song to play**. The DJ opens Spotify (or the YouTube Music fallback), selects the matching track and plays it in their own app or on another device. They then tap **Hide song & return to players**, and hand the device back. The DJ must not compete or challenge on a song they have seen. Spotify search links are searches, not verified track links; check the song before playing it.

By default, the DJ-only reveal tap opens Spotify search automatically. Turn off **Auto-open Spotify search for DJ** during setup to use the manual links only; the preference is saved on this device when browser storage is available. The **Skip · 1 token · DJ only** tap also opens the replacement song when enabled, so pass the device to the DJ first. If a browser blocks a popup, use the manual Spotify or YouTube Music link on the DJ screen.

Each player starts with two tokens and one revealed song. On your turn, listen and choose where it belongs in your timeline. Optionally guess both title and artist to earn a token (maximum five). Same-year neighbours count as correct on either side.

- Spend one token to skip the hidden song.
- Before reveal, another player may spend one token to challenge by choosing a different slot. If the original placement is wrong and the challenge is right, the challenger steals the card.
- Once per turn before placing, spend three tokens to buy a revealed card for your own timeline.
- First to ten cards wins. If the deck runs out, the game ends and the player or players with the most cards win.

Original mode only. Pro, Expert, co-op and save/resume are not included. Since this is a shared device, players should take turns honestly rather than looking at source or network requests to see the hidden song.

## Develop

The site uses static HTML, CSS and JavaScript with relative asset paths, and works under a GitHub Pages repository subpath. No build is needed to play.

Run the game logic tests with:

```sh
node --test test.js ui.test.js deck.test.js
```

The curated seed (`seed.js`) uses the first release year of the named artist's song, not a remaster, reissue or later chart peak. For covers, the named artist's release is used. **Take On Me** is dated to a-ha's first 1984 recording; the better-known re-recording appeared in 1985.

The deck has **259 songs**: 35 from the 1960s, 55 from the 1970s, 39 from the 1980s, 31 from the 1990s, 30 from the 2000s, 32 from the 2010s and 37 from the 2020s. All 63 songs from the previous deck remain. To rebuild after changing the seed, run `node build-deck.js`; it deduplicates entries and generates search links without network access or audio files. Songs are curated metadata, not individually verified Spotify matches.

Spotify's official search API returned HTTP 401 without an access token; no Spotify credentials were requested. The DJ gets a clearly labelled Spotify search and YouTube Music fallback search, not an asserted track match. Search results and availability are determined by those services.

## Preview and deployment notes

Apple's [Search API terms](https://performance-partners.apple.com/search-api) say song previews are only for promoting store content, not for entertainment. Spotify's [widget terms](https://developer.spotify.com/business/documentation/embeds/terms) require written approval for games and prohibit obscuring widgets. Therefore no previews or embedded players are used. The DJ follows external links and uses their own music app, subject to that service's own terms and availability.

In a headless Chrome test from `https://djsaunders1997.github.io`, browser `fetch` of iTunes Search returned HTTP 200; fetching a two-byte range of a returned preview returned HTTP 206 with a `cors` response. This confirms the tested request, not the availability of every track in every country.

GitHub Pages can publish the repository's `main` branch from `/ (root)`. The site's paths are relative.
