const { withPodfile } = require('@expo/config-plugins');

/**
 * iOS build compatibility fixes for Expo SDK 52 / RN 0.76 on newer Apple Clang.
 * The fmt pod bundled by React Native can select its consteval implementation
 * on newer Xcode toolchains even when the RN-era fmt version cannot compile it.
 */
module.exports = function withXcode16Fixes(config) {
  return withPodfile(config, (config) => {
    let contents = config.modResults.contents;

    const patchBlock = [
      "    # Notes: React Native 0.76 fmt compatibility with modern Apple Clang",
      "    installer.pods_project.targets.each do |target|",
      "      target.build_configurations.each do |build_config|",
      "        build_config.build_settings['CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES'] = 'YES'",
      "",
      "        if target.name == 'fmt'",
      "          build_config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'",
      "          inherited_defs = build_config.build_settings['GCC_PREPROCESSOR_DEFINITIONS']",
      "          inherited_defs = ['$(inherited)'] if inherited_defs.nil?",
      "          inherited_defs = [inherited_defs] if inherited_defs.is_a?(String)",
      "          inherited_defs = inherited_defs.map(&:to_s)",
      "          inherited_defs << 'FMT_USE_CONSTEVAL=0' unless inherited_defs.include?('FMT_USE_CONSTEVAL=0')",
      "          inherited_defs << 'FMT_USE_CONSTEXPR=0' unless inherited_defs.include?('FMT_USE_CONSTEXPR=0')",
      "          build_config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] = inherited_defs",
      "",
      "          inherited_cxx = build_config.build_settings['OTHER_CPLUSPLUSFLAGS']",
      "          inherited_cxx = ['$(inherited)'] if inherited_cxx.nil?",
      "          inherited_cxx = [inherited_cxx] if inherited_cxx.is_a?(String)",
      "          inherited_cxx = inherited_cxx.map(&:to_s)",
      "          inherited_cxx << '-DFMT_USE_CONSTEVAL=0' unless inherited_cxx.include?('-DFMT_USE_CONSTEVAL=0')",
      "          inherited_cxx << '-DFMT_USE_CONSTEXPR=0' unless inherited_cxx.include?('-DFMT_USE_CONSTEXPR=0')",
      "          build_config.build_settings['OTHER_CPLUSPLUSFLAGS'] = inherited_cxx",
      "",
      "          inherited_other = build_config.build_settings['OTHER_CFLAGS']",
      "          inherited_other = ['$(inherited)'] if inherited_other.nil?",
      "          inherited_other = [inherited_other] if inherited_other.is_a?(String)",
      "          inherited_other = inherited_other.map(&:to_s)",
      "          inherited_other << '-DFMT_USE_CONSTEVAL=0' unless inherited_other.include?('-DFMT_USE_CONSTEVAL=0')",
      "          inherited_other << '-DFMT_USE_CONSTEXPR=0' unless inherited_other.include?('-DFMT_USE_CONSTEXPR=0')",
      "          build_config.build_settings['OTHER_CFLAGS'] = inherited_other",
      "        end",
      "",
      "        current_target = build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']",
      "        if current_target.nil? || current_target.to_f < 15.1",
      "          build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'",
      "        end",
      "      end",
      "    end",
      ""
    ].join("\n");

    if (!contents.includes('Notes: React Native 0.76 fmt compatibility')) {
      contents = contents.replace(
        /(react_native_post_install[^\n]*\n)/,
        '$1' + patchBlock
      );
    }

    config.modResults.contents = contents;
    return config;
  });
};
