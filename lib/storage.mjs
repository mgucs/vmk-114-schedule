// Stable public keys: browsers and installed copies can temporarily run different app versions.
export const storageKeys = {
  snapshot:'vmk-v2', group:'vmk-group', onboarded:'vmk-onboarded', notices:'vmk-notices-read',
  seenChanges:'vmk-changes-seen', seenSecond:'vmk-changes-seen-2', absences:'vmk-absences-v1', homework:'vmk114-homework-v1',
  theme:'vmk114-theme', style:'vmk114-style', icon:'vmk114-icon', shade:'vmk114-shade', winterView:'vmk114-winter-view',
  winterDefaults:'vmk114-winter-haze-v1',
  glassAuto:'vmk114-glass-auto', oldGlassQuality:'vmk114-glass-quality',
};

export function readStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function writeStorage(key, value) {
  try {
    if (value==null) localStorage.removeItem(key);
    else localStorage.setItem(key,value);
    return true;
  } catch { return false; }
}

const legacySubgroups = 'vmk114-subgroups-v1';
export const subgroupKey = group => `vmk-subgroups-${group}`;

export function readSubgroups(group) {
  // Keep the 114 key as a compatibility mirror for older installed copies.
  const key = subgroupKey(group), stored = readStorage(key);
  if (stored!==null || group!=='114') return stored;
  const legacy = readStorage(legacySubgroups);
  if (legacy!==null) writeStorage(key,legacy);
  return legacy;
}

export function writeSubgroups(group, value) {
  if (!writeStorage(subgroupKey(group),value)) return false;
  if (group==='114') writeStorage(legacySubgroups,value);
  return true;
}

const legacyThemes = new Map([['light','paper'],['dark','night'],['msu-classic','msu']]);
export function readTheme() {
  const theme = readStorage(storageKeys.theme);
  return legacyThemes.get(theme) || theme;
}

// Vite substitutes these literals before the blocking theme and icon scripts run.
export const inlineStorageKeys = html => html.replace(/__STORAGE_(\w+)__/g, (_, name) => {
  if (!Object.hasOwn(storageKeys,name)) throw Error('Unknown storage key '+name);
  return storageKeys[name];
});

export function readNotices() {
  try {
    const value=JSON.parse(readStorage(storageKeys.notices)||'[]');
    return Array.isArray(value)?value.filter(item=>typeof item==='string'):[];
  } catch {return [];}
}
