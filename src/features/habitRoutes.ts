export function habitRoutePath(route: 'habit' | 'insight', id: string) {
  const segment = encodeURIComponent(id).replace(/[.()]/g, character => '%' + character.charCodeAt(0).toString(16));
  // Expo Router decodes path parameters while matching and again in useLocalSearchParams.
  return `/${route}/${encodeURIComponent(segment)}`;
}
