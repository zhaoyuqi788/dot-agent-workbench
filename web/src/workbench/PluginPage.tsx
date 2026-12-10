import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { request } from '../protocol/accountSession';
import type { Manifest, PluginBridge, Run } from './host';

export function PluginPage({
  module,
  parent,
  bridge,
  perform,
  onView,
}: {
  module: Manifest;
  parent: Run | null;
  bridge: MutableRefObject<PluginBridge>;
  onView(): void;
  perform: (args: Record<string, unknown>) => Promise<Run | undefined>;
}) {
  const root = useRef<HTMLDivElement>(null),
    memory = useRef({}),
    latest = useRef(perform);
  latest.current = perform;
  const [generation, refresh] = useState(0),
    [issue, setIssue] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const container = root.current!;
    const data: PluginBridge = { ready: false, fields: () => ({}), selection: [] };
    bridge.current = data;
    let sheet: HTMLLinkElement | undefined;
    let unmount: (() => void) | undefined;
    async function load() {
      const result = await request(
        '/api/workspaces/' + module.id + (parent ? '?run=' + encodeURIComponent(parent.id) : ''),
        undefined,
        controller.signal,
      );
      const release = result.manifest,
        base = '/plugins/' + release.id + '/' + release.version + '/';
      const entry = await import(base + 'client.js');
      if (controller.signal.aborted) return;
      const stylesheet = release.assets.find((name: string) => name === 'style.css' || name === 'page.css');
      if (stylesheet) {
        sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.href = base + stylesheet;
        document.head.append(sheet);
      }
      const select = (ids: string[]) => {
        data.selection = [...new Set(ids)];
      };
      data.select = select;
      const cleanup = entry.mount(container, {
        view: result.view,
        manifest: release,
        memory: memory.current,
        get selection() {
          return data.selection;
        },
        select,
        context: (read: PluginBridge['fields']) => {
          data.fields = read;
        },
        run: async (action: string, fields = {}, label = '') => {
          const run = await latest.current({
            source: 'page',
            moduleId: release.id,
            actionId: action,
            fields,
            selection: data.selection,
            text: label,
            parentRunId: parent?.id || null,
            expectedVersion: release.version,
          });
          if (run && !controller.signal.aborted) refresh((n) => n + 1);
          return run;
        },
      });
      if (typeof cleanup === 'function') unmount = cleanup;
      data.ready = true;
      onView();
    }
    setIssue('');
    load().catch((e) => {
      if (!controller.signal.aborted) setIssue(e.message);
    });
    return () => {
      controller.abort();
      unmount?.();
      sheet?.remove();
      container.replaceChildren();
      data.ready = false;
    };
  }, [module.id, module.version, parent?.id, generation]);
  return (
    <section className="wb-home plugin-page">
      {issue && <p role="alert">{issue}</p>}
      <div ref={root} />
    </section>
  );
}
