const { getDefaultConfig } = require('expo/metro-config');

// Default Expo Metro config. No global "crypto" alias: the app does not depend on
// @signalapp/libsignal-client (Node-only), it uses @privacyresearch/libsignal-protocol-typescript
// with react-native-quick-crypto imported explicitly in src/.
module.exports = getDefaultConfig(__dirname);
