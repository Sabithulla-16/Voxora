import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT_DIR = process.cwd();
const BRAND_DIR = path.join(ROOT_DIR, 'assets', 'brand');
const ASSETS_DIR = path.join(ROOT_DIR, 'assets');
const RES_DIR = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res');
const NOTIF_STAGING_DIR = path.join(BRAND_DIR, 'notification-icons');

// Color Tokens
const DARK_BG = '#101114';

async function main() {
  console.log('[AssetGenerator] Starting brand asset generation...');

  const logoSvgPath = path.join(BRAND_DIR, 'logo.svg');
  const logoMonoSvgPath = path.join(BRAND_DIR, 'logo-mono.svg');

  const logoSvg = fs.readFileSync(logoSvgPath);
  const logoMonoSvg = fs.readFileSync(logoMonoSvgPath);

  // 1. Android Adaptive Icon Background (1024x1024 solid #101114)
  console.log('Generating android-icon-background.png...');
  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: DARK_BG,
    },
  })
    .png()
    .toFile(path.join(ASSETS_DIR, 'android-icon-background.png'));

  // 2. Android Adaptive Icon Foreground (1024x1024 transparent, 66% safe zone = 676x676)
  console.log('Generating android-icon-foreground.png...');
  const logoForegroundBuffer = await sharp(logoSvg)
    .resize(676, 676, { fit: 'contain' })
    .toBuffer();

  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: logoForegroundBuffer,
        left: 174,
        top: 174,
      },
    ])
    .png()
    .toFile(path.join(ASSETS_DIR, 'android-icon-foreground.png'));

  // 3. Android Adaptive Monochrome Image (Android 13+ themed icon, 1024x1024 transparent)
  console.log('Generating android-icon-monochrome.png...');
  const logoMonoBuffer = await sharp(logoMonoSvg)
    .resize(676, 676, { fit: 'contain' })
    .toBuffer();

  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: logoMonoBuffer,
        left: 174,
        top: 174,
      },
    ])
    .png()
    .toFile(path.join(ASSETS_DIR, 'android-icon-monochrome.png'));

  // 4. Full-Bleed Legacy Icon (1024x1024 on #101114 solid dark background)
  console.log('Generating icon.png...');
  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: DARK_BG,
    },
  })
    .composite([
      {
        input: logoForegroundBuffer,
        left: 174,
        top: 174,
      },
    ])
    .png()
    .toFile(path.join(ASSETS_DIR, 'icon.png'));

  // 5. Play Store Listing Icon (512x512 PNG, no transparency)
  console.log('Generating playstore-icon.png (512x512)...');
  const playstoreLogoBuffer = await sharp(logoSvg)
    .resize(340, 340, { fit: 'contain' })
    .toBuffer();

  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: DARK_BG,
    },
  })
    .composite([
      {
        input: playstoreLogoBuffer,
        left: 86,
        top: 86,
      },
    ])
    .png()
    .toFile(path.join(BRAND_DIR, 'playstore-icon.png'));

  // 6. Splash Icon (Vector logo rendered for splash)
  console.log('Generating splash-icon.png...');
  await sharp(logoSvg)
    .resize(280, 280, { fit: 'contain' })
    .png()
    .toFile(path.join(ASSETS_DIR, 'splash-icon.png'));

  // 6b. Favicon (48x48)
  console.log('Generating favicon.png...');
  await sharp(logoSvg)
    .resize(48, 48, { fit: 'contain' })
    .png()
    .toFile(path.join(ASSETS_DIR, 'favicon.png'));

  // 7. Notification Small Icons (Monochrome White-on-transparent silhouette)
  // Standard Android notification densities (24dp base):
  // mdpi: 24x24, hdpi: 36x36, xhdpi: 48x48, xxhdpi: 72x72, xxxhdpi: 96x96
  const notifDensities = [
    { name: 'drawable-mdpi', size: 24 },
    { name: 'drawable-hdpi', size: 36 },
    { name: 'drawable-xhdpi', size: 48 },
    { name: 'drawable-xxhdpi', size: 72 },
    { name: 'drawable-xxxhdpi', size: 96 },
  ];

  if (!fs.existsSync(NOTIF_STAGING_DIR)) {
    fs.mkdirSync(NOTIF_STAGING_DIR, { recursive: true });
  }

  console.log('Generating notification drawables across densities...');
  for (const density of notifDensities) {
    const notifBuffer = await sharp(logoMonoSvg)
      .resize(density.size, density.size, { fit: 'contain' })
      .png()
      .toBuffer();

    // Stage in assets/brand/notification-icons
    const stagingPath = path.join(NOTIF_STAGING_DIR, `${density.name}.png`);
    fs.writeFileSync(stagingPath, notifBuffer);

    // Write to android res directories if they exist
    const resTargetDir = path.join(RES_DIR, density.name);
    if (fs.existsSync(resTargetDir)) {
      // Write both ic_notification.png and notification_icon.png
      fs.writeFileSync(path.join(resTargetDir, 'ic_notification.png'), notifBuffer);
      fs.writeFileSync(path.join(resTargetDir, 'notification_icon.png'), notifBuffer);
    }
  }

  // 9. Android Mipmap Icons (ic_launcher.webp, foreground, background, monochrome)
  const mipmapDensities = [
    { name: 'mdpi', iconSize: 48, adaptiveSize: 108 },
    { name: 'hdpi', iconSize: 72, adaptiveSize: 162 },
    { name: 'xhdpi', iconSize: 96, adaptiveSize: 216 },
    { name: 'xxhdpi', iconSize: 144, adaptiveSize: 324 },
    { name: 'xxxhdpi', iconSize: 192, adaptiveSize: 432 },
  ];

  console.log('Generating Android mipmap icons across densities...');
  for (const { name, iconSize, adaptiveSize } of mipmapDensities) {
    const dir = path.join(RES_DIR, 'mipmap-' + name);
    if (fs.existsSync(dir)) {
      await sharp(path.join(ASSETS_DIR, 'icon.png')).resize(iconSize, iconSize).toFormat('webp').toFile(path.join(dir, 'ic_launcher.webp'));
      await sharp(path.join(ASSETS_DIR, 'icon.png')).resize(iconSize, iconSize).toFormat('webp').toFile(path.join(dir, 'ic_launcher_round.webp'));
      await sharp(path.join(ASSETS_DIR, 'android-icon-background.png')).resize(adaptiveSize, adaptiveSize).toFormat('webp').toFile(path.join(dir, 'ic_launcher_background.webp'));
      await sharp(path.join(ASSETS_DIR, 'android-icon-foreground.png')).resize(adaptiveSize, adaptiveSize).toFormat('webp').toFile(path.join(dir, 'ic_launcher_foreground.webp'));
      await sharp(path.join(ASSETS_DIR, 'android-icon-monochrome.png')).resize(adaptiveSize, adaptiveSize).toFormat('webp').toFile(path.join(dir, 'ic_launcher_monochrome.webp'));
    }
  }

  console.log('[AssetGenerator] All brand assets successfully generated!');
}

main().catch((err) => {
  console.error('[AssetGenerator] Error:', err);
  process.exit(1);
});
