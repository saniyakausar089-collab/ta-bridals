interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  youtubeUrl: string;
  description?: string;
}

const CACHE_TTL_MS = 60 * 60 * 1000;
const searchCache = new Map<string, { timestamp: number; results: YouTubeSearchResult[] }>();

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function extractVideoId(input: string): string | null {
  const clean = (input || "").trim();
  if (!clean) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean;
  const patterns = [
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/,
    /youtube\.com\/live\/([\w-]{11})/,
  ];
  for (const p of patterns) {
    const m = clean.match(p);
    if (m && m[1]) return m[1];
  }
  return null;
}

async function fetchOEmbed(videoId: string): Promise<YouTubeSearchResult> {
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const defaultThumb = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
      { headers: { Accept: "application/json" } },
    );
    if (res.ok) {
      const data = await res.json();
      return {
        videoId,
        title: decodeHtmlEntities(data.title || `YouTube Video (${videoId})`),
        channelName: decodeHtmlEntities(data.author_name || "YouTube Creator"),
        thumbnailUrl: data.thumbnail_url || defaultThumb,
        youtubeUrl: canonicalUrl,
        description: `Official YouTube video from ${data.author_name || "YouTube Creator"}`,
      };
    }
  } catch {
    // fallback below
  }
  return {
    videoId,
    title: `YouTube Video (${videoId})`,
    channelName: "YouTube Creator",
    thumbnailUrl: defaultThumb,
    youtubeUrl: canonicalUrl,
    description: "YouTube Music / Video",
  };
}

export default async function handler(req: any, res: any) {
  try {
    if (req.method !== "GET") {
      res.status(405).json({ success: false, results: [], error: "Method not allowed" });
      return;
    }

    const queryParam = Array.isArray(req.query?.q) ? req.query.q[0] : req.query?.q || "";
    const cleanQuery = String(queryParam).trim();
    if (!cleanQuery) {
      res.status(200).json({ success: true, results: [] });
      return;
    }

    const limitRaw = Array.isArray(req.query?.limit) ? req.query.limit[0] : req.query?.limit || "12";
    const safeLimit = Math.max(1, Math.min(parseInt(String(limitRaw), 10) || 12, 25));

    const directId = extractVideoId(cleanQuery);
    if (directId) {
      const single = await fetchOEmbed(directId);
      res.status(200).json({ success: true, results: [single] });
      return;
    }

    const cacheKey = `${cleanQuery.toLowerCase()}_${safeLimit}`;
    const now = Date.now();
    const cached = searchCache.get(cacheKey);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
      res.status(200).json({ success: true, results: cached.results, fromCache: true });
      return;
    }

    const apiKey = (process.env["YOUTUBE_API_KEY"] || "").trim();
    if (!apiKey) {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        success: false,
        results: [],
        missingApiKey: true,
        error:
          "YouTube Search API is not configured. Set YOUTUBE_API_KEY in Vercel Environment Variables, or paste a YouTube URL manually.",
      });
      return;
    }

    const url = new URL("https://www.googleapis.com/youtube/v3/search");
    url.searchParams.set("part", "snippet");
    url.searchParams.set("q", `${cleanQuery} wedding song music`);
    url.searchParams.set("type", "video");
    url.searchParams.set("videoEmbeddable", "true");
    url.searchParams.set("videoCategoryId", "10");
    url.searchParams.set("maxResults", String(safeLimit));
    url.searchParams.set("key", apiKey);

    const ytRes = await fetch(url.toString(), { headers: { Accept: "application/json" } });
    if (!ytRes.ok) {
      const errPayload = await ytRes.json().catch(() => ({}));
      const reason = errPayload?.error?.errors?.[0]?.reason || "";
      const errMsg =
        ytRes.status === 403 && reason.toLowerCase().includes("quota")
          ? "YouTube API daily quota exceeded. Please try again later or paste a YouTube URL manually."
          : errPayload?.error?.message ||
            `YouTube Data API returned status ${ytRes.status}. You can still paste a YouTube URL manually.`;
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ success: false, results: [], error: errMsg });
      return;
    }

    const data = await ytRes.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    const seenIds = new Set<string>();
    const results: YouTubeSearchResult[] = [];

    for (const item of items) {
      const videoId = item?.id?.videoId;
      if (!videoId || seenIds.has(videoId)) continue;
      seenIds.add(videoId);
      const snippet = item?.snippet || {};
      results.push({
        videoId,
        title: decodeHtmlEntities(snippet.title || "Untitled Video"),
        channelName: decodeHtmlEntities(snippet.channelTitle || "YouTube Creator"),
        thumbnailUrl:
          snippet.thumbnails?.high?.url ||
          snippet.thumbnails?.medium?.url ||
          snippet.thumbnails?.default?.url ||
          `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
        description: snippet.description || "",
      });
    }

    searchCache.set(cacheKey, { timestamp: now, results });
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
    res.status(200).json({ success: true, results });
  } catch (err) {
    res.setHeader("Cache-Control", "no-store");
    res.status(500).json({
      success: false,
      results: [],
      error: err instanceof Error ? err.message : "YouTube search failed on server.",
    });
  }
}
