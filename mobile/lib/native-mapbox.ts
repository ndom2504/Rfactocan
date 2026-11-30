import Constants from "expo-constants";
import { NativeModules, Platform } from "react-native";

/**
 * True only when the binary actually linked @rnmapbox/maps.
 * Expo Go never ships that native module; importing the JS package throws
 * at load time in RNMBXModule.js — do not import @rnmapbox/maps to decide this.
 */
export function canUseNativeMapbox() {
  if (Platform.OS === "web") return false;
  if (Constants.appOwnership === "expo") return false;
  if (Constants.executionEnvironment === "storeClient") return false;
  return NativeModules.RNMBXModule != null;
}
