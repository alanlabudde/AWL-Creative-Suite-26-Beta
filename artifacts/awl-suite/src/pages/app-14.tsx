import { HomeButton } from "@/components/home-button";
import { LockOpen } from "lucide-react";
import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export default function App14() {
  const [showDialog, setShowDialog] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);

  useEffect(() => {
    // Show dialog and trigger flash on mount
    setShowDialog(true);
    setIsFlashing(true);
    // Flash for 0.6 seconds, then stop
    const timer = setTimeout(() => {
      setIsFlashing(false);
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  const handleEmailClick = () => {
    const email = "Alabudde@gmail.com";
    setShowEmail(true);
    navigator.clipboard.writeText(email).then(() => {
      setEmailCopied(true);
      setTimeout(() => setEmailCopied(false), 2000);
    });
  };

  return (
    <div className={`relative w-full h-screen bg-slate-900 overflow-hidden flex flex-col items-center justify-center ${isFlashing ? 'animate-screen-flash' : ''}`}>
      {/* Home Button */}
      <HomeButton />

      {/* Main Content */}
      <div className="z-10 flex flex-col items-center justify-center gap-8 px-4">
        {/* Unlocked Lock Icon */}
        <LockOpen className="w-32 h-32 md:w-48 md:h-48 text-orange-400" />

        {/* Text */}
        <h1 className="text-4xl md:text-6xl font-bold text-white text-center">
          FUTURE PRO!
        </h1>
      </div>

      {/* Dialog */}
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="bg-slate-800 border border-slate-700 max-w-md">
          <DialogTitle className="text-white text-lg font-bold">
            FUTURE PRO VERSION
          </DialogTitle>
          <div className="text-emerald-400 text-sm leading-relaxed space-y-4">
            <p>
              I'll do it! I'll do a pro version of the whole AWL sweet if I get enough tips, to keep me in candy.... but! We'll see we'll see.
            </p>
            <p>
              If you email me{" "}
              <button
                onClick={handleEmailClick}
                className="inline text-2xl hover:scale-110 transition-transform cursor-pointer underline animate-heart-flash"
                title="Click to copy email"
              >
                ❤️
              </button>
              {" "}with examples of your work done using my software here then maybe you'll get the password or something that opens up any future pro versions? Maybe maybe, if I think you're cooking with gas.
            </p>
            <p className="text-orange-400 font-semibold">
              Email: {emailCopied ? "✓ Copied!" : "Alabudde@gmail.com"}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
