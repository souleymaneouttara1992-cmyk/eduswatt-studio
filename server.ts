import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createStudioServer } from './server/app.ts';

async function startServer() {
  const port = Number(process.env.PORT || 3480);
  const host = process.env.HOST || '127.0.0.1';
  const { app, close } = createStudioServer(process.env.EDUSWATT_DATA_DIR);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      throw new Error(`Interface compilée introuvable : ${path.join(distDir, 'index.html')}`);
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const instance = app.listen(port, host, () => resolve(instance));
    instance.once('error', reject);
  });

  console.log(`[EduSwatt] Backend prêt sur http://${host}:${port}`);
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('uncaughtException', (error) => {
  console.error('[EduSwatt] Erreur fatale du serveur :', error);
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  console.error('[EduSwatt] Promesse rejetée sans gestionnaire :', reason);
  process.exit(1);
});

void startServer().catch((error) => {
  console.error('[EduSwatt] Impossible de démarrer le serveur :', error);
  process.exit(1);
});
