import { ArrowUpRight, CalendarDays, Plus, Sparkles } from 'lucide-react';
import { modulePages, type ModuleDescriptor } from '../../../core/master/module-contract';
import type { ReactNode } from 'react';
import './home.css';

type Props = {
  recent?: ReactNode;
  entries: readonly (ModuleDescriptor & { image?: string })[];
  ready: boolean;
  onEntry(id: string): void;
};

const longDate = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'full', timeZone: 'Asia/Shanghai' });
export function HomePage({ entries, ready, onEntry, recent }: Props) {
  return (
    <section className="wb-home">
      <header className="wb-home-head">
        <div>
          <h1>工作台</h1>
          <p>
            <CalendarDays size={15} aria-hidden="true" />
            {longDate.format(new Date())}
          </p>
        </div>
        {entries
          .flatMap(modulePages)
          .filter((page) => page.homeAction)
          .map((page) => (
            <button
              key={page.id}
              className="wb-home-create wb-primary-action"
              onClick={() => onEntry(page.id)}
            >
              <Plus size={15} aria-hidden="true" />
              {page.title}
            </button>
          ))}
      </header>
      {ready && !entries.length && <p className="wb-home-empty">当前账号可以使用左侧对话。</p>}
      <div className="wb-home-entries">
        {entries.map((item) => (
          <button
            data-warm-page={item.id}
            key={item.id}
            className="wb-home-entry"
            onClick={() => onEntry(item.id)}
          >
            <span className="wb-home-cover" data-theme={item.theme} aria-hidden="true">
              {item.image ? <img alt="" src={item.image} /> : <Sparkles size={30} />}
            </span>
            <span className="wb-home-caption">
              <span className="wb-home-caption-text">
                <strong>{item.title}</strong>
                <small>{item.description}</small>
              </span>
              <i aria-hidden="true">
                <ArrowUpRight size={16} />
              </i>
            </span>
          </button>
        ))}
      </div>
      {recent}
    </section>
  );
}
