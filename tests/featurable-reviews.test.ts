import { describe, expect, it } from "vitest";
import { GOOGLE_MAPS_PROFILE_URL, parseFeaturablePayload } from "@/lib/featurable-reviews";

describe("featurable-reviews parser", () => {
  it("parses Featurable v2 nested widget payload accurately", () => {
    const data = parseFeaturablePayload({
      success: true,
      widget: {
        uuid: "961ca019-8b07-487e-9357-935837e3f7ba",
        rating: { average: 4.6, total: 16 },
        reviews: [
          {
            id: "rev-1",
            rating: 5,
            relative_date: "2 weeks ago",
            date: "2026-12-01T12:00:00Z",
            text: "Best smash burgers in Luton!",
            author: {
              name: "Zainab K.",
              profile_photo_url: "https://lh3.googleusercontent.com/avatar.jpg",
            },
          },
          {
            id: "rev-2",
            rating: "FOUR",
            text: "Hot honey wings were unreal.",
            author: { name: "Ali M.", profile_photo_url: "javascript:alert(1)" },
          },
        ],
      },
    });

    expect(data).not.toBeNull();
    expect(data!.averageRating).toBe(4.6);
    expect(data!.totalReviewCount).toBe(16);
    expect(data!.profileUrl).toBe(GOOGLE_MAPS_PROFILE_URL);
    expect(data!.reviews).toHaveLength(2);
    expect(data!.reviews[0]).toMatchObject({
      id: "rev-1",
      authorName: "Zainab K.",
      authorPhotoUrl: "https://lh3.googleusercontent.com/avatar.jpg",
      rating: 5,
      relativeDate: "2 weeks ago",
    });
    // Non-HTTPS avatar URLs are stripped safely
    expect(data!.reviews[1]).toMatchObject({
      id: "rev-2",
      authorName: "Ali M.",
      authorPhotoUrl: null,
      rating: 4,
    });
  });

  it("parses flat v1-style payload and computes average when omitted", () => {
    const data = parseFeaturablePayload({
      success: true,
      profileUrl: "https://www.google.com/maps/place/Food+Haus",
      reviews: [
        { reviewId: "a", starRating: 5, comment: "Amazing", reviewer: { displayName: "Sam" } },
        { reviewId: "b", starRating: 4, comment: "Very good", reviewer: { displayName: "Tariq" } },
      ],
    });
    expect(data).not.toBeNull();
    expect(data!.averageRating).toBe(4.5);
    expect(data!.totalReviewCount).toBe(2);
    expect(data!.profileUrl).toBe("https://www.google.com/maps/place/Food+Haus");
    expect(data!.reviews.map((r) => r.authorName)).toEqual(["Sam", "Tariq"]);
  });

  it("parses live Featurable v2 gbpLocationSummary + rating.value + author.avatarUrl shape", () => {
    const data = parseFeaturablePayload({
      success: true,
      widget: {
        uuid: "961ca019-8b07-487e-9357-935837e3f7ba",
        gbpLocationSummary: {
          reviewsCount: 16,
          rating: 4.6,
          writeAReviewUri: "https://www.google.com/maps/place/Food+Haus",
        },
        reviews: [
          {
            id: "dffeea77-22c7-4cb9-8442-0df55e2659a4",
            author: {
              name: "John Richardson",
              avatarUrl: "https://lh3.googleusercontent.com/a/avatar123",
            },
            text: "Had food delivered had burger and peri wings, food was lovely",
            rating: { value: 4, max: 5 },
            publishedAt: "2026-12-03T20:20:36.000Z",
          },
        ],
      },
    });
    expect(data).not.toBeNull();
    expect(data!.averageRating).toBe(4.6);
    expect(data!.totalReviewCount).toBe(16);
    expect(data!.profileUrl).toBe("https://www.google.com/maps/place/Food+Haus");
    expect(data!.reviews).toHaveLength(1);
    expect(data!.reviews[0]).toMatchObject({
      authorName: "John Richardson",
      authorPhotoUrl: "https://lh3.googleusercontent.com/a/avatar123",
      rating: 4,
    });
  });

  it("returns null for empty or malformed payloads", () => {
    expect(parseFeaturablePayload(null)).toBeNull();
    expect(parseFeaturablePayload({})).toBeNull();
    expect(parseFeaturablePayload({ widget: { reviews: [] } })).toBeNull();
  });
});
