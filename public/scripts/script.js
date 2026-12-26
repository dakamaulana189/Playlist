(function () {
    'use strict';

    async function initPlayerPage() {
        const audioElement = document.getElementById('audio-player');

        const isNativeAndroid = Boolean(window.DaxieeNativePlayer?.isAndroid);
        const nativePlayer = isNativeAndroid ? window.DaxieeNativePlayer : null;
        const webEngine = !isNativeAndroid && window.DaxieeAudioEngine ? window.DaxieeAudioEngine : null;
        const VERCEL_BASE_URL = 'https://playlist-tau-two.vercel.app';

    function resolveAssetUrl(path) {
        if (!path) return '';

        if (/^https?:\/\//i.test(path)) {
            return path;
        }

        if (isNativeAndroid) {
            return new URL(path, VERCEL_BASE_URL).href;
        }

        return path;
    }

    function clampVolume(value, fallback = 1) {
        if (value === null || value === undefined || value === '') {
            return fallback;
        }

        const num = Number(value);
        if (!Number.isFinite(num)) {
            return fallback;
        }

        return Math.max(0, Math.min(1, num));
    }

    function normalizeRepeatMode(mode) {
        return mode === 'all' || mode === 'one' || mode === 'off' ? mode : 'off';
    }

    function formatTime(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) {
            return '0:00';
        }

        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }

    const playPauseBtn = document.getElementById('play-pause-btn');
    const playIcon = document.getElementById('play-icon');
    const pauseIcon = document.getElementById('pause-icon');
    const progressBar = document.getElementById('progress-bar');
    const progressContainer = document.getElementById('progress-container');
    const currentTimeEl = document.getElementById('current-time');
    const durationEl = document.getElementById('duration');
    const lyricsContainer = document.getElementById('lyrics-container');
    const lyricsPlayIcon = document.querySelector('.lyrics-play-icon');
    const lyricsPauseIcon = document.querySelector('.lyrics-pause-icon');
    const lyricsProgressContainer = document.getElementById('lyrics-progress-container');
    const lyricsProgressBar = document.getElementById('lyrics-progress-bar');
    const lyricsCurrentTime = document.getElementById('lyrics-current-time');
    const lyricsDuration = document.getElementById('lyrics-duration');
    const lyricsVolumeSlider = document.querySelector('.lyrics-volume-slider');
    const albumCoverEl = document.getElementById('album-cover');
    const playerBgArtworkEl = document.getElementById('player-bg-artwork');
    const queueMiniCoverEl = document.getElementById('queue-mini-cover');
    const queueStatusTextEl = document.getElementById('queue-status-text');
    const favoriteBtn = document.getElementById('favorite-btn');
    const songTitleEl = document.querySelector('.song-title');
    const artistNameEl = document.querySelector('.artist-name');

    if (playerBgArtworkEl) {
        playerBgArtworkEl.addEventListener('error', () => {
            playerBgArtworkEl.classList.add('is-hidden');
        });
        playerBgArtworkEl.addEventListener('load', () => {
            playerBgArtworkEl.classList.remove('is-hidden');
        });
    }

    const catalogSongs = typeof SONGS !== 'undefined' && Array.isArray(SONGS) ? SONGS : [];
    let allReadySongs = catalogSongs.filter(s => s && s.ready === true && s.id && s.audio);
    let readySongs = [...allReadySongs];
    let isDeviceOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

    if (readySongs.length === 0) {
        if (songTitleEl) songTitleEl.textContent = 'Playlist kosong';
        if (artistNameEl) artistNameEl.textContent = 'Belum ada lagu yang tersedia';
        if (durationEl) durationEl.textContent = '0:00';
        if (lyricsDuration) lyricsDuration.textContent = '0:00';
        if (lyricsContainer) {
            lyricsContainer.innerHTML = '<div class="lyric-line active">Belum ada lagu yang tersedia.</div>';
        }
        return;
    }

    const initialVolume = clampVolume(localStorage.getItem('playerVolume'), 1);

    let nativePlaybackState = {
        connected: false,
        isPlaying: false,
        playbackState: 1,
        playWhenReady: false,
        position: 0,
        duration: 0,
        volume: initialVolume,
        currentSongId: '',
        currentIndex: -1,
        repeatMode: 'off',
        shuffleMode: false
    };

    const nativeEventListeners = new Map();

    function emitNativeEvent(type) {
        const callbacks = nativeEventListeners.get(type) || [];

        callbacks.forEach(callback => {
            try {
                callback();
            } catch (error) {
                console.error(error);
            }
        });
    }

    const webEventListeners = new Map();
    let unsubscribeWebEngine = null;

    function emitWebEvent(type) {
        const callbacks = webEventListeners.get(type) || [];
        callbacks.forEach(callback => {
            try {
                callback();
            } catch (error) {
                console.error(error);
            }
        });
    }

    const audio = isNativeAndroid
        ? {
            get paused() {
                return !nativePlaybackState.isPlaying;
            },

            get currentTime() {
                return nativePlaybackState.position / 1000;
            },

            set currentTime(seconds) {
                const safeSeconds = Number.isFinite(Number(seconds)) ? Math.max(0, Number(seconds)) : 0;
                nativePlaybackState.position = Math.floor(safeSeconds * 1000);
                nativePlayer.seekTo(safeSeconds).catch(console.error);
            },

            get duration() {
                return nativePlaybackState.duration / 1000;
            },

            get volume() {
                return nativePlaybackState.volume;
            },

            set volume(value) {
                const safeVolume = clampVolume(value, nativePlaybackState.volume);
                nativePlaybackState.volume = safeVolume;

                if (nativePlaybackState.connected) {
                    nativePlayer.setVolume(safeVolume).catch(console.error);
                }
            },

            play() {
                if (!isDeviceOnline && !readySongs.some(s => s.id === currentSong?.id)) {
                    return Promise.resolve();
                }
                return nativePlayer.resume();
            },

            pause() {
                return nativePlayer.pause();
            },

            addEventListener(type, callback) {
                if (!nativeEventListeners.has(type)) {
                    nativeEventListeners.set(type, []);
                }

                nativeEventListeners.get(type).push(callback);
            }
        }
        : webEngine
            ? {
                get paused() {
                    return webEngine.getState().paused;
                },

                get currentTime() {
                    return webEngine.getState().currentTime;
                },

                set currentTime(seconds) {
                    webEngine.seekTo(seconds);
                },

                get duration() {
                    return webEngine.getState().durationSeconds;
                },

                get volume() {
                    return webEngine.getState().volume;
                },

                set volume(value) {
                    webEngine.setVolume(value);
                },

                play() {
                    return webEngine.play();
                },

                pause() {
                    webEngine.pause();
                    return Promise.resolve();
                },

                addEventListener(type, callback) {
                    if (!webEventListeners.has(type)) {
                        webEventListeners.set(type, []);
                    }
                    webEventListeners.get(type).push(callback);
                }
            }
            : audioElement;

    function syncPlayPauseIcons() {
        const isPlaying = !audio.paused;

        if (playIcon) playIcon.style.display = isPlaying ? 'none' : 'block';
        if (pauseIcon) pauseIcon.style.display = isPlaying ? 'block' : 'none';

        if (lyricsPlayIcon && lyricsPauseIcon) {
            lyricsPlayIcon.style.display = isPlaying ? 'none' : 'block';
            lyricsPauseIcon.style.display = isPlaying ? 'block' : 'none';
        }
    }

    audio.addEventListener('play', syncPlayPauseIcons);
    audio.addEventListener('pause', syncPlayPauseIcons);
    audio.addEventListener('ended', syncPlayPauseIcons);

    let lyricsData = [];
    let activeLineIndex = -1;
    let songChangeToken = 0;

    let shuffleMode = localStorage.getItem('shuffleMode') === 'true';
    let repeatMode = normalizeRepeatMode(localStorage.getItem('repeatMode'));
    localStorage.setItem('repeatMode', repeatMode);
    let isShuffleTogglePending = false;
    let isRepeatTogglePending = false;

    // Ambil lagu yang dipilih dari URL, fallback ke lagu pertama yang ready
    const params = new URLSearchParams(window.location.search);
    const requestedSongId = params.get('song');
    const isFavoritesQueue = params.get('queue') === 'favorites';
    let localMatchedSong = requestedSongId
        ? readySongs.find(s => s.id === requestedSongId)
        : readySongs[0];
    const isPendingRemoteCatalogLookup = Boolean(
        isNativeAndroid && requestedSongId && !localMatchedSong
    );
    let currentSong = localMatchedSong || readySongs[0];

    function loadFavoriteIds() {
        try {
            const raw = localStorage.getItem('daxieeFavorites');
            const parsed = raw ? JSON.parse(raw) : [];
            return new Set(Array.isArray(parsed) ? parsed : []);
        } catch (ignored) {
            return new Set();
        }
    }

    const favoriteIds = loadFavoriteIds();

    if (isFavoritesQueue && favoriteIds.size > 0) {
        const favOnly = allReadySongs.filter(s => favoriteIds.has(s.id));
        if (favOnly.length > 0) {
            allReadySongs = favOnly;
            readySongs = [...allReadySongs];
            localMatchedSong = requestedSongId
                ? readySongs.find(s => s.id === requestedSongId)
                : readySongs[0];
            currentSong = localMatchedSong || readySongs[0];
        }
    }

    function reloadFavoriteIdsFromStorage() {
        const latest = loadFavoriteIds();
        favoriteIds.clear();
        latest.forEach(id => favoriteIds.add(id));
        syncFavoriteUI(currentSong?.id);
    }

    const onStoragePlayer = (event) => {
        if (event.key === 'daxieeFavorites') {
            reloadFavoriteIdsFromStorage();
        }
    };

    const onPageShowPlayer = () => {
        reloadFavoriteIdsFromStorage();
    };

    window.addEventListener('storage', onStoragePlayer);
    window.addEventListener('pageshow', onPageShowPlayer);

    function syncFavoriteUI(songId) {
        if (!favoriteBtn) return;
        const isFav = Boolean(songId && favoriteIds.has(songId));
        favoriteBtn.classList.toggle('is-favorite', isFav);
        favoriteBtn.setAttribute('aria-pressed', String(isFav));
        const outline = favoriteBtn.querySelector('.heart-outline');
        const filled = favoriteBtn.querySelector('.heart-filled');
        if (outline) outline.style.display = isFav ? 'none' : 'block';
        if (filled) filled.style.display = isFav ? 'block' : 'none';
    }

    if (favoriteBtn) {
        favoriteBtn.addEventListener('click', () => {
            if (!currentSong?.id) return;
            if (favoriteIds.has(currentSong.id)) {
                favoriteIds.delete(currentSong.id);
            } else {
                favoriteIds.add(currentSong.id);
            }
            try {
                localStorage.setItem('daxieeFavorites', JSON.stringify([...favoriteIds]));
            } catch (ignored) {
            }
            syncFavoriteUI(currentSong.id);
        });
    }

    let queueCoverRequestSeq = 0;

    function updateQueueStatusUI(song) {
        if (!song) return;
        const idx = readySongs.findIndex(s => s && s.id === song.id);
        let nextSong = null;

        if (readySongs.length > 1 && idx >= 0) {
            if (idx + 1 < readySongs.length) {
                nextSong = readySongs[idx + 1];
            } else if (repeatMode === 'all') {
                nextSong = readySongs[0];
            }
        }

        const displaySong = nextSong || song;
        if (queueStatusTextEl) {
            if (repeatMode === 'one') {
                queueStatusTextEl.textContent = song.title || 'Ulangi lagu ini';
            } else if (shuffleMode && readySongs.length > 1) {
                queueStatusTextEl.textContent = 'Urutan acak aktif';
            } else if (nextSong) {
                queueStatusTextEl.textContent = nextSong.title || `${idx + 2} / ${readySongs.length}`;
            } else if (readySongs.length > 0) {
                queueStatusTextEl.textContent = 'Akhir antrean';
            } else {
                queueStatusTextEl.textContent = '-';
            }
        }

        if (queueMiniCoverEl) {
            const reqSeq = ++queueCoverRequestSeq;
            const initialUrl = resolveAssetUrl(displaySong.cover);
            if (initialUrl) {
                queueMiniCoverEl.src = initialUrl;
            } else {
                queueMiniCoverEl.removeAttribute('src');
            }
            queueMiniCoverEl.alt = displaySong.title || '';

            if (isNativeAndroid && window.DaxieeContentSync?.resolveCoverUrl) {
                window.DaxieeContentSync.resolveCoverUrl(displaySong)
                    .then(resolvedUrl => {
                        if (resolvedUrl && reqSeq === queueCoverRequestSeq && queueMiniCoverEl) {
                            queueMiniCoverEl.src = resolvedUrl;
                        }
                    })
                    .catch(() => { });
            }
        }
    }

    function applyCoverToElements(url, title) {
        if (albumCoverEl) {
            if (url) {
                albumCoverEl.src = url;
            } else {
                albumCoverEl.removeAttribute('src');
            }
            albumCoverEl.alt = title || '';
        }
        if (playerBgArtworkEl) {
            if (url) {
                playerBgArtworkEl.src = url;
            } else {
                playerBgArtworkEl.classList.add('is-hidden');
                playerBgArtworkEl.removeAttribute('src');
            }
        }
    }

    function applySongMetadataToUI(song) {
        if (!song) return;

        const initialUrl = resolveAssetUrl(song.cover);
        applyCoverToElements(initialUrl, song.title || '');

        if (isNativeAndroid && window.DaxieeContentSync?.resolveCoverUrl) {
            const requestedId = song.id;
            window.DaxieeContentSync.resolveCoverUrl(song)
                .then(resolvedUrl => {
                    if (resolvedUrl && currentSong?.id === requestedId) {
                        applyCoverToElements(resolvedUrl, song.title || '');
                    }
                })
                .catch(() => { });
        }

        if (songTitleEl) {
            songTitleEl.textContent = song.title || '';
        }

        if (artistNameEl) {
            artistNameEl.textContent = song.artist || '';
        }

        syncFavoriteUI(song.id);
        updateQueueStatusUI(song);
    }

    function resetProgressDisplay() {
        if (progressBar) progressBar.style.width = '0%';
        if (currentTimeEl) currentTimeEl.textContent = '0:00';
        if (durationEl) durationEl.textContent = '0:00';
        if (lyricsProgressBar) lyricsProgressBar.style.width = '0%';
        if (lyricsCurrentTime) lyricsCurrentTime.textContent = '0:00';
        if (lyricsDuration) lyricsDuration.textContent = '0:00';

        [progressContainer, lyricsProgressContainer].filter(Boolean).forEach(container => {
            container.setAttribute('aria-valuemax', '0');
            container.setAttribute('aria-valuenow', '0');
            container.setAttribute('aria-valuetext', '0:00');
        });
    }

    if (isPendingRemoteCatalogLookup) {
        if (albumCoverEl) {
            albumCoverEl.removeAttribute('src');
            albumCoverEl.alt = '';
        }
        if (songTitleEl) songTitleEl.textContent = 'Memuat lagu...';
        if (artistNameEl) artistNameEl.textContent = '';
        if (lyricsContainer) {
            lyricsContainer.innerHTML = '<div class="lyric-line active">Memuat lirik...</div>';
        }
    } else {
        applySongMetadataToUI(currentSong);
    }
    resetProgressDisplay();

    if (isNativeAndroid) {
        // Audio diputar melalui ExoPlayer di MediaPlaybackService.
        if (audioElement) {
            audioElement.removeAttribute('src');
        }
    } else if (webEngine) {
        // Remove page-local <audio> src; DaxieeAudioEngine owns the single persistent audio element.
        if (audioElement) {
            audioElement.removeAttribute('src');
        }
        const initialEngineState = webEngine.getState();
        if (!requestedSongId && initialEngineState.currentSongId) {
            const matchedActive = readySongs.find(s => s.id === initialEngineState.currentSongId)
                || allReadySongs.find(s => s.id === initialEngineState.currentSongId);
            if (matchedActive) {
                currentSong = matchedActive;
                applySongMetadataToUI(currentSong);
            }
        }
        webEngine.playSong(currentSong.id, {
            autoplay: params.get('autoplay') === '1',
            queue: readySongs,
            queueType: isFavoritesQueue ? 'favorites' : 'all'
        });
    } else {
        audio.src = currentSong.audio;
    }

    // Metadata untuk Windows Media Controls / Dynamic Island (desktop fallback when engine absent)
    function updateDesktopMediaSession(song) {
        if (isNativeAndroid || webEngine || !('mediaSession' in navigator) || !song) return;

        navigator.mediaSession.metadata = new MediaMetadata({
            title: song.title,
            artist: song.artist,
            album: 'Playlist - By Dexy',
            artwork: [
                {
                    src: song.cover,
                    sizes: '512x512',
                    type: 'image/svg+xml'
                }
            ]
        });
    }

    updateDesktopMediaSession(currentSong);

    // 2. Parser format .lrc standar [MM:SS.xx] / [MM:SS.xxx] + multi-timestamp
    function parseLRC(text) {
        if (typeof text !== 'string' || !text.trim()) {
            return [];
        }

        const lines = text.split(/\r?\n/);
        const parsed = [];
        const timeTagGlobal = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

        lines.forEach(rawLine => {
            const matches = Array.from(rawLine.matchAll(timeTagGlobal));
            if (matches.length === 0) {
                return;
            }

            const textContent = rawLine.replace(timeTagGlobal, '').trim();
            if (!textContent) {
                return;
            }

            matches.forEach(match => {
                const minutes = parseInt(match[1], 10);
                const seconds = parseInt(match[2], 10);
                const fractionRaw = match[3] || '0';
                const milliseconds = parseInt(fractionRaw.padEnd(3, '0').slice(0, 3), 10);

                if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || !Number.isFinite(milliseconds)) {
                    return;
                }

                const timeInSeconds = minutes * 60 + seconds + milliseconds / 1000;
                parsed.push({ time: timeInSeconds, text: textContent });
            });
        });

        parsed.sort((a, b) => a.time - b.time);
        return parsed;
    }

    // 1. Load file .lrc terikat ke lagu & token permintaan
    async function loadLyrics(targetSong = currentSong, requestToken = songChangeToken) {
        if (!lyricsContainer) return;

        if (!targetSong?.lrc) {
            if (requestToken === songChangeToken) {
                lyricsData = [];
                activeLineIndex = -1;
                lyricsContainer.innerHTML = '<div class="lyric-line active">Lirik tidak tersedia.</div>';
            }
            return;
        }

        try {
            let lrcText;
            if (isNativeAndroid && window.DaxieeContentSync?.loadLyricsText) {
                lrcText = await window.DaxieeContentSync.loadLyricsText(targetSong);
            } else {
                const response = await window.fetch(resolveAssetUrl(targetSong.lrc));

                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}: Gagal memuat LRC`);
                }

                lrcText = await response.text();
            }

            if (requestToken !== songChangeToken) {
                return;
            }

            lyricsData = parseLRC(lrcText);
            activeLineIndex = -1;
            renderLyrics();
            updateActiveLyricFromTime(audio.currentTime);
        } catch (error) {
            if (requestToken !== songChangeToken) {
                return;
            }

            console.error('Gagal memuat file lirik:', error);
            lyricsData = [];
            activeLineIndex = -1;
            lyricsContainer.innerHTML = '<div class="lyric-line active">Gagal memuat lirik.</div>';
        }
    }

    let nativeSyncTimer = null;
    let isSyncTickInFlight = false;
    let isNativeInitializing = false;
    let unsubscribeNativeState = null;

    function stopNativeUiSync() {
        if (nativeSyncTimer !== null) {
            window.clearTimeout(nativeSyncTimer);
            nativeSyncTimer = null;
        }
    }

    function scheduleNativeUiSync() {
        stopNativeUiSync();

        if (!isNativeAndroid || !nativePlaybackState.isPlaying || document.visibilityState !== 'visible') {
            return;
        }

        nativeSyncTimer = window.setTimeout(async () => {
            nativeSyncTimer = null;

            if (!isNativeAndroid || !nativePlaybackState.isPlaying || document.visibilityState !== 'visible') {
                return;
            }

            if (!isSyncTickInFlight) {
                isSyncTickInFlight = true;
                try {
                    const latestState = await nativePlayer.getPlaybackState();
                    applyNativeState(latestState);
                } catch (error) {
                    console.error('Native playback sync error:', error);
                } finally {
                    isSyncTickInFlight = false;
                }
            }

            scheduleNativeUiSync();
        }, 250);
    }

    function syncActiveSongFromNative(songId) {
        if (!songId || songId === currentSong.id) {
            return;
        }

        const matchedSong = readySongs.find(s => s.id === songId);
        if (!matchedSong) {
            return;
        }

        currentSong = matchedSong;

        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('song', matchedSong.id);
        nextUrl.searchParams.delete('autoplay');
        window.history.replaceState({}, '', nextUrl);

        applySongMetadataToUI(matchedSong);
        activeLineIndex = -1;
        lyricsData = [];
        resetProgressDisplay();

        if (lyricsContainer) {
            lyricsContainer.replaceChildren();
        }

        const token = ++songChangeToken;
        loadLyrics(matchedSong, token);
    }

    function applyNativeState(state) {
        if (!state || typeof state !== 'object') return;

        const wasPlaying = nativePlaybackState.isPlaying;
        const previousDuration = nativePlaybackState.duration;

        if (!isNativeInitializing && state.currentSongId && state.currentSongId !== currentSong.id) {
            syncActiveSongFromNative(state.currentSongId);
        }

        const nextVolume = typeof state.volume === 'number' && Number.isFinite(state.volume)
            ? clampVolume(state.volume, nativePlaybackState.volume)
            : nativePlaybackState.volume;

        nativePlaybackState = {
            ...nativePlaybackState,
            ...state,
            volume: nextVolume
        };

        if (isNativeAndroid && nativePlaybackState.currentSongId) {
            try {
                sessionStorage.setItem('daxieeLastPlaybackState', JSON.stringify({
                    connected: true,
                    currentSongId: nativePlaybackState.currentSongId,
                    title: nativePlaybackState.title || currentSong?.title || '',
                    artist: nativePlaybackState.artist || currentSong?.artist || '',
                    artworkUrl: nativePlaybackState.artworkUrl || currentSong?.cover || '',
                    isPlaying: Boolean(nativePlaybackState.isPlaying),
                    position: Number.isFinite(nativePlaybackState.position) ? nativePlaybackState.position : 0,
                    duration: Number.isFinite(nativePlaybackState.duration) ? nativePlaybackState.duration : 0
                }));
            } catch (ignored) {
            }
        }

        if (!isRepeatTogglePending && state.repeatMode !== undefined) {
            const normalizedRepeat = normalizeRepeatMode(state.repeatMode);
            if (normalizedRepeat !== repeatMode) {
                repeatMode = normalizedRepeat;
                localStorage.setItem('repeatMode', repeatMode);
                updateControlIcons();
            }
        }

        if (!isShuffleTogglePending && typeof state.shuffleMode === 'boolean' && state.shuffleMode !== shuffleMode) {
            shuffleMode = state.shuffleMode;
            localStorage.setItem('shuffleMode', String(shuffleMode));
            updateControlIcons();
        }

        if (wasPlaying !== nativePlaybackState.isPlaying) {
            emitNativeEvent(nativePlaybackState.isPlaying ? 'play' : 'pause');
        }

        if (nativePlaybackState.duration > 0 && previousDuration !== nativePlaybackState.duration) {
            emitNativeEvent('loadedmetadata');
        } else if (nativePlaybackState.duration > 0 && durationEl && durationEl.textContent === '0:00') {
            emitNativeEvent('loadedmetadata');
        }

        syncPlayPauseIcons();

        if (!isSeeking && !isSeekCommitPending) {
            updateProgressUI(audio.currentTime);
            updateActiveLyricFromTime(audio.currentTime);
        }

        if (nativePlaybackState.isPlaying && document.visibilityState === 'visible') {
            if (nativeSyncTimer === null) {
                scheduleNativeUiSync();
            }
        } else {
            stopNativeUiSync();
        }
    }

    async function checkDeviceOnline() {
        if (isNativeAndroid && typeof nativePlayer.isOnline === 'function') {
            try {
                const res = await nativePlayer.isOnline();
                return Boolean(res?.isOnline);
            } catch (error) {
                console.warn('Gagal memeriksa status jaringan native:', error);
            }
        }
        return typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    }

    async function buildQueueForConnectivity(songs, online) {
        let enriched = songs;

        if (window.DaxieeContentSync?.isAndroid) {
            let offlineMap = null;
            try {
                const bulk = await window.DaxieeContentSync.getOfflineStatus();
                if (bulk?.songs && typeof bulk.songs === 'object') {
                    offlineMap = bulk.songs;
                }
            } catch (error) {
                console.warn('Gagal mengambil status offline massal:', error);
            }

            enriched = songs.map(song => {
                const entry = offlineMap ? offlineMap[song.id] : null;
                if (entry?.status === 'downloaded' && entry.audioFileUri) {
                    return { ...song, localAudioUri: entry.audioFileUri, isOfflineReady: true };
                }
                return { ...song, isOfflineReady: false };
            });
        }

        if (!online) {
            return enriched.filter(song => Boolean(song.isOfflineReady && song.localAudioUri));
        }

        return enriched;
    }

    function showOfflineBlockedMessage(titleText, subtitleText, lyricsMessage) {
        if (songTitleEl && titleText) songTitleEl.textContent = titleText;
        if (artistNameEl) artistNameEl.textContent = subtitleText || '';
        resetProgressDisplay();
        syncPlayPauseIcons();
        if (lyricsContainer && lyricsMessage) {
            lyricsData = [];
            activeLineIndex = -1;
            lyricsContainer.innerHTML = `<div class="lyric-line active">${lyricsMessage}</div>`;
        }
    }

    let connectivityUpdatePromise = Promise.resolve();

    function handleConnectivityUpdate(nextOnline) {
        if (!isNativeAndroid) return;

        connectivityUpdatePromise = connectivityUpdatePromise.then(async () => {
            isDeviceOnline = Boolean(nextOnline);
            const wasPlaying = nativePlaybackState.isPlaying;
            readySongs = await buildQueueForConnectivity(allReadySongs, isDeviceOnline);

            if (!nativePlaybackState.connected) {
                return;
            }

            if (!isDeviceOnline) {
                if (readySongs.length === 0) {
                    if (wasPlaying) {
                        await nativePlayer.pause().catch(() => { });
                    }
                    showOfflineBlockedMessage(
                        'Mode Offline',
                        'Belum ada lagu offline yang tersedia.',
                        'Unduh lagu di Beranda terlebih dahulu atau hubungkan ke internet.'
                    );
                    return;
                }

                const activeIsOffline = readySongs.some(s => s.id === currentSong?.id);
                if (!activeIsOffline) {
                    if (wasPlaying) {
                        await nativePlayer.pause().catch(() => { });
                    }
                    showOfflineBlockedMessage(
                        currentSong?.title || 'Mode Offline',
                        'Lagu ini belum diunduh untuk mode offline.',
                        'Lagu ini belum tersedia secara offline.'
                    );
                    return;
                }

                const updatedState = await nativePlayer.setQueue({
                    songs: readySongs,
                    startSongId: currentSong.id,
                    autoplay: wasPlaying,
                    repeatMode,
                    shuffleMode
                });
                applyNativeState(updatedState);
                return;
            }

            if (readySongs.length > 0) {
                const startId = readySongs.some(s => s.id === currentSong?.id)
                    ? currentSong.id
                    : readySongs[0].id;
                const updatedState = await nativePlayer.setQueue({
                    songs: readySongs,
                    startSongId: startId,
                    autoplay: wasPlaying,
                    repeatMode,
                    shuffleMode
                });
                applyNativeState(updatedState);
                applySongMetadataToUI(currentSong);
                if (!lyricsData.length && currentSong) {
                    loadLyrics(currentSong, ++songChangeToken);
                }
            }
        }).catch(error => {
            console.warn('Gagal memperbarui queue saat perubahan konektivitas:', error);
        });
    }

    async function initializeNativePlayer() {
        if (!isNativeAndroid) return;

        const desiredSongId = requestedSongId || currentSong.id;
        let resolvedFromRemoteLookup = false;
        isNativeInitializing = true;

        try {
            if (window.DaxieeContentSync?.isAndroid) {
                let catalogResult = await window.DaxieeContentSync.getCatalog();
                let nextReady = Array.isArray(catalogResult?.songs)
                    ? catalogResult.songs.filter(s => s && s.ready === true && s.id && s.audio)
                    : [];

                if (requestedSongId && !nextReady.some(s => s.id === requestedSongId)
                    && typeof window.DaxieeContentSync.syncCatalog === 'function') {
                    const syncedResult = await window.DaxieeContentSync.syncCatalog();
                    if (Array.isArray(syncedResult?.songs) && syncedResult.songs.length > 0) {
                        const syncedReady = syncedResult.songs.filter(s => s && s.ready === true && s.id && s.audio);
                        if (syncedReady.length > 0) {
                            nextReady = syncedReady;
                        }
                    }
                }

                if (nextReady.length > 0) {
                    const latestFavs = isFavoritesQueue ? loadFavoriteIds() : null;
                    const favFiltered = latestFavs && latestFavs.size > 0
                        ? nextReady.filter(s => latestFavs.has(s.id))
                        : [];
                    allReadySongs = favFiltered.length > 0 ? favFiltered : nextReady;
                    const matchedFromCatalog = allReadySongs.find(s => s.id === desiredSongId) || allReadySongs[0];
                    if (matchedFromCatalog) {
                        const needsLyricsReload = isPendingRemoteCatalogLookup || matchedFromCatalog.id !== currentSong?.id;
                        currentSong = matchedFromCatalog;
                        resolvedFromRemoteLookup = true;
                        applySongMetadataToUI(currentSong);
                        if (needsLyricsReload) {
                            loadLyrics(currentSong, ++songChangeToken);
                        }
                    }
                }
            }

            if (isPendingRemoteCatalogLookup && !resolvedFromRemoteLookup) {
                applySongMetadataToUI(currentSong);
                loadLyrics(currentSong, ++songChangeToken);
            }

            const targetStartSongId = currentSong.id;

            isDeviceOnline = await checkDeviceOnline();
            readySongs = await buildQueueForConnectivity(allReadySongs, isDeviceOnline);

            await nativePlayer.connect();
            nativePlaybackState.connected = true;

            await nativePlayer.setVolume(initialVolume);
            nativePlaybackState.volume = initialVolume;

            if (unsubscribeNativeState) {
                unsubscribeNativeState();
            }
            unsubscribeNativeState = nativePlayer.addStateListener(applyNativeState);

            if (!isDeviceOnline && readySongs.length === 0) {
                showOfflineBlockedMessage(
                    'Mode Offline',
                    'Belum ada lagu offline yang tersedia.',
                    'Unduh lagu di Beranda terlebih dahulu atau hubungkan ke internet.'
                );
                return;
            }

            const targetAvailableOffline = readySongs.some(s => s.id === targetStartSongId);
            if (!isDeviceOnline && !targetAvailableOffline) {
                showOfflineBlockedMessage(
                    currentSong?.title || 'Mode Offline',
                    'Lagu ini belum diunduh untuk mode offline.',
                    'Lagu ini belum tersedia secara offline. Pilih lagu yang sudah diunduh atau hubungkan ke internet.'
                );
                return;
            }

            const hasExplicitAutoplay = params.get('autoplay') === '1';
            let shouldAutoplay = hasExplicitAutoplay;
            if (!hasExplicitAutoplay) {
                try {
                    const currentNativeState = await nativePlayer.getPlaybackState();
                    if (currentNativeState?.currentSongId === targetStartSongId) {
                        shouldAutoplay = Boolean(currentNativeState.isPlaying || currentNativeState.playWhenReady);
                    }
                } catch (ignored) {
                }
            }

            const initialState = await nativePlayer.setQueue({
                songs: readySongs,
                startSongId: targetStartSongId,
                autoplay: shouldAutoplay,
                repeatMode,
                shuffleMode
            });

            isNativeInitializing = false;
            applyNativeState(initialState);
        } catch (error) {
            console.error('Native player initialization error:', error);
            if (isPendingRemoteCatalogLookup && !resolvedFromRemoteLookup) {
                applySongMetadataToUI(currentSong);
                loadLyrics(currentSong, ++songChangeToken);
            }
        } finally {
            isNativeInitializing = false;
        }
    }

    function updateActiveLyricFromTime(seconds) {
        if (!lyricsData.length) return;

        let currentIndex = -1;

        for (let i = 0; i < lyricsData.length; i++) {
            if (seconds >= lyricsData[i].time) {
                currentIndex = i;
            } else {
                break;
            }
        }

        if (currentIndex !== activeLineIndex) {
            activeLineIndex = currentIndex;
            updateActiveLyricUI();
        }
    }

    // 3. Render lirik ke HTML
    function renderLyrics() {
        if (!lyricsContainer) return;

        lyricsContainer.innerHTML = '';

        if (lyricsData.length === 0) {
            lyricsContainer.innerHTML = '<div class="lyric-line active">Lirik tidak tersedia.</div>';
            return;
        }

        lyricsData.forEach((item, index) => {
            const div = document.createElement('div');
            div.className = 'lyric-line';
            div.textContent = item.text;
            div.dataset.index = index;

            // Klik lirik lompat ke detik tersebut
            div.addEventListener('click', async () => {
                try {
                    if (isNativeAndroid) {
                        await commitNativeSeek(item.time, true);
                    } else {
                        audio.currentTime = item.time;
                        if (audio.paused) {
                            await audio.play();
                        }
                    }
                } catch (error) {
                    console.error('Gagal berpindah ke lirik:', error);
                }
            });

            lyricsContainer.appendChild(div);
        });
    }

    // 4. Kontrol Play / Pause Audio
    async function togglePlayback() {
        try {
            if (audio.paused) {
                if (isNativeAndroid) {
                    const state = await nativePlayer.resume();
                    applyNativeState(state);
                } else {
                    await audio.play();
                }
            } else {
                if (isNativeAndroid) {
                    const state = await nativePlayer.pause();
                    applyNativeState(state);
                } else {
                    await audio.pause();
                }
            }
        } catch (error) {
            console.error('Gagal mengubah status playback:', error);
        }
    }

    if (playPauseBtn) {
        playPauseBtn.addEventListener('click', togglePlayback);
    }

    document.querySelectorAll('[data-player-action="toggle"]').forEach(btn => {
        btn.addEventListener('click', togglePlayback);
    });

    // ==== Playback controls: shuffle, prev/next, repeat ====
    const shuffleBtn = document.getElementById('shuffle-btn');
    const prevBtn = document.getElementById('prev-btn');
    const nextBtn = document.getElementById('next-btn');
    const repeatBtn = document.getElementById('repeat-btn');

    function updateControlIcons() {
        if (shuffleBtn) {
            shuffleBtn.classList.toggle('active', shuffleMode);
            shuffleBtn.setAttribute('aria-pressed', String(shuffleMode));
        }

        const repeatLabel = repeatMode === 'one'
            ? 'Ulangi satu lagu'
            : repeatMode === 'all'
                ? 'Ulangi semua antrean'
                : 'Ulangi mati';

        if (repeatBtn) {
            repeatBtn.classList.toggle('active', repeatMode !== 'off');
            repeatBtn.classList.toggle('repeat-one', repeatMode === 'one');
            repeatBtn.setAttribute('aria-pressed', String(repeatMode !== 'off'));
            repeatBtn.setAttribute('aria-label', repeatLabel);
        }

        document.querySelectorAll('[data-player-action="shuffle"]').forEach(btn => {
            btn.classList.toggle('active', shuffleMode);
            btn.setAttribute('aria-pressed', String(shuffleMode));
        });

        document.querySelectorAll('[data-player-action="repeat"]').forEach(btn => {
            btn.classList.toggle('active', repeatMode !== 'off');
            btn.classList.toggle('repeat-one', repeatMode === 'one');
            btn.setAttribute('aria-pressed', String(repeatMode !== 'off'));
            btn.setAttribute('aria-label', repeatLabel);
        });

        updateQueueStatusUI(currentSong);
    }

    updateControlIcons();

    async function handleToggleShuffle() {
        const targetShuffle = !shuffleMode;
        shuffleMode = targetShuffle;
        localStorage.setItem('shuffleMode', String(shuffleMode));
        updateControlIcons();

        if (webEngine) {
            webEngine.setShuffle(targetShuffle);
            return;
        }

        if (isNativeAndroid && nativePlaybackState.connected) {
            isShuffleTogglePending = true;
            try {
                const state = await nativePlayer.setShuffleMode(targetShuffle);
                isShuffleTogglePending = false;
                if (typeof state?.shuffleMode === 'boolean' && state.shuffleMode === targetShuffle) {
                    applyNativeState(state);
                } else {
                    applyNativeState({ ...state, shuffleMode: targetShuffle });
                }
            } catch (error) {
                isShuffleTogglePending = false;
                console.error('Gagal mengubah shuffle native:', error);
            }
        }
    }

    async function handleCycleRepeat() {
        const targetRepeat = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
        repeatMode = targetRepeat;
        localStorage.setItem('repeatMode', repeatMode);
        updateControlIcons();

        if (webEngine) {
            webEngine.setRepeat(targetRepeat);
            return;
        }

        if (isNativeAndroid && nativePlaybackState.connected) {
            isRepeatTogglePending = true;
            try {
                const state = await nativePlayer.setRepeatMode(targetRepeat);
                isRepeatTogglePending = false;
                if (state?.repeatMode === targetRepeat) {
                    applyNativeState(state);
                } else {
                    applyNativeState({ ...state, repeatMode: targetRepeat });
                }
            } catch (error) {
                isRepeatTogglePending = false;
                console.error('Gagal mengubah repeat native:', error);
            }
        }
    }

    if (shuffleBtn) {
        shuffleBtn.addEventListener('click', handleToggleShuffle);
    }

    if (repeatBtn) {
        repeatBtn.addEventListener('click', handleCycleRepeat);
    }

    document.querySelectorAll('[data-player-action="shuffle"]').forEach(btn => {
        btn.addEventListener('click', handleToggleShuffle);
    });

    document.querySelectorAll('[data-player-action="repeat"]').forEach(btn => {
        btn.addEventListener('click', handleCycleRepeat);
    });

    function getCurrentIndex() {
        const idx = readySongs.findIndex(s => s.id === currentSong.id);
        return idx >= 0 ? idx : 0;
    }

    function getRandomIndex(excludeIndex) {
        if (readySongs.length <= 1) return 0;

        let idx;
        do {
            idx = Math.floor(Math.random() * readySongs.length);
        } while (idx === excludeIndex);

        return idx;
    }

    async function goToSong(index, autoplay) {
        if (readySongs.length === 0) return;

        const safeIndex = Math.max(0, Math.min(index, readySongs.length - 1));
        const target = readySongs[safeIndex];
        if (!target) return;

        const changeToken = ++songChangeToken;

        // Web persistent engine: switch track without reloading the page.
        if (webEngine) {
            const state = await webEngine.playSong(target.id, {
                autoplay: Boolean(autoplay),
                restart: true,
                queue: readySongs,
                queueType: isFavoritesQueue ? 'favorites' : 'all'
            });
            if (changeToken !== songChangeToken) return;
            syncActiveSongFromWeb(state.currentSongId);
            return;
        }

        // Desktop fallback tetap menggunakan navigasi halaman seperti sebelumnya.
        if (!isNativeAndroid) {
            window.location.href =
                `/lirik.html?song=${encodeURIComponent(target.id)}${autoplay ? '&autoplay=1' : ''}`;
            return;
        }

        // Android: delegasikan pergantian lagu ke MediaPlaybackService terlebih dahulu.
        try {
            const state = await nativePlayer.playSong(target.id, Boolean(autoplay));
            if (changeToken !== songChangeToken) return;

            applyNativeState(state);
            if (state.currentSongId !== target.id) {
                syncActiveSongFromNative(target.id);
            }
        } catch (error) {
            console.error('Gagal mengganti lagu di native player:', error);
        }
    }

    // =========================================
    // PREVIOUS & NEXT TRACK
    // =========================================

    async function playPreviousTrack() {
        if (readySongs.length === 0) return;

        if (isNativeAndroid) {
            try {
                const state = await nativePlayer.previous();
                applyNativeState(state);
            } catch (error) {
                console.error('Gagal pindah ke lagu sebelumnya:', error);
            }
            return;
        }

        if (webEngine) {
            const state = await webEngine.previous();
            syncActiveSongFromWeb(state.currentSongId);
            return;
        }

        const idx = getCurrentIndex();
        const targetIndex = shuffleMode
            ? getRandomIndex(idx)
            : (idx - 1 < 0 ? readySongs.length - 1 : idx - 1);

        goToSong(targetIndex, !audio.paused);
    }

    async function playNextTrack() {
        if (readySongs.length === 0) return;

        if (isNativeAndroid) {
            try {
                const state = await nativePlayer.next();
                applyNativeState(state);
            } catch (error) {
                console.error('Gagal pindah ke lagu selanjutnya:', error);
            }
            return;
        }

        if (webEngine) {
            const state = await webEngine.next();
            syncActiveSongFromWeb(state.currentSongId);
            return;
        }

        const idx = getCurrentIndex();
        const targetIndex = shuffleMode
            ? getRandomIndex(idx)
            : (idx + 1 >= readySongs.length ? 0 : idx + 1);

        goToSong(targetIndex, !audio.paused);
    }

    if (prevBtn) prevBtn.addEventListener('click', playPreviousTrack);
    if (nextBtn) nextBtn.addEventListener('click', playNextTrack);

    document.querySelectorAll('[data-player-action="prev"]').forEach(btn => {
        btn.addEventListener('click', playPreviousTrack);
    });

    document.querySelectorAll('[data-player-action="next"]').forEach(btn => {
        btn.addEventListener('click', playNextTrack);
    });

    // =========================================
    // WINDOWS MEDIA KEYS / MEDIA SESSION API (fallback only when persistent engine absent)
    // =========================================

    if (!isNativeAndroid && !webEngine && 'mediaSession' in navigator) {
        try {
            navigator.mediaSession.setActionHandler('previoustrack', () => {
                playPreviousTrack();
            });

            navigator.mediaSession.setActionHandler('nexttrack', () => {
                playNextTrack();
            });

            navigator.mediaSession.setActionHandler('play', () => {
                audio.play().catch(console.error);
            });

            navigator.mediaSession.setActionHandler('pause', () => {
                audio.pause();
            });
        } catch (error) {
            console.warn('Media Session tidak sepenuhnya didukung:', error);
        }
    }

    // =========================================
    // SPACEBAR: PLAY / PAUSE
    // =========================================

    const onKeyDown = (event) => {
        if (event.code !== 'Space') return;

        const target = event.target;
        const tagName = target.tagName.toLowerCase();

        if (
            tagName === 'input' ||
            tagName === 'textarea' ||
            tagName === 'select' ||
            tagName === 'button' ||
            target.isContentEditable
        ) {
            return;
        }

        event.preventDefault();
        if (event.repeat) return;

        togglePlayback();
    };

    document.addEventListener('keydown', onKeyDown);

    // Desktop fallback: Lagu selesai diputar (Android handled by ExoPlayer, Web handled by DaxieeAudioEngine)
    if (!isNativeAndroid && !webEngine) {
        audio.addEventListener('ended', async () => {
            try {
                if (repeatMode === 'one') {
                    audio.currentTime = 0;
                    await audio.play();
                    return;
                }

                const idx = getCurrentIndex();
                const isLastSong = idx === readySongs.length - 1;

                if (repeatMode === 'off' && !shuffleMode && isLastSong) {
                    syncPlayPauseIcons();
                    return;
                }

                const targetIndex = shuffleMode
                    ? getRandomIndex(idx)
                    : (idx + 1) % readySongs.length;

                await goToSong(targetIndex, true);
            } catch (error) {
                console.error('Gagal menangani lagu selesai:', error);
            }
        });

        // Autoplay desktop kalau halaman dibuka dari next/prev/lagu selesai/klik beranda
        if (params.get('autoplay') === '1') {
            audio.addEventListener('loadedmetadata', () => {
                const playPromise = audio.play();

                if (playPromise !== undefined) {
                    playPromise
                        .then(() => {
                            syncPlayPauseIcons();
                        })
                        .catch(() => {
                            console.warn('Autoplay diblokir, tunggu interaksi user.');
                        });
                }
            }, { once: true });
        }
    }

    audio.addEventListener('loadedmetadata', () => {
        const duration = formatTime(audio.duration);

        if (durationEl) durationEl.textContent = duration;
        if (lyricsDuration) lyricsDuration.textContent = duration;
    });

    // 5. Sinkronisasi real-time dengan audio dan kedua progress bar.
    let isSeeking = false;
    let isSeekCommitPending = false;

    async function commitNativeSeek(targetSeconds, resumeIfPaused = false) {
        const safeSeconds = Number.isFinite(Number(targetSeconds))
            ? Math.max(0, Number(targetSeconds))
            : 0;

        isSeekCommitPending = true;
        nativePlaybackState.position = Math.floor(safeSeconds * 1000);
        updateProgressUI(safeSeconds);
        updateActiveLyricFromTime(safeSeconds);

        try {
            let state = await nativePlayer.seekTo(safeSeconds);
            if (resumeIfPaused && !state.isPlaying) {
                state = await nativePlayer.resume();
            }
            isSeekCommitPending = false;
            applyNativeState(state);
        } finally {
            isSeekCommitPending = false;
        }
    }

    function updateProgressUI(seconds) {
        if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
            if (seconds === 0) {
                resetProgressDisplay();
            }
            return;
        }

        const safeTime = Math.max(0, Math.min(seconds, audio.duration));
        const progressPercent = (safeTime / audio.duration) * 100;

        if (progressBar) progressBar.style.width = `${progressPercent}%`;
        if (currentTimeEl) currentTimeEl.textContent = formatTime(safeTime);

        [progressContainer, lyricsProgressContainer].filter(Boolean).forEach(container => {
            container.setAttribute('aria-valuemax', String(Math.floor(audio.duration)));
            container.setAttribute('aria-valuenow', String(Math.floor(safeTime)));
            container.setAttribute('aria-valuetext', formatTime(safeTime));
        });

        if (lyricsProgressBar) {
            lyricsProgressBar.style.width = `${progressPercent}%`;
        }

        if (lyricsCurrentTime) {
            lyricsCurrentTime.textContent = formatTime(safeTime);
        }
    }

    audio.addEventListener('timeupdate', () => {
        const currentTime = audio.currentTime;

        if (!isSeeking) updateProgressUI(currentTime);
        updateActiveLyricFromTime(currentTime);
    });

    // 6. Highlight dan Auto-Scroll Lirik
    const musicContainer = document.querySelector('.music-container');
    const lyricsScrollContainer = document.querySelector('.right-column');
    let isUserScrollingLyrics = false;
    let userLyricsScrollTimer = null;

    if (lyricsScrollContainer) {
        const markManualLyricsScroll = () => {
            isUserScrollingLyrics = true;
            if (userLyricsScrollTimer !== null) {
                clearTimeout(userLyricsScrollTimer);
            }
            userLyricsScrollTimer = setTimeout(() => {
                isUserScrollingLyrics = false;
                userLyricsScrollTimer = null;
            }, 2500);
        };

        lyricsScrollContainer.addEventListener('touchstart', markManualLyricsScroll, { passive: true });
        lyricsScrollContainer.addEventListener('wheel', markManualLyricsScroll, { passive: true });
    }

    function updateActiveLyricUI(forceScroll = false) {
        if (!lyricsContainer) return;

        const lyricLines = lyricsContainer.querySelectorAll('.lyric-line');
        const scrollContainer = lyricsScrollContainer;

        if (!scrollContainer || lyricLines.length === 0) return;

        lyricLines.forEach((line, index) => {
            const distance = Math.abs(index - activeLineIndex);

            if (index === activeLineIndex) {
                line.classList.add('active');
                line.style.filter = 'blur(0px)';
            } else {
                line.classList.remove('active');
                const blurAmount = Math.min(distance * 1.2, 4);
                line.style.filter = `blur(${blurAmount}px)`;
            }
        });

        const isMobile = window.matchMedia('(max-width: 768px)').matches;
        const isLyricsVisible = musicContainer ? musicContainer.classList.contains('show-lyrics') : true;

        if ((isMobile && !isLyricsVisible) || (isUserScrollingLyrics && !forceScroll)) return;

        const activeLine = lyricsContainer.querySelector('.lyric-line.active');
        if (!activeLine) return;

        const lineRect = activeLine.getBoundingClientRect();
        const containerRect = scrollContainer.getBoundingClientRect();

        const targetScroll =
            scrollContainer.scrollTop +
            lineRect.top -
            containerRect.top -
            (scrollContainer.clientHeight - lineRect.height) / 2;

        scrollContainer.scrollTo({
            top: targetScroll,
            behavior: 'smooth'
        });
    }

    // Seek bersama untuk player album dan mini-player lirik.
    const timeTooltip = document.getElementById('time-tooltip');
    const seekableProgressBars = [
        progressContainer,
        lyricsProgressContainer
    ].filter(Boolean);

    function getSeekTime(container, clientX) {
        const rect = container.getBoundingClientRect();

        if (!rect.width || !Number.isFinite(audio.duration) || audio.duration <= 0) {
            return null;
        }

        const percentage = Math.max(
            0,
            Math.min(1, (clientX - rect.left) / rect.width)
        );

        return percentage * audio.duration;
    }

    function updateSeekPreview(container, clientX) {
        const seekTime = getSeekTime(container, clientX);
        if (seekTime === null) return;

        updateProgressUI(seekTime);

        if (container === progressContainer && timeTooltip) {
            const rect = container.getBoundingClientRect();
            const localX = Math.max(0, Math.min(rect.width, clientX - rect.left));

            timeTooltip.textContent = formatTime(seekTime);
            timeTooltip.style.left = `${localX}px`;
        }
    }

    seekableProgressBars.forEach(container => {
        container.setAttribute('role', 'slider');
        container.setAttribute('tabindex', '0');
        container.setAttribute('aria-label', 'Posisi pemutaran');
        container.setAttribute('aria-valuemin', '0');

        container.addEventListener('pointerdown', event => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;

            isSeeking = true;
            container.classList.add('is-dragging');
            container.setPointerCapture(event.pointerId);
            event.preventDefault();
            updateSeekPreview(container, event.clientX);
        });

        container.addEventListener('pointermove', event => {
            if (isSeeking && container.hasPointerCapture(event.pointerId)) {
                event.preventDefault();
                updateSeekPreview(container, event.clientX);
            } else if (
                container === progressContainer &&
                event.pointerType === 'mouse' &&
                timeTooltip
            ) {
                const hoverTime = getSeekTime(container, event.clientX);

                if (hoverTime !== null) {
                    const rect = container.getBoundingClientRect();
                    const localX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));

                    timeTooltip.textContent = formatTime(hoverTime);
                    timeTooltip.style.left = `${localX}px`;
                }
            }
        });

        const finishSeeking = async event => {
            if (!isSeeking || !container.hasPointerCapture(event.pointerId)) return;

            const seekTime = getSeekTime(container, event.clientX);

            isSeeking = false;
            container.classList.remove('is-dragging');

            if (container.hasPointerCapture(event.pointerId)) {
                container.releasePointerCapture(event.pointerId);
            }

            if (timeTooltip) {
                timeTooltip.style.visibility = 'hidden';
            }

            if (seekTime !== null) {
                if (isNativeAndroid) {
                    await commitNativeSeek(seekTime, false).catch(console.error);
                } else {
                    audio.currentTime = seekTime;
                    updateProgressUI(seekTime);
                    updateActiveLyricFromTime(seekTime);
                }
            } else {
                updateProgressUI(audio.currentTime);
            }
        };

        container.addEventListener('pointerup', finishSeeking);
        container.addEventListener('pointercancel', finishSeeking);

        container.addEventListener('lostpointercapture', () => {
            if (isSeeking) {
                isSeeking = false;
                container.classList.remove('is-dragging');
                updateProgressUI(audio.currentTime);
            }
        });

        container.addEventListener('keydown', event => {
            if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;

            let nextTime = audio.currentTime;

            if (event.key === 'ArrowRight') nextTime += 5;
            else if (event.key === 'ArrowLeft') nextTime -= 5;
            else if (event.key === 'Home') nextTime = 0;
            else if (event.key === 'End') nextTime = audio.duration;
            else return;

            event.preventDefault();
            const clampedTime = Math.max(0, Math.min(nextTime, audio.duration));
            if (isNativeAndroid) {
                commitNativeSeek(clampedTime, false).catch(console.error);
            } else {
                audio.currentTime = clampedTime;
            }
        });
    });

    if (progressContainer) {
        progressContainer.addEventListener('pointerleave', () => {
            if (!isSeeking && timeTooltip) {
                timeTooltip.style.visibility = 'hidden';
            }
        });
    }

    // =========================================
    // NAVIGASI PANEL ALBUM DAN LIRIK
    // =========================================

    const showLyricsBtn = document.getElementById('show-lyrics-btn');
    const backBtn = document.getElementById('back-to-player');

    function setPlayerMode(showLyrics) {
        if (!musicContainer) return;
        const isLyrics = Boolean(showLyrics);
        musicContainer.classList.toggle('show-lyrics', isLyrics);
        if (backBtn) {
            backBtn.classList.toggle('is-active', !isLyrics);
            backBtn.setAttribute('aria-selected', String(!isLyrics));
        }
        if (showLyricsBtn) {
            showLyricsBtn.classList.toggle('is-active', isLyrics);
            showLyricsBtn.setAttribute('aria-selected', String(isLyrics));
        }
        if (isLyrics) {
            isUserScrollingLyrics = false;
            updateActiveLyricUI(true);
        }
    }

    if (showLyricsBtn && musicContainer) {
        showLyricsBtn.addEventListener('click', () => setPlayerMode(true));
    }

    if (backBtn && musicContainer) {
        backBtn.addEventListener('click', () => setPlayerMode(false));
    }

    if (musicContainer) {
        let swipeStartX = 0;
        let swipeStartY = 0;
        let trackingSwipe = false;

        musicContainer.addEventListener('touchstart', (e) => {
            if (!window.matchMedia('(max-width: 768px)').matches) return;
            if (e.touches.length !== 1) return;
            if (e.target.closest('.progress-bar-container, input[type="range"], button, a')) return;
            swipeStartX = e.touches[0].clientX;
            swipeStartY = e.touches[0].clientY;
            trackingSwipe = true;
        }, { passive: true });

        musicContainer.addEventListener('touchend', (e) => {
            if (!trackingSwipe) return;
            trackingSwipe = false;
            if (!e.changedTouches.length) return;
            const dx = e.changedTouches[0].clientX - swipeStartX;
            const dy = e.changedTouches[0].clientY - swipeStartY;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                setPlayerMode(dx < 0);
            }
        }, { passive: true });
    }

    // ==== Kontrol Volume ====
    const volumeBtn = document.getElementById('volume-btn');
    const volumeIcon = document.getElementById('volume-icon');
    const muteIcon = document.getElementById('mute-icon');
    const volumeSlider = document.getElementById('volume-slider');
    const volumeWrapper = document.querySelector('.volume-wrapper');

    let lastVolumeBeforeMute = initialVolume > 0 ? initialVolume : 1;

    function updateVolumeUI(volumeValue) {
        const safeVol = clampVolume(volumeValue, 1);
        const percent = Math.round(safeVol * 100);

        if (volumeSlider) volumeSlider.value = String(percent);
        if (lyricsVolumeSlider) lyricsVolumeSlider.value = String(percent);

        const isMuted = safeVol === 0;
        if (volumeIcon) volumeIcon.style.display = isMuted ? 'none' : 'block';
        if (muteIcon) muteIcon.style.display = isMuted ? 'block' : 'none';
    }

    if (!isNativeAndroid) {
        audio.volume = initialVolume;
    }

    updateVolumeUI(initialVolume);

    function handleVolumeSliderInput(rawPercent) {
        const nextVolume = clampVolume(Number(rawPercent) / 100, initialVolume);
        if (nextVolume > 0) {
            lastVolumeBeforeMute = nextVolume;
        }

        audio.volume = nextVolume;
        localStorage.setItem('playerVolume', String(nextVolume));
        updateVolumeUI(nextVolume);
    }

    if (volumeSlider) {
        volumeSlider.addEventListener('input', () => {
            handleVolumeSliderInput(volumeSlider.value);
        });
    }

    if (lyricsVolumeSlider) {
        lyricsVolumeSlider.addEventListener('input', () => {
            handleVolumeSliderInput(lyricsVolumeSlider.value);
        });
    }

    if (volumeBtn) {
        volumeBtn.addEventListener('click', (e) => {
            e.stopPropagation();

            const currentVol = clampVolume(audio.volume, initialVolume);
            let targetVol;

            if (currentVol > 0) {
                lastVolumeBeforeMute = currentVol;
                targetVol = 0;
            } else {
                targetVol = lastVolumeBeforeMute > 0 ? lastVolumeBeforeMute : 1;
            }

            audio.volume = targetVol;
            localStorage.setItem('playerVolume', String(targetVol));
            updateVolumeUI(targetVol);
        });

        volumeBtn.addEventListener('touchstart', (e) => {
            e.stopPropagation();
        }, { passive: true });
    }

    const onOutsideVolumeClick = (e) => {
        if (volumeWrapper && !volumeWrapper.contains(e.target)) {
            volumeWrapper.classList.remove('open');
        }
    };

    if (volumeWrapper) {
        document.addEventListener('click', onOutsideVolumeClick);
    }

    function syncActiveSongFromWeb(songId) {
        if (!songId || songId === currentSong?.id) {
            return;
        }
        const matchedSong = readySongs.find(s => s.id === songId)
            || allReadySongs.find(s => s.id === songId);
        if (!matchedSong) {
            return;
        }

        currentSong = matchedSong;

        try {
            const nextUrl = new URL(window.location.href);
            nextUrl.searchParams.set('song', matchedSong.id);
            nextUrl.searchParams.delete('autoplay');
            const prevState = window.history.state && typeof window.history.state === 'object'
                ? window.history.state
                : {};
            window.history.replaceState({ ...prevState, daxieeSpa: true, url: `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}` }, '', nextUrl);
        } catch (ignored) {
        }

        applySongMetadataToUI(matchedSong);
        activeLineIndex = -1;
        lyricsData = [];
        resetProgressDisplay();

        if (lyricsContainer) {
            lyricsContainer.replaceChildren();
        }

        loadLyrics(matchedSong, ++songChangeToken);
    }

    if (webEngine) {
        const applyWebState = (state, eventType) => {
            if (!state) return;
            if (state.currentSongId && state.currentSongId !== currentSong?.id) {
                syncActiveSongFromWeb(state.currentSongId);
            }
            if (state.repeatMode !== undefined) {
                const normalizedRepeat = normalizeRepeatMode(state.repeatMode);
                if (normalizedRepeat !== repeatMode) {
                    repeatMode = normalizedRepeat;
                    updateControlIcons();
                }
            }
            if (typeof state.shuffleMode === 'boolean' && state.shuffleMode !== shuffleMode) {
                shuffleMode = state.shuffleMode;
                updateControlIcons();
            }
            if (eventType === 'volumechange') {
                updateVolumeUI(state.volume);
            }
            if (eventType === 'loadedmetadata' || (state.durationSeconds > 0 && durationEl && durationEl.textContent === '0:00')) {
                emitWebEvent('loadedmetadata');
            }
            if (eventType === 'play' || eventType === 'pause' || eventType === 'ended') {
                emitWebEvent(eventType);
            }
            syncPlayPauseIcons();
            if (!isSeeking) {
                updateProgressUI(state.currentTime);
                updateActiveLyricFromTime(state.currentTime);
            }
        };

        unsubscribeWebEngine = webEngine.subscribe(applyWebState);
        // Immediately sync current live playback state (duration, position, play/pause, volume)
        const liveState = webEngine.getState();
        updateVolumeUI(liveState.volume);
        applyWebState(liveState, 'loadedmetadata');
    }

    const cleanupView = () => {
        if (typeof unsubscribeWebEngine === 'function') {
            unsubscribeWebEngine();
            unsubscribeWebEngine = null;
        }
        if (userLyricsScrollTimer !== null) {
            clearTimeout(userLyricsScrollTimer);
            userLyricsScrollTimer = null;
        }
        window.removeEventListener('storage', onStoragePlayer);
        window.removeEventListener('pageshow', onPageShowPlayer);
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('click', onOutsideVolumeClick);
        if (isNativeAndroid) {
            stopNativeUiSync();
            if (unsubscribeNativeState) {
                unsubscribeNativeState();
                unsubscribeNativeState = null;
            }
        }
    };

    if (window.DaxieeRouter && typeof window.DaxieeRouter.setPageCleanup === 'function') {
        window.DaxieeRouter.setPageCleanup(cleanupView);
    }

    if (isNativeAndroid) {
        window.addEventListener('daxiee:playback-error', (event) => {
            console.error('Playback error event:', event.detail);
            syncPlayPauseIcons();
        });

        window.addEventListener('daxiee:connectivity-changed', (event) => {
            handleConnectivityUpdate(Boolean(event?.detail?.isOnline));
        });

        window.addEventListener('online', async () => {
            handleConnectivityUpdate(await checkDeviceOnline());
        });

        window.addEventListener('offline', async () => {
            handleConnectivityUpdate(await checkDeviceOnline());
        });

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                if (nativePlaybackState.connected) {
                    nativePlayer.getPlaybackState()
                        .then(applyNativeState)
                        .catch(console.error);
                }
            } else {
                stopNativeUiSync();
            }
        });

        window.addEventListener('pagehide', () => {
            stopNativeUiSync();
            if (unsubscribeNativeState) {
                unsubscribeNativeState();
                unsubscribeNativeState = null;
            }
        });
    }

    // Muat lirik awal lalu inisialisasi native player di Android.
    if (!isPendingRemoteCatalogLookup) {
        loadLyrics(currentSong, songChangeToken);
    }
    initializeNativePlayer();
    }

    window.DaxieePageInit = window.DaxieePageInit || {};
    window.DaxieePageInit.player = initPlayerPage;

    if (document.body && document.body.classList.contains('player-page')) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initPlayerPage, { once: true });
        } else {
            initPlayerPage();
        }
    }
})();
