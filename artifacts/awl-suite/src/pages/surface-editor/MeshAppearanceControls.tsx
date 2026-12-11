/** Shared by the studio toolbar and cube packing workspace. Width is in pixels. */
export default function MeshAppearanceControls({
  color,
  width,
  onColorChange,
  onWidthChange,
}: {
  color: string;
  width: number;
  onColorChange: (color: string) => void;
  onWidthChange: (width: number) => void;
}) {
  return <>
    <label className="surface-tool-color">
      Mesh
      <input type="color" aria-label="Mesh line color" value={color}
        onChange={(event) => onColorChange(event.currentTarget.value)} />
    </label>
    <label className="surface-tool-width">
      <span>Line</span>
      <input type="range" aria-label="Mesh line width" min="0.25" max="111" step="0.25"
        value={width} onChange={(event) => onWidthChange(Number(event.currentTarget.value))} />
      <output>{width.toFixed(2)} px</output>
    </label>
  </>;
}
