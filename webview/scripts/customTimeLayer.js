// Define a custom (geoJson) layer class. This is necessary to provide the 
// necessary geoJson feature times for Leaflet.TimeDimension
L.TimeDimension.Layer.CustomGeoJson = L.TimeDimension.Layer.GeoJson.extend({
    _getFeatureTimes: function (feature) {
        if (!feature.properties) return [];

        // Flexibele tijdsextractie zoals bij CDrift
        if (feature.properties.coordTimes) return feature.properties.coordTimes;
        if (feature.properties.times) return feature.properties.times;
        if (feature.properties.linestringTimestamps) return feature.properties.linestringTimestamps;

        if (feature.properties.time) {
            // Leaflet.TimeDimension expects an array of feature times in milliseconds
            // (even if there is only one timestamp in the feature)
            // (Without this, our animations won't work!)
            return [Date.parse(feature.properties.time)];
        }

        return [];
    },

    _getFeatureBetweenDates: function (feature, minTime, maxTime) {
        const featureTimes = this._getFeatureTimes(feature);
        if (featureTimes.length === 0) return null;

        const ft = featureTimes[0]; // the first (and only) feature timestamp
        return (ft >= minTime && ft <= maxTime) ? feature : null;
    }
});
// Also provide a factory-function to create the custom layer
L.timeDimension.layer.customGeoJson = function (layer, options) {
    return new L.TimeDimension.Layer.CustomGeoJson(layer, options);
};
