const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const SITES_ROOT = path.join(ROOT, 'sites', 'guess-the-frame');

const RULES = [
  {
    folder: 'GUESSTHEFRAME',
    maxWidth: 1600,
    maxHeight: 1000,
    quality: 82,
    skip: () => false
  },
  {
    folder: 'GUESSTHEEYES',
    maxWidth: 1400,
    maxHeight: 1080,
    quality: 82,
    // Keep zoomed-in eye crops untouched; only downscale oversized full-face reveals
    skip: (name) => / copy\.webp$/i.test(name)
  }
];

async function convertNewSources(srcDir) {
  for (const file of fs.readdirSync(srcDir)) {
    const ext = path.extname(file).toLowerCase();
    if (ext !== '.png' && ext !== '.jpg' && ext !== '.jpeg') continue;
    const inputPath = path.join(srcDir, file);
    const webpPath = path.join(srcDir, `${path.basename(file, path.extname(file))}.webp`);
    await sharp(inputPath).webp({ quality: 82, effort: 5 }).toFile(webpPath);
    fs.unlinkSync(inputPath);
  }
}

async function optimizeWebpFile(filePath, maxWidth, maxHeight, quality) {
  const inputBuf = fs.readFileSync(filePath);
  const meta = await sharp(inputBuf).metadata();
  const prevSize = inputBuf.length;
  const needsResize = (meta.width || 0) > maxWidth || (meta.height || 0) > maxHeight;

  let pipeline = sharp(inputBuf);
  if (needsResize) {
    pipeline = pipeline.resize({
      width: maxWidth,
      height: maxHeight,
      fit: 'inside',
      withoutEnlargement: true
    });
  }
  const outputBuf = await pipeline.webp({ quality, effort: 5, smartSubsample: true }).toBuffer();
  const nextSize = outputBuf.length;

  if (nextSize > 0 && (needsResize || nextSize < prevSize)) {
    fs.writeFileSync(filePath, outputBuf);
    return { prevSize, nextSize, resized: needsResize };
  }
  return { prevSize, nextSize: prevSize, resized: false };
}

async function processRule(rule) {
  const srcDir = path.join(ROOT, rule.folder);
  const dstDir = path.join(SITES_ROOT, rule.folder);
  fs.mkdirSync(dstDir, { recursive: true });

  await convertNewSources(srcDir);

  let oldBytes = 0;
  let newBytes = 0;
  const keep = new Set();

  for (const file of fs.readdirSync(srcDir).sort()) {
    if (path.extname(file).toLowerCase() !== '.webp') continue;
    keep.add(file);
    const fullPath = path.join(srcDir, file);
    if (rule.skip(file)) {
      const s = fs.statSync(fullPath).size;
      oldBytes += s;
      newBytes += s;
      continue;
    }
    const res = await optimizeWebpFile(fullPath, rule.maxWidth, rule.maxHeight, rule.quality);
    oldBytes += res.prevSize;
    newBytes += res.nextSize;
    console.log(`${rule.folder}/${file}: ${(res.prevSize / 1024).toFixed(1)} KB -> ${(res.nextSize / 1024).toFixed(1)} KB${res.resized ? ' (resized)' : ''}`);
  }

  for (const existing of fs.readdirSync(dstDir)) {
    if (!keep.has(existing)) fs.unlinkSync(path.join(dstDir, existing));
  }
  for (const name of keep) {
    fs.copyFileSync(path.join(srcDir, name), path.join(dstDir, name));
  }

  console.log(`\n${rule.folder}: ${(oldBytes / 1048576).toFixed(2)} MB -> ${(newBytes / 1048576).toFixed(2)} MB`);
}

async function optimizeCinemaBg() {
  const src = path.join(ROOT, 'bg', 'cinema_bg.webp');
  const dst = path.join(SITES_ROOT, 'bg', 'cinema_bg.webp');
  if (!fs.existsSync(src)) return;
  const res = await optimizeWebpFile(src, 1920, 1080, 80);
  if (fs.existsSync(path.dirname(dst))) fs.copyFileSync(src, dst);
  console.log(`bg/cinema_bg.webp: ${(res.prevSize / 1024).toFixed(1)} KB -> ${(res.nextSize / 1024).toFixed(1)} KB`);
}

async function main() {
  for (const rule of RULES) {
    await processRule(rule);
  }
  await optimizeCinemaBg();
}

main().catch(err => {
  console.error('Optimization failed:', err);
  process.exit(1);
});
