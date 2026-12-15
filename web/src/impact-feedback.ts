import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3 } from "three";
import type { SceneRuntime } from "./scene";
import type { ImpactFeedbackEvent } from "./sound";
import { isMotionReduced, subscribeMotion } from "./ui-motion";

const MEDIUM_MS = 155;
const STRONG_MS = 195;

/** Two contact marks owned by the live scene; no collider or simulation writes. */
export function createImpactFeedback(scene: SceneRuntime) {
  // Tapered shards keep their width on the small board, where WebGL lines are one pixel.
  const points: number[] = [];
  for (const [angle, length] of [[0, 1.15], [-.85, .92], [.85, .92], [-2, .72], [2, .72], [Math.PI, .6]]) {
    const x = Math.cos(angle), y = Math.sin(angle);
    points.push(.29*x + .085*y, .29*y - .085*x, 0, length*x, length*y, 0,
      .29*x - .085*y, .29*y + .085*x, 0);
  }
  const glintGeometry = new BufferGeometry();
  glintGeometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  const arcGeometry = new RingGeometry(.91, 1, 40, 1, -.81 * Math.PI, 1.62 * Math.PI);
  const material = { transparent: true, depthWrite: false, depthTest: false };
  const marks = Array.from({ length: 2 }, () => {
    const group = new Group();
    const glints = new Mesh(glintGeometry, new MeshBasicMaterial({ ...material, color: 0xfff4ce }));
    const arc = new Mesh(arcGeometry, new MeshBasicMaterial({ ...material, color: 0xffb940 }));
    group.add(glints, arc);
    group.visible = false;
    group.name = "contact-feedback";
    group.renderOrder = 5;
    glints.renderOrder = arc.renderOrder = 5;
    scene.scene.add(group);
    return { group, glints, arc, at: -Infinity, duration: MEDIUM_MS };
  });
  const kick = new Vector3();
  const direction = new Vector3();
  const inverseCamera = new Quaternion();
  let kickAt = -Infinity;
  let kickStrength = 0;
  const reset = () => {
    for (const mark of marks) { mark.group.visible = false; mark.at = -Infinity; }
    kickAt = -Infinity;
    kickStrength = 0;
  };
  subscribeMotion(reset);
  document.addEventListener("visibilitychange", reset);
  window.addEventListener("pagehide", reset);
  return {
    reset,
    add(events: readonly ImpactFeedbackEvent[], now: number, aiming: boolean) {
      if (!events.length || document.hidden || aiming || isMotionReduced()) return;
      for (const event of events) {
        if (event.strength < .25) continue;
        const mark = marks.reduce((a, b) => a.at + a.duration <= b.at + b.duration ? a : b);
        mark.arc.visible = event.strength >= .55;
        mark.duration = mark.arc.visible ? STRONG_MS : MEDIUM_MS;
        mark.at = now;
        mark.group.position.copy(event.point);
        mark.group.quaternion.copy(scene.camera.quaternion);
        mark.group.scale.setScalar(scene.boardHalfExtent / 4 * (.38 + .24 * event.strength));
        inverseCamera.copy(scene.camera.quaternion).invert();
        direction.copy(event.direction).applyQuaternion(inverseCamera);
        mark.glints.rotation.z = Math.atan2(direction.y, direction.x);
        mark.arc.rotation.z = mark.glints.rotation.z;
        mark.group.visible = true;
        if (event.strength >= .7 && (now - kickAt >= 100 || event.strength > kickStrength)) {
          kick.copy(event.direction);
          if (kick.lengthSq() > 0) kick.normalize();
          kickAt = now;
          kickStrength = event.strength;
        }
      }
    },
    render(now: number, allowKick: boolean) {
      if (document.hidden || isMotionReduced()) reset();
      for (const mark of marks) {
        const progress = (now - mark.at) / mark.duration;
        mark.group.visible = progress >= 0 && progress < 1;
        if (!mark.group.visible) continue;
        const spread = 1 - (1 - progress) ** 3;
        mark.glints.material.opacity = 1 - progress;
        mark.glints.scale.setScalar(.68 + .5 * spread);
        mark.arc.material.opacity = .9 * (1 - progress);
        mark.arc.scale.setScalar(.4 + .82 * spread);
      }
      const camera = scene.camera;
      const position = camera.position.clone();
      const age = now - kickAt;
      const pieces = scene.lightPieces && scene.pieceMeshes.size >= 16 ? scene.lightPieces : null;
      try {
        if (allowKick && age >= 0 && age < 100) {
          const screenHeight = 2 * position.distanceTo(scene.controls.target) * Math.tan(camera.fov * Math.PI / 360);
          camera.position.addScaledVector(kick, screenHeight * .0045 * kickStrength * (1 - age / 100));
          camera.updateMatrixWorld();
        }
        if (pieces) for (const item of pieces) item.geometry.setIndex(item.reduced);
        scene.renderer.render(scene.scene, camera);
      } finally {
        if (pieces) for (const item of pieces) item.geometry.setIndex(item.original);
        // Input rays and OrbitControls always see the exact original camera.
        camera.position.copy(position);
        camera.updateMatrixWorld();
      }
    },
  };
}
