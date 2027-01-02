const hosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

function loopback(raw, protocols, label) {
  const url = URL.parse(raw);
  if (!url || !protocols.includes(url.protocol) || !hosts.has(url.hostname) || url.search || url.hash) {
    throw new Error(`Expected an explicit loopback ${label} URL without parameters`);
  }
  return url;
}

export function localTargets(db, api) {
  const database = loopback(db, ["postgresql:", "postgres:"], "database");
  const endpoint = loopback(api, ["http:", "https:"], "API");
  if (endpoint.username || endpoint.password) throw new Error("Unexpected API credentials in URL");
  return { database, endpoint };
}
