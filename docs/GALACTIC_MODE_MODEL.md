# Galactic Mode Model

## Purpose
- Keep orbital periods/spin ratios from existing planetary data.
- Add a galactic-frame rendering transform only in galactic mode.
- Preserve cinematic readability with smooth blend from classic to galactic.

## Data (current)
- Ecliptic-to-galactic tilt (approx.): `60.2 deg`
- Ascending-node-like yaw: `282.86 deg`
- Precession drift: `0.02 deg/year`
- Helix amplitude ratio: `0.045 * orbitRadius`
- Helix temporal frequency: `1.2 cycles/year`
- Galactic forward direction: normalized `GALACTIC_VELOCITY` from `shared/src/astronomy.ts`

## Equations
- `localOrbit` = planet position relative to sun from orbital elements
- `Rframe` = `R_y(node + precession) * R_x(tilt)`
- `rotatedLocal = Rframe * localOrbit`
- `phase = atan2(rotatedLocal.z, rotatedLocal.x)`
- `helix = forward * (orbitRadius * helixAmplitudeRatio * sin(phase + 2pi*helixCyclesPerYear*tYears))`
- `galacticLocal = rotatedLocal + helix`
- `finalLocal = lerp(localOrbit, galacticLocal, frameBlend)`
- `planetPos = sunPos + finalLocal`

## Code mapping
- Transform model: `packages/client/src/app/galacticFrame.ts`
- Runtime apply point: `packages/client/src/app/registerSimulationTick.ts`

## Notes
- This is a physical-plausible cinematic model, not full N-body galactic dynamics.
- Planet periods and spin periods remain from existing orbital dataset.
