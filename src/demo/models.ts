/** The "Unstandardized Models" section: which model is on stage, its own animations, and files people add. */
import type { Credit } from '../core';
import type { GameExport } from '../core/gameExport';
import type { ModelLook, ModelRenderer } from '../renderers/models';
import { readGlb } from '../renderers/models/glb';
import { vrmFiles } from '../content/vrm/files';
import { button } from '../ui/dom';
import { fileButton } from './files';
import { download, modelEditor } from './modelEditor';

const BY = { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' };
/** `here` once its file is in public/models: the others are not listed. */
const CREDITED: Record<string, { name: string; here: boolean; look?: ModelLook; credit?: Credit }> = {
  // Original, built by assets-src/ultra-low-poly.
  courier: { name: 'Courier', here: true, credit: { text: 'Courier, an original model of this project' } },
  nagi: { name: 'Nagi', here: true, credit: { text: 'Nagi, made for this project' } },
  'little-red': {
    name: 'Little Red',
    here: true,
    look: { flat: true },
    credit: { text: 'Little Red (version 2) by fangzhangmnm', url: 'https://sketchfab.com/3d-models/little-red-version-2-07364e40b9824c65b5ddc2683cf7e82f', ...BY },
  },
  'detective-girl': {
    name: 'Detective Girl',
    here: true,
    look: { flat: true, backward: true },
    credit: { text: 'Detective Girl by borobon', url: 'https://sketchfab.com/3d-models/detective-girl-434581dbb7a84abf9cc86b5da4db6eec', ...BY },
  },
  'navy-swimmer': {
    name: 'Navy Swimmer',
    here: true,
    credit: { text: 'Low Poly Navy Swimmer by Vault Models', url: 'https://sketchfab.com/3d-models/low-poly-navy-swimmer-rigged-3d-character-7fc033cdf2024cfab3d2db9b995af8de', ...BY },
  },
};
const SHIPPED = Object.fromEntries(Object.entries(CREDITED).filter(([, { here }]) => here));

const files = vrmFiles(
  Object.fromEntries(Object.keys(SHIPPED).map((id) => [id, `${import.meta.env.BASE_URL}models/${id}/${id}.glb`])),
  { database: 'character-designer-glb', nameOf: (data) => readGlb(data).title },
);

/** Elster opens first wherever her file was added. It has no license, so it is not in this repo: this is only its id. */
const FIRST = 'file-7f5d5507c590ef072e9c73fc';

/** What is on stage; kept while people look at other sections. */
let shown = '';
let open: { name: string; data: ArrayBuffer; credit: Credit | null; clips: number; edited: () => Promise<Uint8Array<ArrayBuffer>> | null } | null = null;

export function attachModels(renderer: ModelRenderer, creditChanged: () => void): void {
  const footer = document.querySelector('.cd-stage-footer');
  if (!footer) return;
  footer.querySelector('.anim-test')?.remove();
  const row = (label: string) => {
    const r = document.createElement('div');
    r.style.cssText = 'display:flex;gap:6px;max-width:100%;overflow-x:auto;scrollbar-width:none;padding:3px';
    r.setAttribute('role', 'group');
    r.setAttribute('aria-label', label);
    return r;
  };
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.className = 'sprite-status';
  const report = (message: string) => (status.textContent = message);
  const pick = document.createElement('select');
  pick.className = 'cd-roll-select';
  pick.setAttribute('aria-label', 'Model');
  const clips = row('Animations');

  const mark = () => clips.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.clip === (renderer.playing ?? '');
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('cd-btn-primary', on);
  });
  const clip = (label: string, name: string | null) => {
    const b = button(label, () => {
      renderer.play(name);
      mark();
    }, 'cd-btn cd-btn-small');
    b.dataset.clip = name ?? '';
    return b;
  };

  const show = async (id: string) => {
    shown = pick.value = id;
    const none = !id;
    pick.hidden = editor.button.hidden = none;
    if (none) {
      remove.hidden = true;
      open = null;
      renderer.hide();
      await editor.load('');
      clips.replaceChildren();
      creditChanged();
      report('Add a .glb file to see it here. It stays in this browser.');
      return;
    }
    remove.hidden = id in SHIPPED;
    report('Loading…');
    try {
      const data = await files.get(id);
      if (!data) throw new Error('its file is not here');
      const own = readGlb(data).credit;
      const credit = SHIPPED[id]?.credit ?? own;
      if (!(await renderer.show(data, credit, SHIPPED[id]?.look))) return; // another one was picked meanwhile
      open = { name: pick.selectedOptions[0]!.text, data, credit, clips: renderer.clips.length, edited: () => (editor.changed ? renderer.edited(data) : null) };
      await editor.load(id);
      clips.replaceChildren(...(renderer.clips.length ? [clip('Stand still', null), ...renderer.clips.map((name) => clip(name.replace(/^.*\|/, '').replace(/_/g, ' ') || 'Animation', name))] : []));
      mark();
      creditChanged();
      report('');
    } catch (error) {
      report(`Couldn't open this model: ${error instanceof Error ? error.message : String(error)}.`);
    }
  };
  const list = async () => {
    const added = (await files.list()).sort((a, b) => Number(b.id === FIRST) - Number(a.id === FIRST));
    pick.replaceChildren(...Object.entries(SHIPPED).map(([id, { name }]) => new Option(name, id)), ...added.map(({ id, name }) => new Option(name, id)));
    if (!(shown in SHIPPED) && !added.some(({ id }) => id === shown)) shown = added[0]?.id === FIRST ? FIRST : Object.keys(SHIPPED)[0] ?? added[0]?.id ?? '';
  };

  const add = fileButton('Add model (.glb)', '.glb', async (file) => {
    const { id } = await files.add(await file.arrayBuffer(), file.name.replace(/\.glb$/i, ''));
    await list();
    await show(id);
  }, report);
  add.title = 'The file stays in this browser.';
  const remove = button('Remove', () => {
    void files.remove(shown).then(() => editor.forget()).then(list).then(() => show(shown));
  }, 'cd-btn cd-btn-small');
  remove.hidden = true;
  pick.addEventListener('change', () => void show(pick.value));

  const editor = modelEditor(renderer, report, async () => {
    const { name, data } = await modelExport().run();
    download(name, data, 'model/gltf-binary');
  });
  const controls = row('Model');
  controls.append(pick, add, remove, editor.button);
  const panel = document.createElement('div');
  panel.className = 'anim-test';
  panel.style.cssText = 'display:flex;flex-direction:column;gap:6px;max-width:100%';
  panel.append(clips, controls, status);
  footer.append(panel);
  void list().then(() => show(shown));
}

/** The file itself, with only the changes made here written into it: nothing is converted, so nothing is lost. */
export function modelExport(): GameExport & { run(): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; summary: string }> } {
  return {
    about: 'The GLB file of the model on stage, with your changes to its shape and textures, if there are any, and with its own skeleton, textures and animations.',
    async run() {
      if (!open) throw new Error('no model is open');
      const { name, credit, clips } = open;
      const changed = await open.edited();
      const data = changed ?? new Uint8Array(open.data);
      return {
        name: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model'}.glb`,
        data,
        summary: `${changed ? 'With your changes. ' : ''}${clips} ${clips === 1 ? 'animation' : 'animations'}, ${(data.byteLength / 1e6).toFixed(1)} MB.${credit ? ` Credit: ${[credit.text, credit.license, credit.url].filter(Boolean).join(', ')}.` : ''}`,
      };
    },
  };
}
