export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') node.className = value;
    else if (key === 'style') Object.assign(node.style, value);
    else if (['value', 'checked', 'disabled', 'required', 'selected', 'hidden'].includes(key))
      node[key] = value;
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat(Infinity))
    if (child !== null && child !== undefined && child !== false) node.append(child);
  return node;
}
export const button = (label, onClick, variant = 'secondary') =>
  h('button', { type: 'button', class: 'button ' + variant, onClick }, label);
export const mark = () =>
  h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, ...Array.from({ length: 4 }, () => h('i')));
export function field(label, control) {
  return h('label', { class: 'field' }, h('span', {}, label), control);
}
export async function api(path, body) {
  const opts =
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const res = await fetch(path, opts);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || '工作台请求失败。');
  return json;
}
