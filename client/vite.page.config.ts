import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Folds the script and styles into index.html, so the game is a single file. */
const oneFile: Plugin = {
  name: 'one-file',
  enforce: 'post',
  generateBundle(_o, bundle) {
    const html = bundle['index.html'];
    if (html?.type !== 'asset') return;
    let css = '';
    let js = '';
    for (const [name, f] of Object.entries(bundle)) {
      if (f.type === 'chunk') js += f.code;
      else if (name.endsWith('.css')) css += f.source;
      if (f !== html) delete bundle[name];
    }
    html.source = String(html.source)
      .replace(/<script type="module"[^>]*><\/script>/, '')
      .replace(/<link rel="(stylesheet|icon|modulepreload)"[^>]*>/g, '')
      .replace('</title>', '</title><meta name="claude:search" content="Teen Patti (Indian Poker, 3-card poker) with friends online or against computer players, with virtual chips only, plus Andar Bahar against the dealer. One person opens a table, friends join from the list or with a code. Bet blind or seen, ask for side shows, show and climb a leaderboard. A wine velvet oval table in a dark room, with black and gold cards. Works on phones and desktops.">')
      .replace('</head>', () => `<style>${css}</style></head>`)
      .replace('</body>', () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script></body>`);
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), oneFile],
  define: { 'import.meta.env.VITE_PAGE': '"1"', 'import.meta.env.VITE_ONLINE_URL': JSON.stringify(process.env.ONLINE_URL ?? ''), 'import.meta.env.VITE_PAGE_URL': JSON.stringify(process.env.PAGE_URL ?? '') },
  publicDir: false,
  build: { outDir: 'dist-page', assetsInlineLimit: 1e7, modulePreload: false },
  resolve: {
    alias: [
      { find: /^\.\/socket$/, replacement: at('src/solo/socket.ts') },
      { find: '../lib/bots', replacement: at('src/solo/socket.ts') },
      { find: 'node:crypto', replacement: at('src/solo/crypto.ts') },
    ],
  },
});
