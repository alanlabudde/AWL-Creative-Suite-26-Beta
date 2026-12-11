import { createPortal } from "react-dom";

type DefaultOneReport = {
  attractorCount: number; baseColor: string; minWidth: number; maxWidth: number;
};

export default function DefaultOneHelp({ report }: { report: DefaultOneReport }) {
  const entries = [
    ["Objects", "8 random circles · budget 8"],
    ["Random sizes", "20–300% of universal size"],
    ["Object colors", `Random mono · 16 · ${report.baseColor}`],
    ["Object opacity", "85%"],
    ["Rocket exhaust", "7%"],
    ["Randomized direction", "55%"],
    ["Mutual gravity", "0%"],
    ["Motion trails", "On · connected lines"],
    ["Variable width", `Speed · ${report.minWidth}–${report.maxWidth}px`],
    ["Size-scaled trails", "On"],
    ["Object-colored trails", "On"],
    ["Trail shading", "Slow: darker · fast: lighter"],
    ["Field sources", `${report.attractorCount} attractors · 1 repeller`],
    ["Attractor influence", "Off"],
    ["Repeller influence", "Off"],
    ["Undo", "Restores previous arrangement"],
  ];
  return createPortal(<section className="tf-default-report" role="status" aria-label="Default 1 settings">
    <div className="tf-default-report-heading">
      <h2>Default 1 applied</h2>
    </div>
    <dl>{entries.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
  </section>, document.body);
}
