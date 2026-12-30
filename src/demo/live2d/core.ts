/**
 * The part of Live2D's Cubism Core this viewer talks to. The Core itself is
 * Live2D's own software and is not in this repo: people pick it from the
 * Cubism SDK for Web they downloaded, and it stays in their browser.
 */
export interface CubismModel {
  canvasinfo: { CanvasWidth: number; CanvasHeight: number; CanvasOriginX: number; CanvasOriginY: number; PixelsPerUnit: number };
  parameters: { count: number; ids: string[]; minimumValues: Float32Array; maximumValues: Float32Array; defaultValues: Float32Array; values: Float32Array };
  parts: { count: number; ids: string[]; opacities: Float32Array };
  drawables: {
    count: number;
    ids: string[];
    constantFlags: Uint8Array;
    dynamicFlags: Uint8Array;
    textureIndices: Int32Array;
    drawOrders: Int32Array;
    /** Moved to `getRenderOrders` in newer Cores. */
    renderOrders?: Int32Array;
    opacities: Float32Array;
    maskCounts: Int32Array;
    masks: Int32Array[];
    vertexCounts: Int32Array;
    vertexPositions: Float32Array[];
    vertexUvs: Float32Array[];
    indexCounts: Int32Array;
    indices: Uint16Array[];
    /** Four numbers each. Missing before Cubism 4.2. */
    multiplyColors?: Float32Array;
    screenColors?: Float32Array;
    resetDynamicFlags(): void;
  };
  getRenderOrders?(): Int32Array;
  update(): void;
  release(): void;
}

interface CubismMoc {
  _release(): void;
}

export interface CubismCore {
  Version: { csmGetVersion(): number };
  Moc: { fromArrayBuffer(data: ArrayBuffer): CubismMoc | null };
  Model: { fromMoc(moc: CubismMoc): CubismModel | null };
}

type WithCore = { Live2DCubismCore?: CubismCore };

/** Runs the Core's script once and waits until it is ready. */
export async function startCore(script: Blob): Promise<CubismCore> {
  const page = globalThis as WithCore;
  if (!page.Live2DCubismCore) {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    try {
      await new Promise<void>((resolve, reject) => {
        const tag = document.createElement('script');
        tag.src = url;
        tag.onload = () => resolve();
        tag.onerror = () => reject(new Error("the Cubism Core didn't start"));
        document.head.append(tag);
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  // It unpacks itself in the background.
  for (let i = 0; i < 100; i++) {
    try {
      if (page.Live2DCubismCore?.Version.csmGetVersion()) return page.Live2DCubismCore;
    } catch {
      // Not yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("the Cubism Core didn't start");
}

export function openModel(core: CubismCore, moc3: ArrayBuffer): { model: CubismModel; release(): void } {
  const moc = core.Moc.fromArrayBuffer(moc3);
  const model = moc && core.Model.fromMoc(moc);
  if (!model) {
    moc?._release();
    throw new Error('the Cubism Core could not read this model. It may need a newer SDK');
  }
  return { model, release: () => (model.release(), moc._release()) };
}
