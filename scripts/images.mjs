// Makes the app icon and the launch images from scripts/logo.png. The build runs this.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

// iPhone screens: width, height, pixel ratio
const SCREENS = [[375, 667, 2], [414, 896, 2], [375, 812, 3], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3]];

/** Writes every image into `out` and returns the <link> tags for the launch images. */
export async function makeImages(out) {
  // The logo sits on the sand colour of the light palette. iPhone rounds the corners itself.
  for (const [name, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
    const box = Math.round(size * 0.72);
    const logo = await sharp('scripts/logo.png').resize(box, box, { fit: 'inside' }).toBuffer();
    await sharp({ create: { width: size, height: size, channels: 3, background: '#e5bf89' } }).composite([{ input: logo }]).png({ compressionLevel: 9 }).toFile(`${out}/${name}.png`);
  }
  // Plain backgrounds in the app's own colours, so opening it in dark mode never flashes white.
  await mkdir(`${out}/launch`, { recursive: true });
  const tags = [];
  for (const [w, h, r] of SCREENS) {
    for (const [mode, background] of [['light', '#f6ebce'], ['dark', '#222831']]) {
      const file = `launch/${w}x${h}-${r}-${mode}.png`;
      await sharp({ create: { width: w * r, height: h * r, channels: 3, background } }).png({ palette: true, colours: 2, compressionLevel: 9 }).toFile(`${out}/${file}`);
      tags.push(`<link rel="apple-touch-startup-image" href="${file}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${mode})">`);
    }
  }
  return tags.join('\n');
}
