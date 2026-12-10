// What the Workflow page's sub-path shows: …/workflow/<threadId>, …/workflow/ws/<sectionId>
// (a workstream and its threads), …/workflow/new (compose) or …/workflow/inbox (the phone's list).
export const COMPOSE = "new";
export const LIST = "inbox";
const WORKSTREAM = "ws";

export type View =
  | { kind: "none" }
  | { kind: "compose" }
  | { kind: "list" }
  | { kind: "thread"; threadId: string }
  | { kind: "workstream"; sectionId: string };

export function parseView(subPath: string | undefined): View {
  const [head = "", ...rest] = (subPath ?? "").split("/");
  const first = decodeURIComponent(head);
  if (first === WORKSTREAM) {
    const sectionId = decodeURIComponent(rest.join("/"));
    return sectionId ? { kind: "workstream", sectionId } : { kind: "none" };
  }
  if (first === COMPOSE) return { kind: "compose" };
  if (first === LIST) return { kind: "list" };
  return first ? { kind: "thread", threadId: first } : { kind: "none" };
}

/** The sub-path of a workstream's view; also the key its inbox row goes by. */
export const workstreamKey = (sectionId: string) => `${WORKSTREAM}/${sectionId}`;

/** The sub-path a view lives at (a thread's is its id), or "" for none. */
export function viewKey(view: View): string {
  switch (view.kind) {
    case "thread":
      return view.threadId;
    case "workstream":
      return workstreamKey(view.sectionId);
    case "compose":
      return COMPOSE;
    case "list":
      return LIST;
    case "none":
      return "";
  }
}
