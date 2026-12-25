# Timeline Tunes

An unofficial cooperative music timeline game. No audio files, streaming players or music credentials are included.

## Play

Start with one shared card and zero points. Tap **Play song** to open Spotify, choose where the song goes, optionally enter title and artist, then tap **Reveal**. The team earns one point each for the correct time slot, artist and title. Blank guesses have no penalty. A correct placement adds the song to the shared timeline; a wrong placement discards it.

**Skip song** is free. Ten cards is a milestone, not an ending. Discarded songs reshuffle when the draw pile runs out; if every song was kept, copies of timeline songs are recycled so play can continue. An unfinished game can be continued on the same device when localStorage is available.

Spotify opens a validated direct track link where available and otherwise opens a search. Playback is controlled by Spotify and may not start automatically on every device. If a browser blocks the popup, use the displayed Spotify or YouTube Music link. The app does not stream music itself. Search results and availability are determined by those services.

## Develop

The site uses static HTML, CSS and JavaScript with relative asset paths, and works under a GitHub Pages repository subpath. No build is needed to play.

Run the game logic tests with:

```sh
node --test test.js ui.test.js deck.test.js
```

The curated seed (`seed.js`) uses the first release year of the named artist's song, not a remaster, reissue or later chart peak. For covers, the named artist's release is used. **Take On Me** is dated to a-ha's first 1984 recording; the better-known re-recording appeared in 1985.

The deck has **259 songs**: 35 from the 1960s, 55 from the 1970s, 39 from the 1980s, 31 from the 1990s, 30 from the 2000s, 32 from the 2010s and 37 from the 2020s. All 63 songs from the previous deck remain. To rebuild after changing the seed, run `node build-deck.js`; it deduplicates entries and generates search links without network access or audio files. Songs are curated metadata, not individually verified Spotify matches.

Direct Spotify track coverage is currently **0/259**; every song falls back to a search link. Odesli's API returned HTTP 401 `PUBLIC_API_ACCESS_DEPRECATED`, and three public song.link pages returned HTTP 200 without Spotify track IDs in their returned HTML. Spotify's public oEmbed returned matching titles but no artist field for the checked candidates; Spotify's [User Guidelines](https://www.spotify.com/uk/legal/user-guidelines/) prohibit automated scraping of its pages. MusicBrainz returned HTTP 503. `node resolve-deck.js` keeps a resumable metadata-only cache and respects service limits; no credentials, audio or artwork are requested.

## Preview and deployment notes

Apple's [Search API terms](https://performance-partners.apple.com/search-api) say song previews are only for promoting store content, not for entertainment. Spotify's [widget terms](https://developer.spotify.com/business/documentation/embeds/terms) require written approval for games and prohibit obscuring widgets. Therefore no previews or embedded players are used. The DJ follows external links and uses their own music app, subject to that service's own terms and availability.

In a headless Chrome test from `https://djsaunders1997.github.io`, browser `fetch` of iTunes Search returned HTTP 200; fetching a two-byte range of a returned preview returned HTTP 206 with a `cors` response. This confirms the tested request, not the availability of every track in every country.

GitHub Pages can publish the repository's `main` branch from `/ (root)`. The site's paths are relative.
