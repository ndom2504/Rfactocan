const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const config = getDefaultConfig(__dirname);

// Expo Go has no WebRTC / Google Sign-In native modules. Alias those during
// local `expo start`. Do NOT alias @rnmapbox/maps: extraNodeModules cannot
// override an installed package, and a stub would also hide maps in a
// development build served by the same Metro. Mapbox is gated at runtime
// (canUseNativeMapbox + lazy require). EAS_BUILD keeps the real packages.
if (!process.env.EAS_BUILD) {
  config.resolver.extraNodeModules = {
    ...(config.resolver.extraNodeModules || {}),
    "@livekit/react-native": path.resolve(__dirname, "metro-stubs/livekit.js"),
    "@livekit/react-native-webrtc": path.resolve(
      __dirname,
      "metro-stubs/webrtc.js"
    ),
    "@react-native-google-signin/google-signin": path.resolve(
      __dirname,
      "metro-stubs/google-signin.js"
    ),
  };
}

module.exports = config;
