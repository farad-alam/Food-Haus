import { describe, expect, it } from "vitest";
import { isIndexableSite } from "@/lib/shop";
import { pageMetadata } from "@/lib/seo";
import manifest from "@/app/manifest";

describe("SEO & indexing rules", () => {
  it("blocks indexing on localhost and workers.dev previews", () => {
    expect(isIndexableSite("http://localhost:3000", "preview")).toBe(false);
    expect(isIndexableSite("https://food-haus.demo.workers.dev", "preview")).toBe(false);
    expect(isIndexableSite("https://food-haus.pages.dev", undefined)).toBe(false);
  });

  it("allows indexing on the live custom domain or when APP_ENV=production", () => {
    expect(isIndexableSite("https://www.foodhause.co.uk", "preview")).toBe(true);
    expect(isIndexableSite("https://foodhause.co.uk", undefined)).toBe(true);
    expect(isIndexableSite("https://food-haus.demo.workers.dev", "production")).toBe(true);
  });

  it("sets canonical, OG, Twitter, and robots metadata cleanly", () => {
    const meta = pageMetadata({ title: "Menu", description: "Halal burgers", path: "/menu" });
    expect(meta.alternates?.canonical).toBe("/menu");
    expect(meta.robots).toMatchObject({ index: true, follow: true });

    const noindex = pageMetadata({ title: "Draft", description: "Draft", path: "/privacy", noindex: true });
    expect(noindex.robots).toEqual({ index: false, follow: true });
  });

  it("returns a valid Web App Manifest", () => {
    const m = manifest();
    expect(m.start_url).toBe("/");
    expect(m.icons && m.icons.length).toBeGreaterThan(0);
  });
});
