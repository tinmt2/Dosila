import React, { useMemo, useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatVnd, formatShortVnd, formatDateVi, parsePrice } from "../lib/format";
import { normalizeCustomerKey } from "../lib/supabase";

const VIEW_MODES = [
  { id: "customers", label: "Khách hàng" },
  { id: "orders", label: "Tất cả đơn hàng" },
];

const CUSTOMER_FILTERS = [
  { id: "all", label: "Tất cả" },
  { id: "has_orders", label: "Có đơn hàng" },
  { id: "pending_order", label: "Có đơn chờ" },
  { id: "deposited", label: "Đã cọc" },
  { id: "pending_deposit", label: "Chờ cọc" },
];

const ORDER_STATUS_FILTERS = [
  { id: "all", label: "Tất cả" },
  { id: "pending", label: "Chờ xử lý" },
  { id: "shipping", label: "Đang giao" },
  { id: "completed", label: "Hoàn thành" },
  { id: "returned", label: "Hoàn hàng" },
];

const STATUS_META = {
  pending: { label: "Chờ xử lý", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  shipping: { label: "Đang giao", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  completed: { label: "Hoàn thành", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  returned: { label: "Hoàn hàng", cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

function parseSmartPrice(raw) {
  if (typeof raw === "number") {
    if (raw <= 0) return 0;
    return raw < 1000 ? Math.round(raw * 1000) : Math.round(raw);
  }
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return 0;
  if (s.includes("k")) return parsePrice(s);
  const digits = s.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const n = parseInt(digits, 10);
  if (Number.isNaN(n) || n <= 0) return 0;
  return n < 1000 ? n * 1000 : n;
}

function getOrderCustomerKey(order) {
  if (order.customer_key) return normalizeCustomerKey({ customer_key: order.customer_key });
  const contact = String(order.customer_contact || "").trim();
  if (contact.startsWith("@")) {
    return normalizeCustomerKey({ tiktok_id: contact });
  }
  const digits = contact.replace(/[^0-9]/g, "");
  if (digits.length >= 8) return digits;
  return normalizeCustomerKey({ name: order.customer_name || "Khách lẻ" });
}

function getOrderFinalTotal(order) {
  const goods = Number(order.sold_price) || 0;
  const dep = Number(order.deposit_amount) || 0;
  const ship = Number(order.shipping_fee) || 0;
  return Math.max(0, goods - dep + ship);
}

function buildOrderBillText(order, customer) {
  const details = order.bill_details || {};
  const qty = Number(order.total_qty) || 1;
  const goods = Number(order.sold_price) || 0;
  const dep = Number(order.deposit_amount) || 0;
  const ship = Number(order.shipping_fee) || 0;
  const finalTotal = getOrderFinalTotal(order);

  const name = customer?.name || order.customer_name || "Khách hàng";
  const tiktok = customer?.tiktok_id
    ? ` (@${customer.tiktok_id})`
    : String(order.customer_contact || "").startsWith("@")
      ? ` (${order.customer_contact})`
      : "";

  const lines = [`Báo đơn ${name}${tiktok} (${qty} áo):`];

  const fQty = parseInt(details.flatQty, 10) || 0;
  const fPrice = parseSmartPrice(details.flatPrice);
  const otherRows = Array.isArray(details.otherRows) ? details.otherRows : [];

  if (fQty > 0 && fPrice > 0) {
    lines.push(`- ${fQty} áo đồng giá ${formatShortVnd(fPrice)} = ${formatVnd(fQty * fPrice)}`);
  }
  otherRows.forEach((r) => {
    const q = parseInt(r.qty, 10) || 0;
    const p = parseSmartPrice(r.price);
    if (q > 0 && p > 0) {
      lines.push(`- ${q} áo giá ${formatShortVnd(p)} = ${formatVnd(q * p)}`);
    }
  });

  if (fQty === 0 && otherRows.length === 0 && order.product_code) {
    lines.push(`- Sản phẩm: ${order.product_code}`);
  }

  lines.push(`- Tiền hàng: ${formatVnd(goods)}`);
  if (dep > 0) lines.push(`- Đã cọc: -${formatVnd(dep)}`);
  if (ship > 0) lines.push(`- Ship toàn quốc: +${formatVnd(ship)}`);
  else lines.push(`- Ship: Freeship (0đ)`);
  lines.push(`=> Tổng thanh toán: ${formatVnd(finalTotal)}`);

  const addr = order.customer_address || customer?.address;
  const phone = customer?.phone || (!String(order.customer_contact || "").startsWith("@") ? order.customer_contact : "");
  if (phone) lines.push(`- SĐT: ${phone}`);
  if (addr) lines.push(`- Địa chỉ: ${addr}`);

  return lines.join("\n");
}

function getOrderItemsSummary(order) {
  const details = order.bill_details || {};
  const parts = [];
  const fQty = parseInt(details.flatQty, 10) || 0;
  const fPrice = parseSmartPrice(details.flatPrice);
  if (fQty > 0 && fPrice > 0) {
    parts.push(`${fQty} áo đồng giá ${formatShortVnd(fPrice)}`);
  }
  const otherRows = Array.isArray(details.otherRows) ? details.otherRows : [];
  otherRows.forEach((r) => {
    const q = parseInt(r.qty, 10) || 0;
    const p = parseSmartPrice(r.price);
    if (q > 0 && p > 0) {
      parts.push(`${q} áo ${formatShortVnd(p)}`);
    }
  });
  if (parts.length > 0) return parts.join(" · ");
  return order.product_code || "Đơn hàng";
}

export default function OrdersView({
  orders,
  customers,
  liveDeposits,
  onSaveCustomer,
  onDeleteCustomer,
  onSaveBillOrder,
  onUpdateOrderStatus,
  onDeleteOrder,
  showToast,
}) {
  const [viewMode, setViewMode] = useState("customers");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedCustomerKey, setSelectedCustomerKey] = useState(null);

  // Modals
  const [customerModalData, setCustomerModalData] = useState(null); // null | {} (new) | customerObj (edit)
  const [orderModalState, setOrderModalState] = useState(null); // null | { customer?, order? }

  // Build unified customer directory from customers + liveDeposits + orders
  const unifiedCustomers = useMemo(() => {
    const map = new Map();

    const ensure = (key, seed = {}) => {
      if (!key) return null;
      if (!map.has(key)) {
        map.set(key, {
          customer_key: key,
          id: seed.id || null,
          name: seed.name || key,
          tiktok_id: seed.tiktok_id || "",
          phone: seed.phone || "",
          address: seed.address || "",
          channel: seed.channel || "TikTok Live",
          note: seed.note || "",
          deposit_status: "none",
          deposit_amount: 0,
          orders: [],
          lastActivity: seed.updated_at || seed.created_at || "",
        });
      }
      return map.get(key);
    };

    // 1. Saved CRM customers
    (customers || []).forEach((c) => {
      const key = normalizeCustomerKey(c);
      const entry = ensure(key, c);
      if (!entry) return;
      entry.id = c.id;
      entry.name = c.name || entry.name;
      entry.tiktok_id = c.tiktok_id || entry.tiktok_id;
      entry.phone = c.phone || entry.phone;
      entry.address = c.address || entry.address;
      entry.channel = c.channel || entry.channel;
      entry.note = c.note || entry.note;
      if (c.updated_at && c.updated_at > entry.lastActivity) entry.lastActivity = c.updated_at;
    });

    // 2. TikTok Live deposits (only customers with deposit/pending/note)
    (liveDeposits || []).forEach((d) => {
      const st =
        d.deposit_status === "deposited" || d.deposit_status === "pending"
          ? d.deposit_status
          : d.is_deposited
            ? "deposited"
            : "none";
      if (st === "none" && !(Number(d.deposit_amount) > 0) && !d.note) return;
      const key = normalizeCustomerKey({ tiktok_id: d.unique_id });
      const entry = ensure(key, {
        name: d.nickname || d.unique_id,
        tiktok_id: d.unique_id,
        channel: "TikTok Live",
        note: d.note || "",
        updated_at: d.updated_at,
      });
      if (!entry) return;
      if (!entry.tiktok_id) entry.tiktok_id = d.unique_id;
      if (entry.name === key && d.nickname) entry.name = d.nickname;
      if (!entry.note && d.note) entry.note = d.note;
      entry.deposit_status = st;
      entry.deposit_amount = Math.max(entry.deposit_amount, Number(d.deposit_amount) || 0);
      if (d.updated_at && d.updated_at > entry.lastActivity) entry.lastActivity = d.updated_at;
    });

    // 3. Attach orders
    (orders || []).forEach((o) => {
      const key = getOrderCustomerKey(o);
      const contact = String(o.customer_contact || "").trim();
      const isTiktok = contact.startsWith("@");
      const entry = ensure(key, {
        name: o.customer_name || (isTiktok ? contact.slice(1) : "Khách lẻ"),
        tiktok_id: isTiktok ? contact.slice(1).toLowerCase() : "",
        phone: !isTiktok ? contact : "",
        address: o.customer_address || "",
        channel: o.channel || "Zalo",
        created_at: o.created_at,
      });
      if (!entry) return;
      if (!entry.phone && !isTiktok && contact) entry.phone = contact;
      if (!entry.tiktok_id && isTiktok) entry.tiktok_id = contact.slice(1).toLowerCase();
      if (!entry.address && o.customer_address) entry.address = o.customer_address;
      entry.orders.push(o);
      if (o.created_at && o.created_at > entry.lastActivity) entry.lastActivity = o.created_at;
    });

    const list = Array.from(map.values()).map((c) => {
      c.orders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const activeOrders = c.orders.filter((o) => o.status !== "returned");
      const pendingOrders = c.orders.filter((o) => o.status === "pending" || o.status === "shipping");
      const completedOrders = c.orders.filter((o) => o.status === "completed");
      const totalSpent = activeOrders.reduce((s, o) => s + (Number(o.sold_price) || 0), 0);
      return {
        ...c,
        totalOrders: c.orders.length,
        pendingOrderCount: pendingOrders.length,
        completedOrderCount: completedOrders.length,
        totalSpent,
      };
    });

    list.sort((a, b) => {
      if (b.pendingOrderCount !== a.pendingOrderCount) return b.pendingOrderCount - a.pendingOrderCount;
      return String(b.lastActivity || "").localeCompare(String(a.lastActivity || ""));
    });

    return list;
  }, [customers, liveDeposits, orders]);

  // Auto-select first customer on desktop if none selected
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.innerWidth >= 1024 &&
      !selectedCustomerKey &&
      unifiedCustomers.length > 0
    ) {
      setSelectedCustomerKey(unifiedCustomers[0].customer_key);
    }
  }, [selectedCustomerKey, unifiedCustomers]);

  const selectedCustomer = useMemo(
    () => unifiedCustomers.find((c) => c.customer_key === selectedCustomerKey) || null,
    [unifiedCustomers, selectedCustomerKey]
  );

  // Summary KPIs
  const summary = useMemo(() => {
    const pending = orders.filter((o) => o.status === "pending").length;
    const shipping = orders.filter((o) => o.status === "shipping").length;
    const completedList = orders.filter((o) => o.status === "completed");
    const completedRev = completedList.reduce((s, o) => s + (Number(o.sold_price) || 0), 0);
    return {
      totalCustomers: unifiedCustomers.length,
      pending,
      shipping,
      completedCount: completedList.length,
      completedRev,
    };
  }, [orders, unifiedCustomers]);

  const filteredCustomers = useMemo(() => {
    const q = search.toLowerCase().trim();
    return unifiedCustomers.filter((c) => {
      if (customerFilter === "has_orders" && c.totalOrders === 0) return false;
      if (customerFilter === "pending_order" && c.pendingOrderCount === 0) return false;
      if (customerFilter === "deposited" && c.deposit_status !== "deposited") return false;
      if (customerFilter === "pending_deposit" && c.deposit_status !== "pending") return false;
      if (q) {
        const hay = `${c.name} @${c.tiktok_id} ${c.phone} ${c.address} ${c.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedCustomers, customerFilter, search]);

  const filteredOrders = useMemo(() => {
    const q = search.toLowerCase().trim();
    return orders.filter((o) => {
      if (orderStatusFilter !== "all" && o.status !== orderStatusFilter) return false;
      if (q) {
        const hay = `${o.customer_name} ${o.customer_contact} ${o.customer_address || ""} ${o.product_code} ${o.note} ${getOrderItemsSummary(o)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderStatusFilter, search]);

  async function handleCopyBill(order, customerObj) {
    const text = buildOrderBillText(order, customerObj);
    try {
      await navigator.clipboard.writeText(text);
      showToast("Đã copy tin nhắn báo đơn.");
    } catch {
      showToast("Không copy được tự động.");
    }
  }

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
            Đơn hàng &amp; Khách hàng
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Quản lý hồ sơ khách hàng, lên danh sách đơn và báo đơn nhanh
          </p>
        </div>
        <div className="flex items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => setCustomerModalData({})}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs md:text-sm font-semibold text-slate-700 shadow-xs transition hover:-translate-y-0.5 hover:bg-slate-50 cursor-pointer"
          >
            + Thêm khách
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() =>
              setOrderModalState({
                customer: selectedCustomer || null,
                order: null,
              })
            }
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs md:text-sm font-bold text-white shadow-md shadow-blue-600/20 transition hover:-translate-y-0.5 hover:bg-blue-700 cursor-pointer"
          >
            + Lên đơn / Báo đơn
          </motion.button>
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div className="mb-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200/70 bg-white p-3.5 md:p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Khách hàng</div>
          <div className="mt-1.5 text-xl md:text-2xl font-extrabold text-slate-900 tabular-nums">
            {summary.totalCustomers}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">Hồ sơ &amp; khách live</div>
        </div>
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5 md:p-4 shadow-xs">
          <div className="text-xs font-semibold text-amber-700">Chờ xử lý</div>
          <div className="mt-1.5 text-xl md:text-2xl font-extrabold text-amber-700 tabular-nums">
            {summary.pending}
          </div>
          <div className="mt-0.5 text-[11px] text-amber-600/80">Đơn mới / chờ giao</div>
        </div>
        <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3.5 md:p-4 shadow-xs">
          <div className="text-xs font-semibold text-blue-700">Đang giao</div>
          <div className="mt-1.5 text-xl md:text-2xl font-extrabold text-blue-700 tabular-nums">
            {summary.shipping}
          </div>
          <div className="mt-0.5 text-[11px] text-blue-600/80">Đã gửi vận chuyển</div>
        </div>
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 md:p-4 shadow-xs">
          <div className="text-xs font-semibold text-emerald-700">Hoàn thành</div>
          <div className="mt-1.5 text-xl md:text-2xl font-extrabold text-emerald-700 tabular-nums">
            {summary.completedCount}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700/80">
            Thu {formatShortVnd(summary.completedRev)}
          </div>
        </div>
      </div>

      {/* Mode Switcher + Search */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200/80 shadow-xs self-start">
          {VIEW_MODES.map((m) => {
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`relative rounded-lg px-4 py-1.5 text-xs md:text-sm font-bold transition-colors cursor-pointer ${
                  active ? "text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ordersViewModePill"
                    transition={{ type: "spring", stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-slate-900"
                  />
                )}
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm tên khách, @TikTok, SĐT, địa chỉ, mã đơn..."
          className="w-full sm:max-w-sm rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base md:text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
        />
      </div>

      {/* ==================== MODE 1: CUSTOMERS MASTER-DETAIL ==================== */}
      {viewMode === "customers" ? (
        <div>
          {/* Customer filter pills */}
          <div className="mb-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {CUSTOMER_FILTERS.map((f) => {
              const active = customerFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCustomerFilter(f.id)}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    active
                      ? "text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="custFilterPill"
                      transition={{ type: "spring", stiffness: 450, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-blue-600"
                    />
                  )}
                  <span className="relative z-10">{f.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
            {/* Left Column: Customer List (hidden on mobile when a customer is selected) */}
            <div
              className={`space-y-2 ${selectedCustomer ? "hidden lg:block" : "block"}`}
            >
              {filteredCustomers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                  Chưa có khách hàng nào. Bấm <strong>+ Lên đơn / Báo đơn</strong> hoặc báo đơn từ{" "}
                  <strong>TikTok Live</strong> để tự động lưu vào đây.
                </div>
              ) : (
                filteredCustomers.map((c) => {
                  const isSelected = selectedCustomer?.customer_key === c.customer_key;
                  return (
                    <motion.button
                      key={c.customer_key}
                      type="button"
                      whileTap={{ scale: 0.99 }}
                      onClick={() => setSelectedCustomerKey(c.customer_key)}
                      className={`w-full rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                        isSelected
                          ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/15"
                          : "border-slate-200/80 bg-white hover:border-slate-300 hover:shadow-xs"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{c.name}</div>
                          <div className="mt-0.5 text-xs text-slate-500 truncate">
                            {c.tiktok_id ? `@${c.tiktok_id}` : ""}
                            {c.tiktok_id && c.phone ? " · " : ""}
                            {c.phone || (!c.tiktok_id ? c.channel : "")}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                            {formatShortVnd(c.totalSpent)}
                          </div>
                          <div className="text-[11px] text-slate-400">{c.totalOrders} đơn</div>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {c.pendingOrderCount > 0 && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            {c.pendingOrderCount} đơn đang xử lý
                          </span>
                        )}
                        {c.deposit_status === "deposited" && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            Đã cọc{c.deposit_amount > 0 ? ` ${formatShortVnd(c.deposit_amount)}` : ""}
                          </span>
                        )}
                        {c.deposit_status === "pending" && (
                          <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                            Chờ cọc
                          </span>
                        )}
                        {c.address && (
                          <span className="text-[11px] text-slate-400 truncate max-w-[200px]">
                            {c.address}
                          </span>
                        )}
                      </div>
                    </motion.button>
                  );
                })
              )}
            </div>

            {/* Right Column: Selected Customer Profile & Orders */}
            <div className={`${selectedCustomer ? "block" : "hidden lg:block"}`}>
              {!selectedCustomer ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-400">
                  Chọn một khách hàng ở danh sách bên trái để xem hồ sơ và toàn bộ đơn hàng của khách đó.
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Mobile back button */}
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerKey(null)}
                    className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 lg:hidden cursor-pointer"
                  >
                    ← Danh sách khách hàng
                  </button>

                  {/* Customer Profile Card */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-4 md:p-5 shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-extrabold text-slate-900">
                            {selectedCustomer.name}
                          </h3>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                            {selectedCustomer.channel}
                          </span>
                          {selectedCustomer.deposit_status === "deposited" && (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              Đã cọc
                              {selectedCustomer.deposit_amount > 0
                                ? ` ${formatVnd(selectedCustomer.deposit_amount)}`
                                : ""}
                            </span>
                          )}
                          {selectedCustomer.deposit_status === "pending" && (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                              Chờ cọc
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-xs md:text-sm text-slate-600">
                          {selectedCustomer.tiktok_id && (
                            <div>
                              TikTok: <strong className="text-slate-800">@{selectedCustomer.tiktok_id}</strong>
                            </div>
                          )}
                          <div>
                            SĐT / Zalo:{" "}
                            <strong className="text-slate-800">
                              {selectedCustomer.phone || "Chưa cập nhật"}
                            </strong>
                          </div>
                          <div>
                            Địa chỉ:{" "}
                            <strong className="text-slate-800">
                              {selectedCustomer.address || "Chưa cập nhật"}
                            </strong>
                          </div>
                          {selectedCustomer.note && (
                            <div>
                              Ghi chú: <span className="text-slate-700">{selectedCustomer.note}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCustomerModalData(selectedCustomer)}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Sửa thông tin
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setOrderModalState({ customer: selectedCustomer, order: null })
                          }
                          className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
                        >
                          + Báo đơn mới
                        </button>
                      </div>
                    </div>

                    {/* Customer Mini Metrics */}
                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3">
                      <div>
                        <span className="block text-[11px] text-slate-500">Tổng số đơn</span>
                        <strong className="text-sm font-extrabold text-slate-900">
                          {selectedCustomer.totalOrders}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500">Đang xử lý</span>
                        <strong className="text-sm font-extrabold text-amber-600">
                          {selectedCustomer.pendingOrderCount}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-500">Tổng tiền hàng</span>
                        <strong className="text-sm font-extrabold text-emerald-600 tabular-nums">
                          {formatVnd(selectedCustomer.totalSpent)}
                        </strong>
                      </div>
                    </div>

                    {selectedCustomer.id && (
                      <div className="mt-3 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Xóa hồ sơ khách "${selectedCustomer.name}"? (Các đơn hàng cũ vẫn được giữ)`)) {
                              onDeleteCustomer(selectedCustomer);
                              setSelectedCustomerKey(null);
                            }
                          }}
                          className="text-[11px] font-semibold text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          Xóa hồ sơ khách
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Customer's Orders List */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-4 md:p-5 shadow-xs">
                    <div className="mb-3 flex items-center justify-between">
                      <h4 className="text-sm md:text-base font-bold text-slate-900">
                        Đơn hàng của {selectedCustomer.name} ({selectedCustomer.orders.length})
                      </h4>
                    </div>

                    {selectedCustomer.orders.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs md:text-sm text-slate-500">
                        Khách này chưa có đơn hàng nào. Bấm <strong>+ Báo đơn mới</strong> để lên đơn ngay.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {selectedCustomer.orders.map((o) => (
                          <OrderCard
                            key={o.id}
                            order={o}
                            customer={selectedCustomer}
                            showCustomerHeader={false}
                            onCopyBill={() => handleCopyBill(o, selectedCustomer)}
                            onEdit={() => setOrderModalState({ customer: selectedCustomer, order: o })}
                            onStatusChange={(next) => onUpdateOrderStatus(o, next)}
                            onDelete={() => onDeleteOrder(o)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ==================== MODE 2: ALL ORDERS LIST ==================== */
        <div>
          <div className="mb-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {ORDER_STATUS_FILTERS.map((f) => {
              const active = orderStatusFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOrderStatusFilter(f.id)}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    active
                      ? "text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="ordStatusPill"
                      transition={{ type: "spring", stiffness: 450, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-blue-600"
                    />
                  )}
                  <span className="relative z-10">{f.label}</span>
                </button>
              );
            })}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Không có đơn hàng nào trong mục này.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((o) => {
                const cKey = getOrderCustomerKey(o);
                const cObj = unifiedCustomers.find((c) => c.customer_key === cKey) || null;
                return (
                  <OrderCard
                    key={o.id}
                    order={o}
                    customer={cObj}
                    showCustomerHeader
                    onOpenCustomer={() => {
                      setSelectedCustomerKey(cKey);
                      setViewMode("customers");
                    }}
                    onCopyBill={() => handleCopyBill(o, cObj)}
                    onEdit={() => setOrderModalState({ customer: cObj, order: o })}
                    onStatusChange={(next) => onUpdateOrderStatus(o, next)}
                    onDelete={() => onDeleteOrder(o)}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      <CustomerModal
        data={customerModalData}
        onClose={() => setCustomerModalData(null)}
        onSubmit={async (payload) => {
          const saved = await onSaveCustomer(payload);
          setCustomerModalData(null);
          if (saved?.customer_key) setSelectedCustomerKey(saved.customer_key);
        }}
      />

      <BillOrderModal
        state={orderModalState}
        customers={unifiedCustomers}
        onClose={() => setOrderModalState(null)}
        onSubmit={async (payload, shouldCopy) => {
          const savedOrder = await onSaveBillOrder(payload);
          setOrderModalState(null);
          if (savedOrder && shouldCopy) {
            const text = buildOrderBillText(savedOrder, {
              name: payload.customer_name,
              tiktok_id: payload.tiktok_id,
              phone: payload.phone,
              address: payload.customer_address,
            });
            try {
              await navigator.clipboard.writeText(text);
              showToast("Đã lưu đơn & copy báo đơn.");
            } catch {
              showToast("Đã lưu đơn (không copy được tự động).");
            }
          }
          if (payload.customer_key) {
            setSelectedCustomerKey(payload.customer_key);
          }
        }}
      />
    </motion.div>
  );
}

function OrderCard({
  order,
  customer,
  showCustomerHeader,
  onOpenCustomer,
  onCopyBill,
  onEdit,
  onStatusChange,
  onDelete,
}) {
  const meta = STATUS_META[order.status] || STATUS_META.pending;
  const goods = Number(order.sold_price) || 0;
  const dep = Number(order.deposit_amount) || 0;
  const ship = Number(order.shipping_fee) || 0;
  const finalTotal = getOrderFinalTotal(order);
  const isReturned = order.status === "returned";

  return (
    <div
      className={`rounded-2xl border p-3.5 md:p-4 transition ${
        order.status === "pending"
          ? "border-amber-200 bg-amber-50/35"
          : "border-slate-200/80 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {showCustomerHeader && (
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenCustomer}
                className="text-sm font-extrabold text-blue-700 hover:underline cursor-pointer"
              >
                {customer?.name || order.customer_name || "Khách lẻ"}
              </button>
              {(customer?.tiktok_id || order.customer_contact) && (
                <span className="text-xs text-slate-400">
                  {customer?.tiktok_id ? `@${customer.tiktok_id}` : order.customer_contact}
                </span>
              )}
            </div>
          )}

          <div className="text-sm font-bold text-slate-900">{getOrderItemsSummary(order)}</div>
          <div className="mt-0.5 text-xs text-slate-500">
            {order.channel} · {formatDateVi(order.created_at)}
            {order.total_qty > 1 ? ` · ${order.total_qty} áo` : ""}
          </div>
          {(order.customer_address || order.note) && (
            <div className="mt-1 text-xs text-slate-600">
              {order.customer_address ? `ĐC: ${order.customer_address}` : ""}
              {order.customer_address && order.note ? " · " : ""}
              {order.note || ""}
            </div>
          )}
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.cls}`}>
            {meta.label}
          </span>
          <div
            className={`text-base font-extrabold tabular-nums ${
              isReturned ? "text-slate-400 line-through" : "text-slate-900"
            }`}
          >
            {formatVnd(finalTotal)}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            Hàng {formatShortVnd(goods)}
            {dep > 0 ? ` · Cọc -${formatShortVnd(dep)}` : ""}
            {ship > 0 ? ` · Ship +${formatShortVnd(ship)}` : " · Freeship"}
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onCopyBill}
            className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 cursor-pointer"
          >
            Copy báo đơn
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Sửa đơn
          </button>
          {order.status === "pending" && (
            <button
              type="button"
              onClick={() => onStatusChange("shipping")}
              className="rounded-lg border border-blue-600 bg-white px-2.5 py-1.5 text-xs font-bold text-blue-600 hover:bg-blue-50 cursor-pointer"
            >
              Giao hàng
            </button>
          )}
          {(order.status === "pending" || order.status === "shipping") && (
            <button
              type="button"
              onClick={() => onStatusChange("completed")}
              className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              Hoàn thành
            </button>
          )}
          {order.status !== "returned" && (
            <button
              type="button"
              onClick={() => onStatusChange("returned")}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-amber-700 cursor-pointer"
            >
              Hoàn hàng
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onDelete}
          className="text-xs font-semibold text-slate-400 hover:text-red-600 cursor-pointer"
        >
          Xóa
        </button>
      </div>
    </div>
  );
}

function CustomerModal({ data, onClose, onSubmit }) {
  const [name, setName] = useState("");
  const [tiktokId, setTiktokId] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [channel, setChannel] = useState("TikTok Live");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (data) {
      setName(data.name || "");
      setTiktokId(data.tiktok_id || "");
      setPhone(data.phone || "");
      setAddress(data.address || "");
      setChannel(data.channel || "TikTok Live");
      setNote(data.note || "");
    }
  }, [data]);

  function handleSubmit(e) {
    e.preventDefault();
    onSubmit({
      customer_key: data?.customer_key || "",
      name: name.trim(),
      tiktok_id: tiktokId.replace(/^@/, "").trim(),
      phone: phone.trim(),
      address: address.trim(),
      channel,
      note: note.trim(),
    });
  }

  return (
    <AnimatePresence>
      {data && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/55 md:p-4"
        >
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-3xl md:rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-base font-bold text-slate-900">
                {data.customer_key ? "Sửa thông tin khách hàng" : "Thêm khách hàng mới"}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Tên khách hàng *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Chị Lan / Minh Anh"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">TikTok @username</label>
                  <input
                    type="text"
                    value={tiktokId}
                    onChange={(e) => setTiktokId(e.target.value)}
                    placeholder="khachhang99"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">SĐT / Zalo</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09xx..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Địa chỉ giao hàng</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã, tỉnh/TP"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Kênh</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base md:text-sm outline-none"
                  >
                    <option value="TikTok Live">TikTok Live</option>
                    <option value="Zalo">Zalo</option>
                    <option value="Facebook">Facebook</option>
                    <option value="Tại shop">Tại shop</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Ghi chú</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Khách quen, mặc size L..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="mt-1 w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
              >
                Lưu khách hàng
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BillOrderModal({ state, customers, onClose, onSubmit }) {
  const [selectedExistingKey, setSelectedExistingKey] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [tiktokId, setTiktokId] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [channel, setChannel] = useState("TikTok Live");
  const [status, setStatus] = useState("pending");
  const [note, setNote] = useState("");

  const [flatQty, setFlatQty] = useState("");
  const [flatPrice, setFlatPrice] = useState("59");
  const [otherRows, setOtherRows] = useState([{ id: 1, qty: "", price: "" }]);
  const [deposit, setDeposit] = useState("");
  const [ship, setShip] = useState("25");
  const [includeShip, setIncludeShip] = useState(true);

  useEffect(() => {
    if (!state) return;
    const { customer, order } = state;

    if (order) {
      const details = order.bill_details || {};
      setSelectedExistingKey(customer?.customer_key || order.customer_key || "");
      setCustomerName(customer?.name || order.customer_name || "");
      setTiktokId(
        customer?.tiktok_id ||
          (String(order.customer_contact || "").startsWith("@")
            ? order.customer_contact.slice(1)
            : "")
      );
      setPhone(
        customer?.phone ||
          (!String(order.customer_contact || "").startsWith("@") ? order.customer_contact || "" : "")
      );
      setAddress(order.customer_address || customer?.address || "");
      setChannel(order.channel || "TikTok Live");
      setStatus(order.status || "pending");
      setNote(order.note || "");

      const hasStructured =
        details.flatQty !== undefined ||
        (Array.isArray(details.otherRows) && details.otherRows.length > 0);
      if (hasStructured) {
        setFlatQty(details.flatQty ?? "");
        setFlatPrice(details.flatPrice || "59");
        setOtherRows(
          Array.isArray(details.otherRows) && details.otherRows.length > 0
            ? details.otherRows
            : [{ id: Date.now(), qty: "", price: "" }]
        );
      } else {
        setFlatQty("");
        setFlatPrice("59");
        setOtherRows([
          {
            id: Date.now(),
            qty: String(order.total_qty || 1),
            price: order.sold_price ? String(Math.round(order.sold_price / 1000)) : "",
          },
        ]);
      }

      setDeposit(
        order.deposit_amount > 0 ? String(Math.round(order.deposit_amount / 1000)) : ""
      );
      const shipVal = Number(order.shipping_fee) || 0;
      setIncludeShip(shipVal > 0);
      setShip(shipVal > 0 ? String(Math.round(shipVal / 1000)) : "25");
    } else if (customer) {
      setSelectedExistingKey(customer.customer_key);
      setCustomerName(customer.name || "");
      setTiktokId(customer.tiktok_id || "");
      setPhone(customer.phone || "");
      setAddress(customer.address || "");
      setChannel(customer.channel || "TikTok Live");
      setStatus("pending");
      setNote("");
      setFlatQty("");
      setFlatPrice("59");
      setOtherRows([{ id: Date.now(), qty: "", price: "" }]);
      setDeposit(
        customer.deposit_amount > 0 ? String(Math.round(customer.deposit_amount / 1000)) : ""
      );
      setShip("25");
      setIncludeShip(true);
    } else {
      setSelectedExistingKey("");
      setCustomerName("");
      setTiktokId("");
      setPhone("");
      setAddress("");
      setChannel("TikTok Live");
      setStatus("pending");
      setNote("");
      setFlatQty("");
      setFlatPrice("59");
      setOtherRows([{ id: Date.now(), qty: "", price: "" }]);
      setDeposit("");
      setShip("25");
      setIncludeShip(true);
    }
  }, [state]);

  const calc = useMemo(() => {
    const fQty = Math.max(0, parseInt(flatQty, 10) || 0);
    const fPrice = parseSmartPrice(flatPrice);
    const flatSubtotal = fQty * fPrice;

    const otherDetails = otherRows
      .map((r) => {
        const q = Math.max(0, parseInt(r.qty, 10) || 0);
        const p = parseSmartPrice(r.price);
        return { ...r, qty: q, price: p, subtotal: q * p };
      })
      .filter((r) => r.qty > 0 && r.price > 0);

    const otherSubtotal = otherDetails.reduce((s, r) => s + r.subtotal, 0);
    const totalQty = fQty + otherDetails.reduce((s, r) => s + r.qty, 0);
    const goodsTotal = flatSubtotal + otherSubtotal;
    const depositVnd = parseSmartPrice(deposit);
    const shipVnd = includeShip ? parseSmartPrice(ship) : 0;
    const finalTotal = Math.max(0, goodsTotal - depositVnd + shipVnd);

    return {
      fQty,
      fPrice,
      flatSubtotal,
      otherDetails,
      otherSubtotal,
      totalQty,
      goodsTotal,
      depositVnd,
      shipVnd,
      finalTotal,
    };
  }, [flatQty, flatPrice, otherRows, deposit, ship, includeShip]);

  function handleSelectExisting(key) {
    setSelectedExistingKey(key);
    const found = customers.find((c) => c.customer_key === key);
    if (found) {
      setCustomerName(found.name || "");
      setTiktokId(found.tiktok_id || "");
      setPhone(found.phone || "");
      setAddress(found.address || "");
      setChannel(found.channel || "TikTok Live");
      if (found.deposit_amount > 0) {
        setDeposit(String(Math.round(found.deposit_amount / 1000)));
      }
    }
  }

  function submitOrder(shouldCopy) {
    if (calc.totalQty <= 0) {
      alert("Vui lòng nhập ít nhất 1 áo (số lượng & giá).");
      return;
    }
    const cleanTiktok = tiktokId.replace(/^@/, "").trim().toLowerCase();
    const cleanName = customerName.trim() || cleanTiktok || phone.trim() || "Khách lẻ";
    const key = normalizeCustomerKey({
      customer_key: selectedExistingKey,
      tiktok_id: cleanTiktok,
      phone: phone.trim(),
      name: cleanName,
    });
    const contact = phone.trim() || (cleanTiktok ? `@${cleanTiktok}` : "");

    const summaryParts = [];
    if (calc.fQty > 0 && calc.fPrice > 0) {
      summaryParts.push(`${calc.fQty} áo ${formatShortVnd(calc.fPrice)}`);
    }
    calc.otherDetails.forEach((r) => {
      summaryParts.push(`${r.qty} áo ${formatShortVnd(r.price)}`);
    });

    onSubmit(
      {
        id: state?.order?.id || null,
        customer_key: key,
        customer_name: cleanName,
        tiktok_id: cleanTiktok,
        phone: phone.trim(),
        customer_contact: contact,
        customer_address: address.trim(),
        channel,
        status,
        note: note.trim(),
        product_code: summaryParts.join(" + ") || `Đơn ${calc.totalQty} áo`,
        sold_price: calc.goodsTotal,
        shipping_fee: calc.shipVnd,
        deposit_amount: calc.depositVnd,
        total_qty: calc.totalQty,
        bill_details: {
          flatQty,
          flatPrice,
          otherRows,
          includeShip,
          ship,
        },
      },
      shouldCopy
    );
  }

  return (
    <AnimatePresence>
      {state && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/55 md:p-4"
        >
          <motion.div
            initial={{ y: 28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-[500px] flex-col overflow-hidden rounded-t-3xl md:rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-base font-bold text-slate-900">
                {state.order ? "Sửa đơn hàng / Báo đơn" : "Lên đơn & Báo đơn"}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto p-4 md:p-5 space-y-3">
              {/* Pick existing customer */}
              {!state.order && customers.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Chọn nhanh khách đã có (tùy chọn)
                  </label>
                  <select
                    value={selectedExistingKey}
                    onChange={(e) => handleSelectExisting(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  >
                    <option value="">-- Nhập khách mới bên dưới --</option>
                    {customers.map((c) => (
                      <option key={c.customer_key} value={c.customer_key}>
                        {c.name}
                        {c.tiktok_id ? ` (@${c.tiktok_id})` : ""}
                        {c.phone ? ` - ${c.phone}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Customer info fields */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Tên khách *</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="VD: Minh Anh"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">@TikTok</label>
                  <input
                    type="text"
                    value={tiktokId}
                    onChange={(e) => setTiktokId(e.target.value)}
                    placeholder="username"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">SĐT / Zalo</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09xx..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Kênh bán</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="TikTok Live">TikTok Live</option>
                    <option value="Zalo">Zalo</option>
                    <option value="Facebook">Facebook</option>
                    <option value="Tại shop">Tại shop</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Địa chỉ giao hàng</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã, tỉnh/TP"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* Áo đồng giá */}
              <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-violet-900">Áo đồng giá</span>
                  {calc.flatSubtotal > 0 && (
                    <span className="font-bold text-violet-700">= {formatVnd(calc.flatSubtotal)}</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">Số lượng</label>
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={flatQty}
                      onChange={(e) => setFlatQty(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">Giá đồng giá (VD: 59)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={flatPrice}
                      onChange={(e) => setFlatPrice(e.target.value)}
                      placeholder="59"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-violet-500"
                    />
                  </div>
                </div>
              </div>

              {/* Áo giá khác */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">Áo giá khác (sale / lẻ)</span>
                  {calc.otherSubtotal > 0 && (
                    <span className="font-bold text-blue-700">= {formatVnd(calc.otherSubtotal)}</span>
                  )}
                </div>
                {otherRows.map((row) => (
                  <div key={row.id} className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={row.qty}
                      onChange={(e) =>
                        setOtherRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, qty: e.target.value } : r))
                        )
                      }
                      placeholder="SL"
                      className="w-16 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-blue-500"
                    />
                    <span className="text-xs text-slate-400 font-bold">×</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={row.price}
                      onChange={(e) =>
                        setOtherRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, price: e.target.value } : r))
                        )
                      }
                      placeholder="Giá (VD: 35 hoặc 80)"
                      className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-blue-500"
                    />
                    {otherRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setOtherRows((prev) => prev.filter((r) => r.id !== row.id))}
                        className="px-1.5 text-slate-400 hover:text-red-600 text-base font-bold cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setOtherRows((prev) => [...prev, { id: Date.now(), qty: "", price: "" }])
                  }
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                >
                  + Thêm mức giá khác
                </button>
              </div>

              {/* Deposit, Ship, Status */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Trừ cọc (VD: 50)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={deposit}
                    onChange={(e) => setDeposit(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-700 outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-600">Ship toàn quốc</label>
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeShip}
                        onChange={(e) => setIncludeShip(e.target.checked)}
                        className="accent-blue-600"
                      />
                      Tính ship
                    </label>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!includeShip}
                    value={includeShip ? ship : "0"}
                    onChange={(e) => setShip(e.target.value)}
                    placeholder="25"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Trạng thái</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="pending">Chờ xử lý</option>
                    <option value="shipping">Đang giao</option>
                    <option value="completed">Hoàn thành</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Ghi chú đơn</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="VD: Giao giờ hành chính"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Total box */}
              <div className="rounded-xl bg-slate-900 p-3.5 text-white space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Tiền hàng ({calc.totalQty} áo)</span>
                  <span className="tabular-nums">{formatVnd(calc.goodsTotal)}</span>
                </div>
                {calc.depositVnd > 0 && (
                  <div className="flex justify-between text-xs text-emerald-400">
                    <span>Trừ đã cọc</span>
                    <span className="tabular-nums">-{formatVnd(calc.depositVnd)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Ship toàn quốc</span>
                  <span className="tabular-nums">+{formatVnd(calc.shipVnd)}</span>
                </div>
                <div className="flex items-baseline justify-between border-t border-white/15 pt-2">
                  <span className="text-sm font-bold">Tổng thanh toán</span>
                  <span className="text-xl font-extrabold text-amber-300 tabular-nums">
                    {formatVnd(calc.finalTotal)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => submitOrder(false)}
                  className="rounded-xl border border-slate-300 bg-white py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  Lưu đơn
                </button>
                <button
                  type="button"
                  onClick={() => submitOrder(true)}
                  className="rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer"
                >
                  Lưu &amp; Copy
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
