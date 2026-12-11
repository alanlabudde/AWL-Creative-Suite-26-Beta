import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { HomeButton } from "@/components/home-button";
import { Radio } from "lucide-react";

export default function App3() {
  return (
    <div className="relative w-full h-screen bg-black">
      {/* Home Button - Top Left */}
      <HomeButton />

      {/* Navigation Buttons - Top Center */}
      <div className="absolute top-6 left-1/2 transform -translate-x-1/2 z-10 flex gap-3">
        <Link href="/app-3-static">
          <Button className="bg-slate-500 hover:bg-slate-600 text-white gap-2" data-testid="button-static-noise">
            <Radio className="w-4 h-4" />
            static
          </Button>
        </Link>
        <Link href="/app-3-static-v2">
          <Button className="bg-slate-500 hover:bg-slate-600 text-white gap-2" data-testid="button-static-noise-v2">
            <Radio className="w-4 h-4" />
            static number two
          </Button>
        </Link>
        <Link href="/app-3-static-v3">
          <Button className="bg-slate-500 hover:bg-slate-600 text-white gap-2" data-testid="button-static-noise-v3">
            <Radio className="w-4 h-4" />
            static number three
          </Button>
        </Link>
      </div>

      {/* Fullscreen YouTube Embed */}
      <iframe
        width="100%"
        height="100%"
        src="https://www.youtube.com/embed/fnJDr4bznuo?autoplay=1&fs=1&modestbranding=1"
        title="the Interlude"
        frameBorder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="absolute inset-0"
      />
    </div>
  );
}
