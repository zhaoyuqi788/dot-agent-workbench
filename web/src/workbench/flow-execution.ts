import type { UiAction } from '../../../core/master/workspace-contract.ts';

export interface FlowTiming {
  stepDelayMs?: number;
  characterDelayMs?: number;
}

export const waitForFlow = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export async function animateFields(
  actions: UiAction[],
  apply: (action: UiAction) => void | Promise<void>,
  check: () => void,
  timing: FlowTiming = {},
  wait = waitForFlow,
) {
  for (const action of actions) {
    check();
    if (action.type === 'set_field' && timing.characterDelayMs !== 0) {
      let value = '';
      await apply({ ...action, value });
      for (const character of Array.from(action.value)) {
        await wait(timing.characterDelayMs ?? 24);
        check();
        value += character;
        await apply({ ...action, value });
      }
    } else await apply(action);
    await wait(timing.stepDelayMs ?? 500);
    check();
  }
}

export async function flowOperationId(rootId: string, step: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${rootId}:${step}`));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
