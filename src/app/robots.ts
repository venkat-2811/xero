import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/owner/signup"], disallow: ["/admin", "/api/", "/o/", "/owner/", "/share", "/upi-test"] },
    sitemap: "https://xero.fndora.com/sitemap.xml",
  };
}
