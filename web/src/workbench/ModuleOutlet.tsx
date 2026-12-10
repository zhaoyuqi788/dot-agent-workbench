import { Component, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import type { ModuleDescriptor } from '../../../core/master/module-contract';
class ModuleError extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <>
        {this.props.fallback}
        <span role="alert">模块页面暂时不可用，请重新进入。</span>
      </>
    ) : (
      this.props.children
    );
  }
}

export function ModuleOutlet<P extends object>({
  module,
  input,
  run,
  onReady,
  fallback = null,
}: {
  module: ModuleDescriptor;
  input: P;
  fallback?: ReactNode;
  onReady?(): void;
  run?(content: string, version: string): Promise<boolean>;
}) {
  const [release] = useState(module);
  const [view, setView] = useState<ComponentType<P> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const base = '/api/module-releases/' + release.id + '/' + release.version + '/';
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = base + 'page.css';
    document.head.appendChild(css);
    void import(base + 'page.js')
      .then((entry) => {
        if (typeof entry.default !== 'function') throw new Error('模块页面入口无效。');
        if (current) {
          setView(() => entry.default as ComponentType<P>);
          onReady?.();
        }
      })
      .catch(() => {
        if (current) setError('模块版本暂时无法加载，请重新进入。');
      });
    return () => {
      current = false;
      css.remove();
    };
  }, [release]);
  if (error)
    return (
      <>
        {fallback}
        <span role="alert">{error}</span>
      </>
    );
  if (!view) return <>{fallback}</>;
  const View = view;
  return (
    <ModuleError fallback={fallback}>
      <View {...input} {...(run ? { run: (content: string) => run(content, release.version) } : {})} />
    </ModuleError>
  );
}
