import type { IncomingMessage, ServerResponse } from 'node:http';
import { WorkspaceError } from '../error.js';
import type { MasterChangeLog } from './change-log.js';

export function streamMasterChanges(
  log: Pick<MasterChangeLog, 'read' | 'subscribe'>,
  owner: string,
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  authorized?: () => Promise<boolean>,
): void {
  const params = url.searchParams;
  const after = req.headers['last-event-id'] ?? params.get('after');
  if (
    params.has('account_id') &&
    (params.getAll('account_id').length !== 1 || params.get('account_id') !== owner)
  )
    throw new WorkspaceError('账号会话已变化。', 403, 'account_changed');
  if (
    [...params.keys()].some((key) => key !== 'after' && key !== 'account_id') ||
    params.getAll('after').length > 1 ||
    (after !== null &&
      (typeof after !== 'string' || !/^\d+$/.test(after) || !Number.isSafeInteger(Number(after))))
  )
    throw new WorkspaceError('事件续读位置无效。', 400, 'invalid_event_cursor');
  let cursor = after === null ? undefined : Number(after);
  let blocked = false;
  let closed = false;
  let checking = false;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
  });
  // Keep invalidations that arrive during authorization or socket backpressure.
  const pending = new Set<string>();
  let initial = true;
  async function publish(topic = 'state') {
    if (closed || res.writableEnded) return;
    if (!/^[a-z]+$/.test(topic)) return;
    if (topic !== 'heartbeat' || !pending.size) pending.add(topic);
    if (checking || blocked) return;
    checking = true;
    try {
      if (authorized && !(await authorized())) return void res.end();
      for (const kind of pending) {
        if (closed || blocked || res.writableEnded) break;
        pending.delete(kind);
        if (kind === 'state') {
          const change = log.read(owner, cursor);
          if (!initial && change.cursor === cursor) continue;
          cursor = change.cursor;
          initial = false;
          blocked = !res.write(`id: ${cursor}\ndata: ${JSON.stringify(change)}\n\n`);
        } else {
          blocked = !res.write(
            kind === 'heartbeat' ? 'event: heartbeat\ndata: {}\n\n' : `event: update\ndata: ${kind}\n\n`,
          );
        }
      }
    } catch {
      res.end();
    } finally {
      checking = false;
    }
  }
  const unsubscribe = log.subscribe(owner, (topic) => void publish(topic));
  res.on('drain', () => {
    blocked = false;
    if (pending.size) void publish(pending.values().next().value);
  });
  const timer = setInterval(() => void publish('heartbeat'), 15000);
  timer.unref();
  res.once('close', () => {
    closed = true;
    clearInterval(timer);
    unsubscribe();
  });
  void publish();
}
