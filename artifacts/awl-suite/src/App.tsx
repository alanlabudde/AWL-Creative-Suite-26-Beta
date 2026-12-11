import { lazy, Suspense, Component, ReactNode, useEffect, useState, useRef } from "react";
import { Switch, Route, useLocation, Router as WouterRouter } from "wouter";
import { getRouteMeta } from "@/lib/routeMeta";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { LoadingScreen } from "@/components/loading-screen";

const Home              = lazy(() => import("@/pages/home"));
const ConwayWay         = lazy(() => import("@/pages/conway-way"));
const Licenses          = lazy(() => import("@/pages/licenses"));
const RaindropGenerator = lazy(() => import("@/pages/raindrop-generator"));
const App2              = lazy(() => import("@/pages/app-2"));
const App3              = lazy(() => import("@/pages/app-3"));
const App3Static        = lazy(() => import("@/pages/app-3-static"));
const App3StaticV2      = lazy(() => import("@/pages/app-3-static-v2"));
const App3StaticV3      = lazy(() => import("@/pages/app-3-static-v3"));
const App4              = lazy(() => import("@/pages/app-4"));
const App5              = lazy(() => import("@/pages/app-5"));
const App6              = lazy(() => import("@/pages/app-6"));
const FieldPlayground   = lazy(() => import("@/pages/field-playground"));
const ContourHelper     = lazy(() => import("@/pages/contour-helper/contour-helper"));
const App7              = lazy(() => import("@/pages/app-7"));
const App8              = lazy(() => import("@/pages/app-8"));
const App9              = lazy(() => import("@/pages/app-9"));
const App10             = lazy(() => import("@/pages/app-10"));
const App11             = lazy(() => import("@/pages/app-11"));
const App12             = lazy(() => import("@/pages/app-12"));
const App13             = lazy(() => import("@/pages/app-13"));
const App14             = lazy(() => import("@/pages/app-14"));
const App15             = lazy(() => import("@/pages/app-15"));
const App16             = lazy(() => import("@/pages/app-16"));
const App17             = lazy(() => import("@/pages/app-17"));
const App18             = lazy(() => import("@/pages/app-18"));
const App19             = lazy(() => import("@/pages/app-19"));
const App20             = lazy(() => import("@/pages/app-20"));
const App21             = lazy(() => import("@/pages/app-21"));
const App23             = lazy(() => import("@/pages/app-23"));
const App24             = lazy(() => import("@/pages/app-24"));
const App25             = lazy(() => import("@/pages/app-25"));
const App26             = lazy(() => import("@/pages/app-26"));
const App27             = lazy(() => import("@/pages/app-27"));
const App28             = lazy(() => import("@/pages/app-28"));
const App29             = lazy(() => import("@/pages/app-29"));
const App30             = lazy(() => import("@/pages/app-30"));
const App31             = lazy(() => import("@/pages/app-31"));
const App32             = lazy(() => import("@/pages/app-32"));
const App33             = lazy(() => import("@/pages/app-33"));
const App34             = lazy(() => import("@/pages/app-34"));
const App35             = lazy(() => import("@/pages/app-35"));
const App36             = lazy(() => import("@/pages/app-36"));
const App37             = lazy(() => import("@/pages/app-37"));
const App38             = lazy(() => import("@/pages/app-38"));
const App39             = lazy(() => import("@/pages/app-39"));
const App40             = lazy(() => import("@/pages/app-40"));
const ToroidalSurfaceEditor = lazy(() => import("@/pages/surface-editor"));
const FlyingWorld = lazy(() => import("@/pages/flying-world"));
const HolographicAutomata = lazy(() => import("@/pages/holographic-automata"));
const FluidPaint = lazy(() => import("@/pages/fluid-paint"));
const CrystalSingingBowls = lazy(() => import("@/pages/crystal-singing-bowls"));
const IsohedralDemo = lazy(() => import("@/pages/isohedral-demo"));
const ZZFXMOD26 = lazy(() => import("@/pages/zzfxmod26"));
const NotFound          = lazy(() => import("@/pages/not-found"));

// Error boundary — catches failed lazy imports (e.g. from a proxy blip) and
// auto-retries silently up to 3 times before showing a manual-reload screen.
// Resets automatically when the route changes so a broken app doesn't stay
// stuck after navigating away and back.
class LazyErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { hasError: boolean; retryCount: number; lastKey: string; errorMsg: string }
> {
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(props: { children: ReactNode; resetKey: string }) {
    super(props);
    this.state = { hasError: false, retryCount: 0, lastKey: props.resetKey, errorMsg: "" };
  }

  static getDerivedStateFromError(err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { hasError: true, errorMsg: msg };
  }

  // Reset when the route changes
  static getDerivedStateFromProps(
    props: { resetKey: string },
    state: { hasError: boolean; retryCount: number; lastKey: string },
  ) {
    if (state.lastKey !== props.resetKey) {
      return { hasError: false, retryCount: 0, lastKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch() {
    // After 3 fast retries, try a full page reload once.
    // A stale chunk hash (404 after redeploy) can't be fixed by retrying the
    // same import() — a reload fetches fresh HTML with correct hash references.
    if (this.state.retryCount === 3) {
      // sessionStorage reloads counter — resets whenever the PWA/tab is closed.
      // Allows up to 2 auto-reloads per session so transient startup-window 404s
      // self-heal, without creating an infinite reload loop.
      const count = parseInt(sessionStorage.getItem('awl_r') || '0', 10);
      if (count < 2) {
        sessionStorage.setItem('awl_r', String(count + 1));
        window.location.reload();
        return;
      }
    }
    // Auto-retry up to 6 times with capped increasing delays (800ms → max 4s)
    if (this.state.retryCount < 6) {
      const delay = Math.min(800 * (this.state.retryCount + 1), 4000);
      this.retryTimer = setTimeout(() => {
        this.setState(s => ({ hasError: false, retryCount: s.retryCount + 1 }));
      }, delay);
    }
  }

  componentWillUnmount() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  render() {
    if (this.state.hasError) {
      // Still auto-retrying — show the normal loading screen
      if (this.state.retryCount < 6) return <LoadingScreen />;
      // All retries exhausted — show manual reload option
      return (
        <div style={{
          position: "fixed", inset: 0, background: "#0f172a",
          display: "flex", flexDirection: "column", alignItems: "center",
          justifyContent: "center", gap: "16px", fontFamily: "Inter, sans-serif",
        }}>
          <div style={{ color: "#e2e8f0", fontSize: "18px", fontWeight: 600 }}>
            Failed to load
          </div>
          <div style={{ color: "#94a3b8", fontSize: "13px" }}>
            A module couldn't be fetched after 6 attempts.
          </div>
          {this.state.errorMsg ? (
            <div style={{
              color: "#64748b", fontSize: "11px", fontFamily: "monospace",
              maxWidth: "340px", textAlign: "center", wordBreak: "break-word",
              padding: "8px 12px", background: "#1e293b", borderRadius: "4px",
            }}>
              {this.state.errorMsg}
            </div>
          ) : null}
          <button
            onClick={() => window.location.reload()}
            style={{
              marginTop: "8px", padding: "10px 24px", background: "#f59e0b",
              color: "#0f172a", border: "none", borderRadius: "6px",
              fontSize: "14px", fontWeight: 600, cursor: "pointer",
            }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline  = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online',  goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online',  goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      data-testid="banner-offline"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 99999,
        background: '#1c1917', borderBottom: '1px solid #44403c',
        color: '#d6d3d1', fontSize: '12px', fontFamily: 'Inter, sans-serif',
        padding: '6px 16px', textAlign: 'center', letterSpacing: '0.02em',
      }}
    >
      Offline — running from cache. App 17 (Shoutbox) unavailable.
    </div>
  );
}

function MetaUpdater() {
  const [location] = useLocation();
  useEffect(() => {
    const { title, description } = getRouteMeta(location);
    document.title = title;
    let el = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (el) el.setAttribute("content", description);
    let ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", title);
    let ogDesc = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute("content", description);
    let twTitle = document.querySelector<HTMLMetaElement>('meta[name="twitter:title"]');
    if (twTitle) twTitle.setAttribute("content", title);
    let twDesc = document.querySelector<HTMLMetaElement>('meta[name="twitter:description"]');
    if (twDesc) twDesc.setAttribute("content", description);
  }, [location]);
  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/conway-way" component={ConwayWay} />
      <Route path="/licenses" component={Licenses} />
      <Route path="/raindrop-generator" component={RaindropGenerator} />
      <Route path="/app-2" component={App2} />
      <Route path="/app-3" component={App3} />
      <Route path="/app-3-static" component={App3Static} />
      <Route path="/app-3-static-v2" component={App3StaticV2} />
      <Route path="/app-3-static-v3" component={App3StaticV3} />
      <Route path="/app-4" component={App4} />
      <Route path="/app-5" component={App5} />
      <Route path="/app-6" component={App6} />
      <Route path="/field-playground" component={FieldPlayground} />
      <Route path="/contour-helper" component={ContourHelper} />
      <Route path="/app-7" component={App7} />
      <Route path="/app-8" component={App8} />
      <Route path="/app-9" component={App9} />
      <Route path="/app-10" component={App10} />
      <Route path="/app-11" component={App11} />
      <Route path="/app-12" component={App12} />
      <Route path="/app-13" component={App13} />
      <Route path="/app-14" component={App14} />
      <Route path="/app-15" component={App15} />
      <Route path="/app-16" component={App16} />
      <Route path="/app-17" component={App17} />
      <Route path="/app-18" component={App18} />
      <Route path="/app-19" component={App19} />
      <Route path="/app-20" component={App20} />
      <Route path="/app-21" component={App21} />
      <Route path="/app-23" component={App23} />
      <Route path="/app-24" component={App24} />
      <Route path="/app-25" component={App25} />
      <Route path="/app-26" component={App26} />
      <Route path="/app-27" component={App27} />
      <Route path="/app-28" component={App28} />
      <Route path="/app-29" component={App29} />
      <Route path="/app-30" component={App30} />
      <Route path="/app-31" component={App31} />
      <Route path="/app-32" component={App32} />
      <Route path="/app-33" component={App33} />
      <Route path="/app-34" component={App34} />
      <Route path="/app-35" component={App35} />
      <Route path="/app-36" component={App36} />
      <Route path="/app-37" component={App37} />
      <Route path="/app-38" component={App38} />
      <Route path="/app-39" component={App39} />
      <Route path="/app-40" component={App40} />
      <Route path="/dini-surface-editor" component={ToroidalSurfaceEditor} />
      <Route path="/flying-world" component={FlyingWorld} />
      <Route path="/holographic-automata" component={HolographicAutomata} />
      <Route path="/fluid-paint" component={FluidPaint} />
      <Route path="/crystal-singing-bowls" component={CrystalSingingBowls} />
      <Route path="/isohedral-demo" component={IsohedralDemo} />
      <Route path="/zzfxmod26" component={ZZFXMOD26} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppInner() {
  const [location] = useLocation();
  const isEmbedded = typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("embedded") === "1";
  const [minimumLoading, setMinimumLoading] = useState(!isEmbedded);

  // Warm up the App 36 chunk while the user is on the home page so it's
  // already cached when they tap the link — avoids the startup-window 404.
  useEffect(() => {
    if (location === '/') {
      const id = setTimeout(() => {
        import('@/pages/app-36').catch(() => {/* ignore — just a preload hint */});
      }, 2000);
      return () => clearTimeout(id);
    }
  }, [location]);

  // Keep the beta loading image visible long enough to read on startup,
  // but never delay embedded workbench iframes.
  useEffect(() => {
    if (isEmbedded) return;
    const id = window.setTimeout(() => setMinimumLoading(false), 3000);
    return () => window.clearTimeout(id);
  }, [isEmbedded]);

  const suspenseFallback = isEmbedded
    ? <div style={{ width: "100%", height: "100vh", background: "#0c1724" }} />
    : <LoadingScreen />;

  return (
    <>
      <OfflineBanner />
      <Toaster position="top-center" />
      <MetaUpdater />
      {minimumLoading ? (
        <LoadingScreen />
      ) : (
        <LazyErrorBoundary resetKey={location}>
          <Suspense fallback={suspenseFallback}>
            <Router />
          </Suspense>
        </LazyErrorBoundary>
      )}
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <AppInner />
      </WouterRouter>
    </QueryClientProvider>
  );
}

export default App;
