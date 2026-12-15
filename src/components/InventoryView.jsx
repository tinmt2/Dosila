import React, { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatVnd, formatShortVnd, daysBetween } from "../lib/format";

const STATUS_TABS = [
  { id: "available", label: "Đang bán" },
  { id: "reserved", label: "Đã giữ" },
  { id: "sold", label: "Đã bán" },
  { id: "old", label: "Tồn > 30 ngày" },
  { id: "all", label: "Tất cả" },
];

const STATUS_BADGE = {
  available: { text: "Đang bán", cls: "bg-emerald-500 text-white" },
  reserved: { text: "Đã giữ", cls: "bg-amber-500 text-white" },
  sold: { text: "Đã bán", cls: "bg-slate-600 text-white" },
  cancelled: { text: "Hủy", cls: "bg-slate-400 text-white" },
};

export default function InventoryView({
  products,
  batches,
  onSelectProduct,
  onOpenDrive,
}) {
  const [status, setStatus] = useState("available");
  const [search, setSearch] = useState("");
  const [batchId, setBatchId] = useState("");

  const batchMap = useMemo(() => {
    const m = {};
    batches.forEach((b) => {
      m[b.id] = b.name;
    });
    return m;
  }, [batches]);

  const summary = useMemo(() => {
    const avail = products.filter((p) => p.status === "available");
    const stockCost = avail.reduce((s, p) => s + (p.cost_price || 0), 0);
    const oldCount = avail.filter((p) => daysBetween(p.created_at) >= 30).length;
    return { count: avail.length, stockCost, oldCount };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return products.filter((p) => {
      if (status === "old") {
        if (p.status !== "available" || daysBetween(p.created_at) < 30) return false;
      } else if (status !== "all" && p.status !== status) {
        return false;
      }
      if (batchId && p.batch_id !== batchId) return false;
      if (q) {
        const hay = `${p.code} ${p.length_cm} ${p.width_cm} ${p.note} ${batchMap[p.batch_id] || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, status, search, batchId, batchMap]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="mx-auto w-full max-w-[1180px] px-4 py-5 md:px-8 md:py-8 pb-24 md:pb-12"
    >
      <div className="mb-4 md:mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="hidden md:block text-2xl font-extrabold tracking-tight text-slate-900">
            Kho hàng
          </h2>
          <p className="md:mt-1 text-xs md:text-sm text-slate-500">
            Đang bán: <strong>{summary.count}</strong> áo • Vốn tồn:{" "}
            <strong>{formatShortVnd(summary.stockCost)}</strong>
            {summary.oldCount > 0 ? ` • Tồn > 30 ngày: ${summary.oldCount}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenDrive}
            className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs md:text-sm font-bold text-blue-700 shadow-xs transition hover:-translate-y-0.5 hover:bg-blue-100 cursor-pointer"
          >
            Album Drive
          </button>
          <a
            href="/shop"
            className="hidden md:inline-flex rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:-translate-y-0.5 hover:bg-slate-50"
          >
            Trang khách
          </a>
        </div>
      </div>

      {/* Search & Batch Filter */}
      <div className="mb-3.5 flex flex-wrap gap-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm mã (DS-0001), dài/rộng (70, 54), size..."
          className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base md:text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
        />
        <select
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base md:text-sm text-slate-700 outline-none focus:border-blue-500"
        >
          <option value="">Tất cả kiện hàng</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {/* Animated Status Pills */}
      <div className="mb-5 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {STATUS_TABS.map((t) => {
          const active = status === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatus(t.id)}
              className={`relative rounded-full px-4 py-2 text-xs md:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active ? "text-white" : "text-slate-600 hover:text-slate-900 bg-white border border-slate-200/80"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="invStatusPill"
                  transition={{ type: "spring", stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-blue-600 shadow-md shadow-blue-600/25"
                />
              )}
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Product Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">
          Chưa có chiếc áo nào trong mục này. Bấm nút <strong>+ Thêm áo mới</strong> để chụp hoặc tải ảnh lên.
        </div>
      ) : (
        <motion.div
          layout
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4"
        >
          <AnimatePresence>
            {filtered.map((p) => {
              const days = daysBetween(p.created_at);
              const badge = STATUS_BADGE[p.status] || STATUS_BADGE.available;
              const dims = [p.length_cm ? `D${p.length_cm}` : "", p.width_cm ? `R${p.width_cm}` : ""]
                .filter(Boolean)
                .join(" • ");
              return (
                <motion.article
                  key={p.id}
                  layout
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onSelectProduct(p)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-xs transition-shadow hover:shadow-md cursor-pointer"
                >
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-slate-900">
                    {p.image_url && (
                      <img
                        src={p.image_url}
                        alt={p.code}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    )}
                    <span
                      className={`absolute top-2 left-2 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 p-2.5 md:p-3">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-500">{p.code}</span>
                      <span className="text-sm font-extrabold text-red-500 tabular-nums">
                        {formatShortVnd(p.sell_price)}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-slate-700 truncate">
                      {dims || p.note || "Chưa ghi số đo"}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Vốn {formatShortVnd(p.cost_price)}</span>
                      <span>{days === 0 ? "Hôm nay" : `${days} ngày`}</span>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}
    </motion.div>
  );
}
