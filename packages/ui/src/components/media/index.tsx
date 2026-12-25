// The media group: one lazy chunk (registered in ../lazy.tsx). Web lookups (Commons search,
// Wikipedia photos, Photon geocoding, OSM tiles) run on the plugin server through the bridge's
// read-only web.* tools, behind the webLookups setting.
export { ImageSearch, Gallery, Hotspots } from "./pictures";
export { MapView as Map } from "./map";
