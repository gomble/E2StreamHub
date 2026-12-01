/* ─── E2StreamHub – Main App ─────────────────────────────────────────────── */

(async () => {
  // Auth check on load
  const authRes = await fetch('/auth/check').then(r => r.json()).catch(() => ({ authenticated: false }));
  if (!authRes.authenticated) {
    window.location.href = '/login.html';
    return;
  }

  // Pure list logic lives in channel-list.js (loaded before this file)
  const { buildChannelRows, searchChannels, splitMatch, isChannel } = window.ChannelList;

  // ─── State ────────────────────────────────────────────────────────────────
  let player = null;        // mpegts.js player (last-resort fallback)
  let hlsPlayer = null;     // hls.js player (old-iOS fallback)
  let hlsSessionId = null;
  let fmp4Abort = null;     // AbortController for the primary fMP4 stream
  let fmp4Generation = 0;   // bumped on every (re)start — stale async work bails out
  // Tells the server which open page a stream belongs to, so starting a channel
  // here replaces this page's stream and nobody else's. Not a secret.
  const viewerId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  let currentSRef = null;
  let currentChannelName = null;
  let epgRefreshTimer = null;
  let channelEpgMap = {}; // sRef → current EPG event for channel list display

  // ─── Elements ─────────────────────────────────────────────────────────────
  const bouquetSelect = document.getElementById('bouquetSelect');
  const channelList   = document.getElementById('channelList');
  const videoEl       = document.getElementById('videoPlayer');
  const videoOverlay  = document.getElementById('videoOverlay');
  const bufferingSpinner = document.getElementById('bufferingSpinner');
  const epgContent    = document.getElementById('epgContent');
  const nowPlaying    = document.getElementById('nowPlaying');
  const npChannel     = document.getElementById('npChannel');
  const npTitle       = document.getElementById('npTitle');
  const npTime        = document.getElementById('npTime');
  const npProgress    = document.getElementById('npProgress');
  const statusDot     = document.getElementById('statusDot');
  const currentTime   = document.getElementById('currentTime');

  // ─── Clock ────────────────────────────────────────────────────────────────
  function updateClock() {
    const now = new Date();
    currentTime.textContent = now.toLocaleTimeString(I18n.getLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  updateClock();
  setInterval(updateClock, 1000);

  // ─── Donation popup ───────────────────────────────────────────────────────
  (() => {
    const STORAGE_KEY = 'e2sh_donate_last';
    const DELAY_MS    = 3 * 60 * 1000;  // 3 minutes after login
    const INTERVAL_MS = 48 * 60 * 60 * 1000; // repeat every 48 h

    const last = parseInt(localStorage.getItem(STORAGE_KEY) || '0', 10);
    if (Date.now() - last < INTERVAL_MS) return;

    const backdrop   = document.getElementById('donateBackdrop');
    const closeBtn   = document.getElementById('donateClose');
    const laterBtn   = document.getElementById('donateLater');
    const coffeeLink = document.getElementById('donateCoffeeBtn');

    function show() { backdrop.classList.add('open'); backdrop.setAttribute('aria-hidden', 'false'); }
    function hide() { backdrop.classList.remove('open'); backdrop.setAttribute('aria-hidden', 'true'); localStorage.setItem(STORAGE_KEY, Date.now()); }

    setTimeout(show, DELAY_MS);
    closeBtn.addEventListener('click', hide);
    laterBtn.addEventListener('click', hide);
    coffeeLink.addEventListener('click', hide);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) hide(); });
  })();

  // ─── App version ──────────────────────────────────────────────────────────
  fetch('/api/version').then(r => r.json()).then(d => {
    const vLink = document.getElementById('appVersionLink');
    if (vLink && d.version) {
      vLink.textContent = 'v' + d.version;
      vLink.href = `https://github.com/gomble/E2StreamHub/releases/tag/v${d.version}`;
    }
  }).catch(() => {});

  // ─── Receiver status check ────────────────────────────────────────────────
  async function checkStatus() {
    try {
      await fetch('/api/statusinfo');
      statusDot.classList.remove('offline');
      statusDot.classList.add('online');
    } catch {
      statusDot.classList.remove('online');
      statusDot.classList.add('offline');
    }
  }
  checkStatus();
  setInterval(checkStatus, 30000);

  // ─── Program Detail Modal ─────────────────────────────────────────────────
  const eventModal    = document.getElementById('eventModal');
  const evtModalClose = document.getElementById('eventModalClose');

  function openEventModal(evt, channelName, sRef) {
    _evtModalSRef = sRef || null;
    _evtModalName = channelName || null;
    const now = Date.now() / 1000;
    const start = evt.begin_timestamp;
    const end   = start + evt.duration_sec;
    const startDate = new Date(start * 1000);
    const endDate   = new Date(end   * 1000);
    const durMin = Math.round(evt.duration_sec / 60);
    const isCurrent = start <= now && end > now;

    document.getElementById('evtModalChannel').textContent = channelName || '';
    document.getElementById('evtModalTitle').textContent = decodeHtml(evt.title || '');
    document.getElementById('evtModalMeta').textContent =
      `${fmtDateTime(startDate)} – ${fmtTime(endDate)}  ·  ${durMin} min`;

    const progressWrap = document.getElementById('evtModalProgressWrap');
    if (isCurrent) {
      const pct = ((now - start) / evt.duration_sec) * 100;
      document.getElementById('evtModalProgress').style.width = `${Math.min(100, pct)}%`;
      progressWrap.style.display = 'block';
    } else {
      progressWrap.style.display = 'none';
    }

    document.getElementById('evtModalShort').textContent = decodeHtml(evt.shortdesc || '');
    document.getElementById('evtModalLong').textContent = decodeHtml(evt.longdesc || '');

    eventModal.classList.add('open');
    eventModal.setAttribute('aria-hidden', 'false');

    // Fetch longdesc if we have an event id and it's not already loaded
    const eventid = evt.id || evt.eventid;
    if (sRef && eventid && !evt.longdesc) {
      apiFetch(`/api/epgevent?eventid=${encodeURIComponent(eventid)}&sRef=${encodeURIComponent(sRef)}`)
        .then(data => {
          const ev = (data.events || [])[0];
          if (ev && ev.longdesc) {
            document.getElementById('evtModalLong').textContent = decodeHtml(ev.longdesc);
          }
          if (ev && ev.shortdesc && !evt.shortdesc) {
            document.getElementById('evtModalShort').textContent = decodeHtml(ev.shortdesc);
          }
        }).catch(() => {});
    }
  }

  function closeEventModal() {
    eventModal.classList.remove('open');
    eventModal.setAttribute('aria-hidden', 'true');
  }

  let _evtModalSRef = null;
  let _evtModalName = null;

  document.getElementById('evtModalTuneBtn').addEventListener('click', () => {
    if (!_evtModalSRef) return;
    closeEventModal();
    // Close EPG overlay if open
    if (epgOverlay && epgOverlay.classList.contains('open')) {
      epgOverlay.classList.remove('open');
      epgOverlay.setAttribute('aria-hidden', 'true');
    }
    const sideItem = [...document.querySelectorAll('.channel-item')].find(el => el.dataset.sref === _evtModalSRef) || null;
    tuneChannel(_evtModalSRef, _evtModalName, sideItem);
  });

  evtModalClose.addEventListener('click', closeEventModal);
  eventModal.addEventListener('click', e => { if (e.target === eventModal) closeEventModal(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && eventModal.classList.contains('open')) closeEventModal();
  });

  function fmtDateTime(date) {
    return date.toLocaleString(I18n.getLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  // ─── Navigation ───────────────────────────────────────────────────────────
  const epgOverlay = document.getElementById('epgOverlay');
  const editorOverlay = document.getElementById('editorOverlay');
  const receiverOverlay = document.getElementById('receiverOverlay');
  const appSettingsOverlay = document.getElementById('appSettingsOverlay');

  // ─── Picture-in-Picture ────────────────────────────────────────────────────
  const pipWindow       = document.getElementById('pipWindow');
  const pipChannelBadge = document.getElementById('pipChannel');
  const pipClose        = document.getElementById('pipClose');
  const pipPause        = document.getElementById('pipPause');
  const videoWrapper    = document.querySelector('.video-wrapper');

  function syncPipPause() {
    pipPause.textContent = videoEl.paused ? '▶' : '⏸';
    pipPause.title = videoEl.paused ? tr('Play') : 'Pause';
  }

  pipPause.addEventListener('click', () => {
    if (videoEl.paused) videoEl.play().catch(() => {});
    else videoEl.pause();
  });
  videoEl.addEventListener('pause', syncPipPause);
  videoEl.addEventListener('play',  syncPipPause);

  function showPip() {
    if (!currentSRef) return;
    pipChannelBadge.textContent = currentChannelName || '';
    videoEl.controls = false;
    pipWindow.appendChild(videoEl);
    pipWindow.classList.add('active');
    syncPipPause();
    videoEl.play().catch(() => {});
  }

  function hidePip() {
    if (!pipWindow.classList.contains('active')) return;
    videoWrapper.insertBefore(videoEl, videoWrapper.querySelector('.video-overlay'));
    videoEl.controls = true;
    pipWindow.classList.remove('active');
    videoEl.play().catch(() => {});
  }

  function updatePip() {
    if (localStorage.getItem('pipEnabled') === 'false') { hidePip(); return; }
    const termOverlay = document.getElementById('terminalOverlay');
    const fbOverlay   = document.getElementById('fileBrowserOverlay');
    const anyOpen = epgOverlay.classList.contains('open')
                 || editorOverlay.classList.contains('open')
                 || receiverOverlay.classList.contains('open')
                 || appSettingsOverlay.classList.contains('open')
                 || (termOverlay && termOverlay.classList.contains('open'))
                 || (fbOverlay && fbOverlay.classList.contains('open'));
    if (anyOpen && currentSRef) showPip();
    else hidePip();
  }

  pipClose.addEventListener('click', () => {
    hidePip();
    pipWindow.classList.remove('active');
  });

  // Drag PiP window
  (function initPipDrag() {
    let dragging = false, ox = 0, oy = 0, dragMoved = false;
    pipWindow.addEventListener('mousedown', e => {
      if (e.target.closest('.pip-close') || e.target.closest('.pip-pause') || e.target.closest('.pip-resize')) return;
      dragging = true;
      dragMoved = false;
      ox = e.clientX - pipWindow.offsetLeft;
      oy = e.clientY - pipWindow.offsetTop;
      e.preventDefault();
    });
    document.addEventListener('mousemove', e => {
      if (!dragging) return;
      dragMoved = true;
      pipWindow.style.left = `${e.clientX - ox}px`;
      pipWindow.style.top  = `${e.clientY - oy}px`;
      pipWindow.style.right = 'auto';
      pipWindow.style.bottom = 'auto';
    });
    document.addEventListener('mouseup', () => {
      if (dragging && !dragMoved) {
        // Plain click on PIP → close all overlays and return to player
        closeAllOverlays();
        setActiveNav('player');
      }
      dragging = false;
      dragMoved = false;
    });

    // Resize from bottom-left corner
    const resizeHandle = pipWindow.querySelector('.pip-resize');
    let resizing = false, startW = 0, startX = 0;
    resizeHandle.addEventListener('mousedown', e => {
      resizing = true;
      startW = pipWindow.offsetWidth;
      startX = e.clientX;
      e.preventDefault();
      e.stopPropagation();
    });
    document.addEventListener('mousemove', e => {
      if (!resizing) return;
      const newW = Math.max(200, Math.min(640, startW - (e.clientX - startX)));
      pipWindow.style.width = `${newW}px`;
    });
    document.addEventListener('mouseup', () => { resizing = false; });
  })();

  function openEpgOverlay() {
    syncEpgBouquetSelect();
    epgOverlay.classList.add('open');
    epgOverlay.setAttribute('aria-hidden', 'false');
    updatePip();
  }

  function closeEpgOverlay() {
    epgOverlay.classList.remove('open');
    epgOverlay.setAttribute('aria-hidden', 'true');
    setActiveNav('player');
    updatePip();
  }

  function setActiveNav(view) {
    document.querySelectorAll('.nav-btn[data-view]').forEach(b =>
      b.classList.toggle('active', b.dataset.view === view)
    );
    document.querySelectorAll('.mobile-nav-btn[data-view]').forEach(b =>
      b.classList.toggle('active', b.dataset.view === view)
    );
  }

  function closeAllOverlays() {
    [epgOverlay, editorOverlay, receiverOverlay, appSettingsOverlay,
     document.getElementById('terminalOverlay'),
     document.getElementById('fileBrowserOverlay')].forEach(ov => {
      if (ov) { ov.classList.remove('open'); ov.setAttribute('aria-hidden', 'true'); }
    });
    setActiveNav('player');
  }

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      if (!view) return;
      closeAllOverlays();
      setActiveNav(view);
      if (view === 'epg') openEpgOverlay();
      else if (view === 'editor' && window._editorOpen) window._editorOpen();
      else if (view === 'receiver' && window._receiverOpen) window._receiverOpen();
      else if (view === 'terminal' && window._terminalOpen) window._terminalOpen();
      else if (view === 'filebrowser' && window._fileBrowserOpen) window._fileBrowserOpen();
    });
  });

  // Close on backdrop click (click on overlay but not the panel)
  epgOverlay.addEventListener('click', e => {
    if (e.target === epgOverlay) closeEpgOverlay();
  });

  document.getElementById('epgCloseBtn').addEventListener('click', closeEpgOverlay);

  // Close on Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && epgOverlay.classList.contains('open')) closeEpgOverlay();
  });

  // ─── Logout ───────────────────────────────────────────────────────────────
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });

  // ─── Bouquets ─────────────────────────────────────────────────────────────
  let allBouquets = [];            // [{ ref, name }]
  const channelCache = new Map();  // bouquetRef → services[]

  async function loadBouquets() {
    try {
      const data = await apiFetch('/api/bouquets');
      const bouquets = data.bouquets || [];
      allBouquets = bouquets.map(([ref, name]) => ({ ref, name }));
      bouquetSelect.innerHTML = `<option value="">${tr('Select bouquet…')}</option>`;
      allBouquets.forEach(({ ref, name }) => {
        const opt = document.createElement('option');
        opt.value = ref;
        opt.textContent = name;
        bouquetSelect.appendChild(opt);
      });

      // Restore last used bouquet, or auto-select the first one
      const lastBouquet = localStorage.getItem('lastBouquet');
      let activeBouquet = null;
      if (lastBouquet && allBouquets.some(b => b.ref === lastBouquet)) {
        activeBouquet = lastBouquet;
      } else if (allBouquets.length > 0) {
        activeBouquet = allBouquets[0].ref;
      }
      if (activeBouquet) {
        bouquetSelect.value = activeBouquet;
        localStorage.setItem('lastBouquet', activeBouquet);
        await loadChannels(activeBouquet);
        scheduleEpgPreload(activeBouquet);
      }
    } catch (e) {
      bouquetSelect.innerHTML = `<option value="">${tr('Failed to load')}</option>`;
      console.error('Bouquet load error:', e);
    }
  }

  // ─── Background EPG preload ────────────────────────────────────────────────
  // Preloads EPG data for the current bouquet so EPG Guide is ready instantly.
  let epgPreloadTimer = null;

  function scheduleEpgPreload(bouquetRef) {
    clearTimeout(epgPreloadTimer);
    // Start EPG preload after a short delay to let the UI settle
    epgPreloadTimer = setTimeout(() => preloadEpgForBouquet(bouquetRef), 2000);
  }

  async function preloadEpgForBouquet(bouquetRef) {
    try {
      // Runs after every channel change: only fetch what is missing or stale,
      // and never for markers/placeholders, which have no programme guide.
      const services = (await fetchBouquetServices(bouquetRef))
        .filter(isChannel)
        .slice(0, 50)
        .filter(svc => !epgCacheFresh(svc.servicereference));
      if (!services.length) return;

      // Use the same batched approach as epg-timeline.js
      const BATCH = 6;
      for (let i = 0; i < services.length; i += BATCH) {
        const batch = services.slice(i, i + BATCH);
        await Promise.all(batch.map(async svc => {
          try {
            const data = await apiFetch(`/api/epg?sRef=${encodeURIComponent(svc.servicereference)}`);
            // epg-timeline.js reads from window._epgCache — store there for it to pick up
            setEpgCache(svc.servicereference, data.events || []);
          } catch { /* skip */ }
        }));
        // Small pause between batches to avoid hammering the receiver
        await sleep(200);
      }

      // Pre-select the bouquet in the EPG overlay select
      syncEpgBouquetSelect();
      const epgBq = document.getElementById('epgBouquetSelect');
      if (epgBq && bouquetRef) epgBq.value = bouquetRef;

      console.log('[epg-preload] done for', bouquetRef);
    } catch (e) {
      console.warn('[epg-preload] failed:', e.message);
    }
  }

  bouquetSelect.addEventListener('change', () => {
    document.getElementById('channelSearch').value = '';
    if (bouquetSelect.value) {
      localStorage.setItem('lastBouquet', bouquetSelect.value);
      loadChannels(bouquetSelect.value);
    }
  });

  // ─── Channels ─────────────────────────────────────────────────────────────
  function piconUrl(sRef) {
    return `/picon/${encodeURIComponent(sRef)}`;
  }

  function piconImg(sRef) {
    if (!sRef) return '';
    const url = piconUrl(sRef);
    return `<img class="picon" src="${url}" alt="" loading="lazy" onerror="this.style.display='none'">`;
  }

  // How many "now playing" lines are filled in per list (one EPG request each)
  const CHANNEL_NOW_LIMIT = 40;

  function sectionLabel(text) {
    const label = document.createElement('div');
    label.className = 'search-bouquet-label';
    label.textContent = text;
    return label;
  }

  // The lists are built off-DOM and swapped in with one call, so the browser
  // lays the sidebar out once per update instead of once per row.
  function renderChannelList(services, bouquetRef) {
    const fragment = document.createDocumentFragment();
    const channels = [];
    for (const row of buildChannelRows(services)) {
      if (row.kind === 'section') {
        fragment.appendChild(sectionLabel(row.name));
        continue;
      }
      const svc = row.service;
      channels.push(svc);
      const item = document.createElement('div');
      item.className = 'channel-item';
      item.dataset.sref = svc.servicereference;
      item.dataset.name = svc.servicename;
      item.dataset.bouquet = bouquetRef;
      item.innerHTML = `
        <span class="channel-num">${row.number}</span>
        ${piconImg(svc.servicereference)}
        <span class="channel-name">${escHtml(svc.servicename)}</span>
        <span class="channel-now" id="cnow-${sanitizeId(svc.servicereference)}"></span>
      `;
      item.addEventListener('click', () => {
        clearTimeout(item._tuneTimer);
        item._tuneTimer = setTimeout(() => tuneChannel(svc.servicereference, svc.servicename, item), 250);
      });
      fragment.appendChild(item);
    }
    channelList.replaceChildren(fragment);
    return channels;
  }

  // One request per bouquet, shared by everyone asking for it at the same time
  const bouquetRequests = new Map(); // bouquetRef → Promise<services[]>

  function fetchBouquetServices(bouquetRef) {
    const cached = channelCache.get(bouquetRef);
    if (cached) return Promise.resolve(cached);
    let request = bouquetRequests.get(bouquetRef);
    if (!request) {
      request = apiFetch(`/api/services?sRef=${encodeURIComponent(bouquetRef)}`)
        .then(data => {
          const services = data.services || [];
          channelCache.set(bouquetRef, services);
          return services;
        })
        .finally(() => bouquetRequests.delete(bouquetRef));
      bouquetRequests.set(bouquetRef, request);
    }
    return request;
  }

  // Bumped whenever the sidebar is asked to show something else, so a slower,
  // older request can tell it has been overtaken and must not render.
  let listGeneration = 0;

  async function loadChannels(bouquetRef) {
    const generation = ++listGeneration;
    channelList.innerHTML = `<div class="list-placeholder">${tr('Loading…')}</div>`;
    try {
      const services = await fetchBouquetServices(bouquetRef);
      if (generation !== listGeneration) return;
      const channels = renderChannelList(services, bouquetRef);
      if (channels.length === 0) {
        channelList.innerHTML = `<div class="list-placeholder">${tr('No channels found')}</div>`;
        return;
      }
      loadChannelListEpg(channels.slice(0, CHANNEL_NOW_LIMIT));
    } catch (e) {
      if (generation !== listGeneration) return;
      channelList.innerHTML = `<div class="list-placeholder">${escHtml(tr('Error: {message}', { message: e.message }))}</div>`;
    }
  }

  // ─── Cross-bouquet search ──────────────────────────────────────────────────
  const SEARCH_DEBOUNCE_MS     = 250;
  const SEARCH_RESULT_LIMIT    = 100;
  const SEARCH_FETCH_PARALLEL  = 4;    // bouquet downloads at a time
  const SEARCH_RERENDER_MS     = 500;  // while bouquets are still arriving
  const channelSearch = document.getElementById('channelSearch');
  let searchDebounce = null;

  channelSearch.addEventListener('input', e => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => runSearch(e.target.value), SEARCH_DEBOUNCE_MS);
  });
  // Start fetching the bouquets as soon as the box is used, not on the first key
  channelSearch.addEventListener('focus', () => { loadAllBouquets().catch(() => {}); });

  // Fills the cache with every bouquet. Concurrent callers share the same run.
  // onProgress fires whenever more bouquets have arrived.
  let allBouquetsLoad = null;
  const bouquetProgressListeners = new Set();
  const notifyBouquetProgress = () => bouquetProgressListeners.forEach(listener => listener());

  // The receiver can hand over all bouquets in one answer — on a box with ~200
  // bouquets that is 2 s instead of the better part of a minute one by one.
  async function fetchAllBouquetsAtOnce() {
    const data = await apiFetch('/api/getallservices');
    for (const bouquet of data.services || []) {
      if (!channelCache.has(bouquet.servicereference)) {
        channelCache.set(bouquet.servicereference, bouquet.subservices || []);
      }
    }
    notifyBouquetProgress();
  }

  // Fallback for receivers without that call: a few bouquets at a time.
  function fetchMissingBouquetsOneByOne() {
    const pending = allBouquets.filter(b => !channelCache.has(b.ref));
    const worker = async () => {
      for (let next = pending.shift(); next; next = pending.shift()) {
        // A bouquet that fails to load is simply missing from the results
        await fetchBouquetServices(next.ref).catch(() => {});
        notifyBouquetProgress();
      }
    };
    return Promise.all(Array.from({ length: SEARCH_FETCH_PARALLEL }, worker));
  }

  function loadAllBouquets(onProgress) {
    if (onProgress) bouquetProgressListeners.add(onProgress);
    if (!allBouquetsLoad) {
      allBouquetsLoad = fetchAllBouquetsAtOnce()
        .catch(e => console.warn('All-bouquets request failed, loading one by one:', e.message))
        .then(fetchMissingBouquetsOneByOne)
        .finally(() => { allBouquetsLoad = null; });
    }
    const run = allBouquetsLoad;
    if (onProgress) run.finally(() => bouquetProgressListeners.delete(onProgress)).catch(() => {});
    return run;
  }

  function loadedBouquetCount() {
    return allBouquets.filter(b => channelCache.has(b.ref)).length;
  }

  async function runSearch(term) {
    const generation = ++listGeneration;
    const query = term.trim();

    // Empty search → restore current bouquet view
    if (!query) {
      const ref = bouquetSelect.value;
      if (ref) {
        loadChannels(ref);
      } else {
        channelList.innerHTML = `<div class="list-placeholder">${tr('Please select a bouquet')}</div>`;
      }
      return;
    }

    const render = () => {
      if (generation !== listGeneration) return;
      const loaded = allBouquets.map(b => ({ ...b, services: channelCache.get(b.ref) }));
      const result = searchChannels(loaded, query, SEARCH_RESULT_LIMIT);
      renderSearchResults(result, query, loadedBouquetCount() < allBouquets.length);
    };

    render(); // whatever is cached shows immediately

    if (loadedBouquetCount() === allBouquets.length) return;
    // Bouquets arrive in quick succession — repaint on a timer, not per bouquet
    let dirty = false;
    const repaint = setInterval(() => { if (dirty) { dirty = false; render(); } }, SEARCH_RERENDER_MS);
    try {
      await loadAllBouquets(() => { dirty = true; });
    } finally {
      clearInterval(repaint);
    }
    render();
  }

  function renderSearchResults(result, query, stillLoading) {
    const fragment = document.createDocumentFragment();
    const note = text => {
      const el = document.createElement('div');
      el.className = 'list-placeholder';
      el.textContent = text;
      return el;
    };

    for (const group of result.groups) {
      fragment.appendChild(sectionLabel(group.bouquetName));
      for (const svc of group.services) {
        fragment.appendChild(searchResultItem(svc, group.bouquetRef, query));
      }
    }

    if (stillLoading) {
      fragment.appendChild(note(tr('Searching… ({loaded} / {total} bouquets)',
        { loaded: loadedBouquetCount(), total: allBouquets.length })));
    } else if (result.total === 0) {
      fragment.appendChild(note(tr('No results for "{query}"', { query })));
    }
    if (result.total > result.shown) {
      fragment.appendChild(note(
        tr('Showing the first {shown} of {total} matches — keep typing to narrow it down',
          { shown: result.shown, total: result.total })));
    }
    channelList.replaceChildren(fragment);
  }

  function searchResultItem(svc, bouquetRef, query) {
    const item = document.createElement('div');
    item.className = 'channel-item';
    item.dataset.sref = svc.servicereference;
    item.dataset.name = svc.servicename;

    const { before, match, after } = splitMatch(svc.servicename, query);
    item.innerHTML = `
      ${piconImg(svc.servicereference)}
      <span class="channel-name" style="padding-left:0">${escHtml(before)}<mark>${escHtml(match)}</mark>${escHtml(after)}</span>
      <span class="channel-now" id="cnow-${sanitizeId(svc.servicereference)}"></span>
    `;

    item.addEventListener('click', () => {
      clearTimeout(item._tuneTimer);
      item._tuneTimer = setTimeout(async () => {
        // Switch bouquet in the select + cache, then tune
        bouquetSelect.value = bouquetRef;
        localStorage.setItem('lastBouquet', bouquetRef);
        channelSearch.value = '';
        await loadChannels(bouquetRef);
        // Find the rendered item for this sRef and mark active
        const rendered = channelList.querySelector(`[data-sref="${CSS.escape(svc.servicereference)}"]`);
        if (rendered) rendered.scrollIntoView({ block: 'center' });
        tuneChannel(svc.servicereference, svc.servicename, rendered);
      }, 250);
    });
    return item;
  }

  // ─── EPG cache ────────────────────────────────────────────────────────────
  // window._epgCache[sRef]   = events (shared with epg-timeline.js)
  // window._epgCacheTs[sRef] = when they were fetched. Entries expire, so the
  // channel list / EPG panel don't keep showing programmes that are long over.
  // Programme changes are handled by re-rendering from the cache every 30 s, so an
  // entry that still has a current programme can be kept long (low load on the
  // receiver). Without one (empty / gap / all events over) the receiver may have
  // newer data, so look again sooner.
  const EPG_MAX_AGE_MS         = 30 * 60 * 1000;
  const EPG_GAP_MAX_AGE_MS     =  5 * 60 * 1000;
  const CHANNEL_NOW_REFRESH_MS = 30 * 1000;

  function setEpgCache(sRef, events) {
    if (!window._epgCache) window._epgCache = {};
    if (!window._epgCacheTs) window._epgCacheTs = {};
    window._epgCache[sRef] = events;
    window._epgCacheTs[sRef] = Date.now();
  }

  function epgCacheFresh(sRef) {
    const events = window._epgCache?.[sRef];
    const ts = window._epgCacheTs?.[sRef];
    if (!events || !ts) return false;
    const maxAge = findCurrentEvent(events) ? EPG_MAX_AGE_MS : EPG_GAP_MAX_AGE_MS;
    return Date.now() - ts < maxAge;
  }

  function findCurrentEvent(events, nowSec = Date.now() / 1000) {
    return events?.find(e => e.begin_timestamp <= nowSec && (e.begin_timestamp + e.duration_sec) > nowSec);
  }

  // Set (or clear) the "now playing" line under one channel from the cache
  function renderChannelNow(sRef) {
    const el = document.getElementById(`cnow-${sanitizeId(sRef)}`);
    if (!el) return;
    const current = findCurrentEvent(window._epgCache?.[sRef]);
    const title = current ? decodeHtml(current.title || '') : '';
    el.textContent = title;
    el.title = title;
  }

  async function loadChannelListEpg(services) {
    // Fill the "now playing" line under each channel; stale cache entries are re-fetched
    for (const svc of services) {
      const sRef = svc.servicereference;
      let fetched = false;
      try {
        if (!epgCacheFresh(sRef)) {
          fetched = true;
          const data = await apiFetch(`/api/epg?sRef=${encodeURIComponent(sRef)}`);
          setEpgCache(sRef, data.events || []);
        }
      } catch { /* keep whatever is cached */ }
      // One malformed title must not stop the labels of the remaining channels
      try { renderChannelNow(sRef); } catch { /* skip this channel */ }
      if (fetched) await sleep(50);
    }
  }

  // The programme under each channel changes while the page stays open, so
  // re-evaluate it periodically (and as soon as the tab becomes visible again).
  let channelNowBusy = false;
  async function refreshChannelListEpg() {
    if (channelNowBusy || document.hidden) return;
    const services = [...channelList.querySelectorAll('.channel-item[data-sref]')]
      .slice(0, 40)
      .map(el => ({ servicereference: el.dataset.sref }));
    if (!services.length) return;
    channelNowBusy = true;
    try { await loadChannelListEpg(services); } finally { channelNowBusy = false; }
  }
  setInterval(refreshChannelListEpg, CHANNEL_NOW_REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshChannelListEpg(); });

  // ─── Primary: Fragmented MP4 via MSE ─────────────────────────────────────
  // Works on all modern browsers including iOS Safari 13+.
  // No files on disk, no session management — just a piped HTTP stream.
  const FMP4_MIME = 'video/mp4; codecs="avc1.640028,mp4a.40.2"';

  function fmp4Supported() {
    return !!(window.MediaSource && MediaSource.isTypeSupported(FMP4_MIME));
  }

  // A live stream must not die just because ffmpeg or the receiver hiccups:
  // reconnect, and only fall back to mpegts once reconnecting keeps failing.
  const FMP4_MAX_RECONNECTS = 6;

  async function startFmp4Playback(sRef, onFatalFallback) {
    if (!fmp4Supported()) throw new Error('MSE/fMP4 not supported');
    const gen = ++fmp4Generation;
    // The first connection is awaited so the caller can fall back if the
    // browser can't do fMP4 at all. Reconnects run in the background.
    await openFmp4Session(sRef, gen, 0, onFatalFallback);
  }

  async function openFmp4Session(sRef, gen, attempt, onFatalFallback) {
    fmp4Abort = new AbortController();
    const abort = fmp4Abort;
    const isCurrent = () => gen === fmp4Generation && !abort.signal.aborted;

    const ms = new MediaSource();
    const msUrl = URL.createObjectURL(ms);
    videoEl.src = msUrl;

    await new Promise((resolve, reject) => {
      ms.addEventListener('sourceopen', resolve, { once: true });
      ms.addEventListener('error', () => reject(new Error('MediaSource error')), { once: true });
    });
    URL.revokeObjectURL(msUrl);
    if (!isCurrent()) return;

    let sb;
    try {
      sb = ms.addSourceBuffer(FMP4_MIME);
    } catch (e) {
      throw new Error(`SourceBuffer init failed: ${e.message}`);
    }

    const waitSb = () => sb.updating
      ? new Promise(r => sb.addEventListener('updateend', r, { once: true }))
      : Promise.resolve();

    // Drop everything older than `keep` seconds behind the playhead.
    const trim = async (keep) => {
      if (sb.buffered.length === 0) return;
      const start = sb.buffered.start(0);
      const cutoff = Math.max(start, videoEl.currentTime - keep);
      if (cutoff > start + 1) {
        try { sb.remove(start, cutoff); } catch { return; }
        await waitSb();
      }
    };

    // Never silently skip a chunk. The fMP4 body is one continuous sequence of
    // fragments, so a dropped chunk corrupts every fragment after it and the
    // picture freezes for good. On QuotaExceededError free buffer and retry the
    // same chunk; anything else ends the session so it can reconnect cleanly.
    const append = async (chunk) => {
      for (let i = 0; i < 3; i++) {
        await waitSb();
        if (!isCurrent()) return;
        if (ms.readyState !== 'open') throw new Error('MediaSource closed');
        try { sb.appendBuffer(chunk); return; }
        catch (e) {
          if (e.name !== 'QuotaExceededError') throw e;
          await trim(i === 0 ? 10 : 3);
        }
      }
      throw new Error('SourceBuffer full');
    };

    // A discontinuity in the feed leaves a gap in the buffer: the playhead
    // stops at the end of the old range and never enters the new one, so the
    // picture freezes although data keeps arriving. Nudge it across the gap.
    let lastTime = -1;
    let stalledFor = 0;
    const watchdog = setInterval(() => {
      if (!isCurrent()) { clearInterval(watchdog); return; }
      if (videoEl.paused || videoEl.seeking || sb.buffered.length === 0) {
        lastTime = videoEl.currentTime; stalledFor = 0; return;
      }
      if (videoEl.currentTime > lastTime + 0.05) {
        lastTime = videoEl.currentTime; stalledFor = 0; return;
      }
      if (++stalledFor < 4) return; // 4 s without progress

      let target = null;
      for (let i = 0; i < sb.buffered.length; i++) {
        if (sb.buffered.start(i) > videoEl.currentTime + 0.1) { target = sb.buffered.start(i) + 0.1; break; }
      }
      const end = sb.buffered.end(sb.buffered.length - 1);
      if (target === null && end > videoEl.currentTime + 1) target = end - 0.3;
      if (target !== null) {
        console.warn(`fMP4 stalled at ${videoEl.currentTime.toFixed(1)}s → jumping to ${target.toFixed(1)}s`);
        try { videoEl.currentTime = target; } catch {}
        videoEl.play().catch(() => {});
      }
      lastTime = videoEl.currentTime;
      stalledFor = 0;
    }, 1000);

    // Feed the fMP4 byte stream into the SourceBuffer in background
    let playStarted = false;
    const startedAt = Date.now();
    (async () => {
      let reason = 'stream ended';
      try {
        const resp = await fetch(`/stream-fmp4?sRef=${encodeURIComponent(sRef)}&client=${viewerId}`, {
          signal: abort.signal,
        });
        if (!resp.ok) {
          // An answer with a code is the server's diagnosis (e.g. the receiver
          // has no free tuner): reconnecting would not change it.
          const problem = await resp.json().catch(() => null);
          const error = new Error(problem && problem.code ? problem.error : `HTTP ${resp.status}`);
          error.isFinal = Boolean(problem && problem.code);
          throw error;
        }

        const reader = resp.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!isCurrent()) return;

          // Keep buffer to ~15 s to avoid QuotaExceededError
          if (videoEl.currentTime > 20) await trim(10);

          await append(value instanceof Uint8Array ? value.buffer : value);

          // Start playback as soon as first data is buffered
          if (!playStarted && sb.buffered.length > 0) {
            playStarted = true;
            videoEl.play().catch(() => {});
          }
        }
      } catch (err) {
        if (err.name === 'AbortError' || !isCurrent()) return;
        if (err.isFinal) { showVideoError(tr(err.message)); return; }
        reason = err.message;
      } finally {
        clearInterval(watchdog);
      }

      if (!isCurrent()) return;

      // A session that ran fine for a while earned a fresh set of retries —
      // otherwise a handful of glitches spread over hours exhausts the budget.
      const next = Date.now() - startedAt > 30000 ? 0 : attempt + 1;
      if (next > FMP4_MAX_RECONNECTS) {
        console.error(`fMP4 gave up after ${FMP4_MAX_RECONNECTS} reconnects (${reason})`);
        if (onFatalFallback) onFatalFallback();
        return;
      }

      const delay = Math.min(1000 * 2 ** next, 8000);
      console.warn(`fMP4 ${reason} — reconnecting in ${delay}ms (attempt ${next + 1}/${FMP4_MAX_RECONNECTS + 1})`);
      bufferingSpinner.classList.add('visible');
      await sleep(delay);
      if (!isCurrent()) return;

      try {
        await openFmp4Session(sRef, gen, next, onFatalFallback);
      } catch (e) {
        if (isCurrent() && onFatalFallback) onFatalFallback();
      }
    })();
  }

  // ─── Fallback: HLS via server-side ffmpeg (old iOS / non-MSE) ────────────
  // onFatalFallback is called when HLS encounters a fatal mid-stream error.
  async function startHlsPlayback(sRef, onFatalFallback) {
    const startRes = await fetch('/hls/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sRef }),
    });
    if (!startRes.ok) throw new Error(`HLS start failed: HTTP ${startRes.status}`);

    const startData = await startRes.json();
    hlsSessionId = startData.sessionId;
    const playlistUrl = startData.playlist;

    // Native HLS only for iOS Safari — it has no MSE support and can't run hls.js.
    // Desktop Safari, Edge, Chrome all have MediaSource → use hls.js for reliability.
    if (videoEl.canPlayType('application/vnd.apple.mpegurl') && !window.MediaSource) {
      videoEl.src = playlistUrl;
      videoEl.onerror = () => {
        console.warn('Native HLS error, trying mpegts fallback');
        videoEl.onerror = null;
        if (onFatalFallback) onFatalFallback();
      };
      await videoEl.play().catch(() => {});
      return;
    }

    // hls.js (Chrome, Firefox, Edge, …)
    if (window.Hls && window.Hls.isSupported()) {
      hlsPlayer = new window.Hls({
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 4,
        lowLatencyMode: true,
        backBufferLength: 0,
      });
      hlsPlayer.attachMedia(videoEl);
      hlsPlayer.on(window.Hls.Events.MEDIA_ATTACHED, () => {
        hlsPlayer.loadSource(playlistUrl);
      });
      hlsPlayer.on(window.Hls.Events.MANIFEST_PARSED, () => {
        videoEl.play().catch(() => {});
      });
      hlsPlayer.on(window.Hls.Events.ERROR, (_evt, data) => {
        if (data?.fatal) {
          console.warn('HLS.js fatal error, trying mpegts fallback');
          if (onFatalFallback) onFatalFallback();
          else showVideoError(tr('HLS playback error. Please retry channel.'));
        }
      });
      return;
    }

    throw new Error('HLS not supported in this browser');
  }

  async function stopCurrentPlayback() {
    // Bump the generation as well — a pending reconnect only checks this.
    fmp4Generation++;
    if (fmp4Abort) { fmp4Abort.abort(); fmp4Abort = null; }
    if (player) { try { player.destroy(); } catch {} player = null; }
    if (hlsPlayer) { try { hlsPlayer.destroy(); } catch {} hlsPlayer = null; }
    if (hlsSessionId) {
      try {
        await fetch('/hls/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: hlsSessionId }),
        });
      } catch {}
      hlsSessionId = null;
    }
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
  }

  // ─── mpegts fallback player ───────────────────────────────────────────────
  function tryMpegtsPlayback(sRef) {
    const mpegtsAvailable = typeof mpegts !== 'undefined' && mpegts.isSupported();
    if (!mpegtsAvailable) {
      showVideoError(tr('Stream cannot be played on this browser. Try Chrome or Firefox.'));
      return;
    }
    const streamUrl = `${window.location.origin}/stream?sRef=${encodeURIComponent(sRef)}`;
    player = mpegts.createPlayer({
      type: 'mpegts',
      url: streamUrl,
      isLive: true,
    }, {
      enableWorker: true,
      enableStashBuffer: false,
      stashInitialSize: 128,
      lazyLoad: false,
      liveBufferLatencyChasing: true,
      liveBufferLatencyMaxLatency: 1.5,
      liveBufferLatencyMinRemain: 0.15,
    });
    player.attachMediaElement(videoEl);
    player.load();
    player.play().catch(() => {});
    player.on(mpegts.Events.ERROR, (errType, errDetail) => {
      console.error('mpegts error:', errType, errDetail);
      bufferingSpinner.classList.remove('visible');
      if (errType === mpegts.ErrorTypes.MEDIA_ERROR) {
        showVideoError(tr('Codec not supported — this channel may broadcast in HEVC/H.265. Try installing "HEVC Video Extensions" from the Microsoft Store, or use Google Chrome.'));
      } else if (errType === mpegts.ErrorTypes.NETWORK_ERROR) {
        showVideoError(tr('Stream unavailable — check that the receiver is on and reachable.'));
      }
    });
  }

  // ─── Channel tuning & streaming ───────────────────────────────────────────
  async function tuneChannel(sRef, name, itemEl) {
    // Mark active — remove from previous only, no full-DOM scan needed
    const prev = channelList.querySelector('.channel-item.active');
    if (prev && prev !== itemEl) prev.classList.remove('active');
    if (itemEl) itemEl.classList.add('active');

    currentSRef = sRef;
    currentChannelName = name;

    videoOverlay.classList.add('hidden');
    bufferingSpinner.classList.add('visible');

    await stopCurrentPlayback();

    videoEl.onwaiting = () => bufferingSpinner.classList.add('visible');
    videoEl.onplaying = () => { bufferingSpinner.classList.remove('visible'); hideVideoError(); };
    videoEl.oncanplay = () => bufferingSpinner.classList.remove('visible');

    // Playback priority:
    // 1. fMP4 via MSE  — no disk I/O, works on all modern browsers + iOS 13+
    // 2. HLS           — file-based, fallback for old iOS without MSE
    // 3. mpegts.js     — direct TS pipe, fallback if both above fail
    if (fmp4Supported()) {
      try {
        await startFmp4Playback(sRef, () => tryMpegtsPlayback(sRef));
      } catch (err) {
        console.warn('fMP4 failed, trying mpegts:', err.message);
        tryMpegtsPlayback(sRef);
      }
    } else {
      // Old iOS Safari without MSE — use HLS
      try {
        await startHlsPlayback(sRef, () => tryMpegtsPlayback(sRef));
      } catch (hlsErr) {
        console.warn('HLS failed, trying mpegts:', hlsErr.message);
        tryMpegtsPlayback(sRef);
      }
    }

    // Load EPG for the selected channel
    loadEpgPanel(sRef, name);
    startEpgRefresh(sRef, name);

    // Schedule background EPG preload for the active bouquet
    const activeBouquet = bouquetSelect.value;
    if (activeBouquet) scheduleEpgPreload(activeBouquet);

    updatePip();
  }

  // ─── EPG Side Panel ───────────────────────────────────────────────────────
  // silent = periodic refresh: no "Loading…" flash, and a stale cache entry falls back to old data on error
  async function loadEpgPanel(sRef, channelName, { silent = false } = {}) {
    if (!silent) {
      epgContent.innerHTML = `<div class="epg-empty">${tr('Loading EPG…')}</div>`;
      nowPlaying.style.display = 'none';
    }

    try {
      let events = window._epgCache?.[sRef];
      if (!epgCacheFresh(sRef)) {
        try {
          const data = await apiFetch(`/api/epg?sRef=${encodeURIComponent(sRef)}`);
          events = data.events || [];
          setEpgCache(sRef, events);
        } catch (e) {
          if (!events) throw e;
        }
        // User switched channel / started a recording while we were fetching
        if (currentSRef !== sRef) return;
      }

      if (events.length === 0) {
        epgContent.innerHTML = `<div class="epg-empty">${tr('No EPG data available')}</div>`;
        nowPlaying.style.display = 'none';
        return;
      }

      const now = Date.now() / 1000;
      epgContent.innerHTML = '';
      let foundCurrent = false;

      events.forEach(evt => {
        const start = evt.begin_timestamp;
        const end = start + evt.duration_sec;
        const isCurrent = start <= now && end > now;
        if (isCurrent) foundCurrent = true;
        const startDate = new Date(start * 1000);
        const endDate = new Date(end * 1000);
        const timeStr = `${fmtTime(startDate)} – ${fmtTime(endDate)}`;
        const durMin = Math.round(evt.duration_sec / 60);

        const div = document.createElement('div');
        div.className = `epg-event${isCurrent ? ' current' : ''}`;
        div.innerHTML = `
          <div class="epg-event-time">${timeStr}</div>
          <div class="epg-event-title">${escHtml(decodeHtml(evt.title || '–'))}</div>
          ${evt.shortdesc ? `<div class="epg-event-desc">${escHtml(decodeHtml(evt.shortdesc))}</div>` : ''}
          <div class="epg-event-duration">${durMin} min</div>
        `;
        div.addEventListener('click', () => openEventModal(evt, channelName, sRef));
        epgContent.appendChild(div);

        if (isCurrent) {
          updateNowPlayingBar(channelName, evt, now);
          setTimeout(() => div.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 100);
        }
      });
      if (!foundCurrent) nowPlaying.style.display = 'none';
    } catch (e) {
      epgContent.innerHTML = `<div class="epg-empty">${escHtml(tr('Error: {message}', { message: e.message }))}</div>`;
    }
  }

  function updateNowPlayingBar(channelName, evt, now) {
    nowPlaying.style.display = 'flex';
    npChannel.innerHTML = currentSRef
      ? `${piconImg(currentSRef)}<span>${escHtml(channelName)}</span>`
      : escHtml(channelName);
    npTitle.textContent = decodeHtml(evt.title || '');
    const start = evt.begin_timestamp;
    const end = start + evt.duration_sec;
    const startDate = new Date(start * 1000);
    const endDate = new Date(end * 1000);
    npTime.textContent = `${fmtTime(startDate)} – ${fmtTime(endDate)}  (${Math.round(evt.duration_sec / 60)} min)`;
    const pct = ((now - start) / evt.duration_sec) * 100;
    npProgress.style.width = `${Math.min(100, Math.max(0, pct))}%`;
  }

  function startEpgRefresh(sRef, name) {
    clearInterval(epgRefreshTimer);
    epgRefreshTimer = setInterval(() => {
      // Playing something else now (another channel / a recording) — stop refreshing this one
      if (currentSRef !== sRef) { clearInterval(epgRefreshTimer); return; }
      loadEpgPanel(sRef, name, { silent: true });
    }, 60000);
  }

  // ─── EPG bouquet select sync ───────────────────────────────────────────────
  function syncEpgBouquetSelect() {
    const epgBouquetSelect = document.getElementById('epgBouquetSelect');
    epgBouquetSelect.innerHTML = bouquetSelect.innerHTML;
    // Pre-select whatever is active in the player
    epgBouquetSelect.value = bouquetSelect.value;
  }

  // Also expose so preloadEpgForBouquet can call it before the overlay opens
  window._syncEpgBouquetSelect = syncEpgBouquetSelect;

  // ─── Helpers ──────────────────────────────────────────────────────────────
  async function apiFetch(url, opts) {
    const res = await fetch(url, opts);
    if (res.status === 401) {
      window.location.href = '/login.html';
      throw new Error('Unauthorized');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function escHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Decode HTML entities returned by the OpenWebif API (e.g. &#x27; → ')
  function decodeHtml(str) {
    return String(str || '')
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
  }

  function fmtTime(date) {
    return date.toLocaleTimeString(I18n.getLocale(), { hour: '2-digit', minute: '2-digit' });
  }

  function sanitizeId(str) {
    return str.replace(/[^a-zA-Z0-9]/g, '_');
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function showVideoError(msg) {
    stopCurrentPlayback().catch(() => {});
    bufferingSpinner.classList.remove('visible');
    videoOverlay.classList.remove('hidden');
    videoOverlay.querySelector('.overlay-icon').textContent = '⚠';
    videoOverlay.querySelector('.overlay-text').textContent = msg;
  }

  function hideVideoError() {
    videoOverlay.classList.add('hidden');
    videoOverlay.querySelector('.overlay-icon').textContent = '▶';
    videoOverlay.querySelector('.overlay-text').textContent = tr('Select a channel');
  }

  // ─── Keyboard shortcuts ───────────────────────────────────────────────────
  // M=Mute  ↑↓=Channel up/down  ←→=Volume  PgUp/PgDn=Bouquet up/down
  function getChannelItems() {
    return [...channelList.querySelectorAll('.channel-item')];
  }

  function showOsd(text) {
    let osd = document.getElementById('kbOsd');
    if (!osd) {
      osd = document.createElement('div');
      osd.id = 'kbOsd';
      osd.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);' +
        'background:rgba(0,0,0,.75);color:#fff;padding:8px 20px;border-radius:8px;' +
        'font-size:14px;font-weight:600;pointer-events:none;z-index:9999;transition:opacity .3s';
      document.body.appendChild(osd);
    }
    osd.textContent = text;
    osd.style.opacity = '1';
    clearTimeout(osd._t);
    osd._t = setTimeout(() => { osd.style.opacity = '0'; }, 1500);
  }

  document.addEventListener('keydown', e => {
    // Skip when typing in an input/textarea/select
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // Skip when a modal/overlay is open
    if (eventModal.classList.contains('open')) return;
    if (epgOverlay.classList.contains('open')) return;
    if (document.getElementById('terminalOverlay')?.classList.contains('open')) return;
    if (document.getElementById('fileBrowserOverlay')?.classList.contains('open')) return;

    switch (e.key) {
      case 'm':
      case 'M': {
        e.preventDefault();
        videoEl.muted = !videoEl.muted;
        showOsd(videoEl.muted ? tr('🔇 Mute') : tr('🔊 Unmute'));
        break;
      }
      case 'ArrowLeft': {
        e.preventDefault();
        videoEl.volume = Math.max(0, +(videoEl.volume - 0.1).toFixed(1));
        showOsd(tr('Volume: {percent}%', { percent: Math.round(videoEl.volume * 100) }));
        break;
      }
      case 'ArrowRight': {
        e.preventDefault();
        videoEl.volume = Math.min(1, +(videoEl.volume + 0.1).toFixed(1));
        showOsd(tr('Volume: {percent}%', { percent: Math.round(videoEl.volume * 100) }));
        break;
      }
      case 'ArrowDown': {
        e.preventDefault();
        const items = getChannelItems();
        if (!items.length) break;
        const idx = items.findIndex(el => el.dataset.sref === currentSRef);
        const next = items[idx + 1] || items[0];
        next.click();
        next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const items = getChannelItems();
        if (!items.length) break;
        const idx = items.findIndex(el => el.dataset.sref === currentSRef);
        const prev = idx <= 0 ? items[items.length - 1] : items[idx - 1];
        prev.click();
        prev.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        break;
      }
      case 'PageDown': {
        e.preventDefault();
        const opts = [...bouquetSelect.options];
        const cur = bouquetSelect.selectedIndex;
        const next = cur < opts.length - 1 ? cur + 1 : 0;
        bouquetSelect.selectedIndex = next;
        bouquetSelect.dispatchEvent(new Event('change'));
        showOsd(`Bouquet: ${opts[next].text}`);
        break;
      }
      case 'PageUp': {
        e.preventDefault();
        const opts = [...bouquetSelect.options];
        const cur = bouquetSelect.selectedIndex;
        const prev = cur > 0 ? cur - 1 : opts.length - 1;
        bouquetSelect.selectedIndex = prev;
        bouquetSelect.dispatchEvent(new Event('change'));
        showOsd(`Bouquet: ${opts[prev].text}`);
        break;
      }
    }
  });

  // ─── Cleanup on page close ────────────────────────────────────────────────
  window.addEventListener('beforeunload', () => {
    if (fmp4Abort) fmp4Abort.abort();
    if (hlsSessionId) {
      const blob = new Blob(
        [JSON.stringify({ sessionId: hlsSessionId })],
        { type: 'application/json' }
      );
      navigator.sendBeacon('/hls/stop', blob);
    }
  });

  // ─── Log Panel ────────────────────────────────────────────────────────────
  const logPanel   = document.getElementById('logPanel');
  const logBody    = document.getElementById('logBody');
  const logToggle  = document.getElementById('logToggleBtn');
  const logCloseBtn = document.getElementById('logCloseBtn');
  const logClearBtn = document.getElementById('logClearBtn');
  let logSource = null;
  const MAX_LOG_LINES = 500;

  function connectLog() {
    if (logSource) return;
    logSource = new EventSource('/api/logs');
    logSource.onmessage = (e) => {
      try {
        const { epochMs, level, msg } = JSON.parse(e.data);
        const line = document.createElement('div');
        line.className = `log-line log-${level}`;
        const time = new Date(epochMs).toLocaleTimeString(I18n.getLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        line.innerHTML = `<span class="log-ts">${time}</span>${escHtml(msg)}`;
        logBody.appendChild(line);
        while (logBody.children.length > MAX_LOG_LINES) logBody.removeChild(logBody.firstChild);
        logBody.scrollTop = logBody.scrollHeight;
      } catch {}
    };
    logSource.onerror = () => {
      logSource.close();
      logSource = null;
      setTimeout(connectLog, 3000);
    };
  }

  function openLogPanel() {
    logPanel.style.display = 'flex';
    logToggle.classList.add('active');
    connectLog();
  }

  function closeLogPanel() {
    logPanel.style.display = 'none';
    logToggle.classList.remove('active');
    if (logSource) { logSource.close(); logSource = null; }
  }

  logToggle.addEventListener('click', () => {
    logPanel.style.display === 'none' ? openLogPanel() : closeLogPanel();
  });
  logCloseBtn.addEventListener('click', closeLogPanel);
  logClearBtn.addEventListener('click', () => { logBody.innerHTML = ''; });

  // ─── Sidebar Tabs ─────────────────────────────────────────────────────────
  const sidebarTabs = document.querySelectorAll('.sidebar-tab');
  const sidebarPanels = document.querySelectorAll('.sidebar-panel');
  let recordingsLoaded = false;

  sidebarTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      sidebarTabs.forEach(t => t.classList.remove('active'));
      sidebarPanels.forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.sidebar === 'recordings' ? 'sidebarRecordings' : 'sidebarChannels';
      document.getElementById(target).classList.add('active');
      if (tab.dataset.sidebar === 'recordings' && !recordingsLoaded) {
        loadRecordings();
      }
    });
  });

  // ─── Recordings ───────────────────────────────────────────────────────────
  const recList = document.getElementById('recList');
  const recSearch = document.getElementById('recSearch');
  let allRecordings = [];

  async function loadRecordings() {
    recList.innerHTML = `<div class="list-placeholder">${tr('Loading recordings…')}</div>`;
    try {
      const data = await apiFetch('/api/recordings');
      allRecordings = (data.movies || []).filter(m => m.servicereference || m.filename);
      recordingsLoaded = true;
      renderRecordings(allRecordings);
    } catch (err) {
      recList.innerHTML = `<div class="list-placeholder">${escHtml(tr('Error: {message}', { message: err.message }))}</div>`;
    }
  }

  function renderRecordings(movies) {
    if (movies.length === 0) {
      recList.innerHTML = `<div class="list-placeholder">${tr('No recordings')}</div>`;
      return;
    }
    recList.innerHTML = '';
    movies.forEach(m => {
      const name = m.eventname || m.filename || '–';
      const svc = m.servicename || '';
      const len = m.length || '';
      const size = m.filesize ? formatRecBytes(m.filesize) : '';
      const desc = m.description || '';
      const sRef = m.servicereference || '';
      const filename = m.filename || '';

      const item = document.createElement('div');
      item.className = 'rec-item';
      item.dataset.sref = sRef;
      item.dataset.filename = filename;
      item.innerHTML = `
        <div class="rec-item-name" title="${escHtml(name)}">${escHtml(name)}</div>
        <div class="rec-item-meta">${escHtml(svc)}${len ? ' · ' + escHtml(len) : ''}${size ? ' · ' + size : ''}${desc ? ' · ' + escHtml(desc) : ''}</div>
      `;
      item.addEventListener('click', () => {
        recList.querySelectorAll('.rec-item').forEach(el => el.classList.remove('active'));
        item.classList.add('active');
        playRecording(m);
      });
      recList.appendChild(item);
    });
  }

  recSearch.addEventListener('input', () => {
    const q = recSearch.value.toLowerCase();
    const filtered = q
      ? allRecordings.filter(m =>
          (m.eventname || '').toLowerCase().includes(q) ||
          (m.servicename || '').toLowerCase().includes(q) ||
          (m.description || '').toLowerCase().includes(q) ||
          (m.filename || '').toLowerCase().includes(q))
      : allRecordings;
    renderRecordings(filtered);
  });

  async function playRecording(movie) {
    const filePath = movie.filename || '';
    const name = movie.eventname || movie.filename || '–';
    const svc = movie.servicename || '';
    const desc = movie.description || '';
    const longdesc = movie.descriptionextended || movie.longdesc || '';
    const len = movie.length || '';
    const size = movie.filesize ? formatRecBytes(movie.filesize) : '';

    if (!filePath) return;

    document.querySelectorAll('.channel-item').forEach(el => el.classList.remove('active'));
    currentSRef = filePath;
    currentChannelName = name;

    videoOverlay.classList.add('hidden');
    bufferingSpinner.classList.add('visible');
    await stopCurrentPlayback();

    videoEl.onwaiting = () => bufferingSpinner.classList.add('visible');
    videoEl.onplaying = () => { bufferingSpinner.classList.remove('visible'); hideVideoError(); };
    videoEl.oncanplay = () => bufferingSpinner.classList.remove('visible');

    // Use dedicated recording stream endpoint with file path
    if (fmp4Supported()) {
      fmp4Abort = new AbortController();
      const ms = new MediaSource();
      videoEl.src = URL.createObjectURL(ms);
      await new Promise((resolve, reject) => {
        ms.addEventListener('sourceopen', resolve, { once: true });
        ms.addEventListener('error', () => reject(new Error('MediaSource error')), { once: true });
      });
      let sb;
      try {
        sb = ms.addSourceBuffer(FMP4_MIME);
      } catch (e) {
        console.warn('Recording SourceBuffer failed:', e.message);
        return;
      }
      const waitSb = () => sb.updating
        ? new Promise(r => sb.addEventListener('updateend', r, { once: true }))
        : Promise.resolve();

      let playStarted = false;
      (async () => {
        try {
          const resp = await fetch(`/stream-recording?file=${encodeURIComponent(filePath)}`, {
            signal: fmp4Abort.signal,
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const reader = resp.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            await waitSb();
            if (sb.buffered.length > 0 && videoEl.currentTime > 20) {
              const trimTo = Math.max(sb.buffered.start(0), videoEl.currentTime - 10);
              if (trimTo > sb.buffered.start(0) + 1) {
                sb.remove(sb.buffered.start(0), trimTo);
                await waitSb();
              }
            }
            try { sb.appendBuffer(value instanceof Uint8Array ? value.buffer : value); } catch {}
            if (!playStarted && sb.buffered.length > 0) {
              playStarted = true;
              videoEl.play().catch(() => {});
            }
          }
        } catch (err) {
          if (err.name === 'AbortError') return;
          console.error('Recording stream error:', err.message);
        }
      })();
    } else {
      showVideoError(tr('Recordings require MSE support (Chrome/Firefox/Edge).'));
    }

    nowPlaying.style.display = 'flex';
    npChannel.innerHTML = `<span>${escHtml(svc || name)}</span>`;
    npTitle.textContent = name;
    npTime.textContent = len ? tr('Duration: {length}', { length: len }) : '';
    document.getElementById('npProgress').style.width = '0';

    // Show recording info in EPG panel
    epgContent.innerHTML = '';
    const infoHtml = `
      <div class="epg-event current" style="border-left-color:var(--accent)">
        <div class="epg-event-time">Aufnahme${svc ? ' · ' + escHtml(svc) : ''}</div>
        <div class="epg-event-title">${escHtml(name)}</div>
        ${desc ? `<div class="epg-event-desc" style="-webkit-line-clamp:unset">${escHtml(desc)}</div>` : ''}
        ${longdesc ? `<div class="epg-event-desc" style="-webkit-line-clamp:unset;margin-top:8px;color:var(--text)">${escHtml(longdesc)}</div>` : ''}
        <div class="epg-event-duration">${[len, size].filter(Boolean).join(' · ')}</div>
      </div>
    `;
    epgContent.innerHTML = infoHtml;
    updatePip();
  }

  function formatRecBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
    return `${(bytes / 1073741824).toFixed(1)} GB`;
  }

  // ─── Boot ─────────────────────────────────────────────────────────────────
  loadBouquets();

  // Expose helpers for epg-timeline.js and bouquet-editor.js
  window._app = {
    apiFetch,
    escHtml,
    decodeHtml,
    fmtTime,
    fmtDateTime,
    openEventModal,
    tuneChannel,
    bouquetSelect,
    piconImg,
    get allBouquets() { return allBouquets; },
    channelCache,
    updatePip,
    closeAllOverlays,
    setActiveNav,
  };
})();

// ─── Mobile UI ────────────────────────────────────────────────────────────────
(function () {
  const hamburgerBtn   = document.getElementById('hamburgerBtn');
  const mobileNav      = document.getElementById('mobileNav');
  const mobileNavBackdrop = document.getElementById('mobileNavBackdrop');
  const mobileNavClose = document.getElementById('mobileNavClose');
  const sidebar        = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  const sidebarToggleBtn = document.getElementById('sidebarToggleBtn');

  // ── Mobile navigation drawer ──────────────────────────────────────────────
  function openMobileNav() {
    mobileNav.classList.add('open');
    mobileNavBackdrop.classList.add('open');
    mobileNav.setAttribute('aria-hidden', 'false');
    hamburgerBtn.setAttribute('aria-expanded', 'true');
  }
  function closeMobileNav() {
    mobileNav.classList.remove('open');
    mobileNavBackdrop.classList.remove('open');
    mobileNav.setAttribute('aria-hidden', 'true');
    hamburgerBtn.setAttribute('aria-expanded', 'false');
  }

  hamburgerBtn && hamburgerBtn.addEventListener('click', openMobileNav);
  mobileNavClose && mobileNavClose.addEventListener('click', closeMobileNav);
  mobileNavBackdrop && mobileNavBackdrop.addEventListener('click', closeMobileNav);

  // Mobile nav view buttons mirror the topbar nav
  document.querySelectorAll('.mobile-nav-btn[data-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      // Trigger same click as topbar nav
      const topbarBtn = document.querySelector(`.topbar-nav .nav-btn[data-view="${view}"]`);
      if (topbarBtn) topbarBtn.click();
      // Sync active state in mobile nav
      document.querySelectorAll('.mobile-nav-btn[data-view]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      closeMobileNav();
    });
  });

  // Keep mobile nav active state in sync with topbar
  document.querySelectorAll('.topbar-nav .nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      document.querySelectorAll('.mobile-nav-btn[data-view]').forEach(b => {
        b.classList.toggle('active', b.dataset.view === view);
      });
    });
  });

  // Mobile footer buttons
  const mobileAppSettingsBtn = document.getElementById('mobileAppSettingsBtn');
  const mobileLogToggleBtn   = document.getElementById('mobileLogToggleBtn');
  const mobileLogoutBtn      = document.getElementById('mobileLogoutBtn');

  mobileAppSettingsBtn && mobileAppSettingsBtn.addEventListener('click', () => {
    closeMobileNav();
    document.getElementById('appSettingsBtn') && document.getElementById('appSettingsBtn').click();
  });
  mobileLogToggleBtn && mobileLogToggleBtn.addEventListener('click', () => {
    closeMobileNav();
    document.getElementById('logToggleBtn') && document.getElementById('logToggleBtn').click();
  });
  mobileLogoutBtn && mobileLogoutBtn.addEventListener('click', () => {
    document.getElementById('logoutBtn') && document.getElementById('logoutBtn').click();
  });

  // Sync status dot to mobile nav
  const mainDot = document.getElementById('statusDot');
  const mobileDot = document.getElementById('mobileStatusDot');
  const mobileLabel = document.getElementById('mobileStatusLabel');
  if (mainDot && mobileDot) {
    const syncDot = () => {
      mobileDot.className = mainDot.className;
      mobileLabel.textContent = mobileDot.classList.contains('online') ? tr('Receiver online') : tr('Receiver offline');
    };
    new MutationObserver(syncDot).observe(mainDot, { attributes: true });
  }

  // ── Sidebar drawer (mobile) ───────────────────────────────────────────────
  // The backdrop is click-transparent (CSS pointer-events: none).
  // Closing happens via a document-level outside-click handler — this avoids
  // z-index hit-test problems caused by .view (position:fixed) creating a
  // stacking context that paints below sidebarBackdrop (z-index: 89).
  function outsideClickHandler(e) {
    if (sidebar.contains(e.target)) return;
    if (sidebarToggleBtn && sidebarToggleBtn.contains(e.target)) return;
    closeSidebar();
  }

  function openSidebar() {
    if (!sidebar) return;
    sidebar.classList.add('open');
    sidebarBackdrop && sidebarBackdrop.classList.add('open');
    // Defer attaching the listener so the click that opened it doesn't immediately close it
    setTimeout(() => document.addEventListener('click', outsideClickHandler), 0);
  }
  function closeSidebar() {
    if (!sidebar) return;
    sidebar.classList.remove('open');
    sidebarBackdrop && sidebarBackdrop.classList.remove('open');
    document.removeEventListener('click', outsideClickHandler);
  }

  sidebarToggleBtn && sidebarToggleBtn.addEventListener('click', openSidebar);

  // Close sidebar only when an actual channel item is tapped (mobile)
  document.getElementById('channelList') && document.getElementById('channelList').addEventListener('click', e => {
    if (window.innerWidth <= 640 && e.target.closest('.channel-item')) closeSidebar();
  });
  document.getElementById('recList') && document.getElementById('recList').addEventListener('click', e => {
    if (window.innerWidth <= 640 && e.target.closest('.channel-item')) closeSidebar();
  });

  // Close mobile nav on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMobileNav();
      closeSidebar();
    }
  });
})();
