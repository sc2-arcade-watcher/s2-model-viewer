import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// wf_sc2_server: the model index, the game files, and the viewer engine from
// its --web-root. https://vite.dev/config/server-options#server-proxy
const server = process.env.SC2_SERVER ?? 'http://127.0.0.1:8081';

export default defineConfig({
    plugins: [vue(), tailwindcss()],
    // Not `assets`, which is what every game path starts with.
    build: { assetsDir: 'app' },
    server: { proxy: { '/v1': server, '/whiteout-js-viewer': server } },
});
