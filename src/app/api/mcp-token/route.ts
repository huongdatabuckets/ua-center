import { requestViewer } from "@/server/auth/handlers";
import { createTokenHandlers } from "@/server/auth/mcp-token-handlers";

export const { POST, DELETE } = createTokenHandlers({ authorize: requestViewer });
