/** Small line icons, drawn in the text color. */
const PATHS = {
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
  star: '<path d="M12 4l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z"/>',
  sidebar: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M14.5 5v14"/>',
  import: '<path d="M12 4v10m-4-4 4 4 4-4M5 16v3h14v-3"/>',
} as const;

/** The rail's buttons, by slot, slider group or page. */
const PARTS: Record<string, string> = {
  expression: '<circle cx="12" cy="12" r="8"/><path d="M9 10v.5M15 10v.5M8.5 14.5c2 2 5 2 7 0"/>',
  eyes: '<path d="M3 12c4-6 14-6 18 0-4 5-14 5-18 0z"/><circle cx="12" cy="11.5" r="2.6"/>',
  brows: '<path d="M4 14c3-5 10-7 16-3"/><path d="M6 17c3-3 8-4 12-2"/>',
  mouth: '<path d="M4 11c3-3 6-3 8-1.5 2-1.5 5-1.5 8 1.5-4 7-12 7-16 0z"/><path d="M4 11h16"/>',
  'shape.Head': '<path d="M6 10a6 6 0 0 1 12 0c0 5-3 10-6 10s-6-5-6-10z"/>',
  'shape.Jaw and cheeks': '<path d="M5 6v6c0 3 4 8 7 8s7-5 7-8V6"/><path d="M8.5 13h.5M15 13h.5"/>',
  'shape.Nose': '<path d="M13 4c0 5-5 8-4.5 11 .5 2 3 1 3.5 2.5.5-1.5 3-.5 3.5-2.5"/>',
  'shape.Eyes and brows': '<path d="M4 8c4-3 12-3 16 0"/><path d="M5 14c3-4 11-4 14 0-3 3-11 3-14 0z"/>',
  'shape.Mouth': '<path d="M4 12c5 5 11 5 16 0"/>',
  'shape.Proportions': '<path d="M12 4v16M8.5 7.5 12 4l3.5 3.5M8.5 16.5 12 20l3.5-3.5"/>',
  scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="3.5"/>',
  skin: '<path d="M12 4c4 5 6 7 6 10a6 6 0 0 1-12 0c0-3 2-5 6-10z"/>',
  paint: '<path d="M5 19c0-3 1-5 4-5l8-9 2 2-9 8c0 3-2 4-5 4z"/>',
  hair: '<path d="M5 20V11a7 7 0 0 1 14 0v9"/><path d="M8 13c4 0 6-2 7-5 0 3 1 4 1.5 5"/>',
  beard: '<path d="M5 8c0 8 3 12 7 12s7-4 7-12c-2 4-4 5-7 5s-5-1-7-5z"/><path d="M10 16h4"/>',
  race: '<path d="M8 8a4 4 0 0 1 8 0v4c0 3-2 5-4 5s-4-2-4-5z"/><path d="M8 10 3 6l4 7M16 10l5-4-4 7"/>',
  heritage: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c-5 5-5 11 0 16 5-5 5-11 0-16z"/>',
  body: '<circle cx="12" cy="5.5" r="2.5"/><path d="M7 11c3-2 7-2 10 0M12 10v5M9 21l3-6 3 6"/>',
  outfits: '<path d="M12 8c0-2 2-2 2-3.5a2 2 0 0 0-4 0M12 8l8 6c1 1 0 2-1 2H5c-1 0-2-1-1-2z"/>',
  sets: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  pieces: '<path d="M5 5h6v3a2 2 0 1 0 4 0V5h4v14H5z"/>',
  top: '<path d="M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3c-1 3-7 3-8 0z"/>',
  bottom: '<path d="M7 4h10l2 16h-5l-2-10-2 10H5z"/>',
  shoes: '<path d="M4 7v11h16c0-3-2-4-5-4.5S10 10 10 7z"/>',
  gloves: '<path d="M7 20V11L5 8l2-1 2 2V4h2v5-6h2v6-5h2v7l2-2 1 1-3 6v4z"/>',
  chest: '<path d="M6 5c2 2 4 2 6 1 2 1 4 1 6-1l1 7c0 4-3 6-7 8-4-2-7-4-7-8z"/>',
  shoulders: '<path d="M4 16c0-7 4-10 8-10s8 3 8 10M4 16h5c0-4 1-5 3-5s3 1 3 5h5"/>',
  arms: '<path d="M8 4h8l-1 16H9zM8 9h8M9 15h6"/>',
  belt: '<rect x="3" y="9" width="18" height="6" rx="1"/><rect x="9" y="7.5" width="6" height="9" rx="1"/>',
  legs: '<path d="M8 4h8l-1 8 1 8H8l1-8zM9 12h6"/>',
  back: '<rect x="6" y="7" width="12" height="13" rx="3"/><path d="M9 7V5a3 3 0 0 1 6 0v2M9 14h6"/>',
  hat: '<path d="M7 15V9c0-5 10-5 10 0v6M3 16c5 3 13 3 18 0"/>',
  glasses: '<circle cx="7" cy="13" r="3.5"/><circle cx="17" cy="13" r="3.5"/><path d="M10.5 12.5c1-1 2-1 3 0"/>',
  mask: '<path d="M5 8c4 1 10 1 14 0v5c0 4-4 7-7 7s-7-3-7-7zM5 9 2 8M19 9l3-1"/><circle cx="12" cy="14" r="2"/>',
  earrings: '<path d="M12 4v4"/><circle cx="12" cy="13.5" r="5.5"/>',
  neck: '<path d="M5 5c0 7 3 10 7 10s7-3 7-10"/><path d="m12 15 2.5 3-2.5 3-2.5-3z"/>',
  poses: '<circle cx="14" cy="5" r="2"/><path d="M5 9l6 1 3-1 5 3M11 10l1 5-4 5M12 15l4 5"/>',
  stats: '<path d="M5 20v-6M10 20V8M15 20v-9M20 20V4"/>',
  personality: '<path d="M4 5h16v11h-9l-4 4v-4H4z"/>',
};

const draw = (name: string, paths: string): SVGSVGElement => {
  const holder = document.createElement('div');
  holder.innerHTML = `<svg class="cd-icon cd-icon-${name}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths}</svg>`;
  return holder.firstElementChild as SVGSVGElement;
};

export const icon = (name: keyof typeof PATHS): SVGSVGElement => draw(name, PATHS[name]);

/** The picture for a part on the rail; a plain diamond for parts it doesn't know. */
export const partIcon = (id: string): SVGSVGElement => draw('part', PARTS[id] ?? PARTS[id.split('.')[0]!] ?? '<path d="m12 5 7 7-7 7-7-7z"/>');
