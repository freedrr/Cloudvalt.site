import { useEffect, useState } from "react";
import { AlertTriangle, Download, Loader2, Share2 } from "lucide-react";
import { AppLogo } from "@/components/app-logo";

type SharedMedia = {
  name: string;
  type: "image" | "video";
  mimeType: string;
  size: number;
  expiresAt: string | null;
  allowDownload: boolean;
  mediaUrl: string;
};

function formatSize(bytes: number) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export default function SharedMediaPage({ shareId }: { shareId: string }) {
  const [media, setMedia] = useState<SharedMedia | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/share-links/${encodeURIComponent(shareId)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "This share link is unavailable.");
        return body as SharedMedia;
      })
      .then(setMedia)
      .catch((reason) => { if (reason.name !== "AbortError") setError(reason.message || "This share link is unavailable."); });
    return () => controller.abort();
  }, [shareId]);

  return (
    <main className="min-h-screen bg-black text-white flex flex-col">
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between border-b border-zinc-900">
        <a href="/" aria-label="Cloudvalt home"><AppLogo /></a>
        <div className="flex items-center gap-2 text-xs text-zinc-500"><Share2 className="h-4 w-4" /> Shared media</div>
      </header>
      <section className="flex-1 w-full max-w-6xl mx-auto px-4 py-8 sm:py-12 flex flex-col">
        {!media && !error && <div className="flex-1 flex items-center justify-center text-sm text-zinc-400 gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Opening shared file…</div>}
        {error && <div className="flex-1 flex items-center justify-center"><div className="max-w-md text-center rounded-3xl border border-zinc-800 bg-zinc-950 p-8"><AlertTriangle className="h-9 w-9 text-zinc-500 mx-auto mb-4" /><h1 className="text-lg font-semibold">Link unavailable</h1><p className="mt-2 text-sm text-zinc-400">{error}</p></div></div>}
        {media && <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0"><h1 className="text-lg sm:text-xl font-semibold truncate">{media.name}</h1><p className="mt-1 text-xs text-zinc-500">{media.type === "image" ? "Photo" : "Video"}{media.size ? ` · ${formatSize(media.size)}` : ""}{media.expiresAt ? ` · Link expires ${new Date(media.expiresAt).toLocaleDateString()}` : ""}</p></div>
            {media.allowDownload && <a href={`${media.mediaUrl}?download=true`} download={media.name} className="inline-flex items-center gap-2 bg-white text-black hover:bg-zinc-200 rounded-xl px-4 py-2.5 text-sm font-semibold"><Download className="h-4 w-4" /> Download</a>}
          </div>
          <div className="flex-1 min-h-[50vh] rounded-2xl border border-zinc-900 bg-zinc-950 flex items-center justify-center overflow-hidden">
            {media.type === "video" ? <video key={media.mediaUrl} src={media.mediaUrl} controls playsInline className="max-h-[75vh] max-w-full" /> : <img src={media.mediaUrl} alt={media.name} className="max-h-[75vh] max-w-full object-contain" />}
          </div>
        </>}
      </section>
      <footer className="px-5 py-5 border-t border-zinc-900 text-center text-xs text-zinc-600">Shared securely with Cloudvalt</footer>
    </main>
  );
}
