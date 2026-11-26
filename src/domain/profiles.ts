export interface ProfileInfo {
  id: string;
  name: string;
}

export interface TrashedProfileInfo extends ProfileInfo {
  deletedAt: string;
}

export interface ProfileCatalog {
  version: 1;
  activeId: string;
  profiles: ProfileInfo[];
  trashed: TrashedProfileInfo[];
}

export interface ProfileCatalogResult {
  catalog: ProfileCatalog;
  valid: boolean;
}

export function createEmptyCatalog(
  id = 'standard',
  name = 'Standard',
): ProfileCatalog {
  return {
    version: 1,
    activeId: id,
    profiles: [{ id, name }],
    trashed: [],
  };
}

function isProfile(value: unknown): value is ProfileInfo {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Record<string, unknown>;
  return typeof profile.id === 'string' && profile.id.length > 0 && typeof profile.name === 'string';
}

function isTrashedProfile(value: unknown): value is TrashedProfileInfo {
  if (!isProfile(value)) return false;
  const profile = value as unknown as Record<string, unknown>;
  return typeof profile.deletedAt === 'string';
}

export function parseProfileCatalog(raw: string | null): ProfileCatalogResult {
  let value: unknown;
  try {
    value = JSON.parse(raw ?? '');
  } catch {
    return { catalog: createEmptyCatalog(), valid: false };
  }

  if (!value || typeof value !== 'object') {
    return { catalog: createEmptyCatalog(), valid: false };
  }

  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1 || !Array.isArray(candidate.profiles)) {
    return { catalog: createEmptyCatalog(), valid: false };
  }

  const profiles = candidate.profiles.filter(isProfile).map((profile) => ({ ...profile }));
  if (profiles.length === 0) {
    return { catalog: createEmptyCatalog(), valid: false };
  }

  const trashed = Array.isArray(candidate.trashed)
    ? candidate.trashed.filter(isTrashedProfile).map((profile) => ({ ...profile }))
    : [];
  const activeId =
    typeof candidate.activeId === 'string' && profiles.some((profile) => profile.id === candidate.activeId)
      ? candidate.activeId
      : profiles[0].id;

  return { catalog: { version: 1, activeId, profiles, trashed }, valid: true };
}

export function activeProfile(catalog: ProfileCatalog): ProfileInfo | null {
  return catalog.profiles.find((profile) => profile.id === catalog.activeId) ?? null;
}

export function addProfile(
  catalog: ProfileCatalog,
  rawName: string,
  id: string,
): ProfileCatalog | null {
  const name = rawName.trim().replace(/\s+/g, ' ');
  if (
    !name ||
    !id ||
    catalog.profiles.some((profile) => profile.id === id) ||
    catalog.profiles.some(
      (profile) => profile.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
  ) {
    return null;
  }

  return {
    ...catalog,
    profiles: [...catalog.profiles, { id, name }],
    activeId: id,
  };
}

export function selectProfile(catalog: ProfileCatalog, id: string): ProfileCatalog | null {
  if (!catalog.profiles.some((profile) => profile.id === id)) {
    return null;
  }
  return { ...catalog, activeId: id };
}

export function trashActiveProfile(
  catalog: ProfileCatalog,
  replacement: ProfileInfo,
  deletedAt: string,
): ProfileCatalog {
  const active = activeProfile(catalog);
  if (!active) {
    return { ...catalog, profiles: [replacement], activeId: replacement.id };
  }

  const remaining = catalog.profiles.filter((profile) => profile.id !== catalog.activeId);
  const profiles = remaining.length > 0 ? remaining : [replacement];

  return {
    ...catalog,
    profiles,
    activeId: profiles[0].id,
    trashed: [{ ...active, deletedAt }, ...catalog.trashed],
  };
}
