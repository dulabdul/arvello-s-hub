import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Freelancer Hub — Personal Command Center",
    short_name: "Freelancer Hub",
    description: "Platform web personal untuk mengelola klien, proyek, invoice, keuangan, dan domain.",
    start_url: "/",
    display: "standalone",
    background_color: "#FDFBF7",
    theme_color: "#3F6212",
    orientation: "portrait-primary",
    scope: "/",
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    categories: ["business", "finance", "productivity"],
  };
}
