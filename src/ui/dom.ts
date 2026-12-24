export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export function button(label: string, onClick: () => void, className = 'cd-btn'): HTMLButtonElement {
  const b = el('button', { type: 'button', class: className }, label ? [label] : []);
  b.addEventListener('click', onClick);
  return b;
}
