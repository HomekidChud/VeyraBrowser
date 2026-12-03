const $ = (selector, root = document) => root.querySelector(selector);
const WAIT_LIMIT = 12_000;
let counter = 0;
let hydrationComplete = false;
let iframeLoaded = false;
let playbackResult = null;

function setResult(id, state, detail) {
  const card = $(`[data-check="${id}"]`);
  if (!card) return;
  card.dataset.state = state;
  const status = $('.status', card);
  const output = $('.detail', card);
  if (status) status.textContent = state === 'pass' ? 'Pass' : state === 'fail' ? 'Fail' : state === 'note' ? 'Note' : 'Pending';
  if (output) output.textContent = detail;
  updateSummary();
}

function updateSummary() {
  const cards = [...document.querySelectorAll('.check-card[data-state]')];
  const done = cards.filter(card => ['pass', 'fail', 'note'].includes(card.dataset.state));
  const passes = cards.filter(card => card.dataset.state === 'pass').length;
  const notes = cards.filter(card => card.dataset.state === 'note').length;
  const failures = cards.filter(card => card.dataset.state === 'fail').length;
  $('#passCount').textContent = String(passes);
  $('#warnCount').textContent = String(notes);
  $('#failCount').textContent = String(failures);
  $('#progressBar').style.width = `${Math.round(done.length / cards.length * 100)}%`;
  $('#summaryHeadline').textContent = done.length === 0 ? 'Waiting for checks' : done.length === cards.length ? (failures ? `${failures} issue${failures === 1 ? '' : 's'} found` : 'Checks completed') : 'Checks running';
  $('#summaryText').textContent = done.length === 0 ? 'Click “Run automatic checks” to capture this browser’s results.' : `${done.length} of ${cards.length} checks completed. ${notes} note(s) may depend on the proxy or browser lane.`;
}

function imageOutcome(image, timeoutMs = WAIT_LIMIT) {
  if (image.complete) return Promise.resolve(image.naturalWidth > 0);
  return new Promise(resolve => {
    let settled = false;
    const finish = ok => { if (settled) return; settled = true; clearTimeout(timer); resolve(ok); };
    const timer = setTimeout(() => finish(false), timeoutMs);
    image.addEventListener('load', () => finish(image.naturalWidth > 0), { once: true });
    image.addEventListener('error', () => finish(false), { once: true });
  });
}

function eventOutcome(element, successEvents, failureEvents, timeoutMs = WAIT_LIMIT, already) {
  if (already()) return Promise.resolve(true);
  return new Promise(resolve => {
    let settled = false;
    const cleanups = [];
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanups.forEach(cleanup => cleanup());
      resolve(value);
    };
    for (const eventName of successEvents) {
      const listener = () => finish(true);
      element.addEventListener(eventName, listener, { once: true });
      cleanups.push(() => element.removeEventListener(eventName, listener));
    }
    for (const eventName of failureEvents) {
      const listener = () => finish(false);
      element.addEventListener(eventName, listener, { once: true });
      cleanups.push(() => element.removeEventListener(eventName, listener));
    }
    const timer = setTimeout(() => finish(already()), timeoutMs);
    if (already()) finish(true);
  });
}

function drawCanvas() {
  const canvas = $('#paintCanvas');
  const context = canvas?.getContext('2d', { willReadFrequently: true });
  if (!canvas || !context) return false;
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#315e9b');
  gradient.addColorStop(1, '#4ac29a');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#f5cc76';
  context.beginPath();
  context.arc(canvas.width * .68, canvas.height * .43, 46, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#12243b';
  context.fillRect(canvas.width * .1, canvas.height * .72, canvas.width * .8, 3);
  try {
    const pixel = context.getImageData(Math.round(canvas.width * .68), Math.round(canvas.height * .43), 1, 1).data;
    return pixel[3] > 0 && pixel[0] > 0;
  } catch { return false; }
}

function makeLocalFormUsable() {
  const form = $('#localForm');
  const name = $('#nameInput');
  const output = $('#formOutput');
  if (!form || !name || !output) return false;
  name.value = 'QA visitor';
  if (!form.checkValidity()) return false;
  const submitted = new Promise(resolve => {
    const handler = event => {
      event.preventDefault();
      output.textContent = `Local submit OK: ${name.value} · ${$('#choiceInput').value}`;
      form.removeEventListener('submit', handler);
      resolve(output.textContent.includes('Local submit OK'));
    };
    form.addEventListener('submit', handler);
  });
  form.requestSubmit();
  return submitted;
}

function bindInteractions() {
  $('#counterButton')?.addEventListener('click', () => {
    counter += 1;
    $('#counterValue').textContent = String(counter);
  });
  $('#localForm')?.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    $('#formOutput').textContent = `Local submit OK: ${data.get('name')} · ${data.get('choice')}`;
  });
  $('#pushStateButton')?.addEventListener('click', () => {
    try {
      const url = new URL(location.href);
      url.searchParams.set('qa-history', String(Date.now()));
      history.pushState({ veyraQa: true }, '', url.href);
      $('#historyLabel').textContent = `pushState OK · ${location.search}`;
      setResult('navigation', 'pass', 'A local history entry was added; now use Veyra Back and Forward.');
    } catch (error) {
      $('#historyLabel').textContent = `pushState failed: ${error.message}`;
      setResult('navigation', 'fail', `History API failed: ${error.message}`);
    }
  });
  $('#runChecks')?.addEventListener('click', () => { void runChecks(); });
  $('#playVideo')?.addEventListener('click', () => { void playSample(); });
  $('#sampleVideo')?.addEventListener('playing', () => {
    $('#videoState').textContent = 'Playing — auto-pauses after 3 seconds.';
    playbackResult = { state: 'pass', detail: 'The video entered the playing state after a user click.' };
    setResult('videoPlayback', 'pass', 'The video entered the playing state after a user click.');
    window.setTimeout(() => { const video = $('#sampleVideo'); if (video && !video.paused) video.pause(); }, 3000);
  });
  $('#sampleVideo')?.addEventListener('error', () => {
    const error = $('#sampleVideo').error;
    const detail = error ? `Media error ${error.code}: ${error.message || 'source failed or was blocked'}.` : 'Media source failed or was blocked.';
    $('#videoState').textContent = detail;
    playbackResult = { state: 'fail', detail };
    setResult('videoPlayback', 'fail', detail);
  });
  $('#sampleVideo')?.addEventListener('pause', () => {
    if ($('#sampleVideo').currentTime > 0) $('#videoState').textContent = `Paused at ${$('#sampleVideo').currentTime.toFixed(1)}s.`;
  });
  $('#remoteImage')?.addEventListener('load', () => { $('#remoteImageState').textContent = `${$('#remoteImage').naturalWidth} × ${$('#remoteImage').naturalHeight} loaded`; });
  $('#remoteImage')?.addEventListener('error', () => { $('#remoteImageState').textContent = 'Remote image blocked or unavailable'; });
  $('#missingImage')?.addEventListener('error', () => { setResult('brokenAsset', 'pass', 'Expected 404 was isolated; the fixture page remains usable.'); });
  $('#externalFrame')?.addEventListener('load', () => {
    const frame = $('#externalFrame');
    if (!frame || frame.getAttribute('src') === 'about:blank') return;
    iframeLoaded = true;
    setResult('iframe', 'pass', 'The cross-origin frame emitted a load event.');
  });
  window.addEventListener('popstate', event => {
    if (event.state?.veyraQa || location.search.includes('qa-history=')) $('#historyLabel').textContent = 'popstate received — browser Back changed the local history entry.';
  });
}

async function runChecks() {
  const cards = [...document.querySelectorAll('.check-card')];
  for (const card of cards) setResult(card.dataset.check, 'pending', 'Checking…');
  const charsetOk = document.querySelector('meta[charset]')?.getAttribute('charset')?.toLowerCase() === 'utf-8';
  setResult('document', charsetOk ? 'pass' : 'fail', charsetOk ? `${document.characterSet || 'unknown'} · UTF-8 metadata and module executed.` : 'UTF-8 charset metadata is missing or incorrect.');

  const grid = $('.layout-grid');
  const flex = $('.flex-row');
  const layoutOk = getComputedStyle(grid).display === 'grid' && getComputedStyle(flex).display === 'flex';
  setResult('styles', layoutOk ? 'pass' : 'fail', `grid=${getComputedStyle(grid).display}; flex=${getComputedStyle(flex).display}`);

  await new Promise(resolve => window.setTimeout(resolve, 850));
  const hydration = hydrationComplete && $('#hydratedContent').textContent.includes('Hydrated');
  setResult('hydration', hydration ? 'pass' : 'fail', hydration ? 'Delayed content rendered after initial paint.' : 'Delayed content did not appear.');

  const fits = document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;
  setResult('overflow', fits ? 'pass' : 'fail', `${document.documentElement.clientWidth}px viewport · ${document.documentElement.scrollWidth}px document width.`);

  const localOk = await imageOutcome($('#localImage'));
  setResult('localImage', localOk ? 'pass' : 'fail', localOk ? 'Relative SVG loaded.' : 'Relative SVG failed to load.');
  const remoteOk = await imageOutcome($('#remoteImage'), 7000);
  setResult('remoteImage', remoteOk ? 'pass' : 'note', remoteOk ? `Loaded ${$('#remoteImage').naturalWidth} × ${$('#remoteImage').naturalHeight}.` : 'Remote image may be blocked by the proxy or upstream host.');
  const srcsetOk = await imageOutcome($('#srcsetImage'));
  setResult('srcset', srcsetOk ? 'pass' : 'fail', srcsetOk ? `Selected ${$('#srcsetImage').currentSrc.split('/').pop()}.` : 'Neither src nor srcset asset loaded.');

  const canvasOk = drawCanvas();
  setResult('canvas', canvasOk ? 'pass' : 'fail', canvasOk ? '2D drawing and readback returned painted pixels.' : 'Canvas context or readback failed.');

  try {
    const key = `veyra-qa-${Date.now()}`;
    localStorage.setItem(key, 'round-trip');
    const ok = localStorage.getItem(key) === 'round-trip';
    localStorage.removeItem(key);
    setResult('storage', ok ? 'pass' : 'fail', ok ? 'Temporary item wrote/read/removed successfully.' : 'Storage value did not round-trip.');
  } catch (error) { setResult('storage', 'note', `Storage unavailable in this browsing context: ${error.name}.`); }

  const formOk = await makeLocalFormUsable();
  setResult('form', formOk ? 'pass' : 'fail', formOk ? 'Required input validated and submit stayed local.' : 'Form validation or local submit handler failed.');

  const frameOk = await eventOutcome($('#externalFrame'), ['load'], ['error'], 7000, () => iframeLoaded);
  setResult('iframe', frameOk ? 'pass' : 'note', frameOk ? 'The cross-origin frame emitted a load event.' : 'The external frame did not emit a load event before timeout; proxy/CSP blocking is possible.');

  const video = $('#sampleVideo');
  const mp4 = video.canPlayType('video/mp4; codecs="avc1.42E01E"');
  const webm = video.canPlayType('video/webm; codecs="vp8, vorbis"');
  const supportOk = Boolean(mp4 || webm);
  setResult('videoSupport', supportOk ? 'pass' : 'fail', `MP4=${mp4 || 'no'} · WebM=${webm || 'no'}`);
  const metadataOk = video.error ? false : await eventOutcome(video, ['loadedmetadata'], ['error'], 9000, () => Number.isFinite(video.duration) && video.duration > 0);
  setResult('videoMetadata', metadataOk ? 'pass' : 'note', metadataOk ? `Duration ${video.duration.toFixed(1)}s; playback still requires a click.` : 'Metadata unavailable; the source, proxy, codec, or lane may be blocking it.');

  const missing = $('#missingImage');
  await imageOutcome(missing, 2000);
  if (missing.complete && missing.naturalWidth === 0) setResult('brokenAsset', 'pass', 'Expected 404 was isolated; the fixture page remains usable.');
  else if (missing.complete && missing.naturalWidth > 0) setResult('brokenAsset', 'note', 'The intentional missing path unexpectedly returned an image.');
  else if (!missing.complete) setResult('brokenAsset', 'note', 'Waiting for the intentional missing-asset response.');
  const malformed = $('#malformedImage');
  await imageOutcome(malformed, 2000);
  if (malformed.complete && malformed.naturalWidth === 0) setResult('malformedAsset', 'pass', 'Malformed SVG was rejected locally; other page features remain available.');
  else if (malformed.complete) setResult('malformedAsset', 'note', 'The malformed fixture unexpectedly decoded as an image.');
  else setResult('malformedAsset', 'note', 'No malformed-image result arrived before the timeout.');

  const focusTarget = $('#counterButton');
  focusTarget.focus({ preventScroll: true });
  const focusOk = document.activeElement === focusTarget;
  setResult('keyboard', focusOk ? 'pass' : 'fail', focusOk ? 'Button accepts keyboard focus; try Tab for the visible ring.' : 'Could not focus the counter button.');
  focusTarget.blur();
  const previousCount = counter;
  $('#counterButton').click();
  setResult('interaction', counter === previousCount + 1 ? 'pass' : 'fail', counter === previousCount + 1 ? 'Counter click updated page state.' : 'Counter state did not update after a button click.');
  const pushButton = $('#pushStateButton');
  try {
    const original = new URL(location.href);
    const probe = new URL(location.href);
    probe.searchParams.set('qa-history-check', '1');
    history.pushState({ veyraQaProbe: true }, '', probe.href);
    const historyOk = location.search.includes('qa-history-check=1');
    history.replaceState(history.state, '', original.href);
    setResult('navigation', historyOk ? 'pass' : 'note', historyOk ? 'pushState/replaceState work; use the separate button to test Veyra Back/Forward.' : 'The proxy/browser did not reflect a local history entry.');
  } catch (error) { setResult('navigation', 'note', `History API test unavailable: ${error.message}`); }
  if (pushButton) pushButton.title = 'Adds a history entry; use Veyra Back and Forward to test it.';
  if (playbackResult) setResult('videoPlayback', playbackResult.state, playbackResult.detail);
  else setResult('videoPlayback', 'note', 'Manual check: click “Play sample clip” to verify actual playback.');
  updateSummary();
}

async function playSample() {
  const video = $('#sampleVideo');
  if (!video) return;
  playbackResult = null;
  setResult('videoPlayback', 'pending', 'Waiting for a user-initiated play result…');
  $('#videoState').textContent = 'Starting sample…';
  try {
    const started = eventOutcome(video, ['playing'], ['error'], 8000, () => !video.paused);
    const playAttempt = video.play().then(() => !video.paused);
    const didStart = await Promise.race([started, playAttempt]);
    if (playbackResult?.state === 'fail') return;
    if (didStart && !video.paused) {
      $('#videoState').textContent = 'Playing — auto-pauses after 3 seconds.';
      playbackResult = { state: 'pass', detail: 'The video entered the playing state after a user click.' };
      setResult('videoPlayback', 'pass', playbackResult.detail);
      window.setTimeout(() => { if (!video.paused) video.pause(); }, 3000);
    } else {
      const detail = 'No playing state arrived within 8 seconds; media source, proxy or codec may be blocking playback.';
      $('#videoState').textContent = detail;
      playbackResult = { state: 'fail', detail };
      setResult('videoPlayback', 'fail', detail);
    }
  } catch (error) {
    const detail = `Playback rejected: ${error.name}${error.message ? ` — ${error.message}` : ''}.`;
    $('#videoState').textContent = detail;
    playbackResult = { state: 'fail', detail };
    setResult('videoPlayback', 'fail', detail);
  }
}

function drawInitialCanvas() { drawCanvas(); }
$('#sampleVideo')?.load();
bindInteractions();
drawInitialCanvas();
window.setTimeout(() => {
  hydrationComplete = true;
  const target = $('#hydratedContent');
  if (target) { target.textContent = `Hydrated after 700ms · ${new Date().toLocaleTimeString()}`; target.classList.add('hydrated'); }
}, 700);
window.addEventListener('load', () => {
  iframeLoaded = false;
  $('#externalFrame')?.setAttribute('src', 'https://example.org/');
  void runChecks();
}, { once: true });
