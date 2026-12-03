// Shared between the Workflow page and the sidebar inbox (an experiment: the
// inbox as bb's sidebar thread list). Both run in this plugin's one app bundle,
// so a small in-memory store is enough:
//
// - `mounted`: the sidebar inbox is on screen, so the page drops its own column.
// - `view`: the thread the page shows, so the sidebar can highlight it.
// - `openIn`: where sidebar rows open threads, our page or bb's own thread
//   view. Remembered.
import { useSyncExternalStore } from "react";

export type OpenIn = "workflow" | "native";

const OPEN_IN_KEY = "bb-workflow:sidebar-open-in";

interface State {
  mounted: number;
  view: string;
  openIn: OpenIn;
}

function readOpenIn(): OpenIn {
  try {
    return localStorage.getItem(OPEN_IN_KEY) === '"native"' ? "native" : "workflow";
  } catch {
    return "workflow";
  }
}

let state: State = { mounted: 0, view: "", openIn: readOpenIn() };
const listeners = new Set<() => void>();

function update(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useSidebarInbox(): State {
  return useSyncExternalStore(subscribe, () => state);
}

export const sidebarInbox = {
  /** The sidebar inbox mounted; returns the matching unmount. */
  mount() {
    update({ mounted: state.mounted + 1 });
    return () => update({ mounted: state.mounted - 1 });
  },
  setView(view: string) {
    if (state.view !== view) update({ view });
  },
  setOpenIn(openIn: OpenIn) {
    localStorage.setItem(OPEN_IN_KEY, JSON.stringify(openIn));
    update({ openIn });
  },
};
