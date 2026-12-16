// v0.92: locality helpers for fail-closed network mode. Requests from the
// server machine itself may use the zero-account legacy mode and bootstrap the
// first account; remote LAN clients may not.

export function isLoopbackAddress(address: string | undefined | null): boolean {
  if (!address) return false;
  const value = address.trim().toLowerCase();
  if (!value) return false;
  if (value === '::1' || value === 'localhost') return true;
  if (value.startsWith('::ffff:')) return isLoopbackAddress(value.slice(7));
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value);
}

export function isLoopbackHost(host: string | undefined | null): boolean {
  if (!host) return false;
  const value = host.trim().toLowerCase();
  if (value === 'localhost') return true;
  return isLoopbackAddress(value);
}

/**
 * True only for requests coming from the server machine. Uses `req.ip`
 * (which already respects trustProxy) when available, otherwise the raw
 * socket address (WebSocket upgrades).
 */
export function isLocalRequest(req: {
  ip?: string;
  socket?: { remoteAddress?: string };
}): boolean {
  if (typeof req.ip === 'string' && req.ip.length > 0) {
    return isLoopbackAddress(req.ip);
  }
  return isLoopbackAddress(req.socket?.remoteAddress);
}
