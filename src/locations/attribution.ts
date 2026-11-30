/** Shared provider credits for HTTP responses and linked display. */
export function addressAttribution(provider: string, sources: readonly string[]) {
  const credits: { text: string; prefix?: string; href?: string }[] = [];
  if (provider === "geoapify") {
    credits.push(
      { prefix: "Powered by ", text: "Geoapify", href: "https://www.geoapify.com/" },
      { text: "© OpenStreetMap contributors", href: "https://www.openstreetmap.org/copyright" },
    );
  }
  for (const source of sources.filter(Boolean)) {
    if (credits.some(credit => credit.text === source)) continue;
    credits.push({ text: source });
  }
  return credits;
}
