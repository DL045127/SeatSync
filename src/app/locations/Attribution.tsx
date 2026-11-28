import { Fragment } from "react";
import { addressAttribution } from "../../locations/attribution.ts";

export function Attribution({ provider, sources }: { provider: string; sources: string[] }) {
  return <>{addressAttribution(provider, sources).map(({ text, href, prefix }, index) => (
    <Fragment key={index}>
      {index > 0 && " · "}
      {prefix}{href ? <a href={href}>{text}</a> : text}
    </Fragment>
  ))}</>;
}
