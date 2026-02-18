import * as THREE from 'three';
import { LineBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, attribute, uniform, vec2, vec3, sin, cos, normalView, normalLocal, positionLocal, positionViewDirection } from 'three/tsl';
import { ORBITAL_DATA } from '@solbit/shared';

export class Sun {
  mesh: any;
  private mat: any;
  private coronaMesh: any;
  private coronaMat: any;
  private coronaAlphaNode: any;
  private coronaFinalNode: any;
  private syncedTimeSec = uniform(0.0);
  private noiseScale = uniform(1.0);
  private noiseSpeed = uniform(1.0);
  private intensity = uniform(1.0);
  private pulseSpeed = uniform(0.5);
  private warpStrength = uniform(0.24);
  private coronaIntensity = uniform(1.0);
  private coronaOpacity = uniform(0.9);
  private coronaFresnelPower = uniform(2.6);
  private coronaStreakDensity = uniform(1.0);
  private coronaStreakStrength = uniform(1.0);
  private coronaSpeed = uniform(1.0);
  private rimPower = uniform(2.4);
  private rimIntensity = uniform(1.0);
  private coronaWarpStrength = uniform(0.08);
  private coronaNoiseScale1 = uniform(1.0);
  private coronaNoiseScale2 = uniform(2.1);
  private displaceAmp = uniform(0.002);
  private displaceScale = uniform(2.4);
  private displaceSpeed = uniform(0.7);
  private debugMode = 0;
  private finalColorNode: any;
  private emissiveNode: any;
  private noiseDebugNode: any;
  private temperatureDebugNode: any;
  private rimMaskNode: any;
  private displacementDebugNode: any;
  private galacticEnabled = true;
  private galacticBaseAngularSpeed = (2 * Math.PI) / 60;
  private galacticSpeedBoost = 1;
  private galacticRadiusScale = 5e6;
  private galacticTiltDeg = 8;
  private galacticAngle = 0;
  private sceneScale = 1;
  private sizeBoost = 1e6;
  private radiusMeters = 6.9634e8;
  private rotationMult = 1;
  private perspectiveContrast = 1.3;
  private currentVisualScale = 1;
  private axialTiltDeg = ORBITAL_DATA?.Sun?.axialTilt ?? 7.25;
  private rotationPeriodH = Math.min(Math.abs(ORBITAL_DATA?.Sun?.rotationPeriod ?? 609.12), 240);
  private trailEnabled = false;
  private trailGeom: any;
  private trailLine: any;
  private trailPositions: Float32Array | null = null;
  private trailAlpha: Float32Array | null = null;
  private trailMax = 0;
  private trailCount = 0;
  private lastTrailPoint: any = null;
  private coronaScaleFactor = 1.03;
  private wakeMesh: any = null;
  private wakeMat: any = null;
  private lastGalacticPos = new THREE.Vector3();
  private hasLastGalacticPos = false;
  private galacticMotionDir = new THREE.Vector3(1, 0, 0);

  constructor(sceneScale = 1) {
    this.sceneScale = sceneScale;
    const mat = new MeshStandardNodeMaterial();
    const uv = attribute('uv', 'vec2');
    const solarNoise = Fn(({ p }: any) => {
      const a = sin(p.dot(vec2(12.9898, 78.233)));
      const b = cos(p.dot(vec2(39.3468, 11.135)));
      const c = sin(p.dot(vec2(7.23, 51.77)).add(a.mul(0.8)));
      return a.mul(0.45).add(b.mul(0.35)).add(c.mul(0.20)).mul(0.5).add(0.5);
    }).setLayout({
      name: 'solarNoise',
      type: 'float',
      inputs: [{ name: 'p', type: 'vec2' }]
    });

    const t = this.syncedTimeSec.mul(this.noiseSpeed);
    const baseUV = uv.mul(this.noiseScale.mul(4.2));
    const warpA = solarNoise({ p: baseUV.mul(1.7).add(vec2(t.mul(0.08), t.mul(-0.05))) }).add(-0.5);
    const warpB = solarNoise({ p: baseUV.mul(2.3).add(vec2(t.mul(-0.06), t.mul(0.09))) }).add(-0.5);
    const warpedUV = baseUV.add(vec2(warpA, warpB).mul(this.warpStrength));

    const n1 = solarNoise({ p: warpedUV.mul(2.8).add(vec2(t.mul(0.11), t.mul(0.04))) });
    const n2 = solarNoise({ p: warpedUV.mul(6.4).add(vec2(t.mul(-0.07), t.mul(0.12))) });
    const n3 = solarNoise({ p: warpedUV.mul(11.5).add(vec2(t.mul(0.15), t.mul(-0.09))) });
    const temperature = n1.mul(0.50).add(n2.mul(0.34)).add(n3.mul(0.16));

    const cool = vec3(0.95, 0.25, 0.05);
    const warm = vec3(1.00, 0.58, 0.11);
    const hot = vec3(1.00, 0.97, 0.84);
    const invTemp = temperature.mul(-1.0).add(1.0);
    const warmMix = cool.mul(invTemp).add(warm.mul(temperature));
    const hotMask = temperature.mul(temperature);
    const invHot = hotMask.mul(-1.0).add(1.0);
    const finalColor = warmMix.mul(invHot).add(hot.mul(hotMask));

    const ndv = normalView.dot(positionViewDirection).abs().clamp();
    const limb = ndv.pow(0.42).mul(0.78).add(0.22);
    const shadedColor = finalColor.mul(limb);
    const pulse = sin(this.syncedTimeSec.mul(this.pulseSpeed)).mul(0.06).add(0.97);
    const emissive = shadedColor.mul(this.intensity.mul(temperature.mul(1.4).add(0.35)).mul(pulse));
    const dTime = this.syncedTimeSec.mul(this.displaceSpeed);
    const dUV = uv.mul(this.displaceScale);
    const dWarp = solarNoise({ p: dUV.mul(1.4).add(vec2(dTime.mul(0.11), dTime.mul(-0.09))) }).add(-0.5);
    const dPos = dUV.add(vec2(dWarp, dWarp.mul(-1.0)).mul(0.3));
    const dN1 = solarNoise({ p: dPos.mul(2.2).add(vec2(dTime.mul(0.13), dTime.mul(0.06))) });
    const dN2 = solarNoise({ p: dPos.mul(5.1).add(vec2(dTime.mul(-0.09), dTime.mul(0.1))) });
    const dNoise = dN1.mul(0.65).add(dN2.mul(0.35)).add(-0.5);
    const dRim = ndv.mul(-1.0).add(1.0).clamp().pow(1.6).mul(0.85).add(0.15);
    const dispAmount = dNoise.mul(positionLocal.length()).mul(this.displaceAmp).mul(dRim);
    (mat as any).positionNode = positionLocal.add(normalLocal.normalize().mul(dispAmount));
    const dispNorm = dispAmount.abs().div(positionLocal.length().mul(this.displaceAmp).add(1e-6)).clamp();

    const coronaMat = new MeshStandardNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    } as any);
    const cuv = attribute('uv', 'vec2');
    const ct = this.syncedTimeSec.mul(this.noiseSpeed).mul(this.coronaSpeed);
    const fresnel = normalView
      .dot(positionViewDirection)
      .abs()
      .mul(-1.0)
      .add(1.0)
      .clamp()
      .pow(this.coronaFresnelPower);
    const rimMask = fresnel.pow(this.rimPower).mul(this.rimIntensity).clamp();
    const warpN1 = solarNoise({ p: cuv.mul(this.coronaNoiseScale1.mul(18.0)).add(vec2(ct.mul(0.24), ct.mul(-0.19))) }).add(-0.5);
    const warpN2 = solarNoise({ p: cuv.mul(this.coronaNoiseScale2.mul(13.0)).add(vec2(ct.mul(-0.21), ct.mul(0.17))) }).add(-0.5);
    const warped = cuv.add(vec2(warpN1, warpN2).mul(this.coronaWarpStrength));
    const streakWarp = solarNoise({
      p: warped.mul(this.coronaStreakDensity.mul(18.0)).add(vec2(ct.mul(0.24), ct.mul(-0.19)))
    });
    const streakA = sin(
      warped.x
        .mul(this.coronaStreakDensity.mul(this.coronaNoiseScale1).mul(240.0))
        .add(ct.mul(1.35))
        .add(sin(warped.y.mul(this.coronaStreakDensity.mul(22.0)).add(ct.mul(0.42))).mul(2.2))
    ).mul(0.5).add(0.5);
    const streakB = sin(
      warped.x.mul(this.coronaStreakDensity.mul(this.coronaNoiseScale2).mul(150.0))
        .add(warped.y.mul(this.coronaStreakDensity.mul(35.0)))
        .add(ct.mul(-1.1))
    ).mul(0.5).add(0.5);
    const streak = streakA.mul(0.62).add(streakB.mul(0.38)).mul(streakWarp.mul(0.75).add(0.25));
    const coronaAlpha = rimMask.mul(streak.pow(1.9).mul(this.coronaStreakStrength).clamp()).clamp();
    const coronaFinal = vec3(1.0, 0.72, 0.2).mul(coronaAlpha.mul(this.intensity.mul(this.coronaIntensity).mul(3.2)));
    coronaMat.colorNode = vec3(1.0, 0.72, 0.2);
    coronaMat.emissiveNode = coronaFinal;
    coronaMat.opacityNode = coronaAlpha.mul(this.coronaOpacity);

    this.finalColorNode = shadedColor;
    this.emissiveNode = emissive;
    this.noiseDebugNode = vec3(n1, n2, n3);
    this.temperatureDebugNode = vec3(temperature, temperature, temperature);
    this.rimMaskNode = rimMask;
    this.displacementDebugNode = vec3(dispNorm, dispNorm, dispNorm);
    this.coronaAlphaNode = coronaAlpha;
    this.coronaFinalNode = coronaFinal;
    this.mat = mat;
    this.coronaMat = coronaMat;
    const geo = new THREE.SphereGeometry(this.getRenderRadius(), 64, 64);
    this.mesh = new THREE.Mesh(geo, mat);
    const coronaGeo = new THREE.SphereGeometry(this.getRenderRadius() * this.coronaScaleFactor, 64, 64);
    this.coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
    this.coronaMesh.renderOrder = 3;
    this.coronaMesh.frustumCulled = false;
    this.mesh.add(this.coronaMesh);

    const wakeGeo = new THREE.SphereGeometry(this.getRenderRadius() * 1.08, 48, 48);
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0xff9d42,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.wakeMat = wakeMat;
    this.wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
    this.wakeMesh.visible = false;
    this.wakeMesh.renderOrder = 2;
    this.wakeMesh.frustumCulled = false;
    this.mesh.add(this.wakeMesh);

    this.mesh.rotation.x = THREE.MathUtils.degToRad(this.axialTiltDeg);
    this.applyDebugMode();
  }

  update(
    deltaSimSeconds: number,
    galacticOrbitMult = 1,
    opts?: {
      perspectiveBaseScale?: number;
      perspectiveContrast?: number;
    }
  ) {
    if (this.galacticEnabled) {
      const renderRadius = this.galacticRadiusScale;
      const omega =
        this.galacticBaseAngularSpeed *
        this.galacticSpeedBoost *
        Math.max(0, galacticOrbitMult);
      this.galacticAngle += deltaSimSeconds * omega;
      const tilt = THREE.MathUtils.degToRad(this.galacticTiltDeg);
      const x = Math.cos(this.galacticAngle) * renderRadius;
      const z = Math.sin(this.galacticAngle) * renderRadius;
      const y = Math.sin(this.galacticAngle * 0.5) * renderRadius * Math.sin(tilt) * 0.35;
      this.mesh.position.set(x, y, z * Math.cos(tilt));
      this.updateGalacticWake(renderRadius);
    } else {
      this.mesh.position.set(0, 0, 0);
      if (this.wakeMesh) this.wakeMesh.visible = false;
      if (this.wakeMat) this.wakeMat.opacity = 0;
      this.hasLastGalacticPos = false;
    }

    if (this.rotationPeriodH > 0) {
      // delta 기반 회전 누적
      const dAngle = (deltaSimSeconds * 2 * Math.PI) / (this.rotationPeriodH * 3600) * this.rotationMult;
      this.mesh.rotation.y += dAngle;
    }
    this.applyPerspectiveMinScale(
      opts?.perspectiveBaseScale,
      opts?.perspectiveContrast
    );
  }

  setSyncedTime(epochMs: number) {
    // Keep precision stable in shader math while still being fully synced-time driven.
    this.syncedTimeSec.value = (epochMs % 3_600_000) * 0.001;
  }
  setShaderParams(params: {
    noiseScale?: number;
    noiseSpeed?: number;
    intensity?: number;
    pulseSpeed?: number;
    warpStrength?: number;
    coronaIntensity?: number;
    coronaOpacity?: number;
    coronaFresnelPower?: number;
    coronaStreakDensity?: number;
    coronaStreakStrength?: number;
    coronaSpeed?: number;
    rimPower?: number;
    rimIntensity?: number;
    coronaWarpStrength?: number;
    coronaNoiseScale1?: number;
    coronaNoiseScale2?: number;
    displaceAmp?: number;
    displaceScale?: number;
    displaceSpeed?: number;
    coronaScale?: number;
    debugMode?: number;
  }) {
    if (params.noiseScale !== undefined) this.noiseScale.value = params.noiseScale;
    if (params.noiseSpeed !== undefined) this.noiseSpeed.value = params.noiseSpeed;
    if (params.intensity !== undefined) this.intensity.value = params.intensity;
    if (params.pulseSpeed !== undefined) this.pulseSpeed.value = params.pulseSpeed;
    if (params.warpStrength !== undefined) this.warpStrength.value = THREE.MathUtils.clamp(params.warpStrength, 0, 1);
    if (params.coronaIntensity !== undefined) this.coronaIntensity.value = Math.max(0, params.coronaIntensity);
    if (params.coronaOpacity !== undefined) this.coronaOpacity.value = THREE.MathUtils.clamp(params.coronaOpacity, 0, 2);
    if (params.coronaFresnelPower !== undefined) this.coronaFresnelPower.value = Math.max(0.1, params.coronaFresnelPower);
    if (params.coronaStreakDensity !== undefined) this.coronaStreakDensity.value = Math.max(0.1, params.coronaStreakDensity);
    if (params.coronaStreakStrength !== undefined) this.coronaStreakStrength.value = Math.max(0, params.coronaStreakStrength);
    if (params.coronaSpeed !== undefined) this.coronaSpeed.value = Math.max(0, params.coronaSpeed);
    if (params.rimPower !== undefined) this.rimPower.value = Math.max(0.1, params.rimPower);
    if (params.rimIntensity !== undefined) this.rimIntensity.value = Math.max(0, params.rimIntensity);
    if (params.coronaWarpStrength !== undefined) this.coronaWarpStrength.value = THREE.MathUtils.clamp(params.coronaWarpStrength, 0, 1);
    if (params.coronaNoiseScale1 !== undefined) this.coronaNoiseScale1.value = Math.max(0.1, params.coronaNoiseScale1);
    if (params.coronaNoiseScale2 !== undefined) this.coronaNoiseScale2.value = Math.max(0.1, params.coronaNoiseScale2);
    if (params.displaceAmp !== undefined) this.displaceAmp.value = THREE.MathUtils.clamp(params.displaceAmp, 0.001, 0.005);
    if (params.displaceScale !== undefined) this.displaceScale.value = Math.max(0.1, params.displaceScale);
    if (params.displaceSpeed !== undefined) this.displaceSpeed.value = Math.max(0, params.displaceSpeed);
    if (params.coronaScale !== undefined) {
      this.coronaScaleFactor = THREE.MathUtils.clamp(params.coronaScale, 1.01, 1.03);
      this.rebuildGeometries();
    }
    if (params.debugMode !== undefined) {
      this.debugMode = THREE.MathUtils.clamp(Math.round(params.debugMode), 0, 5);
      this.applyDebugMode();
    }
  }
  setGalacticParams(params: { enabled?: boolean; speedBoost?: number; radiusScale?: number; tiltDeg?: number }) {
    if (params.enabled !== undefined) this.galacticEnabled = params.enabled;
    if (params.speedBoost !== undefined) this.galacticSpeedBoost = Math.max(0, params.speedBoost);
    if (params.radiusScale !== undefined) this.galacticRadiusScale = Math.max(0, params.radiusScale);
    if (params.tiltDeg !== undefined) this.galacticTiltDeg = params.tiltDeg;
  }
  setSizeBoost(boost: number) {
    this.sizeBoost = Math.max(1, boost);
    this.rebuildGeometries();
  }
  getRenderRadius() {
    return this.radiusMeters * this.sceneScale * this.sizeBoost;
  }
  setSceneScale(scale: number) {
    this.sceneScale = scale;
    this.rebuildGeometries();
  }
  setRotationMultiplier(x: number) { this.rotationMult = x; }
  enableTrail(scene: any, maxPoints = 384) {
    if (this.trailEnabled) return;
    this.trailEnabled = true;
    this.trailMax = Math.max(64, Math.floor(maxPoints));
    this.trailPositions = new Float32Array(this.trailMax * 3);
    this.trailAlpha = new Float32Array(this.trailMax);
    this.trailGeom = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.trailPositions, 3);
    posAttr.setUsage((THREE as any).DynamicDrawUsage ?? 35048);
    this.trailGeom.setAttribute('position', posAttr);
    const alphaAttr = new THREE.BufferAttribute(this.trailAlpha, 1);
    alphaAttr.setUsage((THREE as any).DynamicDrawUsage ?? 35048);
    this.trailGeom.setAttribute('trailAlpha', alphaAttr);
    this.trailGeom.setIndex(null);
    this.trailGeom.setDrawRange(0, 0);
    const mat = new LineBasicNodeMaterial({
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    } as any);
    (mat as any).colorNode = vec3(0.88, 0.62, 0.22);
    (mat as any).opacityNode = attribute('trailAlpha', 'float');
    this.trailLine = new THREE.Line(this.trailGeom, mat);
    this.trailLine.frustumCulled = false;
    this.trailLine.visible = false;
    scene.add(this.trailLine);
    this.trailCount = 0;
  }
  disableTrail(scene: any) {
    if (!this.trailEnabled) return;
    scene.remove(this.trailLine);
    this.trailGeom.dispose();
    (this.trailLine.material as any).dispose?.();
    this.trailEnabled = false;
    this.trailGeom = null;
    this.trailLine = null;
    this.trailPositions = null;
    this.trailAlpha = null;
    this.trailCount = 0;
    this.lastTrailPoint = null;
  }
  setTrailLength(scene: any, maxPoints: number) {
    const nextMax = Math.max(64, Math.floor(maxPoints));
    if (!this.trailEnabled) {
      this.trailMax = nextMax;
      return;
    }
    this.disableTrail(scene);
    this.enableTrail(scene, nextMax);
  }
  resetTrail() {
    if (!this.trailEnabled || !this.trailPositions || !this.trailAlpha || !this.trailGeom) return;
    this.trailPositions.fill(0);
    this.trailAlpha.fill(0);
    this.trailCount = 0;
    this.lastTrailPoint = null;
    this.trailGeom.setDrawRange(0, 0);
    if (this.trailLine) this.trailLine.visible = false;
    (this.trailGeom.attributes as any).trailAlpha.needsUpdate = true;
    (this.trailGeom.attributes as any).position.needsUpdate = true;
  }
  setTrailRenderOffset(offset: any) {
    if (!this.trailLine) return;
    this.trailLine.position.copy(offset);
  }

  private applyPerspectiveMinScale(
    perspectiveBaseScale = 1,
    perspectiveContrast = this.perspectiveContrast
  ) {
    const targetScale = Math.pow(
      Math.max(perspectiveBaseScale, 1e-6),
      Math.max(0.1, perspectiveContrast)
    );
    this.currentVisualScale = targetScale;
    this.mesh.scale.setScalar(THREE.MathUtils.clamp(this.currentVisualScale, 0.55, 2500));
  }
  private rebuildGeometries() {
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.SphereGeometry(this.getRenderRadius(), 64, 64);
    if (this.coronaMesh) {
      this.coronaMesh.geometry.dispose();
      this.coronaMesh.geometry = new THREE.SphereGeometry(this.getRenderRadius() * this.coronaScaleFactor, 64, 64);
    }
    if (this.wakeMesh) {
      this.wakeMesh.geometry.dispose();
      this.wakeMesh.geometry = new THREE.SphereGeometry(this.getRenderRadius() * 1.08, 48, 48);
    }
  }
  private updateGalacticWake(renderRadius: number) {
    if (!this.wakeMesh || !this.wakeMat) return;
    const currentPos = this.mesh.position.clone();
    if (this.hasLastGalacticPos) {
      const delta = currentPos.clone().sub(this.lastGalacticPos);
      const lenSq = delta.lengthSq();
      if (lenSq > 1e-10) this.galacticMotionDir.copy(delta.normalize());
    }
    this.lastGalacticPos.copy(currentPos);
    this.hasLastGalacticPos = true;

    const trailDirWorld = this.galacticMotionDir.clone().multiplyScalar(-1);
    const worldQ = new THREE.Quaternion();
    this.mesh.getWorldQuaternion(worldQ);
    const trailDirLocal = trailDirWorld.applyQuaternion(worldQ.invert()).normalize();

    this.wakeMesh.visible = true;
    this.wakeMesh.position.copy(trailDirLocal.clone().multiplyScalar(renderRadius * 0.95));
    this.wakeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), trailDirLocal);
    const stretch = THREE.MathUtils.clamp(1.45 + this.galacticSpeedBoost * 0.08, 1.45, 2.4);
    this.wakeMesh.scale.set(0.92, 0.92, stretch);
    const speedNorm = THREE.MathUtils.clamp(this.galacticSpeedBoost / 5, 0, 1);
    this.wakeMat.opacity = THREE.MathUtils.lerp(0.14, 0.3, speedNorm);
  }
  private applyDebugMode() {
    if (!this.mat || !this.coronaMat) return;
    if (this.debugMode === 1) {
      this.mat.colorNode = this.noiseDebugNode;
      this.mat.emissiveNode = this.noiseDebugNode.mul(0.25);
      this.coronaMat.emissiveNode = this.coronaFinalNode;
      this.coronaMat.opacityNode = this.coronaAlphaNode.mul(this.coronaOpacity);
      this.mat.needsUpdate = true;
      this.coronaMat.needsUpdate = true;
      return;
    }
    if (this.debugMode === 2) {
      this.mat.colorNode = this.temperatureDebugNode;
      this.mat.emissiveNode = this.temperatureDebugNode.mul(0.5);
      this.coronaMat.emissiveNode = this.coronaFinalNode;
      this.coronaMat.opacityNode = this.coronaAlphaNode.mul(this.coronaOpacity);
      this.mat.needsUpdate = true;
      this.coronaMat.needsUpdate = true;
      return;
    }
    if (this.debugMode === 3) {
      const alphaGray = vec3(this.coronaAlphaNode, this.coronaAlphaNode, this.coronaAlphaNode);
      this.mat.colorNode = vec3(0.02, 0.02, 0.02);
      this.mat.emissiveNode = vec3(0.0, 0.0, 0.0);
      this.coronaMat.emissiveNode = alphaGray.mul(3.0);
      this.coronaMat.opacityNode = this.coronaAlphaNode;
      this.mat.needsUpdate = true;
      this.coronaMat.needsUpdate = true;
      return;
    }
    if (this.debugMode === 4) {
      const rimGray = vec3(this.rimMaskNode, this.rimMaskNode, this.rimMaskNode);
      this.mat.colorNode = vec3(0.02, 0.02, 0.02);
      this.mat.emissiveNode = vec3(0.0, 0.0, 0.0);
      this.coronaMat.emissiveNode = rimGray.mul(2.4);
      this.coronaMat.opacityNode = this.rimMaskNode.mul(this.coronaOpacity);
      this.mat.needsUpdate = true;
      this.coronaMat.needsUpdate = true;
      return;
    }
    if (this.debugMode === 5) {
      this.mat.colorNode = this.displacementDebugNode;
      this.mat.emissiveNode = this.displacementDebugNode.mul(0.8);
      this.coronaMat.emissiveNode = this.coronaFinalNode;
      this.coronaMat.opacityNode = this.coronaAlphaNode.mul(this.coronaOpacity);
      this.mat.needsUpdate = true;
      this.coronaMat.needsUpdate = true;
      return;
    }
    this.mat.colorNode = this.finalColorNode;
    this.mat.emissiveNode = this.emissiveNode;
    this.coronaMat.emissiveNode = this.coronaFinalNode;
    this.coronaMat.opacityNode = this.coronaAlphaNode.mul(this.coronaOpacity);
    this.mat.needsUpdate = true;
    this.coronaMat.needsUpdate = true;
  }
  private updateTrail(point: any) {
    if (!this.trailPositions || !this.trailAlpha || !this.trailGeom) return;
    const n = this.trailCount;
    if (n < this.trailMax) {
      this.trailCount++;
    } else {
      this.trailPositions.copyWithin(0, 3, this.trailMax * 3);
      this.trailAlpha.copyWithin(0, 1, this.trailMax);
    }
    const idx = Math.min(n, this.trailMax - 1) * 3;
    this.trailPositions[idx] = point.x;
    this.trailPositions[idx + 1] = point.y;
    this.trailPositions[idx + 2] = point.z;
    const drawCount = Math.min(this.trailCount, this.trailMax);
    for (let i = 0; i < drawCount; i++) {
      const t = drawCount > 1 ? i / (drawCount - 1) : 1;
      this.trailAlpha[i] = THREE.MathUtils.clamp(Math.pow(t, 1.35), 0.04, 0.92);
    }
    this.trailGeom.setDrawRange(0, drawCount);
    if (this.trailLine) this.trailLine.visible = drawCount >= 2;
    (this.trailGeom.attributes as any).trailAlpha.needsUpdate = true;
    (this.trailGeom.attributes as any).position.needsUpdate = true;
  }

  pushTrailPoint(point: any) {
    if (!this.trailEnabled || !point) return;
    const p = point.clone ? point.clone() : new THREE.Vector3(point.x, point.y, point.z);
    if (!this.lastTrailPoint) {
      this.updateTrail(p);
      this.lastTrailPoint = p.clone();
      return;
    }
    const segLen = p.distanceTo(this.lastTrailPoint);
    const maxSegLen = Math.max(this.getRenderRadius() * 2.0, this.galacticRadiusScale * 0.04);
    const subSteps = THREE.MathUtils.clamp(Math.ceil(segLen / Math.max(1e-6, maxSegLen)), 1, 8);
    if (subSteps <= 1) {
      this.updateTrail(p);
    } else {
      for (let i = 1; i <= subSteps; i++) {
        const t = i / subSteps;
        this.updateTrail(this.lastTrailPoint.clone().lerp(p, t));
      }
    }
    this.lastTrailPoint.copy(p);
  }
}
