(function () {
    const STORAGE_KEY = 'daxieeNavHistory';
    const MAX_HISTORY = 12;
    const SCROLL_THRESHOLD = 10;
    const TOP_SHOW_OFFSET = 12;
    const HIDE_AFTER_OFFSET = 40;

    let scrollListenersBound = false;
    let lyricsScrollBoundEl = null;
    let scrollTicking = false;
    let lastWindowScrollY = 0;
    let lastLyricsScrollY = 0;

    function normalizePathKey(pathname) {
        const clean = (pathname || '/').toLowerCase();
        if (clean.endsWith('/favorit.html') || clean === '/favorit') {
            return 'favorit';
        }
        if (clean.endsWith('/lirik.html') || clean === '/lirik') {
            return 'player';
        }
        return 'beranda';
    }

    function currentEntry() {
        return {
            key: normalizePathKey(window.location.pathname),
            url: `${window.location.pathname}${window.location.search}`
        };
    }

    function readHistory() {
        try {
            const raw = sessionStorage.getItem(STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(parsed)) return [];
            return parsed.filter(item =>
                item && typeof item.key === 'string' && typeof item.url === 'string' && item.url.startsWith('/')
            );
        } catch (ignored) {
            return [];
        }
    }

    function writeHistory(list) {
        try {
            const trimmed = list.slice(-MAX_HISTORY);
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
        } catch (ignored) {
        }
    }

    function syncActiveNavLinks(pageKey) {
        document.querySelectorAll('.floating-nav-item[data-nav-page]').forEach(link => {
            const isActive = link.dataset.navPage === pageKey;
            link.classList.toggle('is-active', isActive);
            if (isActive) {
                link.setAttribute('aria-current', 'page');
            } else {
                link.removeAttribute('aria-current');
            }
        });
    }

    function setNavbarVisible(visible) {
        document.querySelectorAll('.floating-navbar').forEach(nav => {
            nav.classList.toggle('is-hidden', !visible);
        });
    }

    function handleScrollPosition(currentY, previousY) {
        const safeCurrent = Math.max(0, currentY);
        if (safeCurrent <= TOP_SHOW_OFFSET) {
            setNavbarVisible(true);
            return safeCurrent;
        }

        const delta = safeCurrent - previousY;
        if (Math.abs(delta) < SCROLL_THRESHOLD) {
            return previousY;
        }

        if (delta > 0 && safeCurrent > HIDE_AFTER_OFFSET) {
            setNavbarVisible(false);
        } else if (delta < 0) {
            setNavbarVisible(true);
        }

        return safeCurrent;
    }

    function bindLyricsScrollBehavior() {
        const lyricsScroll = document.querySelector('.right-column');
        if (!lyricsScroll || lyricsScroll === lyricsScrollBoundEl) return;
        lyricsScrollBoundEl = lyricsScroll;
        lastLyricsScrollY = Math.max(0, lyricsScroll.scrollTop || 0);
        let lyricsTicking = false;
        lyricsScroll.addEventListener('scroll', () => {
            if (lyricsTicking) return;
            lyricsTicking = true;
            window.requestAnimationFrame(() => {
                const y = Math.max(0, lyricsScroll.scrollTop || 0);
                lastLyricsScrollY = handleScrollPosition(y, lastLyricsScrollY);
                lyricsTicking = false;
            });
        }, { passive: true });
    }

    function bindScrollBehavior() {
        if (!scrollListenersBound) {
            scrollListenersBound = true;

            lastWindowScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0);

            const onWindowScroll = () => {
                if (scrollTicking) return;
                scrollTicking = true;
                window.requestAnimationFrame(() => {
                    const y = Math.max(0, window.scrollY || window.pageYOffset || 0);
                    lastWindowScrollY = handleScrollPosition(y, lastWindowScrollY);
                    scrollTicking = false;
                });
            };

            window.addEventListener('scroll', onWindowScroll, { passive: true });
        }

        bindLyricsScrollBehavior();
    }

    function recordCurrentPage() {
        const entry = currentEntry();
        syncActiveNavLinks(entry.key);
        setNavbarVisible(true);
        lastWindowScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0);
        const lyricsScroll = document.querySelector('.right-column');
        if (lyricsScroll) {
            lastLyricsScrollY = Math.max(0, lyricsScroll.scrollTop || 0);
        }

        let history = readHistory();
        if (entry.key === 'beranda') {
            history = [entry];
            writeHistory(history);
            return;
        }

        const last = history[history.length - 1];
        if (last && last.key === entry.key) {
            history[history.length - 1] = entry;
            writeHistory(history);
            return;
        }

        const existingIndex = history.findIndex(item => item.key === entry.key);
        if (existingIndex >= 0) {
            history = history.slice(0, existingIndex + 1);
            history[history.length - 1] = entry;
        } else {
            history.push(entry);
        }

        writeHistory(history);
    }

    function goBack() {
        const entry = currentEntry();
        if (entry.key === 'beranda') {
            return false;
        }

        let history = readHistory();
        while (history.length > 0 && history[history.length - 1].key === entry.key) {
            history.pop();
        }

        const target = history[history.length - 1];
        if (target && target.url && target.key !== entry.key) {
            writeHistory(history);
            if (window.DaxieeRouter && typeof window.DaxieeRouter.navigate === 'function') {
                window.DaxieeRouter.navigate(target.url);
            } else {
                window.location.href = target.url;
            }
            return true;
        }

        writeHistory([{ key: 'beranda', url: '/index.html' }]);
        if (window.DaxieeRouter && typeof window.DaxieeRouter.navigate === 'function') {
            window.DaxieeRouter.navigate('/index.html');
        } else {
            window.location.href = '/index.html';
        }
        return true;
    }

    window.DaxieeNav = {
        getCurrentPage: () => currentEntry().key,
        goBack,
        syncActiveNavLinks,
        setNavbarVisible,
        recordCurrentPage,
        rebindScroll: bindScrollBehavior
    };

    recordCurrentPage();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindScrollBehavior, { once: true });
    } else {
        bindScrollBehavior();
    }
    window.addEventListener('pageshow', () => {
        recordCurrentPage();
        bindScrollBehavior();
    });
})();
