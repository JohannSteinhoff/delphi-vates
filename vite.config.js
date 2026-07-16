import { defineConfig } from 'vite';

// Kalshi rejects any request carrying an Origin header (403), so browser
// calls must go through this proxy in dev. In production the frontend reads
// Firestore instead — the poller is the only thing that talks to platforms.
const stripOrigin = (proxy) => {
  proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
};

const apiProxy = (target, prefix) => ({
  target,
  changeOrigin: true,
  rewrite: (path) => path.replace(prefix, ''),
  configure: stripOrigin,
});

export default defineConfig({
  server: {
    proxy: {
      '/api/kalshi': apiProxy('https://api.elections.kalshi.com/trade-api/v2', /^\/api\/kalshi/),
      '/api/gamma': apiProxy('https://gamma-api.polymarket.com', /^\/api\/gamma/),
      '/api/clob': apiProxy('https://clob.polymarket.com', /^\/api\/clob/),
      '/api/manifold': apiProxy('https://api.manifold.markets', /^\/api\/manifold/),
    },
  },
  test: {
    environment: 'node',
  },
});
