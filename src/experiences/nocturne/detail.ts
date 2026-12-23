import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Mesh,
  SkinnedMesh,
  Sphere,
  type Group,
  type Scene,
} from "three";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { mirrorLayer } from "./lighting";

function reduce(geometry: BufferGeometry) {
  const index = geometry.index,
    p = geometry.getAttribute("position");
  if (!index || index.count < 3500 || !p) return geometry;
  const xyz = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    xyz[i * 3] = p.getX(i);
    xyz[i * 3 + 1] = p.getY(i);
    xyz[i * 3 + 2] = p.getZ(i);
  }
  const [idx] = MeshoptSimplifier.simplify(
    new Uint32Array(index.array),
    xyz,
    3,
    3 * Math.max(190, Math.round(index.count * 0.079)),
    0.012,
    ["Permissive", "Prune"],
  );
  if (!idx.length || idx.length > index.count * 0.78) return geometry;
  const low = new BufferGeometry();
  for (const [key, attribute] of Object.entries(geometry.attributes)) low.setAttribute(key, attribute);
  low.setIndex(new BufferAttribute(p.count < 65536 ? new Uint16Array(idx) : idx, 1));
  low.boundingSphere = geometry.boundingSphere?.clone() ?? null;
  return low;
}

// Windows, carved stonework and garden silhouettes all share a single
// reflection atlas. Only reflect nearby light sources and structures.
// Reuse vertices for distant masonry and change only the index buffer.
export class Detail {
  private readonly levels = new Map<BufferGeometry, BufferGeometry>();
  private readonly items: {
    mesh: Mesh;
    high: BufferGeometry;
    low: BufferGeometry;
    bounds: Sphere;
    reflect: boolean;
  }[] = [];
  constructor(scene: Scene) {
    scene.updateMatrixWorld(true);
    scene.traverse((mesh) => {
      if (
        !(mesh instanceof Mesh) ||
        !mesh.frustumCulled ||
        mesh instanceof SkinnedMesh ||
        mesh.material.isMeshStandardMaterial
      )
        return;
      const high: BufferGeometry = mesh.geometry;
      if (high.getAttribute("position").array instanceof Uint16Array) return;
      const reflect = mesh.layers.isEnabled(mirrorLayer);
      if (!reflect && (!high.index || high.index.count < 3500)) return;
      if (mesh instanceof InstancedMesh) {
        mesh.computeBoundingSphere();
      } else if (!high.boundingSphere) high.computeBoundingSphere();
      const bounds = (mesh instanceof InstancedMesh ? mesh.boundingSphere! : high.boundingSphere!)
        .clone()
        .applyMatrix4(mesh.matrixWorld);
      let low = this.levels.get(high);
      if (!low) {
        low = reduce(high);
        this.levels.set(high, low);
      }
      this.items.push({ mesh, high, low, bounds, reflect });
    });
  }
  // The wet stone samples a small, rippled image. The silhouette
  // suffices even when the camera is right next to a carved column.
  reflect(x: number, z: number, cheap: boolean) {
    for (const { mesh, low, bounds, reflect } of this.items) {
      if (!reflect) continue;
      const dx = x - bounds.center.x,
        dz = z - bounds.center.z,
        limit = bounds.radius + (cheap ? 14 : 24);
      if (dx * dx + dz * dz < limit * limit) {
        mesh.layers.enable(mirrorLayer);
        mesh.geometry = low;
      } else mesh.layers.disable(mirrorLayer);
    }
  }
  update(x: number, z: number, cheap: boolean) {
    for (const { mesh, high, low, bounds } of this.items) {
      if (low === high) continue;
      const dx = x - bounds.center.x,
        dz = z - bounds.center.z,
        limit = bounds.radius + (cheap ? 7.7 : 13.1);
      mesh.geometry = dx * dx + dz * dz > limit * limit ? low : high;
    }
  }
  dispose() {
    for (const { mesh, high } of this.items) mesh.geometry = high;
    for (const [high, low] of this.levels) if (low !== high) low.dispose();
  }
}

// Keep the saint visible through the open doorway from across the court.
// The same skin weights, cloth buffers and materials feed both levels.
export class SaintDetail {
  private pieces: { mesh: Mesh; low: BufferGeometry; high: BufferGeometry }[] = [];
  constructor(root: Group) {
    root.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const high: BufferGeometry = mesh.geometry;
      if (
        high.attributes.position instanceof BufferAttribute &&
        high.attributes.position.usage === DynamicDrawUsage
      )
        return;
      const low = reduce(high);
      if (low !== high) this.pieces.push({ mesh, low, high });
    });
  }
  update(distance: number, cheap: boolean) {
    for (const { mesh, low, high } of this.pieces) mesh.geometry = distance > (cheap ? 13 : 24) ? low : high;
  }
  dispose() {
    for (const { mesh, low, high } of this.pieces) {
      mesh.geometry = high;
      low.dispose();
    }
  }
}
