import * as THREE from 'three';

export function pickBody(
  ev: PointerEvent,
  canvas: HTMLCanvasElement,
  camera: any,
  sunMesh: any,
  planetMeshes: any[]
) {
  const rect = canvas.getBoundingClientRect();
  const mouse = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(mouse as any, camera);
  const hits = raycaster.intersectObjects([sunMesh, ...planetMeshes], true);
  if (hits.length === 0) return null;
  // Prefer planet hit over sun hit when both overlap on screen.
  for (const hit of hits) {
    let obj: any = hit.object;
    while (obj && !obj.userData?.planet && obj !== sunMesh) obj = obj.parent;
    if (obj?.userData?.planet) {
      return { type: 'planet' as const, name: obj.userData.planet.name };
    }
  }
  let obj: any = hits[0].object;
  while (obj && obj !== sunMesh) obj = obj.parent;
  if (obj === sunMesh) return { type: 'sun' as const };
  return null;
}

