import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { HomeButton } from "@/components/home-button";
import { Play } from "lucide-react";

export default function App2() {
  return (
    <div className="h-screen w-screen flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950">
      <HomeButton />

      <div className="text-center space-y-8 max-w-4xl px-4">
        <div className="space-y-2">
          <h1 className="text-4xl font-bold text-white">My YouTube Channel</h1>
        </div>
        
        <div className="pt-8 flex justify-center">
          <div className="w-full max-w-2xl aspect-video rounded-lg overflow-hidden shadow-2xl">
            <iframe
              width="100%"
              height="100%"
              src="https://www.youtube.com/embed/ENNspNXz2Uo"
              title="YouTube video player"
              frameBorder="0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              data-testid="youtube-embed"
            />
          </div>
        </div>

        <div className="pt-8 flex justify-center">
          <a href="https://youtube.com/playlist?list=PLVrW49jt00vfnsMycOHa4BTfusPcVegTB&si=DGnlRQlnkPe7BqVA" target="_blank" rel="noopener noreferrer">
            <Button className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-white" data-testid="button-playlist">
              <Play className="w-4 h-4" />
              View Full Playlist
            </Button>
          </a>
        </div>
        
      </div>
    </div>
  );
}
