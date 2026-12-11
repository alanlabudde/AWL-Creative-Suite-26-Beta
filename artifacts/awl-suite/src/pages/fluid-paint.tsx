export default function FluidPaint() {
  return (
    <iframe
      title="Fluid Paint"
      src="/fluid-paint/index.html"
      className="fixed inset-0 h-screen w-screen border-0 bg-black"
      style={{ height: "100dvh" }}
      data-testid="iframe-fluid-paint"
    />
  );
}
