export interface AccountSession {
  user: { id: string; username: string };
}
export async function request<T = any>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '工作台请求失败。');
  return data;
}
export function accountRequest<T>(
  base: string,
  path: string,
  _session: AccountSession,
  body?: unknown,
  signal?: AbortSignal,
) {
  return request<T>(base + path, body, signal);
}
