// Preloaded into every tool test (node --import): any TCP/UDP connection or DNS
// lookup throws, so a tool that reaches the network fails its tests. Local Unix
// sockets and pipes still work. Children inherit it through NODE_OPTIONS.
import dgram from 'node:dgram';
import dns from 'node:dns';
import net from 'node:net';

const blocked = (what) => {
  throw new Error(`Network access is blocked in toolkit tests (${what}).`);
};
const isLocalPath = (args) => {
  const [a] = args;
  if (Array.isArray(a)) return isLocalPath(a);
  if (typeof a === 'string') return !/^\d+$/.test(a);
  return Boolean(a && typeof a === 'object' && 'path' in a && a.path);
};

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  if (!isLocalPath(args)) blocked('socket connect');
  return connect.apply(this, args);
};
dgram.Socket.prototype.send = () => blocked('udp send');
for (const k of ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny']) {
  dns[k] = () => blocked(`dns.${k}`);
  if (dns.promises[k]) dns.promises[k] = async () => blocked(`dns.${k}`);
}
globalThis.fetch = async () => blocked('fetch');
