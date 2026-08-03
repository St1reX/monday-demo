// Highlight product from URL parameter - shared script
(function () {
    function ensureHighlightStyles() {
        if (document.getElementById('shared-row-highlight-style')) return;
        const style = document.createElement('style');
        style.id = 'shared-row-highlight-style';
        style.textContent = `
            tr.row-flash-highlight,
            tr.row-flash-highlight > td {
                animation: rowFlashHighlight 2.4s ease-in-out 0s 3;
            }

            @keyframes rowFlashHighlight {
                0%, 100% { background-color: transparent; }
                18%, 55% { background-color: #fef3c7; }
            }
        `;
        document.head.appendChild(style);
    }

    function escapeCssValue(value) {
        if (window.CSS?.escape) return CSS.escape(String(value));
        return String(value).replace(/["\\]/g, '\\$&');
    }

    function flashRow(row) {
        ensureHighlightStyles();
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.classList.remove('row-flash-highlight');
        void row.offsetWidth;
        row.classList.add('row-flash-highlight');
        setTimeout(() => row.classList.remove('row-flash-highlight'), 7600);
    }

    function highlightProduct() {
        const urlParams = new URLSearchParams(window.location.search);
        const highlightId = urlParams.get('highlight');

        if (!highlightId) return;

        console.log('[HIGHLIGHT] Looking for:', highlightId);

        let attempts = 0;
        const maxAttempts = 10;

        function tryHighlight() {
            attempts++;
            console.log(`[HIGHLIGHT] Attempt ${attempts}/${maxAttempts}`);

            // Try multiple selection strategies
            let row = null;

            // Strategy 1: data-order-id attribute (Braki pages)
            const escapedHighlightId = escapeCssValue(highlightId);
            row =
                document.querySelector(`tr[data-order-id="${escapedHighlightId}"]`) ||
                document.querySelector(`tr[data-id="${escapedHighlightId}"]`);

            // Strategy 2: Search in <code> tags (SKU numbers are often in code tags)
            if (!row) {
                const codeTags = document.querySelectorAll('code');
                for (const code of codeTags) {
                    const codeText = (code.textContent || code.innerText || '').trim();
                    if (codeText === highlightId || codeText.includes(highlightId)) {
                        row = code.closest('tr');
                        if (row) {
                            console.log('[HIGHLIGHT] Found in <code> tag');
                            break;
                        }
                    }
                }
            }

            // Strategy 3: Search all table cells for exact SKU match
            if (!row) {
                const cells = document.querySelectorAll('td');
                for (const cell of cells) {
                    const cellText = (cell.textContent || cell.innerText || '').trim();
                    // Check for exact match or "SKU" pattern
                    if (cellText === highlightId ||
                        cellText.includes(`SKU: ${highlightId}`) ||
                        cellText.includes(highlightId)) {
                        row = cell.closest('tr');
                        if (row) {
                            console.log('[HIGHLIGHT] Found in cell');
                            break;
                        }
                    }
                }
            }

            // Strategy 4: Search all rows for any text containing the highlight ID
            if (!row) {
                const rows = document.querySelectorAll('table tbody tr, table tr');
                for (const r of rows) {
                    const text = (r.textContent || r.innerText || '');
                    if (text.includes(highlightId)) {
                        row = r;
                        console.log('[HIGHLIGHT] Found in row text');
                        break;
                    }
                }
            }

            if (row) {
                flashRow(row);
                console.log('[HIGHLIGHT] Found and highlighted:', highlightId);
            } else if (attempts < maxAttempts) {
                // Retry after delay (table might still be loading)
                setTimeout(tryHighlight, 500);
            } else {
                console.log('[HIGHLIGHT] Product not found after', maxAttempts, 'attempts:', highlightId);
            }
        }

        // Start after initial delay to let page load
        setTimeout(tryHighlight, 800);
    }

    // Run on page load
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', highlightProduct);
    } else {
        highlightProduct();
    }
})();
