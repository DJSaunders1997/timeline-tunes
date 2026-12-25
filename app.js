(() => {
  'use strict';
  const root = document.getElementById('app');
  const saveKey = 'timeline-tunes-game-v1';
  const esc = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  let game = null, phase = 'play', sheet = '', result = null, selected = null;
  let titleGuess = '', artistGuess = '', draftTitle = '', draftArtist = '', challenger = null, bought = null;
  let count = 2, names = [], error = '';

  function savedGame() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(saveKey));
      if (saved && saved.version === 1 && saved.game &&
          Array.isArray(saved.game.players) && saved.game.players.length >= 2 &&
          Array.isArray(saved.game.deck)) return saved;
    } catch (_) { /* storage is optional */ }
    return null;
  }
  function save() {
    if (!game) return;
    try {
      window.localStorage.setItem(saveKey, JSON.stringify({
        version: 1, game, phase, result, selected, titleGuess, artistGuess
      }));
    } catch (_) { /* play without persistence */ }
  }
  function clearSave() {
    try { window.localStorage.removeItem(saveKey); } catch (_) { /* optional */ }
  }
  function openSong(card) {
    if (!card) return;
    const url = `https://open.spotify.com/search/${encodeURIComponent(`${card.title} ${card.artist}`)}`;
    try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (_) { /* manual link in Tokens */ }
  }
  function youtube(card) {
    return `https://music.youtube.com/search?q=${encodeURIComponent(`${card.title} ${card.artist}`)}`;
  }
  function resetTurn() {
    phase = 'play'; sheet = ''; result = null; selected = null;
    titleGuess = ''; artistGuess = ''; draftTitle = ''; draftArtist = ''; challenger = null; bought = null; error = '';
  }
  function setup() {
    game = null; sheet = ''; error = '';
    const canContinue = !!savedGame();
    root.innerHTML = `<section class="app setup">
      <h1 class="title">Timeline <span class="accent">Tunes</span></h1>
      <div class="count"><button type="button" class="secondary" data-action="count-down" aria-label="Fewer players" ${count <= 2 ? 'disabled' : ''}>−</button>
      <strong>${count} players</strong>
      <button type="button" class="secondary" data-action="count-up" aria-label="More players" ${count >= 10 ? 'disabled' : ''}>+</button></div>
      <form id="setup"><div id="names" class="names">${Array.from({length: count}, (_, i) =>
        `<input id="name${i}" maxlength="30" autocomplete="off" aria-label="Player ${i + 1} name" placeholder="Player ${i + 1}" value="${esc(names[i] || '')}">`).join('')}</div>
        <div id="setup-error" class="error" role="alert"></div>
        <button class="primary" type="submit">Start</button></form>
      ${canContinue ? '<button class="link" data-action="continue">Continue</button>' : ''}
    </section>`;
    document.getElementById('setup').addEventListener('submit', event => {
      event.preventDefault();
      const values = Array.from({length: count}, (_, i) => (document.getElementById(`name${i}`).value || '').trim() || `Player ${i + 1}`);
      try {
        game = GameLogic.setup(values, window.DECK);
        resetTurn();
        if (game.phase === 'playing') GameLogic.draw(game);
        render();
      } catch (e) { document.getElementById('setup-error').textContent = e.message; }
    });
  }
  function slotLabel(timeline, i) {
    if (i === 0) return `Before ${timeline[0].year}`;
    if (i === timeline.length) return `After ${timeline[i - 1].year}`;
    return `Between ${timeline[i - 1].year}–${timeline[i].year}`;
  }
  function timeline(player, slots, challengeSlots = false) {
    let output = '<div class="timeline">';
    for (let i = 0; i <= player.timeline.length; i++) {
      if (slots) {
        const disabled = (challengeSlots && i === selected) || (!challengeSlots && !!game.pending.challenge);
        output += `<button type="button" class="slot ${!challengeSlots && selected === i ? 'selected' : ''}"
          data-action="${challengeSlots ? 'challenge-slot' : 'slot'}" data-slot="${i}"
          ${disabled ? 'disabled' : ''} aria-pressed="${!challengeSlots && selected === i}">${esc(slotLabel(player.timeline, i))}</button>`;
      }
      if (i < player.timeline.length) {
        const card = player.timeline[i];
        output += `<article class="card"><div class="year">${esc(card.year)}</div><div class="song">${esc(card.title)}</div><div class="artist">${esc(card.artist)}</div></article>`;
      }
    }
    return output + '</div>';
  }
  function tokenSheet(active) {
    const card = game.pending.card;
    if (sheet === 'tokens') {
      return `<div class="sheet-backdrop"><section class="sheet open" role="dialog" aria-label="Tokens">
        <h2>Tokens · ${active.tokens}</h2>
        <button class="secondary" data-action="skip" ${selected !== null || active.tokens < 1 ? 'disabled' : ''}>Skip · 1</button>
        <button class="secondary" data-action="challenge" ${selected === null || game.pending.challenge ? 'disabled' : ''}>Challenge · 1</button>
        <button class="secondary" data-action="buy" ${selected !== null || active.tokens < 3 || game.boughtThisTurn || !game.deck.length ? 'disabled' : ''}>Buy card · 3</button>
        <button class="secondary" data-action="guess">Name it · +1</button>
        <a class="link" target="_blank" rel="noopener noreferrer" href="${esc(`https://open.spotify.com/search/${encodeURIComponent(`${card.title} ${card.artist}`)}`)}">Spotify ↗</a>
        <a class="link" target="_blank" rel="noopener noreferrer" href="${esc(youtube(card))}">YouTube Music ↗</a>
        <button class="cancel" data-action="cancel">Cancel</button>
      </section></div>`;
    }
    if (sheet === 'name-title') return `<div class="sheet-backdrop"><section class="sheet" role="dialog" aria-label="Song title">
      <h2>Song title?</h2><input id="guess-title" maxlength="120" value="${esc(draftTitle)}" aria-label="Song title">
      <button class="primary" data-action="name-next">Next</button><button class="cancel" data-action="cancel">Cancel</button></section></div>`;
    if (sheet === 'name-artist') return `<div class="sheet-backdrop"><section class="sheet" role="dialog" aria-label="Artist">
      <h2>Artist?</h2><input id="guess-artist" maxlength="120" value="${esc(draftArtist)}" aria-label="Artist">
      <button class="primary" data-action="name-done">Done</button><button class="cancel" data-action="cancel">Cancel</button></section></div>`;
    if (sheet === 'challenge-player') return `<div class="sheet-backdrop"><section class="sheet" role="dialog" aria-label="Challenger">
      <h2>Who's challenging?</h2>${game.players.filter(p => p.id !== active.id).map(p =>
        `<button class="secondary" data-action="challenge-player" data-player="${p.id}" ${p.tokens < 1 ? 'disabled' : ''}>${esc(p.name)} · ${p.tokens} tokens</button>`).join('')}
      <button class="cancel" data-action="cancel">Cancel</button></section></div>`;
    if (sheet === 'bought') return `<div class="sheet-backdrop"><section class="sheet" role="dialog" aria-label="Bought card">
      <h2>${esc(bought.year)}</h2><div class="result-song">${esc(bought.title)}</div><div class="muted">${esc(bought.artist)}</div>
      <button class="primary" data-action="cancel">Done</button></section></div>`;
    return '';
  }
  function finishGame() {
    const winners = game.winner !== null ? [game.players[game.winner]] : game.tied.map(id => game.players[id]);
    const lastCard = result ? result.card : bought;
    root.innerHTML = `<section class="app result"><div class="result-mark">★</div>
      <h1>${winners.map(p => esc(p.name)).join(' & ') || 'Game over'}!</h1>
      ${lastCard ? `<div class="result-year">${esc(lastCard.year)}</div><div class="result-song">${esc(lastCard.title)}</div><div class="muted">${esc(lastCard.artist)}</div>` : ''}
      <button class="primary" data-action="restart">Play again</button></section>`;
    clearSave();
  }
  function render() {
    if (game.phase !== 'playing') { finishGame(); return; }
    if (phase === 'result') {
      root.innerHTML = `<section class="app result"><div class="result-mark ${result.correct ? '' : 'wrong'}">${result.correct ? '✓' : '✗'}</div>
        <div class="result-year">${esc(result.card.year)}</div><div class="result-song">${esc(result.card.title)}</div>
        <div class="muted">${esc(result.card.artist)}</div>
        ${result.stolen ? `<div>${esc(result.challengerName)} steals!</div>` : ''}
        ${result.guessText ? `<div>${esc(result.guessText)}</div>` : ''}
        <button class="primary" data-action="next">Next player</button></section>`;
      save(); return;
    }
    const active = game.players[game.currentPlayer];
    const isChallengeSlot = sheet === 'challenge-slot';
    const oldTimeline = root.querySelector && root.querySelector('.timeline');
    const scrollPosition = oldTimeline ? oldTimeline.scrollLeft : 0;
    const scores = game.players.filter(p => p.id !== active.id)
      .map(p => `<span>${esc(p.name)} ${p.timeline.length}/10</span>`).join('');
    root.innerHTML = `<section class="app">
      <div class="turn-top"><h1>${esc(active.name)}'s turn</h1><span class="turn-meta">${active.tokens} tokens · ${active.timeline.length}/10</span></div>
      <div class="scores">${scores}</div>
      ${(phase === 'place' || isChallengeSlot) ? `<h2>${isChallengeSlot ? 'Choose a different slot' : 'Where does it go?'}</h2>` : ''}
      ${timeline(active, phase === 'place' || isChallengeSlot, isChallengeSlot)}
      <div class="controls">
        ${isChallengeSlot ? '<button class="secondary" data-action="cancel">Cancel</button>' :
          phase === 'play' ? '<button class="primary" data-action="play">▶ Play song (DJ)</button>' :
          selected !== null ? '<button class="primary" data-action="reveal">Reveal</button>' : ''}
        ${error ? `<div class="error" role="alert">${esc(error)}</div>` : ''}
        ${!isChallengeSlot ? `<div class="bottom"><button class="small-button" data-action="tokens" aria-expanded="${sheet === 'tokens'}">Tokens</button></div>` : ''}
      </div>
      ${tokenSheet(active)}
    </section>`;
    const newTimeline = root.querySelector && root.querySelector('.timeline');
    if (newTimeline) newTimeline.scrollLeft = scrollPosition;
    save();
  }
  root.addEventListener('input', event => {
    if (event.target.id === 'guess-title') draftTitle = event.target.value;
    if (event.target.id === 'guess-artist') draftArtist = event.target.value;
    if (/^name\d+$/.test(event.target.id)) names[Number(event.target.id.slice(4))] = event.target.value;
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'count-down' || action === 'count-up') {
        count = Math.max(2, Math.min(10, count + (action === 'count-up' ? 1 : -1)));
        setup(); return;
      }
      if (action === 'continue') {
        const saved = savedGame();
        if (!saved) { setup(); return; }
        ({game, phase, result, selected, titleGuess, artistGuess} = saved);
        sheet = ''; error = ''; render(); return;
      }
      if (!game) return;
      if (action === 'restart') { clearSave(); count = 2; names = []; setup(); return; }
      if (action === 'next') { resetTurn(); GameLogic.draw(game); render(); return; }
      if (action === 'tokens') sheet = sheet ? '' : 'tokens';
      if (action === 'cancel') { sheet = ''; challenger = null; error = ''; }
      if (action === 'play') { openSong(game.pending.card); phase = 'place'; }
      if (action === 'slot') {
        selected = Number(button.dataset.slot);
        GameLogic.place(game, undefined, selected);
      }
      if (action === 'skip') {
        const card = GameLogic.skip(game);
        resetTurn();
        if (card) { openSong(card); phase = 'place'; }
      }
      if (action === 'buy') {
        bought = GameLogic.buy(game);
        sheet = 'bought';
      }
      if (action === 'guess') { draftTitle = titleGuess; draftArtist = artistGuess; sheet = 'name-title'; }
      if (action === 'name-next') sheet = 'name-artist';
      if (action === 'name-done') { titleGuess = draftTitle; artistGuess = draftArtist; sheet = ''; }
      if (action === 'challenge') sheet = 'challenge-player';
      if (action === 'challenge-player') { challenger = Number(button.dataset.player); sheet = 'challenge-slot'; }
      if (action === 'challenge-slot') {
        GameLogic.challenge(game, challenger, game.currentPlayer, Number(button.dataset.slot));
        sheet = '';
      }
      if (action === 'reveal') {
        const challengerId = game.pending.challenge && game.pending.challenge.challengerId;
        let guess = null;
        if (titleGuess.trim() || artistGuess.trim()) guess = GameLogic.guess(game, game.currentPlayer, titleGuess, artistGuess);
        const outcome = GameLogic.reveal(game);
        result = {card: outcome.card, correct: outcome.correct, stolen: outcome.stolen,
          challengerName: challengerId == null ? '' : game.players[challengerId].name,
          guessText: guess && guess.correct ? (guess.tokenAwarded ? '+1 token' : '5 tokens max') : ''};
        phase = 'result'; sheet = '';
      }
      render();
    } catch (e) { error = e.message; sheet = ''; render(); }
  });
  setup();
})();
