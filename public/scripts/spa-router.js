(function () {
    'use strict';

    if (window.DaxieeRouter) {
        return;
    }

    const isNativeAndroid = Boolean(window.DaxieeNativePlayer && window.DaxieeNativePlayer.isAndroid);
    if (isNativeAndroid) {
        return;
    }

    const htmlCache = new Map();
    const loadedScripts = new Set();
    let isNavigating = false;
    let activeCleanup = null;

    const ROUTE_META = {
        beranda: {
            script: '/scripts/beranda.js',
            styles: ['/styles/style.css', '/styles/navbar.css', '/styles/beranda.css']
        },
        favorit: {
            script: '/scripts/favorit.js',
            styles: ['/styles/style.css', '/styles/navbar.css', '/styles/beranda.css', '/styles/favorit.css']
        },
        player: {
            script: '/scripts/script.js',
            styles: ['/styles/style.css', '/styles/navbar.css']
        }
    };

    // Track scripts already present in the initial document
    document.querySelectorAll('script[src]').forEach(el => {
        try {
            const path = new URL(el.getAttribute('src'), window.location.origin).pathname;
            loadedScripts.add(path);
        } catch (ignored) {
        }
    });

    function getRouteKey(pathname) {
        const clean = (pathname || '/').toLowerCase();
        if (clean === '/favorit.html' || clean === '/favorit' || clean.endsWith('/favorit.html')) {
            return 'favorit';
        }
        if (clean === '/lirik.html' || clean === '/lirik' || clean.endsWith('/lirik.html')) {
            return 'player';
        }
        if (clean === '/' || clean === '/index.html' || clean.endsWith('/index.html')) {
            return 'beranda';
        }
        return null;
    }

    function normalizeUrl(rawUrl) {
        try {
            const parsed = new URL(rawUrl, window.location.origin);
            if (parsed.origin !== window.location.origin) return null;
            const routeKey = getRouteKey(parsed.pathname);
            if (!routeKey) return null;
            return {
                url: `${parsed.pathname}${parsed.search}${parsed.hash}`,
                pathname: parsed.pathname,
                search: parsed.search,
                hash: parsed.hash,
                routeKey
            };
        } catch (ignored) {
            return null;
        }
    }

    function setPageCleanup(fn) {
        activeCleanup = typeof fn === 'function' ? fn : null;
    }

    function runCleanup() {
        if (typeof activeCleanup === 'function') {
            try {
                activeCleanup();
            } catch (error) {
                console.error('DaxieeRouter cleanup error:', error);
            }
            activeCleanup = null;
        }
    }

    function ensureStylesheets(styles) {
        const existing = new Set();
        document.querySelectorAll('link[rel="stylesheet"]').forEach(link => {
            try {
                existing.add(new URL(link.getAttribute('href'), window.location.origin).pathname);
            } catch (ignored) {
            }
        });

        const promises = [];
        styles.forEach(href => {
            if (existing.has(href)) return;
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            const p = new Promise(resolve => {
                link.addEventListener('load', resolve, { once: true });
                link.addEventListener('error', resolve, { once: true });
            });
            document.head.appendChild(link);
            promises.push(p);
        });

        return promises.length > 0 ? Promise.all(promises) : Promise.resolve();
    }

    function ensureScript(src) {
        if (loadedScripts.has(src)) {
            return Promise.resolve();
        }
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.async = false;
            script.addEventListener('load', () => {
                loadedScripts.add(src);
                resolve();
            }, { once: true });
            script.addEventListener('error', (err) => {
                reject(err);
            }, { once: true });
            document.head.appendChild(script);
        });
    }

    async function fetchPageHtml(pathname) {
        const cacheKey = pathname === '/' ? '/index.html' : pathname;
        if (htmlCache.has(cacheKey)) {
            return htmlCache.get(cacheKey);
        }
        const response = await fetch(cacheKey, { credentials: 'same-origin' });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} saat memuat ${cacheKey}`);
        }
        const html = await response.text();
        htmlCache.set(cacheKey, html);
        return html;
    }

    function swapBodyContent(parsedDoc) {
        const persistentAudio = document.getElementById('daxiee-persistent-audio');
        const hasMiniPlayerClass = document.body.classList.contains('has-mini-player');

        // Remove all non-persistent children from document.body
        Array.from(document.body.children).forEach(child => {
            if (child === persistentAudio) return;
            child.remove();
        });

        // Copy body classes from target page
        document.body.className = parsedDoc.body.className || '';
        if (hasMiniPlayerClass && (document.body.classList.contains('beranda-page') || document.body.classList.contains('favorites-page'))) {
            document.body.classList.add('has-mini-player');
        }

        // Move target page visual nodes into document.body (skip scripts and any duplicate <audio> elements)
        const fragment = document.createDocumentFragment();
        Array.from(parsedDoc.body.children).forEach(child => {
            const tag = child.tagName ? child.tagName.toLowerCase() : '';
            if (tag === 'script' || tag === 'audio') return;
            fragment.appendChild(document.importNode(child, true));
        });

        if (persistentAudio) {
            document.body.insertBefore(fragment, persistentAudio);
        } else {
            document.body.appendChild(fragment);
        }
    }

    function callPageInitializer(routeKey) {
        const registry = window.DaxieePageInit || {};
        const fn = registry[routeKey];
        if (typeof fn === 'function') {
            fn();
        }
    }

    async function navigate(rawUrl, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const target = normalizeUrl(rawUrl);
        if (!target) {
            window.location.href = rawUrl;
            return false;
        }

        const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (!opts.force && !opts.fromPopState && currentFull === target.url) {
            return true;
        }

        if (isNavigating) {
            return false;
        }

        isNavigating = true;
        try {
            const meta = ROUTE_META[target.routeKey];
            const [html] = await Promise.all([
                fetchPageHtml(target.pathname),
                ensureStylesheets(meta.styles)
            ]);

            const parser = new DOMParser();
            const parsedDoc = parser.parseFromString(html, 'text/html');

            // 1. Cleanup previous view listeners/timers BEFORE swapping DOM
            runCleanup();

            // 2. Update browser history (unless navigating via back/forward popstate)
            if (!opts.fromPopState) {
                if (opts.replace) {
                    window.history.replaceState({ daxieeSpa: true, url: target.url }, '', target.url);
                } else {
                    window.history.pushState({ daxieeSpa: true, url: target.url }, '', target.url);
                }
            }

            // 3. Swap title and body DOM while keeping #daxiee-persistent-audio alive
            document.title = parsedDoc.title || 'Playlist - By Dexy';
            swapBodyContent(parsedDoc);

            // 4. Sync navigation history & navbar active state
            if (window.DaxieeNav) {
                if (typeof window.DaxieeNav.recordCurrentPage === 'function') {
                    window.DaxieeNav.recordCurrentPage();
                } else if (typeof window.DaxieeNav.syncActiveNavLinks === 'function') {
                    window.DaxieeNav.syncActiveNavLinks(target.routeKey);
                }
                if (typeof window.DaxieeNav.rebindScroll === 'function') {
                    window.DaxieeNav.rebindScroll();
                }
            }

            // 5. Scroll to top on new view
            window.scrollTo({ top: 0, behavior: 'auto' });

            // 6. Load target page script once (if not loaded yet), then invoke its initializer
            await ensureScript(meta.script);
            callPageInitializer(target.routeKey);

            return true;
        } catch (error) {
            console.error('DaxieeRouter navigation fallback ke reload penuh:', error);
            window.location.href = target.url;
            return false;
        } finally {
            isNavigating = false;
        }
    }

    // Intercept internal link clicks for SPA-style navigation
    document.addEventListener('click', (event) => {
        if (event.defaultPrevented) return;
        if (event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        const link = event.target.closest('a[href]');
        if (!link) return;
        if (link.hasAttribute('download')) return;
        if (link.target && link.target !== '_self') return;

        const rawHref = link.getAttribute('href');
        if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
            return;
        }

        const target = normalizeUrl(link.href);
        if (!target) return;

        event.preventDefault();
        navigate(target.url);
    });

    // Browser Back / Forward support without stopping audio
    window.addEventListener('popstate', () => {
        const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        navigate(currentUrl, { fromPopState: true, force: true });
    });

    // Ensure initial history entry carries state marker
    try {
        const initialUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (!window.history.state || !window.history.state.daxieeSpa) {
            window.history.replaceState({ daxieeSpa: true, url: initialUrl }, '', initialUrl);
        }
    } catch (ignored) {
    }

    window.DaxieeRouter = {
        navigate,
        setPageCleanup,
        getRouteKey,
        normalizeUrl
    };
})();
