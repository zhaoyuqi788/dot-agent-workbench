import { bounds } from './queries.js';

const measures = () => ({ master: 0, pet: 0, plugin: 0, known: 0, missing: 0, tokens: 0 });
export function usageReport(db, pets, { days, day, owner }) {
  const [from, to] = bounds(days, day);
  const modelRows = db
    .prepare(
      `WITH receipts AS (
    SELECT r.owner, coalesce(m.model_receipt,p.receipt,f.receipt) AS receipt FROM runs r LEFT JOIN ops_run_meta m ON m.run_id=r.id
    LEFT JOIN dot_plans p ON p.run_id=r.id LEFT JOIN reply_failures f ON f.run_id=r.id
    WHERE r.created>=? AND r.created<? AND (?='' OR r.owner=?)
  ), calls AS (
    SELECT owner,json_extract(receipt,'$.model') AS name,
      CASE WHEN json_type(receipt,'$.total_tokens') IN ('integer','real') AND json_extract(receipt,'$.total_tokens')>=0
        THEN json_extract(receipt,'$.total_tokens') END AS tokens FROM receipts WHERE receipt IS NOT NULL
  ) SELECT owner,'master' AS source,name,count(*) AS amount,count(tokens) AS known,coalesce(sum(tokens),0) AS tokens
    FROM calls GROUP BY owner,name`,
    )
    .all(from, to, owner, owner);
  const pluginRows = db
    .prepare(
      `SELECT owner,'plugin' AS source,module AS name,count(*) AS amount,
    0 AS known,0 AS tokens FROM runs r LEFT JOIN ops_run_meta m ON m.run_id=r.id WHERE module IS NOT NULL
    AND (m.plugin_started IS NOT NULL OR (r.created<(SELECT started FROM ops_installation) AND r.status='done' AND r.action IS NOT NULL AND r.action!='$open'))
    AND created>=? AND created<? AND (?='' OR owner=?) GROUP BY owner,module`,
    )
    .all(from, to, owner, owner);
  const rows = [...modelRows, ...pets.renderUsage(from, to, owner), ...pluginRows];
  const totals = measures(),
    people = new Map(),
    sources = new Map();
  for (const r of rows) {
    const sourceKey = JSON.stringify([r.source, r.name]);
    if (!people.has(r.owner)) people.set(r.owner, { owner: r.owner, ...measures() });
    if (!sources.has(sourceKey))
      sources.set(sourceKey, { source: r.source, name: r.name, amount: 0, ...measures() });
    const source = sources.get(sourceKey);
    source.amount += r.amount;
    for (const group of [totals, people.get(r.owner), source]) {
      group[r.source] += r.amount;
      group.known += r.known;
      group.tokens += r.tokens;
      if (r.source !== 'plugin') group.missing += r.amount - r.known;
    }
  }
  return {
    totals,
    people: [...people.values()].sort((a, b) => b.tokens - a.tokens || a.owner.localeCompare(b.owner)),
    sources: [...sources.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
  };
}
