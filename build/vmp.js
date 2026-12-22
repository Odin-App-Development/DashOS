// Netflix & Co. verlangen eine "VMP"-Signatur des Programms (Widevine).
// Läuft nur, wenn das castlabs-EVS-Konto im Build eingerichtet ist – sonst wird übersprungen.
const { execSync } = require('child_process');

exports.default = async function (ctx) {
  if (process.platform !== 'win32' || !process.env.EVS_ACCOUNT_NAME) {
    console.log('VMP-Signatur übersprungen (kein EVS-Konto eingerichtet)');
    return;
  }
  console.log('VMP-Signatur für', ctx.appOutDir);
  execSync(`python -m castlabs_evs.vmp sign-pkg "${ctx.appOutDir}"`, { stdio: 'inherit' });
};
