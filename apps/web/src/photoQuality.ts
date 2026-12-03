export type PhotoQualityReason =
  | 'insufficient-light'
  | 'overexposed'
  | 'motion-blur';

export interface PhotoQualityAssessment {
  quality: 'GOOD' | 'POOR';
  brightness: number;
  blurVariance: number;
  reasons: PhotoQualityReason[];
}

export function assessImagePixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): PhotoQualityAssessment {
  const grayscale = new Float32Array(width * height);
  let brightnessTotal = 0;
  const pixelCount = width * height;

  for (let index = 0; index < pixelCount; index += 1) {
    const offset = index * 4;
    const luminance =
      0.2126 * pixels[offset] +
      0.7152 * pixels[offset + 1] +
      0.0722 * pixels[offset + 2];
    grayscale[index] = luminance;
    brightnessTotal += luminance;
  }

  let laplacianTotal = 0;
  let laplacianSquares = 0;
  let sampleCount = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const laplacian =
        grayscale[index - width] +
        grayscale[index - 1] +
        grayscale[index + 1] +
        grayscale[index + width] -
        4 * grayscale[index];
      laplacianTotal += laplacian;
      laplacianSquares += laplacian * laplacian;
      sampleCount += 1;
    }
  }

  const brightness = pixelCount > 0 ? brightnessTotal / pixelCount : 0;
  const meanLaplacian =
    sampleCount > 0 ? laplacianTotal / sampleCount : 0;
  const blurVariance =
    sampleCount > 0
      ? laplacianSquares / sampleCount - meanLaplacian ** 2
      : 0;
  const reasons: PhotoQualityReason[] = [];

  if (brightness < 45) {
    reasons.push('insufficient-light');
  } else if (brightness > 220) {
    reasons.push('overexposed');
  }
  if (blurVariance < 80) {
    reasons.push('motion-blur');
  }

  return {
    quality: reasons.length === 0 ? 'GOOD' : 'POOR',
    brightness,
    blurVariance,
    reasons,
  };
}
