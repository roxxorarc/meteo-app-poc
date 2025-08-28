// defaults for geojson
const default_mode = "pbf";

// defaults for contours
const default_thresholds = [0.01, 0.05, 0.1, 0.3, 1.67, 5.0, 8.3];
const default_colormap = ["#00000000", "#e9ffff90", "#52fff1a0", "#4bd1dcc0", "#44a2c8c8", "#3c74b3d8", "#35459fd8", "#2e178ad8", "#bdbfbf80"];

// defaults for grib-data
const default_mins_AN = 100;
const default_mins_FC = 200;

// defaults for tile layer
const default_tile_language = "en";
const default_tile_url = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const default_min_zoom = 6;
const default_max_zoom = 19;

// default config (in case config file cannot be found)
export const defaultCfg = {
    "data": {
        "geojson": {
            "mode": default_mode,
        },
        "grib": {
            "minutesObservation": default_mins_AN,
            "minutesForecast": default_mins_FC
        }
    },
    "tilelayer": {
        "language": default_tile_language,
        "url": default_tile_url,
        "minZoom": default_min_zoom,
        "maxZoom": default_max_zoom,
        "attributions": [
            "<a href=\"http://www.openstreetmap.org/copyright\">OpenStreetMap</a>",
            "<a href=\"https://www.meteo.be/nl/over-het-kmi/juridische-informatie/gebruiksvoorwaarden\">KMI</a>"
        ]
    },
    "contours": {
        "thresholds": default_thresholds,
        "colormap": {
            "default": default_colormap
        }
    }
};

/**
 * Load a given color map from a json configuration
 * @param {*} config the json configuration
 * @param {*} scheme the color map's name
 * @returns The requested color map (if not found, return the default color map)
 */
export function getColorMap(config, scheme) {
    const colorValues = config.contours.colormap[scheme] || config.contours.colormap.default;

    return config.contours.thresholds.reduce((obj, key, index) => {
        obj[key] = colorValues[index + 1];
        return obj;
    }, {});
}
