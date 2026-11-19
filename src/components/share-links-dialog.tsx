import { useEffect, useState } from "react";
import { Check, Copy, Link2, Loader2, Share2, ShieldOff, X } from "lucide-react";
import type { CloudFile } from "@/lib/types";
import {
  createUserShareLink,
  getUserShareLinks,
  revokeUserShareLink,
  type ShareLinkRecord,
} from "@/lib/firebase";

type Props = {
  file: CloudFile;
  userId: string;
  onClose: () => void;
  onNotify: (message: string) => void;
};

function isShareActive(link: ShareLinkRecord) {
  return link.active && (!link.expiresAt || new Date(link.expiresAt).getTime() > Date.now());
}

function expiryLabel(link: ShareLinkRecord) {
  if (!link.active) return "Revoked";
  if (!link.expiresAt) return "Never expires";
  return `Expires ${new Date(link.expiresAt).toLocaleString()}`;
}

export function ShareLinksDialog({ file, userId, onClose, onNotify }: Props) {
  const [links, setLinks] = useState<ShareLinkRecord[]>([]);
  const [expiry, setExpiry] = useState<"1" | "7" | "30" | "never">("7");
  const [allowDownload, setAllowDownload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    getUserShareLinks(userId)
      .then((all) => { if (mounted) setLinks(all.filter((link) => link.fileId === file.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))); })
      .catch(() => { if (mounted) onNotify("Could not load your share links."); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [file.id, userId]);

  const createLink = async () => {
    setBusy(true);
    try {
      const days = expiry === "never" ? null : Number(expiry) as 1 | 7 | 30;
      const link = await createUserShareLink(userId, file.id, days, allowDownload);
      setLinks((current) => [link, ...current]);
      const url = `${window.location.origin}/share/${link.id}`;
      try {
        await navigator.clipboard.writeText(url);
        setCopiedId(link.id);
        onNotify("Share link created and copied.");
      } catch {
        onNotify("Share link created.");
      }
    } catch (error) {
      console.error("Could not create share link:", error);
      onNotify("Could not create a share link. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async (id: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/share/${id}`);
      setCopiedId(id);
      onNotify("Share link copied.");
    } catch {
      onNotify("Could not copy the link. Please copy it from your browser.");
    }
  };

  const revokeLink = async (link: ShareLinkRecord) => {
    setBusy(true);
    try {
      await revokeUserShareLink(link.id);
      setLinks((current) => current.map((entry) => entry.id === link.id ? { ...entry, active: false, revokedAt: new Date().toISOString() } : entry));
      onNotify("Share link revoked.");
    } catch (error) {
      console.error("Could not revoke share link:", error);
      onNotify("Could not revoke this link. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-center justify-center p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="share-dialog-title" className="bg-zinc-950 border border-zinc-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <header className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-white text-black"><Share2 className="h-5 w-5" /></div>
            <div className="min-w-0">
              <h2 id="share-dialog-title" className="text-lg font-bold text-white">Share photo or video</h2>
              <p className="text-sm text-zinc-400 truncate mt-1">{file.name}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-white p-1"><X className="h-5 w-5" /></button>
        </header>

        <div className="rounded-2xl border border-zinc-800 bg-black/40 p-4 space-y-4">
          <label className="block text-xs font-semibold text-zinc-300">
            Link expires
            <select value={expiry} onChange={(event) => setExpiry(event.target.value as typeof expiry)} className="mt-2 w-full rounded-xl bg-zinc-900 border border-zinc-700 text-white px-3 py-2.5 text-sm outline-none focus:border-zinc-500">
              <option value="1">After 1 day</option>
              <option value="7">After 7 days</option>
              <option value="30">After 30 days</option>
              <option value="never">Never</option>
            </select>
          </label>
          <label className="flex items-center gap-3 text-sm text-zinc-300 cursor-pointer">
            <input type="checkbox" checked={allowDownload} onChange={(event) => setAllowDownload(event.target.checked)} className="accent-white h-4 w-4" />
            Show a download button on the share page
          </label>
          <button type="button" onClick={createLink} disabled={busy} className="w-full rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 font-semibold text-sm px-4 py-3 flex items-center justify-center gap-2">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            Create share link
          </button>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-white mb-3">Links for this file</h3>
          {loading ? <div className="text-sm text-zinc-500 flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading links…</div> : links.length === 0 ? (
            <p className="text-sm text-zinc-500">No links yet.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {links.map((link) => {
                const active = isShareActive(link);
                return <div key={link.id} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs font-medium ${active ? "text-emerald-300" : "text-zinc-500"}`}>{expiryLabel(link)}</p>
                    <p className="text-[11px] text-zinc-600 mt-1 truncate">{window.location.origin}/share/{link.id}</p>
                    <p className="text-[11px] text-zinc-500 mt-1">{link.allowDownload ? "Download button shown" : "Download button hidden"}</p>
                  </div>
                  <button type="button" disabled={!active} onClick={() => copyLink(link.id)} title="Copy link" className="p-2 rounded-lg text-zinc-300 hover:bg-zinc-800 disabled:opacity-30">
                    {copiedId === link.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                  <button type="button" disabled={!active || busy} onClick={() => revokeLink(link)} title="Revoke link" className="p-2 rounded-lg text-zinc-400 hover:text-red-300 hover:bg-zinc-800 disabled:opacity-30">
                    <ShieldOff className="h-4 w-4" />
                  </button>
                </div>;
              })}
            </div>
          )}
        </div>
        <p className="text-[11px] text-zinc-600 mt-5">Anyone with an active link can view this media. Hiding the download button cannot stop someone from saving or capturing media they can view.</p>
      </section>
    </div>
  );
}
