// ================= EFFECTS =================
// Skid marks: one instanced mesh used as a ring buffer of small dark quads on the road.
import * as THREE from 'three';
import { scene } from './engine.js';

const MAX = 1400;
const skidMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const skids = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.75).rotateX(-Math.PI / 2), skidMat, MAX);
skids.frustumCulled = false;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), ps = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
let next = 0;
export function clearSkids() {
  m4.makeScale(0, 0, 0);
  for (let i = 0; i < MAX; i++) skids.setMatrixAt(i, m4);
  skids.instanceMatrix.needsUpdate = true; next = 0;
}
clearSkids();
scene.add(skids);

export function addSkid(x, y, z, heading) {
  q.setFromAxisAngle(up, heading);
  m4.compose(ps.set(x, y, z), q, one);
  skids.setMatrixAt(next, m4);
  next = (next + 1) % MAX;
  skids.instanceMatrix.needsUpdate = true;
}
