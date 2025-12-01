import { routeAgentRequest } from "agents";
import { ResearchAgent } from "./agent";
import type { Env } from "./types";

export { ResearchAgent };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // routeAgentRequest automatically routes requests to agents based on URL pattern
    // The agent is discovered from the RESEARCH_AGENT durable object binding
    const response = await routeAgentRequest(request, env);
    return response || new Response("Not found", { status: 404 });
  }
};
