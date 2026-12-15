export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();

  const fileId = String(req.query.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fileId)) {
    return res.status(400).json({ error: "File ID không hợp lệ." });
  }

  try {
    // Try direct high-res download first; fallback to w2200 thumbnail if Drive returns HTML warning
    const directUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    let r = await fetch(directUrl, {
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DosilaBot/1.0)" },
    });

    let contentType = r.headers.get("content-type") || "";
    if (!r.ok || contentType.includes("text/html")) {
      const thumbUrl = `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w2200`;
      r = await fetch(thumbUrl, {
        redirect: "follow",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; DosilaBot/1.0)" },
      });
      contentType = r.headers.get("content-type") || "image/jpeg";
    }

    if (!r.ok) {
      return res.status(r.status).json({ error: "Không tải được ảnh từ Google Drive." });
    }

    const arrayBuffer = await r.arrayBuffer();
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).send(Buffer.from(arrayBuffer));
  } catch (err) {
    return res.status(500).json({ error: "Lỗi tải ảnh: " + (err?.message || "Unknown") });
  }
}
