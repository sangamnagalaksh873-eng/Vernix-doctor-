import { expect, test } from '@playwright/test';

function luminance(color: string): number {
  const channels = color.match(/\d+/g)?.slice(0, 3).map(Number);
  if (!channels || channels.length !== 3) {
    throw new Error(`Unexpected computed color: ${color}`);
  }
  const linear = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(first: string, second: string): number {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('welcome actions are labelled, keyboard-visible, touch-sized, and readable', async ({
  page,
}) => {
  await page.goto('/kiosk/welcome');

  const unlabeledControls = await page
    .locator(
      'button:visible, a:visible, input:visible, select:visible, textarea:visible',
    )
    .evaluateAll((controls) =>
      controls
        .filter((control) => {
          const label =
            control.getAttribute('aria-label')?.trim() ||
            (control instanceof HTMLInputElement ||
            control instanceof HTMLSelectElement ||
            control instanceof HTMLTextAreaElement
              ? Array.from(control.labels ?? [])
                  .map((item) => item.innerText.trim())
                  .join(' ')
              : control.textContent?.trim());
          return !label;
        })
        .map((control) => control.outerHTML),
    );
  expect(unlabeledControls).toEqual([]);

  const undersizedControls = await page
    .locator(
      'button:visible, a:visible, input:visible, select:visible, textarea:visible',
    )
    .evaluateAll((controls) =>
      controls
        .filter((control) => control.getBoundingClientRect().height < 56)
        .map((control) => ({
          text: control.textContent?.trim(),
          height: control.getBoundingClientRect().height,
        })),
    );
  expect(undersizedControls).toEqual([]);

  const primaryButton = page.getByRole('button', { name: /start checkup/i });
  const contrast = await primaryButton.evaluate((button) => {
    const style = getComputedStyle(button);
    return {
      foreground: style.color,
      backgrounds: style.backgroundImage.match(/rgb\([^)]+\)/g) ?? [],
    };
  });
  expect(contrast.backgrounds.length).toBeGreaterThanOrEqual(2);
  for (const background of contrast.backgrounds) {
    expect(
      contrastRatio(contrast.foreground, background),
    ).toBeGreaterThanOrEqual(4.5);
  }

  await page.keyboard.press('Tab');
  const focusOutline = await page.locator(':focus').evaluate((element) => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(focusOutline.style).toBe('solid');
  expect(Number.parseFloat(focusOutline.width)).toBeGreaterThanOrEqual(3);
});
