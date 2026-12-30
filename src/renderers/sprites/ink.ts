/**
 * Turns a rendered cell into a drawing, on the GPU: flat colors with one hard
 * shadow and one light tone, an ink line around the figure and where one part
 * passes in front of another.
 *
 * - `pixel`: every sprite pixel takes the most typical of the samples under
 *   it, never a mix (dark marks on light count extra, for faces), so there are no blurred or half-transparent pixels.
 * - `smooth`: drawn larger, then scaled down with soft edges.
 */
import * as THREE from 'three';

export const SPRITE_STYLES = ['pixel', 'smooth'] as const;
export type SpriteStyle = (typeof SPRITE_STYLES)[number];

/** `plate` is for tracing: one sample per pixel, hard edges, lines as wide as asked. */
export type InkStyle = SpriteStyle | 'plate';

/** Samples across one sprite pixel. */
export const SAMPLES: Record<InkStyle, number> = { pixel: 4, smooth: 3, plate: 1 };

/** Widest ink line, in samples. */
const MAX_RADIUS = 5;

const VERTEX = `void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/** Shades the samples and gathers them into one color and depth per pixel. Alpha is the distance in meters, 0 where empty. */
const GATHER = `
#define N __N__
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tLit;
uniform highp sampler2D tDepth;
uniform float depthRange;
out vec4 result;

const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );

vec3 tone( vec4 color, vec3 lit ) {
  vec3 c = color.rgb / max( color.a, 1e-3 );
  float light = dot( lit, LUMA ) / max( dot( color.rgb, LUMA ), 1e-4 );
  if ( light < 0.22 ) return c * vec3( 0.5, 0.42, 0.52 );
  if ( light > 0.93 ) return min( c * 1.18 + 0.012, vec3( 1.0 ) );
  return c * 0.94;
}

void main() {
  ivec2 at = ivec2( gl_FragCoord.xy ) * N;
  vec3 colors[ N * N ];
  float depth = 1e9;
  int count = 0;
  for ( int y = 0; y < N; y ++ ) for ( int x = 0; x < N; x ++ ) {
    ivec2 p = at + ivec2( x, y );
    vec4 c = texelFetch( tColor, p, 0 );
    if ( c.a < 0.5 ) continue;
    colors[ count ++ ] = sqrt( tone( c, texelFetch( tLit, p, 0 ).rgb ) );
    depth = min( depth, texelFetch( tDepth, p, 0 ).r );
  }
  if ( count * 5 < N * N * 2 ) { result = vec4( 0.0 ); return; }
  vec3 best = colors[ 0 ];
  float bestSum = 1e9;
  for ( int i = 0; i < count; i ++ ) {
    float sum = 0.0;
    for ( int j = 0; j < count; j ++ ) sum += min( distance( colors[ i ], colors[ j ] ), 0.25 );
    if ( sum < bestSum ) { bestSum = sum; best = colors[ i ]; }
  }
  // Eyes, brows and mouths are thinner than a pixel: a dark mark on something light wins with a fifth of the samples.
  float light = dot( best, LUMA );
  int marks = 0;
  vec3 mark = best;
  for ( int i = 0; i < count; i ++ ) {
    float l = dot( colors[ i ], LUMA );
    if ( light < 0.5 || l > light * 0.55 ) continue;
    marks ++;
    if ( l < dot( mark, LUMA ) ) mark = colors[ i ];
  }
  if ( marks * 5 >= N * N ) best = mark;
  result = vec4( best * best, 0.01 + depth * depthRange );
}`;

/** Draws the lines. */
const INK = `
#define R __R__
precision highp float;
uniform sampler2D tCell;
uniform ivec2 size;
uniform float radius;
uniform float outline;
uniform float step_;
out vec4 result;

vec4 at( ivec2 p ) {
  return any( lessThan( p, ivec2( 0 ) ) ) || any( greaterThanEqual( p, size ) ) ? vec4( 0.0 ) : texelFetch( tCell, p, 0 );
}
vec3 ink( vec3 c ) { return mix( c * c * 0.16, vec3( 0.006, 0.004, 0.009 ), 0.55 ); }

void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  vec4 here = at( p );
  vec4 near = vec4( 0.0, 0.0, 0.0, 1e9 );
  for ( int y = -R; y <= R; y ++ ) for ( int x = -R; x <= R; x ++ ) {
    if ( float( x * x + y * y ) > radius * radius ) continue;
    vec4 c = at( p + ivec2( x, y ) );
    if ( c.a > 0.0 && c.a < near.a ) near = c;
  }
  if ( here.a == 0.0 ) {
    result = near.a < 1e8 && outline > 0.5 ? vec4( ink( near.rgb ), 1.0 ) : vec4( 0.0 );
    return;
  }
  // Something clearly in front of this pixel: its line falls on what is behind.
  result = vec4( outline > 0.5 && here.a - near.a > step_ ? mix( ink( near.rgb ), here.rgb * 0.3, 0.45 ) : here.rgb, 1.0 );
}`;

/** Scales down, and writes the colors an image file has: sRGB, not multiplied by alpha. */
const PRINT = `
#define N __N__
precision highp float;
uniform sampler2D tCell;
out vec4 result;
vec3 srgb( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, 0.0 ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
void main() {
  vec4 sum = vec4( 0.0 );
  for ( int y = 0; y < N; y ++ ) for ( int x = 0; x < N; x ++ ) {
    vec4 c = texelFetch( tCell, ivec2( gl_FragCoord.xy ) * N + ivec2( x, y ), 0 );
    sum += vec4( srgb( c.rgb ) * c.a, c.a );
  }
  result = sum.a > 0.0 ? vec4( sum.rgb / sum.a, sum.a / float( N * N ) ) : vec4( 0.0 );
}`;

function pass(fragment: string, uniforms: Record<string, unknown>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERTEX,
    fragmentShader: fragment,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
}

export interface CellSize {
  width: number;
  height: number;
}

/** Draws one sprite at a time and hands back its pixels. */
export class InkPress {
  private readonly gl: THREE.WebGLRenderer;
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly ambient = new THREE.AmbientLight(0xffffff, Math.PI);
  private readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  private targets: { key: string; color: THREE.WebGLRenderTarget; lit: THREE.WebGLRenderTarget; cell: THREE.WebGLRenderTarget; inked: THREE.WebGLRenderTarget; printed: THREE.WebGLRenderTarget } | null = null;
  private passes: { style: InkStyle; gather: THREE.ShaderMaterial; ink: THREE.ShaderMaterial; print: THREE.ShaderMaterial } | null = null;

  constructor() {
    this.gl = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    this.gl.setPixelRatio(1);
    this.gl.setClearColor(0x000000, 0);
    this.quad.frustumCulled = false;
  }

  /**
   * The picture as RGBA rows, bottom row first. `light` points from the
   * character to the light, in world space; `line` is the ink line's width in
   * sprite pixels (0 for none; `pixel` always draws one pixel).
   */
  async draw(scene: THREE.Scene, camera: THREE.OrthographicCamera, size: CellSize, style: InkStyle, line: number, light: THREE.Vector3): Promise<Uint8Array> {
    const { gl } = this;
    const targets = this.prepare(size, style);
    const { gather, ink, print } = this.passes!;
    scene.add(this.ambient);
    gl.setRenderTarget(targets.color);
    gl.clear();
    gl.render(scene, camera);
    scene.remove(this.ambient);
    // The same picture lit from one side; compared with the first it gives the light on every sample, whatever the material.
    this.sun.position.copy(light);
    scene.add(this.sun);
    gl.setRenderTarget(targets.lit);
    gl.clear();
    gl.render(scene, camera);
    scene.remove(this.sun);

    gather.uniforms.tColor!.value = targets.color.texture;
    gather.uniforms.tLit!.value = targets.lit.texture;
    gather.uniforms.tDepth!.value = targets.color.depthTexture;
    gather.uniforms.depthRange!.value = camera.far - camera.near;
    this.run(gather, targets.cell);
    ink.uniforms.tCell!.value = targets.cell.texture;
    (ink.uniforms.size!.value as THREE.Vector2).set(targets.cell.width, targets.cell.height);
    ink.uniforms.outline!.value = line ? 1 : 0;
    ink.uniforms.radius!.value = style === 'pixel' ? 1 : Math.min(MAX_RADIUS, line * SAMPLES[style]);
    this.run(ink, targets.inked);
    print.uniforms.tCell!.value = targets.inked.texture;
    this.run(print, targets.printed);
    gl.setRenderTarget(null);
    const pixels = new Uint8Array(size.width * size.height * 4);
    await gl.readRenderTargetPixelsAsync(targets.printed, 0, 0, size.width, size.height, pixels);
    return pixels;
  }

  private run(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget): void {
    this.quad.material = material;
    this.gl.setRenderTarget(target);
    this.gl.render(this.quad, this.flat);
  }

  private prepare(size: CellSize, style: InkStyle) {
    const n = SAMPLES[style];
    const gatherBy = style === 'pixel' ? n : 1;
    const printBy = style === 'pixel' ? 1 : n;
    if (this.passes?.style !== style) {
      this.disposePasses();
      const fill = (source: string, values: Record<string, number>) => source.replace(/__(\w)__/g, (_, k: string) => String(values[k]));
      this.passes = {
        style,
        gather: pass(fill(GATHER, { N: gatherBy }), { tColor: null, tLit: null, tDepth: null, depthRange: 1 }),
        ink: pass(fill(INK, { R: style === 'pixel' ? 1 : MAX_RADIUS }), { tCell: null, size: new THREE.Vector2(), radius: 1, outline: 1, step_: 0.09 }),
        print: pass(fill(PRINT, { N: printBy }), { tCell: null }),
      };
    }
    const key = `${size.width}x${size.height}:${style}`;
    if (this.targets?.key === key) return this.targets;
    this.disposeTargets();
    const [w, h] = [size.width * n, size.height * n];
    const options = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false } as const;
    this.targets = {
      key,
      color: new THREE.WebGLRenderTarget(w, h, { ...options, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) }),
      lit: new THREE.WebGLRenderTarget(w, h, options),
      cell: new THREE.WebGLRenderTarget(w / gatherBy, h / gatherBy, { ...options, depthBuffer: false }),
      inked: new THREE.WebGLRenderTarget(w / gatherBy, h / gatherBy, { ...options, depthBuffer: false }),
      printed: new THREE.WebGLRenderTarget(size.width, size.height, { ...options, type: THREE.UnsignedByteType, depthBuffer: false }),
    };
    return this.targets;
  }

  private disposePasses(): void {
    if (!this.passes) return;
    for (const p of [this.passes.gather, this.passes.ink, this.passes.print]) p.dispose();
    this.passes = null;
  }

  private disposeTargets(): void {
    if (!this.targets) return;
    const { color, lit, cell, inked, printed } = this.targets;
    color.depthTexture?.dispose();
    for (const t of [color, lit, cell, inked, printed]) t.dispose();
    this.targets = null;
  }

  dispose(): void {
    this.disposePasses();
    this.disposeTargets();
    this.quad.geometry.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
