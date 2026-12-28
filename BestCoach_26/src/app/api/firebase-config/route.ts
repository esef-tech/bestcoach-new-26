import { getFirebaseServerConfig } from "@/lib/firebase-server-config";

export async function GET() {
  const config = getFirebaseServerConfig();
  const headers = { "Cache-Control": "no-store" };

  if (!config.apiKey || !config.authDomain || !config.projectId) {
    return Response.json(
      { error: "Firebase client configuration is not available." },
      { status: 503, headers }
    );
  }

  return Response.json(config, { headers });
}
