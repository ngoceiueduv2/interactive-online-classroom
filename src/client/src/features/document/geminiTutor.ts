import type { TutorPrompt, TutorReply } from "./tutorTypes";

const storageKey = "ilw.tutor.gemini";
const modelKey = "ilw.tutor.gemini.model";
const catalogKey = "ilw.tutor.gemini.catalog";
const endpoint = "https://generativelanguage.googleapis.com/v1beta/models";
const responseFields = ["replyVi", "exampleEn", "nextStepVi", "takeaway"];
const keyListeners = new Set<() => void>();
const modelId = /^gemini-[a-z0-9.-]{1,63}$/;
const cooldowns = new Map<string, number>();

export function subscribeTutorKey(listener: () => void) {
  keyListeners.add(listener);
  const sync = (event: StorageEvent) => {
    if (
      event.key === storageKey ||
      event.key === modelKey ||
      event.key === catalogKey ||
      event.key === null
    ) {
      cooldowns.clear();
      listener();
    }
  };
  window.addEventListener("storage", sync);
  return () => {
    keyListeners.delete(listener);
    window.removeEventListener("storage", sync);
  };
}

export function loadTutorKey() {
  try {
    return localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

export function storeTutorKey(
  key: string,
  catalog?: { id: string; name: string }[],
) {
  cooldowns.clear();
  if (catalog) localStorage.setItem(catalogKey, JSON.stringify(catalog));
  else if (key !== loadTutorKey()) localStorage.removeItem(catalogKey);
  if (key) localStorage.setItem(storageKey, key);
  else {
    localStorage.removeItem(storageKey);
    localStorage.removeItem(modelKey);
    localStorage.removeItem(catalogKey);
  }
  keyListeners.forEach((listener) => listener());
}

export function loadTutorCatalog() {
  try {
    const stored = JSON.parse(
      localStorage.getItem(catalogKey) ?? "null",
    ) as unknown;
    return Array.isArray(stored)
      ? stored.filter(
          (value): value is { id: string; name: string } =>
            value &&
            typeof value.id === "string" &&
            modelId.test(value.id) &&
            typeof value.name === "string",
        )
      : undefined;
  } catch {
    return undefined;
  }
}

export function loadTutorModel() {
  try {
    return localStorage.getItem(modelKey) ?? "";
  } catch {
    return "";
  }
}

export function storeTutorModel(model: string) {
  if (model) localStorage.setItem(modelKey, model);
  else localStorage.removeItem(modelKey);
  keyListeners.forEach((listener) => listener());
}

export async function listTutorModels(
  allowed: string[],
  key: string,
  signal: AbortSignal,
) {
  const found = new Map<string, string>();
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  let pageToken = "";
  do {
    const query = new URLSearchParams({ pageSize: "1000" });
    if (pageToken) query.set("pageToken", pageToken);
    const response = await fetch(endpoint + "?" + query, {
      headers: { "x-goog-api-key": key },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: timeout,
    });
    if ([400, 401, 403].includes(response.status))
      throw new Error("invalid-key");
    if (!response.ok) throw new Error("model-catalog-unavailable");
    const page = (await response.json()) as {
      models?: {
        name: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      }[];
      nextPageToken?: string;
    };
    for (const item of page.models ?? []) {
      const id = item.name?.replace(/^models\//, "");
      if (
        id &&
        modelId.test(id) &&
        allowed.includes(id) &&
        item.supportedGenerationMethods?.includes("generateContent")
      ) {
        found.set(id, item.displayName || id);
      }
    }
    if (page.nextPageToken === pageToken) break;
    pageToken = page.nextPageToken ?? "";
  } while (pageToken && found.size < allowed.length);
  return allowed.flatMap((id) =>
    found.has(id) ? [{ id, name: found.get(id)! }] : [],
  );
}

function isReply(value: unknown): value is TutorReply {
  if (typeof value !== "object" || value === null) return false;
  const reply = value as Record<string, unknown>;
  const text = (key: string, min: number, max: number) =>
    typeof reply[key] === "string" &&
    reply[key].length >= min &&
    reply[key].length <= max;
  return (
    text("replyVi", 1, 1200) &&
    text("nextStepVi", 1, 350) &&
    text("exampleEn", 0, 300) &&
    text("takeaway", 0, 480)
  );
}

export async function askGemini(
  models: string[],
  key: string,
  prompt: TutorPrompt,
  signal: AbortSignal,
) {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(18_000)]);
  const selected = loadTutorModel();
  const catalog = loadTutorCatalog();
  const usable = catalog
    ? models.filter((model) =>
        catalog.some((available) => available.id === model),
      )
    : models;
  const order = selected && usable.includes(selected) ? [selected] : usable;
  for (const model of order) {
    if (!modelId.test(model) || (cooldowns.get(model) ?? 0) > Date.now())
      continue;
    const response = await fetch(endpoint + "/" + model + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt.instruction }] },
        contents: [{ parts: [{ text: prompt.context }] }],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 600,
          responseSchema: {
            type: "OBJECT",
            properties: Object.fromEntries(
              responseFields.map((field) => [field, { type: "STRING" }]),
            ),
            required: responseFields,
          },
        },
      }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: timeout,
    });
    if ([403, 404, 429, 503].includes(response.status)) {
      cooldowns.set(model, Date.now() + 60_000);
      continue;
    }
    if (!response.ok) throw new Error("Tutor request rejected");
    const body = (await response.json()) as {
      candidates?: {
        content?: { parts?: { text?: string; thought?: boolean }[] };
      }[];
    };
    const part = body.candidates?.[0]?.content?.parts?.find(
      (item) => item.text && !item.thought,
    );
    const reply: unknown = part?.text ? JSON.parse(part.text) : null;
    if (!isReply(reply)) throw new Error("Invalid Tutor response");
    return { reply, model };
  }
  throw new Error("Tutor unavailable");
}
