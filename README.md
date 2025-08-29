# Prerequisites

Having Android Studio installed is required to run the app on Android devices.


## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Create local.properties

   ```
   echo "sdk.dir=/Users/your-username/Library/Android/sdk" > android/local.properties
   ```

3. Start the app

   ```bash
   npx expo start
   ```

4. Run the pbf -> geojson script

   ```bash
   node scripts/convert-pbf-to-json.js
   ```

At this point, the app should be able to start and load the initial data. However, this set of data (directly converted from pbf) is not optimized for performance.

5. Run the optimization script

   ```bash
   node scripts/shorten-geojson.js (use --ratio <value> to specify the simplification level default=0.1)
   ```

**From now on, you can either work with the shortened data or decide to use the optimized one (less data but faster)**

6. Run the bundling script

   ```bash
   node scripts/generate-data-index.js (use --dir <directory> to specify the data directory you want to use)
   ```

7. Restart the app

   ```bash
   npx expo start
   ```

   You should be able to see the MapLibre map with the radar data loaded.

8. WebView

   To work with the WebView, you first have to serve it (if not already done).

   ```bash
   cd webview
   npx http-server -p 8082 -a 0.0.0.0 -c-1
   ```

   Now open ``utils/data.ts`` and update the WebView URL to point to your local server

   
   If your webview is hosted on internet, use the public URL

   ```typescript
   const WEBVIEW_URL = 'http://192.168.1.242:8082';
   ```



## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [MapShaper](https://mapshaper.org/) Tool to visualize and edit GeoJSON data to easily see differences between versions

- [Expo documentation](https://docs.expo.dev/) - learn about Expo features and API.
