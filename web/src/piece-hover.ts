import { BackSide, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { pieceLabel } from "./piece-stat-text";
import type { PieceType } from "./config";

const outerMaterial = new MeshBasicMaterial({ color: 0xffe5a1, side: BackSide, depthWrite: false });
const innerMaterial = new MeshBasicMaterial({ color: 0x17202b, side: BackSide, depthWrite: false });

export function createPieceHover(parent: HTMLElement) {
  const label = document.createElement("div");
  label.className = "piece-hover-name";
  label.hidden = true;
  parent.append(label);
  const point = new Vector3();
  const topOffset = new Vector3();
  let piece: Mesh | null = null;
  let outer: Mesh | null = null;
  let inner: Mesh | null = null;
  let type: PieceType | null = null;

  const hide = () => {
    outer?.removeFromParent();
    inner?.removeFromParent();
    outer = inner = piece = null;
    type = null;
    label.hidden = true;
  };
  return {
    label,
    hide,
    show(mesh: Mesh, pieceType: PieceType) {
      if (piece !== mesh) {
        hide();
        piece = mesh;
        outer = new Mesh(mesh.geometry, outerMaterial);
        inner = new Mesh(mesh.geometry, innerMaterial);
        outer.scale.setScalar(1.14);
        inner.scale.setScalar(1.08);
        outer.renderOrder = 20;
        inner.renderOrder = 21;
        mesh.add(outer, inner);
      }
      if (type !== pieceType) {
        type = pieceType;
        label.textContent = pieceLabel(pieceType);
      }
      label.hidden = false;
    },
    update(camera: import("three").PerspectiveCamera, canvas: HTMLCanvasElement) {
      if (!piece || !piece.visible || !piece.parent) { hide(); return; }
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) { hide(); return; }
      if (!piece.geometry.boundingSphere) piece.geometry.computeBoundingSphere();
      const sphere = piece.geometry.boundingSphere;
      if (!sphere) { hide(); return; }
      point.copy(sphere.center).add(topOffset.set(0, sphere.radius * 1.25, 0));
      piece.localToWorld(point);
      point.project(camera);
      if (point.z < -1 || point.z > 1) { hide(); return; }
      const parentRect = parent.getBoundingClientRect();
      const x = rect.left - parentRect.left + (point.x + 1) * rect.width / 2;
      const y = rect.top - parentRect.top + (1 - point.y) * rect.height / 2;
      label.style.left = `${Math.max(label.offsetWidth / 2 + 4, Math.min(parentRect.width - label.offsetWidth / 2 - 4, x))}px`;
      label.style.top = `${Math.max(label.offsetHeight + 4, y)}px`;
    },
    refreshLanguage() {
      if (type) label.textContent = pieceLabel(type);
    },
  };
}
