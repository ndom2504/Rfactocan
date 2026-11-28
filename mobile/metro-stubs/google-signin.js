/** Expo Go has no RNGoogleSignin native module. */
function unavailable() {
  return Promise.reject(
    new Error("Google Sign-In natif indisponible dans Expo Go")
  );
}

const GoogleSignin = {
  configure() {},
  hasPlayServices: async () => true,
  signIn: unavailable,
  signOut: async () => {},
  signInSilently: unavailable,
  isSignedIn: async () => false,
  getCurrentUser: async () => null,
  getTokens: unavailable,
};

function isCancelledResponse() {
  return false;
}

function isSuccessResponse() {
  return false;
}

module.exports = {
  GoogleSignin,
  isCancelledResponse,
  isSuccessResponse,
  statusCodes: {
    SIGN_IN_CANCELLED: "SIGN_IN_CANCELLED",
    IN_PROGRESS: "IN_PROGRESS",
    PLAY_SERVICES_NOT_AVAILABLE: "PLAY_SERVICES_NOT_AVAILABLE",
  },
};
