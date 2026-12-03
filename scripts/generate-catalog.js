import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const sourcePath = resolve('public', 'scripts', 'songs-data.js');
const outputPath = resolve('public', 'catalog.json');

const sourceCode = readFileSync(sourcePath, 'utf8');

const context = vm.createContext({});
vm.runInContext(`${sourceCode}\nthis.__SONGS__ = typeof SONGS !== 'undefined' ? SONGS : [];`, context);

const songs = context.__SONGS__;
if (!Array.isArray(songs) || songs.length === 0) {
    throw new Error('Failed to extract a non-empty SONGS array from public/scripts/songs-data.js');
}

const seenIds = new Set();
const normalizedSongs = songs.map((song, index) => {
    if (!song || typeof song !== 'object') {
        throw new Error(`Invalid song entry at index ${index}`);
    }

    const id = String(song.id || '').trim();
    const title = String(song.title || '').trim();
    const artist = String(song.artist || '').trim();
    const cover = String(song.cover || '').trim();
    const audio = String(song.audio || '').trim();
    const lrc = String(song.lrc || '').trim();
    const ready = Boolean(song.ready);

    if (!id || !title || !cover || !audio || !lrc) {
        throw new Error(`Song entry at index ${index} (${id || 'unknown'}) is missing required fields`);
    }

    if (seenIds.has(id)) {
        throw new Error(`Duplicate song id detected: ${id}`);
    }
    seenIds.add(id);

    return {
        id,
        title,
        artist,
        cover,
        audio,
        lrc,
        ready
    };
});

const catalog = {
    schemaVersion: 1,
    source: 'songs-data.js',
    count: normalizedSongs.length,
    songs: normalizedSongs
};

writeFileSync(outputPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
console.log(`Generated ${outputPath} with ${normalizedSongs.length} songs.`);
