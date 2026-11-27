/** Server-only Mapbox token. Public `pk.` tokens stay on the API, not in the JS bundle. */
export function mapboxAccessToken() {
  return (
    process.env.PUBLIC_TOKEN_MAPBOX?.trim() ||
    process.env.NEXT_PUBLIC_TOKEN_MAPBOX?.trim() ||
    process.env.MAPBOX_TOKEN?.trim() ||
    ""
  );
}
