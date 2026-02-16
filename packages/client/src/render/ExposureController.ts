const LOG2 = Math.log(2);

function clamp(x: number, min: number, max: number) {
  return Math.min(max, Math.max(min, x));
}

function log2(x: number) {
  return Math.log(x) / LOG2;
}

export type MeteringStage = 'mask' | 'percentile' | 'clamp(optional)';

export type MeteringPipeline = readonly MeteringStage[];

export type ExposureControllerParams = {
  meteringPipeline: MeteringPipeline;
  meteringLuminanceClamp: number;
  meterPercentile: number;
  minEV: number;
  maxEV: number;
  exposureCompEV: number;
  autoExposureEnabled: boolean;
  manualExposureEV: number;
  tauBrightSec: number;
  tauDarkSec: number;
  histogramBins: number;
};

export type MeteringStats = {
  currentEV: number;
  targetEV: number;
  finalEV: number;
  exposureMultiplier: number;
  meteringLuminance: number;
  validSamples: number;
};

const DEFAULT_PARAMS: ExposureControllerParams = {
  meteringPipeline: ['mask', 'percentile', 'clamp(optional)'],
  meteringLuminanceClamp: 3.0,
  meterPercentile: 70,
  minEV: -2.0,
  maxEV: 6.0,
  exposureCompEV: 0,
  autoExposureEnabled: true,
  manualExposureEV: 0,
  tauBrightSec: 1.2,
  tauDarkSec: 2.5,
  histogramBins: 64
};

// Solves EV/exposure from masked percentile metering.
export class ExposureController {
  private params: ExposureControllerParams = { ...DEFAULT_PARAMS };
  private currentEV = 0;
  private targetEV = 0;
  private meteringLuminance = 0.18;
  private exposureMultiplier = 1;
  private pendingLumaSamples: number[] = [];
  private pendingMaskWeights: number[] = [];
  private pendingSamplesDirty = false;
  private validSamples = 0;

  configure(partial: Partial<ExposureControllerParams>) {
    if (partial.meteringPipeline) {
      this.params.meteringPipeline = [...partial.meteringPipeline];
    }
    this.params = {
      ...this.params,
      ...partial,
      meteringPipeline: this.params.meteringPipeline
    };
    this.params.meterPercentile = clamp(this.params.meterPercentile, 0, 100);
    this.params.histogramBins = Math.max(8, Math.floor(this.params.histogramBins));
    this.params.tauBrightSec = Math.max(1e-3, this.params.tauBrightSec);
    this.params.tauDarkSec = Math.max(1e-3, this.params.tauDarkSec);
    this.params.meteringLuminanceClamp = Math.max(1e-6, this.params.meteringLuminanceClamp);
  }

  setMeteringSamples(lumaSamples: number[], maskWeights?: number[]) {
    this.pendingLumaSamples = lumaSamples;
    this.pendingMaskWeights = maskWeights ?? [];
    this.pendingSamplesDirty = true;
  }

  update(dtSec: number) {
    const dt = Math.max(0, dtSec);
    if (this.pendingSamplesDirty) {
      this.meteringLuminance = this.computeMeteringLuminance(
        this.pendingLumaSamples,
        this.pendingMaskWeights
      );
      this.pendingSamplesDirty = false;
    }

    const sceneEV = log2(Math.max(this.meteringLuminance, 1e-6) / 0.18);
    this.targetEV = clamp(sceneEV, this.params.minEV, this.params.maxEV);

    const effectiveEV = this.params.autoExposureEnabled
      ? this.applyAdaptation(this.targetEV, dt)
      : clamp(this.params.manualExposureEV, this.params.minEV, this.params.maxEV);

    // exposureCompEV: positive means brighter.
    this.exposureMultiplier = Math.pow(2, -(effectiveEV - this.params.exposureCompEV));
  }

  getStats(): MeteringStats {
    const finalEV = this.params.autoExposureEnabled
      ? this.currentEV
      : clamp(this.params.manualExposureEV, this.params.minEV, this.params.maxEV);
    return {
      currentEV: this.currentEV,
      targetEV: this.targetEV,
      finalEV,
      exposureMultiplier: this.exposureMultiplier,
      meteringLuminance: this.meteringLuminance,
      validSamples: this.validSamples
    };
  }

  getExposureMultiplier() {
    return this.exposureMultiplier;
  }

  private applyAdaptation(nextTargetEV: number, dtSec: number) {
    const brightening = nextTargetEV < this.currentEV;
    const tau = brightening ? this.params.tauBrightSec : this.params.tauDarkSec;
    const a = 1 - Math.exp(-dtSec / tau);
    this.currentEV += (nextTargetEV - this.currentEV) * a;
    this.currentEV = clamp(this.currentEV, this.params.minEV, this.params.maxEV);
    return this.currentEV;
  }

  private computeMeteringLuminance(samples: number[], weights: number[]) {
    this.validSamples = 0;
    if (samples.length === 0) return this.meteringLuminance;

    const useMask = this.params.meteringPipeline.includes('mask');
    const usePercentile = this.params.meteringPipeline.includes('percentile');
    const useClamp = this.params.meteringPipeline.includes('clamp(optional)');

    if (!usePercentile) {
      let acc = 0;
      let wsum = 0;
      for (let i = 0; i < samples.length; i++) {
        const luma = Math.max(1e-6, samples[i]);
        const w = useMask ? clamp(weights[i] ?? 1, 0, 1) : 1;
        if (w <= 0) continue;
        acc += luma * w;
        wsum += w;
      }
      if (wsum <= 1e-6) return this.meteringLuminance;
      this.validSamples = Math.round(wsum);
      const mean = acc / wsum;
      return useClamp ? Math.min(mean, this.params.meteringLuminanceClamp) : mean;
    }

    const bins = this.params.histogramBins;
    const hist = new Float64Array(bins);
    const logMin = -12;
    const logMax = 12;
    const invSpan = 1 / (logMax - logMin);
    let wsum = 0;

    for (let i = 0; i < samples.length; i++) {
      const luma = Math.max(1e-6, samples[i]);
      const w = useMask ? clamp(weights[i] ?? 1, 0, 1) : 1;
      if (w <= 0) continue;
      const lx = clamp((log2(luma) - logMin) * invSpan, 0, 1);
      const idx = Math.min(bins - 1, Math.floor(lx * bins));
      hist[idx] += w;
      wsum += w;
    }

    if (wsum <= 1e-6) return this.meteringLuminance;
    this.validSamples = Math.round(wsum);

    const target = wsum * clamp(this.params.meterPercentile / 100, 0, 1);
    let cdf = 0;
    let hit = bins - 1;
    for (let i = 0; i < bins; i++) {
      cdf += hist[i];
      if (cdf >= target) {
        hit = i;
        break;
      }
    }

    const t = (hit + 0.5) / bins;
    const logL = logMin + t * (logMax - logMin);
    const luminance = Math.pow(2, logL);
    return useClamp ? Math.min(luminance, this.params.meteringLuminanceClamp) : luminance;
  }
}

