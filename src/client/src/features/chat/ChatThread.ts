import type { HubConnection } from "@microsoft/signalr";

type Role = "teacher" | "student";
export type ChatAnchor = { pageId: string; questionId: string | null };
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
  sending: boolean;
  sendError: boolean;
  pending?: Pending;
};

const empty: State = {
  messages: [],
  hasOlder: false,
  online: false,
  loading: false,
  historyError: false,
  sending: false,
  sendError: false,
};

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
      sending: false,
      sendError: false,
    });
    await this.load(false);
    if (epoch === this.epoch && this.view.pending) await this.retry();
  }

  disconnect() {
    this.epoch++;
    this.update({ online: false, loading: false, sending: false });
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
    if (!body || body.length > 500 || !this.view.online || this.view.pending)
      return false;
    const pending = { id: crypto.randomUUID(), body, anchor };
    this.storePending(pending);
    this.update({ pending });
    void this.retry();
    return true;
  }

  async retry() {
    const pending = this.view.pending;
    if (!pending || !this.view.online || this.view.sending) return;
    const epoch = this.epoch;
    this.update({ sending: true, sendError: false });
    try {
      const sent = await this.hub.invoke<ChatMessage>(
        pending.anchor ? "SendAnchoredChat" : "SendChat",
        pending.id,
        pending.body,
        ...(pending.anchor ? [pending.anchor] : []),
      );
      if (epoch === this.epoch) this.merge([sent]);
    } catch {
      if (epoch === this.epoch && this.view.pending)
        this.update({ sendError: true });
    } finally {
      if (epoch === this.epoch) this.update({ sending: false });
    }
  }

  private merge(messages: ChatMessage[]) {
    const byId = new Map(
      this.view.messages.map((message) => [message.id, message]),
    );
    for (const message of messages) byId.set(message.id, message);
    const pending = this.view.pending;
    const message = pending && byId.get(pending.id);
    const committed =
      message &&
      message.role === this.scope?.role &&
      message.body === pending?.body &&
      message.anchor?.pageId === pending.anchor?.pageId &&
      message.anchor?.questionId === pending.anchor?.questionId;
    if (committed) this.storePending();
    this.update({
      messages: [...byId.values()].sort((a, b) => a.ordinal - b.ordinal),
      ...(committed && { pending: undefined, sendError: false }),
    });
  }

  private pendingKey() {
    return `ilw.chat.pending.${this.scope?.workspace}.${this.scope?.role}`;
  }

  private readPending(): Pending | undefined {
    try {
      const stored = sessionStorage.getItem(this.pendingKey());
      if (!stored) return;
      const pending = JSON.parse(stored) as Partial<Pending>;
      if (typeof pending.id === "string" && typeof pending.body === "string") {
        const anchor = pending.anchor;
        return {
          id: pending.id,
          body: pending.body,
          anchor:
            typeof anchor?.pageId === "string" &&
            (anchor.questionId === null ||
              typeof anchor.questionId === "string")
              ? anchor
              : undefined,
        };
      }
    } catch {
      // A storage restriction or corrupt draft should not prevent joining the room.
    }
  }

  private storePending(pending?: Pending) {
    try {
      if (pending)
        sessionStorage.setItem(this.pendingKey(), JSON.stringify(pending));
      else sessionStorage.removeItem(this.pendingKey());
    } catch {
      // Keep an in-memory pending message for the current tab.
    }
  }

  private update(patch: Partial<State>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}
