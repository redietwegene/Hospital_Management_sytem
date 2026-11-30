// Pure helpers for the location tree (no database access), so they are easy to test.

export interface TreeLocation {
  id: string;
  parentId: string | null;
  isLoginLocation: boolean;
  isActive: boolean;
}

// True when `candidateId` is `ancestorId` itself or somewhere below it.
export const isSelfOrDescendant = <T extends TreeLocation>(all: T[], ancestorId: string, candidateId: string) => {
  const byId = new Map(all.map((l) => [l.id, l]));
  let current: T | undefined = byId.get(candidateId);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    if (current.id === ancestorId) return true;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
};

// Login locations a user may choose: each assigned location plus every location below it,
// keeping only active login locations whose ancestors are all active.
export const expandLoginLocations = <T extends TreeLocation>(all: T[], assignedIds: Iterable<string>, allLocations = false) => {
  const byId = new Map(all.map((l) => [l.id, l]));
  const children = new Map<string, T[]>();
  for (const location of all) {
    if (!location.parentId) continue;
    const list = children.get(location.parentId) ?? [];
    list.push(location);
    children.set(location.parentId, list);
  }

  const activePath = (location: T) => {
    let current: T | undefined = location;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      if (!current.isActive) return false;
      seen.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return true;
  };

  const result = new Map<string, T>();
  const visit = (location: T) => {
    if (result.has(location.id) || !location.isActive) return;
    if (location.isLoginLocation && activePath(location)) result.set(location.id, location);
    for (const child of children.get(location.id) ?? []) visit(child);
  };

  if (allLocations) {
    for (const location of all) if (location.isLoginLocation && activePath(location)) result.set(location.id, location);
  } else {
    for (const id of assignedIds) {
      const location = byId.get(id);
      if (location) visit(location);
    }
  }
  return [...result.values()];
};
