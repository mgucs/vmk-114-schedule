import {readStorage, storageKeys, writeStorage} from '../lib/storage.mjs';
export const needsOnboarding = () => !readStorage(storageKeys.onboarded) && !readStorage(storageKeys.group);
export const markOnboarded = () => writeStorage(storageKeys.onboarded,'1');
// The first visit asks one thing, the group, in the same group window (circles) as the group button in the header
// (page.tsx): it opens by itself and closes once a group is picked. Subgroups, style and colours wait in the settings.
