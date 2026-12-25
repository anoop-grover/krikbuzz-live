import type { BallEvent, MatchEvent, ServerMessage } from '@krikbuzz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveMatch, type ConnectionStatus } from '@/services/live-match';

class FakeSocket {
  static all: FakeSocket[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  close() {
    this.closed = true;
  }
  send(...messages: (ServerMessage | number)[]) {
    for (const message of messages) {
      const data = typeof message === 'number' ? { type: 'ball', seq: message } : message;
      this.onmessage?.({ data: JSON.stringify(data) });
    }
  }
}

const latest = () => FakeSocket.all.at(-1)!;
const sinceOf = (socket: FakeSocket) => new URL(socket.url).searchParams.get('since');
const ready = (seq: number): ServerMessage => ({ type: 'ready', matchId: 'demo', seq });

let batches: number[][];
let statuses: ConnectionStatus[];
let events: MatchEvent[];
let stale: number;
let live: LiveMatch;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('WebSocket', FakeSocket);
  FakeSocket.all = [];
  batches = [];
  statuses = [];
  events = [];
  stale = 0;
  live = new LiveMatch('ws://api', 'demo', 10, {
    onBalls: (balls: BallEvent[]) => batches.push(balls.map((ball) => ball.seq)),
    onScore: () => undefined,
    onEvent: (event) => events.push(event),
    onStatus: (status) => statuses.push(status),
    onStale: () => (stale += 1),
  });
});
afterEach(() => {
  live.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('LiveMatch', () => {
  it('delivers a replay as one batch, then live balls one at a time', () => {
    latest().send(11, 12, 13);
    expect(batches).toEqual([]);
    latest().send(ready(13), 14, 15);
    expect(batches).toEqual([[11, 12, 13], [14], [15]]);
    expect(statuses).toEqual(['live']);
  });

  it('ignores a ball it has already seen', () => {
    latest().send(ready(10), 11, 11, 9, 12);
    expect(batches).toEqual([[11], [12]]);
  });

  it('reconnects from the last ball seen, keeping a half-finished replay', () => {
    latest().send(11, 12);
    latest().onclose!();
    expect(batches).toEqual([[11, 12]]);
    vi.advanceTimersByTime(1_000);
    expect(FakeSocket.all).toHaveLength(2);
    expect(sinceOf(latest())).toBe('12');
    expect(statuses).toEqual(['reconnecting']);
  });

  it('asks again when a ball is missing instead of showing a gap', () => {
    latest().send(ready(10), 11, 13);
    expect(batches).toEqual([[11]]);
    expect(FakeSocket.all[0]!.closed).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(sinceOf(latest())).toBe('11');
  });

  it('backs off while the server stays down', () => {
    for (let i = 0; i < 10; i += 1) {
      latest().onclose?.();
      vi.advanceTimersByTime(15_000);
    }
    const attempts = FakeSocket.all.length;
    latest().onclose?.();
    vi.advanceTimersByTime(7_000);
    expect(FakeSocket.all).toHaveLength(attempts);
    vi.advanceTimersByTime(8_000);
    expect(FakeSocket.all).toHaveLength(attempts + 1);
  });

  it('gives a new connection time to answer after a long outage', () => {
    latest().onclose!();
    vi.advanceTimersByTime(1_000);
    for (let i = 0; i < 8; i += 1) {
      latest().onclose!();
      vi.advanceTimersByTime(15_000);
    }
    const attempts = FakeSocket.all.length;
    vi.advanceTimersByTime(15_000);
    expect(FakeSocket.all).toHaveLength(attempts);
  });

  it('drops a connection that has gone silent, and keeps one that sends heartbeats', () => {
    latest().send(ready(10));
    for (let i = 0; i < 6; i += 1) {
      vi.advanceTimersByTime(15_000);
      latest().send({ type: 'heartbeat' });
    }
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(45_000);
    expect(FakeSocket.all.length).toBeGreaterThan(1);
  });

  it('asks for a fresh match after a long absence, until it is replaced', () => {
    latest().send(ready(10));
    window.dispatchEvent(new Event('offline'));
    expect(statuses.at(-1)).toBe('offline');
    vi.advanceTimersByTime(11 * 60_000);
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(3_000);
    expect(stale).toBeGreaterThan(1);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('passes on events, also during a replay', () => {
    const event: MatchEvent = { type: 'commentary', matchId: 'demo', seq: 11, text: 'Four!' };
    latest().send(event, 11, ready(11));
    expect(events).toEqual([event]);
    expect(batches).toEqual([[11]]);
  });

  it('waits for a connection instead of trying without one', () => {
    latest().onclose!();
    vi.stubGlobal('navigator', { onLine: false });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(statuses.at(-1)).toBe('offline');
    vi.stubGlobal('navigator', { onLine: true });
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(1_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('stays closed once closed', () => {
    latest().onclose!();
    live.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
