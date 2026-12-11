import { HomeButton } from "@/components/home-button";
import { Heart } from "lucide-react";

export default function App15() {
  return (
    <div className="relative w-full h-screen bg-slate-900 overflow-hidden flex flex-col items-center justify-center">
      {/* Home Button */}
      <HomeButton />

      {/* Main Content */}
      <div className="z-10 flex flex-col items-center justify-center gap-8 px-4">
        {/* Heart Icon */}
        <Heart className="w-32 h-32 md:w-48 md:h-48 text-red-500 fill-red-500" />

        {/* Title */}
        <h1 className="text-3xl md:text-5xl font-bold text-white text-center">
          Support AWL Creative Suite
        </h1>

        {/* Description */}
        <p className="text-sm md:text-lg text-slate-300 text-center max-w-md">
          Love these generative art tools? Your tip helps support the development and keep things running!
        </p>

        {/* Ko-fi Link Button */}
        <a
          href="https://ko-fi.com/W0A527B8IT"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="button-kofi-tip"
        >
          <img
            height={36}
            style={{ border: 0, height: 36 }}
            src="https://storage.ko-fi.com/cdn/kofi6.png?v=6"
            alt="Buy Me a Coffee at ko-fi.com"
          />
        </a>

        <p className="text-xs md:text-sm text-slate-400 text-center">
          Ko-fi is the preferred way to support the suite. PayPal is also available below.
        </p>

        {/* PayPal Alternative */}
        <a
          href="https://paypal.me/alanlabudde1"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-3 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold py-4 px-8 rounded-lg transition-all transform hover:scale-105 shadow-lg"
          data-testid="button-paypal-tip"
        >
          <Heart className="w-6 h-6" />
          <span>Send a Tip via PayPal</span>
        </a>

        {/* Alternative Text */}
        <p className="text-xs md:text-sm text-slate-400 text-center">
          Or send directly to: <span className="text-orange-400 font-mono">paypal.me/alanlabudde1</span>
        </p>
      </div>
    </div>
  );
}
