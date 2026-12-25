(() => {
  'use strict';
  const root = document.getElementById('app');
  const saveKey = 'timeline-tunes-score-v1';
  const esc = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  let game = null, phase = 'play', result = null, selected = null;
  let titleGuess = '', artistGuess = '', popupBlocked = false, error = '';

  function savedGame() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(saveKey));
      if (saved && saved.version === 1 && saved.game &&
          Array.isArray(saved.game.timeline) && Array.isArray(saved.game.deck) &&
          Number.isFinite(saved.game.score)) return saved;
    } catch (_) { /* storage is optional */ }
    return null;
  }
  function save() {
    if (!game) return;
    try {
      window.localStorage.setItem(saveKey, JSON.stringify({
        version: 1, game, phase, result, selected, titleGuess, artistGuess, popupBlocked
      }));
    } catch (_) { /* play without persistence */ }
  }
  function spotify(card) {
    const direct = card.spotifyTrackUrl;
    return typeof direct === 'string' && /^https:\/\/open\.spotify\.com\/track\/[a-zA-Z0-9]{22}(?:\?.*)?$/.test(direct)
      ? direct : `https://open.spotify.com/search/${encodeURIComponent(`${card.title} ${card.artist}`)}`;
  }
  function openSong(card) {
    if (!card) return false;
    try {
      const popup = window.open(spotify(card), '_blank', 'noopener,noreferrer');
      if (popup && typeof setTimeout === 'function') {
        const openedAt = Date.now();
        const direct = typeof card.spotifyTrackUrl === 'string' &&
          /^https:\/\/open\.spotify\.com\/track\/[a-zA-Z0-9]{22}(?:\?.*)?$/.test(card.spotifyTrackUrl);
        let hiddenSeen = !!document.hidden;
        let closed = false;
        const closePopup = () => {
          if (closed || !hiddenSeen || !direct || Date.now() - openedAt > 5000) return;
          closed = true;
          try { if (!popup.closed && typeof popup.close === 'function') popup.close(); } catch (_) {}
          try { if (typeof window.focus === 'function') window.focus(); } catch (_) {}
        };
        const noteHidden = () => {
          if (!document.hidden) return;
          hiddenSeen = true;
          // Run during the app-switch transition, before Android may freeze timers.
          setTimeout(closePopup, 50);
        };
        if (document.addEventListener) {
          document.addEventListener('visibilitychange', noteHidden, {once: true});
          document.addEventListener('pagehide', noteHidden, {once: true});
          document.addEventListener('pageshow', () => { closed = true; }, {once: true});
        }
        setTimeout(() => {
          closePopup();
        }, 800);
      }
      return popup === null;
    }
    catch (_) { return true; }
  }
  function youtube(card) {
    return `https://music.youtube.com/search?q=${encodeURIComponent(`${card.title} ${card.artist}`)}`;
  }
  function resetSong() {
    phase = 'play'; result = null; selected = null;
    titleGuess = ''; artistGuess = ''; popupBlocked = false; error = '';
  }
  function setup() {
    game = null; error = '';
    root.innerHTML = `<section class="app setup">
      <h1 class="title">Timeline <span class="accent">Tunes</span></h1>
      <button class="primary" data-action="start">Start</button>
      ${savedGame() ? '<button class="link" data-action="continue">Continue</button>' : ''}
    </section>`;
  }
  function slotLabel(timeline, i) {
    if (i === 0) return `Before ${timeline[0].year}`;
    if (i === timeline.length) return `After ${timeline[i - 1].year}`;
    return `Between ${timeline[i - 1].year}–${timeline[i].year}`;
  }
  function timeline(slots) {
    let output = '<div class="timeline">';
    for (let i = 0; i <= game.timeline.length; i++) {
      if (slots) output += `<button type="button" class="slot ${selected === i ? 'selected' : ''}"
        data-action="slot" data-slot="${i}" aria-pressed="${selected === i}">${esc(slotLabel(game.timeline, i))}</button>`;
      if (i < game.timeline.length) {
        const card = game.timeline[i];
        output += `<article class="card"><div class="year">${esc(card.year)}</div><div class="song">${esc(card.title)}</div><div class="artist">${esc(card.artist)}</div></article>`;
      }
    }
    return output + '</div>';
  }
  function render() {
    if (phase === 'result') {
      root.innerHTML = `<section class="app result"><div class="result-mark ${result.correct ? '' : 'wrong'}">${result.correct ? '✓' : '✗'}</div>
        <div class="result-year">${esc(result.card.year)}</div><div class="result-song">${esc(result.card.title)}</div>
        <div class="muted">${esc(result.card.artist)}</div>
        ${(result.guessedTitle || result.guessedArtist) ? `<div class="result-guesses">
          ${result.guessedTitle ? `Song: “${esc(result.guessedTitle)}” → ${esc(result.card.title)} ${result.song ? '✓' : '✗'}` : ''}
          ${result.guessedArtist ? `<br>Artist: “${esc(result.guessedArtist)}” → ${esc(result.card.artist)} ${result.artist ? '✓' : '✗'}` : ''}
        </div>` : ''}
        <div>+${result.time} time · +${result.artist} artist · +${result.song} song = ${result.points} ${result.points === 1 ? 'pt' : 'pts'}</div>
        ${result.milestone ? '<div class="muted">10 cards — target hit, keep going?</div>' : ''}
        <button class="primary" data-action="next">Next song</button>
        ${result.milestone ? '<button class="link" data-action="restart">Play again</button>' : ''}</section>`;
      save(); return;
    }
    const oldTimeline = root.querySelector && root.querySelector('.timeline');
    const scrollPosition = oldTimeline ? oldTimeline.scrollLeft : 0;
    root.innerHTML = `<section class="app">
      <div class="team-header"><h1>${game.score} ${game.score === 1 ? 'pt' : 'pts'} · ${game.timeline.length} ${game.timeline.length === 1 ? 'card' : 'cards'}</h1></div>
      ${phase === 'place' ? '<h2>Where does it go?</h2>' : ''}
      ${timeline(phase === 'place')}
      <div class="controls">
        ${phase === 'play' ? '<button class="primary" data-action="play">▶ Play song</button>' :
          selected !== null ? `<div class="guesses">
            <input id="guess-title" maxlength="120" placeholder="Song?" aria-label="Song?" value="${esc(titleGuess)}">
            <input id="guess-artist" maxlength="120" placeholder="Artist?" aria-label="Artist?" value="${esc(artistGuess)}">
          </div><button class="primary" data-action="reveal">Reveal</button>` : ''}
        ${error ? `<div class="error" role="alert">${esc(error)}</div>` : ''}
        <div class="bottom"><button class="small-button" data-action="skip">Skip song</button></div>
        ${popupBlocked ? `<div class="fallback"><a class="link" target="_blank" rel="noopener noreferrer" href="${esc(spotify(game.pending.card))}">Spotify ↗</a>
          <a class="link" target="_blank" rel="noopener noreferrer" href="${esc(youtube(game.pending.card))}">YouTube Music ↗</a></div>` : ''}
      </div>
    </section>`;
    const newTimeline = root.querySelector && root.querySelector('.timeline');
    if (newTimeline) newTimeline.scrollLeft = scrollPosition;
    save();
  }
  root.addEventListener('input', event => {
    if (event.target.id === 'guess-title') titleGuess = event.target.value;
    if (event.target.id === 'guess-artist') artistGuess = event.target.value;
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'start' || action === 'restart') {
        game = GameLogic.setup(window.DECK);
        resetSong(); GameLogic.draw(game); render(); return;
      }
      if (action === 'continue') {
        const saved = savedGame();
        if (!saved) { setup(); return; }
        ({game, phase, result, selected, titleGuess, artistGuess, popupBlocked} = saved);
        error = ''; render(); return;
      }
      if (!game) return;
      if (action === 'next') { resetSong(); GameLogic.draw(game); render(); return; }
      if (action === 'play') { popupBlocked = openSong(game.pending.card); phase = 'place'; }
      if (action === 'slot') {
        selected = Number(button.dataset.slot);
        GameLogic.place(game, selected);
      }
      if (action === 'skip') {
        const card = GameLogic.skip(game);
        resetSong();
        if (card) { popupBlocked = openSong(card); phase = 'place'; }
      }
      if (action === 'reveal') {
        result = GameLogic.reveal(game, titleGuess, artistGuess);
        result.guessedTitle = titleGuess.trim();
        result.guessedArtist = artistGuess.trim();
        phase = 'result';
      }
      render();
    } catch (e) { error = e.message; if (game) render(); }
  });
  setup();
})();
