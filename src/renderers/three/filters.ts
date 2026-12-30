import * as THREE from 'three';
import type { CharacterFilter, Wireframe } from '../../core/options';
import { Cinematic } from './cinematic';

/** What the material shaders do per filter: 0 normal light, 1 flat, 2 cel, 3 comic, 4 sketch, 5 ink wash. */
const SHADING: Record<CharacterFilter, number> = { none: 0, flat: 1, cel: 2, comic: 3, sketch: 4, wash: 5, pixel: 2 };
/** Ink line width in pixels of an 800 pixel high picture; `pixel` counts its own big pixels. Filters without a line need no second pass. */
const INK: Partial<Record<CharacterFilter, number>> = { cel: 1.5, comic: 2.4, sketch: 1.3, wash: 1.5, pixel: 1 };
/** Height of one big pixel of the `pixel` filter, in CSS pixels. */
const PIXEL_SIZE = 4;

/** Smooth noise, 0 to 1. */
const NOISE = /* glsl */ `
float charFilterRandom( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float charFilterNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( charFilterRandom( i ), charFilterRandom( i + vec2( 1.0, 0.0 ) ), f.x ), mix( charFilterRandom( i + vec2( 0.0, 1.0 ) ), charFilterRandom( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;

const FRAGMENT_PARS = /* glsl */ `
#define CHAR_FILTER
uniform int charFilter;
uniform int charWire;
uniform float charFilterScale;
uniform float charFilterBrightness;
float charFilterStep( float edge, float x ) { float w = max( fwidth( x ), 0.004 ); return smoothstep( edge - w, edge + w, x ); }
float charFilterHatch( float across, float width ) {
  float d = abs( fract( across ) - 0.5 );
  float w = fwidth( across );
  return 1.0 - smoothstep( width * 0.5 - w, width * 0.5 + w, d );
}
${NOISE}`;

/** Runs after the lights: replaces the lit color by bands of the material's own color. */
const FRAGMENT_SHADE = /* glsl */ `
if ( charFilter > 0 ) {
  vec3 own = diffuseColor.rgb;
  float key = 0.0;
  #if NUM_DIR_LIGHTS > 0
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) key = max( key, dot( directionalLights[ i ].color, vec3( 0.3333 ) ) );
  #endif
  if ( key <= 0.0 ) key = 3.14159;
  float body = dot( own, vec3( 0.3333 ) );
  #ifdef STANDARD
    body *= 1.0 - metalnessFactor;
  #endif
  // How much of the strongest light arrives here, shadows included: 0 to about 1.
  float lit = dot( reflectedLight.directDiffuse, vec3( 0.3333 ) ) * 3.14159 / ( max( body, 0.0005 ) * key );
  vec2 at = gl_FragCoord.xy / charFilterScale;
  if ( charFilter == 1 ) {
    outgoingLight = own;
  } else if ( charFilter == 2 ) {
    vec3 shade = vec3( 0.40, 0.32, 0.47 );
    #ifdef FLAT_SHADED
      // Whole facets change tone, so a third one would only look like stray patches.
      outgoingLight = own * mix( shade * 1.25, vec3( 1.0 ), charFilterStep( 0.24, lit ) );
    #else
      vec3 tone = mix( shade, vec3( 0.72, 0.65, 0.76 ), charFilterStep( 0.12, lit ) );
      outgoingLight = own * mix( tone, vec3( 1.0 ), charFilterStep( 0.42, lit ) );
    #endif
  } else if ( charFilter == 3 ) {
    // Rows of dots at 45 degrees that grow as the light goes, then solid shade.
    vec2 grid = mat2( 0.7071, 0.7071, -0.7071, 0.7071 ) * at / 5.0;
    float dotAt = length( fract( grid ) - 0.5 );
    float size = 0.62 * ( 1.0 - smoothstep( 0.08, 0.48, lit ) );
    float w = fwidth( grid.x ) + fwidth( grid.y );
    float dots = 1.0 - smoothstep( size - w * 0.5, size + w * 0.5, dotAt );
    vec3 bright = mix( vec3( dot( own, vec3( 0.2126, 0.7152, 0.0722 ) ) ), own, 1.25 );
    outgoingLight = max( bright, 0.0 ) * mix( vec3( 1.0 ), vec3( 0.36, 0.28, 0.42 ), max( dots, 1.0 - charFilterStep( 0.08, lit ) ) );
  } else if ( charFilter == 5 ) {
    // Ink wash: light colors go pale with one flat shadow, dark ones become brushed ink.
    float gray = dot( own, vec3( 0.2126, 0.7152, 0.0722 ) );
    float value = pow( clamp( gray, 0.0, 1.0 ), 0.4545 );
    // Strokes run down and to the left, with bristles along them.
    vec2 stroke = vec2( dot( at, vec2( 0.86, -0.5 ) ), dot( at, vec2( 0.5, 0.86 ) ) );
    float broad = charFilterNoise( stroke * vec2( 0.032, 0.007 ) );
    float bristle = charFilterNoise( stroke * vec2( 0.75, 0.022 ) );
    float light = lit + ( broad - 0.5 ) * 0.16;
    float day = charFilterStep( 0.36, light );
    float pale = smoothstep( 0.42, 0.66, value );
    // Skin and light cloth.
    vec3 paper = mix( mix( vec3( gray ), own, 0.5 ), vec3( 1.0, 0.975, 0.955 ), 0.66 * smoothstep( 0.5, 0.88, value ) );
    paper *= mix( vec3( 0.60, 0.51, 0.50 ), vec3( 1.0 ), day );
    // Hair and dark cloth: pools of ink, lighter where a stroke caught the light.
    vec3 tint = mix( vec3( gray ), own, 0.4 ) * vec3( 0.92, 0.95, 1.1 );
    vec3 inked = tint * mix( 0.5, 0.95, day ) + vec3( 0.007, 0.0075, 0.011 );
    inked *= 0.72 + 0.55 * smoothstep( 0.44, 0.6, broad * 0.65 + bristle * 0.35 );
    inked = mix( inked, inked * 1.6 + 0.012, day * smoothstep( 0.55, 0.8, bristle ) * 0.5 );
    // Hatching where light turns to shade, dots in a few patches of it.
    float turnTo = smoothstep( 0.12, 0.3, light ) * ( 1.0 - smoothstep( 0.4, 0.62, light ) );
    float patches = charFilterNoise( at * 0.013 + 7.0 );
    float hatch = charFilterHatch( stroke.x / 3.4, 0.42 ) * turnTo * smoothstep( 0.42, 0.55, patches );
    inked = mix( inked, inked * 2.2 + 0.03, hatch * 0.6 );
    vec2 cells = fract( at / 3.6 ) - 0.5;
    float dots = ( 1.0 - smoothstep( 0.22, 0.34, length( cells ) ) ) * smoothstep( 0.64, 0.86, 1.0 - patches ) * smoothstep( 0.5, 0.75, light );
    inked = mix( inked, vec3( 0.23, 0.23, 0.26 ), dots * 0.45 );
    outgoingLight = mix( inked, paper, pale );
  } else {
    // Pencil: darker areas get more layers of hatching.
    float value = pow( clamp( dot( own, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0, 1.0 ), 0.4545 );
    float dark = 1.0 - ( 0.35 + 0.65 * value ) * mix( 0.45, 1.0, smoothstep( 0.0, 0.7, lit ) );
    float wobble = 0.35 * sin( at.x * 0.045 ) + 0.35 * sin( at.y * 0.06 );
    float lines = charFilterHatch( ( at.x + at.y ) / 6.5 + wobble, 0.75 * smoothstep( 0.2, 0.62, dark ) );
    lines = max( lines, charFilterHatch( ( at.x - at.y ) / 7.0 + wobble, 0.7 * smoothstep( 0.42, 0.85, dark ) ) );
    float grain = fract( sin( dot( floor( at * 1.5 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    outgoingLight = vec3( mix( 0.90, 0.11, lines * ( 0.72 + 0.28 * grain ) ) - 0.22 * dark );
  }
  outgoingLight *= charFilterBrightness;
}
if ( charWire == 1 ) {
  // Lines that show on what they lie on.
  outgoingLight = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) > 0.12 ? vec3( 0.01, 0.02, 0.06 ) : vec3( 0.32, 0.62, 0.85 );
} else if ( charWire == 2 ) outgoingLight = vec3( 0.16 + 0.42 * clamp( normal.z, 0.0, 1.0 ) );
else if ( charWire == 3 ) outgoingLight = vec3( 0.01, 0.02, 0.06 );
else if ( charWire == 4 ) outgoingLight = vec3( 0.05, 0.28, 0.75 );
`;

/** Bump maps and painted relief would tear the edges of the bands. */
const FRAGMENT_NORMAL = '#include <emissivemap_fragment>\nif ( charFilter > 1 ) normal = nonPerturbedNormal;';

const POST_FRAGMENT = /* glsl */ `
#include <common>
uniform sampler2D picture;
uniform highp sampler2D depth;
uniform vec2 texel;
uniform float near;
uniform float far;
uniform float ink;
uniform vec3 inkColor;
uniform bool gray;
uniform float levels;
uniform vec4 backdrop;
uniform float wash;
varying vec2 vUv;
${NOISE}
float distanceAt( vec2 uv ) {
  float d = texture2D( depth, uv ).x;
  return ( near * far ) / ( far - d * ( far - near ) );
}

// How much of the disc around this point lies on something clearly nearer,
// so lines sit just outside a shape and thin hair keeps its color.
float line( vec2 at, float ink ) {
  if ( ink <= 0.0 ) return 0.0;
  float here = distanceAt( at );
  float hits = 0.0;
  for ( int i = 0; i < 16; i ++ ) {
    float a = 2.39996 * float( i );
    vec2 by = vec2( cos( a ), sin( a ) ) * ink * sqrt( ( float( i ) + 0.5 ) / 16.0 );
    // Big pixels only look straight up, down and to the sides.
    if ( levels > 0.0 ) by = ( i % 2 == 0 ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) ) * min( ink, 1.0 + float( i / 8 ) );
    float one = distanceAt( at + by * texel );
    float two = distanceAt( at - by * texel );
    float closest = min( one, two );
    // A slope has the same step on both sides and cancels out. Far scenery gets no ink.
    float edge = 2.0 * here - one - two;
    hits += closest < 12.0 && here - closest > 0.0 ? smoothstep( 0.012, 0.022, edge ) : 0.0;
  }
  return smoothstep( 0.02, 0.35, hits / 16.0 );
}

void main() {
  // The middle of the big pixel, or neighbors blend into stripes.
  vec2 at = levels > 0.0 ? ( floor( vUv / texel ) + 0.5 ) * texel : vUv;
  vec4 color = texture2D( picture, at );
  gl_FragColor = vec4( color.a > 0.0 ? color.rgb / color.a : vec3( 0.0 ), 1.0 );
  if ( gray ) gl_FragColor.rgb = vec3( dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  if ( levels > 0.0 ) {
    // Fewer brightness steps, same hue.
    float top = max( max( gl_FragColor.r, gl_FragColor.g ), max( gl_FragColor.b, 0.001 ) );
    gl_FragColor.rgb *= max( 1.0, floor( top * levels + 0.5 ) ) / levels / top;
  }
  float alpha = levels > 0.0 ? step( 0.5, color.a ) : color.a;
  vec4 result = vec4( gl_FragColor.rgb * alpha, alpha );
  if ( wash > 0.0 ) {
    // A loose pen: the line wanders, swells and breaks off, and a second one runs beside it.
    vec2 px = vUv / texel / wash;
    vec2 drift = vec2( charFilterNoise( px * 0.035 ), charFilterNoise( px * 0.035 + 40.0 ) ) - 0.5;
    float press = charFilterNoise( px * 0.028 + 90.0 );
    float drawn = line( at + drift * 1.6 * wash * texel, ink * ( 0.75 + 0.7 * press ) );
    float again = line( at + ( drift.yx * 9.0 + vec2( 2.0, -1.5 ) ) * wash * texel, ink * 0.6 ) * smoothstep( 0.6, 0.7, charFilterNoise( px * 0.02 + 17.0 ) );
    drawn = max( drawn * smoothstep( 0.08, 0.3, press ), again * 0.75 );
    // Screentone spilling over the edge of dark shapes, in patches.
    float spot = smoothstep( 0.7, 0.72, charFilterNoise( px * 0.011 + 5.0 ) );
    if ( spot > 0.0 && ink > 0.0 ) {
      float near = line( at, ink * 7.0 );
      vec4 beside = texture2D( picture, at - vec2( 0.0, 9.0 * wash ) * texel );
      float dotted = 1.0 - smoothstep( 0.24, 0.36, length( fract( px / 3.6 ) - 0.5 ) );
      float over = near * dotted * spot * beside.a * ( 1.0 - smoothstep( 0.1, 0.2, max( beside.r, beside.g ) ) ) * ( 1.0 - result.a );
      result = mix( result, vec4( vec3( 0.42, 0.42, 0.45 ), 1.0 ), over * 0.8 );
    }
    // White dashes just inside the edges of dark cloth and hair.
    float dark = result.a * ( 1.0 - smoothstep( 0.3, 0.42, max( result.r, result.g ) ) );
    float dash = line( at + vec2( 5.0, 4.0 ) * wash * texel, ink * 0.7 ) * step( fract( ( px.x + px.y ) / 13.0 ), 0.62 ) * smoothstep( 0.66, 0.7, charFilterNoise( px * 0.013 + 61.0 ) );
    result.rgb = mix( result.rgb, vec3( 0.93 ), dash * dark * 0.85 );
    result = mix( result, vec4( inkColor, 1.0 ), drawn );
  } else result = mix( result, vec4( inkColor, 1.0 ), line( at, ink ) );
  gl_FragColor = result + vec4( backdrop.rgb * backdrop.a, backdrop.a ) * ( 1.0 - result.a );
}
`;

/**
 * Draws the character flat, cel shaded and so on. The shading is added to the
 * materials the character already has, so tints, textures, cut-out hair and
 * swaying cloth keep working; ink lines and big pixels are a second pass.
 * With `none` nothing is touched and the scene renders as before.
 */
export class CharacterFilters {
  private readonly uniforms = {
    charFilter: { value: 0 },
    charWire: { value: 0 },
    charFilterScale: { value: 1 },
    charFilterBrightness: { value: 1 },
  };
  private readonly patched = new WeakSet<THREE.Material>();
  private filter: CharacterFilter = 'none';
  private outline = 1;
  wireframe: Wireframe = 'off';
  cinematic = false;
  private film: Cinematic | null = null;
  private target: THREE.WebGLRenderTarget | null = null;
  private quad: { scene: THREE.Scene; camera: THREE.Camera; material: THREE.ShaderMaterial; geometry: THREE.BufferGeometry } | null = null;
  private readonly size = new THREE.Vector2();

  set(filter: CharacterFilter, outline: number, brightness: number): void {
    this.filter = filter;
    this.outline = outline;
    this.uniforms.charFilter.value = SHADING[filter];
    this.uniforms.charFilterBrightness.value = brightness;
  }

  /** Adds the shading to materials under `root` that don't have it yet. Unlit ones stay as they are. */
  prepare(root: THREE.Object3D): void {
    if (this.filter === 'none' && this.wireframe === 'off') return;
    root.traverse((node) => {
      const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) this.patch(m);
    });
  }

  private patch(material: THREE.Material): void {
    if (this.patched.has(material)) return;
    this.patched.add(material);
    const lit = material as Partial<THREE.MeshStandardMaterial & THREE.MeshLambertMaterial & THREE.MeshToonMaterial>;
    if (!lit.isMeshStandardMaterial && !lit.isMeshLambertMaterial && !lit.isMeshToonMaterial) return;
    const before = material.onBeforeCompile;
    // The default key is the source of `onBeforeCompile`, so take it before replacing that.
    const key = `${material.customProgramCacheKey()}|filters`;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
        .replace('#include <emissivemap_fragment>', FRAGMENT_NORMAL)
        .replace('#include <opaque_fragment>', `${FRAGMENT_SHADE}\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => key;
    material.needsUpdate = true;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, root: THREE.Object3D): void {
    this.prepare(root);
    const { width, height } = renderer.getDrawingBufferSize(this.size);
    const scale = Math.max(1, height / 800);
    this.uniforms.charFilterScale.value = scale;
    const ink = INK[this.filter];
    if (ink === undefined) {
      if (this.cinematic && this.filter === 'none' && this.wireframe === 'off') (this.film ??= new Cinematic()).render(renderer, scene, camera);
      else this.shoot(renderer, scene, camera, root);
      return;
    }

    const pixels = this.filter === 'pixel';
    const cell = pixels ? PIXEL_SIZE * renderer.getPixelRatio() : 1;
    const target = this.resizeTarget(Math.max(1, Math.round(width / cell)), Math.max(1, Math.round(height / cell)), pixels);
    const { material, scene: quad, camera: flat } = (this.quad ??= createQuad());
    const u = material.uniforms;
    const background = scene.background;
    const backdrop = background instanceof THREE.Color ? background : null;
    // A plain color goes in afterwards, past the tone mapping, as when three.js clears to it.
    if (backdrop) {
      scene.background = null;
      const { r, g, b } = backdrop.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
      u.backdrop!.value.set(r, g, b, 1);
    } else u.backdrop!.value.set(0, 0, 0, 0);
    renderer.setRenderTarget(target);
    try {
      this.shoot(renderer, scene, camera, root);
    } finally {
      renderer.setRenderTarget(null);
      scene.background = background;
    }
    u.picture!.value = target.texture;
    u.depth!.value = target.depthTexture;
    u.texel!.value.set(1 / target.width, 1 / target.height);
    u.near!.value = camera.near;
    u.far!.value = camera.far;
    u.ink!.value = pixels ? Math.round(this.outline) : ink * this.outline * scale;
    u.inkColor!.value.set(this.filter === 'sketch' ? 0x3a3a3e : 0x17121a).convertLinearToSRGB();
    u.gray!.value = this.filter === 'sketch';
    u.levels!.value = pixels ? 12 : 0;
    u.wash!.value = this.filter === 'wash' ? scale : 0;
    renderer.render(quad, flat);
  }

  /** The picture, with the triangles of the character drawn in if wanted. */
  private shoot(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, root: THREE.Object3D): void {
    if (this.wireframe === 'off') return void renderer.render(scene, camera);
    const wire = this.uniforms.charWire;
    const materials = new Map<THREE.MeshStandardMaterial, readonly [boolean, number, number]>();
    const outlines: THREE.Object3D[] = [];
    root.traverseVisible((node) => {
      if (/\.ink$/.test(node.name)) outlines.push(node);
      else for (const m of [(node as THREE.Mesh).material ?? []].flat()) if ('wireframe' in m) materials.set(m as THREE.MeshStandardMaterial, [m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits]);
    });
    const { autoClear } = renderer;
    try {
      for (const o of outlines) o.visible = false;
      if (this.wireframe === 'lines') root.visible = false; // only what stands around it
      for (const m of materials.keys()) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      wire.value = this.wireframe === 'clay' ? 2 : 0;
      renderer.render(scene, camera);
      root.visible = true;
      for (const m of materials.keys()) m.wireframe = true;
      wire.value = { over: 1, clay: 3, lines: 4 }[this.wireframe];
      renderer.autoClear = false;
      renderer.render(root, camera);
    } finally {
      renderer.autoClear = autoClear;
      root.visible = true;
      for (const o of outlines) o.visible = true;
      for (const [m, [polygonOffset, polygonOffsetFactor, polygonOffsetUnits]] of materials) Object.assign(m, { wireframe: false, polygonOffset, polygonOffsetFactor, polygonOffsetUnits });
      wire.value = 0;
    }
  }

  private resizeTarget(width: number, height: number, pixels: boolean): THREE.WebGLRenderTarget {
    const samples = pixels ? 0 : 4;
    if (this.target && this.target.samples !== samples) this.releaseTarget();
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthTexture: new THREE.DepthTexture(width, height),
      });
    } else if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height);
    return this.target;
  }

  private releaseTarget(): void {
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.target = null;
  }

  dispose(): void {
    this.film?.dispose();
    this.film = null;
    this.releaseTarget();
    this.quad?.material.dispose();
    this.quad?.geometry.dispose();
    this.quad = null;
  }
}

function createQuad() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      picture: { value: null },
      depth: { value: null },
      texel: { value: new THREE.Vector2() },
      near: { value: 0.1 },
      far: { value: 1 },
      ink: { value: 1 },
      inkColor: { value: new THREE.Color() },
      gray: { value: false },
      levels: { value: 0 },
      wash: { value: 0 },
      backdrop: { value: new THREE.Vector4() },
    },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: POST_FRAGMENT,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  return { scene, camera: new THREE.Camera(), material, geometry };
}
