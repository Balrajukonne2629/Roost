const { execSync } = require('child_process');

const keys = [
  'HKCU\\Software\\Classes\\AppUserModelId',
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings',
  'HKLM\\Software\\Classes\\AppUserModelId',
  'HKCU\\Software\\Classes'
];

keys.forEach(k => {
  try {
    const out = execSync(`reg query "${k}" /s /f roost`, { encoding: 'utf8' });
    console.log('=== Match in ' + k + ' ===');
    console.log(out);
  } catch (e) {
    console.log('No matches in ' + k);
  }
});
