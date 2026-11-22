const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Expo Config Plugin that copies generated notification drawable assets
 * (ic_notification.png and notification_icon.png across mdpi..xxxhdpi)
 * into the Android res directory so they survive `expo prebuild`.
 */
const withNotificationIcons = (config) => {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const stagingDir = path.join(projectRoot, 'assets', 'brand', 'notification-icons');
      const resDir = path.join(config.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');

      const densities = [
        'drawable-mdpi',
        'drawable-hdpi',
        'drawable-xhdpi',
        'drawable-xxhdpi',
        'drawable-xxxhdpi',
      ];

      for (const density of densities) {
        const sourceFile = path.join(stagingDir, `${density}.png`);
        const targetDir = path.join(resDir, density);
        if (fs.existsSync(sourceFile)) {
          if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
          }
          fs.copyFileSync(sourceFile, path.join(targetDir, 'ic_notification.png'));
          fs.copyFileSync(sourceFile, path.join(targetDir, 'notification_icon.png'));
        }
      }

      return config;
    },
  ]);
};

module.exports = withNotificationIcons;
