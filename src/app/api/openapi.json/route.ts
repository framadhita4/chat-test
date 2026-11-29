import { getOpenApiSpec } from "@/lib/openapi/spec";

export async function GET() {
  return Response.json(getOpenApiSpec("/"), {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
