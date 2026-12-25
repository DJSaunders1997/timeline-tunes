/* The app keeps the current game in memory only. */
(() => {
  'use strict';
  const root = document.getElementById('app');
  const escape = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  let game;
  let message = '';
  const settingKey = 'timeline-tunes-auto-open-spotify';
  let autoOpenSpotify = true;
  try { autoOpenSpotify = window.localStorage.getItem(settingKey) !== 'false'; } catch (_) { /* storage is optional */ }

  function spotifySearch(card) {
    return `https://open.spotify.com/search/${encodeURIComponent(`${card.title} ${card.artist}`)}`;
  }
  function openSpotifyForDJ(card) {
    if (!autoOpenSpotify || !card) return;
    try { window.open(spotifySearch(card), '_blank', 'noopener,noreferrer'); } catch (_) { /* manual links remain available */ }
  }

  function setup() {
    game = null;
    root.innerHTML = `<section class="hero">
      <div class="eyebrow">Pass the phone · Play together</div>
      <h1>Put the music<br>in its place.</h1>
      <p>Listen to a song, place it in time, and race your friends to ten cards.</p>
      <p class="notice"><strong>DJ mode:</strong> One person privately opens each song, plays it in their own music app, then hides it before passing the phone back.</p>
      <form id="setup" class="panel">
        <h2>Who's playing?</h2>
        <label for="count">Number of players</label>
        <select id="count">${Array.from({length: 9}, (_, i) => `<option value="${i + 2}">${i + 2} players</option>`).join('')}</select>
        <label class="setting"><input type="checkbox" id="auto-open-spotify" ${autoOpenSpotify ? 'checked' : ''}> Auto-open Spotify search for DJ</label>
        <div id="names"></div>
        <div id="setup-error" class="error" role="alert"></div>
        <div class="actions"><button type="submit">Start the game →</button></div>
      </form>
      <details class="panel"><summary>How to play</summary>
        <p>The DJ privately taps “DJ only”, plays the song in their own app or on another device, and hides the details before handing the phone back. Players listen, choose a slot, then reveal. Place ten songs to win. A correct title and artist earns a token; spend tokens to skip, challenge or buy a card. The DJ must not compete on a song they have seen.</p>
      </details>
    </section>`;
    const count = document.getElementById('count');
    const names = document.getElementById('names');
    function renderNames() {
      const old = [...names.querySelectorAll('input')].map(input => input.value);
      names.innerHTML = Array.from({length: Number(count.value)}, (_, i) =>
        `<label for="name${i}">Player ${i + 1}</label><input id="name${i}" maxlength="30" autocomplete="off" value="${escape(old[i] || '')}" placeholder="Player ${i + 1}">`).join('');
    }
    count.addEventListener('change', renderNames);
    renderNames();
    document.getElementById('setup').addEventListener('submit', event => {
      event.preventDefault();
      const players = [...names.querySelectorAll('input')].map(input => input.value.trim());
      if (players.some(name => !name)) {
        document.getElementById('setup-error').textContent = 'Please enter a name for every player.';
        return;
      }
      try { start(players); } catch (error) {
        document.getElementById('setup-error').textContent = error.message;
      }
    });
  }

  // Game rendering and event handling are below.
  function songCard(card) {
    return `<article class="card"><div class="year">${escape(card.year)}</div><div class="song">${escape(card.title)}</div><div class="artist">${escape(card.artist)}</div></article>`;
  }

  function slotLabel(timeline, i) {
    if (i === 0) return 'Before';
    if (i === timeline.length) return 'After';
    return 'Between';
  }

  function timelineMarkup(player, slots, selected, action) {
    let html = '<div class="timeline">';
    for (let i = 0; i <= player.timeline.length; i++) {
      if (slots) html += `<button class="slot ${selected === i ? 'selected' : ''}" data-action="${action}" data-slot="${i}" aria-pressed="${selected === i}">${slotLabel(player.timeline, i)}</button>`;
      if (i < player.timeline.length) html += songCard(player.timeline[i]);
    }
    return html + '</div>';
  }

  function playersMarkup(activeIndex, activeSlots, selected, action) {
    return game.players.map((player, index) => `<section class="panel player ${index === activeIndex ? 'active' : ''}">
      <div class="player-head"><h3>${escape(player.name)} ${index === activeIndex ? '· playing' : ''}</h3>
      <span class="meta">${player.timeline.length} / 10 cards · ${player.tokens} tokens</span></div>
      ${timelineMarkup(player, index === activeIndex && activeSlots, selected, action)}
    </section>`).join('');
  }

  function djMarkup() {
    return `<div class="hidden-card">
      <div class="eyebrow">Mystery song</div><strong>Pass to the DJ ♫</strong>
      <p>Players look away. The DJ opens the song privately and plays it in their own music app.</p>
      <button class="secondary" data-action="show-dj">DJ only — tap to see song to play</button>
    </div>`;
  }

  let selected = null, challenger = '', challengeSlot = null, guessTitle = '', guessArtist = '';
  let result = null;
  const resetTurn = () => { selected = null; challenger = ''; challengeSlot = null; guessTitle = ''; guessArtist = ''; };

  function start(players) {
    if (!Array.isArray(window.DECK) || !window.DECK.length) throw new Error('The song deck could not be loaded.');
    game = GameLogic.setup(players, window.DECK);
    result = null;
    resetTurn();
    if (game.phase === 'playing') GameLogic.draw(game);
    render();
  }

  function render() {
    if (game.phase !== 'playing') {
      const winners = game.winner !== null ? [game.players[game.winner]] : game.tied.map(id => game.players[id]);
      root.innerHTML = `<section class="winner"><div class="eyebrow">${game.phase === 'ended' ? 'Deck exhausted' : 'We have a winner'}</div>
        <h1>${winners.map(p => escape(p.name)).join(' & ') || 'Game over'}!</h1>
        <p>${game.phase === 'ended' ? 'Most cards wins. Ties are shared.' : 'First to ten cards!'}</p>
        ${result ? `<p>${escape(result)}</p>` : ''}
        <button data-action="restart">Play again</button></section>${playersMarkup(-1, false)}`;
      return;
    }
    if (result !== null) {
      root.innerHTML = `<div class="eyebrow">Turn complete</div><h1>The reveal</h1>
        <div class="panel"><p>${escape(result)}</p><button data-action="next">Next player →</button></div>
        ${playersMarkup(-1, false)}`;
      return;
    }
    const active = game.players[game.currentPlayer];
    const pending = game.pending;
    if (pending.djVisible) {
      const card = GameLogic.djDetails(game);
      const query = encodeURIComponent(`${card.title} ${card.artist}`);
      // Generate search links from the known metadata, never treat searches as track matches.
      const spotifyUrl = `https://open.spotify.com/search/${query}`;
      const youtubeUrl = `https://music.youtube.com/search?q=${query}`;
      root.innerHTML = `<section class="panel dj-private"><div class="eyebrow">DJ only · players look away</div>
        <h1>Play this song</h1><p class="dj-song">${escape(card.title)}<br><span>${escape(card.artist)}</span></p>
        <p>Play it in your own app or on another device. Don't reveal the answer to players.</p>
        <div class="actions"><a class="external-link" target="_blank" rel="noopener noreferrer" href="${escape(spotifyUrl)}">Search Spotify ↗</a>
          <a class="external-link" target="_blank" rel="noopener noreferrer" href="${escape(youtubeUrl)}">Search YouTube Music ↗</a></div>
        <div class="actions"><button data-action="hide-dj">Hide song &amp; return to players</button></div></section>`;
      return;
    }
    const placed = pending.slot !== null;
    root.innerHTML = `<div class="eyebrow">Original mode · turn ${game.turn}</div><h1>${escape(active.name)}'s turn</h1>
      <p>${game.deck.length} songs left · First to 10 cards wins</p>
      ${message ? `<p class="notice" role="status">${escape(message)}</p>` : ''}
      ${djMarkup()}
      <section class="panel"><h2>${placed ? 'Challenge or reveal' : 'Pick your place in time'}</h2>
        ${placed ? `<p>${escape(active.name)} chose slot ${pending.slot + 1}. Another player can challenge a different slot before revealing.</p>` :
          `<p>Tap a slot in your timeline below, then lock it in. Pass to the DJ before skipping; the next song may open immediately.</p>
          <div class="actions"><button class="secondary" data-action="skip" ${active.tokens < 1 ? 'disabled' : ''}>Skip · 1 token · DJ only</button>
          <button class="secondary" data-action="buy" ${active.tokens < 3 || game.boughtThisTurn || !game.deck.length ? 'disabled' : ''}>Buy a card · 3 tokens</button></div>
          <fieldset><legend>Optional: name that tune</legend><p class="small">Get both right to earn one token, up to five. We'll check after reveal.</p>
          <div class="row"><div class="grow"><label for="guess-title">Song title</label><input id="guess-title" maxlength="120" value="${escape(guessTitle)}"></div>
          <div class="grow"><label for="guess-artist">Artist</label><input id="guess-artist" maxlength="120" value="${escape(guessArtist)}"></div></div></fieldset>
          <button data-action="place" ${selected === null ? 'disabled' : ''}>Lock in placement</button>`}
        ${placed && !pending.challenge ? `<fieldset><legend>Optional challenge · 1 token</legend>
          <label for="challenger">Who's challenging?</label><select id="challenger"><option value="">No challenge</option>
          ${game.players.filter(p => p.id !== active.id).map(p => `<option value="${p.id}" ${String(p.id) === challenger ? 'selected' : ''} ${p.tokens < 1 ? 'disabled' : ''}>${escape(p.name)} (${p.tokens} tokens)</option>`).join('')}</select>
          ${challenger !== '' ? `<p class="small">Choose a different slot in ${escape(active.name)}'s timeline below.</p><button data-action="challenge" ${challengeSlot === null ? 'disabled' : ''}>Confirm challenge</button>` : ''}</fieldset>` : ''}
        ${pending.challenge ? `<p class="notice">${escape(game.players[pending.challenge.challengerId].name)} challenged slot ${pending.challenge.index + 1}.</p>` : ''}
        ${placed ? '<button data-action="reveal">Reveal song</button>' : ''}
      </section>
      ${playersMarkup(game.currentPlayer, !placed || (challenger !== '' && !pending.challenge), placed ? challengeSlot : selected, placed ? 'challenge-slot' : 'slot')}`;
  }

  root.addEventListener('input', event => {
    if (event.target.id === 'guess-title') guessTitle = event.target.value;
    if (event.target.id === 'guess-artist') guessArtist = event.target.value;
  });
  root.addEventListener('change', event => {
    if (event.target.id === 'auto-open-spotify') {
      autoOpenSpotify = event.target.checked;
      try { window.localStorage.setItem(settingKey, String(autoOpenSpotify)); } catch (_) { /* use in-memory setting */ }
    }
    if (event.target.id === 'challenger') { challenger = event.target.value; challengeSlot = null; render(); }
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || !game) return;
    const action = button.dataset.action;
    try {
      if (action === 'restart') { message = ''; setup(); return; }
      if (action === 'next') { result = null; message = ''; resetTurn(); GameLogic.draw(game); render(); return; }
      if (action === 'show-dj') {
        GameLogic.showDJ(game);
        openSpotifyForDJ(GameLogic.djDetails(game));
        render();
        return;
      }
      if (action === 'hide-dj') { GameLogic.hideDJ(game); render(); return; }
      if (action === 'slot') selected = Number(button.dataset.slot);
      if (action === 'challenge-slot') {
        const index = Number(button.dataset.slot);
        if (index === game.pending.slot) throw new Error('Choose a different slot from the active player.');
        challengeSlot = index;
      }
      if (action === 'skip') {
        const replacement = GameLogic.skip(game);
        resetTurn();
        message = 'Song skipped.';
        if (replacement) {
          GameLogic.showDJ(game);
          openSpotifyForDJ(replacement);
        }
      }
      if (action === 'buy') {
        const card = GameLogic.buy(game);
        selected = null;
        message = `Bought: ${card.year} · ${card.title} — ${card.artist}`;
        if (game.phase !== 'playing') result = message;
      }
      if (action === 'place') { GameLogic.place(game, undefined, selected); message = ''; }
      if (action === 'challenge') {
        GameLogic.challenge(game, Number(challenger), game.currentPlayer, challengeSlot);
        message = '';
      }
      if (action === 'reveal') {
        let guess = null;
        if (guessTitle.trim() || guessArtist.trim()) guess = GameLogic.guess(game, game.currentPlayer, guessTitle, guessArtist);
        const outcome = GameLogic.reveal(game);
        result = `${outcome.card.year} · ${outcome.card.title} — ${outcome.card.artist}. ` +
          (outcome.correct ? 'Correct placement!' : outcome.stolen ? 'Wrong placement — the challenger steals the card!' : 'Wrong placement — card discarded.') +
          (guess ? (guess.correct ? (guess.tokenAwarded ? ' Title and artist correct: +1 token.' : ' Title and artist correct — already at the 5-token maximum.') : ' Title and artist guess not both correct.') : '');
      }
      render();
    } catch (error) { message = error.message; render(); }
  });
  setup();
})();
