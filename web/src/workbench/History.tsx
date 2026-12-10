import { ArrowUpRight, Clock3, MessageSquare } from 'lucide-react';
import type { Run } from './host';
const time = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
export function History({
  runs,
  full = false,
  show,
  open,
}: {
  runs: Run[];
  full?: boolean;
  show(): void;
  open(run: Run): void;
}) {
  const items = runs
    .filter((row) => !row.followup)
    .slice()
    .reverse()
    .slice(0, full ? 40 : 4);
  return (
    <section className="wb-home-recent">
      <div className="wb-home-recent-head">
        {full ? <h1>任务记录</h1> : <h2>最近任务</h2>}
        {!full && (
          <button className="text-button" onClick={show}>
            查看全部 <ArrowUpRight size={14} />
          </button>
        )}
      </div>
      {items.length ? (
        <table className="wb-home-tasks">
          <thead>
            <tr>
              <th>任务</th>
              <th>来源</th>
              <th>状态</th>
              <th>时间</th>
            </tr>
          </thead>
          <tbody>
            {items.map((run) => (
              <tr key={run.id}>
                <td>
                  <button className="wb-home-task-link" onClick={() => open(run)}>
                    {run.prompt || run.module || '模块操作'}
                  </button>
                </td>
                <td>{run.module || 'DOT'}</td>
                <td>{{ done: '已完成', failed: '未完成', pending: '处理中' }[run.status]}</td>
                <td>{time.format(run.created)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="history-empty">
          <Clock3 size={19} />
          <div>
            <strong>暂无任务记录</strong>
            <p>从 DOT 发起一次对话，或打开已接入的模块开始工作。</p>
          </div>
        </div>
      )}
    </section>
  );
}
