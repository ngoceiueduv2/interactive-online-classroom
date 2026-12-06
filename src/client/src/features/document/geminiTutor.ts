import type { TutorPrompt, TutorReply } from "./tutorTypes";

const storageKey = "ilw.tutor.gemini";
const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/";
const responseFields = ["replyVi", "exampleEn", "nextStepVi", "takeaway"];
const keyListeners = new Set<() => void>();

export function subscribeTutorKey(listener: () => void) {
  keyListeners.add(listener);
  const sync = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) listener();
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

export function storeTutorKey(key: string) {
  if (key) localStorage.setItem(storageKey, key);
  else localStorage.removeItem(storageKey);
  keyListeners.forEach((listener) => listener());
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
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  for (const model of models) {
    if (!/^gemini-[a-z0-9.-]{1,63}$/.test(model)) continue;
    const response = await fetch(endpoint + model + ":generateContent", {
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
    if ([429, 503, 404].includes(response.status)) continue;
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
    return reply;
  }
  throw new Error("Tutor unavailable");
}
