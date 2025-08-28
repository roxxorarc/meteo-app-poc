import { defaultCfg } from './config-default.js';

/**
 * Load a Json configuration file from the given URL
 * @param {*} url the json configuration
 * @returns the json
 */
export async function getConfig(url) {
    try {
        const res = await fetch(url);
        if (!res.ok) {
            console.warn(`Config file '${url}' not found. Using default config`);
            return defaultCfg;
        }
        return await res.json();
    } catch (err) {
        console.error(`Error loading config '${url}'`, err);
        return defaultCfg;
    }
}