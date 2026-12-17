import express from 'express';
import type {Request, Response} from 'express';
import fs from 'fs';
import path from 'path';
import {createServer as createViteServer} from 'vite';
import {
  cellToCoord,
  replayEvents,
  type GameDocument,
  type GameEvent,
  type PlayerInfo,
  type PlayerMark,
} from './src/engine/ticTacToe.ts';

interface RoomRecord {
  game: GameDocument;
  events: GameEvent[];
  subscribers: Set<Response>;
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rooms = new Map<string, RoomRecord>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) {
      return code;
    }
  }
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function generateId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 32);
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizePlayerId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 64) return null;
  return /^[a-zA-Z0-9_\-]+$/.test(trimmed) ? trimmed : null;
}

function broadcastRoom(room: RoomRecord): void {
  const payload = JSON.stringify({
    game: room.game,
    events: room.events,
  });
  for (const res of room.subscribers) {
    res.write(`data: ${payload}\n\n`);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({status: 'ok'});
  });

  // Create a new shareable multiplayer game room
  app.post('/api/games', (req: Request, res: Response) => {
    const playerId = sanitizePlayerId(req.body?.playerId);
    if (!playerId) {
      res.status(400).json({error: 'Valid playerId is required.'});
      return;
    }
    const playerName = sanitizeName(req.body?.playerName, 'Player X');
    const now = new Date().toISOString();
    const code = generateRoomCode();
    const gameId = `game_${code.toLowerCase()}`;

    const host: PlayerInfo = {id: playerId, name: playerName};
    const game: GameDocument = {
      id: gameId,
      code,
      mode: 'multiplayer',
      aiDifficulty: 'unbeatable',
      humanMark: 'X',
      playerX: host,
      playerO: null,
      status: 'waiting',
      createdAt: now,
      updatedAt: now,
    };

    const initialEvent: GameEvent = {
      id: generateId(),
      seq: 0,
      type: 'GAME_CREATED',
      timestamp: now,
      actorId: host.id,
      actorName: host.name,
    };

    const room: RoomRecord = {
      game,
      events: [initialEvent],
      subscribers: new Set(),
    };
    rooms.set(code, room);

    res.status(201).json({game, events: room.events});
  });

  // Fetch game state and event history by 6-char code
  app.get('/api/games/:code', (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({error: 'Match not found. Check your game code and try again.'});
      return;
    }
    res.json({game: room.game, events: room.events});
  });

  // Join an existing multiplayer match
  app.post('/api/games/:code/join', (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({error: 'Match not found. Check your game code and try again.'});
      return;
    }

    const playerId = sanitizePlayerId(req.body?.playerId);
    if (!playerId) {
      res.status(400).json({error: 'Valid playerId is required.'});
      return;
    }
    const playerName = sanitizeName(req.body?.playerName, 'Player O');

    // Already Player X or Player O -> return current room
    if (room.game.playerX?.id === playerId) {
      room.game.playerX = {id: playerId, name: playerName};
      room.game.updatedAt = new Date().toISOString();
      broadcastRoom(room);
      res.json({game: room.game, events: room.events, assignedMark: 'X'});
      return;
    }
    if (room.game.playerO?.id === playerId) {
      room.game.playerO = {id: playerId, name: playerName};
      room.game.updatedAt = new Date().toISOString();
      broadcastRoom(room);
      res.json({game: room.game, events: room.events, assignedMark: 'O'});
      return;
    }

    if (room.game.playerO === null) {
      room.game.playerO = {id: playerId, name: playerName};
      const replayed = replayEvents(room.events);
      room.game.status = replayed.isFinished ? 'finished' : 'active';
      room.game.updatedAt = new Date().toISOString();
      broadcastRoom(room);
      res.json({game: room.game, events: room.events, assignedMark: 'O'});
      return;
    }

    // Room already has 2 players -> join as spectator
    res.json({game: room.game, events: room.events, assignedMark: null});
  });

  // Append an immutable event (MOVE_PLACED or STATE_RESTORED)
  app.post('/api/games/:code/events', (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({error: 'Match not found.'});
      return;
    }

    const playerId = sanitizePlayerId(req.body?.playerId);
    if (!playerId) {
      res.status(400).json({error: 'Valid playerId is required.'});
      return;
    }

    const isX = room.game.playerX?.id === playerId;
    const isO = room.game.playerO?.id === playerId;
    if (!isX && !isO) {
      res.status(403).json({error: 'Only match players can emit turn events.'});
      return;
    }

    const playerMark: PlayerMark = isX ? 'X' : 'O';
    const actorName = isX
      ? room.game.playerX?.name ?? 'Player X'
      : room.game.playerO?.name ?? 'Player O';
    const type = req.body?.type;
    const current = replayEvents(room.events);
    const nextSeq = room.events.length > 0 ? room.events[room.events.length - 1].seq + 1 : 0;
    const now = new Date().toISOString();

    if (type === 'MOVE_PLACED') {
      if (!room.game.playerO) {
        res.status(409).json({error: 'Waiting for opponent to join before playing.'});
        return;
      }
      if (current.isFinished) {
        res.status(409).json({error: 'Match has ended. Restore a prior turn or start a new match.'});
        return;
      }
      if (current.nextTurn !== playerMark) {
        res.status(409).json({error: `It is currently ${current.nextTurn}'s turn.`});
        return;
      }
      const cell = req.body?.cell;
      if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell > 8) {
        res.status(400).json({error: 'Invalid board cell.'});
        return;
      }
      if (current.board[cell] !== null) {
        res.status(409).json({error: 'That cell is already occupied.'});
        return;
      }

      const event: GameEvent = {
        id: generateId(),
        seq: nextSeq,
        type: 'MOVE_PLACED',
        timestamp: now,
        actorId: playerId,
        actorName,
        mark: playerMark,
        cell,
        coord: cellToCoord(cell),
      };
      room.events.push(event);

      const updated = replayEvents(room.events);
      room.game.status = updated.isFinished ? 'finished' : 'active';
      room.game.updatedAt = now;
      broadcastRoom(room);
      res.status(201).json({game: room.game, events: room.events});
      return;
    }

    if (type === 'STATE_RESTORED') {
      const targetSeq = req.body?.targetSeq;
      const targetSnap = current.timeline.find((snap) => snap.eventSeq === targetSeq);
      if (!targetSnap) {
        res.status(400).json({error: 'Target turn snapshot not found in active timeline.'});
        return;
      }

      const event: GameEvent = {
        id: generateId(),
        seq: nextSeq,
        type: 'STATE_RESTORED',
        timestamp: now,
        actorId: playerId,
        actorName,
        targetSeq: targetSnap.eventSeq,
        targetTurnIndex: targetSnap.turnIndex,
      };
      room.events.push(event);

      const updated = replayEvents(room.events);
      room.game.status = room.game.playerO
        ? updated.isFinished
          ? 'finished'
          : 'active'
        : 'waiting';
      room.game.updatedAt = now;
      broadcastRoom(room);
      res.status(201).json({game: room.game, events: room.events});
      return;
    }

    res.status(400).json({error: 'Unsupported event type.'});
  });

  // Live Server-Sent Events stream for real-time multiplayer sync
  app.get('/api/games/:code/stream', (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({error: 'Match not found.'});
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    room.subscribers.add(res);
    res.write(
      `data: ${JSON.stringify({game: room.game, events: room.events})}\n\n`,
    );

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      room.subscribers.delete(res);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gridline server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
