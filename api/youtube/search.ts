import { searchYouTubeServer } from "../../src/lib/youtubeService.server";

export const config = {
  runtime: "nodejs",
};

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const queryParam = Array.isArray(req.query?.q) ? req.query.q[0] : req.query?.q || "";
  const limitRaw = Array.isArray(req.query?.limit) ? req.query.limit[0] : req.query?.limit || "12";
  const limit = parseInt(String(limitRaw), 10) || 12;

  const searchRes = await searchYouTubeServer(
    String(queryParam),
    limit,
    process.env["YOUTUBE_API_KEY"],
  );

  res.setHeader(
    "Cache-Control",
    searchRes.success ? "public, s-maxage=1800, stale-while-revalidate=3600" : "no-store",
  );
  res.status(searchRes.success || searchRes.missingApiKey ? 200 : 500).json(searchRes);
}
