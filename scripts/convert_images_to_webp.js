const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const SITES_ROOT = path.join(ROOT, 'sites', 'guess-the-frame');
const FOLDERS = ['GUESSTHEFRAME', 'GUESSTHEEYES'];

async function processFolder(folder) {
  const srcDir = path.join(ROOT, folder);
  const dstDir = path.join(SITES_ROOT, folder);
  fs.mkdirSync(dstDir, { recursive: true });

  const files = fs.readdirSync(srcDir);
  let totalOldBytes = 0;
  let totalNewBytes = 0;
  const keepWebpNames = new Set();

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const inputPath = path.join(srcDir, file);
    if (ext === '.webp') {
      keepWebpNames.add(file);
      continue;
    }
    if (ext !== '.png' && ext !== '.jpg' && ext !== '.jpeg') continue;

    const baseName = path.basename(file, path.extname(file));
    const webpName = `${baseName}.webp`;
    const outputPath = path.join(srcDir, webpName);
    const stat = fs.statSync(inputPath);
    totalOldBytes += stat.size;

    await sharp(inputPath)
      .webp({ quality: 85, effort: 4 })
      .toFile(outputPath);

    const newStat = fs.statSync(outputPath);
    if (newStat.size <= 0) {
      throw new Error(`Empty WebP generated for ${inputPath}`);
    }
    totalNewBytes += newStat.size;
    keepWebpNames.add(webpName);
    fs.unlinkSync(inputPath);
    console.log(`${folder}/${webpName}: ${(stat.size / 1024).toFixed(1)} KB -> ${(newStat.size / 1024).toFixed(1)} KB`);
  }

  // Remove stale files from sites mirror folder, then copy current WebP files
  for (const existing of fs.readdirSync(dstDir)) {
    if (!keepWebpNames.has(existing)) {
      fs.unlinkSync(path.join(dstDir, existing));
    }
  }
  for (const name of keepWebpNames) {
    fs.copyFileSync(path.join(srcDir, name), path.join(dstDir, name));
  }

  console.log(`\n${folder}: ${keepWebpNames.size} WebP files synced (${(totalOldBytes / 1048576).toFixed(2)} MB -> ${(totalNewBytes / 1048576).toFixed(2)} MB)`);
}

async function main() {
  for (const folder of FOLDERS) {
    await processFolder(folder);
  }
}

main().catch(err => {
  console.error('Conversion failed:', err);
  process.exit(1);
});
