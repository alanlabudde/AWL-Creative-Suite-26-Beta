import { HomeButton } from "@/components/home-button";
import { Button } from "@/components/ui/button";
import { Lightbulb, Megaphone } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";

const ADVICE_ITEMS = [
  "Take breaks every hour to rest your eyes",
  "Stay hydrated - drink water throughout the day",
  "Practice deep breathing for instant calm",
  "Get outside for natural sunlight exposure",
  "Move your body - stretch or take a walk",
  "Eat something nutritious and balanced",
  "Do something creative for mental clarity",
  "Call someone you care about",
  "Clean your workspace for better focus",
  "Try meditation for 5 minutes",
];

const ADS_ITEMS = [
  "Check out our new digital tools collection",
  "Explore creative apps designed for you",
  "Discover generative art possibilities",
  "Try our latest interactive experiences",
  "Join our creative community today",
  "Upgrade your creative workflow now",
  "Unlock premium features for artists",
  "Learn new techniques with our guides",
  "Get inspired by community creations",
  "Save your favorite patterns instantly",
];

const TILING_ITEMS = [
  {
    text: "Yes you can make square tiles here, but I don't have the money to develop it like the iOS app ",
    linkText: "Rep-Tile",
    linkUrl: "https://apps.apple.com/app/id6461215641",
    suffix: " has done, I advise you use that to see your tiles, large and small.",
  },
  "Segment 2 - Tiling message here",
  "Segment 3 - Tiling message here",
  "Segment 4 - Tiling message here",
  "Segment 5 - Tiling message here",
];

type AdviceMessage = string | { 
  text: string; 
  linkText: string; 
  linkUrl: string; 
  suffix?: string;
  linkText2?: string;
  linkUrl2?: string;
  suffix2?: string;
};

export default function App13() {
  const [displayedAdvice, setDisplayedAdvice] = useState<AdviceMessage | null>(null);
  const [displayedAd, setDisplayedAd] = useState<string | null>(null);
  const [tilingIndex, setTilingIndex] = useState(0);

  const getRandomAdvice = () => {
    const random = ADVICE_ITEMS[Math.floor(Math.random() * ADVICE_ITEMS.length)];
    setDisplayedAdvice(random);
    setDisplayedAd(null);
  };

  const getRandomAd = () => {
    const random = ADS_ITEMS[Math.floor(Math.random() * ADS_ITEMS.length)];
    setDisplayedAd(random);
    setDisplayedAdvice(null);
  };

  const getTilingMessage = () => {
    const message = TILING_ITEMS[tilingIndex];
    setDisplayedAdvice(message);
    setDisplayedAd(null);
    setTilingIndex((tilingIndex + 1) % TILING_ITEMS.length);
  };

  const getRepTileAd = () => {
    const repTileMessage: AdviceMessage = {
      text: "Download ",
      linkText: "Rep-Tile",
      linkUrl: "https://apps.apple.com/app/id6461215641",
      suffix: " for iOS to create amazing square tiles!",
    };
    setDisplayedAdvice(repTileMessage);
    setDisplayedAd(null);
  };

  const getMatchColorAd = () => {
    const matchColorMessage: AdviceMessage = {
      text: "Try ",
      linkText: "match color, AI",
      linkUrl: "https://apps.apple.com/us/app/matchcolors-ai/id1452475491",
      suffix: " for perfect color matching!",
    };
    setDisplayedAdvice(matchColorMessage);
    setDisplayedAd(null);
  };

  const getColorShiftingMessage = () => {
    const colorShiftingMessage: AdviceMessage = {
      text: "it's probably worth the $10 for the pro version to be able to use your own favorite photographs as a type of color palette for your creations here.... I apologize for the color variations. You can create here are not necessarily all that good.... so therefore, I recommend ",
      linkText: "match color",
      linkUrl: "https://apps.apple.com/us/app/matchcolors-ai/id1452475491",
      suffix: "",
    };
    setDisplayedAdvice(colorShiftingMessage);
    setDisplayedAd(null);
  };

  const getPhotoComposingMessage = () => {
    const photoComposingMessage: AdviceMessage = {
      text: "four attempting double negatives and such and silhouette, etc. try snap seed I believe it's still free. Here is the link.",
      linkText: "snap seed",
      linkUrl: "https://apps.apple.com/us/app/snapseed-photo-editor/id439438619",
      suffix: "",
    };
    setDisplayedAdvice(photoComposingMessage);
    setDisplayedAd(null);
  };

  const getSnapSeedAd = () => {
    const snapSeedMessage: AdviceMessage = {
      text: "Download ",
      linkText: "Snapseed",
      linkUrl: "https://apps.apple.com/us/app/snapseed-photo-editor/id439438619",
      suffix: " for free professional photo editing!",
    };
    setDisplayedAdvice(snapSeedMessage);
    setDisplayedAd(null);
  };

  const getWallpaperGroupsMessage = () => {
    const wallpaperGroupsMessage: AdviceMessage = {
      text: "You are lucky to get the square tiling. You can always input it into a ",
      linkText: "kaleidoscope",
      linkUrl: "https://apps.apple.com/us/app/kaleidomatic/id551707002",
      suffix: " I guess or another tiling program I don't know about yet or one like ",
      linkText2: "iOrnament Pro",
      linkUrl2: "https://apps.apple.com/us/app/iornament-pro-art-fun-calm/id1486296752",
      suffix2: " premium is only $6.99",
    };
    setDisplayedAdvice(wallpaperGroupsMessage);
    setDisplayedAd(null);
  };

  const getIornKaleidoAd = () => {
    const iornKaleidoMessage: AdviceMessage = {
      text: "Check out ",
      linkText: "iOrnament Pro",
      linkUrl: "https://apps.apple.com/us/app/iornament-pro-art-fun-calm/id1486296752",
      suffix: " and ",
      linkText2: "Kaleidomatic",
      linkUrl2: "https://apps.apple.com/us/app/kaleidomatic/id551707002",
      suffix2: " for amazing tiling patterns!",
    };
    setDisplayedAdvice(iornKaleidoMessage);
    setDisplayedAd(null);
  };

  const getFacebookGroupAd = () => {
    const groupName = "Mathematical tiling.~ai";
    const facebookGroupMessage: AdviceMessage = {
      text: "Search Facebook for: ",
      linkText: groupName,
      linkUrl: "https://www.facebook.com/groups/840619224994874/?ref=share_group_link",
      suffix: " - then click the copy button below to copy the name to your clipboard.",
    };
    setDisplayedAdvice(facebookGroupMessage);
    setDisplayedAd(null);
  };

  const copyGroupName = () => {
    const groupName = "Mathematical tiling.~ai";
    navigator.clipboard.writeText(groupName).then(() => {
      // Show brief success feedback
      const originalAdvice = displayedAdvice;
      setDisplayedAdvice("✓ Group name copied to clipboard!");
      setTimeout(() => {
        setDisplayedAdvice(originalAdvice);
      }, 2000);
    }).catch(() => {
      console.error("Failed to copy");
    });
  };

  return (
    <div className="relative w-full h-screen bg-slate-900 overflow-y-auto flex flex-col items-center justify-start md:justify-center pt-2 md:pt-0">
      {/* Home Button */}
      <HomeButton />

      {/* Main Content */}
      <div className="z-10 flex flex-col items-center justify-start gap-2 md:gap-6 px-2 md:px-4 py-2 md:py-0 w-full max-w-2xl">
        {/* Title */}
        <h1 className="text-lg md:text-2xl font-bold text-white text-center">Ads & Advice</h1>

        {/* Display Area */}
        <div className="w-full min-h-16 md:min-h-20 bg-slate-800 rounded-lg border border-slate-700 p-2 md:p-4 flex items-center justify-center overflow-y-auto max-h-32 md:max-h-48">
          {displayedAdvice && typeof displayedAdvice === 'string' && (
            <p className="text-xs md:text-sm text-emerald-400 text-center font-semibold break-words">
              💡 {displayedAdvice}
            </p>
          )}
          {displayedAdvice && typeof displayedAdvice === 'object' && (
            <p className="text-xs md:text-sm text-emerald-400 text-center font-semibold break-words">
              💡 {displayedAdvice.text}
              <a
                href={displayedAdvice.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-orange-400 underline hover:text-orange-300 transition-colors"
              >
                {displayedAdvice.linkText}
              </a>
              {displayedAdvice.suffix}
              {displayedAdvice.linkText2 && (
                <>
                  <a
                    href={displayedAdvice.linkUrl2}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-orange-400 underline hover:text-orange-300 transition-colors"
                  >
                    {displayedAdvice.linkText2}
                  </a>
                  {displayedAdvice.suffix2}
                </>
              )}
            </p>
          )}
          {displayedAd && (
            <p className="text-xs md:text-base text-blue-400 text-center font-semibold break-words">
              📢 {displayedAd}
            </p>
          )}
          {!displayedAdvice && !displayedAd && (
            <p className="text-xs md:text-sm text-slate-400 text-center">
              Click a button to get advice or see an announcement
            </p>
          )}
        </div>

        {/* Button Rows */}
        <div className="flex flex-col gap-1 md:gap-2 items-center w-full">
          {/* Row 1 */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1">
            <Button
              onClick={getRandomAdvice}
              size="sm"
              className="bg-slate-700 hover:bg-slate-600 text-white text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-advice-1"
            >
              <Lightbulb className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">canned advice</span>
              <span className="sm:hidden">advice</span>
            </Button>
            <Button
              onClick={getRandomAd}
              size="sm"
              className="bg-slate-950 hover:bg-slate-900 text-orange-400 text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-ads-1"
            >
              <Megaphone className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              me,me,me
            </Button>
          </div>

          {/* Row 2 */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1">
            <Button
              onClick={getTilingMessage}
              size="sm"
              className="bg-slate-700 hover:bg-slate-600 text-white text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-advice-2"
            >
              <Lightbulb className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              tiling
            </Button>
            <Button
              onClick={getRepTileAd}
              size="sm"
              className="bg-slate-950 hover:bg-slate-900 text-orange-400 text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-ads-2"
            >
              <Megaphone className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">REP – TILE ad</span>
              <span className="sm:hidden">REP-TILE</span>
            </Button>
          </div>

          {/* Row 3 */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1">
            <Button
              onClick={getColorShiftingMessage}
              size="sm"
              className="bg-slate-700 hover:bg-slate-600 text-white text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-advice-3"
            >
              <Lightbulb className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">color shifting & pallets</span>
              <span className="sm:hidden">color shift</span>
            </Button>
            <Button
              onClick={getMatchColorAd}
              size="sm"
              className="bg-slate-950 hover:bg-slate-900 text-orange-400 text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-ads-3"
            >
              <Megaphone className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">match color, AD</span>
              <span className="sm:hidden">match</span>
            </Button>
          </div>

          {/* Row 4 */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1">
            <Button
              onClick={getPhotoComposingMessage}
              size="sm"
              className="bg-slate-700 hover:bg-slate-600 text-white text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-advice-4"
            >
              <Lightbulb className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">photo composing</span>
              <span className="sm:hidden">photo</span>
            </Button>
            <Button
              onClick={getSnapSeedAd}
              size="sm"
              className="bg-slate-950 hover:bg-slate-900 text-orange-400 text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-ads-4"
            >
              <Megaphone className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">snap seed ad</span>
              <span className="sm:hidden">snap</span>
            </Button>
          </div>

          {/* Row 5 */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1">
            <Button
              onClick={getWallpaperGroupsMessage}
              size="sm"
              className="bg-slate-700 hover:bg-slate-600 text-white text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-advice-5"
            >
              <Lightbulb className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">17 wallpaper groups!!!</span>
              <span className="sm:hidden">wallpaper</span>
            </Button>
            <Button
              onClick={getIornKaleidoAd}
              size="sm"
              className="bg-slate-950 hover:bg-slate-900 text-orange-400 text-xs px-2 md:px-3 py-1 flex-1 min-w-fit md:flex-none"
              data-testid="button-ads-5"
            >
              <Megaphone className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span className="hidden sm:inline">IORN pro & Kaleido Matic ads</span>
              <span className="sm:hidden">IORN ads</span>
            </Button>
          </div>

          {/* Row 6 */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1">
            <Button
              onClick={getFacebookGroupAd}
              size="sm"
              className="bg-slate-950 hover:bg-slate-900 text-orange-400 text-xs px-2 md:px-3 py-1"
              data-testid="button-ads-6"
            >
              <Megaphone className="w-3 md:w-4 h-3 md:h-4 mr-1" />
              <span>math tiling & ai</span>
            </Button>
          </div>

          {/* Row 6b - Copy Button */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1">
            <Button
              onClick={copyGroupName}
              size="sm"
              className="bg-slate-700 hover:bg-slate-600 text-white text-xs px-2 md:px-3 py-1"
              data-testid="button-copy-group-name"
            >
              <span className="text-xs">copy tiling group name FB</span>
            </Button>
          </div>

          {/* Row 7 - Future Pro Button */}
          <div className="flex gap-2 md:gap-3 flex-wrap justify-center w-full px-1 pt-4">
            <Link href="/app-14">
              <Button
                size="sm"
                className="bg-orange-400 hover:bg-orange-300 text-white text-xs px-2 md:px-3 py-1"
                data-testid="button-future-pro"
              >
                <span className="text-xs font-bold">future Pro</span>
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
