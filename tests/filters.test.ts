import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterFilters } from '../src/renderers/three';

/** Runs a material's shader hook on the shader three.js would give it. */
function compile(material: THREE.Material, type: 'standard' | 'lambert' | 'toon') {
  const { vertexShader, fragmentShader } = THREE.ShaderLib[type]!;
  const shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
  material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return shader;
}

const under = (...materials: THREE.Material[]) => {
  const root = new THREE.Group();
  for (const m of materials) root.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  return root;
};

describe('character filters', () => {
  it('leaves materials alone without a filter, and never touches unlit ones', () => {
    const lit = new THREE.MeshStandardMaterial();
    const unlit = new THREE.MeshBasicMaterial();
    const before = [lit.onBeforeCompile, unlit.onBeforeCompile];
    const filters = new CharacterFilters();
    filters.prepare(under(lit, unlit));
    expect(lit.onBeforeCompile).toBe(before[0]);
    filters.set('cel', 1, 1);
    filters.prepare(under(lit, unlit));
    expect(lit.onBeforeCompile).not.toBe(before[0]);
    expect(unlit.onBeforeCompile).toBe(before[1]);
  });

  it('finds its place in every lit shader of the installed three.js', () => {
    const filters = new CharacterFilters();
    filters.set('flat', 1, 1);
    for (const [type, material] of [
      ['standard', new THREE.MeshStandardMaterial()],
      ['lambert', new THREE.MeshLambertMaterial()],
      ['toon', new THREE.MeshToonMaterial()],
    ] as const) {
      filters.prepare(under(material));
      const { fragmentShader, uniforms } = compile(material, type);
      expect(fragmentShader).toContain('uniform int charFilter;');
      expect(fragmentShader).toContain('normal = nonPerturbedNormal;');
      expect(fragmentShader).toContain('outgoingLight = own;');
      expect(uniforms.charFilter!.value).toBe(1);
      filters.set('sketch', 1, 1);
      expect(uniforms.charFilter!.value).toBe(4); // switches without a new shader
      filters.set('wash', 1, 1);
      expect(uniforms.charFilter!.value).toBe(5);
      filters.set('flat', 1, 1);
    }
  });

  it("keeps a material's own shader changes, once, and keeps different shaders apart", () => {
    const own = (name: string) => {
      const m = new THREE.MeshStandardMaterial();
      m.onBeforeCompile = (shader) => void (shader.vertexShader = `// ${name}\n${shader.vertexShader}`);
      m.customProgramCacheKey = () => name;
      return m;
    };
    const [a, b] = [own('sway'), own('fabric')];
    const filters = new CharacterFilters();
    filters.set('cel', 1, 1);
    filters.prepare(under(a, b));
    filters.prepare(under(a, b));
    const shader = compile(a, 'standard');
    expect(shader.vertexShader.startsWith('// sway')).toBe(true);
    expect(shader.fragmentShader.split('uniform int charFilter;')).toHaveLength(2);
    expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey());
  });
});
