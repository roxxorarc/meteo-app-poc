/**
 * Verify that the given object has the required properties (keys) Inherited properties are checked as well.
 * @param {*} obj the object that needs to be queried
 * @param {*} requiredKeys a list of property names
 * @returns true when all keys in list 'requiredKeys' are present in the object, otherwise false
 */
export function hasRequiredKeys(obj, requiredKeys) {
    if (obj === null || !(obj instanceof Object) || !Array.isArray(requiredKeys)) return false;

    return requiredKeys.every(key => key in obj);
}
