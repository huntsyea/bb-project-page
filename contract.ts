// The RPC contract is the only module both entries share. It imports the SDK
// type-only, so the app bundle never loads SDK code and the SDK stays a dev
// dependency: `bb plugin types --check` rejects a runtime SDK import here.
import type { PluginRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

const projectSchema = z.object({ id: z.string(), name: z.string() });
const pageSchema = z.object({
  project: projectSchema,
  repositoryUrl: z.string().nullable(),
  checkoutPath: z.string().nullable(),
  readme: z.object({ path: z.string(), content: z.string() }).nullable(),
  error: z.string().nullable(),
});
export type ProjectPageData = z.infer<typeof pageSchema>;
export const rpcContract = {
  projects: { input: z.null(), output: z.array(projectSchema) },
  page: { input: z.object({ projectId: z.string().min(1).max(200) }), output: pageSchema },
} satisfies PluginRpcContract;
