import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { supabase, APP_CONFIG } from "../lib/supabase";
import { formatVnd, formatShortVnd } from "../lib/format";

const PRICE_FILTERS = [
  { id: "all", label: "Tất cả giá" },
  { id: "under150", label: "Dưới 150k" },
  { id: "150to250", label: "150k – 250k" },
  { id: "over250", label: "Trên 250k" },
];

export default function PublicShopView() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [priceFilter, setPriceFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState("");
  const [isOwner, setIsOwner] = useState(false);

  const zaloPhone = (APP_CONFIG.ZALO_PHONE || "").replace(/[^0-9]/g, "");

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  }

  useEffect(() => {
    document.title = APP_CONFIG.SHOP_NAME;
    supabase.auth.getSession().then(({ data }) => {
      setIsOwner(Boolean(data?.session?.user));
    });
    async function load() {
      try {
        const { data, error } = await supabase.rpc("get_public_catalog");
        if (error) throw error;
        setItems(data || []);
      } catch (err) {
        setErrorMsg("Chưa kích hoạt chế độ xem công khai (cần chạy supabase_public_shop.sql).");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    let list = items.filter((item) => {
      const price = Number(item.sell_price) || 0;
      if (priceFilter === "under150" && price >= 150000) return false;
      if (priceFilter === "150to250" && (price < 150000 || price > 250000)) return false;
      if (priceFilter === "over250" && price <= 250000) return false;
      if (q) {
        const hay = `${item.code} ${item.length_cm} ${item.width_cm} ${item.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sort === "price-asc") list = [...list].sort((a, b) => (a.sell_price || 0) - (b.sell_price || 0));
    if (sort === "price-desc") list = [...list].sort((a, b) => (b.sell_price || 0) - (a.sell_price || 0));
    return list;
  }, [items, search, priceFilter, sort]);

  function buildMsg(item) {
    return `Shop ơi mình muốn hỏi áo mã ${item.code} (Dài ${item.length_cm || "-"}cm / Rộng ${item.width_cm || "-"}cm • ${formatShortVnd(item.sell_price)})`;
  }

  function handleZalo(item) {
    const msg = buildMsg(item);
    navigator.clipboard?.writeText(msg).catch(() => {});
    if (zaloPhone) {
      showToast("Đã copy mã áo! Đang mở Zalo shop...");
      window.open(`https://zalo.me/${zaloPhone}`, "_blank", "noopener");
    } else {
      showToast(`Đã copy: ${msg}`);
    }
  }

  function handleCopy(item) {
    const msg = buildMsg(item);
    navigator.clipboard?.writeText(msg).catch(() => {});
    showToast(`Đã sao chép thông tin áo ${item.code}`);
  }

  return (
    <div className="min-h-dvh bg-[#f8fafc] text-slate-900">
      <header
        style={{ paddingTop: "calc(12px + env(safe-area-inset-top))" }}
        className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-4 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isOwner && (
              <a
                href="/"
                className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-xs hover:bg-slate-50 transition"
              >
                ← Quản trị
              </a>
            )}
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-900 text-base font-extrabold text-white">
              D
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-extrabold leading-tight truncate">{APP_CONFIG.SHOP_NAME}</h1>
              <p className="text-xs text-slate-500 truncate">{APP_CONFIG.SHOP_TAGLINE}</p>
            </div>
          </div>
          {zaloPhone && (
            <a
              href={`https://zalo.me/${zaloPhone}`}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-full bg-[#0068ff] px-4 py-2 text-xs md:text-sm font-bold text-white shadow-sm hover:bg-blue-700 transition"
            >
              Zalo Shop
            </a>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-3.5 py-5 md:px-5 pb-16">
        <div className="mb-4 flex flex-col gap-3">
          <div className="flex gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã áo (DS-0001), size, dài/rộng (70, 54)..."
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base md:text-sm outline-none focus:border-slate-900"
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs md:text-sm text-slate-700 outline-none"
            >
              <option value="newest">Mới nhất</option>
              <option value="price-asc">Giá thấp → cao</option>
              <option value="price-desc">Giá cao → thấp</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {PRICE_FILTERS.map((f) => {
              const active = priceFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPriceFilter(f.id)}
                  className={`relative rounded-full px-4 py-1.5 text-xs md:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                    active ? "text-white" : "border border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="shopPricePill"
                      className="absolute inset-0 rounded-full bg-slate-900"
                    />
                  )}
                  <span className="relative z-10">{f.label}</span>
                </button>
              );
            })}
          </div>

          <div className="text-xs font-medium text-slate-500">
            {loading ? "Đang tải sản phẩm..." : `Hiện có ${filtered.length} mẫu đang có sẵn`}
          </div>
        </div>

        {errorMsg ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            {errorMsg}
          </div>
        ) : !loading && filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <h3 className="text-base font-bold text-slate-800">Chưa có áo phù hợp</h3>
            <p className="mt-1 text-xs text-slate-500">
              Thử xóa bộ lọc hoặc nhắn Zalo shop để được tư vấn thêm mẫu mới nhé!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
            {filtered.map((item) => {
              const dims = [
                item.length_cm ? `Dài ${item.length_cm}cm` : "",
                item.width_cm ? `Rộng ${item.width_cm}cm` : "",
              ]
                .filter(Boolean)
                .join(" • ");
              return (
                <motion.article
                  key={item.id}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setSelected(item)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs hover:shadow-md transition-shadow cursor-pointer"
                >
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-slate-900">
                    {item.image_url && (
                      <img
                        src={item.image_url}
                        alt={item.code}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    )}
                    <span className="absolute top-2 left-2 rounded-full bg-slate-900/80 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      {item.code}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 p-3">
                    <div className="text-base font-extrabold text-red-500 tabular-nums">
                      {formatVnd(item.sell_price)}
                    </div>
                    <div className="text-xs font-semibold text-slate-700">{dims || "Xem chi tiết số đo"}</div>
                    {item.note && <div className="text-xs text-slate-500 truncate">{item.note}</div>}
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </main>

      {/* Detail Sheet */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelected(null)}
            className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/60 md:p-4"
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[92dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-3xl md:rounded-2xl bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-base font-extrabold">Mẫu {selected.code}</h3>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm text-slate-600 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="overflow-y-auto p-4 md:p-5">
                {selected.image_url && (
                  <img
                    src={selected.image_url}
                    alt={selected.code}
                    className="mb-3.5 max-h-[46dvh] w-full rounded-xl bg-slate-900 object-contain"
                  />
                )}
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-2xl font-extrabold text-red-500 tabular-nums">
                    {formatVnd(selected.sell_price)}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                    Còn 1 chiếc duy nhất
                  </span>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                    <span className="block text-[11px] text-slate-500">Chiều dài</span>
                    <strong className="text-sm">
                      {selected.length_cm ? `${selected.length_cm} cm` : "Đang cập nhật"}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                    <span className="block text-[11px] text-slate-500">Chiều rộng</span>
                    <strong className="text-sm">
                      {selected.width_cm ? `${selected.width_cm} cm` : "Đang cập nhật"}
                    </strong>
                  </div>
                </div>
                {selected.note && <p className="mb-4 text-sm text-slate-600">{selected.note}</p>}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleZalo(selected)}
                    className="w-full rounded-xl bg-[#0068ff] py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer"
                  >
                    Liên hệ Zalo hỏi mẫu này
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(selected)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Sao chép mã áo ({selected.code})
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
