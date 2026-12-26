'use strict';
// EXPO. `expo start` (@expo/cli withMetroMultiPlatform) asks
// expo-modules-autolinking which package hosts react-native for the requested
// platform, on EVERY resolve, and that is a closed switch (ios/android ->
// react-native, tvos, macos, windows). For 'impeller' it THROWS "No support
// package is known for platform". The retry-as-ios in index.js then caught that
// throw for every module, so `expo start` silently served an iOS bundle
// (Settings.ios.js, Platform.ios.js, Image.ios.js...) and the first ios-only
// TurboModule (SettingsManager) killed the dev boot. `react-native bundle`
// never calls it, which is why the same config bundled fine there.
//
// The impeller platform's host package IS react-native (this package renders
// stock react-native), so answer that. A project without expo is left alone.
//
// WHY THE CACHED MODULE IS REPLACED, NOT ITS FUNCTION ASSIGNED: since Expo 58
// every export of expo-modules-autolinking is a non-configurable getter, so
// assigning or redefining getSupportPackageForPlatform throws. @expo/cli
// requires the entry below inside the functions that use it, so it reads
// whatever this cache entry holds, even if the entry was loaded before us.
const EXPO_AUTOLINKING_ENTRY = 'expo/internal/unstable-autolinking-exports';

function teachExpoImpellerPlatform(projectRoot) {
  let entry;
  try {
    entry = require.resolve(EXPO_AUTOLINKING_ENTRY, {paths: [projectRoot]});
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return 'no-expo';
    throw error;
  }
  const original = require(entry);
  const lookup = original.getSupportPackageForPlatform;
  if (typeof lookup !== 'function') return 'unknown-shape';
  if (lookup.__rniImpeller) return 'patched';
  const patched = function getSupportPackageForPlatform(platform) {
    return platform === 'impeller' ? 'react-native' : lookup.apply(this, arguments);
  };
  patched.__rniImpeller = true;
  require.cache[entry].exports = Object.create(Object.getPrototypeOf(original), {
    ...Object.getOwnPropertyDescriptors(original),
    getSupportPackageForPlatform: {enumerable: true, value: patched},
  });
  return 'patched';
}

// Expo's global fetch builds every response on ReadableStream since Expo 58.
// Only @expo/cli adds the polyfill that defines it, so a bundle from
// `react-native bundle` (what `run-impeller` calls) threw "Property
// 'ReadableStream' doesn't exist" on the first fetch. Add Expo's own file for
// impeller. Metro keys these scripts by path, so under @expo/cli it is still
// in the bundle once.
function withExpoStreams(config, projectRoot) {
  let streams;
  try {
    streams = require.resolve('expo/virtual/streams.js', {paths: [projectRoot]});
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return config;
    throw error;
  }
  const serializer = config.serializer || {};
  const getPolyfills = (options) => {
    const polyfills = serializer.getPolyfills ? serializer.getPolyfills(options) : [];
    return options.platform === 'impeller' ? [...polyfills, streams] : polyfills;
  };
  return {...config, serializer: {...serializer, getPolyfills}};
}

module.exports = {teachExpoImpellerPlatform, withExpoStreams};
