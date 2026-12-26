(function () {
    'use strict';

    function initBerandaPage() {
        const grid = document.getElementById('song-grid');
        if (!grid) return;

        const offlineStatusMap = new Map();
        const downloadControlsMap = new Map();
        const lastProgressSeqMap = new Map();
        let progressSeq = 0;
        let unsubscribeProgress = null;
        let busyNoticeTimer = null;
        let isDeviceOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

async function syncBerandaConnectivity() {
    const contentSync = window.DaxieeContentSync;
    if (contentSync?.isAndroid && window.Capacitor?.Plugins?.NativePlayer?.isOnline) {
        try {
            const res = await window.Capacitor.Plugins.NativePlayer.isOnline();
            isDeviceOnline = Boolean(res?.isOnline);
            return isDeviceOnline;
        } catch (ignored) {
        }
    }
    isDeviceOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    return isDeviceOnline;
}

const CATALOG_CACHE_KEY = 'daxieeCatalogCache';
const COVER_URI_CACHE_KEY = 'daxieeCoverUriCache';
const OFFLINE_STATUS_CACHE_KEY = 'daxieeOfflineStatusCache';
const LAST_PLAYBACK_STATE_KEY = 'daxieeLastPlaybackState';
const LAST_SYNC_AT_KEY = 'daxieeLastCatalogSyncAt';
const CATALOG_SYNC_COOLDOWN_MS = 60 * 1000;
const OFFLINE_CACHE_MAX_AGE_MS = 5 * 60 * 1000;

const perfEnabled = (() => {
    try {
        return window.__DAXIEE_PERF_LOG__ === true || localStorage.getItem('daxieePerfLog') === '1';
    } catch (ignored) {
        return false;
    }
})();
const perfMarks = window.__daxieePerf || (window.__daxieePerf = {});

function perfMark(name) {
    if (!perfEnabled || perfMarks[name] !== undefined) return;
    const ms = typeof performance !== 'undefined' && performance.now
        ? Number(performance.now().toFixed(2))
        : Date.now();
    perfMarks[name] = ms;
    console.info(`[DaxieePerf] ${name}: ${ms} ms`);
}

function readSessionJson(key, fallback) {
    try {
        const raw = sessionStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (ignored) {
        return fallback;
    }
}

function writeSessionJson(key, value) {
    try {
        sessionStorage.setItem(key, JSON.stringify(value));
    } catch (ignored) {
    }
}

function seedOfflineStatusFromCache() {
    const cached = readSessionJson(OFFLINE_STATUS_CACHE_KEY, null);
    if (!cached || typeof cached !== 'object' || !cached.songs || typeof cached.songs !== 'object') {
        return;
    }
    if (typeof cached.updatedAt === 'number' && (Date.now() - cached.updatedAt) > OFFLINE_CACHE_MAX_AGE_MS) {
        return;
    }
    Object.entries(cached.songs).forEach(([songId, entry]) => {
        offlineStatusMap.set(songId, normalizeOfflineEntry(entry));
    });
}

let offlineCachePersistTimer = null;

function persistOfflineStatusCache() {
    if (offlineCachePersistTimer !== null) return;
    offlineCachePersistTimer = setTimeout(() => {
        offlineCachePersistTimer = null;
        const songsObj = {};
        offlineStatusMap.forEach((value, key) => {
            if (value && value.status && value.status !== 'online-only') {
                songsObj[key] = value;
            }
        });
        writeSessionJson(OFFLINE_STATUS_CACHE_KEY, {
            updatedAt: Date.now(),
            songs: songsObj
        });
    }, 120);
}

const resolvedCoverCache = new Map(Object.entries(readSessionJson(COVER_URI_CACHE_KEY, {})));
let coverObserver = null;
let coverPersistTimer = null;

function saveResolvedCover(cacheKey, resolvedUrl) {
    if (!cacheKey || !resolvedUrl) return;
    resolvedCoverCache.set(cacheKey, resolvedUrl);
    if (resolvedCoverCache.size <= 120 && coverPersistTimer === null) {
        coverPersistTimer = setTimeout(() => {
            coverPersistTimer = null;
            writeSessionJson(COVER_URI_CACHE_KEY, Object.fromEntries(resolvedCoverCache));
        }, 180);
    }
}

function getCoverCacheKey(song) {
    return song?.id && song?.cover ? `${song.id}|${song.cover}` : '';
}

function ensureCoverObserver() {
    if (coverObserver || typeof IntersectionObserver === 'undefined') {
        return coverObserver;
    }
    coverObserver = new IntersectionObserver((entries, obs) => {
        const contentSync = window.DaxieeContentSync;
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const img = entry.target;
            obs.unobserve(img);
            const song = img.__daxieeSong;
            if (!song || !contentSync?.isAndroid) return;
            const cacheKey = getCoverCacheKey(song);
            if (cacheKey && resolvedCoverCache.has(cacheKey)) {
                const cachedUri = resolvedCoverCache.get(cacheKey);
                if (cachedUri && img.isConnected && img.src !== cachedUri) {
                    img.src = cachedUri;
                }
                return;
            }
            contentSync.resolveCoverUrl(song)
                .then(resolvedUrl => {
                    if (resolvedUrl) {
                        saveResolvedCover(cacheKey, resolvedUrl);
                        if (img.isConnected && img.src !== resolvedUrl) {
                            img.src = resolvedUrl;
                        }
                    }
                })
                .catch(() => { });
        });
    }, { rootMargin: '220px 0px' });
    return coverObserver;
}

function getInitialCatalog() {
    const cached = readSessionJson(CATALOG_CACHE_KEY, null);
    if (Array.isArray(cached) && cached.length > 0) {
        return cached;
    }
    return typeof SONGS !== 'undefined' && Array.isArray(SONGS) ? SONGS : [];
}

function getCatalogSignature(songs) {
    return songs
        .filter(song => song && song.ready === true)
        .map(song => `${song.id}|${song.title}|${song.cover}`)
        .join('::');
}

function showDownloadNotice(message) {
    if (!grid || !grid.parentElement || !message) return;

    let notice = document.getElementById('offline-download-notice');
    if (!notice) {
        notice = document.createElement('div');
        notice.id = 'offline-download-notice';
        notice.className = 'offline-download-notice';
        notice.setAttribute('role', 'status');
        grid.parentElement.insertBefore(notice, grid);
    }

    notice.textContent = message;
    notice.hidden = false;

    if (busyNoticeTimer) {
        clearTimeout(busyNoticeTimer);
    }
    busyNoticeTimer = setTimeout(() => {
        if (notice) {
            notice.hidden = true;
        }
    }, 3500);
}

function normalizeOfflineEntry(entry) {
    const status = entry?.status;
    if (status === 'downloading' || status === 'downloaded' || status === 'failed') {
        return {
            status,
            percent: Number.isFinite(entry?.percent) ? Math.max(0, Math.min(100, entry.percent)) : 0,
            error: entry?.error || ''
        };
    }
    return {
        status: 'online-only',
        percent: 0,
        error: ''
    };
}

function updateSongDownloadControl(songId) {
    const binding = downloadControlsMap.get(songId);
    if (!binding || !binding.controls.isConnected) return;

    const { song, controls } = binding;
    const state = normalizeOfflineEntry(offlineStatusMap.get(songId));
    controls.dataset.status = state.status;
    controls.replaceChildren();

    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid) {
        return;
    }

    if (state.status === 'downloading') {
        const progressWrap = document.createElement('div');
        progressWrap.className = 'song-download-progress-wrap';

        const progressLabel = document.createElement('span');
        progressLabel.className = 'song-download-status downloading';
        progressLabel.textContent = state.percent > 0 ? `${state.percent}%` : 'Mengunduh...';

        const progressTrack = document.createElement('div');
        progressTrack.className = 'song-download-progress-track';

        const progressFill = document.createElement('div');
        progressFill.className = 'song-download-progress-fill';
        progressFill.style.width = `${state.percent}%`;

        progressTrack.appendChild(progressFill);
        progressWrap.append(progressLabel, progressTrack);

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'song-download-btn cancel';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            handleCancelClick(song, cancelBtn);
        });

        controls.append(progressWrap, cancelBtn);
        return;
    }

    if (state.status === 'downloaded') {
        const badge = document.createElement('span');
        badge.className = 'song-download-status downloaded';
        badge.textContent = 'Offline';

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'song-download-btn remove';
        removeBtn.textContent = 'Remove';
        removeBtn.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            handleRemoveClick(song, removeBtn);
        });

        controls.append(badge, removeBtn);
        return;
    }

    if (state.status === 'failed') {
        const badge = document.createElement('span');
        badge.className = 'song-download-status failed';
        badge.textContent = 'Gagal';
        if (state.error) {
            badge.title = state.error;
        }

        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'song-download-btn retry';
        retryBtn.textContent = 'Retry';
        retryBtn.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            handleDownloadClick(song, retryBtn);
        });

        controls.append(badge, retryBtn);
        return;
    }

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'song-download-btn download';
    downloadBtn.textContent = 'Download';
    downloadBtn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        handleDownloadClick(song, downloadBtn);
    });

    controls.appendChild(downloadBtn);
}

async function handleDownloadClick(song, buttonEl) {
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid || !song?.id) return;

    if (!song.audio || !song.lrc) {
        offlineStatusMap.set(song.id, {
            status: 'failed',
            percent: 0,
            error: 'Metadata audio/lirik lagu belum lengkap.'
        });
        updateSongDownloadControl(song.id);
        return;
    }

    buttonEl.disabled = true;
    const requestSeq = progressSeq;
    try {
        const res = await contentSync.downloadSong(song);
        if (res?.busy) {
            showDownloadNotice(res.error || 'Unduhan lain sedang berlangsung.');
            return;
        }
        if (res?.alreadyDownloaded || res?.status === 'downloaded') {
            if ((lastProgressSeqMap.get(song.id) || 0) <= requestSeq) {
                offlineStatusMap.set(song.id, { status: 'downloaded', percent: 100, error: '' });
                updateSongDownloadControl(song.id);
            }
            return;
        }
        if (res?.started) {
            if ((lastProgressSeqMap.get(song.id) || 0) <= requestSeq) {
                offlineStatusMap.set(song.id, { status: 'downloading', percent: 0, error: '' });
                updateSongDownloadControl(song.id);
            }
            return;
        }
        if (res?.error) {
            if ((lastProgressSeqMap.get(song.id) || 0) <= requestSeq) {
                offlineStatusMap.set(song.id, { status: 'failed', percent: 0, error: res.error });
                updateSongDownloadControl(song.id);
            }
            showDownloadNotice(res.error);
        }
    } catch (error) {
        const msg = error?.message || 'Gagal memulai unduhan.';
        if ((lastProgressSeqMap.get(song.id) || 0) <= requestSeq) {
            offlineStatusMap.set(song.id, { status: 'failed', percent: 0, error: msg });
            updateSongDownloadControl(song.id);
        }
        showDownloadNotice(msg);
    } finally {
        if (buttonEl.isConnected) {
            buttonEl.disabled = false;
        }
    }
}

async function handleCancelClick(song, buttonEl) {
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid || !song?.id) return;

    buttonEl.disabled = true;
    const requestSeq = progressSeq;
    try {
        const res = await contentSync.cancelDownload(song.id);
        if (res?.error) {
            showDownloadNotice(res.error);
        }
        if ((lastProgressSeqMap.get(song.id) || 0) <= requestSeq) {
            const status = res?.status === 'downloaded' ? 'downloaded' : 'online-only';
            offlineStatusMap.set(song.id, {
                status,
                percent: status === 'downloaded' ? 100 : 0,
                error: ''
            });
            updateSongDownloadControl(song.id);
        }
    } catch (error) {
        showDownloadNotice(error?.message || 'Gagal membatalkan unduhan.');
    } finally {
        if (buttonEl.isConnected) {
            buttonEl.disabled = false;
        }
    }
}

async function handleRemoveClick(song, buttonEl) {
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid || !song?.id) return;

    buttonEl.disabled = true;
    const requestSeq = progressSeq;
    try {
        const res = await contentSync.removeOfflineSong(song.id);
        if (res?.error) {
            showDownloadNotice(res.error);
            return;
        }
        if ((lastProgressSeqMap.get(song.id) || 0) <= requestSeq) {
            offlineStatusMap.set(song.id, { status: 'online-only', percent: 0, error: '' });
            updateSongDownloadControl(song.id);
        }
    } catch (error) {
        showDownloadNotice(error?.message || 'Gagal menghapus file offline.');
    } finally {
        if (buttonEl.isConnected) {
            buttonEl.disabled = false;
        }
    }
}

function handleOfflineProgress(event) {
    if (!event?.songId) return;
    progressSeq += 1;
    lastProgressSeqMap.set(event.songId, progressSeq);
    offlineStatusMap.set(event.songId, normalizeOfflineEntry(event));
    persistOfflineStatusCache();
    updateSongDownloadControl(event.songId);
}

async function refreshAllOfflineStatuses() {
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid) return;

    const snapshotSeq = progressSeq;
    try {
        const res = await contentSync.getOfflineStatus();
        const songsObj = res?.songs;
        if (songsObj && typeof songsObj === 'object') {
            const changedSongIds = new Set();

            offlineStatusMap.forEach((prev, songId) => {
                if ((lastProgressSeqMap.get(songId) || 0) > snapshotSeq) return;
                if (!Object.prototype.hasOwnProperty.call(songsObj, songId) && prev.status !== 'online-only') {
                    offlineStatusMap.set(songId, { status: 'online-only', percent: 0, error: '' });
                    changedSongIds.add(songId);
                }
            });

            Object.entries(songsObj).forEach(([songId, entry]) => {
                if ((lastProgressSeqMap.get(songId) || 0) > snapshotSeq) {
                    return;
                }
                const next = normalizeOfflineEntry(entry);
                const prev = offlineStatusMap.get(songId);
                if (!prev || prev.status !== next.status || prev.percent !== next.percent || prev.error !== next.error) {
                    offlineStatusMap.set(songId, next);
                    changedSongIds.add(songId);
                }
            });

            persistOfflineStatusCache();
            changedSongIds.forEach(songId => {
                updateSongDownloadControl(songId);
            });
            perfMark('offlineStatusVerificationCompleted');
        }
    } catch (error) {
        console.warn('Gagal memuat status unduhan offline:', error);
    }
}

function registerProgressListener() {
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid) {
        return;
    }

    if (unsubscribeProgress || typeof contentSync.addOfflineProgressListener !== 'function') {
        return;
    }

    unsubscribeProgress = contentSync.addOfflineProgressListener(handleOfflineProgress);
}

function cleanupProgressListener() {
    if (typeof unsubscribeProgress === 'function') {
        unsubscribeProgress();
        unsubscribeProgress = null;
    }
    if (busyNoticeTimer) {
        clearTimeout(busyNoticeTimer);
        busyNoticeTimer = null;
    }
}

function renderSongGrid(songs) {
    if (!grid) {
        console.error('Daxiee: elemen #song-grid tidak ditemukan.');
        return;
    }

    if (!Array.isArray(songs)) {
        console.error('Daxiee: data SONGS tidak tersedia atau bukan array.');
        return;
    }

    const visibleSongs = songs.filter(song => song && song.ready === true && song.id);
    downloadControlsMap.clear();

    if (visibleSongs.length === 0) {
        const message = document.createElement('p');
        message.className = 'song-grid-empty';
        message.textContent = 'Belum ada lagu yang tersedia.';
        grid.replaceChildren(message);
        return;
    }

    const fragment = document.createDocumentFragment();
    const contentSync = window.DaxieeContentSync;

    visibleSongs.forEach((song, index) => {
        const card = document.createElement('div');
        card.className = 'song-card';
        card.dataset.songId = song.id;

        const link = document.createElement('a');
        link.className = 'song-card-link';
        link.href = `/lirik.html?song=${encodeURIComponent(song.id)}&autoplay=1`;
        link.addEventListener('click', event => {
            if (contentSync?.isAndroid && !isDeviceOnline) {
                const state = normalizeOfflineEntry(offlineStatusMap.get(song.id));
                if (state.status !== 'downloaded') {
                    event.preventDefault();
                    showDownloadNotice('Perangkat sedang offline. Unduh lagu ini terlebih dahulu untuk memutarnya.');
                    return;
                }
            }
            if (!contentSync?.isAndroid && window.DaxieeAudioEngine) {
                const allReady = (Array.isArray(latestCatalogSongs) ? latestCatalogSongs : [])
                    .filter(s => s && s.ready === true && s.id && s.audio);
                if (allReady.length > 0) {
                    window.DaxieeAudioEngine.setQueue(allReady, 'all');
                }
                // Trigger playback directly in click gesture so browser autoplay policy never blocks it.
                // If this song is already playing, playSong() preserves src and currentTime without restarting.
                window.DaxieeAudioEngine.playSong(song.id, { autoplay: true });
            }
        });

        const coverContainer = document.createElement('div');
        coverContainer.className = 'song-card-cover';

        const cover = document.createElement('img');
        const cacheKey = getCoverCacheKey(song);
        const cachedCoverUri = cacheKey ? resolvedCoverCache.get(cacheKey) : '';
        cover.src = cachedCoverUri || song.cover;
        cover.alt = song.title;
        cover.loading = index < 8 ? 'eager' : 'lazy';
        cover.decoding = 'async';
        if (index < 4) {
            cover.fetchPriority = 'high';
        }

        cover.addEventListener('error', () => {
            if (cachedCoverUri && cover.src === cachedCoverUri) {
                resolvedCoverCache.delete(cacheKey);
                cover.src = song.cover;
                return;
            }
            coverContainer.classList.add('cover-error');
            cover.removeAttribute('src');
            cover.alt = 'Cover tidak tersedia';
        });

        if (contentSync?.isAndroid && !cachedCoverUri) {
            const observer = ensureCoverObserver();
            if (observer) {
                cover.__daxieeSong = song;
                observer.observe(cover);
            } else {
                contentSync.resolveCoverUrl(song)
                    .then(resolvedUrl => {
                        if (resolvedUrl) {
                            saveResolvedCover(cacheKey, resolvedUrl);
                            if (cover.isConnected && cover.src !== resolvedUrl) {
                                cover.src = resolvedUrl;
                            }
                        }
                    })
                    .catch(() => { });
            }
        }

        const title = document.createElement('p');
        title.className = 'song-card-title';
        title.textContent = song.title;

        coverContainer.appendChild(cover);
        link.append(coverContainer, title);
        card.appendChild(link);

        if (contentSync?.isAndroid) {
            const controls = document.createElement('div');
            controls.className = 'song-download-controls';
            card.appendChild(controls);
            downloadControlsMap.set(song.id, { song, controls });
        }

        fragment.appendChild(card);
    });

    grid.replaceChildren(fragment);
    if (visibleSongs.length > 0) {
        perfMark('firstRenderSongTitle');
        perfMark('firstRenderSongIcon');
    }

    if (contentSync?.isAndroid) {
        downloadControlsMap.forEach((_, songId) => {
            updateSongDownloadControl(songId);
        });
        if (downloadControlsMap.size > 0) {
            perfMark('firstRenderOfflineStatus');
        }
    }
}

seedOfflineStatusFromCache();
const initialCatalog = getInitialCatalog();
let currentSignature = getCatalogSignature(initialCatalog);
let latestCatalogSongs = initialCatalog;
renderSongGrid(initialCatalog);
if (document.querySelector('.floating-navbar:not(.is-hidden)')) {
    perfMark('navbarVisible');
}

// =========================================
// DYNAMIC ISLAND MINI PLAYER (BERANDA)
// =========================================
const miniPlayerEl = document.getElementById('beranda-mini-player');
const miniCompactEl = document.getElementById('mini-player-compact');
const miniExpandedEl = document.getElementById('mini-player-expanded');
const miniCoverCompactEl = document.getElementById('mini-cover-compact');
const miniCoverExpandedEl = document.getElementById('mini-cover-expanded');
const miniTitleCompactEl = document.getElementById('mini-title-compact');
const miniArtistCompactEl = document.getElementById('mini-artist-compact');
const miniTitleExpandedEl = document.getElementById('mini-title-expanded');
const miniArtistExpandedEl = document.getElementById('mini-artist-expanded');
const miniCompactProgressFillEl = document.getElementById('mini-compact-progress-fill');
const miniPlayPauseCompactBtn = document.getElementById('mini-play-pause-compact');
const miniPlayPauseExpandedBtn = document.getElementById('mini-play-pause-expanded');
const miniSongLinkBtn = document.getElementById('mini-song-link');
const miniCollapseBtn = document.getElementById('mini-collapse-btn');
const miniPrevBtn = document.getElementById('mini-prev-btn');
const miniNextBtn = document.getElementById('mini-next-btn');
const miniSeekSlider = document.getElementById('mini-seek-slider');
const miniCurrentTimeEl = document.getElementById('mini-current-time');
const miniDurationEl = document.getElementById('mini-duration');

let miniPlayerState = null;
let isMiniExpanded = false;
let isMiniSeeking = false;
let miniPollTimer = null;
let unsubscribeMiniState = null;
let miniCoverSeq = 0;
let lastMiniSongId = '';

function formatMiniTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function setMiniExpanded(expanded) {
    isMiniExpanded = Boolean(expanded);
    if (!miniPlayerEl || !miniCompactEl || !miniExpandedEl) return;
    miniPlayerEl.classList.toggle('is-expanded', isMiniExpanded);
    miniCompactEl.hidden = isMiniExpanded;
    miniExpandedEl.hidden = !isMiniExpanded;
}

function stopMiniProgressPolling() {
    if (miniPollTimer !== null) {
        clearInterval(miniPollTimer);
        miniPollTimer = null;
    }
}

function startMiniProgressPolling() {
    const nativePlayer = window.DaxieeNativePlayer;
    if (!nativePlayer?.isAndroid || miniPollTimer !== null) return;
    if (!miniPlayerState?.isPlaying || document.visibilityState !== 'visible') return;

    miniPollTimer = setInterval(() => {
        if (!miniPlayerState?.isPlaying || document.visibilityState !== 'visible') {
            stopMiniProgressPolling();
            return;
        }
        nativePlayer.getPlaybackState()
            .then(applyMiniPlayerState)
            .catch(() => { });
    }, 500);
}

function syncMiniPlayIcons(isPlaying) {
    [miniPlayPauseCompactBtn, miniPlayPauseExpandedBtn].filter(Boolean).forEach(btn => {
        const playIcon = btn.querySelector('.mini-play-icon');
        const pauseIcon = btn.querySelector('.mini-pause-icon');
        if (playIcon) playIcon.style.display = isPlaying ? 'none' : 'block';
        if (pauseIcon) pauseIcon.style.display = isPlaying ? 'block' : 'none';
    });
}

function updateMiniCover(songId, fallbackArtworkUrl) {
    const reqSeq = ++miniCoverSeq;
    const matched = Array.isArray(latestCatalogSongs)
        ? latestCatalogSongs.find(s => s && s.id === songId)
        : null;

    const applySrc = (src) => {
        if (reqSeq !== miniCoverSeq) return;
        [miniCoverCompactEl, miniCoverExpandedEl].filter(Boolean).forEach(img => {
            if (src) {
                img.src = src;
            } else {
                img.removeAttribute('src');
            }
        });
    };

    const contentSync = window.DaxieeContentSync;
    if (matched && contentSync?.resolveCoverUrl) {
        const cacheKey = getCoverCacheKey(matched);
        const cachedUri = cacheKey ? resolvedCoverCache.get(cacheKey) : '';
        if (cachedUri) {
            applySrc(cachedUri);
            return;
        }
        if (matched.cover) applySrc(matched.cover);
        contentSync.resolveCoverUrl(matched)
            .then(resolved => {
                if (resolved) {
                    saveResolvedCover(cacheKey, resolved);
                    applySrc(resolved);
                }
            })
            .catch(() => { });
        return;
    }

    applySrc(fallbackArtworkUrl || '');
}

function applyMiniPlayerState(state, fromCache = false) {
    if (!miniPlayerEl) return;

    const activeSongId = typeof state?.currentSongId === 'string' ? state.currentSongId : '';
    const hasActiveSong = Boolean((state?.connected || fromCache) && activeSongId);

    if (!hasActiveSong) {
        miniPlayerState = null;
        lastMiniSongId = '';
        miniPlayerEl.hidden = true;
        document.body.classList.remove('has-mini-player');
        setMiniExpanded(false);
        stopMiniProgressPolling();
        if (!fromCache) {
            try {
                sessionStorage.removeItem(LAST_PLAYBACK_STATE_KEY);
            } catch (ignored) {
            }
        }
        return;
    }

    miniPlayerState = state;
    miniPlayerEl.hidden = false;
    document.body.classList.add('has-mini-player');
    perfMark('miniPlayerVisible');

    if (!fromCache) {
        writeSessionJson(LAST_PLAYBACK_STATE_KEY, {
            connected: true,
            currentSongId: activeSongId,
            title: state.title || '',
            artist: state.artist || '',
            artworkUrl: state.artworkUrl || '',
            isPlaying: Boolean(state.isPlaying),
            position: Number.isFinite(state.position) ? state.position : 0,
            duration: Number.isFinite(state.duration) ? state.duration : 0
        });
    }

    const title = state.title || 'Unknown';
    const artist = state.artist || 'Unknown';
    if (miniTitleCompactEl) miniTitleCompactEl.textContent = title;
    if (miniArtistCompactEl) miniArtistCompactEl.textContent = artist;
    if (miniTitleExpandedEl) miniTitleExpandedEl.textContent = title;
    if (miniArtistExpandedEl) miniArtistExpandedEl.textContent = artist;

    if (activeSongId !== lastMiniSongId) {
        lastMiniSongId = activeSongId;
        updateMiniCover(activeSongId, state.artworkUrl);
    }

    syncMiniPlayIcons(Boolean(state.isPlaying));

    const durationMs = Number.isFinite(state.duration) && state.duration > 0 ? state.duration : 0;
    const positionMs = Number.isFinite(state.position) && state.position > 0 ? Math.min(state.position, durationMs || state.position) : 0;
    const percent = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

    if (miniCompactProgressFillEl) {
        miniCompactProgressFillEl.style.width = `${percent}%`;
    }

    if (!isMiniSeeking) {
        if (miniSeekSlider) {
            miniSeekSlider.disabled = durationMs <= 0;
            miniSeekSlider.value = durationMs > 0 ? String(Math.round((positionMs / durationMs) * 1000)) : '0';
        }
        if (miniCurrentTimeEl) miniCurrentTimeEl.textContent = formatMiniTime(positionMs / 1000);
        if (miniDurationEl) miniDurationEl.textContent = formatMiniTime(durationMs / 1000);
    }

    if (state.isPlaying && document.visibilityState === 'visible') {
        startMiniProgressPolling();
    } else {
        stopMiniProgressPolling();
    }
}

function bindMiniPlayerInteractions() {
    if (!miniPlayerEl) return;

    if (miniCompactEl) {
        miniCompactEl.addEventListener('click', (event) => {
            if (event.target.closest('#mini-play-pause-compact')) return;
            setMiniExpanded(true);
        });
    }

    if (miniCollapseBtn) {
        miniCollapseBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            setMiniExpanded(false);
        });
    }

    if (miniSongLinkBtn) {
        miniSongLinkBtn.addEventListener('click', () => {
            const activeId = miniPlayerState?.currentSongId;
            if (!activeId) return;
            const targetUrl = `/lirik.html?song=${encodeURIComponent(activeId)}`;
            if (window.DaxieeRouter && typeof window.DaxieeRouter.navigate === 'function') {
                window.DaxieeRouter.navigate(targetUrl);
            } else {
                window.location.href = targetUrl;
            }
        });
    }

    const handleTogglePlay = async (event) => {
        event.stopPropagation();
        const webEngine = window.DaxieeAudioEngine;
        if (webEngine) {
            applyMiniPlayerState(await webEngine.togglePlay());
            return;
        }
        const nativePlayer = window.DaxieeNativePlayer;
        if (!nativePlayer?.isAndroid || !miniPlayerState?.currentSongId) return;
        try {
            const nextState = miniPlayerState.isPlaying
                ? await nativePlayer.pause()
                : await nativePlayer.resume();
            applyMiniPlayerState(nextState);
        } catch (error) {
            console.warn('Gagal toggle playback dari mini player:', error);
        }
    };

    if (miniPlayPauseCompactBtn) miniPlayPauseCompactBtn.addEventListener('click', handleTogglePlay);
    if (miniPlayPauseExpandedBtn) miniPlayPauseExpandedBtn.addEventListener('click', handleTogglePlay);

    if (miniPrevBtn) {
        miniPrevBtn.addEventListener('click', async () => {
            const webEngine = window.DaxieeAudioEngine;
            if (webEngine) {
                applyMiniPlayerState(await webEngine.previous());
                return;
            }
            const nativePlayer = window.DaxieeNativePlayer;
            if (!nativePlayer?.isAndroid) return;
            try {
                applyMiniPlayerState(await nativePlayer.previous());
            } catch (error) {
                console.warn('Gagal pindah ke lagu sebelumnya:', error);
            }
        });
    }

    if (miniNextBtn) {
        miniNextBtn.addEventListener('click', async () => {
            const webEngine = window.DaxieeAudioEngine;
            if (webEngine) {
                applyMiniPlayerState(await webEngine.next());
                return;
            }
            const nativePlayer = window.DaxieeNativePlayer;
            if (!nativePlayer?.isAndroid) return;
            try {
                applyMiniPlayerState(await nativePlayer.next());
            } catch (error) {
                console.warn('Gagal pindah ke lagu selanjutnya:', error);
            }
        });
    }

    if (miniSeekSlider) {
        const startSeek = () => {
            isMiniSeeking = true;
        };
        const previewSeek = () => {
            isMiniSeeking = true;
            const durationMs = miniPlayerState?.duration > 0 ? miniPlayerState.duration : 0;
            if (durationMs > 0 && miniCurrentTimeEl) {
                const targetSec = (Number(miniSeekSlider.value) / 1000) * (durationMs / 1000);
                miniCurrentTimeEl.textContent = formatMiniTime(targetSec);
            }
        };
        const commitSeek = async () => {
            if (!isMiniSeeking) return;
            const webEngine = window.DaxieeAudioEngine;
            const nativePlayer = window.DaxieeNativePlayer;
            const durationMs = miniPlayerState?.duration > 0 ? miniPlayerState.duration : 0;
            try {
                if (webEngine && durationMs > 0) {
                    const targetSec = (Number(miniSeekSlider.value) / 1000) * (durationMs / 1000);
                    const fresh = webEngine.seekTo(targetSec);
                    isMiniSeeking = false;
                    applyMiniPlayerState(fresh);
                    return;
                }
                if (nativePlayer?.isAndroid && durationMs > 0) {
                    const targetSec = (Number(miniSeekSlider.value) / 1000) * (durationMs / 1000);
                    await nativePlayer.seekTo(targetSec);
                    const fresh = await nativePlayer.getPlaybackState();
                    isMiniSeeking = false;
                    applyMiniPlayerState(fresh);
                    return;
                }
            } catch (error) {
                console.warn('Gagal seek dari mini player:', error);
            }
            isMiniSeeking = false;
        };

        miniSeekSlider.addEventListener('pointerdown', startSeek);
        miniSeekSlider.addEventListener('touchstart', startSeek, { passive: true });
        miniSeekSlider.addEventListener('input', previewSeek);
        miniSeekSlider.addEventListener('change', commitSeek);
        miniSeekSlider.addEventListener('pointerup', commitSeek);
        miniSeekSlider.addEventListener('pointercancel', commitSeek);
    }
}

async function initOrRefreshMiniPlayer() {
    const webEngine = window.DaxieeAudioEngine;
    if (webEngine) {
        if (!unsubscribeMiniState) {
            unsubscribeMiniState = webEngine.subscribe((state) => {
                applyMiniPlayerState(state);
            });
        }
        applyMiniPlayerState(webEngine.getState());
        return;
    }

    const nativePlayer = window.DaxieeNativePlayer;
    if (!nativePlayer?.isAndroid) return;

    try {
        await nativePlayer.connect();
        perfMark('nativePlayerConnectionCompleted');
        if (!unsubscribeMiniState) {
            unsubscribeMiniState = nativePlayer.addStateListener(applyMiniPlayerState);
        }
        const state = await nativePlayer.getPlaybackState();
        applyMiniPlayerState(state);
    } catch (error) {
        console.warn('Gagal sinkronisasi mini player Beranda:', error);
    }
}

function cleanupMiniPlayerLifecycle() {
    stopMiniProgressPolling();
    if (typeof unsubscribeMiniState === 'function') {
        unsubscribeMiniState();
        unsubscribeMiniState = null;
    }
}

bindMiniPlayerInteractions();
if (window.DaxieeAudioEngine) {
    initOrRefreshMiniPlayer();
} else {
    const cachedPlaybackState = readSessionJson(LAST_PLAYBACK_STATE_KEY, null);
    if (cachedPlaybackState?.currentSongId) {
        applyMiniPlayerState(cachedPlaybackState, true);
    }
}

const onOnline = () => {
    syncBerandaConnectivity();
};
const onOffline = () => {
    syncBerandaConnectivity();
};
const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
        initOrRefreshMiniPlayer();
    } else {
        stopMiniProgressPolling();
    }
};
const onPageShow = event => {
    registerProgressListener();
    if (event.persisted) {
        syncBerandaConnectivity();
        initOrRefreshMiniPlayer();
        refreshAllOfflineStatuses();
    }
};
const onPageHide = () => {
    cleanupProgressListener();
    cleanupMiniPlayerLifecycle();
    if (coverObserver) {
        coverObserver.disconnect();
    }
};
const onBeforeUnload = () => {
    cleanupProgressListener();
    cleanupMiniPlayerLifecycle();
};

window.addEventListener('online', onOnline);
window.addEventListener('offline', onOffline);
document.addEventListener('visibilitychange', onVisibilityChange);
window.addEventListener('pageshow', onPageShow);
window.addEventListener('pagehide', onPageHide);
window.addEventListener('beforeunload', onBeforeUnload);

const cleanupView = () => {
    cleanupProgressListener();
    cleanupMiniPlayerLifecycle();
    if (coverObserver) {
        coverObserver.disconnect();
        coverObserver = null;
    }
    if (offlineCachePersistTimer !== null) {
        clearTimeout(offlineCachePersistTimer);
        offlineCachePersistTimer = null;
    }
    if (coverPersistTimer !== null) {
        clearTimeout(coverPersistTimer);
        coverPersistTimer = null;
    }
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('beforeunload', onBeforeUnload);
};

if (window.DaxieeRouter && typeof window.DaxieeRouter.setPageCleanup === 'function') {
    window.DaxieeRouter.setPageCleanup(cleanupView);
}

async function runBerandaStartup() {
    perfMark('DOMContentLoaded');
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid) {
        return;
    }

    registerProgressListener();
    // Jalankan secara paralel agar mini player & verifikasi offline tidak tertahan koneksi jaringan
    initOrRefreshMiniPlayer();
    refreshAllOfflineStatuses();
    syncBerandaConnectivity();

    try {
        const cachedCatalog = await contentSync.getCatalog();
        if (Array.isArray(cachedCatalog?.songs) && cachedCatalog.songs.length > 0) {
            latestCatalogSongs = cachedCatalog.songs;
            writeSessionJson(CATALOG_CACHE_KEY, cachedCatalog.songs);
            if (miniPlayerState?.currentSongId) {
                updateMiniCover(miniPlayerState.currentSongId, miniPlayerState.artworkUrl);
            }
            const nextSignature = getCatalogSignature(cachedCatalog.songs);
            if (nextSignature !== currentSignature) {
                currentSignature = nextSignature;
                renderSongGrid(cachedCatalog.songs);
            }
        }

        const lastSyncAt = Number(sessionStorage.getItem(LAST_SYNC_AT_KEY) || 0);
        const shouldSyncNow = (Date.now() - lastSyncAt) >= CATALOG_SYNC_COOLDOWN_MS || latestCatalogSongs.length === 0;
        if (!shouldSyncNow) {
            return;
        }

        const syncedCatalog = await contentSync.syncCatalog();
        if (syncedCatalog?.synced && Array.isArray(syncedCatalog.songs) && syncedCatalog.songs.length > 0) {
            try {
                sessionStorage.setItem(LAST_SYNC_AT_KEY, String(Date.now()));
            } catch (ignored) {
            }
            latestCatalogSongs = syncedCatalog.songs;
            writeSessionJson(CATALOG_CACHE_KEY, syncedCatalog.songs);
            if (miniPlayerState?.currentSongId) {
                updateMiniCover(miniPlayerState.currentSongId, miniPlayerState.artworkUrl);
            }
            const nextSignature = getCatalogSignature(syncedCatalog.songs);
            if (nextSignature !== currentSignature) {
                currentSignature = nextSignature;
                renderSongGrid(syncedCatalog.songs);
                refreshAllOfflineStatuses();
            }
        }
    } catch (error) {
        console.warn('Sinkronisasi katalog Beranda gagal, memakai katalog lokal:', error);
    }
}

runBerandaStartup();
    }

    window.DaxieePageInit = window.DaxieePageInit || {};
    window.DaxieePageInit.beranda = initBerandaPage;

    if (document.body && document.body.classList.contains('beranda-page')) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initBerandaPage, { once: true });
        } else {
            initBerandaPage();
        }
    }
})();
