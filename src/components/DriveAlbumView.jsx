import React, { useEffect, useState, useMemo, useCallback } from "react";
import { motion } from "framer-motion";

const DEFAULT_DRIVE_URL =
  "https://drive.google.com/drive/folders/12vzcDUtt4Rm19xHtpzYBtNwTaaAQWLEr";
const LS_DRIVE_URL = "dosila_drive_folder_url_v1";
const LS_DRIVE_EDITED = "dosila_drive_edited_ids_v1";

function loadEditedSet() {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_DRIVE_EDITED) || "[]");
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export default function DriveAlbumView({ onEditFile, onBack, showToast }) {
  const [folderUrl, setFolderUrl] = useState(
    () => localStorage.getItem(LS_DRIVE_URL) || DEFAULT_DRIVE_URL
  );
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [search, setSearch] = useState("");
  const [editedIds, setEditedIds] = useState(() => loadEditedSet());

  const fetchAlbum = useCallback(async (urlToLoad) => {
    const clean = String(urlToLoad || "").trim();
    if (!clean) {
      setErrorMsg("Vui lòng dán link thư mục Google Drive.");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    try {
      localStorage.setItem(LS_DRIVE_URL, clean);
      const res = await fetch(`/api/drive-list?url=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Không tải được album Google Drive.");
      }
      setFiles(data.files || []);
    } catch (err) {
      setFiles([]);
      setErrorMsg(err?.message || "Lỗi kết nối Google Drive.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAlbum(folderUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredFiles = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return files;
    return files.filter((f) => String(f.name || "").toLowerCase().includes(q));
  }, [files, search]);

  async function handleSelectPhoto(item) {
    if (openingId) return;
    setOpeningId(item.id);
    try {
      const res = await fetch(
        `/api/drive-image?id=${encodeURIComponent(item.id)}&name=${encodeURIComponent(item.name || "photo.jpg")}`
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Không tải được ảnh gốc từ Google Drive.");
      }
      const blob = await res.blob();
      const fileName = item.name || `${item.id}.jpg`;
      const file = new File([blob], fileName, {
        type: blob.type || "image/jpeg",
      });

      const nextSet = new Set(editedIds);
      nextSet.add(item.id);
      setEditedIds(nextSet);
      try {
        localStorage.setItem(LS_DRIVE_EDITED, JSON.stringify(Array.from(nextSet)));
      } catch {}

      onEditFile(file);
    } catch (err) {
      showToast(err?.message || "Lỗi mở ảnh từ Google Drive.");
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="mx-auto w-full max-w-[1180px] px-4 py-5 md:px-8 md:py-8 pb-24 md:pb-12"
    >
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs md:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            ← Quay lại
          </button>
          <h2 className="text-lg md:text-2xl font-extrabold tracking-tight text-slate-900">
            Album Google Drive
          </h2>
        </div>
        <span className="text-xs font-semibold text-slate-500">
          {loading ? "Đang tải..." : `${filteredFiles.length} ảnh`}
        </span>
      </div>

      {/* Folder Link Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchAlbum(folderUrl);
        }}
        className="mb-4 flex flex-col sm:flex-row gap-2"
      >
        <input
          type="url"
          value={folderUrl}
          onChange={(e) => setFolderUrl(e.target.value)}
          placeholder="Dán link thư mục Google Drive (bật chia sẻ Bất kỳ ai có liên kết)..."
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {loading ? "Đang tải..." : "Tải album"}
          </button>
          {files.length > 0 && (
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên ảnh..."
              className="w-36 sm:w-44 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          )}
        </div>
      </form>

      {/* Error State */}
      {errorMsg && (
        <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 space-y-2">
          <div className="font-bold">{errorMsg}</div>
          <p className="text-xs text-amber-800 leading-relaxed">
            Cách bật chia sẻ nhanh: Mở thư mục trên Google Drive → bấm dấu <strong>⋮</strong> (hoặc chuột phải) → <strong>Chia sẻ (Share)</strong> → mục Quyền truy cập chung đổi thành <strong>Bất kỳ ai có đường liên kết (Người xem)</strong> → bấm <strong>Tải album</strong> lại.
          </p>
        </div>
      )}

      {/* Photo Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[4/5] rounded-2xl bg-slate-200/70 animate-pulse"
            />
          ))}
        </div>
      ) : !errorMsg && filteredFiles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Không tìm thấy ảnh nào trong thư mục này.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {filteredFiles.map((item) => {
            const isOpening = openingId === item.id;
            const isEdited = editedIds.has(item.id);
            return (
              <motion.button
                key={item.id}
                type="button"
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.98 }}
                disabled={Boolean(openingId)}
                onClick={() => handleSelectPhoto(item)}
                className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-left shadow-xs hover:shadow-md transition cursor-pointer disabled:opacity-70"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-slate-900">
                  <img
                    src={item.thumbnailUrl}
                    alt={item.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {isEdited && (
                    <span className="absolute top-2 left-2 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
                      Đã mở chỉnh
                    </span>
                  )}
                  {isOpening && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-xs font-bold text-white">
                      Đang tải ảnh gốc...
                    </div>
                  )}
                </div>
                <div className="px-2.5 py-2">
                  <div className="truncate text-xs font-semibold text-slate-700">
                    {item.name}
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
