// ts-loader.js - Enables <script type="text/typescript"> support in browser

(function () {
    // Check if TypeScript compiler is loaded
    if (typeof ts === 'undefined') {
        console.error('TypeScript compiler (ts) not found. Make sure typescript.js is included.');
        return;
    }

    // Function to compile and execute TypeScript
    async function runTypeScript() {
        const scripts = document.querySelectorAll('script[type="text/typescript"]');

        for (const script of scripts) {
            if (script.dataset.compiled) continue; // Skip if already compiled

            try {
                let tsCode = '';
                if (script.src) {
                    const response = await fetch(script.src);
                    if (!response.ok) throw new Error(`Failed to load ${script.src}: ${response.statusText}`);
                    tsCode = await response.text();
                } else {
                    tsCode = script.textContent;
                }

                if (!tsCode.trim()) continue;

                const jsCode = ts.transpile(tsCode, {
                    target: ts.ScriptTarget.ES2020,
                    module: ts.ModuleKind.None
                });

                // Create a new script element with the compiled JS
                const newScript = document.createElement('script');
                newScript.textContent = jsCode;
                document.body.appendChild(newScript);

                script.dataset.compiled = "true";
                console.log('Compiled and executed TypeScript:', script.src || 'inline');
            } catch (e) {
                console.error('Error compiling TypeScript:', e);
            }
        }
    }

    // Run on load
    window.addEventListener('DOMContentLoaded', runTypeScript);

    // Export globally for manual triggering (e.g. dynamic content)
    window.runTypeScript = runTypeScript;
})();
