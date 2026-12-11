import { Star } from "lucide-react";
import { getCompassCardinalPositions } from "./flightModels";

interface FlyingWorldCompassProps {
  headingDegrees: number;
}

export default function FlyingWorldCompass({ headingDegrees }: FlyingWorldCompassProps) {
  const heading = ((Number.isFinite(headingDegrees) ? headingDegrees : 0) % 360 + 360) % 360;
  const markers = getCompassCardinalPositions(heading);
  const nearest = markers.reduce((closest, marker) =>
    Math.abs(marker.relativeDegrees) < Math.abs(closest.relativeDegrees) ? marker : closest);

  return (
    <div
      className="fw-compass-ribbon"
      role="img"
      aria-label={`Heading ${nearest.cardinal}, ${Math.round(heading)} degrees`}
    >
      <div className="fw-compass-track" aria-hidden="true" />
      <div className="fw-compass-center-band" aria-hidden="true" />
      <div className="fw-compass-center-tick" aria-hidden="true" />
      {markers.filter(marker => marker.visible).map(marker => {
        const edgeDistance = Math.abs(marker.relativeDegrees);
        const edgeOpacity = 1 - Math.min(1, Math.max(0, (edgeDistance - 65) / 25)) * 0.3;
        const aligned = Math.abs(marker.relativeDegrees) < 2;
        return (
          <span
            className={`fw-compass-marker${aligned ? " is-aligned" : ""}`}
            key={marker.cardinal}
            style={{
              left: `${marker.positionPercent}%`,
              opacity: edgeOpacity,
            }}
            aria-hidden="true"
          >
            <Star className="fw-compass-star" size={23} strokeWidth={1.5} />
            <span className="fw-compass-letter">{marker.cardinal}</span>
          </span>
        );
      })}
    </div>
  );
}
