/** Protocol 1. Server hooks use Node.js; client hooks run in the authenticated browser. */
export interface Action {
  id: string;
  title: string;
  keywords: string[];
}
export interface Manifest {
  protocol: 1;
  id: string;
  version: string;
  title: string;
  description: string;
  keywords: string[];
  defaultAction: string;
  actions: Action[];
  assets: string[];
  /** The bundled companion supplies the DOT avatar. Older manifests may declare avatar. */
  surfaces: 'avatar'[];
}
export interface Run {
  id: string;
  module: string | null;
  version: string | null;
  parent: string | null;
  action: string | null;
  source: 'dot' | 'page';
  prompt: string;
  status: 'pending' | 'done' | 'failed';
  answer: string | null;
  created: number;
}
export interface RunInput<State> {
  action: string;
  owner: string;
  requestId: string;
  originalText: string;
  signal: AbortSignal;
  text: string;
  fields: Record<string, unknown>;
  selection: string[];
  state: State;
  parent: Run | null;
  model: null | {
    complete(messages: { role: 'system' | 'user' | 'assistant'; content: string }[]): Promise<string>;
  };
  image: null | { draw(prompt: string, referencePng?: Uint8Array): Promise<Uint8Array> };
  savePng(bytes: Uint8Array): string;
}
export interface PluginServer<State, View> {
  initialState(): State;
  view(state: State, options: { imageEnabled: boolean }): View;
  run(input: RunInput<State>): { text: string; state?: State } | Promise<{ text: string; state?: State }>;
}
export interface PageContext<View> {
  view: View;
  manifest: Manifest;
  memory: Record<string, unknown>;
  selection: string[];
  select(ids: string[]): void;
  context(readFields: (message: string) => Record<string, unknown>): void;
  run(action: string, fields?: Record<string, unknown>, label?: string): Promise<Run | undefined>;
}
export interface PluginClient<View> {
  mount(root: HTMLElement, ctx: PageContext<View>): void | (() => void);
}
