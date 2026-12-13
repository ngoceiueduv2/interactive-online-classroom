import type { HubConnection } from "@microsoft/signalr";
import {
  latestDraft,
  objectKey,
  type Change,
  type Draft,
  type LearningObject,
  type LearningSnapshot,
  type LessonAssessment,
  type Result,
  type Role,
} from "./learningTypes";
import { draftsFor, writeDrafts } from "./outbox";
import type { StudyMethods } from "./tutorTypes";

type Attachment = {
  workspaceId: string;
  sessionId: string;
  role: Role;
  scope: string;
  documentId?: string;
};
type PageView = {
  page?: string;
  revision: number;
  ready: boolean;
  error: boolean;
  storageError: boolean;
  /** The device outbox has reached its limit; edits wait in memory. */
  queueFull: boolean;
  /** Edits that are only in memory because the device outbox refused them. */
  unsaved: number;
  unsavedChanges: Unsaved[];
  online: boolean;
  objects: LearningObject[];
  drafts: Draft[];
};
const empty: PageView = {
  revision: 0,
  ready: false,
  error: false,
  storageError: false,
  queueFull: false,
  unsaved: 0,
  unsavedChanges: [],
  online: false,
  objects: [],
  drafts: [],
};
const queueLimit = 200;

class OutboxFull extends Error {}

export type Unsaved = {
  scope: string;
  change: Change;
  target: string;
  page: string;
  expected?: number;
};

// Server answers that will never succeed on retry. Anything else (connection loss,
// "Learning state is unavailable", reconnecting seat) is retried automatically.
function rejectedByServer(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return (
    message.includes("HubException") &&
    !message.includes("Learning state is unavailable") &&
    !message.includes("Join a room first")
  );
}

export class LearningWorkspace {
  private view = empty;
  private attached?: Attachment;
  private readonly users = new Set<() => void>();
  private scopeGeneration = 0;
  private readGeneration = 0;
  private storage: Promise<void> = Promise.resolve();
  private initialized?: Promise<void>;
  private flushing = false;
  private wantedRevision = 0;
  private scheduled?: number;
  private retryTimer?: number;
  private retryCount = 0;
  // Latest refused edit per target, kept until the outbox accepts it.
  private readonly unsaved = new Map<string, Unsaved>();

  constructor(private readonly hub: HubConnection) {
    hub.on("LearningChanged", (workspace: string, result: Result) => {
      const active = this.attached;
      if (active && (active.documentId ?? active.workspaceId) === workspace)
        this.observe(result);
    });
  }

  snapshot = () => this.view;
  subscribe = (callback: () => void) => {
    this.users.add(callback);
    return () => {
      this.users.delete(callback);
    };
  };

  attach(
    workspaceId: string,
    sessionId: string,
    role: Role,
    documentId?: string,
  ) {
    const scope = (documentId ?? workspaceId) + "/" + role;
    if (this.attached?.scope !== scope) this.reset();
    const generation = this.scopeGeneration;
    this.attached = { workspaceId, sessionId, role, scope, documentId };
    this.update({ online: true });
    this.initialized ??= draftsFor(scope)
      .then((drafts) => {
        if (generation === this.scopeGeneration) {
          this.update({
            drafts,
            storageError: false,
            ...this.unsavedView(),
          });
          if (this.unsavedCount()) queueMicrotask(() => this.drainUnsaved());
        }
      })
      .catch(() => {
        if (generation === this.scopeGeneration) {
          this.initialized = undefined;
          this.update({ storageError: true });
        }
      });
    if (this.view.page) void this.refresh();
    void this.flush(true);
  }

  disconnect() {
    ++this.readGeneration;
    this.update({ online: false });
    clearTimeout(this.scheduled);
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  reset() {
    ++this.scopeGeneration;
    ++this.readGeneration;
    this.wantedRevision = 0;
    this.attached = undefined;
    this.initialized = undefined;
    clearTimeout(this.scheduled);
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.retryCount = 0;
    this.update(empty);
  }

  showPage(page: string) {
    if (this.view.page === page) return;
    this.update({ page, objects: [], ready: false, error: false });
    void this.refresh();
  }

  grade() {
    const documentId = this.attached?.documentId;
    if (!documentId || !this.view.online)
      return Promise.reject(new Error("No document open"));
    return this.hub.invoke<LessonAssessment | null>(
      "GradeDocument",
      documentId,
    );
  }

  checkExercise(pageId: string, exerciseId: string) {
    const documentId = this.attached?.documentId;
    if (!documentId || !this.view.online)
      return Promise.reject(new Error("No document open"));
    return this.hub.invoke<LessonAssessment | null>(
      "CheckExercise",
      documentId,
      pageId,
      exerciseId,
    );
  }

  readStudyHint(pageId: string, exerciseId: string) {
    const documentId = this.attached?.documentId;
    if (!documentId || !this.view.online)
      return Promise.reject(new Error("No document open"));
    return this.hub.invoke<{ vi: string; en: string } | null>(
      "ReadStudyHint",
      documentId,
      pageId,
      exerciseId,
    );
  }

  study<M extends keyof StudyMethods>(method: M, ...args: StudyMethods[M][0]) {
    const documentId = this.attached?.documentId;
    if (!documentId || !this.view.online)
      return Promise.reject(new Error("No document open"));
    return this.hub.invoke<StudyMethods[M][1]>(method, documentId, ...args);
  }

  async refresh() {
    if (!this.attached || !this.view.page || !this.view.online) return;
    const page = this.view.page;
    const documentId = this.attached.documentId;
    const request = ++this.readGeneration;
    try {
      let cursor: number | null = null;
      let revision: number | undefined;
      const objects: LearningObject[] = [];
      do {
        const result: LearningSnapshot = documentId
          ? await this.hub.invoke<LearningSnapshot>(
              "ReadDocumentPage",
              documentId,
              page,
              cursor,
            )
          : await this.hub.invoke<LearningSnapshot>(
              "ReadLearningPage",
              page,
              cursor,
            );
        if (request !== this.readGeneration) return;
        if (revision !== undefined && result.workspaceRevision !== revision) {
          void this.refresh();
          return;
        }
        revision = result.workspaceRevision;
        objects.push(...result.objects);
        cursor = result.nextAfter;
      } while (cursor !== null);
      if (revision < this.wantedRevision) {
        void this.refresh();
        return;
      }
      this.update({ revision, objects, ready: true, error: false });
    } catch {
      if (request === this.readGeneration) this.update({ error: true });
    }
  }

  submit(
    change: Change,
    target: string,
    page: string,
    expected?: number,
    debounce = false,
  ) {
    const attachment = this.attached;
    if (!attachment) return;
    const savedRevision =
      this.view.objects.find((value) => objectKey(value) === target)
        ?.revision ?? 0;
    const initialized = this.initialized;
    const key = attachment.scope + "\n" + target;
    void this.serialize(async () => {
      try {
        await initialized;
        if (!initialized) throw new Error("Outbox unavailable");
        const visible = attachment.scope === this.attached?.scope;
        const drafts = visible
          ? this.view.drafts
          : await draftsFor(attachment.scope);
        // A rejected edit is kept for the user to see, but never blocks newer edits.
        const previous = latestDraft(
          drafts.filter((item) => item.issue !== "rejected"),
          target,
        );
        if (drafts.length >= queueLimit && (!previous || previous.attempted))
          throw new OutboxFull("Outbox full");
        const base =
          expected ??
          (visible
            ? this.view.objects.find((value) => objectKey(value) === target)
                ?.revision
            : undefined) ??
          savedRevision;
        const sendAfter = debounce ? Date.now() + 650 : undefined;
        const draft: Draft =
          previous && !previous.attempted
            ? { ...previous, change, sendAfter }
            : {
                id: crypto.randomUUID(),
                scope: attachment.scope,
                target,
                page,
                expected: base,
                before: previous?.id,
                attempted: false,
                change,
                sendAfter,
              };
        await writeDrafts([draft]);
        this.unsaved.delete(key);
        if (attachment.scope !== this.attached?.scope) return;
        this.update({
          drafts: [
            ...this.view.drafts.filter((item) => item.id !== draft.id),
            draft,
          ],
          storageError: false,
          queueFull: false,
          ...this.unsavedView(),
        });
      } catch (error) {
        // Never drop an edit silently. Keep the newest version in memory, show it as
        // unsaved and write it again when the outbox accepts it.
        this.unsaved.set(key, {
          scope: attachment.scope,
          change,
          target,
          page,
          expected,
        });
        if (attachment.scope !== this.attached?.scope) return;
        const full = error instanceof OutboxFull;
        this.update({
          ...this.unsavedView(),
          queueFull: full,
          storageError: !full,
        });
      }
    }).then(() => this.flush());
  }

  private unsavedView() {
    const scope = this.attached?.scope;
    const unsavedChanges = [...this.unsaved.values()].filter(
      (item) => item.scope === scope,
    );
    return { unsaved: unsavedChanges.length, unsavedChanges };
  }

  private unsavedCount() {
    const scope = this.attached?.scope;
    let count = 0;
    for (const item of this.unsaved.values()) if (item.scope === scope) count++;
    return count;
  }

  /** Offer in-memory edits to the outbox again, newest version per target. */
  private drainUnsaved() {
    const scope = this.attached?.scope;
    for (const [key, item] of [...this.unsaved]) {
      if (item.scope !== scope) continue;
      this.unsaved.delete(key);
      this.submit(item.change, item.target, item.page, item.expected);
    }
  }

  /** Remove an edit the server refused permanently, after the user saw it. */
  discardRejected(id: string) {
    const scope = this.attached?.scope;
    void this.serialize(async () => {
      if (!scope || scope !== this.attached?.scope) return;
      await writeDrafts([], [id]);
      this.update({
        drafts: this.view.drafts.filter((draft) => draft.id !== id),
      });
    });
  }

  retry() {
    if (this.attached && !this.initialized) {
      const { workspaceId, sessionId, role, documentId } = this.attached;
      if (this.view.online)
        this.attach(workspaceId, sessionId, role, documentId);
      this.drainUnsaved();
      return;
    }
    const scope = this.attached?.scope;
    const previous = this.view.drafts.filter((item) => item.issue === "retry");
    void this.serialize(async () => {
      if (scope !== this.attached?.scope) return;
      const ready = previous.map((item) => ({ ...item, issue: undefined }));
      await writeDrafts(ready);
      if (scope !== this.attached?.scope) return;
      this.update({
        drafts: this.view.drafts.map(
          (item) => ready.find((draft) => draft.id === item.id) ?? item,
        ),
        storageError: false,
      });
    }).then(() => {
      this.drainUnsaved();
      return this.flush();
    });
  }

  resolveConflict(target: string, keepLocal: boolean) {
    const attached = this.attached;
    void this.serialize(async () => {
      if (!attached || attached.scope !== this.attached?.scope) return;
      const matching = this.view.drafts.filter(
        (draft) => draft.target === target,
      );
      const conflict = matching.find((draft) => draft.issue === "conflict");
      if (!conflict) return;
      const newest = latestDraft(matching, target)!;
      const changed: Draft[] = keepLocal
        ? [
            {
              ...newest,
              id: crypto.randomUUID(),
              attempted: false,
              before: undefined,
              expected: conflict.conflictRevision ?? 0,
              issue: undefined,
              conflictRevision: undefined,
            },
          ]
        : [];
      await writeDrafts(
        changed,
        matching.map((draft) => draft.id),
      );
      this.update({
        drafts: [
          ...this.view.drafts.filter((draft) => draft.target !== target),
          ...changed,
        ],
        storageError: false,
      });
    }).then(() => this.flush());
  }

  private serialize(action: () => Promise<void>) {
    const initialized = this.initialized;
    const work = this.storage
      .then(async () => {
        await initialized;
        await action();
      })
      .catch(() => {
        this.update({ storageError: true });
      });
    this.storage = work;
    return work;
  }

  private async flush(retry = false) {
    if (this.flushing || !this.attached || !this.view.online) return;
    this.flushing = true;
    const scope = this.attached.scope;
    try {
      await this.initialized;
      while (
        this.attached?.scope === scope &&
        this.view.online &&
        !this.view.storageError
      ) {
        let next: Draft | undefined;
        let earliest = Infinity;
        await this.serialize(async () => {
          const candidates = this.view.drafts.filter(
            (item) =>
              !item.before &&
              (!item.issue || (retry && item.issue === "retry")),
          );
          const draft = candidates.find(
            (item) => !item.sendAfter || item.sendAfter <= Date.now(),
          );
          earliest = Math.min(...candidates.map((item) => item.sendAfter ?? 0));
          if (!draft || this.attached?.scope !== scope) return;
          next = { ...draft, attempted: true, issue: undefined };
          await writeDrafts([next]);
          this.replace(next);
        });
        if (!next || this.attached?.scope !== scope || this.view.storageError) {
          if (earliest > Date.now() && Number.isFinite(earliest)) {
            clearTimeout(this.scheduled);
            this.scheduled = window.setTimeout(
              () => void this.flush(retry),
              earliest - Date.now(),
            );
          }
          return;
        }
        const operation = next;
        const attachment: Attachment = this.attached;
        try {
          const reply = await this.hub.invoke<Result>(
            "ApplyLearningOperation",
            {
              ...operation.change,
              schemaVersion: 1,
              workspaceId: attachment.workspaceId,
              sessionId: attachment.sessionId,
              operationId: operation.id,
              documentId: attachment.documentId,
              expectedObjectRevision: operation.expected,
            },
          );
          await this.serialize(async () => {
            if (reply.status === "conflict") {
              const blocked: Draft = {
                ...operation,
                issue: "conflict",
                conflictRevision: reply.value?.revision,
              };
              await writeDrafts([blocked]);
              if (this.attached?.scope === scope) {
                this.replace(blocked);
                void this.refresh();
              }
              return;
            }
            const successors = (
              this.attached?.scope === scope
                ? this.view.drafts
                : await draftsFor(scope)
            )
              .filter((draft) => draft.before === operation.id)
              .map((draft) => ({
                ...draft,
                before: undefined,
                expected: reply.value?.revision ?? 0,
              }));
            await writeDrafts(successors, [operation.id]);
            if (this.attached?.scope !== scope) return;
            this.retryCount = 0;
            this.update({
              drafts: this.view.drafts
                .filter((draft) => draft.id !== operation.id)
                .map(
                  (draft) =>
                    successors.find((item) => item.id === draft.id) ?? draft,
                ),
            });
            this.observe(reply);
          });
          if (this.unsaved.size && this.view.drafts.length < queueLimit)
            this.drainUnsaved();
        } catch (error) {
          if (rejectedByServer(error)) {
            // Keep the refused edit visible, and let newer edits of the same object go.
            await this.serialize(async () => {
              const rejected: Draft = { ...operation, issue: "rejected" };
              const successors = (
                this.attached?.scope === scope
                  ? this.view.drafts
                  : await draftsFor(scope)
              )
                .filter((draft) => draft.before === operation.id)
                .map((draft) => ({ ...draft, before: undefined }));
              await writeDrafts([rejected, ...successors]);
              if (this.attached?.scope !== scope) return;
              this.update({
                drafts: this.view.drafts.map(
                  (draft) =>
                    (draft.id === rejected.id ? rejected : undefined) ??
                    successors.find((item) => item.id === draft.id) ??
                    draft,
                ),
              });
            });
            continue;
          }
          const blocked: Draft = { ...operation, issue: "retry" };
          await this.serialize(async () => {
            await writeDrafts([blocked]);
            if (this.attached?.scope === scope) this.replace(blocked);
          });
          // Temporary failures retry on their own with growing delays.
          this.scheduleRetry();
          if (this.attached === attachment || !this.view.online) return;
          retry = true;
        }
      }
    } finally {
      this.flushing = false;
      if (this.attached?.scope !== scope && this.view.online)
        void this.flush(true);
    }
  }

  private scheduleRetry() {
    if (this.retryTimer !== undefined) return;
    const delay =
      Math.min(30_000, 1_000 * 2 ** this.retryCount) + Math.random() * 500;
    this.retryCount = Math.min(this.retryCount + 1, 6);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = undefined;
      if (this.view.online) void this.flush(true);
    }, delay);
  }

  private replace(draft: Draft) {
    this.update({
      drafts: this.view.drafts.map((item) =>
        item.id === draft.id ? draft : item,
      ),
    });
  }

  private observe(result: Result) {
    this.wantedRevision = Math.max(
      this.wantedRevision,
      result.workspaceRevision,
    );
    if (
      !this.view.ready ||
      !this.view.page ||
      result.workspaceRevision <= this.view.revision
    )
      return;
    if (result.workspaceRevision !== this.view.revision + 1) {
      void this.refresh();
      return;
    }
    const value = result.value;
    const objects = this.view.objects.filter(
      (item) => !value || objectKey(item) !== objectKey(value),
    );
    if (
      value &&
      !value.deleted &&
      (value.pageId === null || value.pageId === this.view.page)
    )
      objects.push(value);
    this.update({ objects, revision: result.workspaceRevision });
  }

  private update(values: Partial<PageView>) {
    this.view = { ...this.view, ...values };
    // Edits held only in memory are lost on reload; ask before leaving the page.
    const guard = this.unsaved.size > 0;
    if (guard !== this.guarding) {
      this.guarding = guard;
      if (guard) window.addEventListener("beforeunload", this.confirmLeaving);
      else window.removeEventListener("beforeunload", this.confirmLeaving);
    }
    for (const callback of this.users) callback();
  }

  private guarding = false;
  private readonly confirmLeaving = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
}
