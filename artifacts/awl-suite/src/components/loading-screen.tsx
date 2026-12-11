import { useEffect, useState } from "react";
import loadingImage from "@assets/IMG_2295_1787166024236.png";

export function LoadingScreen() {
  const [progress, setProgress] = useState(8);

  useEffect(() => {
    const steps = [
      { target: 25, delay: 80 },
      { target: 50, delay: 180 },
      { target: 72, delay: 350 },
      { target: 88, delay: 600 },
      { target: 96, delay: 900 },
    ];

    let current = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];

    steps.forEach(({ target, delay }) => {
      const t = setTimeout(() => {
        setProgress(target);
        current = target;
      }, delay);
      timers.push(t);
    });

    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "#0f172a",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "24px",
        zIndex: 9999,
      }}
    >
      <img
        src={loadingImage}
        alt=""
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: "center",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(5, 8, 18, 0.28)",
        }}
      />
      <div style={{ textAlign: "center", color: "#94a3b8", fontFamily: "Inter, sans-serif" }}>
        <div style={{ fontSize: "22px", fontWeight: 600, color: "#e2e8f0", marginBottom: "6px", letterSpacing: "0.04em" }}>
          AWL Creative Suite
        </div>
        <div style={{ fontSize: "13px", opacity: 0.6 }}>Loading tools…</div>
      </div>

      <div
        style={{
          width: "220px",
          height: "3px",
          background: "#1e293b",
          borderRadius: "2px",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${progress}%`,
            background: "linear-gradient(90deg, #f59e0b, #fb923c)",
            borderRadius: "2px",
            transition: "width 0.35s ease",
          }}
        />
      </div>

      <div style={{ fontSize: "11px", color: "#475569", fontFamily: "Roboto Mono, monospace" }}>
        {progress}%
      </div>
    </div>
  );
}
