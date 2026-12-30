import * as THREE from 'three';

/** Contact shade reaches this far, in meters. */
const REACH = 0.07;

const VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

/** Only what is brighter than paint can be, small. */
const BRIGHT = /* glsl */ `
uniform sampler2D picture;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 sum = vec3( 0.0 );
  for ( int i = 0; i < 4; i ++ ) {
    vec4 c = texture2D( picture, vUv + ( vec2( float( i % 2 ), float( i / 2 ) ) - 0.5 ) * texel );
    float light = max( c.r, max( c.g, c.b ) );
    sum += c.rgb * smoothstep( 0.82, 1.15, light ) * c.a;
  }
  gl_FragColor = vec4( min( sum * 0.25, vec3( 2.0 ) ), 1.0 );
}`;

const BLUR = /* glsl */ `
uniform sampler2D picture;
uniform vec2 along;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D( picture, vUv ).rgb * 0.1964826;
  sum += ( texture2D( picture, vUv + along * 1.411765 ).rgb + texture2D( picture, vUv - along * 1.411765 ).rgb ) * 0.2969069;
  sum += ( texture2D( picture, vUv + along * 3.294118 ).rgb + texture2D( picture, vUv - along * 3.294118 ).rgb ) * 0.0944704;
  sum += ( texture2D( picture, vUv + along * 5.176471 ).rgb + texture2D( picture, vUv - along * 5.176471 ).rgb ) * 0.0103814;
  gl_FragColor = vec4( sum, 1.0 );
}`;

const DEVELOP = /* glsl */ `
#include <common>
uniform sampler2D picture;
uniform highp sampler2D depth;
uniform sampler2D glow;
uniform sampler2D halo;
uniform vec2 texel;
uniform float near;
uniform float far;
uniform vec2 lens;
uniform vec3 rimFrom;
uniform vec4 backdrop;
varying vec2 vUv;

float distanceAt( vec2 uv ) {
  float d = texture2D( depth, uv ).x;
  return ( near * far ) / ( far - d * ( far - near ) );
}
vec3 placeAt( vec2 uv ) {
  float z = distanceAt( uv );
  return vec3( ( uv * 2.0 - 1.0 ) * lens * z, - z );
}

void main() {
  vec4 color = texture2D( picture, vUv );
  vec3 rgb = color.a > 0.0 ? color.rgb / color.a : vec3( 0.0 );
  vec3 here = placeAt( vUv );
  float z = - here.z;

  if ( color.a > 0.0 && z < 9.0 ) {
    // The surface, from the nearer neighbor on each side, so edges don't bend it.
    vec3 r = placeAt( vUv + vec2( texel.x, 0.0 ) ) - here;
    vec3 l = here - placeAt( vUv - vec2( texel.x, 0.0 ) );
    vec3 u = placeAt( vUv + vec2( 0.0, texel.y ) ) - here;
    vec3 d = here - placeAt( vUv - vec2( 0.0, texel.y ) );
    vec3 normal = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( d.z ) ? u : d ) );

    // Shade where surfaces meet.
    float turn = 0.5 * fract( 52.9829 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    float shut = 0.0;
    for ( int i = 0; i < 28; i ++ ) {
      float a = turn + 2.39996 * float( i );
      float far2 = ${REACH.toFixed(3)} * sqrt( ( float( i ) + 0.5 ) / 28.0 );
      vec3 to = placeAt( vUv + vec2( cos( a ), sin( a ) ) * far2 / ( 2.0 * lens * z ) ) - here;
      float reach = length( to );
      shut += max( 0.0, dot( normal, to / max( reach, 0.0001 ) ) - 0.22 ) * smoothstep( ${(REACH * 1.6).toFixed(3)}, ${(REACH * 0.4).toFixed(3)}, reach );
    }
    shut = smoothstep( 0.06, 0.6, shut / 12.0 );
    rgb *= mix( vec3( 1.0 ), vec3( 0.60, 0.48, 0.58 ), shut );

    // Light from behind catches edges that nothing stands close behind of.
    vec2 toward = normalize( rimFrom.xy + 0.0001 );
    float wide = 0.0055 / ( 2.0 * z );
    // How fast the surface itself recedes, so a floor seen from low down has no edges.
    vec2 recede = - vec2( abs( r.z ) < abs( l.z ) ? r.z : l.z, abs( u.z ) < abs( d.z ) ? u.z : d.z ) / texel;
    vec2 one = toward * wide / lens;
    vec2 two = vec2( - toward.x, 0.25 * toward.y ) * wide * 0.55 / lens;
    float edge = smoothstep( 0.03, 0.09, distanceAt( vUv + one ) - z - 1.5 * max( 0.0, dot( recede, one ) ) );
    float other = smoothstep( 0.03, 0.09, distanceAt( vUv + two ) - z - 1.5 * max( 0.0, dot( recede, two ) ) );
    // Not on the scenery.
    float grazing = ( 1.0 - 0.55 * smoothstep( 0.2, 0.9, normal.z ) ) * smoothstep( 8.0, 6.5, z );
    rgb += edge * grazing * ( rgb * 1.1 + 0.10 ) * vec3( 0.92, 1.0, 1.16 );
    rgb += other * grazing * ( rgb * 0.45 + 0.025 ) * vec3( 1.15, 0.96, 0.86 );
  }

  vec3 light = texture2D( glow, vUv ).rgb * 0.5 + texture2D( halo, vUv ).rgb * 0.5;
  rgb += light * 0.32;

  // Grading: a little contrast, cool shadows and warm lights.
  float value = dot( rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  rgb = mix( vec3( value ), rgb, 1.05 );
  rgb *= mix( vec3( 0.93, 0.97, 1.10 ), vec3( 1.0, 0.995, 0.985 ), smoothstep( 0.0, 0.45, value ) );
  rgb = max( rgb, 0.0 );
  // Bright light rolls off instead of being cut.
  vec3 top = max( rgb - 0.8, 0.0 );
  rgb = min( rgb, 0.8 ) + 0.2 * ( 1.0 - exp( - top / 0.2 ) );

  gl_FragColor = vec4( rgb, 1.0 );
  #include <colorspace_fragment>
  vec4 result = vec4( gl_FragColor.rgb * color.a, color.a );
  gl_FragColor = result + vec4( backdrop.rgb * backdrop.a, backdrop.a ) * ( 1.0 - result.a );
}`;

/** Draws the scene with the finish of a game: rim light, contact shade, glow and grading, in a few passes over the picture. */
export class Cinematic {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bright = pass(BRIGHT, { picture: { value: null }, texel: { value: new THREE.Vector2() } });
  private readonly blur = pass(BLUR, { picture: { value: null }, along: { value: new THREE.Vector2() } });
  private readonly develop = pass(DEVELOP, {
    picture: { value: null }, depth: { value: null }, glow: { value: null }, halo: { value: null },
    texel: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 1 }, lens: { value: new THREE.Vector2() },
    rimFrom: { value: new THREE.Vector3() }, backdrop: { value: new THREE.Vector4() },
  });
  private target: THREE.WebGLRenderTarget | null = null;
  private small: THREE.WebGLRenderTarget[] = [];
  private readonly size = new THREE.Vector2();
  /** Where the light behind the character stands. */
  private readonly rim = new THREE.Vector3(-2, 2.4, -2.2);

  constructor() {
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(this.geometry, this.develop);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const { width, height } = renderer.getDrawingBufferSize(this.size);
    this.resize(Math.max(1, width), Math.max(1, height));
    const target = this.target!;
    const u = this.develop.uniforms;
    const background = scene.background;
    if (background instanceof THREE.Color) {
      scene.background = null;
      const { r, g, b } = background.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
      u.backdrop!.value.set(r, g, b, 1);
    } else u.backdrop!.value.set(0, 0, 0, 0);
    const run = (material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => {
      this.quad.material = material;
      renderer.setRenderTarget(to);
      renderer.render(this.scene, this.camera);
    };
    renderer.setRenderTarget(target);
    try {
      renderer.render(scene, camera);
      const [a, b, c, d] = this.small as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
      this.bright.uniforms.picture!.value = target.texture;
      this.bright.uniforms.texel!.value.set(2 / target.width, 2 / target.height);
      run(this.bright, a);
      const smear = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) => {
        this.blur.uniforms.picture!.value = from.texture;
        this.blur.uniforms.along!.value.set(x / from.width, y / from.height);
        run(this.blur, to);
      };
      smear(a, b, 1, 0);
      smear(b, a, 0, 1);
      smear(a, d, 1, 0);
      smear(d, c, 0, 1);
      smear(c, d, 1.6, 0);
      smear(d, c, 0, 1.6);
      u.glow!.value = a.texture;
      u.halo!.value = c.texture;
    } finally {
      renderer.setRenderTarget(null);
      scene.background = background;
    }
    u.picture!.value = target.texture;
    u.depth!.value = target.depthTexture;
    u.texel!.value.set(1 / target.width, 1 / target.height);
    u.near!.value = camera.near;
    u.far!.value = camera.far;
    const tall = Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
    u.lens!.value.set(tall * camera.aspect, tall);
    u.rimFrom!.value.copy(this.rim).transformDirection(camera.matrixWorldInverse);
    run(this.develop, null);
  }

  private resize(width: number, height: number): void {
    if (!this.target) {
      const plain = { type: THREE.HalfFloatType, depthBuffer: false } as const;
      this.target = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(width, height),
      });
      this.small = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(1, 1, plain));
    } else if (this.target.width === width && this.target.height === height) return;
    this.target.setSize(width, height);
    this.small.forEach((t, i) => t.setSize(Math.max(1, Math.round(width / (i < 2 ? 3 : 8))), Math.max(1, Math.round(height / (i < 2 ? 3 : 8)))));
  }

  dispose(): void {
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    for (const t of this.small) t.dispose();
    this.target = null;
    this.small = [];
    this.geometry.dispose();
    for (const m of [this.bright, this.blur, this.develop]) m.dispose();
  }
}

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
}
