export type Draft = {
  key: string;
  name: string;
  size: number;
  lastCheckpoint?: number;
};

export type DraftAction =
  | { kind: "open"; key: string }
  | { kind: "append"; data: Blob }
  | { kind: "close" }
  | {
      kind: "find";
      scope?: string;
      pending?: boolean;
      oldest?: boolean;
      exclude?: string[];
    };

export const draftDirectory = "ilw-recording-drafts";
export const maxQueuedBytes = 16 * 1024 * 1024;
