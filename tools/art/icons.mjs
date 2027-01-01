/** Cuts the home screen icons from one picture: node tools/art/icons.mjs icon.png */
import sharp from 'sharp';
const src = process.argv[2]; for (const n of [180, 192, 512]) await sharp(src).resize(n, n).png({ palette: n > 200, quality: 92, compressionLevel: 9 }).toFile(`public/icon-${n}.png`);
