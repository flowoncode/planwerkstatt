import { useEffect, useState } from 'preact/hooks';

/** Winziger Hash-Router: "#/kunden/abc" → ["kunden", "abc"]. */
function parse(): string[] {
  return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

export function useRoute(): string[] {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const onChange = () => setRoute(parse());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(path: string): void {
  location.hash = path;
}

export const docPath = (id: string): string => `/beleg/${id}`;
