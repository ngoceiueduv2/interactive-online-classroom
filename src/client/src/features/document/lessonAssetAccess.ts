export type LessonAccessGrant = {
  assetTicket: string;
  assetKey: string;
};

export type LessonJsonResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

const MAGIC = [0x49, 0x4c, 0x57, 0x31] as const; // "ILW1"
const MAX_CACHED_JSON = 64;

let currentTicket: string | null = null;
let currentKeyB64: string | null = null;
let cryptoKeyPromise: Promise<CryptoKey> | null = null;
let refreshHandler: (() => Promise<LessonAccessGrant | null>) | null = null;
let refreshInFlight: Promise<boolean> | null = null;
const decodedJsonCache = new Map<string, string>();

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padding =
    normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function getCryptoKey(): Promise<CryptoKey> {
  if (!currentKeyB64)
    return Promise.reject(new Error("Missing lesson decryption key"));
  if (!cryptoKeyPromise) {
    const rawKey = decodeBase64Url(currentKeyB64);
    cryptoKeyPromise = crypto.subtle.importKey(
      "raw",
      rawKey,
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );
  }
  return cryptoKeyPromise;
}

function rememberDecodedJson(cacheKey: string, text: string) {
  decodedJsonCache.delete(cacheKey);
  if (decodedJsonCache.size >= MAX_CACHED_JSON) {
    const oldest = decodedJsonCache.keys().next().value;
    if (oldest !== undefined) decodedJsonCache.delete(oldest);
  }
  decodedJsonCache.set(cacheKey, text);
}

export function setLessonAssetAccess(
  ticket: string | null,
  key: string | null,
  onRefresh?: () => Promise<LessonAccessGrant | null>,
) {
  currentTicket = ticket && ticket.trim() ? ticket.trim() : null;
  const normalizedKey = key && key.trim() ? key.trim() : null;
  if (normalizedKey !== currentKeyB64) {
    currentKeyB64 = normalizedKey;
    cryptoKeyPromise = null;
  }
  refreshHandler = onRefresh ?? null;
}

export function clearLessonAssetAccess() {
  currentTicket = null;
  currentKeyB64 = null;
  cryptoKeyPromise = null;
  refreshHandler = null;
  refreshInFlight = null;
  decodedJsonCache.clear();
}

async function tryRefreshAccess(): Promise<boolean> {
  if (!refreshHandler) return false;
  if (!refreshInFlight) {
    const handler = refreshHandler;
    refreshInFlight = (async () => {
      try {
        const next = await handler();
        if (!next?.assetTicket || !next.assetKey) return false;
        setLessonAssetAccess(next.assetTicket, next.assetKey, handler);
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

function buildRequestInit(init?: RequestInit): RequestInit {
  const headers = new Headers(init?.headers);
  if (currentTicket) headers.set("X-Lesson-Ticket", currentTicket);
  return { ...init, headers };
}

async function decryptEnvelope(
  buffer: ArrayBuffer,
  pathname: string,
  keyPromise: Promise<CryptoKey>,
): Promise<string> {
  if (buffer.byteLength < 32) throw new Error("Invalid protected lesson asset");
  const header = new Uint8Array(buffer, 0, 4);
  if (
    header[0] !== MAGIC[0] ||
    header[1] !== MAGIC[1] ||
    header[2] !== MAGIC[2] ||
    header[3] !== MAGIC[3]
  )
    throw new Error("Unsupported protected lesson format");

  const nonce = new Uint8Array(buffer, 4, 12);
  const cipherAndTag = new Uint8Array(buffer, 16);
  const relativePath = pathname.replace(/^\/lessons\//, "");
  const aad = new TextEncoder().encode(relativePath);
  const key = await keyPromise;
  const deflated = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad },
    key,
    cipherAndTag,
  );
  const stream = new Blob([deflated])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

export async function fetchLessonJsonResponse(
  input: string | URL,
  init?: RequestInit,
): Promise<LessonJsonResponse> {
  if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const url =
    input instanceof URL ? input : new URL(input, window.location.origin);
  const cacheKey = url.pathname;
  const cached = decodedJsonCache.get(cacheKey);
  if (cached !== undefined) {
    decodedJsonCache.delete(cacheKey);
    decodedJsonCache.set(cacheKey, cached);
    return {
      ok: true,
      status: 200,
      json: () => Promise.resolve(JSON.parse(cached) as unknown),
    };
  }

  let keyPromiseForReply = currentKeyB64 ? getCryptoKey() : null;
  let reply = await fetch(url, buildRequestInit(init));
  if (
    (reply.status === 401 || reply.status === 403) &&
    !init?.signal?.aborted &&
    (await tryRefreshAccess())
  ) {
    keyPromiseForReply = currentKeyB64 ? getCryptoKey() : null;
    reply = await fetch(url, buildRequestInit(init));
  }

  if (!reply.ok) {
    return {
      ok: false,
      status: reply.status,
      json: () => reply.json() as Promise<unknown>,
    };
  }

  const contentType = reply.headers.get("content-type") ?? "";
  return {
    ok: true,
    status: reply.status,
    json: async () => {
      const text = contentType.includes("application/octet-stream")
        ? await decryptEnvelope(
            await reply.arrayBuffer(),
            url.pathname,
            keyPromiseForReply ?? getCryptoKey(),
          )
        : await reply.text();
      const parsed = JSON.parse(text) as unknown;
      rememberDecodedJson(cacheKey, text);
      return parsed;
    },
  };
}
