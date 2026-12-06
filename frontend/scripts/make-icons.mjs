// node frontend/scripts/make-icons.mjs
// Makes the installable-app icons in public/icons from the same drawing as app/icon.svg:
//   icon-192.png, icon-512.png   rounded neel tile (purpose "any")
//   maskable-512.png             full-bleed neel, the mark inside the 80% safe zone (purpose "maskable")
//   apple-touch-icon.png         180px, full-bleed (iOS rounds the corners itself)
import sharp from "sharp";

const MARK = `<path d="M8 11h16l-2 4H10z" fill="#fff"/><rect x="10" y="17" width="12" height="7" rx="1.5" fill="#fff"/><rect x="7" y="26" width="18" height="2.5" rx="1.25" fill="#f2b10b"/>`;
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#2b3baa"/>${MARK}</svg>`;
// Full bleed; the mark scaled to 64% and centred so it survives any mask shape.
const fullBleed = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#2b3baa"/><g transform="translate(16 16) scale(0.64) translate(-16 -18)">${MARK}</g></svg>`;

const out = [
  ["public/icons/icon-192.png", rounded, 192],
  ["public/icons/icon-512.png", rounded, 512],
  ["public/icons/maskable-512.png", fullBleed, 512],
  ["public/icons/apple-touch-icon.png", fullBleed, 180],
];
for (const [file, svg, size] of out) {
  await sharp(Buffer.from(svg), { density: 2400 }).resize(size, size).png().toFile(file);
  console.log("wrote", file);
}
