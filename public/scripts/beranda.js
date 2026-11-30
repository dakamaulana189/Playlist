const grid = document.getElementById('song-grid');

SONGS.forEach(song => {
    const card = document.createElement(song.ready ? 'a' : 'div');
    card.className = 'song-card' + (song.ready ? '' : ' disabled');

    if (song.ready) {
        card.href = `/lirik.html?song=${song.id}&autoplay=1`;
    }
    card.innerHTML = `
    <div class="song-card-cover">
        <img src="${song.cover}" alt="${song.title}" decoding="async">
    </div>
    <p class="song-card-title">${song.title}</p>
`;

    grid.appendChild(card);
});