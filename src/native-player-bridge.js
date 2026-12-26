import { Capacitor, registerPlugin } from '@capacitor/core';

const NativePlayer = registerPlugin('NativePlayer');

const VERCEL_BASE_URL = 'https://playlist-tau-two.vercel.app';
const VALID_REPEAT_MODES = new Set(['off', 'all', 'one']);

function toRemoteUrl(path) {
    if (!path) return '';

    if (/^https?:\/\//i.test(path)) {
        return path;
    }

    return new URL(path, VERCEL_BASE_URL).href;
}

function normalizeRepeatMode(mode) {
    return VALID_REPEAT_MODES.has(mode) ? mode : 'off';
}

function clampVolume(value, fallback = 1) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(1, num));
}

const isAndroid =
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android';

const listeners = new Set();

let nativeState = {
    connected: false,
    isPlaying: false,
    playbackState: 1,
    playWhenReady: false,
    position: 0,
    duration: 0,
    volume: 1,
    currentSongId: '',
    currentIndex: -1,
    repeatMode: 'off',
    shuffleMode: false,
    title: '',
    artist: '',
    artworkUrl: ''
};

let stateEventHandle = null;
let errorEventHandle = null;
let connectivityEventHandle = null;
let connectPromise = null;

function emitState(state) {
    if (!state || typeof state !== 'object') {
        return;
    }

    const nextVolume = typeof state.volume === 'number' && Number.isFinite(state.volume)
        ? clampVolume(state.volume, nativeState.volume)
        : nativeState.volume;

    const hasActiveSong = typeof state.currentSongId === 'string' && state.currentSongId.length > 0;

    nativeState = {
        ...nativeState,
        ...state,
        currentSongId: hasActiveSong ? state.currentSongId : '',
        title: hasActiveSong ? (state.title ?? nativeState.title ?? '') : '',
        artist: hasActiveSong ? (state.artist ?? nativeState.artist ?? '') : '',
        artworkUrl: hasActiveSong ? (state.artworkUrl ?? nativeState.artworkUrl ?? '') : '',
        volume: nextVolume,
        repeatMode: state.repeatMode !== undefined
            ? normalizeRepeatMode(state.repeatMode)
            : nativeState.repeatMode
    };

    listeners.forEach(callback => {
        try {
            callback({ ...nativeState });
        } catch (error) {
            console.error('Native state listener error:', error);
        }
    });
}

async function ensureListeners() {
    if (!stateEventHandle) {
        stateEventHandle = await NativePlayer.addListener(
            'playbackStateChanged',
            state => emitState(state)
        );
    }

    if (!errorEventHandle) {
        errorEventHandle = await NativePlayer.addListener(
            'playbackError',
            error => {
                console.error('Native playback error:', error);
                window.dispatchEvent(
                    new CustomEvent('daxiee:playback-error', {
                        detail: error
                    })
                );
            }
        );
    }

    if (!connectivityEventHandle) {
        connectivityEventHandle = await NativePlayer.addListener(
            'connectivityChanged',
            detail => {
                window.dispatchEvent(
                    new CustomEvent('daxiee:connectivity-changed', {
                        detail
                    })
                );
            }
        );
    }
}

async function connect() {
    if (!isAndroid) {
        return { connected: false, isAndroid: false };
    }

    if (connectPromise) {
        return connectPromise;
    }

    connectPromise = (async () => {
        await ensureListeners();
        const state = await NativePlayer.connect();
        emitState(state);
        return { ...nativeState };
    })();

    try {
        return await connectPromise;
    } finally {
        connectPromise = null;
    }
}

async function getPlaybackState() {
    if (!isAndroid) {
        return { connected: false, isAndroid: false };
    }

    const state = await NativePlayer.getPlaybackState();
    emitState(state);
    return { ...nativeState };
}

function isValidLocalAudioUri(uri) {
    if (typeof uri !== 'string') {
        return false;
    }
    const trimmed = uri.trim();
    return /^file:\/\/\/.+/i.test(trimmed) || /^content:\/\/.+/i.test(trimmed);
}

function resolveSongAudioUrl(song) {
    if (isValidLocalAudioUri(song?.localAudioUri)) {
        return song.localAudioUri.trim();
    }
    return toRemoteUrl(song?.audio);
}

function serializeSong(song) {
    return {
        id: song?.id ? String(song.id) : '',
        url: resolveSongAudioUrl(song),
        title: song?.title || 'Unknown',
        artist: song?.artist || 'Unknown',
        artworkUrl: toRemoteUrl(song?.cover)
    };
}

async function setQueue({ songs, startSongId, autoplay = false, repeatMode = 'off', shuffleMode = false }) {
    if (!isAndroid) {
        throw new Error('Native player hanya tersedia di Android.');
    }

    if (!Array.isArray(songs) || songs.length === 0) {
        throw new Error('Daftar lagu kosong.');
    }

    const serializedSongs = songs
        .filter(song => song?.id && resolveSongAudioUrl(song))
        .map(serializeSong);

    if (serializedSongs.length === 0) {
        throw new Error('Tidak ada lagu valid untuk antrean.');
    }

    const state = await NativePlayer.setQueue({
        songs: serializedSongs,
        startSongId: startSongId ? String(startSongId) : serializedSongs[0].id,
        autoplay: Boolean(autoplay),
        repeatMode: normalizeRepeatMode(repeatMode),
        shuffleMode: Boolean(shuffleMode)
    });

    emitState(state);
    return { ...nativeState };
}

async function playSong(songId, autoplay = true) {
    if (!isAndroid) {
        throw new Error('Native player hanya tersedia di Android.');
    }

    if (!songId) {
        throw new Error('ID lagu wajib diisi.');
    }

    const state = await NativePlayer.playSong({
        songId: String(songId),
        autoplay: Boolean(autoplay)
    });

    emitState(state);
    return { ...nativeState };
}

async function prepare(song) {
    if (!isAndroid) {
        throw new Error('Native player hanya tersedia di Android.');
    }

    if (!resolveSongAudioUrl(song)) {
        throw new Error('Data audio lagu tidak ditemukan.');
    }

    const state = await NativePlayer.prepare(serializeSong(song));
    emitState(state);
    return { ...nativeState };
}

async function play(song) {
    if (!isAndroid) {
        throw new Error('Native player hanya tersedia di Android.');
    }

    if (!resolveSongAudioUrl(song)) {
        throw new Error('URL audio lagu tidak tersedia.');
    }

    const state = await NativePlayer.play(serializeSong(song));
    emitState(state);
    return { ...nativeState };
}

async function pause() {
    const state = await NativePlayer.pause();
    emitState(state);
    return { ...nativeState };
}

async function resume() {
    const state = await NativePlayer.resume();
    emitState(state);
    return { ...nativeState };
}

async function next() {
    const state = await NativePlayer.next();
    emitState(state);
    return { ...nativeState };
}

async function previous() {
    const state = await NativePlayer.previous();
    emitState(state);
    return { ...nativeState };
}

async function seekTo(position) {
    const safeSeconds = Number.isFinite(Number(position)) ? Math.max(0, Number(position)) : 0;
    const state = await NativePlayer.seekTo({
        position: Math.floor(safeSeconds * 1000)
    });

    emitState(state);
    return { ...nativeState };
}

async function setVolume(volume) {
    const safeVolume = clampVolume(volume, nativeState.volume);

    const state = await NativePlayer.setVolume({
        volume: safeVolume
    });

    emitState({
        ...state,
        volume: typeof state?.volume === 'number' && Number.isFinite(state.volume)
            ? state.volume
            : safeVolume
    });

    return { ...nativeState };
}

async function setRepeatMode(repeatMode) {
    const mode = normalizeRepeatMode(repeatMode);
    const state = await NativePlayer.setRepeatMode({ repeatMode: mode });
    emitState(state);
    return { ...nativeState };
}

async function setShuffleMode(enabled) {
    const state = await NativePlayer.setShuffleMode({ enabled: Boolean(enabled) });
    emitState(state);
    return { ...nativeState };
}

async function isOnline() {
    if (!isAndroid) {
        return { isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true };
    }

    try {
        const res = await NativePlayer.isOnline();
        return { isOnline: Boolean(res?.isOnline) };
    } catch (error) {
        return { isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true };
    }
}

function addStateListener(callback) {
    if (typeof callback !== 'function') {
        return () => { };
    }

    listeners.add(callback);
    return () => listeners.delete(callback);
}

window.DaxieeNativePlayer = {
    isAndroid,
    connect,
    getPlaybackState,
    setQueue,
    playSong,
    prepare,
    play,
    pause,
    resume,
    next,
    previous,
    seekTo,
    setVolume,
    setRepeatMode,
    setShuffleMode,
    isOnline,
    addStateListener,
    toRemoteUrl
};
