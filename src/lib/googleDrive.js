// Google Drive OAuth 2.0 (Google Identity Services) — Read, Overwrite (Update), and Trash/Delete
const LS_GDRIVE_CLIENT_ID = "dosila_google_client_id_v1";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

// Google OAuth Client ID công khai cho trình duyệt (chỉ cho phép origin https://dosila.vercel.app)
export const DEFAULT_GOOGLE_CLIENT_ID =
  "1091828252689-leg7qktdvcmmh5sliipp2kuo8pcgs1a0.apps.googleusercontent.com";

let accessToken = null;
let tokenExpiresAt = 0;
let gisLoadPromise = null;

export function getGoogleClientId() {
  return (localStorage.getItem(LS_GDRIVE_CLIENT_ID) || DEFAULT_GOOGLE_CLIENT_ID || "").trim();
}

export function saveGoogleClientId(clientId) {
  const clean = String(clientId || "").trim();
  if (clean) localStorage.setItem(LS_GDRIVE_CLIENT_ID, clean);
  else localStorage.removeItem(LS_GDRIVE_CLIENT_ID);
}

export function getDriveAccessToken() {
  if (accessToken && Date.now() < tokenExpiresAt - 60000) {
    return accessToken;
  }
  return null;
}

export function isDriveConnected() {
  return Boolean(getDriveAccessToken());
}

export function disconnectDrive() {
  const token = accessToken;
  accessToken = null;
  tokenExpiresAt = 0;
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch {}
  }
}

function loadGisScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Không tải được Google Identity Services."));
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

export async function connectGoogleDrive(clientIdOverride) {
  const clientId = (clientIdOverride || getGoogleClientId()).trim();
  if (!clientId) {
    throw new Error("Vui lòng nhập Google OAuth Client ID trước khi kết nối.");
  }
  await loadGisScript();

  return new Promise((resolve, reject) => {
    try {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: (resp) => {
          if (resp.error) {
            reject(new Error(resp.error_description || resp.error));
            return;
          }
          accessToken = resp.access_token;
          tokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
          resolve(accessToken);
        },
      });
      tokenClient.requestAccessToken({ prompt: accessToken ? "" : "consent" });
    } catch (err) {
      reject(err);
    }
  });
}

export function extractDriveFolderId(raw) {
  const s = String(raw || "").trim();
  const match =
    s.match(/folders\/([a-zA-Z0-9_-]+)/) ||
    s.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
    s.match(/^([a-zA-Z0-9_-]{10,})$/);
  return match ? match[1] : "";
}

// List images in a folder using OAuth token (works for both Private and Public folders)
export async function listDriveFolderWithToken(folderId, token) {
  const q = `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`;
  const url =
    `https://www.googleapis.com/drive/v3/files` +
    `?q=${encodeURIComponent(q)}` +
    `&fields=files(id,name,mimeType,thumbnailLink,modifiedTime)` +
    `&pageSize=200&orderBy=name`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Lỗi Google Drive (${res.status})`);
  }
  return (data.files || []).map((f) => ({
    id: f.id,
    name: f.name || f.id,
    mimeType: f.mimeType || "image/jpeg",
    thumbnailUrl: f.thumbnailLink || `https://drive.google.com/thumbnail?id=${f.id}&sz=w600`,
    modifiedTime: f.modifiedTime || "",
  }));
}

// Download full-res image blob using OAuth token (no CORS issues)
export async function downloadDriveFileWithToken(fileId, token) {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Không tải được ảnh từ Google Drive (${res.status}).`);
  }
  return res.blob();
}

// Overwrite existing file content in-place on Google Drive
export async function overwriteDriveFile(fileId, blob, mimeType = "image/jpeg") {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error("Phiên đăng nhập Google Drive đã hết hạn. Hãy bấm Kết nối Google Drive lại.");
  }
  const url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mimeType || blob.type || "image/jpeg",
    },
    body: blob,
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson?.error?.message || `Không cập nhật được ảnh lên Drive (${res.status}).`);
  }
  return res.json();
}

// Move file to Google Drive Trash (safe delete — updates album immediately, recoverable in Trash for 30 days)
export async function trashDriveFile(fileId) {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error("Bạn cần kết nối Google Drive trước khi xóa ảnh.");
  }
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson?.error?.message || `Không xóa được ảnh trên Drive (${res.status}).`);
  }
  return res.json();
}
