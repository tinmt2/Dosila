import React from "react";
import { motion } from "framer-motion";
import { formatShortVnd, formatDateVi } from "../lib/format";

export default function BatchesView({
  batches,
  products,
  orders,
  onOpenNewBatch,
  onDeleteBatch,
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="mx-auto w-full max-w-[1180px] px-4 py-5 md:px-8 md:py-8 pb-24 md:pb-12"
    >
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-slate-900">
            Kiện hàng &amp; Nguồn hàng
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi vốn nhập, giá vốn bình quân &amp; tiến độ hoàn vốn từng kiện
          </p>
        </div>
        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={onOpenNewBatch}
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 cursor-pointer"
        >
          + Nhập kiện mới
        </motion.button>
      </div>

      {batches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">
          Chưa có kiện hàng nào. Bấm <strong>+ Nhập kiện mới</strong> để thêm lô hàng đầu tiên của shop.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {batches.map((b, idx) => {
            const items = products.filter((p) => p.batch_id === b.id);
            const soldItems = items.filter((p) => p.status === "sold");
            const soldIds = new Set(soldItems.map((p) => p.id));
            const batchRevenue = orders
              .filter((o) => o.status === "completed" && soldIds.has(o.product_id))
              .reduce((s, o) => s + (o.sold_price || 0), 0);

            const totalCost = b.total_cost || 0;
            const avgCost = Math.round(totalCost / Math.max(1, b.estimated_qty || 1));
            const net = batchRevenue - totalCost;
            const pct = totalCost > 0 ? Math.min(100, Math.round((batchRevenue / totalCost) * 100)) : 0;

            return (
              <motion.div
                key={b.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04 }}
                whileHover={{ y: -3 }}
                className="flex flex-col gap-3.5 rounded-2xl border border-slate-200/70 bg-white p-5 shadow-xs hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{b.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {b.supplier || "Chưa ghi nguồn"} • Nhập {formatDateVi(b.import_date)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteBatch(b)}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3">
                  <div>
                    <span className="block text-[11px] text-slate-500">Vốn kiện</span>
                    <strong className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatShortVnd(totalCost)}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">Vốn TB / cái</span>
                    <strong className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatShortVnd(avgCost)}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500">Bán / Nhập</span>
                    <strong className="text-sm font-bold text-slate-900 tabular-nums">
                      {soldItems.length} / {items.length}
                    </strong>
                  </div>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    className={`h-full rounded-full ${net >= 0 ? "bg-emerald-500" : "bg-blue-600"}`}
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    Đã thu: <strong className="text-slate-900">{formatShortVnd(batchRevenue)}</strong> ({pct}%)
                  </span>
                  <span className={`font-bold ${net >= 0 ? "text-emerald-600" : "text-amber-600"}`}>
                    {net >= 0
                      ? `Lãi +${formatShortVnd(net)}`
                      : `Thiếu ${formatShortVnd(Math.abs(net))} hoàn vốn`}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
