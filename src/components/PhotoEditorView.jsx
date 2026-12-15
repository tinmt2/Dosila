import React, { useEffect, useRef, useState, useCallback } from "react";
import { motion } from "framer-motion";
import { formatShortVnd } from "../lib/format";
import AddPhotoButton from "./AddPhotoButton";

const LINE_SWATCHES = ["#111827", "#ffffff", "#ef4444", "#2563eb", "#facc15"];
const PRICE_SWATCHES = ["#ef4444", "#111827", "#f59e0b", "#2563eb", "#10b981"];

function clamp01(v) {
  return Math.max(0.02, Math.min(0.98, v));
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace("#", "");
  const bigint = parseInt(clean.length === 3 ? clean.replace(/(.)/g, "$1$1") : clean, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getContrastColor(hex) {
  const clean = hex.replace("#", "");
  const bigint = parseInt(clean.length === 3 ? clean.replace(/(.)/g, "$1$1") : clean, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? "#111827" : "#ffffff";
}

function drawRoundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export default function PhotoEditorView({
  initialFile,
  driveFile,
  batches,
  onPickCamera,
  onPickGallery,
  onSaveToCloud,
  onUpdateDriveFile,
  onDeleteDriveFile,
  onBack,
  showToast,
}) {
  const canvasRef = useRef(null);
  const imageRef = useRef(null);
  const hitboxesRef = useRef([]);
  const draggingRef = useRef(null);
  const fileNameBaseRef = useRef("ao-thong-so");

  const [hasImage, setHasImage] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [updatingDrive, setUpdatingDrive] = useState(false);
  const [deletingDrive, setDeletingDrive] = useState(false);
  const [mode, setMode] = useState("arrows");
  const [lengthCm, setLengthCm] = useState("70");
  const [widthCm, setWidthCm] = useState("54");
  const [price, setPrice] = useState("250k");
  const [note, setNote] = useState("");
  const [batchId, setBatchId] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [scale, setScale] = useState(100);
  const [lineColor, setLineColor] = useState("#111827");
  const [priceColor, setPriceColor] = useState("#ef4444");
  const [bgOpacity, setBgOpacity] = useState(75);
  const [format, setFormat] = useState("image/jpeg");
  const [styleOpen, setStyleOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 900 : true
  );

  const posRef = useRef({
    lengthPos: { x: 0.16, y: 0.5 },
    widthPos: { x: 0.5, y: 0.91 },
    pricePos: { x: 0.84, y: 0.1 },
    cardPos: { x: 0.05, y: 0.72 },
  });

  const supportsFileShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function";

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");

    const maxDim = 2200;
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const base = Math.min(w, h);
    const s = (scale / 100) * (base / 900);
    const hitboxes = [];
    const pos = posRef.current;

    if (mode === "arrows") {
      // Length pill
      if (lengthCm.trim()) {
        const text = `Dài ${lengthCm.trim()}cm`;
        const fontSize = Math.round(30 * s);
        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        const tw = ctx.measureText(text).width;
        const padX = Math.round(18 * s);
        const padY = Math.round(10 * s);
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 2;
        const cx = pos.lengthPos.x * w;
        const cy = pos.lengthPos.y * h;
        const bx = cx - bw / 2;
        const by = cy - bh / 2;

        if (bgOpacity > 0) {
          ctx.fillStyle = hexToRgba(lineColor, bgOpacity / 100);
          drawRoundRect(ctx, bx, by, bw, bh, bh / 2);
          ctx.fill();
          ctx.fillStyle = getContrastColor(lineColor);
        } else {
          ctx.fillStyle = lineColor;
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, cx, cy + 1);
        hitboxes.push({ id: "length", x: bx, y: by, w: bw, h: bh, cx, cy });
      }

      // Width pill
      if (widthCm.trim()) {
        const text = `Rộng ${widthCm.trim()}cm`;
        const fontSize = Math.round(30 * s);
        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        const tw = ctx.measureText(text).width;
        const padX = Math.round(18 * s);
        const padY = Math.round(10 * s);
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 2;
        const cx = pos.widthPos.x * w;
        const cy = pos.widthPos.y * h;
        const bx = cx - bw / 2;
        const by = cy - bh / 2;

        if (bgOpacity > 0) {
          ctx.fillStyle = hexToRgba(lineColor, bgOpacity / 100);
          drawRoundRect(ctx, bx, by, bw, bh, bh / 2);
          ctx.fill();
          ctx.fillStyle = getContrastColor(lineColor);
        } else {
          ctx.fillStyle = lineColor;
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, cx, cy + 1);
        hitboxes.push({ id: "width", x: bx, y: by, w: bw, h: bh, cx, cy });
      }

      // Price badge
      if (price.trim()) {
        const text = price.trim();
        const fontSize = Math.round(42 * s);
        ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        const tw = ctx.measureText(text).width;
        const padX = Math.round(24 * s);
        const padY = Math.round(14 * s);
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 2;
        const cx = pos.pricePos.x * w;
        const cy = pos.pricePos.y * h;
        const bx = cx - bw / 2;
        const by = cy - bh / 2;

        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.28)";
        ctx.shadowBlur = 16 * s;
        ctx.shadowOffsetY = 6 * s;
        ctx.fillStyle = priceColor;
        drawRoundRect(ctx, bx, by, bw, bh, 14 * s);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = getContrastColor(priceColor);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, cx, cy + 1);
        hitboxes.push({ id: "price", x: bx, y: by, w: bw, h: bh, cx, cy });
      }

      // Optional Note pill at bottom-left
      if (note.trim()) {
        const text = note.trim();
        const fontSize = Math.round(24 * s);
        ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        const tw = ctx.measureText(text).width;
        const padX = Math.round(14 * s);
        const padY = Math.round(8 * s);
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 2;
        const bx = Math.round(24 * s);
        const by = h - bh - Math.round(24 * s);
        ctx.fillStyle = hexToRgba("#0f172a", Math.max(0.55, bgOpacity / 100));
        drawRoundRect(ctx, bx, by, bw, bh, 10 * s);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text, bx + padX, by + bh / 2 + 1);
      }
    } else {
      // Compact card mode
      const lines = [];
      if (lengthCm.trim() || widthCm.trim()) {
        const parts = [];
        if (lengthCm.trim()) parts.push(`Dài ${lengthCm.trim()}cm`);
        if (widthCm.trim()) parts.push(`Rộng ${widthCm.trim()}cm`);
        lines.push({ text: parts.join("  •  "), size: Math.round(28 * s), weight: 700, color: getContrastColor(lineColor) });
      }
      if (note.trim()) {
        lines.push({ text: note.trim(), size: Math.round(23 * s), weight: 500, color: getContrastColor(lineColor) });
      }
      const priceText = price.trim();
      const priceSize = Math.round(38 * s);

      let maxW = 0;
      lines.forEach((l) => {
        ctx.font = `${l.weight} ${l.size}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        maxW = Math.max(maxW, ctx.measureText(l.text).width);
      });
      if (priceText) {
        ctx.font = `800 ${priceSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        maxW = Math.max(maxW, ctx.measureText(priceText).width + 24 * s);
      }

      const padX = Math.round(24 * s);
      const padY = Math.round(20 * s);
      const gap = Math.round(10 * s);
      let totalH = padY * 2;
      if (priceText) totalH += priceSize + gap;
      lines.forEach((l, i) => {
        totalH += l.size + (i < lines.length - 1 ? gap : 0);
      });

      const cw = Math.max(220 * s, maxW + padX * 2);
      const ch = totalH;
      const x = Math.min(w - cw - 8, Math.max(8, pos.cardPos.x * w));
      const y = Math.min(h - ch - 8, Math.max(8, pos.cardPos.y * h));

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.28)";
      ctx.shadowBlur = 22 * s;
      ctx.shadowOffsetY = 8 * s;
      ctx.fillStyle = hexToRgba(lineColor, Math.max(0.25, bgOpacity / 100));
      drawRoundRect(ctx, x, y, cw, ch, 18 * s);
      ctx.fill();
      ctx.restore();

      let curY = y + padY;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      if (priceText) {
        ctx.font = `800 ${priceSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        ctx.fillStyle = priceColor;
        ctx.fillText(priceText, x + padX, curY);
        curY += priceSize + gap;
      }
      lines.forEach((l) => {
        ctx.font = `${l.weight} ${l.size}px "Plus Jakarta Sans", -apple-system, sans-serif`;
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, x + padX, curY);
        curY += l.size + gap;
      });

      hitboxes.push({ id: "card", x, y, w: cw, h: ch, cx: x, cy: y });
    }

    hitboxesRef.current = hitboxes;
  }, [mode, lengthCm, widthCm, price, note, scale, lineColor, priceColor, bgOpacity]);

  const loadFile = useCallback(
    async (file) => {
      if (!file) return;
      fileNameBaseRef.current = (file.name || "ao-thong-so").replace(/\.[^/.]+$/, "");
      let blobToRead = file;
      const lower = (file.name || "").toLowerCase();
      if (lower.endsWith(".heic") || lower.endsWith(".heif") || file.type.includes("heic")) {
        showToast("Đang chuyển đổi ảnh HEIC từ iPhone...");
        try {
          const { heicTo, isHeic } = await import("heic-to");
          const reallyHeic = await isHeic(file);
          if (reallyHeic) {
            blobToRead = await heicTo({ blob: file, type: "image/jpeg", quality: 0.92 });
          }
        } catch (err) {
          console.error("HEIC convert error:", err);
        }
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          imageRef.current = img;
          setHasImage(true);
          requestAnimationFrame(() => renderCanvas());
        };
        img.onerror = () => showToast("Không thể đọc tệp ảnh này.");
        img.src = e.target.result;
      };
      reader.readAsDataURL(blobToRead);
    },
    [renderCanvas, showToast]
  );

  useEffect(() => {
    if (initialFile) {
      loadFile(initialFile);
    }
  }, [initialFile, loadFile]);

  useEffect(() => {
    if (hasImage) renderCanvas();
  }, [hasImage, renderCanvas]);

  // Paste image shortcut
  useEffect(() => {
    function onPaste(e) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) {
            loadFile(f);
            showToast("Đã dán ảnh từ clipboard.");
            break;
          }
        }
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [loadFile, showToast]);

  // Pointer drag handlers on canvas
  function getCanvasCoords(evt) {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) / rect.width) * canvas.width,
      y: ((evt.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function onPointerDown(evt) {
    if (!hasImage) return;
    const pt = getCanvasCoords(evt);
    const hits = hitboxesRef.current;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (pt.x >= h.x && pt.x <= h.x + h.w && pt.y >= h.y && pt.y <= h.y + h.h) {
        draggingRef.current = {
          id: h.id,
          offsetX: pt.x - h.cx,
          offsetY: pt.y - h.cy,
        };
        canvasRef.current.setPointerCapture(evt.pointerId);
        return;
      }
    }
  }

  function onPointerMove(evt) {
    if (!draggingRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const pt = getCanvasCoords(evt);
    const d = draggingRef.current;
    const nx = clamp01((pt.x - d.offsetX) / canvas.width);
    const ny = clamp01((pt.y - d.offsetY) / canvas.height);

    if (d.id === "length") posRef.current.lengthPos = { x: nx, y: ny };
    else if (d.id === "width") posRef.current.widthPos = { x: nx, y: ny };
    else if (d.id === "price") posRef.current.pricePos = { x: nx, y: ny };
    else if (d.id === "card") {
      posRef.current.cardPos = {
        x: Math.max(0, Math.min(0.9, nx)),
        y: Math.max(0, Math.min(0.9, ny)),
      };
    }
    renderCanvas();
  }

  function onPointerUp(evt) {
    if (draggingRef.current && canvasRef.current) {
      try {
        canvasRef.current.releasePointerCapture(evt.pointerId);
      } catch (_) {}
      draggingRef.current = null;
    }
  }

  function resetPositions() {
    posRef.current = {
      lengthPos: { x: 0.16, y: 0.5 },
      widthPos: { x: 0.5, y: 0.91 },
      pricePos: { x: 0.84, y: 0.1 },
      cardPos: { x: 0.05, y: 0.72 },
    };
    renderCanvas();
    showToast("Đã đặt lại vị trí các nhãn.");
  }

  function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas || !hasImage) return;
    const ext = format === "image/png" ? "png" : "jpg";
    const fileName = `${fileNameBaseRef.current}-thong-so.${ext}`;
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`Đã tải xuống ${fileName}`);
      },
      format,
      0.94
    );
  }

  async function handleShare() {
    const canvas = canvasRef.current;
    if (!canvas || !hasImage) return;
    const ext = format === "image/png" ? "png" : "jpg";
    const fileName = `${fileNameBaseRef.current}-thong-so.${ext}`;
    try {
      const blob = await new Promise((res) => canvas.toBlob(res, format, 0.94));
      const file = new File([blob], fileName, { type: format });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Lưu ảnh áo" });
      } else {
        handleDownload();
      }
    } catch (err) {
      if (err?.name !== "AbortError") handleDownload();
    }
  }

  async function handleCopy() {
    const canvas = canvasRef.current;
    if (!canvas || !hasImage) return;
    try {
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Đã sao chép ảnh vào clipboard.");
    } catch (_) {
      showToast("Trình duyệt không hỗ trợ sao chép, hãy dùng nút Tải ảnh.");
    }
  }

  async function handleCloudSave() {
    if (!canvasRef.current || !hasImage) return;
    setSavingCloud(true);
    try {
      await onSaveToCloud(canvasRef.current, {
        batch_id: batchId || null,
        length_cm: lengthCm.trim(),
        width_cm: widthCm.trim(),
        note: note.trim(),
        cost_price: costPrice.trim(),
        sell_price: price.trim(),
      });
    } finally {
      setSavingCloud(false);
    }
  }

  async function handleDriveUpdate() {
    if (!canvasRef.current || !hasImage || !driveFile || !onUpdateDriveFile) return;
    setUpdatingDrive(true);
    try {
      const blob = await new Promise((res) => canvasRef.current.toBlob(res, format, 0.94));
      if (!blob) throw new Error("Không xuất được ảnh từ canvas.");
      await onUpdateDriveFile(driveFile, blob, format);
    } finally {
      setUpdatingDrive(false);
    }
  }

  async function handleDriveDelete() {
    if (!driveFile || !onDeleteDriveFile) return;
    if (!window.confirm(`Chuyển ảnh "${driveFile.name}" vào thùng rác Google Drive?`)) return;
    setDeletingDrive(true);
    try {
      await onDeleteDriveFile(driveFile);
    } finally {
      setDeletingDrive(false);
    }
  }

  function applyPriceSuffix(suffix) {
    const raw = price.replace(/(k|\.000đ|đ)$/i, "").trim();
    if (raw) setPrice(raw + suffix);
  }

  function handleBatchChange(val) {
    setBatchId(val);
    const b = batches.find((x) => x.id === val);
    if (b) {
      const avg = Math.round((b.total_cost || 0) / Math.max(1, b.estimated_qty || 1));
      if (avg > 0) setCostPrice(formatShortVnd(avg));
    }
  }

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Editor Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs md:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            ← Quay lại
          </button>
          <span className="hidden sm:inline text-sm font-bold text-slate-900">
            Chỉnh sửa ảnh &amp; Nhập áo
          </span>
        </div>

        <div className="flex items-center gap-2">
          <AddPhotoButton
            label="Đổi ảnh"
            align="right"
            variant="secondary"
            onPickCamera={onPickCamera}
            onPickGallery={onPickGallery}
            className="w-auto"
          />
          <button
            type="button"
            disabled={!hasImage}
            onClick={resetPositions}
            className="rounded-lg px-2.5 py-2 text-xs md:text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            Đặt lại
          </button>
          <button
            type="button"
            disabled={!hasImage}
            onClick={handleCopy}
            className="hidden md:inline-flex rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Sao chép
          </button>
          <button
            type="button"
            disabled={!hasImage}
            onClick={handleDownload}
            className="hidden md:inline-flex rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Tải ảnh
          </button>
          {driveFile && (
            <>
              <button
                type="button"
                disabled={deletingDrive}
                onClick={handleDriveDelete}
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs md:text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40 cursor-pointer"
              >
                {deletingDrive ? "Đang xóa..." : "Xóa Drive"}
              </button>
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={!hasImage || updatingDrive}
                onClick={handleDriveUpdate}
                className="hidden md:inline-flex rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
              >
                {updatingDrive ? "Đang ghi Drive..." : "Cập nhật Drive"}
              </motion.button>
            </>
          )}
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={!hasImage || savingCloud}
            onClick={handleCloudSave}
            className="hidden md:inline-flex rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
          >
            {savingCloud ? "Đang lưu..." : "Lưu vào kho"}
          </motion.button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[1fr_350px] min-h-0">
        {/* Canvas Stage */}
        <section
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) loadFile(f);
          }}
          className="flex items-center justify-center bg-gradient-to-b from-slate-800 to-slate-900 p-3 md:p-6 min-h-[45vh] lg:min-h-0 overflow-hidden"
        >
          {!hasImage ? (
            <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900/70 p-7 text-center shadow-2xl">
              <div className="mb-3 inline-block rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-300">
                Dosila Studio
              </div>
              <h2 className="text-xl font-extrabold text-white">Chụp hoặc tải ảnh áo</h2>
              <p className="mt-1.5 mb-5 text-xs md:text-sm text-slate-400">
                Chọn chụp trực tiếp bằng camera hoặc tải ảnh có sẵn từ thư viện
              </p>
              <div className="mx-auto max-w-[240px]">
                <AddPhotoButton
                  label="Chọn / Chụp ảnh áo"
                  onPickCamera={onPickCamera}
                  onPickGallery={onPickGallery}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5 max-h-full max-w-full">
              <canvas
                ref={canvasRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                style={{ touchAction: "none" }}
                className="max-h-[54dvh] lg:max-h-[calc(100vh-145px)] max-w-full rounded-xl shadow-2xl cursor-grab active:cursor-grabbing"
              />
              <div className="rounded-full bg-slate-950/70 px-3 py-1 text-[11px] font-medium text-slate-300">
                Kéo thả chữ Dài, Rộng và nhãn Giá đến vị trí bất kỳ
              </div>
            </div>
          )}
        </section>

        {/* Right Controls Sidebar */}
        <aside className="flex flex-col gap-3.5 border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50 p-3.5 md:p-4 pb-36 lg:pb-6 overflow-y-auto">
          {/* Measurements & Price */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Thông số áo &amp; Giá
            </h3>
            <div className="grid grid-cols-2 gap-2.5 mb-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Chiều dài (cm)</label>
                <input
                  type="text"
                  value={lengthCm}
                  onChange={(e) => setLengthCm(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Chiều rộng (cm)</label>
                <input
                  type="text"
                  value={widthCm}
                  onChange={(e) => setWidthCm(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="mb-3">
              <label className="mb-1 block text-xs font-semibold text-slate-600">Giá bán</label>
              <input
                type="text"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
              />
              <div className="mt-1.5 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPriceSuffix("k")}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                >
                  +k
                </button>
                <button
                  type="button"
                  onClick={() => applyPriceSuffix(".000đ")}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                >
                  +.000đ
                </button>
              </div>
            </div>

            <div className="mb-3">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Ghi chú / Size <span className="font-normal text-slate-400">(tùy chọn)</span>
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Size L • Mới 98%"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-dashed border-slate-200 pt-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Thuộc kiện hàng</label>
                <select
                  value={batchId}
                  onChange={(e) => handleBatchChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                >
                  <option value="">Không chọn kiện</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Giá vốn (VNĐ)</label>
                <input
                  type="text"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="VD: 80k"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Collapsible Style Options */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <button
              type="button"
              onClick={() => setStyleOpen((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 cursor-pointer"
            >
              <span>Tùy chỉnh kiểu chữ &amp; màu sắc</span>
              <span>{styleOpen ? "▾" : "▸"}</span>
            </button>

            {styleOpen && (
              <div className="mt-3.5 flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("arrows")}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      mode === "arrows"
                        ? "border-blue-600 bg-blue-50/70 text-blue-700"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <strong className="block text-xs font-bold">Chữ tách rời + Giá</strong>
                    <span className="text-[11px] opacity-80">Kéo thả tự do</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("card")}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      mode === "card"
                        ? "border-blue-600 bg-blue-50/70 text-blue-700"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <strong className="block text-xs font-bold">Thẻ thông số gọn</strong>
                    <span className="text-[11px] opacity-80">Gộp vào 1 khung</span>
                  </button>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Kích thước chữ</span>
                    <span>{scale}%</span>
                  </div>
                  <input
                    type="range"
                    min="60"
                    max="180"
                    value={scale}
                    onChange={(e) => setScale(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-600">Màu nhãn số đo</div>
                  <div className="flex items-center gap-2">
                    {LINE_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setLineColor(c)}
                        style={{ background: c }}
                        className={`h-6 w-6 rounded-full border cursor-pointer ${
                          lineColor === c ? "ring-2 ring-blue-600 ring-offset-2 border-slate-400" : "border-slate-300"
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={lineColor}
                      onChange={(e) => setLineColor(e.target.value)}
                      className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-600">Màu nhãn giá</div>
                  <div className="flex items-center gap-2">
                    {PRICE_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setPriceColor(c)}
                        style={{ background: c }}
                        className={`h-6 w-6 rounded-full border cursor-pointer ${
                          priceColor === c ? "ring-2 ring-blue-600 ring-offset-2 border-slate-400" : "border-slate-300"
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={priceColor}
                      onChange={(e) => setPriceColor(e.target.value)}
                      className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Độ đậm nền nhãn</span>
                    <span>{bgOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={bgOpacity}
                    onChange={(e) => setBgOpacity(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Định dạng xuất</label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="image/jpeg">JPG (Nhẹ, đăng bài nhanh)</option>
                    <option value="image/png">PNG (Chất lượng cao nhất)</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Action Bar when image is loaded */}
      {hasImage && (
        <div className="fixed left-0 right-0 bottom-[56px] z-40 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur-md md:hidden">
          {driveFile ? (
            <button
              type="button"
              disabled={updatingDrive}
              onClick={handleDriveUpdate}
              className="flex-[1.3] rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
            >
              {updatingDrive ? "Đang ghi..." : "Cập nhật Drive"}
            </button>
          ) : (
            <button
              type="button"
              disabled={savingCloud}
              onClick={handleCloudSave}
              className="flex-[1.3] rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
            >
              {savingCloud ? "Đang lưu..." : "Lưu vào kho"}
            </button>
          )}
          {driveFile && (
            <button
              type="button"
              disabled={savingCloud}
              onClick={handleCloudSave}
              className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
            >
              {savingCloud ? "..." : "Lưu kho"}
            </button>
          )}
          {!driveFile && supportsFileShare && (
            <button
              type="button"
              onClick={handleShare}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-800"
            >
              Lưu Ảnh
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-800"
          >
            Tải về
          </button>
        </div>
      )}
    </div>
  );
}
