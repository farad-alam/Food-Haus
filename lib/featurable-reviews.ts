import { cached } from "./local-cache";

// Server-side Google Reviews loader powered by Featurable's free JSON API (v2).
// Cached per instance + 24h Next.js ISR so the live site renders real Google
// testimonials directly in static HTML with zero third-party client JS and zero DB calls.

export const GOOGLE_MAPS_PROFILE_URL = "https://maps.app.goo.gl/yrm1bcoaVj7qEWE1A";

const WIDGET_ID_RE = /^[a-zA-Z0-9_-]{8,100}$/;
const FEATURABLE_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour per-instance (pages also ISR-cache for 24h)
const lastGood = new Map<string, FeaturableReviewsData>();

export function clearFeaturableFallback(): void {
  lastGood.clear();
}

export type FeaturableReview = {
  id: string;
  authorName: string;
  authorPhotoUrl: string | null;
  rating: number;
  text: string;
  relativeDate: string | null;
  publishedAt: string | null;
};

export type FeaturableReviewsData = {
  averageRating: number;
  totalReviewCount: number;
  profileUrl: string;
  writeReviewUrl: string;
  reviews: FeaturableReview[];
};

const STAR_ENUM: Record<string, number> = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
};

function parseRating(v: unknown): number | null {
  if (typeof v === "object" && v !== null && "value" in v) {
    return parseRating((v as { value?: unknown }).value);
  }
  if (typeof v === "number" && Number.isFinite(v)) {
    return Math.min(5, Math.max(1, Math.round(v)));
  }
  if (typeof v === "string") {
    const upper = v.trim().toUpperCase();
    if (upper in STAR_ENUM) return STAR_ENUM[upper];
    const num = Number(upper);
    if (Number.isFinite(num) && num >= 1 && num <= 5) return Math.round(num);
  }
  return null;
}

function safeHttpsUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function safeGoogleUrl(v: unknown): string | null {
  const url = safeHttpsUrl(v);
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (
      host === "maps.app.goo.gl" ||
      host === "g.page" ||
      host === "goo.gl" ||
      host.endsWith(".google.com") ||
      host === "google.com" ||
      host.endsWith(".google.co.uk")
    ) {
      return url;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

export function parseFeaturablePayload(raw: unknown): FeaturableReviewsData | null {
  if (typeof raw !== "object" || raw === null) return null;
  const root = raw as Record<string, unknown>;
  const widget =
    typeof root.widget === "object" && root.widget !== null
      ? (root.widget as Record<string, unknown>)
      : root;

  const rawReviews = Array.isArray(widget.reviews)
    ? widget.reviews
    : Array.isArray(root.reviews)
      ? root.reviews
      : [];

  const reviews: FeaturableReview[] = [];
  for (let i = 0; i < rawReviews.length; i++) {
    const entry = rawReviews[i];
    if (typeof entry !== "object" || entry === null) continue;
    const r = entry as Record<string, unknown>;
    const author =
      typeof r.author === "object" && r.author !== null
        ? (r.author as Record<string, unknown>)
        : typeof r.reviewer === "object" && r.reviewer !== null
          ? (r.reviewer as Record<string, unknown>)
          : null;

    const rating = parseRating(r.rating ?? r.starRating);
    if (rating === null) continue;

    const id = str(r.id) ?? str(r.reviewId) ?? `review-${i}`;
    const authorName =
      str(author?.name) ??
      str(author?.displayName) ??
      str(r.authorName) ??
      "Google customer";
    const authorPhotoUrl = safeHttpsUrl(
      author?.avatarUrl ?? author?.profile_photo_url ?? author?.profilePhotoUrl ?? r.profilePhotoUrl,
    );
    const text = str(r.text) ?? str(r.comment) ?? "";
    const relativeDate = str(r.relative_date) ?? str(r.relativeDate) ?? null;
    const publishedAt =
      str(r.date) ?? str(r.publishedAt) ?? str(r.createTime) ?? str(r.time) ?? null;

    reviews.push({
      id,
      authorName,
      authorPhotoUrl,
      rating,
      text,
      relativeDate,
      publishedAt,
    });
  }

  const ratingObj =
    typeof widget.rating === "object" && widget.rating !== null
      ? (widget.rating as Record<string, unknown>)
      : null;
  const gbpSummary =
    typeof widget.gbpLocationSummary === "object" && widget.gbpLocationSummary !== null
      ? (widget.gbpLocationSummary as Record<string, unknown>)
      : null;

  const rawAvg = gbpSummary?.rating ?? ratingObj?.average ?? widget.averageRating ?? root.averageRating;
  const computedAvg =
    reviews.length > 0
      ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10
      : 0;
  const averageRating =
    typeof rawAvg === "number" && Number.isFinite(rawAvg) && rawAvg > 0
      ? Math.min(5, Math.max(1, Math.round(rawAvg * 10) / 10))
      : computedAvg;

  const rawTotal = gbpSummary?.reviewsCount ?? ratingObj?.total ?? widget.totalReviewCount ?? root.totalReviewCount;
  const totalReviewCount =
    typeof rawTotal === "number" && Number.isFinite(rawTotal) && rawTotal >= 0
      ? Math.round(rawTotal)
      : reviews.length;

  if (reviews.length === 0 && totalReviewCount === 0) return null;

  const profileUrl =
    safeGoogleUrl(widget.profileUrl ?? root.profileUrl) ?? GOOGLE_MAPS_PROFILE_URL;
  const writeReviewUrl =
    safeGoogleUrl(
      gbpSummary?.writeAReviewUri ??
        widget.writeAReviewUri ??
        widget.writeReviewUrl ??
        root.writeReviewUrl,
    ) ?? profileUrl;

  return {
    averageRating,
    totalReviewCount,
    profileUrl,
    writeReviewUrl,
    reviews,
  };
}

export async function getFeaturableReviews(
  widgetId: string | undefined = process.env.FEATURABLE_WIDGET_ID,
): Promise<FeaturableReviewsData | null> {
  const id = widgetId?.trim();
  if (!id || !WIDGET_ID_RE.test(id)) return null;

  try {
    return await cached(
      `reviews:featurable:${id}`,
      async () => {
        const res = await fetch(
          `https://featurable.com/api/v2/widgets/${encodeURIComponent(id)}`,
          {
            redirect: "follow",
            next: { revalidate: 86400 },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (!res.ok) {
          throw new Error(`Featurable HTTP ${res.status}`);
        }
        const json: unknown = await res.json();
        const parsed = parseFeaturablePayload(json);
        if (!parsed) {
          throw new Error("Featurable payload was empty or malformed");
        }
        lastGood.set(id, parsed);
        return parsed;
      },
      FEATURABLE_CACHE_TTL_MS,
    );
  } catch (e) {
    console.warn("featurable reviews fetch failed", e instanceof Error ? e.message : e);
    return lastGood.get(id) ?? null;
  }
}
