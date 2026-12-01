import { createSocket, type RemoteInfo, type Socket } from "node:dgram";
import { networkInterfaces } from "node:os";

export async function delayLocalTurn(address: string) {
  const upstreamUrl = new URL(address.replace(/^turn:/, "udp://"));
  const host = upstreamUrl.hostname;
  const upstreamPort = Number(upstreamUrl.port);
  const local = Object.values(networkInterfaces())
    .flat()
    .some((adapter) => adapter?.family === "IPv4" && adapter.address === host);
  if (
    !local ||
    !upstreamPort ||
    upstreamUrl.searchParams.get("transport") !== "udp"
  )
    throw new Error(
      "The delay fixture requires a TURN UDP listener on the test runner.",
    );

  const listener = createSocket("udp4");
  const connections = new Map<string, Socket>();
  const pending = new Set<NodeJS.Timeout>();
  let delay = 0;
  let failed = false;

  function forward(action: () => void) {
    if (!delay) {
      action();
      return;
    }
    const timer = setTimeout(() => {
      pending.delete(timer);
      action();
    }, delay);
    pending.add(timer);
  }

  function upstreamFor(client: RemoteInfo) {
    const key = `${client.address}:${client.port}`;
    const existing = connections.get(key);
    if (existing) return existing;
    const connection = createSocket("udp4");
    connections.set(key, connection);
    connection.on("error", () => {
      failed = true;
    });
    connection.on("message", (bytes, remote) => {
      if (remote.address === host && remote.port === upstreamPort)
        forward(() => listener.send(bytes, client.port, client.address));
    });
    return connection;
  }

  listener.on("message", (bytes, client) => {
    if (client.address !== host) return;
    const upstream = upstreamFor(client);
    forward(() => upstream.send(bytes, upstreamPort, host));
  });
  await new Promise<void>((resolve, reject) => {
    listener.once("error", reject);
    listener.bind(0, host, () => {
      listener.off("error", reject);
      listener.on("error", () => {
        failed = true;
      });
      resolve();
    });
  });

  return {
    port: listener.address().port,
    setDelay(milliseconds: number) {
      delay = milliseconds;
    },
    hasError: () => failed,
    close() {
      for (const timer of pending) clearTimeout(timer);
      for (const connection of connections.values()) connection.close();
      listener.close();
    },
  };
}
