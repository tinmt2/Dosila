import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { formatVnd, formatShortVnd, formatDateVi } from "../lib/format";

const PERIODS = [
  { id: "month", label: "Tháng này" },
  { id: "week", label: "7 ngày qua" },
  { id: "today", label: "Hôm nay" },
  { id: "all", label: "Tất cả" },
];

function isInPeriod(isoDate, period) {
  if (period === "all") return true;
  const d = new Date(isoDate);
  const now = new Date();
  if (period === "today") return d.toDateString() === now.toDateString();
  if (period === "week") return now.getTime() - d.getTime() <= 7 * 86400000;
  if (period === "month") {
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }
  return true;
}

export default function RevenueView({
  products,
  orders,
  expenses,
  onOpenExpense,
  onConfirmOrder,
  onReturnOrder,
  onDeleteExpense,
}) {
  const [period, setPeriod] = useState("month");
  const [hoveredDay, setHoveredDay] = useState(null);

  const stats = useMemo(() => {
    const periodOrders = orders.filter(
      (o) => o.status === "completed" && isInPeriod(o.created_at, period)
    );
    const periodExpenses = expenses.filter((ex) =>
      isInPeriod(ex.expense_date || ex.created_at, period)
    );
    const revenue = periodOrders.reduce((s, o) => s + (o.sold_price || 0), 0);
    const cogs = periodOrders.reduce((s, o) => s + (o.cost_price || 0), 0);
    const expenseSum = periodExpenses.reduce((s, ex) => s + (ex.amount || 0), 0);
    const profit = revenue - cogs - expenseSum;
    const margin = revenue > 0 ? Math.round((profit / revenue) * 100) : 0;
    const stockValue = products
      .filter((p) => p.status === "available")
      .reduce((s, p) => s + (p.cost_price || 0), 0);

    return {
      revenue,
      cogs,
      expenseSum,
      profit,
      margin,
      orderCount: periodOrders.length,
      stockValue,
    };
  }, [orders, expenses, products, period]);

  // 7-day mini revenue chart data
  const chartDays = useMemo(() => {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toDateString();
      const label = `${d.getDate()}/${d.getMonth() + 1}`;
      const dayOrders = orders.filter(
        (o) => o.status === "completed" && new Date(o.created_at).toDateString() === key
      );
      const rev = dayOrders.reduce((s, o) => s + (o.sold_price || 0), 0);
      const prof = dayOrders.reduce((s, o) => s + ((o.sold_price || 0) - (o.cost_price || 0)), 0);
      days.push({ key, label, rev, prof, count: dayOrders.length });
    }
    const maxVal = Math.max(1, ...days.map((d) => d.rev));
    return { days, maxVal };
  }, [orders]);

  const kpis = [
    {
      label: "Doanh thu",
      value: formatVnd(stats.revenue),
      sub: `${stats.orderCount} đơn hoàn thành`,
      highlight: false,
    },
    {
      label: "Tiền vốn hàng bán",
      value: formatVnd(stats.cogs),
      sub: `Vốn tồn kho: ${formatShortVnd(stats.stockValue)}`,
      highlight: false,
    },
    {
      label: "Chi phí khác",
      value: formatVnd(stats.expenseSum),
      sub: "Túi gói, ads, ship bù...",
      highlight: false,
    },
    {
      label: "Lãi ròng thực tế",
      value: formatVnd(stats.profit),
      sub: `Biên lãi ròng: ${stats.margin}%`,
      highlight: true,
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="mx-auto w-full max-w-[1180px] px-4 py-5 md:px-8 md:py-8 pb-24 md:pb-12"
    >
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-slate-900">
            Tổng quan &amp; Doanh thu
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi tình hình bán hàng, tồn kho và lãi ròng của shop
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/shop"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs md:text-sm font-semibold text-slate-700 shadow-xs transition hover:-translate-y-0.5 hover:bg-slate-50"
          >
            Trang khách
          </a>
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={onOpenExpense}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs md:text-sm font-semibold text-slate-800 shadow-xs transition hover:-translate-y-0.5 hover:bg-slate-50 cursor-pointer"
          >
            + Ghi chi phí
          </motion.button>
        </div>
      </div>

      {/* Animated Period Pills */}
      <div className="mb-5 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {PERIODS.map((p) => {
          const active = period === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`relative rounded-full px-4 py-2 text-xs md:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active ? "text-white" : "text-slate-600 hover:text-slate-900 bg-white border border-slate-200/80"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="revPeriodPill"
                  transition={{ type: "spring", stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-blue-600 shadow-md shadow-blue-600/25"
                />
              )}
              <span className="relative z-10">{p.label}</span>
            </button>
          );
        })}
      </div>

      {/* KPI Grid */}
      <div className="mb-6 grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {kpis.map((item, idx) => (
          <motion.div
            key={item.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05, type: "spring", stiffness: 360, damping: 28 }}
            whileHover={{ y: -3 }}
            className={`rounded-2xl border p-4 md:p-5 transition-shadow ${
              item.highlight
                ? "border-emerald-200 bg-gradient-to-br from-emerald-50/90 to-white shadow-sm hover:shadow-md hover:shadow-emerald-500/10"
                : "border-slate-200/70 bg-white shadow-xs hover:shadow-md"
            }`}
          >
            <div className="text-xs font-semibold text-slate-500">{item.label}</div>
            <div
              className={`mt-2 text-xl md:text-2xl font-extrabold tracking-tight tabular-nums ${
                item.highlight ? "text-emerald-600" : "text-slate-900"
              }`}
            >
              {item.value}
            </div>
            <div className="mt-1.5 text-xs text-slate-500">{item.sub}</div>
          </motion.div>
        ))}
      </div>

      {/* Interactive 7-day Revenue Chart */}
      <div className="mb-6 rounded-2xl border border-slate-200/70 bg-white p-4 md:p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm md:text-base font-bold text-slate-900">Biểu đồ doanh thu 7 ngày gần nhất</h3>
            <p className="text-xs text-slate-500">
              {hoveredDay
                ? `Ngày ${hoveredDay.label}: Doanh thu ${formatVnd(hoveredDay.rev)} • Lãi gộp ${formatVnd(hoveredDay.prof)} (${hoveredDay.count} đơn)`
                : "Rê chuột hoặc chạm vào cột để xem chi tiết từng ngày"}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-7 items-end gap-2 md:gap-4 h-36 pt-4">
          {chartDays.days.map((d) => {
            const pct = d.rev > 0 ? Math.max(10, Math.round((d.rev / chartDays.maxVal) * 100)) : 4;
            const isHovered = hoveredDay?.key === d.key;
            return (
              <div
                key={d.key}
                onMouseEnter={() => setHoveredDay(d)}
                onMouseLeave={() => setHoveredDay(null)}
                onClick={() => setHoveredDay(d)}
                className="flex h-full flex-col items-center justify-end gap-2 cursor-pointer group"
              >
                <span className="text-[10px] font-semibold text-slate-400 group-hover:text-blue-600 transition-colors tabular-nums">
                  {d.rev > 0 ? formatShortVnd(d.rev) : ""}
                </span>
                <div className="relative flex w-full max-w-[44px] flex-1 items-end rounded-xl bg-slate-100/80 p-1">
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${pct}%` }}
                    transition={{ type: "spring", stiffness: 260, damping: 24 }}
                    className={`w-full rounded-lg transition-colors ${
                      d.rev > 0
                        ? isHovered
                          ? "bg-blue-700"
                          : "bg-blue-500"
                        : "bg-slate-200"
                    }`}
                  />
                </div>
                <span className="text-[11px] font-medium text-slate-500">{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2-Column Split: Recent Orders & Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-4 md:gap-5 items-start">
        {/* Recent Orders */}
        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 md:p-5 shadow-xs">
          <h3 className="mb-3.5 text-base font-bold text-slate-900">Đơn hàng gần đây</h3>
          {orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
              Chưa có đơn hàng nào. Vào <strong>Kho hàng</strong> → chọn áo → bấm <strong>Chốt bán</strong>.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {orders.slice(0, 25).map((o) => {
                const isReturned = o.status === "returned";
                const isPending = o.status === "pending";
                const itemProfit = (o.sold_price || 0) - (o.cost_price || 0);
                return (
                  <motion.div
                    key={o.id}
                    whileHover={{ y: -1 }}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                      isPending
                        ? "border-amber-300 bg-amber-50/60"
                        : "border-slate-100 bg-slate-50/60 hover:bg-white hover:shadow-xs"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {isPending ? "[Mới] " : ""}
                        {o.product_code || "SP"} • {o.customer_name || "Khách lẻ"}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 truncate">
                        {o.channel}
                        {o.customer_contact ? ` • ${o.customer_contact}` : ""} • {formatDateVi(o.created_at)}
                        {o.note ? ` • ${o.note}` : ""}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <strong
                        className={`text-sm tabular-nums ${
                          isReturned ? "text-slate-400 line-through" : "text-slate-900"
                        }`}
                      >
                        {formatVnd(o.sold_price)}
                      </strong>
                      {isReturned ? (
                        <span className="text-[11px] text-slate-400">Đã hủy / hoàn</span>
                      ) : isPending ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onConfirmOrder(o)}
                            className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700 cursor-pointer"
                          >
                            Xác nhận bán
                          </button>
                          <button
                            type="button"
                            onClick={() => onReturnOrder(o)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-emerald-600">
                            Lãi +{formatShortVnd(itemProfit)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onReturnOrder(o)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Hoàn hàng
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* Expenses */}
        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 md:p-5 shadow-xs">
          <h3 className="mb-3.5 text-base font-bold text-slate-900">Chi phí phát sinh</h3>
          {expenses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
              Chưa ghi khoản chi phí nào.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {expenses.slice(0, 20).map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3 hover:bg-white transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">{ex.title}</div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {formatDateVi(ex.expense_date || ex.created_at)}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <strong className="text-sm font-bold text-red-600 tabular-nums">
                      -{formatVnd(ex.amount)}
                    </strong>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(ex.id)}
                      className="text-[11px] font-semibold text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
