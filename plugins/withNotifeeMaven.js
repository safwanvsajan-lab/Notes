const { withProjectBuildGradle } = require('@expo/config-plugins');

const MARKER = '@notifee/react-native/android/libs';
const LINE = `maven { url "$rootDir/../node_modules/${MARKER}" }`;

module.exports = (config) =>
  withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withNotifeeMaven: expected a Groovy android/build.gradle');
    }
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /allprojects\s*{\s*repositories\s*{/,
        (m) => `${m}\n        ${LINE}`
      );
    }
    return cfg;
  });
