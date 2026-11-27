import type { MetadataRoute } from "next";
import { shop } from "@/lib/shop";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${shop.name} — Halal Burger Takeaway & Delivery in Luton`,
    short_name: shop.name,
    description: shop.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#0b0b0b",
    theme_color: "#0b0b0b",
    icons: [
      { src: "/logo-52.webp", sizes: "52x52", type: "image/webp" },
      { src: "/logo-104.webp", sizes: "104x104", type: "image/webp" },
      { src: "/logo-156.webp", sizes: "156x156", type: "image/webp" },
    ],
  };
}
