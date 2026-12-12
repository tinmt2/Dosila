import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

export default function AddPhotoButton({
  label = "+ Thêm áo mới",
  align = "left",
  variant = "primary",
  onPickCamera,
  onPickGallery,
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const btnClasses =
    variant === "primary"
      ? "bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-md shadow-blue-600/25 hover:shadow-lg hover:shadow-blue-600/30"
      : "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50 shadow-xs";

  const alignClasses =
    align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left";

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all cursor-pointer w-full ${btnClasses}`}
      >
        <span>{label}</span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.18 }}
          className="text-[11px] opacity-80"
        >
          ▾
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 450, damping: 28 }}
            className={`absolute top-[calc(100%+8px)] ${alignClasses} z-50 min-w-[230px] rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xl shadow-slate-900/10`}
          >
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onPickCamera();
              }}
              className="flex w-full flex-col rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-blue-50 cursor-pointer"
            >
              <span className="text-sm font-bold text-slate-900">Chụp ảnh trực tiếp</span>
              <span className="text-xs text-slate-500">Mở camera chụp áo ngay</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onPickGallery();
              }}
              className="flex w-full flex-col rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-blue-50 cursor-pointer"
            >
              <span className="text-sm font-bold text-slate-900">Tải ảnh từ máy</span>
              <span className="text-xs text-slate-500">JPG, PNG, WebP, HEIC iPhone</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
