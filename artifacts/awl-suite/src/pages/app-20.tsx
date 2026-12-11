import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useState, useEffect } from "react";
import { Home, HelpCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useDelayware } from "@/hooks/useDelayware";
import { initAudioModule, playSample } from "@/lib/separateAudioModule";

const PLACEHOLDER_MESSAGES = [
  "welcome! Free randomly generated minutes for the brave!",
  "what you need is some extra time with my generative art app here and a few minutes to chill out... good luck!",
  "I just randomly decide who wins the contest and how much it's probably only five bucks or something if I like your image, don't send me gigantic files. I'm thinking google limits. I don't do dropbox!",
  "I get to use your image for promoting all this! As a winner, I don't have a lawyer, I will try not to rob you... you can have all the national publication rights",
  "entering art contests is a good way to meditate - there is no entry fee, and it's no big deal - be yourself, as in I like folk or any kind of art even horribly awful computer art even AI art if you take my images and run them through an AI machine so they look chrome or something. I don't mind. It's kind of fun ha ha",
];

const MESSAGE_CYCLE_INTERVAL = 11000;

export default function App20() {
  const [currentMessageIndex, setCurrentMessageIndex] = useState(0);
  const [showAdviceDialog, setShowAdviceDialog] = useState(false);
  const [showWinDialog, setShowWinDialog] = useState(false);
  const [showJackpotDialog, setShowJackpotDialog] = useState(false);
  const [wonMinutes, setWonMinutes] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const { toast } = useToast();
  const { grantBonusTime } = useDelayware();

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentMessageIndex((prev) => (prev + 1) % PLACEHOLDER_MESSAGES.length);
    }, MESSAGE_CYCLE_INTERVAL);
    return () => clearInterval(interval);
  }, []);

  const handleCopyEmail = () => {
    navigator.clipboard.writeText("alabudde@gmail.com");
    toast({
      title: "Copied!",
      description: "Email address copied to clipboard",
    });
  };

  const playRouletteSound = async () => {
    await initAudioModule();
    
    const totalClicks = 20;
    let delay = 50;
    
    for (let i = 0; i < totalClicks; i++) {
      setTimeout(() => {
        const freq = 400 + Math.random() * 400;
        playSample(freq, 0.05, 'sine', 0.4);
      }, delay);
      delay += 80 + (i * 15);
    }
    
    setTimeout(() => {
      playSample(880, 0.3, 'sine', 0.6);
      setTimeout(() => playSample(1100, 0.4, 'sine', 0.6), 150);
    }, delay + 200);
    
    return delay + 600;
  };

  const handleMysteryButton = async () => {
    if (isSpinning) return;
    
    setIsSpinning(true);
    
    const soundDuration = await playRouletteSound();
    
    const isJackpot = Math.floor(Math.random() * 10) === 0;
    
    setTimeout(() => {
      if (isJackpot) {
        setWonMinutes(120);
        grantBonusTime(120);
        setShowJackpotDialog(true);
      } else {
        const randomMinutes = Math.floor(Math.random() * 46) + 15;
        setWonMinutes(randomMinutes);
        grantBonusTime(randomMinutes);
        setShowWinDialog(true);
      }
      setIsSpinning(false);
    }, soundDuration);
  };

  return (
    <div className="h-screen w-screen flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 p-4">
      <Link href="/">
        <Button 
          size="icon" 
          className="absolute top-4 left-4 bg-slate-700 hover:bg-slate-600 text-white"
          data-testid="button-home"
        >
          <Home className="w-5 h-5" />
        </Button>
      </Link>

      <div className="flex flex-col items-center gap-8 max-w-lg w-full">
        <h1 className="text-2xl md:text-3xl font-bold text-white text-center">
          homeless practically?
        </h1>

        <div className="w-full bg-slate-800 border border-slate-700 rounded-lg p-6 min-h-[120px] flex items-center justify-center">
          <p className="text-slate-200 text-center text-lg transition-opacity duration-500" data-testid="text-message-board">
            {PLACEHOLDER_MESSAGES[currentMessageIndex]}
          </p>
        </div>

        <div className="flex gap-2 justify-center">
          {PLACEHOLDER_MESSAGES.map((_, index) => (
            <div 
              key={index}
              className={`w-2 h-2 rounded-full transition-colors ${
                index === currentMessageIndex ? 'bg-white' : 'bg-slate-600'
              }`}
            />
          ))}
        </div>

        <Button 
          size="lg"
          className="bg-purple-600 hover:bg-purple-700 text-white font-semibold px-8"
          onClick={() => setShowAdviceDialog(true)}
          data-testid="button-art-contest-advice"
        >
          <HelpCircle className="w-5 h-5 mr-2" />
          Art Contest Advice
        </Button>

        <Button 
          size="lg"
          className={`bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold px-8 text-lg ${isSpinning ? 'animate-pulse' : ''}`}
          onClick={handleMysteryButton}
          disabled={isSpinning}
          data-testid="button-mystery"
        >
          {isSpinning ? 'spinning...' : 'mystery button'} 🌀
        </Button>
      </div>

      <Dialog open={showAdviceDialog} onOpenChange={setShowAdviceDialog}>
        <DialogContent className="max-w-md bg-slate-800 border-slate-700">
          <DialogHeader>
            <DialogTitle className="text-white text-xl">Art Contest Advice</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-slate-200 text-base leading-relaxed">
              let me tell you if you put BPL in the head of your email you're more likely to win the art contest…
            </p>
            <p className="text-slate-300 text-base leading-relaxed">
              BPL stands for below poverty line... maybe homeless maybe gypsy mobile I don't know.
            </p>
            <p className="text-slate-200 text-base leading-relaxed">
              Here is an email link that you can either copy or maybe it takes you to your email:
            </p>
            <div className="bg-slate-700 p-4 rounded-md border border-slate-600 flex flex-col gap-3">
              <a 
                href="mailto:alabudde@gmail.com" 
                className="text-blue-400 hover:text-blue-300 underline text-lg font-mono text-center"
                data-testid="link-email"
              >
                alabudde@gmail.com
              </a>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleCopyEmail}
                className="w-full"
                data-testid="button-copy-email"
              >
                Copy Email Address
              </Button>
            </div>
            <p className="text-slate-400 text-sm italic">
              ...actually it's all lowercase.... go figure.
            </p>
          </div>
          <div className="flex justify-end pt-4">
            <Button 
              className="bg-slate-700 hover:bg-slate-600 text-white" 
              onClick={() => setShowAdviceDialog(false)}
              data-testid="button-close-advice"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showWinDialog} onOpenChange={setShowWinDialog}>
        <DialogContent className="max-w-md bg-gradient-to-br from-amber-900 to-orange-950 border-2 border-amber-500">
          <DialogHeader>
            <DialogTitle className="text-amber-100 text-3xl text-center font-bold">
              🎉 YOU HAVE WON 🎉
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-center">
            <p className="text-5xl font-bold text-white">
              {wonMinutes}
            </p>
            <p className="text-2xl font-semibold text-amber-200">
              MINUTES!
            </p>
            <div className="bg-amber-950/50 p-4 rounded-md border border-amber-700 mt-6">
              <p className="text-amber-100 text-sm leading-relaxed">
                now you don't have to hit the refresh button all the time or get the boot or whatever except for the heat advisory 12 don't overuse that one because it makes the processor burn hot!!! that's my opinion
              </p>
            </div>
          </div>
          <div className="flex justify-center pt-4">
            <Button 
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-8" 
              onClick={() => setShowWinDialog(false)}
              data-testid="button-close-win"
            >
              Sweet!
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showJackpotDialog} onOpenChange={setShowJackpotDialog}>
        <DialogContent className="max-w-lg bg-gradient-to-br from-yellow-500 via-amber-500 to-orange-500 border-4 border-yellow-300 shadow-[0_0_60px_rgba(234,179,8,0.8)]">
          <DialogHeader>
            <DialogTitle className="text-6xl md:text-8xl text-center font-black animate-pulse">
              <span className="bg-gradient-to-r from-red-600 via-yellow-200 to-red-600 bg-clip-text text-transparent drop-shadow-[0_0_10px_rgba(255,255,0,1)] animate-jackpot-flash">
                JACKPOT!!!
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-center py-4">
            <p className="text-4xl font-bold text-white drop-shadow-lg">
              🎰 2 HOURS! 🎰
            </p>
            <p className="text-xl font-semibold text-yellow-100">
              120 MINUTES ADDED!
            </p>
            <div className="bg-black/30 p-4 rounded-md border border-yellow-200 mt-6">
              <p className="text-yellow-100 text-sm leading-relaxed">
                now you don't have to hit the refresh button all the time or get the boot or whatever except for the heat advisory 12 don't overuse that one because it makes the processor burn hot!!! that's my opinion
              </p>
            </div>
          </div>
          <div className="flex justify-center pt-4">
            <Button 
              className="bg-yellow-400 hover:bg-yellow-500 text-black font-black px-10 text-xl" 
              onClick={() => setShowJackpotDialog(false)}
              data-testid="button-close-jackpot"
            >
              WOW!!!
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
