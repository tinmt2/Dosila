import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatVnd, formatShortVnd, parsePrice, daysBetween } from "../lib/format";

function ModalFrame({ open, title, onClose, children, maxWidth = "max-w-[440px]" }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/55 md:p-4"
        >
          <motion.div
            initial={{ y: 28, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className={`flex max-h-[90dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-3xl md:rounded-2xl bg-white shadow-2xl`}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-base font-bold text-slate-900">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AuthModal({ open, user, onClose, onSignIn, onSignUp, onSignOut }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSignIn(email.trim(), password);
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp() {
    setBusy(true);
    try {
      await onSignUp(email.trim(), password);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalFrame open={open} title="Tài khoản chủ shop" onClose={onClose}>
      {user ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-slate-600">
            Đang đăng nhập: <strong className="text-slate-900">{user.email}</strong>
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Đăng xuất
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Email chủ shop</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="shopcuaban@gmail.com"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Mật khẩu</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div className="mt-1 grid grid-cols-2 gap-2.5">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              Đăng nhập
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSignUp}
              className="rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              Tạo tài khoản
            </button>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}

export function ProductDetailModal({
  product,
  batchName,
  onClose,
  onOpenSell,
  onToggleReserve,
  onReopen,
  onDelete,
}) {
  const days = product ? daysBetween(product.created_at) : 0;
  const isSold = product?.status === "sold";
  const isReserved = product?.status === "reserved";

  return (
    <ModalFrame
      open={Boolean(product)}
      title={product ? `${product.code} — ${formatVnd(product.sell_price)}` : ""}
      onClose={onClose}
      maxWidth="max-w-[500px]"
    >
      {product && (
        <div>
          {product.image_url && (
            <img
              src={product.image_url}
              alt={product.code}
              className="mb-3.5 max-h-[45dvh] w-full rounded-xl bg-slate-900 object-contain"
            />
          )}
          <div className="mb-3.5 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 p-2.5">
              <span className="block text-[11px] text-slate-500">Số đo</span>
              <strong className="text-sm">
                Dài {product.length_cm || "-"} • Rộng {product.width_cm || "-"}
              </strong>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <span className="block text-[11px] text-slate-500">Kiện hàng</span>
              <strong className="text-sm truncate block">{batchName}</strong>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <span className="block text-[11px] text-slate-500">Giá vốn</span>
              <strong className="text-sm tabular-nums">{formatVnd(product.cost_price)}</strong>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5">
              <span className="block text-[11px] text-slate-500">Thời gian tồn</span>
              <strong className="text-sm">{days === 0 ? "Nhập hôm nay" : `${days} ngày`}</strong>
            </div>
          </div>
          {product.note && <p className="mb-4 text-sm text-slate-600">Ghi chú: {product.note}</p>}

          <div className="flex flex-col gap-2">
            {!isSold && (
              <button
                type="button"
                onClick={() => onOpenSell(product)}
                className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
              >
                Chốt bán áo này
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              {!isSold ? (
                <button
                  type="button"
                  onClick={() => onToggleReserve(product)}
                  className="rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isReserved ? "Mở bán lại" : "Giữ đơn"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onReopen(product)}
                  className="rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đưa về kho
                </button>
              )}
              {product.image_url && (
                <a
                  href={product.image_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={`${product.code}.jpg`}
                  className="grid place-items-center rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Mở / Tải ảnh
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDelete(product)}
              className="w-full rounded-xl border border-red-200 bg-red-50 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
            >
              Xóa áo khỏi kho
            </button>
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

export function QuickSellModal({ product, onClose, onConfirm }) {
  const [soldPrice, setSoldPrice] = useState("");
  const [channel, setChannel] = useState("Zalo");
  const [customerName, setCustomerName] = useState("");
  const [customerContact, setCustomerContact] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (product) {
      setSoldPrice(formatShortVnd(product.sell_price));
      setChannel("Zalo");
      setCustomerName("");
      setCustomerContact("");
      setNote("");
    }
  }, [product]);

  function submit(e) {
    e.preventDefault();
    onConfirm(product, {
      sold_price: soldPrice,
      channel,
      customer_name: customerName.trim(),
      customer_contact: customerContact.trim(),
      note: note.trim(),
    });
  }

  return (
    <ModalFrame open={Boolean(product)} title="Chốt bán nhanh" onClose={onClose}>
      {product && (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <p className="text-xs text-slate-500">
            {product.code} • Giá niêm yết: {formatVnd(product.sell_price)} • Giá vốn:{" "}
            {formatVnd(product.cost_price)}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Giá bán thực tế</label>
              <input
                type="text"
                required
                value={soldPrice}
                onChange={(e) => setSoldPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Kênh bán</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base md:text-sm outline-none"
              >
                <option value="Zalo">Zalo</option>
                <option value="Facebook">Facebook</option>
                <option value="TikTok">TikTok</option>
                <option value="Tại shop">Tại shop</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Tên khách</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="VD: Anh Minh"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">SĐT / Zalo</label>
              <input
                type="text"
                value={customerContact}
                onChange={(e) => setCustomerContact(e.target.value)}
                placeholder="09xx..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Ghi chú đơn</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Đã CK 100%, freeship"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            className="mt-1 w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
          >
            Xác nhận Đã bán
          </button>
        </form>
      )}
    </ModalFrame>
  );
}

export function BatchModal({ open, onClose, onSubmit }) {
  const [name, setName] = useState("");
  const [supplier, setSupplier] = useState("");
  const [importDate, setImportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [totalCost, setTotalCost] = useState("");
  const [qty, setQty] = useState("50");
  const [note, setNote] = useState("");

  const avg = Math.round(parsePrice(totalCost) / Math.max(1, parseInt(qty, 10) || 1));

  function handleSubmit(e) {
    e.preventDefault();
    onSubmit({ name: name.trim(), supplier: supplier.trim(), import_date: importDate, total_cost: totalCost, estimated_qty: qty, note: note.trim() });
    setName("");
    setSupplier("");
    setTotalCost("");
    setQty("50");
    setNote("");
  }

  return (
    <ModalFrame open={open} title="Nhập kiện hàng mới" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Tên kiện / lô hàng</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Kiện áo thun Mỹ #01"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Nguồn hàng</label>
            <input
              type="text"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="VD: Kho Chị Lan"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Ngày nhập</label>
            <input
              type="date"
              value={importDate}
              onChange={(e) => setImportDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Tổng tiền kiện (VNĐ)</label>
            <input
              type="text"
              required
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
              placeholder="VD: 5000k"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Số cái dự kiến</label>
            <input
              type="number"
              min="1"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
        </div>
        <div className="rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-700">
          Giá vốn bình quân dự kiến: <strong>{formatVnd(avg)} / cái</strong>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Ghi chú</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Đã gồm 200k tiền xe"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="submit"
          className="mt-1 w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
        >
          Lưu kiện hàng
        </button>
      </form>
    </ModalFrame>
  );
}

export function ExpenseModal({ open, onClose, onSubmit }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  function handleSubmit(e) {
    e.preventDefault();
    onSubmit({ title: title.trim(), amount, expense_date: date });
    setTitle("");
    setAmount("");
  }

  return (
    <ModalFrame open={open} title="Ghi chi phí phát sinh" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Nội dung chi</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="VD: Mua túi gói + băng keo"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Số tiền</label>
            <input
              type="text"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="VD: 150k"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Ngày chi</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base md:text-sm outline-none focus:border-blue-500"
            />
          </div>
        </div>
        <button
          type="submit"
          className="mt-1 w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
        >
          Lưu chi phí
        </button>
      </form>
    </ModalFrame>
  );
}
