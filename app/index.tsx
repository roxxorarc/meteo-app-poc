import { Camera, FillLayer, MapView, ShapeSource } from "@maplibre/maplibre-react-native";
import Slider from '@react-native-community/slider';
import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { styles, WEBVIEW_URL } from "../utils/data";
import { bundledGeojsonFileNames, bundledGeojsonFiles } from "../utils/data-bundled";
export default function Index() {
  const [activeTab, setActiveTab] = useState<'maplibre' | 'webview'>('maplibre');
  const [geojson, setGeojson] = useState<any | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    async function loadGeojsonForIndex(idx: number) {
      try {
        const file = bundledGeojsonFileNames[idx];
        if (!file) return;
        if (bundledGeojsonFileNames && bundledGeojsonFileNames.length) {

          const idxInBundle = bundledGeojsonFileNames.indexOf(file);
          if (idxInBundle >= 0) {
            const j = bundledGeojsonFiles[idxInBundle];
            if (mounted) setGeojson(j);
            return;
          }
        }
      } catch (err) {
        console.warn('Failed to load geojson for MapLibre:', err);
        if (mounted) setGeojson(null);
      }
    }
    loadGeojsonForIndex(currentIndex);
    return () => { mounted = false; };
  }, [currentIndex]);



  const renderContent = () => {
    switch (activeTab) {
      case 'maplibre':
        return (
          <View style={{ flex: 1 }}>
            <MapView style={{ flex: 1 }} mapStyle={"https://raw.githubusercontent.com/go2garret/maps/main/src/assets/json/arcgis_hybrid.json"}>
              <Camera
                centerCoordinate={[4.3517, 50.8503]}
                zoomLevel={6}
                pitch={30}
              />
              {geojson && (
                <ShapeSource id="radar" shape={geojson}>
                  <FillLayer id="radar-fill" style={{ fillColor: '#1f78b4', fillOpacity: 0.5 }} />
                </ShapeSource>
              )}
            </MapView>
            <View style={{ padding: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <TouchableOpacity onPress={() => setCurrentIndex(i => Math.max(0, i - 1))} style={{ padding: 8, backgroundColor: '#eee', borderRadius: 6 }}>
                  <Text>Prev</Text>
                </TouchableOpacity>

                <Text>{bundledGeojsonFileNames[currentIndex] || '—'}</Text>

                <TouchableOpacity onPress={() => setCurrentIndex(i => Math.min(bundledGeojsonFileNames.length - 1, i + 1))} style={{ padding: 8, backgroundColor: '#eee', borderRadius: 6 }}>
                  <Text>Next</Text>
                </TouchableOpacity>
              </View>

              <View style={{ paddingVertical: 8 }}>
                <Slider
                  minimumValue={0}
                  maximumValue={Math.max(0, bundledGeojsonFileNames.length - 1)}
                  value={currentIndex}
                  step={1}
                  onValueChange={(v) => setCurrentIndex(Math.round(v))}
                  minimumTrackTintColor="#007AFF"
                  maximumTrackTintColor="#ccc"
                />
              </View>
            </View>
          </View>
        );
      case 'webview':
        return (<WebView
          source={{
            uri: WEBVIEW_URL
          }}
          style={{ flex: 1 }}
          domStorageEnabled={true}
          scalesPageToFit={true}
          mixedContentMode="compatibility"
          cacheEnabled={true}
        />)
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'maplibre' && styles.activeTab]}
          onPress={() => setActiveTab('maplibre')}
        >
          <Text style={[styles.tabText, activeTab === 'maplibre' && styles.activeTabText]}>
            MapLibre
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === 'webview' && styles.activeTab]}
          onPress={() => setActiveTab('webview')}
        >
          <Text style={[styles.tabText, activeTab === 'webview' && styles.activeTabText]}>
            WebView
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        {renderContent()}
      </View>
    </SafeAreaView >
  );
}
