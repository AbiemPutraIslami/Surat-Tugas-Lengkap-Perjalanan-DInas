import type { IncomingMessage, ServerResponse } from "http";
// Node ESM requires explicit file extensions on relative imports.
// Vercel keeps this function as ESM (package.json "type": "module"),
// so "../server" would fail at runtime with ERR_MODULE_NOT_FOUND.
import { createServerApp } from "../server.js";

let cachedAppPromise: ReturnType<typeof createServerApp> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, "http://localhost");
    const rewrittenPath = parsed.searchParams.get("__path");
    if (rewrittenPath !== null) {
      parsed.searchParams.delete("__path");
      const qs = parsed.searchParams.toString();
      const cleanPath = rewrittenPath.replace(/^\/+/, "");
      req.url = `/api/${cleanPath}${qs ? `?${qs}` : ""}`;
    }
  }

  if (!cachedAppPromise) {
    cachedAppPromise = createServerApp({ enableFrontend: false });
  }
  const app = await cachedAppPromise;
  return app(req as any, res as any);
}
