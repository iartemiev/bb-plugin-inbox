// What the Workflow page's sub-path shows: …/workflow/<threadId>, …/workflow/new (compose)
// or …/workflow/inbox (the phone's list), each optionally behind a workstream's column:
// …/workflow/ws/<sectionId>[/<threadId>|new].
export const COMPOSE = "new";
export const LIST = "inbox";
const WORKSTREAM = "ws";

export type View =
  | { kind: "none" }
  | { kind: "compose" }
  | { kind: "list" }
  | { kind: "thread"; threadId: string };

function parseMain(subPath: string): View {
  const first = decodeURIComponent(subPath.split("/")[0] ?? "");
  if (first === COMPOSE) return { kind: "compose" };
  if (first === LIST) return { kind: "list" };
  return first ? { kind: "thread", threadId: first } : { kind: "none" };
}

/**
 * What the sub-path shows: the main pane's view, and the workstream whose
 * column sits beside it. `ws/<sectionId>[/<main>]` has a column; a column with
 * no main view beside it shows the compose view.
 */
export function parsePage(subPath: string | undefined): { view: View; workstreamId: string | null } {
  const [head = "", ...rest] = (subPath ?? "").split("/");
  if (decodeURIComponent(head) !== WORKSTREAM) return { view: parseMain(subPath ?? ""), workstreamId: null };
  const [section = "", ...main] = rest;
  const workstreamId = decodeURIComponent(section);
  if (!workstreamId) return { view: { kind: "none" }, workstreamId: null };
  const view = parseMain(main.join("/"));
  return { view: view.kind === "none" ? { kind: "compose" } : view, workstreamId };
}

export const parseView = (subPath: string | undefined): View => parsePage(subPath).view;

/** The key of a workstream's inbox row, and the start of its column's sub-path. */
export const workstreamKey = (sectionId: string) => `${WORKSTREAM}/${sectionId}`;

/** The section id in a `workstreamKey`, or null for any other key. */
export function workstreamIdOfKey(key: string): string | null {
  return key.startsWith(`${WORKSTREAM}/`) ? key.slice(WORKSTREAM.length + 1) : null;
}

/** The sub-path of a main view (a thread's is its id), or "" for none. */
export function viewKey(view: View): string {
  switch (view.kind) {
    case "thread":
      return view.threadId;
    case "compose":
      return COMPOSE;
    case "list":
      return LIST;
    case "none":
      return "";
  }
}

/** The sub-path for a main view with a workstream's column beside it, if any. */
export function pagePath(workstreamId: string | null, mainKey: string): string {
  if (!workstreamId) return mainKey;
  return mainKey && mainKey !== COMPOSE ? `${workstreamKey(workstreamId)}/${mainKey}` : workstreamKey(workstreamId);
}
