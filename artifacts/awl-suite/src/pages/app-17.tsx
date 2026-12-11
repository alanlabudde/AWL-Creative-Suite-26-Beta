import { HomeButton } from "@/components/home-button";

export default function App17() {
  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center p-8">
      <HomeButton />
      <div className="text-center space-y-4 max-w-md">
        <h1 className="text-2xl font-bold text-amber-400">mini shout 22!</h1>
        <p className="text-zinc-400 text-sm leading-relaxed">
          The shoutbox has been retired. It required a live database connection
          that isn't available in this environment.
        </p>
      </div>
    </div>
  );
}
