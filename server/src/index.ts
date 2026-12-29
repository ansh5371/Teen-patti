import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

try {
  // server/.env is optional; real environment variables win over it.
  process.loadEnvFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env'));
} catch {
  /* no .env file */
}

const port = Number(process.env.PORT ?? 3001);
const app = createApp({
  clientOrigin: process.env.CLIENT_ORIGIN || undefined,
  maxRooms: Number(process.env.MAX_ROOMS ?? 500),
});

app.http.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${port} is in use. Set another one, e.g. PORT=3005 npm start`);
  else console.error(e);
  process.exit(1);
});

app.http.listen(port, () => {
  console.log(`\n  ♠ Teen Patti is open\n    This computer:  http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`    Same Wi-Fi:     http://${a.address}:${port}`);
    }
  }
  console.log('');
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    void app.close().finally(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
