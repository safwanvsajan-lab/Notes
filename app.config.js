const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const encodedPath = path.join(__dirname, 'assets', 'icon.b64');
  if (!fs.existsSync(iconPath) && fs.existsSync(encodedPath)) {
    fs.writeFileSync(iconPath, Buffer.from(fs.readFileSync(encodedPath, 'utf8').trim(), 'base64'));
  }
  return { ...config, icon: './assets/icon.png' };
};
