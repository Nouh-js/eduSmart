import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createExpressApp } from './server/app.ts';
import { createDatabase } from './server/db.ts';
import { TransactionalEmailService } from './server/emailService.ts';
import { SaasEngine } from './server/saasEngine.ts';
import { AutomationEngine } from './server/automationEngine.ts';

async function startServer() {
  const db = createDatabase();
  const emailService = new TransactionalEmailService(db);
  const engine = new SaasEngine(db, emailService);
  const automationEngine = new AutomationEngine(db, engine, emailService);
  const app = createExpressApp({ db, emailService, engine, automationEngine });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build non trouvé.');
      }
    });
  }

  const schedulerTimer = setInterval(() => {
    void automationEngine.runDueSchedulesAllTenants().catch((err) => {
      console.error('AutomationEngine periodic sweep error:', err);
    });
  }, 15 * 60_000);
  schedulerTimer.unref();

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`EduSmart AI server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
