import * as THREE from "three";

export function setupLandingTicker(opts: {
  engine: any;
  camera: any;
  planets: () => Map<string, any>;
  demoState: any;
  firstPersonLandingState: any;
  getFocusBodyRenderRadius: (bodyName: string) => number;
  getStableTangentOnSurface: (normalWorld: any, preferred?: any) => any;
  landingLookDownLimitRad: number;
  landingLookUpLimitRad: number;
  getLandingDepthCueActive: () => boolean;
  setLandingDepthCueActive: (active: boolean) => void;
}) {
  return opts.engine.onTick((dt: number) => {
    const planets = opts.planets();
    if (opts.demoState.active) {
      if (opts.getLandingDepthCueActive()) {
        planets.forEach((p) => p.setSceneDefocus?.(0));
        opts.setLandingDepthCueActive(false);
      }
      return;
    }
    if (!opts.firstPersonLandingState.active) {
      if (opts.getLandingDepthCueActive()) {
        planets.forEach((p) => p.setSceneDefocus?.(0));
        opts.setLandingDepthCueActive(false);
      }
      return;
    }
    if (opts.firstPersonLandingState.transitioning) {
      return;
    }
    const body = planets.get(opts.firstPersonLandingState.bodyName);
    if (!body) return;
    const focusBodyName = opts.firstPersonLandingState.bodyName;
    const focusRadius = Math.max(1e-3, opts.getFocusBodyRenderRadius(focusBodyName));
    const nearDefocusDist = focusRadius * 55;
    const farDefocusDist = focusRadius * 260;
    planets.forEach((planet, name) => {
      if (name === focusBodyName) {
        planet.setSceneDefocus?.(0);
        return;
      }
      const planetCenter = new THREE.Vector3();
      planet.root.getWorldPosition(planetCenter);
      const d = opts.camera.position.distanceTo(planetCenter);
      const t = THREE.MathUtils.clamp(
        (d - nearDefocusDist) / Math.max(1e-6, farDefocusDist - nearDefocusDist),
        0,
        1,
      );
      const eased = t * t * (3 - 2 * t);
      const defocus = THREE.MathUtils.lerp(0.12, 0.72, eased);
      planet.setSceneDefocus?.(defocus);
    });
    opts.setLandingDepthCueActive(true);
    const dtSec = Math.max(0, dt) / 1000;
    const mouseSensitivity = 0.0017;
    const rawMouseDx = opts.firstPersonLandingState.lookDeltaX;
    const rawMouseDy = opts.firstPersonLandingState.lookDeltaY;
    opts.firstPersonLandingState.lookDeltaX = 0;
    opts.firstPersonLandingState.lookDeltaY = 0;
    opts.firstPersonLandingState.lookSmoothX =
      opts.firstPersonLandingState.lookSmoothX * 0.58 + rawMouseDx * 0.42;
    opts.firstPersonLandingState.lookSmoothY =
      opts.firstPersonLandingState.lookSmoothY * 0.58 + rawMouseDy * 0.42;
    const mouseDx = opts.firstPersonLandingState.lookSmoothX;
    const mouseDy = opts.firstPersonLandingState.lookSmoothY;

    const marsWorldQ = new THREE.Quaternion();
    body.mesh.getWorldQuaternion(marsWorldQ);
    const marsWorldQInv = marsWorldQ.clone().invert();
    const center = new THREE.Vector3();
    body.root.getWorldPosition(center);

    const surfaceWorldForLook = body.mesh.localToWorld(
      opts.firstPersonLandingState.localSurfacePoint.clone(),
    );
    const normalForLook = surfaceWorldForLook.clone().sub(center).normalize();
    const headingForLook = opts.firstPersonLandingState.localHeadingTangent
      .clone()
      .applyQuaternion(marsWorldQ)
      .normalize();
    headingForLook.copy(opts.getStableTangentOnSurface(normalForLook, headingForLook));
    const hasMouseLook = Math.abs(mouseDx) > 1e-6 || Math.abs(mouseDy) > 1e-6;
    if (hasMouseLook) {
      headingForLook.applyAxisAngle(normalForLook, -mouseDx * mouseSensitivity);
      headingForLook.copy(opts.getStableTangentOnSurface(normalForLook, headingForLook));
      opts.firstPersonLandingState.localHeadingTangent
        .copy(headingForLook)
        .applyQuaternion(marsWorldQInv)
        .normalize();
      opts.firstPersonLandingState.pitchRad = THREE.MathUtils.clamp(
        opts.firstPersonLandingState.pitchRad - mouseDy * mouseSensitivity,
        opts.landingLookDownLimitRad,
        opts.landingLookUpLimitRad,
      );
    }

    let hasKeyLook = false;
    if (dtSec > 0) {
      const keyLookSpeed = 1.5;
      const keyYaw =
        (opts.firstPersonLandingState.keyLookRight ? 1 : 0) -
        (opts.firstPersonLandingState.keyLookLeft ? 1 : 0);
      const keyPitch =
        (opts.firstPersonLandingState.keyLookUp ? 1 : 0) -
        (opts.firstPersonLandingState.keyLookDown ? 1 : 0);
      if (keyYaw !== 0 || keyPitch !== 0) {
        hasKeyLook = true;
        const normalForLook = opts.firstPersonLandingState.localSurfacePoint
          .clone()
          .normalize()
          .applyQuaternion(marsWorldQ)
          .normalize();
        const headingForLook = opts.firstPersonLandingState.localHeadingTangent
          .clone()
          .applyQuaternion(marsWorldQ)
          .normalize();
        headingForLook.applyAxisAngle(normalForLook, -keyYaw * keyLookSpeed * dtSec);
        headingForLook.copy(opts.getStableTangentOnSurface(normalForLook, headingForLook));
        opts.firstPersonLandingState.localHeadingTangent
          .copy(headingForLook)
          .applyQuaternion(marsWorldQInv)
          .normalize();
        opts.firstPersonLandingState.pitchRad = THREE.MathUtils.clamp(
          opts.firstPersonLandingState.pitchRad + keyPitch * keyLookSpeed * dtSec,
          opts.landingLookDownLimitRad,
          opts.landingLookUpLimitRad,
        );
      }
    }

    const hasUserLookInput = hasMouseLook || hasKeyLook;
    if (!hasUserLookInput && dtSec > 0 && opts.firstPersonLandingState.hasPrevBodyCenter) {
      const orbitalVel = center.clone().sub(opts.firstPersonLandingState.prevBodyCenterWorld);
      if (orbitalVel.lengthSq() > 1e-10) {
        const orbitalTangent = orbitalVel
          .clone()
          .sub(normalForLook.clone().multiplyScalar(orbitalVel.dot(normalForLook)));
        if (orbitalTangent.lengthSq() > 1e-10) {
          orbitalTangent.normalize();
          const desiredHeading = orbitalTangent.multiplyScalar(-1);
          const currentHeading = opts.firstPersonLandingState.localHeadingTangent
            .clone()
            .applyQuaternion(marsWorldQ)
            .normalize();
          const dot = THREE.MathUtils.clamp(currentHeading.dot(desiredHeading), -1, 1);
          const cross = currentHeading.clone().cross(desiredHeading);
          const signedAngle = Math.atan2(cross.dot(normalForLook), dot);
          const maxStep = opts.firstPersonLandingState.autoYawRateRadPerSec * dtSec;
          const step = THREE.MathUtils.clamp(signedAngle * 0.2, -maxStep, maxStep);
          if (Math.abs(step) > 1e-7) {
            currentHeading.applyAxisAngle(normalForLook, step);
            currentHeading.copy(opts.getStableTangentOnSurface(normalForLook, currentHeading));
            opts.firstPersonLandingState.localHeadingTangent
              .copy(currentHeading)
              .applyQuaternion(marsWorldQInv)
              .normalize();
          }
        }
      }
    }

    const surfaceWorld = body.mesh.localToWorld(
      opts.firstPersonLandingState.localSurfacePoint.clone(),
    );
    const normal = surfaceWorld.clone().sub(center).normalize();
    const headingWorld = opts.firstPersonLandingState.localHeadingTangent
      .clone()
      .applyQuaternion(marsWorldQ)
      .normalize();
    headingWorld.copy(opts.getStableTangentOnSurface(normal, headingWorld));
    const right = normal.clone().cross(headingWorld).normalize();
    const moveRaw = new THREE.Vector3();
    if (opts.firstPersonLandingState.keyW) moveRaw.add(headingWorld);
    if (opts.firstPersonLandingState.keyS) moveRaw.sub(headingWorld);
    if (opts.firstPersonLandingState.keyA) moveRaw.add(right);
    if (opts.firstPersonLandingState.keyD) moveRaw.sub(right);
    const hasMoveInput = moveRaw.lengthSq() > 1e-8;
    const sprintMult = opts.firstPersonLandingState.keyShift ? 5.2 : 1.0;
    const targetSpeed = opts.firstPersonLandingState.moveSpeed * sprintMult;
    const targetVelWorld = hasMoveInput
      ? moveRaw.clone().normalize().multiplyScalar(targetSpeed)
      : new THREE.Vector3(0, 0, 0);
    const accelRate = 9.5;
    const decelRate = 3.2;
    const blend = 1 - Math.exp(-(hasMoveInput ? accelRate : decelRate) * Math.max(0, dtSec));
    opts.firstPersonLandingState.moveVelocityWorld.lerp(
      targetVelWorld,
      THREE.MathUtils.clamp(blend, 0, 1),
    );
    const velAlongNormal = normal.dot(opts.firstPersonLandingState.moveVelocityWorld);
    opts.firstPersonLandingState.moveVelocityWorld.addScaledVector(normal, -velAlongNormal);
    const maxSpeed =
      opts.firstPersonLandingState.moveSpeed *
      (opts.firstPersonLandingState.keyShift ? 6.0 : 2.0);
    if (opts.firstPersonLandingState.moveVelocityWorld.lengthSq() > maxSpeed * maxSpeed) {
      opts.firstPersonLandingState.moveVelocityWorld.setLength(maxSpeed);
    }
    let movedSurfaceWorld = surfaceWorld.clone();
    if (dtSec > 0 && opts.firstPersonLandingState.moveVelocityWorld.lengthSq() > 1e-8) {
      movedSurfaceWorld.add(
        opts.firstPersonLandingState.moveVelocityWorld.clone().multiplyScalar(dtSec),
      );
      movedSurfaceWorld
        .sub(center)
        .normalize()
        .multiplyScalar(opts.firstPersonLandingState.bodyRadius)
        .add(center);
      opts.firstPersonLandingState.localSurfacePoint.copy(
        body.mesh.worldToLocal(movedSurfaceWorld.clone()),
      );
    }

    const updatedSurfaceWorld = body.mesh.localToWorld(
      opts.firstPersonLandingState.localSurfacePoint.clone(),
    );
    const updatedNormal = updatedSurfaceWorld.clone().sub(center).normalize();
    const updatedHeading = opts.firstPersonLandingState.localHeadingTangent
      .clone()
      .applyQuaternion(marsWorldQ)
      .normalize()
      .sub(
        updatedNormal.clone().multiplyScalar(
          opts.firstPersonLandingState.localHeadingTangent
            .clone()
            .applyQuaternion(marsWorldQ)
            .normalize()
            .dot(updatedNormal),
        ),
      )
      .normalize();
    opts.firstPersonLandingState.localHeadingTangent
      .copy(updatedHeading)
      .applyQuaternion(marsWorldQInv)
      .normalize();
    const updatedRight = updatedNormal.clone().cross(updatedHeading).normalize();
    const camPos = updatedSurfaceWorld
      .clone()
      .addScaledVector(updatedNormal, opts.firstPersonLandingState.eyeHeight);
    if (dtSec > 0) {
      const speedNorm = THREE.MathUtils.clamp(
        opts.firstPersonLandingState.moveVelocityWorld.length() /
          Math.max(1e-6, opts.firstPersonLandingState.moveSpeed),
        0,
        3,
      );
      opts.firstPersonLandingState.hoverPhase += dtSec * (0.65 + speedNorm * 0.45);
      const bobAmp = opts.firstPersonLandingState.eyeHeight * (0.018 + speedNorm * 0.008);
      const swayAmp = opts.firstPersonLandingState.eyeHeight * (0.009 + speedNorm * 0.004);
      camPos
        .addScaledVector(
          updatedNormal,
          Math.sin(opts.firstPersonLandingState.hoverPhase) * bobAmp,
        )
        .addScaledVector(
          updatedRight,
          Math.cos(opts.firstPersonLandingState.hoverPhase * 0.71) * swayAmp,
        )
        .addScaledVector(
          updatedHeading,
          Math.sin(opts.firstPersonLandingState.hoverPhase * 0.49) * swayAmp * 0.6,
        );
    }
    opts.firstPersonLandingState.offsetFromCenter.copy(camPos).sub(center);
    const forward = updatedHeading
      .clone()
      .multiplyScalar(Math.cos(opts.firstPersonLandingState.pitchRad))
      .add(updatedNormal.clone().multiplyScalar(Math.sin(opts.firstPersonLandingState.pitchRad)))
      .normalize();

    opts.camera.position.copy(camPos);
    opts.camera.up.copy(updatedNormal);
    opts.camera.lookAt(camPos.clone().add(forward.multiplyScalar(600)));
    opts.firstPersonLandingState.prevBodyCenterWorld.copy(center);
    opts.firstPersonLandingState.hasPrevBodyCenter = true;
  });
}
