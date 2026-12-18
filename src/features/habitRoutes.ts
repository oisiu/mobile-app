function habitRouteParam(id: string) {
  const segment = encodeURIComponent(id).replace(/[.()]/g, character => '%' + character.charCodeAt(0).toString(16));
  // The router parses both path and query values before useLocalSearchParams decodes them again.
  return encodeURIComponent(segment);
}

export function revealedBranchQuery(rootId: string) {
  return '?revealHidden=1&revealedRoot=' + habitRouteParam(rootId);
}

export function habitRoutePath(route: 'habit' | 'insight', id: string) {
  return `/${route}/${habitRouteParam(id)}`;
}
