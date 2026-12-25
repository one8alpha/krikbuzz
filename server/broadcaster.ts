import { WebSocket } from 'ws';
import type { WsBallPayload, WsEvent } from './types.ts';

/**
 * Abstract event bus interface so Redis Pub/Sub can be plugged in
 * for horizontal multi-instance scaling without changing callers.
 */
export interface MatchEventBus {
  publish(matchId: string, event: WsEvent): void;
  subscribe(matchId: string, listener: (event: WsEvent) => void): () => void;
}

export class InMemoryMatchEventBus implements MatchEventBus {
  private readonly channels = new Map<string, Set<(event: WsEvent) => void>>();

  publish(matchId: string, event: WsEvent): void {
    const listeners = this.channels.get(matchId);
    if (!listeners) return;
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  subscribe(matchId: string, listener: (event: WsEvent) => void): () => void {
    let listeners = this.channels.get(matchId);
    if (!listeners) {
      listeners = new Set();
      this.channels.set(matchId, listeners);
    }
    listeners.add(listener);
    return () => {
      listeners?.delete(listener);
      if (listeners && listeners.size === 0) {
        this.channels.delete(matchId);
      }
    };
  }
}

interface ClientSubscription {
  ws: WebSocket;
  matchId: string;
  lastSentSeq: number;
  replaying: boolean;
  buffer: WsEvent[];
}

export class MatchBroadcaster {
  private readonly bus: MatchEventBus;
  private readonly clients = new Map<string, Set<ClientSubscription>>();
  private readonly busUnsubscribers = new Map<string, () => void>();

  constructor(bus: MatchEventBus = new InMemoryMatchEventBus()) {
    this.bus = bus;
  }

  publish(matchId: string, event: WsEvent): void {
    this.bus.publish(matchId, event);
  }

  getViewerCount(matchId: string): number {
    return this.clients.get(matchId)?.size ?? 0;
  }

  /**
   * Gap-free replay-then-live WebSocket attachment:
   * 1. Subscribes the socket to live events into a buffer immediately.
   * 2. Replays all persisted balls with seq > sinceSeq.
   * 3. Flushes buffered live events strictly with seq > lastSentSeq (zero loss, zero duplicates).
   */
  attachClient(
    ws: WebSocket,
    matchId: string,
    sinceSeq: number,
    fetchMissedBalls: (since: number) => WsBallPayload[],
  ): void {
    this.ensureBusSubscription(matchId);

    const sub: ClientSubscription = {
      ws,
      matchId,
      lastSentSeq: Math.max(0, sinceSeq),
      replaying: true,
      buffer: [],
    };

    let room = this.clients.get(matchId);
    if (!room) {
      room = new Set();
      this.clients.set(matchId, room);
    }
    room.add(sub);

    // Step 1: Replay persisted events missed since `sinceSeq`
    const missed = fetchMissedBalls(sub.lastSentSeq);
    for (const ev of missed) {
      if (ev.seq > sub.lastSentSeq) {
        this.sendJson(ws, { ...ev, replayed: true });
        sub.lastSentSeq = ev.seq;
      }
    }

    // Step 2: Drain any live events buffered during replay, deduplicating by seq
    for (const buffered of sub.buffer) {
      this.deliverToClient(sub, buffered);
    }
    sub.buffer = [];
    sub.replaying = false;

    this.sendJson(ws, {
      type: 'replay_complete',
      matchId,
      lastSeq: sub.lastSentSeq,
    });

    this.publish(matchId, { type: 'presence', matchId, viewers: room.size });

    ws.on('close', () => {
      const currentRoom = this.clients.get(matchId);
      if (currentRoom) {
        currentRoom.delete(sub);
        this.publish(matchId, { type: 'presence', matchId, viewers: currentRoom.size });
        if (currentRoom.size === 0) {
          this.clients.delete(matchId);
          const unsub = this.busUnsubscribers.get(matchId);
          if (unsub) {
            unsub();
            this.busUnsubscribers.delete(matchId);
          }
        }
      }
    });
  }

  private ensureBusSubscription(matchId: string): void {
    if (this.busUnsubscribers.has(matchId)) return;
    const unsub = this.bus.subscribe(matchId, (event) => {
      const room = this.clients.get(matchId);
      if (!room) return;
      for (const sub of room) {
        if (sub.replaying) {
          sub.buffer.push(event);
        } else {
          this.deliverToClient(sub, event);
        }
      }
    });
    this.busUnsubscribers.set(matchId, unsub);
  }

  private deliverToClient(sub: ClientSubscription, event: WsEvent): void {
    if (event.type === 'ball') {
      if (event.seq <= sub.lastSentSeq) {
        return; // Prevent duplicate delivery
      }
      sub.lastSentSeq = event.seq;
    }
    this.sendJson(sub.ws, event);
  }

  private sendJson(ws: WebSocket, payload: WsEvent): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}
