import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Home, Radio } from "lucide-react";
import { StaticNoiseCanvas } from "@/components/static-noise-canvas";

export default function App3Static() {
  return (
    <div className="relative h-screen w-screen bg-black">
      {/* Home Button - Top Center */}
      <div className="absolute top-6 left-1/2 transform -translate-x-1/2 z-20 flex gap-3">
        <Link href="/">
          <Button className="bg-slate-500 hover:bg-slate-600 text-white gap-2" data-testid="button-back-home">
            <ArrowLeft className="w-4 h-4" />
            <Home className="w-4 h-4" />
          </Button>
        </Link>
        <Link href="/app-3">
          <Button className="bg-slate-500 hover:bg-slate-600 text-white gap-2" data-testid="button-interlude">
            <Radio className="w-4 h-4" />
            the Interlude
          </Button>
        </Link>
        <Link href="/app-3-static-v2">
          <Button className="bg-slate-500 hover:bg-slate-600 text-white gap-2" data-testid="button-static-v2">
            <Radio className="w-4 h-4" />
            static number two
          </Button>
        </Link>
        <Link href="/app-3-static-v3">
          <Button className="bg-slate-500 hover:bg-slate-600 text-white gap-2" data-testid="button-static-v3">
            <Radio className="w-4 h-4" />
            static number three
          </Button>
        </Link>
      </div>

      {/* Static Noise Animation */}
      <StaticNoiseCanvas />
    </div>
  );
}
