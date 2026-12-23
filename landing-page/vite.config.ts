import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// @ts-expect-error plain JS module shared with the serverless function
import { handleChat } from './server/chatHandler.mjs';

// Dev-time /api/chat proxy so the OpenRouter key stays server-side (read from git-ignored .env).
function openRouterChatProxy(env: Record<string, string>): Plugin {
  return {
    name: 'eira-openrouter-chat-proxy',
    configureServer(server) {
      server.middlewares.use('/api/chat', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'method_not_allowed' }));
          return;
        }
        let raw = '';
        req.on('data', (chunk: Buffer) => {
          raw += chunk;
          if (raw.length > 20_000) req.destroy();
        });
        req.on('end', async () => {
          let body: unknown = null;
          try {
            body = JSON.parse(raw);
          } catch {
            body = null;
          }
          const { status, json } = await handleChat(body, req.socket.remoteAddress ?? '', {
            apiKey: env.OPENROUTER_API_KEY,
            model: env.OPENROUTER_MODEL,
          });
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(json));
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const soccerOnly = process.env.VITE_SOCCER_ONLY === 'true';
  return {
    base: process.env.VITE_BASE_PATH || '/',
    plugins: [react(), tailwindcss(), openRouterChatProxy(env)],
    build: {
      rollupOptions: {
        input: soccerOnly
          ? {
              main: fileURLToPath(new URL('./index.html', import.meta.url)),
              storyTest: fileURLToPath(new URL('./story-test.html', import.meta.url)),
              soccer: fileURLToPath(new URL('./soccer.html', import.meta.url)),
            }
          : {
              main: fileURLToPath(new URL('./index.html', import.meta.url)),
              storyTest: fileURLToPath(new URL('./story-test.html', import.meta.url)),
              soccer: fileURLToPath(new URL('./soccer.html', import.meta.url)),
              maze: fileURLToPath(new URL('./maze.html', import.meta.url)),
              sumo: fileURLToPath(new URL('./sumo.html', import.meta.url)),
            },
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-three': ['three'],
            'vendor-motion': ['framer-motion'],
          },
        },
      },
    },
    server: {
      host: true,
      allowedHosts: true,
    },
  };
});
