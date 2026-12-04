// Writes the app icon as SVG files. Run through tools/make-icons.sh, which
// turns them into the PNGs checked in under static/ and ios/.
import { mkdirSync, writeFileSync } from "node:fs";
import { iconSvg } from "../src/art/ui";

const out = process.argv[2] ?? "/tmp/jb-icons";
mkdirSync(out, { recursive: true });
const full = iconSvg();
writeFileSync(`${out}/icon.svg`, full);
// Android "maskable" icons get cropped to a circle or squircle, so the art sits inside the middle 78%.
const inner = full.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const defs = inner.slice(inner.indexOf("<defs>"), inner.indexOf("</defs>") + 7);
const rest = inner.slice(inner.indexOf("</defs>") + 7);
const bg = rest.slice(0, rest.indexOf("<g fill=\"#fff\""));
const art = rest.slice(rest.indexOf("<g fill=\"#fff\""));
writeFileSync(
  `${out}/icon-maskable.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${defs}${bg}<g transform="translate(512,512) scale(.76) translate(-512,-540)">${art}</g></svg>`,
);
// Android's adaptive icon is two layers: a background (a plain sky gradient,
// drawn by Android) and this foreground, the penguin and its box on nothing.
// Launchers crop to the middle two thirds, so the art is drawn small.
const figure = rest.slice(rest.indexOf('<ellipse cx="512" cy="934"'));
writeFileSync(
  `${out}/icon-foreground.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${defs}<g transform="translate(512,512) scale(.58) translate(-512,-548)">${figure}</g></svg>`,
);
