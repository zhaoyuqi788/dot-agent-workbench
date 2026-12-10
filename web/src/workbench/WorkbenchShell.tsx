import { Home, LogOut, Sparkles } from 'lucide-react';
import { PetMenuButton } from '../companion/PetStudio';
import type { ReactNode } from 'react';
type ShellProps = {
  page: string;
  resultId?: string;
  chatOpen: boolean;
  modules: { id: string; title: string }[];
  openPage(id: string): void;
  logout(): void;
  name: string;
  tools: ReactNode;
  collapsed: boolean;
  conversation: ReactNode;
  children: ReactNode;
  launcher: ReactNode;
};
export function WorkbenchShell({
  page,
  resultId,
  chatOpen,
  modules,
  openPage,
  logout,
  name,
  tools,
  collapsed,
  conversation,
  children,
  launcher,
}: ShellProps) {
  return (
    <div className="wb-app" data-home-theme="blue">
      <header className="wb-topbar">
        <button className="wb-wordmark" onClick={() => openPage('home')}>
          Master Agent
        </button>
        <nav aria-label="工作台导航">
          <button aria-current={page === 'home' ? 'page' : undefined} onClick={() => openPage('home')}>
            <Home size={16} />
            <span>工作台</span>
          </button>
          {modules.map((item) => (
            <button
              key={item.id}
              aria-current={page === item.id ? 'page' : undefined}
              onClick={() => openPage(item.id)}
            >
              <Sparkles size={16} />
              <span>{item.title}</span>
            </button>
          ))}
        </nav>
        <div className="wb-account">
          {tools}
          <PetMenuButton />
          <span>{name}</span>
          <button className="icon-button" aria-label="退出账号" onClick={logout}>
            <LogOut size={16} />
          </button>
        </div>
      </header>
      <div className={`wb-body${collapsed ? ' is-collapsed' : ''}`}>
        {conversation}
        <main
          className="wb-page"
          data-ops-page={page}
          data-ops-result={resultId}
          data-ops-chat={chatOpen}
          aria-label="工作区"
        >
          {children}
        </main>
      </div>
      {collapsed && launcher}
    </div>
  );
}
