// Copies the game (same files as the Android app) into ./app for packaging.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'game', 'app', 'src', 'main', 'assets'), dst = path.join(__dirname, 'app');
fs.rmSync(dst, { recursive: true, force: true }); fs.cpSync(src, dst, { recursive: true });
console.log('assets copied to', dst);
