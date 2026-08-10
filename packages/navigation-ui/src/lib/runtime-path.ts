export const routeBase = location.pathname === "/dhang" || location.pathname.startsWith("/dhang/")
  ? "/dhang"
  : "/";

// Both public and admin hosts expose the same-origin API at /api.
// Keeping this independent from the router base prevents mixed deployments.
export const apiBase = "/api/v1";
