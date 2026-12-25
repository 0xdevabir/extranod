// Draws the app icons from src/app/icon.svg. Run it again only if the logo changes: node scripts/icons.mjs
import fs from "node:fs";
import sharp from "sharp";

const svg = fs.readFileSync("src/app/icon.svg", "utf8");
const square = svg.replace(' rx="5"', "");
const padded = square.replace('viewBox="0 0 32 32"', 'viewBox="-4 -4 40 40"').replace('<rect width="32" height="32"', '<rect x="-4" y="-4" width="40" height="40"');
const draw = (source, size, file) => sharp(Buffer.from(source), { density: 1200 }).resize(size, size).png({ palette: true }).toFile(file);
await draw(svg, 192, "public/icons/icon-192.png");
await draw(svg, 512, "public/icons/icon-512.png");
await draw(padded, 512, "public/icons/maskable-512.png");
await draw(square, 180, "src/app/apple-icon.png");
