import { handleApi } from "@/lib/api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
async function handler(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return handleApi(req, path || []);
}
export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
