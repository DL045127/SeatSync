/** Shared provider credits for HTTP responses and linked display. */
export function addressAttribution(provider: string, sources: readonly string[]) {
  const credits: { text: string; prefix?: string; href?: string }[] = [];
  if (provider === "geoapify") {
    credits.push(
      { prefix: "Powered by ", text: "Geoapify", href: "https://www.geoapify.com/" },
      { text: "© OpenStreetMap contributors", href: "https://www.openstreetmap.org/copyright" },
    );
  }
  for (const source of new Set(sources.filter(Boolean))) {
    if (provider === "geoapify" && source === "Geoapify") continue;
    credits.push({ text: source });
  }
  return credits;
}
