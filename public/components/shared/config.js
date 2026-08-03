window.CONFIG = {
    API_URL: window.CONFIG?.API_URL || window.location.origin,
};

window.AppNavigation = window.AppNavigation || {};
window.AppNavigation.returnUrlParam = window.AppNavigation.returnUrlParam || 'returnUrl';

(function initReturnUrlNavigation() {
    const PARAM_NAME = window.AppNavigation.returnUrlParam;

    function getCurrentReturnUrl() {
        const url = new URL(window.location.href);
        url.searchParams.delete(PARAM_NAME);
        return `${url.pathname}${url.search}${url.hash}`;
    }

    function shouldSkipLink(link, event) {
        if (!link) return true;
        if (event.defaultPrevented || event.button !== 0) return true;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return true;
        if (link.target && link.target !== '_self') return true;
        if (link.hasAttribute('download')) return true;
        if (link.id === 'nav-back' || link.dataset.skipReturnUrl === 'true') return true;
        if (!link.getAttribute('href')) return true;

        return false;
    }

    function resolveLinkUrl(link) {
        const rawHref = link.getAttribute('href');
        if (rawHref.startsWith('#')) return null;
        if (/^(?:javascript|mailto|tel):/i.test(rawHref)) return null;

        try {
            return new URL(rawHref, window.location.href);
        } catch (error) {
            return null;
        }
    }

    function isPageNavigation(url) {
        const lastSegment = url.pathname.split('/').pop() || '';
        if (!lastSegment || url.pathname.endsWith('/')) return true;
        if (lastSegment.endsWith('.html')) return true;
        return !lastSegment.includes('.');
    }

    function withReturnUrl(href, returnUrl = getCurrentReturnUrl()) {
        const url = resolveUrl(href);
        if (!url || url.origin !== window.location.origin) return href;
        if (!isPageNavigation(url)) return href;
        if (url.searchParams.has(PARAM_NAME)) return `${url.pathname}${url.search}${url.hash}`;

        url.searchParams.set(PARAM_NAME, returnUrl);
        return `${url.pathname}${url.search}${url.hash}`;
    }

    function resolveUrl(href) {
        if (!href || href.startsWith('#')) return null;
        if (/^(?:javascript|mailto|tel):/i.test(href)) return null;

        try {
            return new URL(href, window.location.href);
        } catch (error) {
            return null;
        }
    }

    window.AppNavigation.withReturnUrl = window.AppNavigation.withReturnUrl || withReturnUrl;
    window.AppNavigation.currentReturnUrl = window.AppNavigation.currentReturnUrl || getCurrentReturnUrl;

    document.addEventListener('click', (event) => {
        const link = event.target.closest?.('a[href]');
        if (shouldSkipLink(link, event)) return;

        const url = resolveLinkUrl(link);
        if (!url || url.origin !== window.location.origin) return;
        if (!isPageNavigation(url)) return;
        if (url.pathname === window.location.pathname && !url.search && url.hash) return;
        if (url.searchParams.has(PARAM_NAME)) return;

        link.href = withReturnUrl(link.getAttribute('href'));
    });
})();

(function loadGlobalToasts() {
    if (window.AppToasts || document.querySelector('script[data-global-toasts]')) return;

    function loadToastsScript() {
        if (window.AppToasts || document.querySelector('script[data-global-toasts]')) return;

        const script = document.createElement('script');
        script.src = '/components/shared/toast-notifications.js';
        script.async = false;
        script.dataset.globalToasts = 'true';
        document.head.appendChild(script);
    }

    if (window.appSocketClient || document.querySelector('script[src="/components/shared/socket-client.js"]')) {
        loadToastsScript();
        return;
    }

    const socketScript = document.createElement('script');
    socketScript.src = '/components/shared/socket-client.js';
    socketScript.async = false;
    socketScript.addEventListener('load', loadToastsScript, { once: true });
    socketScript.addEventListener('error', loadToastsScript, { once: true });
    document.head.appendChild(socketScript);
})();

(function initTwentyOneThirtySevenModal() {
    const TARGET_HOUR = 20;
    const TARGET_MINUTE = 38;
    const GIF_SRC = '/assets/2137.gif';
    const MODAL_ID = 'twenty-one-thirty-seven-modal';

    let lastShownKey = null;

    function closeModal() {
        const modal = document.getElementById(MODAL_ID);
        if (modal) {
            modal.remove();
        }
        document.removeEventListener('keydown', handleEscape);
    }

    function handleEscape(event) {
        if (event.key === 'Escape') {
            closeModal();
        }
    }

    function showModal() {
        if (document.getElementById(MODAL_ID)) {
            return;
        }

        const modal = document.createElement('div');
        modal.id = MODAL_ID;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.style.cssText = [
            'position:fixed',
            'inset:0',
            'z-index:2147483647',
            'display:flex',
            'align-items:center',
            'justify-content:center',
            'padding:24px',
            'background:rgba(0,0,0,0.88)',
            'box-sizing:border-box',
        ].join(';');

        const image = document.createElement('img');
        image.src = GIF_SRC;
        image.alt = '21:37';
        image.style.cssText = [
            'max-width:min(100%,1100px)',
            'max-height:90vh',
            'object-fit:contain',
            'border-radius:8px',
            'box-shadow:0 24px 80px rgba(0,0,0,0.65)',
        ].join(';');

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.setAttribute('aria-label', 'Zamknij');
        closeButton.textContent = 'x';
        closeButton.style.cssText = [
            'position:absolute',
            'top:18px',
            'right:18px',
            'width:44px',
            'height:44px',
            'border:0',
            'border-radius:50%',
            'background:rgba(255,255,255,0.92)',
            'color:#111',
            'font:32px/40px Arial,sans-serif',
            'cursor:pointer',
        ].join(';');

        closeButton.addEventListener('click', closeModal);
        modal.addEventListener('click', (event) => {
            if (event.target === modal) {
                closeModal();
            }
        });

        modal.append(image, closeButton);
        document.body.appendChild(modal);
        document.addEventListener('keydown', handleEscape);
    }

    function checkTime() {
        const now = new Date();
        const shownKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()} ${now.getHours()}:${now.getMinutes()}`;

        if (
            now.getHours() === TARGET_HOUR &&
            now.getMinutes() === TARGET_MINUTE &&
            lastShownKey !== shownKey
        ) {
            lastShownKey = shownKey;
            showModal();
        }
    }

    function startChecker() {
        checkTime();
        window.setInterval(checkTime, 60 * 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startChecker, { once: true });
    } else {
        startChecker();
    }
})();
