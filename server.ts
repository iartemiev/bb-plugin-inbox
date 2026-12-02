// bb-plugin-workflow: an inbox for delegated work.
//
// You write what needs doing. The page starts a *dispatcher* thread on
// a cheap, fast model. The dispatcher picks the project, takes a short look,
// chooses a provider and model itself, and starts the work with bb's own
// `bb thread spawn`. No routing rules and no extra commands: the guidance is
// only the dispatcher's own instructions below.
//
// We link a dispatcher to the threads it starts from its final reply, which
// names them as @thread:<id> references, then archive it: it's visible while
// it works (so the inbox can show it) and out of the way once it hands off. The workers themselves get nothing
// from this plugin; the inbox reads bb's own thread state.
import { z } from "zod";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";

/** Defaults for the dispatcher. Editable on this plugin's page in bb's Settings. */
const DISPATCHER_DEFAULTS = {
  providerId: "acp-opencode",
  model: "fireworks-ai/accounts/fireworks/models/deepseek-v4p1-flash",
  reasoningLevel: null,
} as const;

/** The dispatcher's setup. An empty `instructions` means "use the default". */
export const dispatcherConfigSchema = z.object({
  providerId: z.string().min(1),
  model: z.string().min(1),
  reasoningLevel: z.string().nullable(),
  instructions: z.string().max(50000),
});
export type DispatcherConfig = z.infer<typeof dispatcherConfigSchema>;

const routeSchema = z.object({
  dispatcherThreadId: z.string(),
  /** Threads this dispatcher started, in order. */
  workerThreadIds: z.array(z.string()),
  createdAt: z.number(),
});
export type Route = z.infer<typeof routeSchema>;

/** Thread id → when you marked it done (epoch ms). */
const doneSchema = z.record(z.string(), z.number());
export type DoneMap = z.infer<typeof doneSchema>;

export const rpcContract = defineRpcContract({
  state: {
    input: z.null(),
    output: z.object({
      routes: z.array(routeSchema),
      done: doneSchema,
      dispatcher: z.object({ providerId: z.string(), model: z.string() }),
    }),
  },
  /** The dispatcher's setup, for the settings section, plus the default instructions. */
  config: { input: z.null(), output: z.object({ config: dispatcherConfigSchema, defaultInstructions: z.string() }) },
  setConfig: { input: dispatcherConfigSchema.partial(), output: z.object({ config: dispatcherConfigSchema }) },
  /** Mark a root thread done (it leaves "Needs you"), or reopen it. */
  setDone: { input: z.object({ threadId: z.string(), done: z.boolean() }), output: z.object({ ok: z.literal(true) }) },
  dispatch: {
    input: z.object({ text: z.string().trim().min(1).max(20000) }),
    output: z.object({ threadId: z.string() }),
  },
});

export const ROUTES_CHANGED = "routes-changed";
export const CONFIG_CHANGED = "config-changed";
const CONFIG_KEY = "dispatcher-config";
const ROUTES_KEY = "dispatches";
const DONE_KEY = "done";
const SEEDED_KEY = "done-seeded";
const KEEP_ROUTES = 500;

export const DEFAULT_DISPATCHER_INSTRUCTIONS = `You are a dispatcher in bb. The user's message is work to hand off to another agent, not work for you to do.

1. Find where it belongs. \`bb project list\` shows the projects (each maps to a repository). Use the Personal project for work that isn't tied to a repository.
2. Take a short look so you understand the scope: the code, tickets, PRs or links it mentions. Don't edit files, commit or start implementing.
3. Choose who should do it. \`bb provider list\` shows the agent providers, and \`bb provider models <provider>\` shows each provider's models. Pick what fits the work.
4. Start it with \`bb thread spawn\` as a root thread (no --parent-self or --parent-thread), in that project, with --provider and --model and a self-contained prompt file: the user's request verbatim, then what you found. Use \`--new-environment worktree\` when the work will change code in a repository. If the work clearly splits into independent pieces, you may start more than one thread.
5. Reply with one short line per thread you started, naming each as @thread:<id>, then stop.

If you can't tell what the user wants or where it belongs, ask them one short question instead of guessing.`;

export default async function plugin(bb: BbPluginApi) {
  // The dispatcher's setup lives in plugin storage and is edited in our own
  // settings section (app.tsx), which uses bb's provider/model picker. The
  // first run copies anything set through the old declarative settings.
  const storedConfig = dispatcherConfigSchema.safeParse(await bb.storage.kv.get(CONFIG_KEY));
  let current: DispatcherConfig = storedConfig.success
    ? storedConfig.data
    : { ...DISPATCHER_DEFAULTS, instructions: "" };
  if (!storedConfig.success) await bb.storage.kv.set(CONFIG_KEY, current);
  async function saveConfig(next: DispatcherConfig) {
    current = next;
    await bb.storage.kv.set(CONFIG_KEY, current);
    bb.realtime.publish(CONFIG_CHANGED, null);
    bb.realtime.publish(ROUTES_CHANGED, null);
  }

  const routes = new Map<string, Route>();
  const saved = z.array(routeSchema).safeParse(await bb.storage.kv.get(ROUTES_KEY));
  if (saved.success) for (const route of saved.data) routes.set(route.dispatcherThreadId, route);

  async function save(route: Route) {
    routes.set(route.dispatcherThreadId, route);
    const all = [...routes.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, KEEP_ROUTES);
    await bb.storage.kv.set(ROUTES_KEY, all);
    bb.realtime.publish(ROUTES_CHANGED, null);
  }

  // Done is something you decide, not something we infer. Kept per root thread.
  const done: DoneMap = doneSchema.catch({}).parse((await bb.storage.kv.get(DONE_KEY)) ?? {});
  async function saveDone() {
    await bb.storage.kv.set(DONE_KEY, done);
    bb.realtime.publish(ROUTES_CHANGED, null);
  }
  // First run: everything that was already idle and read counts as done, so
  // the inbox doesn't open with your whole history in "Needs you".
  if (!(await bb.storage.kv.get(SEEDED_KEY))) {
    const now = Date.now();
    for (const t of await bb.sdk.threads.list({ hasParent: false })) {
      const read = t.lastReadAt !== null && t.lastReadAt >= t.latestAttentionAt;
      if (t.status === "idle" && !t.archivedAt && read) done[t.id] = now;
    }
    await bb.storage.kv.set(DONE_KEY, done);
    await bb.storage.kv.set(SEEDED_KEY, true);
  }

  let personalProjectId: string | null = null;
  async function personalProject(): Promise<string> {
    if (personalProjectId) return personalProjectId;
    const projects = await bb.sdk.projects.list({ includePersonal: true });
    const personal = projects.find((p) => p.kind === "personal");
    if (!personal) throw new Error("bb has no Personal project to run the dispatcher in.");
    return (personalProjectId = personal.id);
  }

  // Only dispatchers get instructions from this plugin.
  bb.agents.configure((ctx) =>
    ctx.pluginMetadata.workflow === "dispatcher"
      ? { tools: [], skills: [], instructions: current.instructions.trim() || DEFAULT_DISPATCHER_INSTRUCTIONS }
      : { tools: [], skills: [] },
  );

  // A dispatcher's last reply names the threads it started as @thread:<id>
  // references (bb's own way to point at a thread). When it goes idle, link them.
  bb.events.on("thread.idle", async ({ thread, lastAssistantText }) => {
    const route = routes.get(thread.id);
    if (!route || !lastAssistantText) return;
    const started = [...lastAssistantText.matchAll(/@thread:(thr_[a-z0-9]+)/g)].map((m) => m[1]!);
    const fresh = [...new Set(started)].filter((id) => id !== thread.id && !route.workerThreadIds.includes(id));
    if (!fresh.length) return; // No hand-off: it's asking you something, so it stays in the inbox.
    await save({ ...route, workerThreadIds: [...route.workerThreadIds, ...fresh] });
    // Handed off: archive the dispatcher so it leaves bb's sidebar. Its threads
    // link back to it, and an archived thread's chat still opens.
    await bb.sdk.threads.archive({ threadId: thread.id }).catch((cause) => bb.log.warn(`archive ${thread.id}: ${cause}`));
  });

  bb.rpc.register(rpcContract, {
    state: async () => ({
      routes: [...routes.values()],
      done,
      dispatcher: { providerId: current.providerId, model: current.model },
    }),
    config: async () => ({ config: current, defaultInstructions: DEFAULT_DISPATCHER_INSTRUCTIONS }),
    setConfig: async (patch) => {
      await saveConfig(dispatcherConfigSchema.parse({ ...current, ...patch }));
      return { config: current };
    },
    setDone: async ({ threadId, done: isDone }) => {
      if (isDone) done[threadId] = Date.now();
      else delete done[threadId];
      await saveDone();
      return { ok: true as const };
    },
    dispatch: async ({ text }) => {
      const thread = await bb.sdk.threads.spawn({
        projectId: await personalProject(),
        environment: { type: "project-default" },
        providerId: current.providerId,
        model: current.model,
        ...(current.reasoningLevel ? { reasoningLevel: current.reasoningLevel } : {}),
        permissionMode: "full",
        // Visible, so bb's thread list (and our inbox) see it while it works.
        visibility: "visible",
        prompt: text,
        pluginMetadata: { workflow: "dispatcher" },
      });
      await save({ dispatcherThreadId: thread.id, workerThreadIds: [], createdAt: Date.now() });
      return { threadId: thread.id };
    },
  });
}
