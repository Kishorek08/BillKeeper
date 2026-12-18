const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Configures AndroidManifest security hardening (`allowBackup=false`)
 * and package visibility `<queries>` for WhatsApp and email intent sharing.
 */
module.exports = function withBillKeeperAndroid(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    const application = manifest.application?.[0];
    if (application && application.$) {
      application.$['android:allowBackup'] = 'false';
    }

    if (!manifest.queries) {
      manifest.queries = [];
    }

    const existingQueries = manifest.queries[0] || {};
    const packages = existingQueries.package || [];
    const hasWhatsApp = packages.some(
      (pkg) => pkg.$?.['android:name'] === 'com.whatsapp'
    );
    if (!hasWhatsApp) {
      packages.push({ $: { 'android:name': 'com.whatsapp' } });
    }

    const intents = existingQueries.intent || [];
    const hasSendTo = intents.some((intent) =>
      intent.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.SENDTO')
    );
    if (!hasSendTo) {
      intents.push({
        action: [{ $: { 'android:name': 'android.intent.action.SENDTO' } }],
        data: [{ $: { 'android:scheme': 'mailto' } }],
      });
    }

    manifest.queries[0] = {
      ...existingQueries,
      package: packages,
      intent: intents,
    };

    return modConfig;
  });
};
