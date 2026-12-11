import { useLocation } from "wouter";
import { Home as HomeIcon } from "lucide-react";
import { useState } from "react";
import { stopAllAudio } from "@/lib/separateAudioModule";

export function HomeButton() {
  const [, navigate] = useLocation();
  const [isBlinking, setIsBlinking] = useState(false);

  const handleClick = () => {
    stopAllAudio();
    setIsBlinking(true);
    setTimeout(() => setIsBlinking(false), 600);
    // Navigate after a tiny delay to ensure stopAllAudio completes
    setTimeout(() => {
      navigate('/');
    }, 50);
  };

  return (
    <button
      onClick={handleClick}
      className={`fixed z-40 flex items-center gap-1 md:gap-2 bg-orange-400 hover:bg-orange-300 text-white font-bold rounded-md shadow-2xl shadow-orange-500 transition-all ${
        isBlinking ? "animate-blink-home" : ""
      }
      /* Mobile: smaller, icon only or compact */
      top-2 left-2 p-2 md:p-2 md:px-3 
      /* Icon sizing */
      `}
      data-testid="button-home-nav"
      title="Back to home (panic button - stops all audio)"
    >
      {/* Mobile: icon only, Desktop: AWL + icon */}
      <span className="hidden sm:inline text-xs md:text-sm font-bold">AWL</span>
      <HomeIcon className="w-3.5 h-3.5 md:w-4 md:h-4" />
    </button>
  );
}
