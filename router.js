function parseHash(hash = window.location.hash) {
  const match = hash.match(/^#\/map\/([^/]+)\/?$/);
  if (match) {
    try {
      return { name: "map", id: decodeURIComponent(match[1]) };
    } catch {
      return { name: "not-found" };
    }
  }
  if (hash === "" || hash === "#" || hash === "#/") {
    return { name: "dashboard" };
  }
  return { name: "not-found" };
}

export function getRoute() {
  return parseHash();
}

export function navigate(path = "/") {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  window.location.hash = normalizedPath;
}

export function subscribeToRoute(callback) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}