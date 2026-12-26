import { Capacitor, registerPlugin } from '@capacitor/core';

const ContentSync = registerPlugin('ContentSync');

const VERCEL_BASE_URL = 'https://playlist-tau-two.vercel.app';

const isAndroid =
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android';

function toRemoteUrl(path) {
    if (!path) return '';

    if (/^https?:\/\//i.test(path)) {
        return path;
    }

    return new URL(path, VERCEL_BASE_URL).href;
}

function getFallbackSongs() {
    if (typeof window !== 'undefined' && Array.isArray(window.SONGS)) {
        return window.SONGS;
    }

    if (typeof SONGS !== 'undefined' && Array.isArray(SONGS)) {
        return SONGS;
    }

    return [];
}

async function getCatalog() {
    const fallback = getFallbackSongs();

    if (!isAndroid) {
        return {
            found: fallback.length > 0,
            source: 'web-songs-data',
            songs: fallback
        };
    }

    try {
        const res = await ContentSync.getCatalog();
        const songs = res?.catalog?.songs;
        if (res?.found && Array.isArray(songs) && songs.length > 0) {
            return {
                found: true,
                source: res.source || 'local-sync',
                songs
            };
        }
    } catch (error) {
        console.warn('DaxieeContentSync.getCatalog gagal, pakai fallback SONGS:', error);
    }

    return {
        found: fallback.length > 0,
        source: 'apk-songs-data',
        songs: fallback
    };
}

async function syncCatalog(url) {
    const fallback = getFallbackSongs();

    if (!isAndroid) {
        return {
            synced: false,
            source: 'web-songs-data',
            songs: fallback
        };
    }

    try {
        const res = await ContentSync.syncCatalog(url ? { url } : {});
        const songs = res?.catalog?.songs;
        if (Array.isArray(songs) && songs.length > 0) {
            return {
                synced: Boolean(res.synced),
                source: res.source || 'local-sync',
                songs,
                error: res.error || null
            };
        }

        return {
            synced: false,
            source: 'apk-songs-data',
            songs: fallback,
            error: res?.error || null
        };
    } catch (error) {
        console.warn('DaxieeContentSync.syncCatalog gagal, pakai fallback:', error);
        return {
            synced: false,
            source: 'apk-songs-data',
            songs: fallback,
            error: error?.message || 'Sync gagal'
        };
    }
}

async function getLocalContent({ type, songId, url, fetchIfMissing = true }) {
    if (!isAndroid) {
        return { available: false, source: 'web' };
    }

    if (!type || !songId) {
        return { available: false, source: 'none', error: 'type dan songId wajib diisi' };
    }

    const res = await ContentSync.getLocalContent({
        type,
        songId: String(songId),
        url: toRemoteUrl(url),
        fetchIfMissing: Boolean(fetchIfMissing)
    });

    if (res?.available && res?.fileUri) {
        return {
            ...res,
            webUri: Capacitor.convertFileSrc(res.fileUri)
        };
    }

    return res || { available: false, source: 'none' };
}

async function resolveCoverUrl(song) {
    if (!song?.cover) return '';

    if (!isAndroid) {
        return song.cover;
    }

    try {
        const res = await getLocalContent({
            type: 'cover',
            songId: song.id,
            url: song.cover,
            fetchIfMissing: true
        });

        if (res?.available && res?.webUri) {
            return res.webUri;
        }
    } catch (error) {
        console.warn('Gagal resolve cover lokal, pakai fallback:', error);
    }

    return toRemoteUrl(song.cover);
}

const progressListeners = new Set();
let progressEventHandle = null;
let progressListenerPromise = null;

async function ensureProgressListener() {
    if (!isAndroid || progressEventHandle) {
        return progressEventHandle;
    }

    if (!progressListenerPromise) {
        progressListenerPromise = ContentSync.addListener(
            'offlineDownloadProgress',
            event => {
                progressListeners.forEach(callback => {
                    try {
                        callback(event);
                    } catch (error) {
                        console.error('Offline progress listener error:', error);
                    }
                });
            }
        ).then(handle => {
            progressEventHandle = handle;
            if (progressListeners.size === 0 && progressEventHandle?.remove) {
                const toRemove = progressEventHandle;
                progressEventHandle = null;
                toRemove.remove().catch(() => {});
            }
            return progressEventHandle;
        }).finally(() => {
            progressListenerPromise = null;
        });
    }

    return progressListenerPromise;
}

function addOfflineProgressListener(callback) {
    if (typeof callback !== 'function') {
        return () => {};
    }

    progressListeners.add(callback);

    if (isAndroid) {
        ensureProgressListener().catch(error => {
            console.warn('Gagal mendaftarkan listener progress offline:', error);
        });
    }

    return () => removeOfflineProgressListener(callback);
}

function removeOfflineProgressListener(callback) {
    if (typeof callback === 'function') {
        progressListeners.delete(callback);
    } else {
        progressListeners.clear();
    }

    if (progressListeners.size === 0 && progressEventHandle?.remove) {
        const toRemove = progressEventHandle;
        progressEventHandle = null;
        toRemove.remove().catch(() => {});
    }
}

async function loadLyricsText(song) {
    if (isAndroid && song?.id) {
        try {
            const offlineStatus = await getOfflineStatus(song.id);
            if (offlineStatus?.status === 'downloaded' && offlineStatus.lrcFileUri) {
                const offlineLrcUrl = Capacitor.convertFileSrc(offlineStatus.lrcFileUri);
                const offlineResponse = await window.fetch(offlineLrcUrl);
                if (offlineResponse.ok) {
                    const offlineText = await offlineResponse.text();
                    if (offlineText && offlineText.trim()) {
                        return offlineText;
                    }
                }
            }
        } catch (error) {
            console.warn('Gagal membaca LRC offline permanen, coba cache ContentSync:', error);
        }
    }

    if (!song?.lrc) {
        throw new Error('Path lirik tidak tersedia.');
    }

    if (isAndroid) {
        try {
            const res = await getLocalContent({
                type: 'lrc',
                songId: song.id,
                url: song.lrc,
                fetchIfMissing: true
            });

            if (res?.available && typeof res.content === 'string' && res.content.trim()) {
                return res.content;
            }
        } catch (error) {
            console.warn('Gagal membaca LRC dari ContentSync, coba fetch remote:', error);
        }
    }

    const targetUrl = isAndroid ? toRemoteUrl(song.lrc) : song.lrc;
    const response = await window.fetch(targetUrl);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Gagal memuat LRC`);
    }

    return response.text();
}

async function downloadSong(song) {
    if (!isAndroid) {
        return {
            started: false,
            unsupported: true,
            status: 'unsupported',
            error: 'Unduhan offline hanya tersedia di Android.'
        };
    }

    if (!song || typeof song !== 'object') {
        throw new Error('Data lagu wajib diisi.');
    }

    return ContentSync.downloadSong({ song });
}

async function cancelDownload(songId) {
    const normalizedId = songId !== undefined && songId !== null ? String(songId).trim() : '';

    if (!isAndroid) {
        return {
            cancelled: false,
            unsupported: true,
            songId: normalizedId,
            status: 'unsupported'
        };
    }

    if (!normalizedId) {
        throw new Error('songId wajib diisi.');
    }

    return ContentSync.cancelDownload({ songId: normalizedId });
}

async function removeOfflineSong(songId) {
    const normalizedId = songId !== undefined && songId !== null ? String(songId).trim() : '';

    if (!isAndroid) {
        return {
            removed: false,
            unsupported: true,
            songId: normalizedId,
            status: 'unsupported'
        };
    }

    if (!normalizedId) {
        throw new Error('songId wajib diisi.');
    }

    return ContentSync.removeOfflineSong({ songId: normalizedId });
}

async function getOfflineStatus(songId) {
    const hasSongId = songId !== undefined && songId !== null && String(songId).trim() !== '';

    if (!isAndroid) {
        if (hasSongId) {
            return { status: 'unsupported', songId: String(songId) };
        }
        return { supported: false, songs: {}, activeSongId: null };
    }

    if (hasSongId) {
        return ContentSync.getOfflineStatus({ songId: String(songId).trim() });
    }

    return ContentSync.getOfflineStatus();
}

async function getCacheStatus() {
    if (!isAndroid) {
        return { supported: false };
    }

    return ContentSync.getCacheStatus();
}

async function clearCache(includeCatalog = false) {
    if (!isAndroid) {
        return { cleared: false };
    }

    return ContentSync.clearCache({ includeCatalog: Boolean(includeCatalog) });
}

window.DaxieeContentSync = {
    isAndroid,
    toRemoteUrl,
    getCatalog,
    syncCatalog,
    getLocalContent,
    resolveCoverUrl,
    loadLyricsText,
    downloadSong,
    cancelDownload,
    removeOfflineSong,
    getOfflineStatus,
    addOfflineProgressListener,
    removeOfflineProgressListener,
    getCacheStatus,
    clearCache
};
