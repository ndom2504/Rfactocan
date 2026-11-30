/**
 * Mapbox iOS/Android download auth reads RNMAPBOX_MAPS_DOWNLOAD_TOKEN.
 * EAS stores the secret as MAPBOX_DOWNLOADS_TOKEN — alias it during prebuild.
 */
function withMapboxEnv(config) {
  const token = (
    process.env.RNMAPBOX_MAPS_DOWNLOAD_TOKEN ||
    process.env.MAPBOX_DOWNLOADS_TOKEN ||
    process.env.EAS_TOKEN_MAPBOX ||
    ""
  ).trim();
  if (token) {
    process.env.RNMAPBOX_MAPS_DOWNLOAD_TOKEN = token;
  }
  return config;
}

module.exports = withMapboxEnv;
