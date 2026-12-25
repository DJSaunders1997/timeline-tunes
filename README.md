# Timeline Tunes

An unofficial pass-and-play music timeline prototype for 2–10 players. **Not ready to publish or play: music playback is disabled pending a source licensed for this game.** No audio is included in this repository.

## Play

Serve this folder with a static server to test the interface on one shared device; it cannot yet play music. Intended rules: each player starts with two tokens and one revealed song. On your turn, listen to the hidden song and choose where it belongs in your timeline. Optionally guess both title and artist to earn a token (maximum five). Same-year neighbours count as correct on either side.

- Spend one token to skip the hidden song.
- Before reveal, another player may spend one token to challenge by choosing a different slot. If the original placement is wrong and the challenge is right, the challenger steals the card.
- Once per turn before placing, spend three tokens to buy a revealed card for your own timeline.
- First to ten cards wins. If the deck runs out, the game ends and the player or players with the most cards win.

Original mode only. Pro, Expert, co-op and save/resume are not included. Since this is a shared device, players should take turns honestly rather than looking at source or network requests to see the hidden song.

## Develop

The site uses static HTML, CSS and JavaScript with relative asset paths, and works under a GitHub Pages repository subpath. No build is needed to play.

Run the game logic tests with:

```sh
node test.js
```

The draft seed (`seed.js`) supplies intended original release years, rather than relying on iTunes release dates for remasters or reissues; further year verification is needed. The experimental resolver (`node resolve-deck.js`) matches title and artist exactly against iTunes and preserves the existing deck if entries remain unresolved. The current draft deck contains 61 matched songs (1960s–1980s); iTunes rejected further requests while it was generated. The 196-song seed also covers the 1950s–2020s, but its unresolved entries are not in the deck. Stored preview URLs are not used by the app.

The current deck is too small to guarantee a ten-card win with seven or more players; exhaustion can end the game first. The resolver reuses cached URLs and does not check whether they have expired; it needs revision before use with any licensed provider.

## Preview and deployment notes

Apple's [Search API terms](https://performance-partners.apple.com/search-api) say song previews are only for promoting store content, not for entertainment. This game does not meet that stated purpose. Spotify's [widget terms](https://developer.spotify.com/business/documentation/embeds/terms) also require written approval for games and prohibit obscuring widgets. Therefore neither service is integrated for playback; identify and obtain a source licensed for this use before publishing.

In a headless Chrome test from `https://djsaunders1997.github.io`, browser `fetch` of iTunes Search returned HTTP 200; fetching a two-byte range of a returned preview returned HTTP 206 with a `cors` response. This confirms the tested request, not the availability of every track in every country.

Once a suitable source and rights are secured, GitHub Pages can publish the repository's `main` branch from `/ (root)`. The site's paths are relative.
