import { getActiveSharedFile, jsonResponse } from "../../_shared/share-links.js";

export async function onRequestGet({ params, env }) {
  try {
    const result = await getActiveSharedFile(env, params.shareId);
    if (!result) return jsonResponse({ error: "This share link is unavailable or has expired." }, 404);
    const { share, file } = result;
    return jsonResponse({
      name: file.name || "Shared media",
      type: file.type,
      mimeType: file.mimeType || (file.type === "video" ? "video/mp4" : "image/jpeg"),
      size: Number(file.size) || 0,
      expiresAt: share.expiresAt || null,
      allowDownload: share.allowDownload === true,
      mediaUrl: `/api/share-links/${encodeURIComponent(share.id)}/media`,
    });
  } catch (error) {
    console.error("Shared file details could not be loaded:", error instanceof Error ? error.message : error);
    const knownSetupIssue = typeof error?.code === "string" && /^(FIREBASE_|FIRESTORE_)/.test(error.code);
    return jsonResponse({
      error: knownSetupIssue ? error.message : "This shared file could not be loaded right now.",
      ...(knownSetupIssue ? { code: error.code } : {}),
    }, 503);
  }
}
