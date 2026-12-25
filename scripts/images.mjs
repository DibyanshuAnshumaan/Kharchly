// Makes the app icon and the launch images from scripts/logo.png. The build runs this.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

// iPhone screens: width, height, pixel ratio
const SCREENS = [[375, 667, 2], [414, 896, 2], [375, 812, 3], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3]];

/** Writes every image into `out` and returns the <link> tags for the launch images. */
export async function makeImages(out) {
  // The logo sits on the app's dark colour, with a soft light behind it. iPhone rounds the corners itself.
  const back = (size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="a" cx="0.3" cy="0.16" r="0.95"><stop offset="0" stop-color="#4b46b8"/><stop offset="0.55" stop-color="#191a38"/><stop offset="1" stop-color="#0b0d11"/></radialGradient><radialGradient id="b" cx="0.95" cy="0.95" r="0.7"><stop offset="0" stop-color="#0f766e" stop-opacity="0.55"/><stop offset="1" stop-color="#0f766e" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#a)"/><rect width="100%" height="100%" fill="url(#b)"/></svg>`);
  for (const [name, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
    const box = Math.round(size * 0.72);
    const logo = await sharp('scripts/logo.png').resize(box, box, { fit: 'inside' }).toBuffer();
    await sharp(back(size)).composite([{ input: logo }]).flatten({ background: '#0b0d11' }).png({ compressionLevel: 9 }).toFile(`${out}/${name}.png`);
  }
  // Android cuts icons into circles and other shapes, so the logo keeps to the middle there.
  const small = await sharp('scripts/logo.png').resize(292, 292, { fit: 'inside' }).toBuffer();
  await sharp(back(512)).composite([{ input: small }]).flatten({ background: '#0b0d11' }).png({ compressionLevel: 9 }).toFile(`${out}/icon-maskable.png`);
  await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><circle cx="96" cy="96" r="88" fill="#5d60ef"/><path d="M96 58v76M58 96h76" stroke="#fff" stroke-width="13" stroke-linecap="round"/></svg>')).png({ compressionLevel: 9 }).toFile(`${out}/shortcut-add.png`);
  // Plain backgrounds in the app's own colours, so opening it in dark mode never flashes white.
  await mkdir(`${out}/launch`, { recursive: true });
  const tags = [];
  for (const [w, h, r] of SCREENS) {
    for (const [mode, background] of [['light', '#f8f9fa'], ['dark', '#0b0d11']]) {
      const file = `launch/${w}x${h}-${r}-${mode}.png`;
      await sharp({ create: { width: w * r, height: h * r, channels: 3, background } }).png({ palette: true, colours: 2, compressionLevel: 9 }).toFile(`${out}/${file}`);
      tags.push(`<link rel="apple-touch-startup-image" href="${file}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${mode})">`);
    }
  }
  return tags.join('\n');
}
