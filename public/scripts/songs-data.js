const SONGS = [
    {
        id: 'perfect',
        title: 'Perfect',
        artist: 'Ed Sheeran',
        cover: '/icon_music/perfect.svg',
        audio: '/asset_music/perfect.mp3',
        lrc: '/asset_lyrics/perfect.lrc',
        ready: true
    },
    {
        id: 'merry-christmas-please-dont-call',
        title: 'Merry Christmas Please Don\'t Call',
        artist: 'Bleachers',
        cover: '/icon_music/don\'t-call.svg',
        audio: '/asset_music/don\'t-call.mp3',
        lrc: '/asset_lyrics/don\'t-call.lrc',
        ready: true
    },
    {
        id: 'i-miss-you',
        title: 'I Miss You',
        artist: 'Alex Crichton',
        cover: '/icon_music/i-miss-you.svg',
        audio: '/asset_music/i-miss-you.mp3',
        lrc: '/asset_lyrics/i-miss-you.lrc',
        ready: true
    },
    {
        id: 'the-1975-about-you',
        title: 'The 1975 - About You',
        artist: 'The 1975',
        cover: '/icon_music/about-you.svg',
        audio: '/asset_music/about-you.mp3',
        lrc: '/asset_lyrics/about-you.lrc',
        ready: true
    },
    {
        id: 'shape-of-my-heart',
        title: 'Shape Of My Heart',
        artist: 'Backstreet Boys',
        cover: '/icon_music/shape-of-my-heart.svg',
        audio: '/asset_music/Shape-Of-My-Heart.mp3',
        lrc: '/asset_lyrics/Shape-of-My-Heart.lrc',
        ready: true
    },
    {
        id: 'purple',
        title: 'Purple',
        artist: 'Olivia Rodrigo',
        cover: '/icon_music/purple.svg',
        audio: '/asset_music/purple.mp3',
        lrc: '/asset_lyrics/purple.lrc',
        ready: true
    },
    {
        id: 'hannah-montana',
        title: 'Hannah Montana',
        artist: 'Rex Orange County',
        cover: '/icon_music/Hannah Montana.svg',
        audio: '/asset_music/Hannah Montana.mp3',
        lrc: '/asset_lyrics/Hannah Montana.lrc',
        ready: true
    },
    {
        id: 'birds-call-your-name',
        title: 'Birds Call Your Name',
        artist: 'Nicole Rossi',
        cover: '/icon_music/Birds Call Your Name.svg',
        audio: '/asset_music/Birds Call Your Name.mp3',
        lrc: '/asset_lyrics/Birds Call Your Name.lrc',
        ready: true
    },
    {
        id: 'tulus-jatuh-suka',
        title: 'Tulus - Jatuh Suka',
        artist: 'Tulus',
        cover: '/icon_music/jatuh-suka-tulus.svg',
        audio: '/asset_music/jatuh-suka-tulus.mp3',
        lrc: '/asset_lyrics/jatuh-suka-tulus.lrc',
        ready: true
    },
    {
        id: 'tulus-teh-hijau',
        title: 'Tulus - Teh Hijau',
        artist: 'Tulus',
        cover: '/icon_music/teh-hijau-tulus.svg',
        audio: '/asset_music/teh-hijau-tulus.mp3',
        lrc: '/asset_lyrics/teh-hijau-tulus.lrc',
        ready: true
    },
    {
        id: 'monokrom',
        title: 'Tulus - Monokrom',
        artist: 'Tulus',
        cover: '/icon_music/monokrom.svg',
        audio: '/asset_music/monokrom.mp3',
        lrc: '/asset_lyrics/monokrom.lrc',
        ready: true
    },
    {
        id: 'bergema-sampai-selamanya',
        title: 'Bergema Sampai Selamanya',
        artist: 'Nadhif Basalamah',
        cover: '/icon_music/nadhif.svg',
        audio: '/asset_music/bergema-sampai-selamanya.mp3',
        lrc: '/asset_lyrics/bergema-sampai-selamanya.lrc',
        ready: true
    },
    {
        id: 'penjaga-hati',
        title: 'Penjaga Hati',
        artist: 'Nadhif Basalamah',
        cover: '/icon_music/nadhif.svg',
        audio: '/asset_music/penjaga-hati.mp3',
        lrc: '/asset_lyrics/penjaga-hati.lrc',
        ready: true
    },
    {
        id: 'kota-ini-tak-sama-tanpamu',
        title: 'Kota Ini Tak Sama Tanpamu',
        artist: 'Nadhif Basalamah',
        cover: '/icon_music/nadhif.svg',
        audio: '/asset_music/kota-ini-tak-sama-tanpamu.mp3',
        lrc: '/asset_lyrics/kota-ini-tak-sama-tanpamu.lrc',
        ready: true
    },
    {
        id: 'kita-lewati-berdua',
        title: 'Kita Lewati Berdua',
        artist: 'Overnight',
        cover: '/icon_music/kita-lewati-berdua.svg',
        audio: '/asset_music/kita-lewati-berdua.mp3',
        lrc: '/asset_lyrics/kita-lewati-berdua.lrc',
        ready: true
    },
    {
        id: 'everything-u-are',
        title: 'Everything U Are',
        artist: 'Hindia',
        cover: '/icon_music/everything-u-are.svg',
        audio: '/asset_music/everything-u-are.mp3',
        lrc: '/asset_lyrics/everything-u-are.lrc',
        ready: true
    },
    {
        id: 'masa-ini-nanti-dan-masa-indah-lainnya',
        title: 'Masa Ini Nanti Dan Masa Indah Lainnya',
        artist: 'Nuca',
        cover: '/icon_music/Masa-ini-Nanti-dan-Masa-Indah-Lainnya.svg',
        audio: '/asset_music/Masa-ini-Nanti-dan-Masa-Indah-Lainnya.mp3',
        lrc: '/asset_lyrics/Masa-ini-Nanti-dan-Masa-Indah-Lainnya.lrc',
        ready: true
    },
    {
        id: 'pulang',
        title: 'Pulang',
        artist: 'For Revenge',
        cover: '/icon_music/pulang.svg',
        audio: '/asset_music/Pulang.mp3',
        lrc: '/asset_lyrics/pulang.lrc',
        ready: true
    },
    {
        id: 'sadrah',
        title: 'Sadrah',
        artist: 'For Revenge',
        cover: '/icon_music/sadrah.svg',
        audio: '/asset_music/sadrah.mp3',
        lrc: '/asset_lyrics/sadrah.lrc',
        ready: true
    },
    {
        id: 'jakarta-hari-ini',
        title: 'Jakarta Hari Ini',
        artist: 'For Revenge',
        cover: '/icon_music/jakarta-hari-ini.svg',
        audio: '/asset_music/Jakarta Hari Ini.mp3',
        lrc: '/asset_lyrics/Jakarta Hari Ini.lrc',
        ready: true
    },
    {
        id: 'serana',
        title: 'Serana',
        artist: 'For Revenge',
        cover: '/icon_music/serana.svg',
        audio: '/asset_music/serana.mp3',
        lrc: '/asset_lyrics/serana.lrc',
        ready: true
    },
    {
        id: 'hingga-tua-bersamamu',
        title: 'Hingga Tua Bersamamu',
        artist: 'Rizky Febian',
        cover: '/icon_music/hingga-tua-bersamamu.svg',
        audio: '/asset_music/hingga-tua-bersamamu.mp3',
        lrc: '/asset_lyrics/hingga-tua-bersama.lrc',
        ready: true
    },
    {
        id: 'alamak',
        title: 'Alamak',
        artist: 'Rizky Febian',
        cover: '/icon_music/alamak.svg',
        audio: '/asset_music/alamak.mp3',
        lrc: '/asset_lyrics/alamak.lrc',
        ready: true
    },
    {
        id: 'ku-buat-mau',
        title: 'Ku Buat Mau',
        artist: 'CJR',
        cover: '/icon_music/ku buat mau.svg',
        audio: '/asset_music/ku buat mau.mp3',
        lrc: '/asset_lyrics/ku buat mau.lrc',
        ready: true
    },
    {
        id: 'typeku',
        title: 'typeku',
        artist: 'Fani Rahmansyah',
        cover: '/icon_music/typeku.svg',
        audio: '/asset_music/typeku.mp3',
        lrc: '/asset_lyrics/typeku.lrc',
        ready: true
    },
    {
        id: 'karena-kamu',
        title: 'Karena Kamu',
        artist: 'Geisha',
        cover: '/icon_music/Karena Kamu.svg',
        audio: '/asset_music/Karena Kamu.mp3',
        lrc: '/asset_lyrics/Karena Kamu.lrc',
        ready: true
    },
    {
        id: 'bangun-cinta',
        title: 'Bangun Cinta',
        artist: '3 Composers',
        cover: '/icon_music/bangun cinta.jpg',
        audio: '/asset_music/bangun cinta.mp3',
        lrc: '/asset_lyrics/bangun cinta.lrc',
        ready: true
    },
    {
        id: 'separuh-aku',
        title: 'Separuh Aku',
        artist: 'Noah',
        cover: '/icon_music/separuh aku.jpg',
        audio: '/asset_music/separuh aku.mp3',
        lrc: '/asset_lyrics/separuh aku.lrc',
        ready: true
    },
    {
        id: 'bila-kau-tak-disampingku',
        title: 'Bila Kau Tak Disampingku',
        artist: 'Sheila On 7',
        cover: '/icon_music/bila kau tak disampingku.svg',
        audio: '/asset_music/bila kau tak disampingku.mp3',
        lrc: '/asset_lyrics/bila kau tak disampingku.lrc',
        ready: true
    },
    {
        id: 'kita',
        title: 'Kita',
        artist: 'Sheila On 7',
        cover: '/icon_music/sheila on 7.svg',
        audio: '/asset_music/kita.mp3',
        lrc: '/asset_lyrics/kita.lrc',
        ready: true
    },
    {
        id: 'dan',
        title: 'Dan',
        artist: 'Sheila On 7',
        cover: '/icon_music/sheila on 7.svg',
        audio: '/asset_music/dan.mp3',
        lrc: '/asset_lyrics/dan.lrc',
        ready: true
    },
    {
        id: 'jap',
        title: 'J.A.P',
        artist: 'Sheila On 7',
        cover: '/icon_music/sheila on 7.svg',
        audio: '/asset_music/jap.mp3',
        lrc: '/asset_lyrics/JAP.lrc',
        ready: true
    },
    {
        id: 'memori-baik',
        title: 'Memori Baik',
        artist: 'Sheila On 7',
        cover: '/icon_music/Memori Baik.jpg',
        audio: '/asset_music/Memori Baik.mp3',
        lrc: '/asset_lyrics/Memori Baik.lrc',
        ready: true
    },
    {
        id: 'negoro-angin',
        title: 'Negoro Angin',
        artist: 'Denny Caknan',
        cover: '/icon_music/negoro-angin.svg',
        audio: '/asset_music/negoro angin.mp3',
        lrc: '/asset_lyrics/negoro angin.lrc',
        ready: true
    },

];