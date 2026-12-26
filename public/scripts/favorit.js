(function () {
    'use strict';

    function initFavoritPage() {
        const FAVORITES_STORAGE_KEY = 'daxieeFavorites';

        const listEl = document.getElementById('favorites-list');
        if (!listEl) return;
        const emptyEl = document.getElementById('favorites-empty');
        const actionsEl = document.getElementById('favorites-actions');
        const countEl = document.getElementById('favorites-count');
        const noticeEl = document.getElementById('favorites-notice');
        const playAllBtn = document.getElementById('favorites-play-all-btn');
        const shuffleBtn = document.getElementById('favorites-shuffle-btn');

let catalogSongs = getFallbackCatalog();
let noticeTimer = null;

function getFallbackCatalog() {
    return typeof SONGS !== 'undefined' && Array.isArray(SONGS) ? SONGS : [];
}

function readFavoriteIds() {
    try {
        const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string' && id.trim() !== '') : [];
    } catch (ignored) {
        return [];
    }
}

function writeFavoriteIds(ids) {
    try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
    } catch (ignored) {
    }
}

function getFavoriteSongs() {
    const favIds = readFavoriteIds();
    const byId = new Map();
    catalogSongs.forEach(song => {
        if (song && song.ready === true && song.id && song.audio) {
            byId.set(song.id, song);
        }
    });

    const result = [];
    const seen = new Set();
    favIds.forEach(id => {
        if (seen.has(id)) return;
        const matched = byId.get(id);
        if (matched) {
            seen.add(id);
            result.push(matched);
        }
    });
    return result;
}

function showNotice(message) {
    if (!noticeEl || !message) return;
    noticeEl.textContent = message;
    noticeEl.hidden = false;
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
        if (noticeEl) noticeEl.hidden = true;
    }, 3500);
}

function normalizeRepeatMode(mode) {
    return mode === 'all' || mode === 'one' || mode === 'off' ? mode : 'off';
}

function removeFavorite(songId) {
    const nextIds = readFavoriteIds().filter(id => id !== songId);
    writeFavoriteIds(nextIds);
    renderFavorites();
}

async function checkIsOnline() {
    const nativePlayer = window.DaxieeNativePlayer;
    if (nativePlayer?.isAndroid && typeof nativePlayer.isOnline === 'function') {
        try {
            const res = await nativePlayer.isOnline();
            return Boolean(res?.isOnline);
        } catch (ignored) {
        }
    }
    return typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
}

async function buildPlayableFavorites(favSongs) {
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid) {
        return { playable: favSongs, online: true };
    }

    const online = await checkIsOnline();
    let offlineMap = null;
    try {
        const bulk = await contentSync.getOfflineStatus();
        if (bulk?.songs && typeof bulk.songs === 'object') {
            offlineMap = bulk.songs;
        }
    } catch (ignored) {
    }

    const enriched = favSongs.map(song => {
        const entry = offlineMap ? offlineMap[song.id] : null;
        if (entry?.status === 'downloaded' && entry.audioFileUri) {
            return { ...song, localAudioUri: entry.audioFileUri, isOfflineReady: true };
        }
        return { ...song, isOfflineReady: false };
    });

    const playable = online
        ? enriched
        : enriched.filter(song => Boolean(song.isOfflineReady && song.localAudioUri));

    return { playable, online };
}

async function startFavoritesPlayback(targetSongId, forceShuffle) {
    const favSongs = getFavoriteSongs();
    if (favSongs.length === 0) return;

    const nativePlayer = window.DaxieeNativePlayer;
    const isAndroid = Boolean(nativePlayer?.isAndroid);
    const repeatMode = normalizeRepeatMode(localStorage.getItem('repeatMode'));
    const shuffleMode = typeof forceShuffle === 'boolean'
        ? forceShuffle
        : localStorage.getItem('shuffleMode') === 'true';

    if (typeof forceShuffle === 'boolean') {
        localStorage.setItem('shuffleMode', String(forceShuffle));
    }

    if (!isAndroid) {
        const chosen = targetSongId
            || (shuffleMode ? favSongs[Math.floor(Math.random() * favSongs.length)].id : favSongs[0].id);
        const targetUrl = `/lirik.html?song=${encodeURIComponent(chosen)}&autoplay=1&queue=favorites`;
        if (window.DaxieeAudioEngine) {
            window.DaxieeAudioEngine.setShuffle(shuffleMode);
            window.DaxieeAudioEngine.setRepeat(repeatMode);
            // Trigger inside click gesture; if same song is already active, preserves playback position
            window.DaxieeAudioEngine.playSong(chosen, {
                autoplay: true,
                queue: favSongs,
                queueType: 'favorites'
            });
            if (window.DaxieeRouter && typeof window.DaxieeRouter.navigate === 'function') {
                window.DaxieeRouter.navigate(`/lirik.html?song=${encodeURIComponent(chosen)}&queue=favorites`);
                return;
            }
        }
        window.location.href = targetUrl;
        return;
    }

    try {
        const { playable, online } = await buildPlayableFavorites(favSongs);
        if (playable.length === 0) {
            showNotice(online
                ? 'Tidak ada lagu favorit yang dapat diputar.'
                : 'Perangkat sedang offline dan belum ada lagu favorit yang diunduh.');
            return;
        }

        let startSongId = targetSongId;
        if (startSongId && !playable.some(song => song.id === startSongId)) {
            showNotice('Lagu ini belum diunduh untuk diputar offline.');
            return;
        }

        if (!startSongId) {
            startSongId = shuffleMode
                ? playable[Math.floor(Math.random() * playable.length)].id
                : playable[0].id;
        }

        await nativePlayer.connect();
        await nativePlayer.setQueue({
            songs: playable,
            startSongId,
            autoplay: true,
            repeatMode,
            shuffleMode
        });

        window.location.href = `/lirik.html?song=${encodeURIComponent(startSongId)}&queue=favorites`;
    } catch (error) {
        showNotice(error?.message || 'Gagal memutar daftar lagu favorit.');
    }
}

function renderFavorites() {
    if (!listEl || !emptyEl || !actionsEl || !countEl) return;

    const favSongs = getFavoriteSongs();
    countEl.textContent = `${favSongs.length} lagu`;

    if (favSongs.length === 0) {
        listEl.replaceChildren();
        actionsEl.hidden = true;
        emptyEl.hidden = false;
        return;
    }

    actionsEl.hidden = false;
    emptyEl.hidden = true;

    const fragment = document.createDocumentFragment();
    const contentSync = window.DaxieeContentSync;

    favSongs.forEach(song => {
        const card = document.createElement('div');
        card.className = 'favorite-song-card';
        card.dataset.songId = song.id;

        const mainBtn = document.createElement('button');
        mainBtn.type = 'button';
        mainBtn.className = 'favorite-song-main';
        mainBtn.addEventListener('click', () => {
            startFavoritesPlayback(song.id, undefined);
        });

        const cover = document.createElement('img');
        cover.className = 'favorite-song-cover';
        cover.src = song.cover || '';
        cover.alt = song.title || '';
        cover.loading = 'lazy';
        cover.decoding = 'async';

        if (contentSync?.isAndroid && contentSync?.resolveCoverUrl) {
            contentSync.resolveCoverUrl(song)
                .then(resolvedUrl => {
                    if (resolvedUrl && cover.isConnected && cover.src !== resolvedUrl) {
                        cover.src = resolvedUrl;
                    }
                })
                .catch(() => {});
        }

        const meta = document.createElement('div');
        meta.className = 'favorite-song-meta';

        const title = document.createElement('p');
        title.className = 'favorite-song-title';
        title.textContent = song.title || 'Unknown';

        const artist = document.createElement('p');
        artist.className = 'favorite-song-artist';
        artist.textContent = song.artist || 'Unknown';

        meta.append(title, artist);
        mainBtn.append(cover, meta);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'favorite-remove-btn';
        removeBtn.setAttribute('aria-label', `Hapus ${song.title || 'lagu'} dari favorit`);
        removeBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12,21.35L10.55,20.03C5.4,15.36 2,12.27 2,8.5C2,5.41 4.42,3 7.5,3C9.24,3 10.91,3.81 12,5.08C13.09,3.81 14.76,3 16.5,3C19.58,3 22,5.41 22,8.5C22,12.27 18.6,15.36 13.45,20.03L12,21.35Z" /></svg>';
        removeBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            removeFavorite(song.id);
        });

        card.append(mainBtn, removeBtn);
        fragment.appendChild(card);
    });

    listEl.replaceChildren(fragment);
}

if (playAllBtn) {
    playAllBtn.addEventListener('click', () => {
        startFavoritesPlayback(null, false);
    });
}

if (shuffleBtn) {
    shuffleBtn.addEventListener('click', () => {
        startFavoritesPlayback(null, true);
    });
}

const onStorage = (event) => {
    if (event.key === FAVORITES_STORAGE_KEY) {
        renderFavorites();
    }
};

const onPageShowFav = (event) => {
    renderFavorites();
    if (event.persisted) {
        initOrRefreshMiniPlayer();
    }
};

window.addEventListener('storage', onStorage);
window.addEventListener('pageshow', onPageShowFav);

renderFavorites();

// =========================================
// DYNAMIC ISLAND MINI PLAYER (FAVORIT)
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
            .catch(() => {});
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
    const matched = Array.isArray(catalogSongs)
        ? catalogSongs.find(s => s && s.id === songId)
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
        if (matched.cover) applySrc(matched.cover);
        contentSync.resolveCoverUrl(matched)
            .then(resolved => {
                if (resolved) applySrc(resolved);
            })
            .catch(() => {});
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
                sessionStorage.removeItem('daxieeLastPlaybackState');
            } catch (ignored) {
            }
        }
        return;
    }

    miniPlayerState = state;
    miniPlayerEl.hidden = false;
    document.body.classList.add('has-mini-player');

    if (!fromCache) {
        try {
            sessionStorage.setItem('daxieeLastPlaybackState', JSON.stringify({
                connected: true,
                currentSongId: activeSongId,
                title: state.title || '',
                artist: state.artist || '',
                artworkUrl: state.artworkUrl || '',
                isPlaying: Boolean(state.isPlaying),
                position: Number.isFinite(state.position) ? state.position : 0,
                duration: Number.isFinite(state.duration) ? state.duration : 0
            }));
        } catch (ignored) {
        }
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
        if (!unsubscribeMiniState) {
            unsubscribeMiniState = nativePlayer.addStateListener(applyMiniPlayerState);
        }
        const state = await nativePlayer.getPlaybackState();
        applyMiniPlayerState(state);
    } catch (error) {
        console.warn('Gagal sinkronisasi mini player Favorit:', error);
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
    try {
        const rawPlayback = sessionStorage.getItem('daxieeLastPlaybackState');
        const cachedPlayback = rawPlayback ? JSON.parse(rawPlayback) : null;
        if (cachedPlayback?.currentSongId) {
            applyMiniPlayerState(cachedPlayback, true);
        }
    } catch (ignored) {
    }
}

const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
        initOrRefreshMiniPlayer();
    } else {
        stopMiniProgressPolling();
    }
};

const onPageHide = () => {
    cleanupMiniPlayerLifecycle();
};

document.addEventListener('visibilitychange', onVisibilityChange);
window.addEventListener('pagehide', onPageHide);
window.addEventListener('beforeunload', onPageHide);

const cleanupView = () => {
    cleanupMiniPlayerLifecycle();
    if (noticeTimer) {
        clearTimeout(noticeTimer);
        noticeTimer = null;
    }
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pageshow', onPageShowFav);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('beforeunload', onPageHide);
};

if (window.DaxieeRouter && typeof window.DaxieeRouter.setPageCleanup === 'function') {
    window.DaxieeRouter.setPageCleanup(cleanupView);
}

async function runFavoritStartup() {
    const contentSync = window.DaxieeContentSync;
    if (!contentSync?.isAndroid) {
        return;
    }

    initOrRefreshMiniPlayer();

    try {
        const cached = await contentSync.getCatalog();
        if (Array.isArray(cached?.songs) && cached.songs.length > 0) {
            catalogSongs = cached.songs;
            renderFavorites();
            if (miniPlayerState?.currentSongId) {
                updateMiniCover(miniPlayerState.currentSongId, miniPlayerState.artworkUrl);
            }
        }
    } catch (ignored) {
    }
}

runFavoritStartup();
    }

    window.DaxieePageInit = window.DaxieePageInit || {};
    window.DaxieePageInit.favorit = initFavoritPage;

    if (document.body && document.body.classList.contains('favorites-page')) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initFavoritPage, { once: true });
        } else {
            initFavoritPage();
        }
    }
})();
