export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();

  const rawFolder = String(req.query.folderId || req.query.url || "").trim();
  const match =
    rawFolder.match(/folders\/([a-zA-Z0-9_-]+)/) ||
    rawFolder.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
    rawFolder.match(/^([a-zA-Z0-9_-]{10,})$/);
  const folderId = match ? match[1] : "";

  if (!folderId) {
    return res.status(400).json({ error: "Link hoặc Folder ID Google Drive không hợp lệ." });
  }

  try {
    // Path 1: Official Google Drive v3 API if GOOGLE_DRIVE_API_KEY is configured on Vercel
    const apiKey = process.env.GOOGLE_DRIVE_API_KEY;
    if (apiKey) {
      const apiUrl =
        `https://www.googleapis.com/drive/v3/files` +
        `?q=${encodeURIComponent(`'${folderId}' in parents and trashed = false and mimeType contains 'image/'`)}` +
        `&fields=files(id,name,mimeType,thumbnailLink)` +
        `&pageSize=200&orderBy=name` +
        `&key=${encodeURIComponent(apiKey)}`;
      const r = await fetch(apiUrl);
      if (r.ok) {
        const json = await r.json();
        const files = (json.files || []).map((f) => ({
          id: f.id,
          name: f.name || f.id,
          mimeType: f.mimeType || "image/jpeg",
          thumbnailUrl: `https://drive.google.com/thumbnail?id=${f.id}&sz=w600`,
        }));
        return res.status(200).json({ folderId, files });
      }
    }

    // Path 2: Zero-config public folder view (requires folder shared as "Anyone with the link")
    const embedUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#grid`;
    const r = await fetch(embedUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; DosilaBot/1.0)",
      },
    });

    if (r.status === 401 || r.status === 403) {
      return res.status(403).json({
        error:
          "Thư mục Google Drive đang ở chế độ Riêng tư. Hãy bật chia sẻ 'Bất kỳ ai có đường liên kết (Người xem)' trên Google Drive rồi tải lại.",
      });
    }

    if (!r.ok) {
      return res.status(r.status).json({
        error: `Không đọc được thư mục Google Drive (mã lỗi ${r.status}).`,
      });
    }

    const html = await r.text();
    const files = [];
    const entryRegex =
      /id="entry-([a-zA-Z0-9_-]+)"[\s\S]*?<div class="flip-entry-title">([\s\S]*?)<\/div>/g;
    let m;
    while ((m = entryRegex.exec(html)) !== null) {
      const id = m[1];
      const name = m[2]
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
      const lower = name.toLowerCase();
      const isImage =
        /\.(jpe?g|png|webp|heic|heif|jfif|gif|bmp)$/i.test(lower) ||
        !lower.includes(".");
      if (isImage) {
        files.push({
          id,
          name: name || id,
          thumbnailUrl: `https://drive.google.com/thumbnail?id=${id}&sz=w600`,
        });
      }
    }

    return res.status(200).json({ folderId, files });
  } catch (err) {
    return res.status(500).json({
      error: "Lỗi kết nối Google Drive: " + (err?.message || "Unknown error"),
    });
  }
}
