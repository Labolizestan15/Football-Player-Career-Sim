import { createServer, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { assetManifest } from "./src/data/asset-manifest.ts";
import { loadLeaguePack } from "./src/data/packs.ts";
import { CORE_PLAYER_ARCHETYPES } from "./src/data/player-creator.ts";
import { UEFA_NATION_REGISTRY } from "./src/data/registry.ts";

const ROOT_DIR = fileURLToPath(new URL(".", import.meta.url));
const WEB_DIR = join(ROOT_DIR, "web");
const PORT = Number(process.env.PORT ?? 4176);

const MIME_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response: ServerResponse, payload: unknown, statusCode = 200): void {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload, null, 2));
}

function sendError(response: ServerResponse, statusCode: number, message: string): void {
  sendJson(response, { error: message }, statusCode);
}

function getOverview() {
  const cupOnlyAssociations = UEFA_NATION_REGISTRY.filter((nation) => nation.divisions.length === 0).length;
  const leagueCompetitions = UEFA_NATION_REGISTRY.reduce((sum, nation) => sum + nation.divisions.length, 0);
  const cupCompetitions = UEFA_NATION_REGISTRY.reduce((sum, nation) => sum + (nation.cups?.length ?? 0), 0);

  return {
    associations: UEFA_NATION_REGISTRY.length,
    cupOnlyAssociations,
    cupCompetitions,
    leagueCompetitions,
    loadedAssetCollections: assetManifest.portraits.loadedCollections.length,
    loadedKitSets: assetManifest.kits.loadedClubIds.length,
    playerArchetypes: CORE_PLAYER_ARCHETYPES.length,
  };
}

async function serveStatic(pathname: string, response: ServerResponse): Promise<void> {
  const requestedPath = pathname === "/" ? "/index.html" : pathname;
  const normalizedPath = normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(WEB_DIR, normalizedPath);

  try {
    const file = await readFile(filePath);
    const extension = extname(filePath);
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extension] ?? "application/octet-stream",
    });
    response.end(file);
  } catch {
    sendError(response, 404, `Not found: ${pathname}`);
  }
}

const server = createServer(async (request, response) => {
  if (!request.url) {
    sendError(response, 400, "Missing request URL.");
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host ?? `127.0.0.1:${PORT}`}`);

  if (url.pathname === "/api/health") {
    sendJson(response, { ok: true });
    return;
  }

  if (url.pathname === "/api/overview") {
    sendJson(response, getOverview());
    return;
  }

  if (url.pathname === "/api/registry") {
    sendJson(response, UEFA_NATION_REGISTRY);
    return;
  }

  if (url.pathname === "/api/archetypes") {
    sendJson(response, CORE_PLAYER_ARCHETYPES);
    return;
  }

  if (url.pathname === "/api/assets") {
    sendJson(response, assetManifest);
    return;
  }

  if (url.pathname.startsWith("/api/packs/")) {
    const competitionKey = decodeURIComponent(url.pathname.replace("/api/packs/", ""));

    if (!competitionKey) {
      sendError(response, 400, "Missing competition key.");
      return;
    }

    const pack = await loadLeaguePack(competitionKey);
    sendJson(response, pack);
    return;
  }

  await serveStatic(url.pathname, response);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`EuroCareer 2026 browser tester running at http://127.0.0.1:${PORT}`);
});
