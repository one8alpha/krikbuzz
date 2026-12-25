import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { createDatabase } from './server/db.ts';
import { MatchBroadcaster } from './server/broadcaster.ts';
import { MatchEngine } from './server/match-engine.ts';
import { createApiApp } from './server/app.ts';
import { getBallsSince, getInningsForMatch, getMatchById } from './server/cricket-logic.ts';
import type { WsBallPayload } from './server/types.ts';

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const db = createDatabase();
  const broadcaster = new MatchBroadcaster();
  const engine = new MatchEngine(db, broadcaster, {
    intervalMs: 3000,
    autoCommentary: true,
  });

  const app = createApiApp({ db, broadcaster, engine });
  const server = http.createServer(app);

  // WebSocket endpoint: /ws?matchId=demo&since=0
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const host = request.headers.host || 'localhost';
      const url = new URL(request.url || '/', `http://${host}`);
      if (url.pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request, url);
        });
      }
      // Do NOT destroy non-/ws sockets so Vite or platform upgrades are untouched
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _request: http.IncomingMessage, url: URL) => {
    const matchId = url.searchParams.get('matchId')?.trim() || 'demo';
    const sinceParam = Number(url.searchParams.get('since') ?? 0);
    const sinceSeq = Number.isFinite(sinceParam) && sinceParam >= 0 ? Math.floor(sinceParam) : 0;

    if (!getMatchById(db, matchId)) {
      ws.close(1008, 'Match not found');
      return;
    }

    broadcaster.attachClient(ws, matchId, sinceSeq, (lastSeq): WsBallPayload[] => {
      const match = getMatchById(db, matchId);
      const inningsList = getInningsForMatch(db, matchId);
      if (!match || inningsList.length === 0) return [];
      const missed = getBallsSince(db, matchId, lastSeq);
      return missed.map((ball) => {
        const inn = inningsList.find((i) => i.inningsNumber === ball.inningsNumber) ?? inningsList[0];
        return {
          type: 'ball',
          seq: ball.seq,
          matchId,
          inningsNumber: ball.inningsNumber,
          over: ball.overNumber,
          ball: ball.ballInOver,
          runs: ball.totalRuns,
          wicket: ball.isWicket,
          eventLabel: ball.eventLabel,
          data: ball,
          innings: inn,
          match,
        };
      });
    });
  });

  // Always-running single demo match simulator (generates 1 delivery every 3 seconds)
  engine.startSimulator('demo');

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`Krikbuzz Live server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Krikbuzz Live server:', err);
  process.exit(1);
});
