import type { HubConnection } from "@microsoft/signalr";

type Role = "teacher" | "student";
export type ChatAnchor = {
  pageId: string;
  questionId: string | null;
  documentId?: string | null;
};
type Pending = { id: string; body: string; anchor?: ChatAnchor | null };
export type ChatMessage = Pending & {
  ordinal: number;
  role: Role;
  createdAt: string;
};
type ChatPage = { messages: ChatMessage[]; hasOlder: boolean };
type State = ChatPage & {
  online: boolean;
  loading: boolean;
  historyError: boolean;
  sending?: string;
  sendError: boolean;
  pending: Pending[];
  storageError: boolean;
};

const empty: State = {
  messages: [],
  hasOlder: false,
  online: false,
  loading: false,
  historyError: false,
  sendError: false,
  pending: [],
  storageError: false,
};
export const chatQueueLimit = 10;

export class ChatThread {
  private view = empty;
  private scope?: { workspace: string; role: Role };
  private epoch = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly hub: HubConnection) {
    hub.on("ChatMessage", (workspace: string, message: ChatMessage) => {
      if (this.view.online && this.scope?.workspace === workspace)
        this.merge([message]);
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.view;

  async connect(workspace: string, role: Role) {
    if (!workspace) return;
    if (this.scope?.workspace !== workspace || this.scope?.role !== role) {
      this.scope = { workspace, role };
      this.view = { ...empty, pending: this.readPending() };
    }
    const epoch = ++this.epoch;
    this.update({
      online: true,
      loading: false,
      historyError: false,
      sending: undefined,
      sendError: false,
    });
    await this.load(false);
    if (epoch === this.epoch) await this.retry();
  }

  disconnect() {
    this.epoch++;
    this.update({ online: false, loading: false, sending: undefined });
  }

  reset() {
    this.disconnect();
    this.scope = undefined;
    this.view = empty;
    this.listeners.forEach((listener) => listener());
  }

  async load(older: boolean) {
    if (!this.view.online || this.view.loading) return;
    const epoch = this.epoch;
    const before = older ? this.view.messages[0]?.ordinal : null;
    if (older && !before) return;
    this.update({ loading: true, historyError: false });
    try {
      const history = await this.hub.invoke<ChatPage>("ChatHistory", before);
      if (epoch !== this.epoch) return;
      this.merge(history.messages);
      this.update({ hasOlder: history.hasOlder });
    } catch {
      if (epoch === this.epoch) this.update({ historyError: true });
    } finally {
      if (epoch === this.epoch) this.update({ loading: false });
    }
  }

  send(body: string, anchor?: ChatAnchor) {
    body = body.trim();
    if (
      !body ||
      body.length > 500 ||
      !this.scope ||
      this.view.pending.length >= chatQueueLimit
    )
      return false;
    const pending = [
      ...this.view.pending,
      { id: crypto.randomUUID(), body, anchor },
    ];
    if (!this.storePending(pending)) {
      this.update({ storageError: true });
      return false;
    }
    this.update({ pending, storageError: false });
    if (!this.view.sendError) void this.retry();
    return true;
  }

  async retry() {
    if (!this.view.online || this.view.sending || !this.view.pending.length)
      return;
    const epoch = this.epoch;
    while (
      epoch === this.epoch &&
      this.view.online &&
      this.view.pending.length
    ) {
      const pending = this.view.pending[0];
      this.update({ sending: pending.id, sendError: false });
      try {
        const sent = await this.hub.invoke<ChatMessage>(
          pending.anchor ? "SendAnchoredChat" : "SendChat",
          pending.id,
          pending.body,
          ...(pending.anchor ? [pending.anchor] : []),
        );
        if (epoch !== this.epoch) return;
        this.merge([sent]);
        if (this.view.pending[0]?.id === pending.id)
          throw new Error("Unexpected chat acknowledgement");
      } catch {
        if (epoch === this.epoch && this.view.pending[0]?.id === pending.id) {
          this.update({ sendError: true, sending: undefined });
          return;
        }
      }
    }
    if (epoch === this.epoch) this.update({ sending: undefined });
  }

  private merge(messages: ChatMessage[]) {
    const byId = new Map(
      this.view.messages.map((message) => [message.id, message]),
    );
    for (const message of messages) byId.set(message.id, message);
    const pending = this.view.pending.filter((item) => {
      const message = byId.get(item.id);
      return !(
        message &&
        message.role === this.scope?.role &&
        message.body === item.body &&
        message.anchor?.pageId === item.anchor?.pageId &&
        message.anchor?.questionId === item.anchor?.questionId &&
        (!item.anchor?.documentId ||
          message.anchor?.documentId === item.anchor.documentId)
      );
    });
    const changed = pending.length !== this.view.pending.length;
    if (changed) this.storePending(pending);
    this.update({
      messages: [...byId.values()].sort((a, b) => a.ordinal - b.ordinal),
      ...(changed && { pending, sendError: false }),
    });
  }

  private pendingKey() {
    return `ilw.chat.pending.${this.scope?.workspace}.${this.scope?.role}`;
  }

  private readPending(): Pending[] {
    try {
      const stored = sessionStorage.getItem(this.pendingKey());
      if (!stored) return [];
      const saved: unknown = JSON.parse(stored);
      const records = (
        Array.isArray(saved) ? saved : [saved]
      ) as Partial<Pending>[];
      return records.slice(0, chatQueueLimit).flatMap((pending) => {
        if (typeof pending?.id !== "string" || typeof pending.body !== "string")
          return [];
        const anchor = pending.anchor;
        return [
          {
            id: pending.id,
            body: pending.body,
            anchor:
              typeof anchor?.pageId === "string" &&
              (anchor.questionId === null ||
                typeof anchor.questionId === "string")
                ? {
                    pageId: anchor.pageId,
                    questionId: anchor.questionId,
                    documentId:
                      typeof anchor.documentId === "string"
                        ? anchor.documentId
                        : undefined,
                  }
                : undefined,
          },
        ];
      });
    } catch {
      // A storage restriction or corrupt draft should not prevent joining the room.
    }
    return [];
  }

  private storePending(pending: Pending[]) {
    try {
      if (pending.length)
        sessionStorage.setItem(this.pendingKey(), JSON.stringify(pending));
      else sessionStorage.removeItem(this.pendingKey());
      return true;
    } catch {
      return false;
    }
  }

  private update(patch: Partial<State>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}
