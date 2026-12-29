/** Small line icons, drawn in the text color. */
const PATHS = {
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
  star: '<path d="M12 4l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z"/>',
  sidebar: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M14.5 5v14"/>',
} as const;

export function icon(name: keyof typeof PATHS): SVGSVGElement {
  const holder = document.createElement('div');
  holder.innerHTML = `<svg class="cd-icon cd-icon-${name}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return holder.firstElementChild as SVGSVGElement;
}
