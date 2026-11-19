import { getActiveSharedFile, jsonResponse, makeSharedReadUrl } from "../../../_shared/share-links.js";

async function deliver({ request, params, env }, headOnly) {
  try {
    const result = await getActiveSharedFile(env, params.shareId);
    if (!result) return new Response("This share link is unavailable or has expired.", { status: 404, headers: { "cache-control": "no-store" } });
    if (!env.B2_BUCKET_NAME || !env.B2_KEY_ID || !env.B2_APPLICATION_KEY) {
      return new Response("Shared media is not configured.", { status: 503, headers: { "cache-control": "no-store" } });
    }

    const range = request.headers.get("range");
    const download = new URL(request.url).searchParams.get("download") === "true";
    const signedUrl = await makeSharedReadUrl(env, result.file);
    const upstream = await fetch(signedUrl, {
      method: headOnly ? "HEAD" : "GET",
      ...(range ? { headers: { Range: range } } : {}),
    });
    if (!upstream.ok && upstream.status !== 206) {
      const body = await upstream.text();
      const code = body.match(/<Code>([^<]+)<\/Code>/i)?.[1] || "unknown";
      const message = body.match(/<Message>([^<]+)<\/Message>/i)?.[1] || "B2 rejected the object request.";
      console.error("Shared B2 media request rejected:", { status: upstream.status, code, message });
      const headers = new Headers({ "cache-control": "no-store", "x-content-type-options": "nosniff" });
      return new Response(upstream.status === 404 ? "Shared media was not found." : `Cloud storage rejected the media request (${upstream.status}, ${code}).`, { status: upstream.status, headers });
    }

    const safeFileName = encodeURIComponent(result.file.name || "download")
      .replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);

    const headers = new Headers({
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-type": result.file.mimeType || (result.file.type === "video" ? "video/mp4" : "application/octet-stream"),
      "content-disposition": download && result.share.allowDownload === true
        ? `attachment; filename*=UTF-8''${safeFileName}`
        : "inline",
    });
    for (const name of ["content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(headOnly ? null : upstream.body, { status: upstream.status, headers });
  } catch (error) {
    console.error("Shared media could not be streamed:", error instanceof Error ? error.message : error);
    return jsonResponse({ error: "Shared media could not be loaded right now." }, 503);
  }
}

export function onRequestGet(context) {
  return deliver(context, false);
}

export function onRequestHead(context) {
  return deliver(context, true);
}
