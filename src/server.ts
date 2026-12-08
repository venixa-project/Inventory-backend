import { createApp } from './app.js';
import { ENV } from './config/env.js';
import { autoInitializeDatabase } from './models/migrate.js';

// Reload trigger for persistent seed data: 2026-10-26
const app = createApp();

const primaryPort = parseInt(process.env.PORT || '8080', 10);

const server = app.listen(primaryPort, '0.0.0.0', async () => {
  console.log(`=======================================================`);
  console.log(`🚀 Venixa Inventory Backend running on port ${primaryPort}`);
  console.log(`🌐 Base URL: http://0.0.0.0:${primaryPort}/api/v1`);
  console.log(`🔒 Roles: Product Admin | Store Owner | Counter Staff`);
  console.log(`⚡ Environment: ${ENV.NODE_ENV}`);

  // Automatically bootstrap database, run migrations, and seed initial records
  try {
    await autoInitializeDatabase();
  } catch (err: any) {
    console.error('⚠️ [Startup] Database autoInitializeDatabase warning:', err.message);
  }

  console.log(`=======================================================`);
});

const extraServers: ReturnType<typeof app.listen>[] = [];

function bindSecondaryPort(port: number, label: string) {
  const extraServer = app.listen(port, '0.0.0.0', () => {
    console.log(`🚀 ${label} listener active`);
  });
  // listen() emits EADDRINUSE asynchronously on 'error', which try/catch cannot intercept
  extraServer.on('error', (err: NodeJS.ErrnoException) => {
    console.warn(`⚠️ [Startup] Optional port ${port} unavailable (${err.code || err.message}); continuing on primary port ${primaryPort}`);
  });
  extraServers.push(extraServer);
}

// Dual-port binding: Ensure port 8080 is always actively listening for Railway edge routing
if (primaryPort !== 8080) {
  bindSecondaryPort(8080, 'Railway edge port 8080');
}
if (primaryPort !== 5000) {
  bindSecondaryPort(5000, 'Port 5000');
}

// Graceful shutdown
function shutdown(signal: string) {
  console.log(`${signal} signal received: closing HTTP server`);
  for (const extraServer of extraServers) {
    extraServer.close();
  }
  server.close(() => {
    console.log('HTTP server closed');
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
