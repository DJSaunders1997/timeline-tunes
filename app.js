(() => {
  'use strict';
  const root = document.getElementById('app');
  const saveKey = 'timeline-tunes-score-v1';
  const esc = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  let game = null, phase = 'play', result = null, selected = null;
  let titleGuess = '', artistGuess = '', yearGuess = '', popupBlocked = false, error = '';
  let animateCardId = null;
  function defaultYear(slot) {
    return GameLogic.defaultYear(game.timeline, slot);
  }
  function yearWheel() {
    const year = Number(yearGuess) || 1960;
    return `<div class="year-wheel" id="guess-year" role="spinbutton" tabindex="0" aria-label="Year" aria-valuemin="1960" aria-valuemax="2025" aria-valuenow="${year}">
      ${Array.from({length: 66}, (_, i) => i + 1960).map(y =>
        `<button type="button" class="wheel-year ${y === year ? 'selected' : ''}" data-action="year" data-year="${y}" tabindex="-1">${y}</button>`).join('')}
    </div>`;
  }
  function syncWheel() {
    const wheel = root.querySelector && root.querySelector('#guess-year');
    if (!wheel) return;
    const item = wheel.querySelector('.wheel-year');
    if (!item) return;
    const height = item.getBoundingClientRect().height;
    const year = Math.max(1960, Math.min(2025, 1960 + Math.round(wheel.scrollTop / height)));
    if (yearGuess !== String(year)) yearGuess = String(year);
    wheel.querySelectorAll('.wheel-year').forEach(button => button.classList.toggle('selected', Number(button.dataset.year) === year));
    wheel.setAttribute('aria-valuenow', year);
  }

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
        version: 1, game, phase, result, selected, titleGuess, artistGuess, yearGuess, popupBlocked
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
      const direct = typeof card.spotifyTrackUrl === 'string' &&
        /^https:\/\/open\.spotify\.com\/track\/[a-zA-Z0-9]{22}(?:\?.*)?$/.test(card.spotifyTrackUrl);
      if (direct) {
        // Same-tab navigation matches a direct link tapped in chat and lets
        // Android hand the URL to Spotify without an intermediate popup.
        if (window.location && typeof window.location.assign === 'function') window.location.assign(card.spotifyTrackUrl);
        else window.location.href = card.spotifyTrackUrl;
        return false;
      }
      const popup = window.open(spotify(card), '_blank', 'noopener,noreferrer');
      return popup === null;
    }
    catch (_) { return true; }
  }
  function youtube(card) {
    return `https://music.youtube.com/search?q=${encodeURIComponent(`${card.title} ${card.artist}`)}`;
  }
  function art(card, size = '') {
    return card && card.artworkUrl ? `<img class="art ${size}" loading="lazy" src="${esc(card.artworkUrl)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'art placeholder',textContent:'♪'}))">` : '<span class="art placeholder">♪</span>';
  }
  function resetSong() {
    phase = 'play'; result = null; selected = null;
    titleGuess = ''; artistGuess = ''; yearGuess = ''; popupBlocked = false; error = '';
  }
  function setup() {
    game = null; error = '';
    root.innerHTML = `<section class="app setup">
      <h1 class="title">Timeline <span class="accent">Tunes</span></h1>
      ${savedGame() ? '<button class="primary" data-action="continue">Continue</button>' : ''}
      <p class="muted">Pick a style</p>
      <button class="primary" data-action="start" data-style="balanced">Balanced · 1960–2025</button>
      <button class="small-button" data-action="start" data-style="newer">Newer · 1990–2025</button>
      <button class="small-button" data-action="start" data-style="classics">Classics · 1960–1989</button>
    </section>`;
  }
  function slotLabel(timeline, i) {
    if (i === 0) return `← ${timeline[0].year}`;
    if (i === timeline.length) return `${timeline[i - 1].year} →`;
    return `${timeline[i - 1].year}–${timeline[i].year}`;
  }
  function timeline(slots) {
    let output = '<div class="timeline">';
    for (let i = 0; i <= game.timeline.length; i++) {
      if (slots) output += `<button type="button" class="slot ${selected === i ? 'selected' : ''}"
        data-action="slot" data-slot="${i}" aria-pressed="${selected === i}">${esc(slotLabel(game.timeline, i))}</button>`;
      if (i < game.timeline.length) {
        const card = game.timeline[i];
        output += `<article class="card" data-card-id="${esc(card.id)}">${art(card)}<div class="year">${esc(card.year)}</div><div class="song">${esc(card.title)}</div><div class="artist">${esc(card.artist)}</div></article>`;
      }
    }
    return output + '</div><div class="timeline-hint">Swipe timeline</div>' + (game.wrong?.length ? `<section class="wrong-row"><strong>Wrong</strong><div class="timeline">${game.wrong.map(card => `<article class="card wrong-card">${art(card)}<div class="year">${esc(card.year)}</div><div class="song">${esc(card.title)}</div><div class="artist">${esc(card.artist)}</div></article>`).join('')}</div></section>` : '');
  }
  function render() {
    if (phase === 'result') {
       root.innerHTML = `<section class="app result"><div class="result-mark ${result.correct ? '' : 'wrong'}">${result.correct ? '✓' : '✗'}</div>
         ${art(result.card)}
         <div class="result-year">${esc(result.card.year)}</div><div class="result-song">${esc(result.card.title)}</div>
        <div class="muted">${esc(result.card.artist)}</div>
        ${(result.guessedTitle || result.guessedArtist || result.guessedYear) ? `<div class="result-guesses">
          ${result.guessedTitle ? `Song: “${esc(result.guessedTitle)}” → ${esc(result.card.title)} ${result.song ? '✓' : '✗'}` : ''}
          ${result.guessedArtist ? `<br>Artist: “${esc(result.guessedArtist)}” → ${esc(result.card.artist)} ${result.artist ? '✓' : '✗'}` : ''}
          ${result.guessedYear ? `<br>Year: ${esc(result.guessedYear)} guessed → ${esc(result.card.year)} ${result.year ? '✓' : '✗'}` : ''}
        </div>` : ''}
         ${result.yearDistance > 0 && result.yearDistance <= 5 ? `<div class="near-miss">${result.yearDistance <= 2 ? `So close — ${result.yearDistance} ${result.yearDistance === 1 ? 'year' : 'years'} out` : 'Warm — within 5 years'}</div>` : ''}
         ${result.points === 4 ? '<div class="confetti" aria-label="Perfect round">🎉 🎊 🎉</div>' : ''}
        <div>+${result.time} time · +${result.year} year · +${result.artist} artist · +${result.song} song = ${result.points} ${result.points === 1 ? 'pt' : 'pts'}</div>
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
            <label class="year-guess">Year${yearWheel()}</label>
          </div><button class="primary" data-action="reveal">Reveal</button>` : ''}
        ${error ? `<div class="error" role="alert">${esc(error)}</div>` : ''}
        <div class="bottom"><button class="small-button" data-action="skip">Skip song</button></div>
        ${popupBlocked ? `<div class="fallback"><a class="link" target="_blank" rel="noopener noreferrer" href="${esc(spotify(game.pending.card))}">Spotify ↗</a>
          <a class="link" target="_blank" rel="noopener noreferrer" href="${esc(youtube(game.pending.card))}">YouTube Music ↗</a></div>` : ''}
      </div>
    </section>`;
    const newTimeline = root.querySelector && root.querySelector('.timeline');
    if (newTimeline) newTimeline.scrollLeft = scrollPosition;
    const wheel = root.querySelector && root.querySelector('#guess-year');
    if (wheel) {
      const item = wheel.querySelector('.wheel-year');
      wheel.scrollTop = (Number(yearGuess) - 1960) * item.getBoundingClientRect().height;
      wheel.addEventListener('scroll', syncWheel, {passive: true});
    }
    if (animateCardId) {
      const card = root.querySelector && root.querySelector(`[data-card-id="${esc(animateCardId)}"]`);
      if (card) {
        card.scrollIntoView({behavior: 'smooth', block: 'nearest', inline: 'center'});
        card.classList.add('card-arrived');
      }
      animateCardId = null;
    }
    save();
  }
  root.addEventListener('input', event => {
    if (event.target.id === 'guess-title') titleGuess = event.target.value;
    if (event.target.id === 'guess-artist') artistGuess = event.target.value;
    if (event.target.closest && event.target.closest('#guess-year')) return;
  });
  root.addEventListener('keydown', event => {
    if (event.target.id !== 'guess-year') return;
    const delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    yearGuess = String(Math.max(1960, Math.min(2025, Number(yearGuess) + delta)));
    render();
    root.querySelector('#guess-year')?.focus();
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'start' || action === 'restart') {
        game = GameLogic.setup(window.DECK, {style: button.dataset.style || game?.style});
        resetSong(); GameLogic.draw(game); render(); return;
      }
      if (action === 'continue') {
        const saved = savedGame();
        if (!saved) { setup(); return; }
        ({game, phase, result, selected, titleGuess, artistGuess, yearGuess = '', popupBlocked} = saved);
        error = ''; render(); return;
      }
      if (!game) return;
      if (action === 'next') { animateCardId = result?.card?.id || null; resetSong(); GameLogic.draw(game); render(); return; }
      if (action === 'play') { popupBlocked = openSong(game.pending.card); phase = 'place'; }
      if (action === 'slot') {
        selected = Number(button.dataset.slot);
        GameLogic.place(game, selected);
        yearGuess = String(defaultYear(selected));
        if (button.scrollIntoView) button.scrollIntoView({behavior: 'smooth', block: 'nearest', inline: 'center'});
      }
      if (action === 'year') {
        yearGuess = String(Math.max(1960, Math.min(2025, Number(button.dataset.year))));
      }
      if (action === 'skip') {
        const card = GameLogic.skip(game);
        resetSong();
        if (card) { popupBlocked = openSong(card); phase = 'place'; }
      }
      if (action === 'reveal') {
        result = GameLogic.reveal(game, titleGuess, artistGuess, yearGuess);
        result.guessedTitle = titleGuess.trim();
        result.guessedArtist = artistGuess.trim();
        result.guessedYear = yearGuess.trim();
        phase = 'result';
      }
      render();
    } catch (e) { error = e.message; if (game) render(); }
  });
  setup();
})();
