const { withPodfile } = require('expo/config-plugins');

module.exports = function withFirebaseStaticFramework(config) {
  return withPodfile(config, (cfg) => {
    let podfile = cfg.modResults.contents;
    if (!podfile.includes('CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES')) {
      podfile += '\npost_install do |installer|\n  installer.pods_project.targets.each do |target|\n    target.build_configurations.each do |build_config|\n      build_config.build_settings[\"CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES\"] = \"YES\"\n    end\n  end\nend\n';
    }
    return cfg;
  });
};
