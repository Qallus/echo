import { ldJson } from "@/lib/seo";

// Structured data (schema.org JSON-LD) for search engines and AI assistants.
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />;
}
