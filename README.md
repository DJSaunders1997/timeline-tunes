# Timeline Tunes

An unofficial pass-and-play music timeline game for 2–10 players, with an external DJ. No audio files, streaming players or music credentials are included.

## Play

On the shared device, players look away while a DJ taps **DJ only — tap to see song to play**. The DJ opens Spotify (or the YouTube Music fallback), selects the matching track and plays it in their own app or on another device. They then tap **Hide song & return to players**, and hand the device back. The DJ must not compete or challenge on a song they have seen. Spotify search links are searches, not verified track links; check the song before playing it.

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

The draft seed (`seed.js`) supplies intended original release years rather than relying on remaster or reissue dates; further year verification is needed. The metadata-only resolver (`node resolve-deck.js`) requires an exact normalized title and artist match from iTunes for new entries. It caches matches and preserves existing songs if requests are blocked.

The deck currently has 63 songs: 61 resolved in an earlier run and two freshly matched by title and artist. The earlier run did not retain raw match evidence, so its legacy matches have not been independently revalidated. iTunes returned HTTP 403 before more entries could be matched. The 211-song seed spans the 1960s–2020s, but the current deck covers only the 1960s–1980s. It is too small to guarantee a ten-card win with seven or more players; exhaustion can end the game first.

Spotify's official search API returned HTTP 401 without an access token; no Spotify credentials were requested. The DJ gets a clearly labelled Spotify search and YouTube Music fallback search, not an asserted track match. Search results and availability are determined by those services.

## Preview and deployment notes

Apple's [Search API terms](https://performance-partners.apple.com/search-api) say song previews are only for promoting store content, not for entertainment. Spotify's [widget terms](https://developer.spotify.com/business/documentation/embeds/terms) require written approval for games and prohibit obscuring widgets. Therefore no previews or embedded players are used. The DJ follows external links and uses their own music app, subject to that service's own terms and availability.

In a headless Chrome test from `https://djsaunders1997.github.io`, browser `fetch` of iTunes Search returned HTTP 200; fetching a two-byte range of a returned preview returned HTTP 206 with a `cors` response. This confirms the tested request, not the availability of every track in every country.

GitHub Pages can publish the repository's `main` branch from `/ (root)`. The site's paths are relative.
