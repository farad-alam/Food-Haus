import Link from "next/link";
import { GoogleReviews } from "@/components/google-reviews";
import {
  getFeaturableReviews,
  type FeaturableReview,
} from "@/lib/featurable-reviews";
import { getReviewsSource } from "@/lib/reviews";

// What pages use (R7.1, R7.7). Prefers Featurable's free server-cached Google
// Reviews JSON API when FEATURABLE_WIDGET_ID is set (custom Food Haus cards,
// 0 client-side Google JS, 0 billing), and falls back to Google Places UI Kit
// when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY + PLACE_ID are configured.

function GoogleMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.02c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.12A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.26A7.2 7.2 0 0 1 4.9 12c0-.78.14-1.54.38-2.26V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.12Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.12c.95-2.85 3.6-4.97 6.72-4.97Z"
      />
    </svg>
  );
}

function Stars({ rating, size = "h-4 w-4" }: { rating: number; size?: string }) {
  const filled = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg
          key={n}
          viewBox="0 0 20 20"
          className={`${size} ${n <= filled ? "fill-amber text-amber" : "fill-white/15 text-white/15"}`}
          aria-hidden="true"
        >
          <path d="M9.05 2.93c.3-.92 1.6-.92 1.9 0l1.29 3.96a1 1 0 0 0 .95.69h4.16c.97 0 1.37 1.24.59 1.81l-3.37 2.45a1 1 0 0 0-.36 1.12l1.29 3.96c.3.92-.76 1.69-1.54 1.12l-3.37-2.45a1 1 0 0 0-1.18 0l-3.37 2.45c-.78.57-1.84-.2-1.54-1.12l1.29-3.96a1 1 0 0 0-.36-1.12L2.06 9.39c-.78-.57-.38-1.81.59-1.81h4.16a1 1 0 0 0 .95-.69l1.29-3.96Z" />
        </svg>
      ))}
    </span>
  );
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "G";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });

function formatReviewDate(r: FeaturableReview): string | null {
  if (r.relativeDate) return r.relativeDate;
  if (!r.publishedAt) return null;
  const d = new Date(r.publishedAt);
  if (Number.isNaN(d.getTime())) return null;
  return monthFmt.format(d);
}

/** Star rating, review count and recent reviews: the home page block. */
export async function ReviewsBlock() {
  const featurable = await getFeaturableReviews();
  if (featurable) {
    const written = featurable.reviews.filter((r) => r.text.length > 0);
    const display = (written.length > 0 ? written : featurable.reviews).slice(0, 6);

    return (
      <section aria-labelledby="reviews-h" data-reviews="featurable">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.14em] text-amber">
              <GoogleMark className="h-4 w-4" />
              <span>Google Reviews</span>
            </p>
            <h2 id="reviews-h" className="mt-1.5 font-display text-3xl uppercase leading-none text-white sm:text-4xl lg:text-5xl">
              What customers say
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-2.5 text-sm">
              <span className="font-display text-2xl leading-none text-white sm:text-3xl">
                {featurable.averageRating.toFixed(1)}
              </span>
              <Stars rating={featurable.averageRating} size="h-5 w-5" />
              <span className="text-neutral-300">
                Based on <strong className="text-white">{featurable.totalReviewCount}</strong> Google reviews
              </span>
            </div>
          </div>

          <a
            href={featurable.writeReviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary !min-h-[44px] !rounded-full !px-5 text-sm shadow-[0_8px_22px_rgba(244,123,32,0.28)]"
          >
            Leave a review on Google →
          </a>
        </div>

        {display.length > 0 && (
          <ul className="-mx-2 mt-6 flex snap-x gap-3.5 overflow-x-auto px-2 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0">
            {display.map((r) => {
              const dateLabel = formatReviewDate(r);
              return (
                <li
                  key={r.id}
                  className="flex w-[84%] shrink-0 snap-start flex-col gap-3 rounded-2xl border border-white/10 bg-surface p-5 md:w-auto"
                >
                  <div className="flex items-center gap-3">
                    {r.authorPhotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Google reviewer avatar
                      <img
                        src={r.authorPhotoUrl}
                        alt=""
                        width={36}
                        height={36}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-white/15"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/20 text-xs font-extrabold text-brand ring-1 ring-brand/40"
                      >
                        {initialsOf(r.authorName)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{r.authorName}</p>
                      {dateLabel && <p className="text-xs text-muted">{dateLabel}</p>}
                    </div>
                    <GoogleMark className="h-4 w-4 shrink-0 opacity-85" />
                  </div>

                  <Stars rating={r.rating} />

                  {r.text ? (
                    <p className="line-clamp-5 text-sm leading-relaxed text-neutral-200">
                      &ldquo;{r.text}&rdquo;
                    </p>
                  ) : (
                    <p className="text-xs italic text-muted">Rated {r.rating} stars on Google Maps</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-neutral-400">
          <p>Reviews synced automatically from Google Maps.</p>
          <a
            href={featurable.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-brand no-underline hover:underline"
          >
            Read all {featurable.totalReviewCount} reviews on Google →
          </a>
        </div>
      </section>
    );
  }

  const source = getReviewsSource();
  if (source.kind === "none") return null;
  return <GoogleReviews apiKey={source.apiKey} placeId={source.placeId} writeReviewUrl={source.writeReviewUrl} variant="full" />;
}

/** A small rating badge: the menu page. */
export async function ReviewsBadge({ variant = "default" }: { variant?: "default" | "hero" } = {}) {
  const featurable = await getFeaturableReviews();
  if (featurable) {
    if (variant === "hero") {
      return (
        <a
          href="#reviews"
          className="inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3.5 py-1.5 text-xs font-bold text-white no-underline backdrop-blur-md transition hover:border-amber/60 hover:bg-black/70 sm:min-h-[42px] sm:px-4 sm:text-sm"
        >
          <GoogleMark className="h-4 w-4 shrink-0" />
          <Stars rating={featurable.averageRating} size="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span className="font-extrabold text-white">{featurable.averageRating.toFixed(1)}</span>
          <span className="truncate text-neutral-300">
            ({featurable.totalReviewCount} Google reviews)
          </span>
          <span aria-hidden="true" className="shrink-0 text-amber">→</span>
        </a>
      );
    }

    return (
      <Link
        href="/#reviews"
        className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-bold text-text no-underline transition hover:border-brand"
      >
        <GoogleMark className="h-4 w-4 shrink-0" />
        <Stars rating={featurable.averageRating} size="h-3.5 w-3.5" />
        <span>{featurable.averageRating.toFixed(1)}</span>
        <span className="text-muted">({featurable.totalReviewCount} Google reviews)</span>
      </Link>
    );
  }

  const source = getReviewsSource();
  if (source.kind === "none") return null;
  return <GoogleReviews apiKey={source.apiKey} placeId={source.placeId} writeReviewUrl={source.writeReviewUrl} variant="badge" />;
}
