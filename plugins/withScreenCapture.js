const fs = require('fs');
const path = require('path');
const {
  createRunOncePlugin,
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const packagePath = 'co/compuchelle/mythicshadows';

function withScreenCapture(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const permissions = [
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION',
      'android.permission.POST_NOTIFICATIONS',
    ];
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const permission of permissions) {
      if (!manifest['uses-permission'].some((item) => item?.$?.['android:name'] === permission)) {
        manifest['uses-permission'].push({ $: { 'android:name': permission } });
      }
    }
    const application = manifest.application?.[0];
    if (application) {
      application.service = application.service || [];
      if (!application.service.some((item) => item?.$?.['android:name'] === '.ScreenCaptureService')) {
        application.service.push({
          $: {
            'android:name': '.ScreenCaptureService',
            'android:foregroundServiceType': 'mediaProjection',
            'android:exported': 'false',
          },
        });
      }
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    const marker = 'PackageList(this).packages.apply {';
    if (!mod.modResults.contents.includes('add(ScreenCapturePackage())')) {
      mod.modResults.contents = mod.modResults.contents.replace(marker, `${marker}\n          add(ScreenCapturePackage())`);
    }
    return mod;
  });

  return withDangerousMod(config, ['android', async (mod) => {
    const sourceDir = path.join(mod.modRequest.projectRoot, 'native', 'screen-capture');
    const targetDir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'java', packagePath);
    fs.mkdirSync(targetDir, { recursive: true });
    for (const file of ['ScreenCapturePackage.kt', 'ScreenCaptureModule.kt', 'ScreenCaptureService.kt']) {
      fs.copyFileSync(path.join(sourceDir, file), path.join(targetDir, file));
    }
    return mod;
  }]);
}

module.exports = createRunOncePlugin(withScreenCapture, 'with-screen-capture', '1.0.0');
