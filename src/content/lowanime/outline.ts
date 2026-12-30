import * as THREE from 'three';

/** The same points with one direction each, however sharp the corner: the line must not open there. */
function outward(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'uv', 'skinIndex', 'skinWeight']) if (from.hasAttribute(name)) g.setAttribute(name, from.getAttribute(name));
  g.setIndex(from.index);
  g.computeVertexNormals();
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 5000)).join();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) sums.set(key(i), (sums.get(key(i)) ?? new THREE.Vector3()).add(v.fromBufferAttribute(n, i)));
  for (let i = 0; i < p.count; i++) {
    const sum = sums.get(key(i))!;
    if (sum.lengthSq() > 0.01) n.setXYZ(i, ...v.copy(sum).normalize().toArray());
  }
  return g;
}

/** A thin dark line around a mesh: the same triangles, a little larger, seen from inside. */
export function outline(mesh: THREE.SkinnedMesh): THREE.SkinnedMesh {
  const own = mesh.material as THREE.MeshBasicMaterial;
  const material = new THREE.MeshBasicMaterial({ color: '#33232f', map: own.map, side: THREE.BackSide, alphaTest: own.map ? 0.5 : 0 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  // As wide on screen from near and far, up to a point.
  vec3 out3 = normalize(normalMatrix * mat3(bindMatrixInverse) * mat3(boneMatX * skinWeight.x + boneMatY * skinWeight.y + boneMatZ * skinWeight.z + boneMatW * skinWeight.w) * mat3(bindMatrix) * normal);
  // Behind the character, so only the outer edge shows.
  mvPosition.xyz += normalize(mvPosition.xyz) * 0.14 + out3 * clamp(-mvPosition.z * 0.0011, 0.0008, 0.006);
  gl_Position = projectionMatrix * mvPosition;`);
    // The picture only cuts out the shape.
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n  diffuseColor.a *= texture2D(map, vMapUv).a;\n#endif');
  };
  material.customProgramCacheKey = () => 'low-anime-outline';
  const line = new THREE.SkinnedMesh(outward(mesh.geometry), material);
  material.addEventListener('dispose', () => line.geometry.dispose());
  line.name = `${mesh.name}Line`;
  line.userData.pick = false;
  return line;
}
