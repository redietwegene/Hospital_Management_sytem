import type { Location } from "../../types/api";

export interface LocationNode extends Location {
  depth: number;
  children: LocationNode[];
}

// Builds the tree from a flat list; locations whose parent is missing become roots.
export const buildLocationTree = (locations: Location[]): LocationNode[] => {
  const nodes = new Map<string, LocationNode>(locations.map((l) => [l.id, { ...l, depth: 0, children: [] }]));
  const roots: LocationNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: LocationNode[], depth: number) => {
    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const node of list) {
      node.depth = depth;
      sort(node.children, depth + 1);
    }
  };
  sort(roots, 0);
  return roots;
};

// Depth-first list of nodes, for rendering the tree as rows.
export const flattenTree = (roots: LocationNode[]): LocationNode[] =>
  roots.flatMap((node) => [node, ...flattenTree(node.children)]);

export const descendantIds = (node: LocationNode): string[] =>
  node.children.flatMap((child) => [child.id, ...descendantIds(child)]);

// Sign-in locations covered by a selection: each selected location and everything below it
// (the same rule the server applies).
export const coveredLoginLocations = (locations: Location[], selectedIds: Iterable<string>): Location[] => {
  const children = new Map<string, Location[]>();
  for (const l of locations) {
    if (l.parentId) children.set(l.parentId, [...(children.get(l.parentId) ?? []), l]);
  }
  const byId = new Map(locations.map((l) => [l.id, l]));
  const result = new Map<string, Location>();
  const visit = (l: Location) => {
    if (!l.isActive || result.has(l.id)) return;
    if (l.isLoginLocation) result.set(l.id, l);
    for (const child of children.get(l.id) ?? []) visit(child);
  };
  for (const id of selectedIds) {
    const l = byId.get(id);
    if (l) visit(l);
  }
  return [...result.values()].sort((a, b) => a.name.localeCompare(b.name));
};
