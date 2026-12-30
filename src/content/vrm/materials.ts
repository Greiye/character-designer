/** VRM's toon material (MToon) on three.js' Lambert one, so the maker's lights and filters work on it. */
import * as THREE from 'three';
import type { VrmToon } from './file';

export type GetTexture = (index: number | undefined, color?: boolean) => THREE.Texture | null;

function color(value: number[] | undefined, srgb: boolean, fallback = 1): THREE.Color {
  const [r = fallback, g = fallback, b = fallback] = value ?? [];
  return new THREE.Color().setRGB(r, g, b, srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
}

/** Two tones instead of a falloff: the picked color in the light, the shade color out of it. */
const TOON_LIGHT = THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
  /void RE_Direct_Lambert[\s\S]*?\n}/,
  /* glsl */ `void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float dotNL = dot( geometryNormal, directLight.direction );
  vec3 tone = mix( toonShaded, material.diffuseColor, clamp( ( dotNL - toonEdge.x ) / max( toonEdge.y - toonEdge.x, 0.0001 ), 0.0, 1.0 ) );
  #ifdef CHAR_FILTER
    // Filters draw their own shade from how much light arrives. Faces that are always lit stay so.
    if ( charFilter > 1 ) tone = material.diffuseColor * ( toonEdge.y < 0.0 ? 1.0 : saturate( dotNL ) );
  #endif
  reflectedLight.directDiffuse += directLight.color * tone * RECIPROCAL_PI;
}`,
);

/** `base`: the plain glTF version of the main texture, which knows its offset and UV set. */
export function toonMaterial(def: VrmToon, texture: GetTexture, base: THREE.Texture | null = null): THREE.MeshLambertMaterial {
  const map = base ?? texture(def.map, true);
  const glow = color(def.emissive, def.srgb, 0);
  const material = new THREE.MeshLambertMaterial({
    map,
    color: color(def.color, def.srgb),
    emissive: glow,
    emissiveMap: glow.r + glow.g + glow.b > 0 ? texture(def.emissiveMap, true) : null,
    side: def.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    transparent: def.alpha === 'BLEND',
    alphaTest: def.alpha === 'MASK' ? def.cutoff : 0,
    opacity: def.alpha === 'BLEND' ? (def.color?.[3] ?? 1) : 1,
    depthWrite: def.depthWrite,
  });
  const uniforms = {
    toonShade: { value: color(def.shade, def.srgb) },
    toonShadeMap: { value: texture(def.shadeMap, true) },
    toonEdge: { value: new THREE.Vector2(def.from, def.to) },
  };
  const mapped = !!map && !!uniforms.toonShadeMap.value;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 toonShade;\nuniform sampler2D toonShadeMap;\nuniform vec2 toonEdge;\nvec3 toonShaded;')
      .replace('#include <map_fragment>', `#include <map_fragment>\ntoonShaded = toonShade${mapped ? ' * texture2D( toonShadeMap, vMapUv ).rgb' : ''};`)
      .replace('#include <lights_lambert_pars_fragment>', TOON_LIGHT);
  };
  material.customProgramCacheKey = () => `vrm-toon:${mapped}`;
  return material;
}

/** The back of a slightly larger copy, seen as a line around the mesh. */
export function outlineMaterial(def: VrmToon, texture: GetTexture): THREE.MeshBasicMaterial | null {
  const { outline } = def;
  if (!outline || def.alpha === 'BLEND') return null;
  const map = def.alpha === 'MASK' ? texture(def.map, true) : null;
  const material = new THREE.MeshBasicMaterial({ color: color(outline.color, def.srgb), side: THREE.BackSide, map, alphaTest: map ? def.cutoff : 0 });
  const mask = texture(outline.mask);
  const uniforms = { outlineWidth: { value: outline.width }, outlineMask: { value: mask } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float outlineWidth;\nuniform sampler2D outlineMask;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * outlineWidth${mask ? ` * texture2D( outlineMask, uv ).${outline.channel}` : ''};`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\ndiffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif');
  };
  material.customProgramCacheKey = () => `vrm-outline:${mask ? outline.channel : ''}`;
  return material;
}
