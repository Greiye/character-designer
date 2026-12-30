/**
 * A stand-in for Live2D's Cubism Core and a model for it, both made up here:
 * the real ones may not be in this repo. The "moc3" is JSON describing quads
 * and which parameter moves them.
 */
interface Quad {
  id: string;
  /** Left, bottom, right, top, in model units. */
  box: [number, number, number, number];
  /** Cell of the 4x4 color sheet. */
  color: number;
  flags?: number;
  masks?: number[];
  part?: number;
  /** Parameter, then how far one unit of it moves x and y, then how it stretches the height. */
  moves?: [string, number, number, number][];
}

/** Runs in a page as a script too, so it uses nothing from outside. */
export function standInCore() {
  type Moc = { parameters: [string, number, number, number][]; parts: string[]; quads: Quad[] };
  const fromMoc = ({ moc }: { moc: Moc }) => {
    const n = moc.quads.length;
    const column = (k: 1 | 2 | 3) => Float32Array.from(moc.parameters, (p) => p[k]);
    const positions = moc.quads.map(() => new Float32Array(8));
    const parameters = { count: moc.parameters.length, ids: moc.parameters.map((p) => p[0]), minimumValues: column(1), defaultValues: column(2), maximumValues: column(3), values: column(2) };
    const parts = { count: moc.parts.length, ids: moc.parts, opacities: new Float32Array(moc.parts.length).fill(1) };
    const opacities = new Float32Array(n).fill(1);
    const colors = (v: number) => new Float32Array(n * 4).fill(v);
    return {
      canvasinfo: { CanvasWidth: 1000, CanvasHeight: 2000, CanvasOriginX: 500, CanvasOriginY: 1000, PixelsPerUnit: 1000 },
      parameters,
      parts,
      drawables: {
        count: n,
        ids: moc.quads.map((q) => q.id),
        constantFlags: Uint8Array.from(moc.quads, (q) => q.flags ?? 0),
        dynamicFlags: new Uint8Array(n).fill(1),
        textureIndices: new Int32Array(n),
        drawOrders: Int32Array.from(moc.quads, (_, i) => i),
        opacities,
        maskCounts: Int32Array.from(moc.quads, (q) => q.masks?.length ?? 0),
        masks: moc.quads.map((q) => Int32Array.from(q.masks ?? [])),
        vertexCounts: new Int32Array(n).fill(4),
        vertexPositions: positions,
        vertexUvs: moc.quads.map((q) => {
          // The first row of the sheet is its top, where v is 1.
          const [u, v] = [((q.color % 4) + 0.5) / 4, 1 - (Math.floor(q.color / 4) + 0.5) / 4];
          return Float32Array.from([u, v, u, v, u, v, u, v]);
        }),
        indexCounts: new Int32Array(n).fill(6),
        indices: moc.quads.map(() => Uint16Array.from([0, 1, 2, 0, 2, 3])),
        multiplyColors: colors(1),
        screenColors: colors(0),
        resetDynamicFlags() {},
      },
      getRenderOrders: () => Int32Array.from(moc.quads, (_, i) => i),
      update() {
        moc.quads.forEach((q, i) => {
          let [l, b, r, t] = q.box;
          for (const [id, x, y, tall] of q.moves ?? []) {
            const at = parameters.ids.indexOf(id);
            const v = parameters.values[at]!;
            const middle = (b + t) / 2;
            const half = ((t - b) / 2) * (tall ? Math.max(0.05, 1 + (v - moc.parameters[at]![2]) * tall) : 1);
            [l, r, b, t] = [l + v * x, r + v * x, middle - half + v * y, middle + half + v * y];
          }
          positions[i]!.set([l, b, r, b, r, t, l, t]);
          opacities[i] = q.part === undefined ? 1 : parts.opacities[q.part]!;
        });
      },
      release() {},
    };
  };
  return {
    Version: { csmGetVersion: () => 1 },
    Moc: { fromArrayBuffer: (data: ArrayBuffer) => ({ moc: JSON.parse(new TextDecoder().decode(data)) as Moc, _release() {} }) },
    Model: { fromMoc },
  };
}

const head: Quad['moves'] = [['ParamAngleX', 0.004, 0, 0], ['ParamAngleY', 0, 0.003, 0]];

const moc = {
  parameters: [
    ['ParamAngleX', -30, 0, 30],
    ['ParamAngleY', -30, 0, 30],
    ['ParamEyeLOpen', 0, 1, 1.5],
    ['ParamEyeROpen', 0, 1, 1.5],
    ['ParamEyeBallX', -1, 0, 1],
    ['ParamMouthOpenY', 0, 0, 1],
    ['ParamHair', -1, 0, 1],
    ['ParamWave', 0, 0, 1],
  ],
  parts: ['PartArmA', 'PartArmB'],
  quads: [
    { id: 'body', box: [-0.35, -1, 0.35, -0.1], color: 0 },
    { id: 'head', box: [-0.3, -0.1, 0.3, 0.6], color: 1, moves: head },
    { id: 'eyeL', box: [-0.22, 0.2, -0.06, 0.36], color: 2, moves: [...head, ['ParamEyeLOpen', 0, 0, 1]] },
    { id: 'eyeR', box: [0.06, 0.2, 0.22, 0.36], color: 2, moves: [...head, ['ParamEyeROpen', 0, 0, 1]] },
    // Wider than the eyes, so only their shape shows.
    { id: 'irisL', box: [-0.17, 0.1, -0.09, 0.46], color: 3, masks: [2], moves: [...head, ['ParamEyeBallX', 0.05, 0, 0]] },
    { id: 'irisR', box: [0.09, 0.1, 0.17, 0.46], color: 3, masks: [3], moves: [...head, ['ParamEyeBallX', 0.05, 0, 0]] },
    { id: 'mouth', box: [-0.08, 0, 0.08, 0.03], color: 4, moves: [...head, ['ParamMouthOpenY', 0, 0, 3]] },
    { id: 'blush', box: [-0.28, 0.08, 0.28, 0.16], color: 5, flags: 2, moves: head },
    { id: 'shine', box: [-0.2, 0.5, 0.2, 0.54], color: 6, flags: 1, moves: head },
    { id: 'hair', box: [-0.34, 0.42, 0.34, 0.72], color: 7, moves: [...head, ['ParamHair', 0.1, 0, 0]] },
    { id: 'armA', box: [0.35, -0.6, 0.45, -0.1], color: 1, part: 0 },
    { id: 'armB', box: [0.35, -0.1, 0.45, 0.4], color: 1, part: 1, moves: [['ParamWave', 0.1, 0, 0]] },
  ] satisfies Quad[],
};

const span = (n: number) => ({ Minimum: -n, Default: 0, Maximum: n });

/** The stand-in's files, all but its texture (a 4x4 color sheet as PNG). */
export const standInModel = {
  'Stand In/Stand In.model3.json': {
    Version: 3,
    FileReferences: {
      Moc: 'Stand In.moc3',
      Textures: ['textures/colors.png'],
      Physics: 'hair.physics3.json',
      Pose: 'arms.pose3.json',
      Expressions: [{ Name: 'Squint', File: 'expressions/squint.exp3.json' }],
      Motions: { Idle: [{ File: 'motions/rest.motion3.json' }], Tap: [{ File: 'motions/wave.motion3.json', FadeInTime: 0.1 }] },
    },
    Groups: [
      { Target: 'Parameter', Name: 'EyeBlink', Ids: ['ParamEyeLOpen', 'ParamEyeROpen'] },
      { Target: 'Parameter', Name: 'LipSync', Ids: ['ParamMouthOpenY'] },
    ],
  },
  'Stand In/Stand In.moc3': moc,
  'Stand In/expressions/squint.exp3.json': { Type: 'Live2D Expression', Parameters: [{ Id: 'ParamEyeLOpen', Value: 0.5, Blend: 'Multiply' }] },
  'Stand In/arms.pose3.json': { Type: 'Live2D Pose', Groups: [[{ Id: 'PartArmA' }, { Id: 'PartArmB' }]] },
  'Stand In/motions/rest.motion3.json': { Meta: { Duration: 2, Loop: true }, Curves: [{ Target: 'PartOpacity', Id: 'PartArmA', Segments: [0, 1, 2, 2, 1] }, { Target: 'PartOpacity', Id: 'PartArmB', Segments: [0, 0, 2, 2, 0] }] },
  'Stand In/motions/wave.motion3.json': {
    Meta: { Duration: 1, Loop: false },
    Curves: [
      { Target: 'Parameter', Id: 'ParamWave', Segments: [0, 0, 0, 1, 1] },
      { Target: 'PartOpacity', Id: 'PartArmA', Segments: [0, 0, 2, 1, 0] },
      { Target: 'PartOpacity', Id: 'PartArmB', Segments: [0, 1, 2, 1, 1] },
    ],
  },
  'Stand In/hair.physics3.json': {
    Version: 3,
    Meta: { EffectiveForces: { Gravity: { X: 0, Y: -1 }, Wind: { X: 0, Y: 0 } } },
    PhysicsSettings: [
      {
        Input: [{ Source: { Target: 'Parameter', Id: 'ParamAngleX' }, Weight: 100, Type: 'X', Reflect: false }],
        Output: [{ Destination: { Target: 'Parameter', Id: 'ParamHair' }, VertexIndex: 1, Scale: 1.5, Weight: 100, Type: 'Angle', Reflect: false }],
        Vertices: [
          { Position: { X: 0, Y: 0 }, Mobility: 1, Delay: 1, Acceleration: 1, Radius: 0 },
          { Position: { X: 0, Y: 10 }, Mobility: 0.95, Delay: 0.9, Acceleration: 1.5, Radius: 10 },
        ],
        Normalization: { Position: span(10), Angle: span(10) },
      },
    ],
  },
};
