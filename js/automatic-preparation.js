import {assignPalette, check} from './document.js';
import {prepare, processImage} from './engine.js';

const profiles = [
  {radius: .005, tolerance: 40},
  {radius: .010, tolerance: 54},
  {radius: .018, tolerance: 70}
];

const clearAdjustments = {
  brightness: 0, contrast: 0, saturation: 0, denoise: 0, sharpness: 0,
  cleanTransitions: true, sourceColors: undefined
};

// Smooth at several spatial scales while reducing the influence of pixels across strong color edges.
function smooth(source, width, height, {radius, tolerance}) {
  const lastStep = Math.max(1, Math.round(Math.max(width, height) * radius / 2));
  let input = source;
  const range = tolerance * tolerance;
  for (let step = 1; step <= lastStep; step *= 2) {
    const offsets = [-2 * step, -step, step, 2 * step];
    for (const horizontal of [true, false]) {
      const output = new Uint8ClampedArray(input.length);
      const stride = horizontal ? 4 : width * 4;
      const limit = horizontal ? width : height;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        const coordinate = horizontal ? x : y;
        const r = input[index], g = input[index + 1], b = input[index + 2];
        let red = r, green = g, blue = b, total = 1;
        for (const offset of offsets) {
          if (coordinate + offset < 0 || coordinate + offset >= limit) continue;
          const neighbor = index + offset * stride;
          const dr = input[neighbor] - r, dg = input[neighbor + 1] - g, db = input[neighbor + 2] - b;
          const difference = dr * dr + dg * dg + db * db;
          const ratio = 1 + difference / range;
          const weight = (Math.abs(offset) === step ? .72 : .24) / (ratio * ratio);
          total += weight;
          red += weight * input[neighbor];
          green += weight * input[neighbor + 1];
          blue += weight * input[neighbor + 2];
        }
        output[index] = red / total;
        output[index + 1] = green / total;
        output[index + 2] = blue / total;
        output[index + 3] = 255;
      }
      input = output;
    }
  }
  return input;
}

function measureApproximate(code, size) {
  return {width: size * (code.length * .66 + .2), height: size * 1.15};
}

export function prepareAutomatically(image, sample, options, progress = () => {}) {
  const source = prepare(sample.data, sample.width, sample.height, options);
  const scale = Math.max(sample.width, sample.height) / Math.max(image.width, image.height);
  const previewOptions = {
    ...options, ...clearAdjustments,
    minArea: Math.max(1, Math.round(options.minArea * scale * scale)),
    fieldSigma: Math.max(.6, options.fieldSigma * scale),
    smoothing: 0
  };
  let best;
  for (const [index, profile] of profiles.entries()) {
    progress(5 + index * 20, 'Comparaison des préparations');
    const candidate = smooth(source, sample.width, sample.height, profile);
    const model = processImage(candidate, sample.width, sample.height, previewOptions);
    assignPalette(model, null);
    const report = check(model, options, measureApproximate);
    const missing = model.sections.length - report.labels.size;
    const small = model.sections.filter(section => section.area * report.l.scale ** 2 < 2).length;
    const score = missing * 4 + small * 2 + model.sections.length * .22 + index * 12;
    if (!best || score < best.score) best = {profile, score};
  }
  progress(66, 'Préparation retenue');
  const full = prepare(image.data, image.width, image.height, options);
  const prepared = smooth(full, image.width, image.height, best.profile);
  const result = processImage(prepared, image.width, image.height, {...options, ...clearAdjustments},
    (percent, message) => progress(70 + Math.round(percent * .29), message));
  return {prepared, result};
}
