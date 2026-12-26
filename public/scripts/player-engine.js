(function () {
    'use strict';

    if (window.DaxieeAudioEngine) {
        return;
    }

    const isNativeAndroid = Boolean(window.DaxieeNativePlayer && window.DaxieeNativePlayer.isAndroid);
    if (isNativeAndroid) {
        return;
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

    function getAllReadySongs() {
        const raw = typeof SONGS !== 'undefined' && Array.isArray(SONGS) ? SONGS : [];
        return raw.filter(s => s && s.ready === true && s.id && s.audio);
    }

    // Create a single persistent HTMLAudioElement attached directly to document.body
    // so view swaps never detach, pause, or destroy the audio element.
    const AUDIO_ID = 'daxiee-persistent-audio';
    let audio = document.getElementById(AUDIO_ID);
    if (!audio) {
        audio = document.createElement('audio');
        audio.id = AUDIO_ID;
        audio.preload = 'metadata';
        audio.hidden = true;
        audio.setAttribute('aria-hidden', 'true');
        if (document.body) {
            document.body.appendChild(audio);
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                if (!audio.isConnected && document.body) {
                    document.body.appendChild(audio);
                }
            }, { once: true });
        }
    }

    let queue = getAllReadySongs();
    let queueType = 'all';
    let currentSong = null;
    let shuffleMode = false;
    let repeatMode = 'off';

    try {
        audio.volume = clampVolume(localStorage.getItem('playerVolume'), 1);
        shuffleMode = localStorage.getItem('shuffleMode') === 'true';
        repeatMode = normalizeRepeatMode(localStorage.getItem('repeatMode'));
    } catch (ignored) {
        audio.volume = 1;
    }

    const listeners = new Set();

    function getState() {
        const currentTime = Number.isFinite(audio.currentTime) && audio.currentTime >= 0 ? audio.currentTime : 0;
        const durationSeconds = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
        const hasSong = Boolean(currentSong && currentSong.id);
        return {
            connected: hasSong,
            currentSongId: hasSong ? currentSong.id : '',
            currentSong: currentSong || null,
            title: hasSong ? (currentSong.title || '') : '',
            artist: hasSong ? (currentSong.artist || '') : '',
            artworkUrl: hasSong ? (currentSong.cover || '') : '',
            isPlaying: Boolean(hasSong && !audio.paused && !audio.ended),
            paused: audio.paused,
            ended: audio.ended,
            position: Math.floor(currentTime * 1000),
            duration: Math.floor(durationSeconds * 1000),
            currentTime,
            durationSeconds,
            volume: audio.volume,
            repeatMode,
            shuffleMode,
            queueType,
            queue
        };
    }

    function emit(eventType) {
        const snapshot = getState();
        listeners.forEach(listener => {
            try {
                listener(snapshot, eventType);
            } catch (error) {
                console.error('DaxieeAudioEngine listener error:', error);
            }
        });
    }

    function getMimeTypeForArtwork(url) {
        if (!url) return undefined;
        const clean = url.split('?')[0].toLowerCase();
        if (clean.endsWith('.svg')) return 'image/svg+xml';
        if (clean.endsWith('.png')) return 'image/png';
        if (clean.endsWith('.webp')) return 'image/webp';
        if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
        return undefined;
    }

    function updateMediaSessionMetadata(song) {
        if (!('mediaSession' in navigator) || !song) return;
        try {
            const absoluteCover = song.cover ? new URL(song.cover, window.location.origin).href : '';
            const artworkType = getMimeTypeForArtwork(song.cover);
            const artwork = absoluteCover
                ? [artworkType ? { src: absoluteCover, sizes: '512x512', type: artworkType } : { src: absoluteCover, sizes: '512x512' }]
                : [];
            navigator.mediaSession.metadata = new MediaMetadata({
                title: song.title || '',
                artist: song.artist || '',
                album: 'Playlist - By Dexy',
                artwork
            });
        } catch (ignored) {
        }
    }

    function updateMediaSessionPlaybackState() {
        if (!('mediaSession' in navigator)) return;
        try {
            if (!currentSong) {
                navigator.mediaSession.playbackState = 'none';
            } else {
                navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
            }
        } catch (ignored) {
        }
    }

    function updateMediaSessionPositionState() {
        if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') {
            return;
        }
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        if (duration <= 0) return;
        const position = Math.max(0, Math.min(Number.isFinite(audio.currentTime) ? audio.currentTime : 0, duration));
        try {
            navigator.mediaSession.setPositionState({
                duration,
                playbackRate: Number.isFinite(audio.playbackRate) && audio.playbackRate > 0 ? audio.playbackRate : 1,
                position
            });
        } catch (ignored) {
        }
    }

    function ensureQueue() {
        if (!Array.isArray(queue) || queue.length === 0) {
            queue = getAllReadySongs();
            queueType = 'all';
        }
        return queue;
    }

    function findSongById(songId) {
        if (!songId) return null;
        ensureQueue();
        return queue.find(s => s && s.id === songId)
            || getAllReadySongs().find(s => s && s.id === songId)
            || null;
    }

    function getCurrentIndex() {
        ensureQueue();
        if (!currentSong) return -1;
        return queue.findIndex(s => s && s.id === currentSong.id);
    }

    function getRandomIndex(excludeIndex) {
        ensureQueue();
        if (queue.length <= 1) return 0;
        let idx;
        do {
            idx = Math.floor(Math.random() * queue.length);
        } while (idx === excludeIndex);
        return idx;
    }

    function setQueue(songs, nextQueueType) {
        if (Array.isArray(songs) && songs.length > 0) {
            queue = songs.filter(s => s && s.ready === true && s.id && s.audio);
            if (typeof nextQueueType === 'string' && nextQueueType) {
                queueType = nextQueueType;
            }
            emit('queuechange');
        }
        return getState();
    }

    async function play() {
        if (!currentSong) {
            const first = ensureQueue()[0];
            if (!first) return getState();
            return playSong(first.id, { autoplay: true });
        }
        try {
            await audio.play();
        } catch (error) {
            console.warn('DaxieeAudioEngine play diblokir atau gagal:', error);
        }
        return getState();
    }

    function pause() {
        audio.pause();
        return getState();
    }

    async function togglePlay() {
        if (!currentSong) {
            return play();
        }
        if (audio.paused || audio.ended) {
            return play();
        }
        return pause();
    }

    function seekTo(seconds) {
        const num = Number(seconds);
        if (!Number.isFinite(num)) return getState();
        const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : num;
        const safeSeconds = Math.max(0, Math.min(num, duration));
        try {
            audio.currentTime = safeSeconds;
        } catch (error) {
            console.warn('DaxieeAudioEngine seek gagal:', error);
        }
        updateMediaSessionPositionState();
        emit('timeupdate');
        return getState();
    }

    function setVolume(value) {
        const safeVol = clampVolume(value, audio.volume);
        audio.volume = safeVol;
        try {
            localStorage.setItem('playerVolume', String(safeVol));
        } catch (ignored) {
        }
        emit('volumechange');
        return getState();
    }

    function setShuffle(enabled) {
        shuffleMode = Boolean(enabled);
        try {
            localStorage.setItem('shuffleMode', String(shuffleMode));
        } catch (ignored) {
        }
        emit('statechange');
        return getState();
    }

    function setRepeat(mode) {
        repeatMode = normalizeRepeatMode(mode);
        try {
            localStorage.setItem('repeatMode', repeatMode);
        } catch (ignored) {
        }
        emit('statechange');
        return getState();
    }

    async function playSong(songId, options) {
        const opts = options && typeof options === 'object' ? options : {};
        if (Array.isArray(opts.queue) && opts.queue.length > 0) {
            queue = opts.queue.filter(s => s && s.ready === true && s.id && s.audio);
            if (typeof opts.queueType === 'string' && opts.queueType) {
                queueType = opts.queueType;
            }
        }

        const target = findSongById(songId) || ensureQueue()[0];
        if (!target) return getState();

        const isSameSong = Boolean(currentSong && currentSong.id === target.id && audio.getAttribute('src'));
        if (isSameSong && !opts.restart) {
            // Preserve current audio src, currentTime, and playback state.
            if (opts.autoplay && (audio.paused || audio.ended)) {
                try {
                    await audio.play();
                } catch (error) {
                    console.warn('DaxieeAudioEngine autoplay diblokir:', error);
                }
            }
            emit('statechange');
            return getState();
        }

        currentSong = target;
        audio.src = target.audio;
        updateMediaSessionMetadata(target);
        updateMediaSessionPlaybackState();
        emit('songchange');

        if (opts.autoplay) {
            try {
                await audio.play();
            } catch (error) {
                console.warn('DaxieeAudioEngine autoplay diblokir, tunggu interaksi pengguna:', error);
            }
        }

        return getState();
    }

    async function next(forceAutoplay) {
        ensureQueue();
        if (queue.length === 0) return getState();
        const idx = Math.max(0, getCurrentIndex());
        const targetIndex = shuffleMode
            ? getRandomIndex(idx)
            : (idx + 1 >= queue.length ? 0 : idx + 1);
        const shouldPlay = typeof forceAutoplay === 'boolean' ? forceAutoplay : !audio.paused;
        return playSong(queue[targetIndex].id, { autoplay: shouldPlay, restart: true });
    }

    async function previous(forceAutoplay) {
        ensureQueue();
        if (queue.length === 0) return getState();
        const idx = Math.max(0, getCurrentIndex());
        const targetIndex = shuffleMode
            ? getRandomIndex(idx)
            : (idx - 1 < 0 ? queue.length - 1 : idx - 1);
        const shouldPlay = typeof forceAutoplay === 'boolean' ? forceAutoplay : !audio.paused;
        return playSong(queue[targetIndex].id, { autoplay: shouldPlay, restart: true });
    }

    function subscribe(listener) {
        if (typeof listener !== 'function') return () => { };
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }

    // Bind native HTMLAudioElement events ONCE on the persistent element
    audio.addEventListener('play', () => {
        updateMediaSessionPlaybackState();
        updateMediaSessionPositionState();
        emit('play');
    });

    audio.addEventListener('pause', () => {
        updateMediaSessionPlaybackState();
        updateMediaSessionPositionState();
        emit('pause');
    });

    audio.addEventListener('loadedmetadata', () => {
        updateMediaSessionPositionState();
        emit('loadedmetadata');
    });

    audio.addEventListener('durationchange', () => {
        updateMediaSessionPositionState();
        emit('loadedmetadata');
    });

    audio.addEventListener('timeupdate', () => {
        updateMediaSessionPositionState();
        emit('timeupdate');
    });

    audio.addEventListener('volumechange', () => {
        emit('volumechange');
    });

    audio.addEventListener('ended', async () => {
        updateMediaSessionPlaybackState();
        emit('ended');

        try {
            if (repeatMode === 'one' && currentSong) {
                audio.currentTime = 0;
                await audio.play();
                return;
            }

            ensureQueue();
            if (queue.length === 0) return;

            const idx = Math.max(0, getCurrentIndex());
            const isLastSong = idx === queue.length - 1;

            if (repeatMode === 'off' && !shuffleMode && isLastSong) {
                return;
            }

            const targetIndex = shuffleMode
                ? getRandomIndex(idx)
                : (idx + 1) % queue.length;

            await playSong(queue[targetIndex].id, { autoplay: true, restart: true });
        } catch (error) {
            console.error('DaxieeAudioEngine gagal menangani lagu selesai:', error);
        }
    });

    // Register Media Session API handlers once
    if ('mediaSession' in navigator) {
        try {
            navigator.mediaSession.setActionHandler('play', () => {
                play();
            });
            navigator.mediaSession.setActionHandler('pause', () => {
                pause();
            });
            navigator.mediaSession.setActionHandler('previoustrack', () => {
                previous();
            });
            navigator.mediaSession.setActionHandler('nexttrack', () => {
                next();
            });
            navigator.mediaSession.setActionHandler('seekto', (details) => {
                if (details && Number.isFinite(details.seekTime)) {
                    seekTo(details.seekTime);
                }
            });
        } catch (error) {
            console.warn('Media Session tidak sepenuhnya didukung:', error);
        }
    }

    window.DaxieeAudioEngine = {
        getAudioElement: () => audio,
        getState,
        subscribe,
        setQueue,
        playSong,
        play,
        pause,
        togglePlay,
        seekTo,
        next,
        previous,
        setVolume,
        setShuffle,
        setRepeat,
        formatTime,
        normalizeRepeatMode,
        clampVolume
    };
})();
