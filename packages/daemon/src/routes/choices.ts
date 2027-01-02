import { AGENT_KINDS, type FoldersResponse, type ModelsResponse } from "@cockpit/protocol";
import { CockpitError } from "../errors.ts";
import type { Route } from "./route.ts";

/** What a new session can be made of. */
export const choiceRoutes: Route[] = [
  {
    method: "GET",
    path: "/v1/folders",
    handle: async ({ sessions }): Promise<FoldersResponse> => ({
      folders: await sessions.folders(),
    }),
  },
  {
    method: "GET",
    path: "/v1/agents/:id/models",
    handle: async ({ sessions, id }): Promise<ModelsResponse> => {
      const agent = AGENT_KINDS.find((kind) => kind === id);
      if (!agent) throw new CockpitError("not_found", "There is no such agent.");
      return { models: await sessions.models(agent) };
    },
  },
];
