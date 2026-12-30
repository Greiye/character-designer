import type { CubismModel } from './core';

const VERTEX = `
attribute vec2 position;
attribute vec2 uv;
uniform vec4 view; // scale, then offset
varying vec2 at;
void main() {
  at = vec2(uv.x, 1.0 - uv.y);
  gl_Position = vec4(position * view.xy + view.zw, 0.0, 1.0);
}`;
const FRAGMENT = `
precision mediump float;
uniform sampler2D picture;
uniform sampler2D mask;
uniform vec2 size;
uniform float opacity;
uniform vec2 masked; // 1 with a mask, 1 when it cuts away instead
uniform vec3 multiply;
uniform vec3 screen;
varying vec2 at;
void main() {
  vec4 c = texture2D(picture, at);
  c.rgb *= multiply;
  c.rgb += screen * c.a - c.rgb * screen;
  float m = texture2D(mask, gl_FragCoord.xy / size).a;
  c *= opacity * mix(1.0, abs(masked.y - m), masked.x);
  gl_FragColor = c;
}`;

// Bits of a drawable's flags.
const ADD = 1;
const MULTIPLY = 2;
const TWO_SIDED = 4;
const INVERTED = 8;
const VISIBLE = 1;

export interface Bounds {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

/** Around everything the model shows now, in its own units. */
export function boundsOf({ drawables: d }: CubismModel): Bounds {
  const b = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
  for (let i = 0; i < d.count; i++) {
    if (!(d.dynamicFlags[i]! & VISIBLE) || d.opacities[i]! < 0.05) continue;
    const p = d.vertexPositions[i]!;
    for (let v = 0; v < p.length; v += 2) {
      b.left = Math.min(b.left, p[v]!);
      b.right = Math.max(b.right, p[v]!);
      b.bottom = Math.min(b.bottom, p[v + 1]!);
      b.top = Math.max(b.top, p[v + 1]!);
    }
  }
  return b.left < b.right ? b : { left: -1, right: 1, bottom: -1, top: 1 };
}

/** Draws a Cubism model with WebGL, back to front. */
export class Live2dPainter {
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<'view' | 'picture' | 'mask' | 'size' | 'opacity' | 'masked' | 'multiply' | 'screen', WebGLUniformLocation | null>;
  private readonly textures: WebGLTexture[];
  private readonly buffers: { position: WebGLBuffer; uv: WebGLBuffer; index: WebGLBuffer }[] = [];
  private readonly maskPicture: WebGLTexture;
  private readonly maskFrame: WebGLFramebuffer;
  private maskSize = [0, 0];

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly model: CubismModel,
    textures: readonly ImageBitmap[],
  ) {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("this browser can't draw it (no WebGL)");
    this.gl = gl;
    const program = (this.program = gl.createProgram()!);
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, 'position');
    gl.bindAttribLocation(program, 1, 'uv');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`the drawing program failed: ${gl.getProgramInfoLog(program)}`);
    const names = ['view', 'picture', 'mask', 'size', 'opacity', 'masked', 'multiply', 'screen'] as const;
    this.uniforms = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) as typeof this.uniforms;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.textures = textures.map((picture) => {
      const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      if (Math.max(picture.width, picture.height) > limit) throw new Error(`its textures are larger than this graphics card allows (${limit} pixels)`);
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const power = (n: number) => (n & (n - 1)) === 0;
      const mips = power(picture.width) && power(picture.height);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      this.smooth(mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      return texture;
    });
    const { drawables: d } = model;
    for (let i = 0; i < d.count; i++) {
      const buffer = { position: gl.createBuffer()!, uv: gl.createBuffer()!, index: gl.createBuffer()! };
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer.uv);
      gl.bufferData(gl.ARRAY_BUFFER, d.vertexUvs[i]!, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer.index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.indices[i]!, gl.STATIC_DRAW);
      this.buffers.push(buffer);
    }
    this.maskPicture = gl.createTexture()!;
    this.maskFrame = gl.createFramebuffer()!;
  }

  private smooth(shrink: number): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shrink);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** `view` scales and then moves the model's units to the canvas's -1 to 1. */
  draw(view: readonly [number, number, number, number]): void {
    const { gl, model, uniforms: u } = this;
    const { drawables: d } = model;
    const { width, height } = this.canvas;
    gl.useProgram(this.program);
    if (this.maskSize[0] !== width || this.maskSize[1] !== height) {
      gl.bindTexture(gl.TEXTURE_2D, this.maskPicture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.smooth(gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskFrame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.maskPicture, 0);
      this.maskSize = [width, height];
    }
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.frontFace(gl.CCW);
    gl.cullFace(gl.BACK);
    gl.uniform4f(u.view, ...view);
    gl.uniform2f(u.size, width, height);
    gl.uniform1i(u.picture, 0);
    gl.uniform1i(u.mask, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const orders = d.renderOrders ?? model.getRenderOrders?.() ?? d.drawOrders;
    const list = Array.from({ length: d.count }, (_, i) => i).sort((a, b) => orders[a]! - orders[b]!);
    let ready = '';
    for (const i of list) {
      if (!(d.dynamicFlags[i]! & VISIBLE) || d.opacities[i]! <= 0 || !d.indexCounts[i]) continue;
      const flags = d.constantFlags[i]!;
      const cuts = d.maskCounts[i]! > 0;
      if (cuts) {
        const key = Array.from(d.masks[i]!.subarray(0, d.maskCounts[i])).join();
        if (key !== ready) this.drawMask(d.masks[i]!.subarray(0, d.maskCounts[i]));
        ready = key;
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, cuts ? this.maskPicture : null);
      gl.uniform2f(u.masked, cuts ? 1 : 0, flags & INVERTED ? 1 : 0);
      if (flags & ADD) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      else if (flags & MULTIPLY) gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const color = (from: Float32Array | undefined, other: number) => [0, 1, 2].map((k) => from?.[i * 4 + k] ?? other) as [number, number, number];
      gl.uniform3f(u.multiply, ...color(d.multiplyColors, 1));
      gl.uniform3f(u.screen, ...color(d.screenColors, 0));
      this.drawable(i, d.opacities[i]!);
    }
    d.resetDynamicFlags();
  }

  private drawMask(parts: Int32Array): void {
    const { gl, uniforms: u } = this;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskFrame);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(u.masked, 0, 0);
    gl.uniform3f(u.multiply, 1, 1, 1);
    gl.uniform3f(u.screen, 0, 0, 0);
    // A mask cuts even where the part itself is hidden.
    for (const i of parts) if (i >= 0 && this.model.drawables.indexCounts[i]) this.drawable(i, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private drawable(i: number, opacity: number): void {
    const { gl } = this;
    const { drawables: d } = this.model;
    const buffer = this.buffers[i]!;
    if (d.constantFlags[i]! & TWO_SIDED) gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    gl.uniform1f(this.uniforms.opacity, opacity);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[d.textureIndices[i]!] ?? null);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer.position);
    gl.bufferData(gl.ARRAY_BUFFER, d.vertexPositions[i]!, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer.uv);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer.index);
    gl.drawElements(gl.TRIANGLES, d.indexCounts[i]!, gl.UNSIGNED_SHORT, 0);
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
