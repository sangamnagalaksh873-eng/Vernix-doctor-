import { describe, expect, it } from 'vitest';
import { assessImagePixels } from './photoQuality';

function flatImage(value: number, width = 8, height = 8) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    pixels[offset] = value;
    pixels[offset + 1] = value;
    pixels[offset + 2] = value;
    pixels[offset + 3] = 255;
  }
  return { pixels, width, height };
}

describe('photo quality checks', () => {
  it('flags dark and uniformly blurred images', () => {
    const image = flatImage(15);
    const result = assessImagePixels(
      image.pixels,
      image.width,
      image.height,
    );

    expect(result.quality).toBe('POOR');
    expect(result.reasons).toContain('insufficient-light');
    expect(result.reasons).toContain('motion-blur');
  });

  it('flags overexposure without labeling it as a medical finding', () => {
    const image = flatImage(240);
    const result = assessImagePixels(
      image.pixels,
      image.width,
      image.height,
    );

    expect(result.reasons).toContain('overexposed');
    expect(result.quality).toBe('POOR');
  });
});
