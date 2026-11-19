const DATABASE = "ai-studio-remixremixcloudv-42a2b61a-2d55-4ff5-9eec-86f128500033";
const textEncoder = new TextEncoder();
let cachedAccessToken = "";
let cachedAccessTokenExpiresAt = 0;

function shareSetupError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function jsonResponse(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function base64Url(value) {
  const bytes = typeof value === "string" ? textEncoder.encode(value) : value;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodePrivateKey(pem) {
  const bytes = Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "")), (char) => char.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", bytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

async function getFirestoreAccessToken(env) {
  if (cachedAccessToken && cachedAccessTokenExpiresAt > Date.now() + 60_000) return cachedAccessToken;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    throw shareSetupError("FIREBASE_SECRET_MISSING", "Add FIREBASE_SERVICE_ACCOUNT_JSON as a secret to the Cloudvalt.site Pages project, then redeploy.");
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } catch {
    throw shareSetupError("FIREBASE_SECRET_INVALID", "The Cloudvalt.site Firebase service-account secret is not valid JSON.");
  }
  if (!serviceAccount.client_email || !serviceAccount.private_key) {
    throw shareSetupError("FIREBASE_SECRET_INCOMPLETE", "The Firebase service-account JSON must include client_email and private_key.");
  }

  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const unsigned = `${base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64Url(JSON.stringify(claims))}`;
  let key;
  try {
    key = await decodePrivateKey(serviceAccount.private_key);
  } catch {
    throw shareSetupError("FIREBASE_PRIVATE_KEY_INVALID", "The Firebase service-account private key could not be read. Re-add the full downloaded JSON file as the Pages secret.");
  }
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, textEncoder.encode(unsigned));
  const assertion = `${unsigned}.${base64Url(new Uint8Array(signature))}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) {
    console.error("Firebase service-account authorization was rejected:", response.status, await response.text());
    throw shareSetupError("FIREBASE_CREDENTIAL_REJECTED", "Google rejected the Firebase service-account key. Confirm the full JSON key was added to the Cloudvalt.site Pages project.");
  }
  const tokenData = await response.json();
  cachedAccessToken = tokenData.access_token;
  cachedAccessTokenExpiresAt = Date.now() + Number(tokenData.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

function firestoreString(value) {
  return value == null ? { nullValue: null } : { stringValue: String(value) };
}

function readFirestoreFields(fields = {}) {
  const result = {};
  for (const [key, value] of Object.entries(fields)) {
    if ("stringValue" in value) result[key] = value.stringValue;
    else if ("integerValue" in value) result[key] = Number(value.integerValue);
    else if ("doubleValue" in value) result[key] = value.doubleValue;
    else if ("booleanValue" in value) result[key] = value.booleanValue;
    else if ("nullValue" in value) result[key] = null;
    else if ("timestampValue" in value) result[key] = value.timestampValue;
  }
  return result;
}

export async function getFirestoreDocument(env, path) {
  const project = env.FIREBASE_PROJECT_ID || "strange-bird-467010-q9";
  const token = await getFirestoreAccessToken(env);
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/${DATABASE}/documents/${path}`;
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (response.status === 404) return null;
  if (!response.ok) {
    console.error("Share metadata lookup failed:", response.status, await response.text());
    if (response.status === 403) {
      throw shareSetupError("FIRESTORE_PERMISSION_DENIED", "Grant the Cloudvalt.site service account the Cloud Datastore Viewer role in Firebase project strange-bird-467010-q9.");
    }
    throw shareSetupError("FIRESTORE_READ_FAILED", `Firestore could not read share data (HTTP ${response.status}). Check the Firebase project and database settings.`);
  }
  const document = await response.json();
  return { id: document.name?.split("/").pop(), ...readFirestoreFields(document.fields) };
}

export async function getActiveSharedFile(env, shareId) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(shareId || "")) return null;
  const share = await getFirestoreDocument(env, `shareLinks/${shareId}`);
  if (!share || share.id !== shareId || share.active !== true || !share.userId || !share.fileId) return null;
  if (share.expiresAt) {
    const expiry = new Date(share.expiresAt).getTime();
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return null;
  }
  if (share.allowDownload !== true && share.allowDownload !== false) return null;

  const file = await getFirestoreDocument(env, `users/${encodeURIComponent(share.userId)}/files/${encodeURIComponent(share.fileId)}`);
  if (!file || file.userId !== share.userId || file.isDeleted === true || file.storedInB2 !== true) return null;
  if (file.type !== "image" && file.type !== "video") return null;
  if (typeof file.b2FileName !== "string" || !file.b2FileName.startsWith(`users/${share.userId}/`)) return null;
  if (file.b2BucketName && env.B2_BUCKET_NAME && file.b2BucketName !== env.B2_BUCKET_NAME) return null;
  return { share, file };
}

export async function makeSharedReadUrl(env, file, range, allowDownload, download) {
  const [{ S3Client, GetObjectCommand }, { getSignedUrl }] = await Promise.all([
    import("@aws-sdk/client-s3"),
    import("@aws-sdk/s3-request-presigner"),
  ]);
  const region = env.B2_REGION || "us-east-005";
  const client = new S3Client({
    endpoint: env.B2_ENDPOINT || `https://s3.${region}.backblazeb2.com`,
    region,
    credentials: { accessKeyId: env.B2_KEY_ID, secretAccessKey: env.B2_APPLICATION_KEY },
    forcePathStyle: true,
  });
  try {
    const command = new GetObjectCommand({
      Bucket: env.B2_BUCKET_NAME,
      Key: file.b2FileName,
      ...(range ? { Range: range } : {}),
      ...(download && allowDownload ? { ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name || "download")}` } : {}),
    });
    return await getSignedUrl(client, command, { expiresIn: 300, signableHeaders: range ? new Set(["range"]) : new Set() });
  } finally {
    client.destroy();
  }
}

export { firestoreString };
