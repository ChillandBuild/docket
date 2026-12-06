"use client";

import { useLiveVerdict } from "~~/hooks/docket/useDocket";
import { fmtUsd } from "~~/utils/docket/format";

/** The one hard fact on the first screen, from the same live read as the verdict card. */
export const HeroFact = () => {
  const { data: v, fromSnapshot } = useLiveVerdict();
  const bad = v?.tokens.find(t => t.tokenId !== v.docketBuys);
  const good = v?.tokens.find(t => t.tokenId === v.docketBuys);
  if (!bad || !good) return null;
  return (
    <p className="mono m-0 max-w-xl border-l-2 border-primary pl-3 text-xs leading-relaxed text-base-content/70">
      {fromSnapshot ? "Recorded Dec 5" : "Right now"}: {bad.symbol} trades at {fmtUsd(bad.priceUsd)} and {good.symbol} at{" "}
      {fmtUsd(good.priceUsd)}. Both call themselves &ldquo;{good.name}&rdquo;.
    </p>
  );
};
