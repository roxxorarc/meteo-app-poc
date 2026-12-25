/**
 * Verify that the given object has the required properties (keys) Inherited properties are checked as well.
 */
export function hasRequiredKeys(obj, requiredKeys) {
    if (obj === null || !(obj instanceof Object) || !Array.isArray(requiredKeys)) return false;

    return requiredKeys.every(key => key in obj);
}
