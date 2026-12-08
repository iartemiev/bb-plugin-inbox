// What the Workflow page's server and app share: schemas, the RPC contract
// and realtime event names. Kept free of server-only code (Node modules), so
// the app bundle can import it.
import { z } from "zod";
import { defineRpcContract } from "@get-bb/plugin-sdk";

/** The dispatcher's setup. An empty `instructions` means "use the default". */
export const dispatcherConfigSchema = z.object({
  providerId: z.string().min(1),
  model: z.string().min(1),
  reasoningLevel: z.string().nullable(),
  instructions: z.string().max(50000),
});
export type DispatcherConfig = z.infer<typeof dispatcherConfigSchema>;

export const threadPullRequestSchema = z.object({
  number: z.number(),
  title: z.string(),
  /** "open" | "draft" | "merged" | "closed" */
  state: z.string(),
  url: z.string(),
  /** owner/name */
  repo: z.string(),
  /** Lines added and removed, when GitHub reported them. */
  additions: z.number().optional(),
  deletions: z.number().optional(),
  /** When it merged or closed (ms), for settled PRs. */
  settledAt: z.number().optional(),
});
export type ThreadPullRequest = z.infer<typeof threadPullRequestSchema>;

export const routeSchema = z.object({
  dispatcherThreadId: z.string(),
  /** Threads this dispatcher started, in order. */
  workerThreadIds: z.array(z.string()),
  createdAt: z.number(),
});
export type Route = z.infer<typeof routeSchema>;

/** Thread id → when you marked it done (epoch ms). */
export const doneSchema = z.record(z.string(), z.number());
export type DoneMap = z.infer<typeof doneSchema>;

/** What the compose view sends: your words, plus an optional project and model override. */
export const dispatchInputSchema = z.object({
  text: z.string().trim().min(1).max(20000),
  /** A project you already know; the dispatcher still routes, but doesn't reconsider the project. */
  projectId: z.string().optional(),
  /** Skips the dispatcher: starts the work directly with this provider and model. */
  override: z
    .object({ providerId: z.string().min(1), model: z.string().min(1), reasoningLevel: z.string().nullable() })
    .optional(),
});
export type DispatchInput = z.infer<typeof dispatchInputSchema>;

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
  /**
   * Per thread, from its own events: every PR it opened (with its state on
   * GitHub), and when you last sent it a message.
   */
  pullRequests: {
    input: z.object({ threadIds: z.array(z.string()).max(300) }),
    output: z.record(
      z.string(),
      z.object({ pullRequests: z.array(threadPullRequestSchema), lastUserMessageAt: z.number().nullable() }),
    ),
  },
  /** Mark a root thread done (it leaves "Needs you"), or reopen it. */
  setDone: { input: z.object({ threadId: z.string(), done: z.boolean() }), output: z.object({ ok: z.literal(true) }) },
  dispatch: {
    input: dispatchInputSchema,
    output: z.object({ threadId: z.string() }),
  },
});

export const ROUTES_CHANGED = "routes-changed";
export const CONFIG_CHANGED = "config-changed";
export const PRS_CHANGED = "prs-changed";
