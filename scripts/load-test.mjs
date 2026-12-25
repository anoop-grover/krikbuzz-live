// Connects more and more viewers to a running API and measures what they receive.
//   npm run load-test -- --url http://localhost:4000 --clients 50,500,1000 --seconds 30
// Several addresses can be given, separated by commas; viewers are spread over them.
import { parseArgs } from 'node:util';
import { WebSocket } from 'ws';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4000' },
    match: { type: 'string', default: 'demo' },
    clients: { type: 'string', default: '50,200,500,1000' },
    seconds: { type: 'string', default: '30' },
    /** Fail if any viewer misses a ball or waits longer than a second. */
    check: { type: 'boolean', default: false },
  },
});
const urls = values.url.split(',').map((url) => url.replace(/\/$/, ''));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const at = (sorted, share) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

async function lastSeq() {
  const response = await fetch(`${urls[0]}/api/matches/${values.match}`);
  return (await response.json()).score.seq;
}

function connect(viewer, stats) {
  const address = `${viewer.url.replace(/^http/, 'ws')}/ws?matchId=${values.match}&since=${viewer.seq}`;
  const socket = new WebSocket(address);
  let isLive = false;
  viewer.socket = socket;
  socket.on('message', (data) => {
    const now = Date.now();
    const message = JSON.parse(data);
    if (message.type === 'ready') isLive = true;
    if (message.type !== 'ball') return;
    if (message.seq !== viewer.seq + 1) stats.wrong += 1;
    viewer.seq = message.seq;
    if (!isLive) return void (stats.replayed += 1);
    stats.live += 1;
    // The first arrival anywhere stands for the moment of sending, so clocks need not agree.
    const first = stats.firstAt.get(message.seq) ?? now;
    stats.firstAt.set(message.seq, first);
    stats.delays.push(now - first);
  });
  socket.on('error', () => undefined);
  return new Promise((resolve, reject) => {
    socket.on('open', resolve);
    socket.on('close', () => !isLive && reject(new Error('A viewer could not connect')));
  });
}

for (const count of values.clients.split(',').map(Number)) {
  const stats = { wrong: 0, live: 0, replayed: 0, reconnects: 0, delays: [], firstAt: new Map() };
  const seq = await lastSeq();
  const viewers = Array.from({ length: count }, (_, i) => ({ seq, url: urls[i % urls.length] }));
  for (let i = 0; i < count; i += 100) {
    await Promise.all(viewers.slice(i, i + 100).map((viewer) => connect(viewer, stats)));
  }

  // One viewer in ten loses its connection once and comes back.
  const unstable = viewers.filter((_, i) => i % 10 === 0);
  const reconnecting = unstable.map(async (viewer) => {
    await wait(Math.random() * Number(values.seconds) * 700);
    viewer.socket.removeAllListeners('message');
    viewer.socket.terminate();
    await wait(1000 + Math.random() * 3000);
    stats.reconnects += 1;
    await connect(viewer, stats);
  });
  await wait(Number(values.seconds) * 1000);
  await Promise.all(reconnecting);
  await wait(3500);

  const final = Math.max(...viewers.map((viewer) => viewer.seq));
  // A ball may be on its way at this very moment, so one behind is not yet a loss.
  const behind = viewers.filter((viewer) => viewer.seq < final - 1).length;
  const delays = stats.delays.sort((a, b) => a - b);
  const starts = [...stats.firstAt.values()].sort((a, b) => a - b);
  const gaps = starts.slice(1).map((time, i) => time - starts[i]);
  console.log({
    viewers: count,
    balls: final - seq,
    deliveries: stats.live,
    reconnects: stats.reconnects,
    replayed: stats.replayed,
    missingOrOutOfOrder: stats.wrong,
    viewersLeftBehind: behind,
    delayMs: { median: at(delays, 0.5), p99: at(delays, 0.99), worst: delays.at(-1) },
    longestGapBetweenBallsMs: Math.max(...gaps),
  });
  viewers.forEach((viewer) => viewer.socket.terminate());
  if (values.check && (stats.wrong > 0 || behind > 0 || !(delays.at(-1) < 1000))) {
    console.error('A viewer missed a ball or got one late.');
    process.exit(1);
  }
  await wait(500);
}
