import type { DatabaseSync } from 'node:sqlite';

const retention = 512;
export interface MasterChange {
  cursor: number;
  reset: boolean;
  task_ids: string[];
}

export class MasterChangeLog {
  private readonly listeners = new Map<string, Set<(topic?: string) => void>>();
  constructor(
    private readonly db: DatabaseSync,
    initialize = true,
  ) {
    if (initialize)
      db.exec(
        'CREATE TABLE IF NOT EXISTS master_changes(owner TEXT NOT NULL, cursor INTEGER NOT NULL, task_ids TEXT NOT NULL, PRIMARY KEY(owner,cursor)) WITHOUT ROWID',
      );
  }
  record(owner: string, tasks: Set<string>): void {
    this.db
      .prepare(
        'INSERT INTO master_changes(owner,cursor,task_ids) SELECT ?,coalesce(max(cursor),0)+1,? FROM master_changes WHERE owner=?',
      )
      .run(owner, JSON.stringify([...tasks]), owner);
    this.db
      .prepare(
        'DELETE FROM master_changes WHERE owner=? AND cursor<=(SELECT max(cursor)-? FROM master_changes WHERE owner=?)',
      )
      .run(owner, retention, owner);
  }
  read(owner: string, after?: number): MasterChange {
    const since = after ?? null;
    const rows = this.db
      .prepare(
        `WITH bounds AS (
			SELECT coalesce(max(cursor),0) AS head FROM master_changes WHERE owner=?
		) SELECT bounds.head, changes.task_ids FROM bounds
		LEFT JOIN master_changes AS changes ON changes.owner=? AND changes.cursor>?
			AND changes.cursor<=bounds.head AND ?>=bounds.head-?
		ORDER BY changes.cursor`,
      )
      .all(owner, owner, since, since, retention);
    const head = Number(rows[0].head);
    if (after === undefined || after > head || after < head - retention)
      return { cursor: head, reset: true, task_ids: [] };
    return {
      cursor: head,
      reset: false,
      task_ids: [
        ...new Set(
          rows.flatMap((row) =>
            row.task_ids === null ? [] : (JSON.parse(String(row.task_ids)) as string[]),
          ),
        ),
      ],
    };
  }
  subscribe(owner: string, listener: (topic?: string) => void): () => void {
    const subscribers = this.listeners.get(owner) ?? new Set<(topic?: string) => void>();
    this.listeners.set(owner, subscribers);
    subscribers.add(listener);
    return () => {
      subscribers.delete(listener);
      if (!subscribers.size) this.listeners.delete(owner);
    };
  }
  modulesChanged(owner: string): void {
    if (owner) this.notify(owner, 'modules');
    else for (const id of this.listeners.keys()) this.notify(id, 'modules');
  }
  notify(owner: string, topic?: string): void {
    for (const listener of this.listeners.get(owner) ?? [])
      queueMicrotask(() => {
        if (this.listeners.get(owner)?.has(listener)) listener(topic);
      });
  }
}
