/** Metro bawaan Expo. Bedanya: app yang dibangun untuk backend BIONS tidak memuat tiruan Firebase (src/firebase/backend.js). */
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const isLeftOut = !context.dev && process.env.EXPO_PUBLIC_BACKEND !== 'firebase' && moduleName.endsWith('/firebase/backend');
  return context.resolveRequest(context, isLeftOut ? `${moduleName}Off` : moduleName, platform);
};

module.exports = config;
