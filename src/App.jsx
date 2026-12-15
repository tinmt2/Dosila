import React, { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  supabase,
  fetchAllAdminData,
  createProductWithPhoto,
  createBatchRecord,
  deleteBatchRecord,
  updateProductRecord,
  deleteProductRecord,
  quickSellProductRecord,
  confirmOrderRecord,
  returnOrderRecord,
  createExpenseRecord,
  deleteExpenseRecord,
  upsertCustomerRecord,
  deleteCustomerRecord,
  createBillOrderRecord,
  updateBillOrderRecord,
  updateOrderStatusRecord,
  deleteOrderRecord,
  normalizeCustomerKey,
} from "./lib/supabase";
import { formatVnd, formatShortVnd } from "./lib/format";
import { overwriteDriveFile, trashDriveFile } from "./lib/googleDrive";
import RadialAddFab from "./components/RadialAddFab";
import RevenueView from "./components/RevenueView";
import OrdersView from "./components/OrdersView";
import InventoryView from "./components/InventoryView";
import BatchesView from "./components/BatchesView";
import TikTokLiveView from "./components/TikTokLiveView";
import PhotoEditorView from "./components/PhotoEditorView";
import DriveAlbumView from "./components/DriveAlbumView";
import PublicShopView from "./components/PublicShopView";
import LoginScreen from "./components/LoginScreen";
import {
  AuthModal,
  ProductDetailModal,
  QuickSellModal,
  BatchModal,
  ExpenseModal,
} from "./components/Modals";

const NAV_ITEMS = [
  { id: "revenue", label: "Tổng quan & Doanh thu", short: "Tổng quan" },
  { id: "orders", label: "Đơn hàng & Khách", short: "Đơn hàng" },
  { id: "inventory", label: "Kho hàng", short: "Kho hàng" },
  { id: "batches", label: "Kiện hàng & Nguồn", short: "Kiện hàng" },
  { id: "live", label: "TikTok Live", short: "Live" },
];

export default function App() {
  // Route /shop and /shop.html to the public storefront
  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  if (pathname === "/shop" || pathname === "/shop.html") {
    return <PublicShopView />;
  }

  return <AdminApp />;
}

function AdminApp() {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState("revenue");
  const [prevTab, setPrevTab] = useState("revenue");
  const [pendingFile, setPendingFile] = useState(null);
  const [activeDriveFile, setActiveDriveFile] = useState(null); // { id, name } | null
  const [driveUpdatedPreviews, setDriveUpdatedPreviews] = useState({});
  const [driveDeletedIds, setDriveDeletedIds] = useState([]);

  const [batches, setBatches] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [liveDeposits, setLiveDeposits] = useState([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [sellProduct, setSellProduct] = useState(null);
  const [toast, setToast] = useState("");

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => setToast(""), 2800);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const data = await fetchAllAdminData();
      setBatches(data.batches);
      setProducts(data.products);
      setOrders(data.orders);
      setExpenses(data.expenses);
      setCustomers(data.customers || []);
      setLiveDeposits(data.liveDeposits || []);
    } catch (err) {
      showToast("Lỗi tải dữ liệu: " + (err.message || err));
    }
  }, [showToast]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const u = data?.session?.user || null;
      setUser(u);
      setAuthReady(true);
      if (u) refreshData();
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user || null;
      setUser(u);
      if (u) refreshData();
      else {
        setBatches([]);
        setProducts([]);
        setOrders([]);
        setExpenses([]);
        setCustomers([]);
        setLiveDeposits([]);
      }
    });
    return () => sub?.subscription?.unsubscribe();
  }, [refreshData]);

  function handleFileChosen(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (activeTab !== "editor") setPrevTab(activeTab);
    setActiveDriveFile(null);
    setPendingFile(file);
    setActiveTab("editor");
  }

  async function handleUpdateDriveFile(driveFile, blob, mimeType) {
    try {
      await overwriteDriveFile(driveFile.id, blob, mimeType);
      const previewUrl = URL.createObjectURL(blob);
      setDriveUpdatedPreviews((prev) => ({ ...prev, [driveFile.id]: previewUrl }));
      showToast(`Đã cập nhật "${driveFile.name}" lên Google Drive.`);
    } catch (err) {
      showToast(err?.message || "Lỗi cập nhật ảnh lên Google Drive.");
    }
  }

  async function handleDeleteDriveFile(driveFile) {
    try {
      await trashDriveFile(driveFile.id);
      setDriveDeletedIds((prev) => [...prev, driveFile.id]);
      setActiveDriveFile(null);
      setPendingFile(null);
      setActiveTab("drive");
      showToast(`Đã xóa "${driveFile.name}" trên Google Drive.`);
    } catch (err) {
      showToast(err?.message || "Lỗi xóa ảnh trên Google Drive.");
    }
  }

  function triggerCamera() {
    cameraInputRef.current?.click();
  }

  function triggerGallery() {
    galleryInputRef.current?.click();
  }

  // Auth actions
  async function handleSignIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      const msg =
        error.message === "Invalid login credentials"
          ? "Email hoặc mật khẩu chưa đúng."
          : error.message;
      showToast("Lỗi đăng nhập: " + msg);
      throw new Error(msg);
    }
    setAuthModalOpen(false);
    showToast("Đăng nhập thành công.");
  }

  async function handleSignUp(email, password) {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) {
      showToast("Lỗi tạo tài khoản: " + error.message);
      throw error;
    }
    if (data.session) {
      setAuthModalOpen(false);
      showToast("Đã tạo tài khoản và đăng nhập thành công.");
    } else {
      showToast("Đã tạo tài khoản. Kiểm tra email để xác nhận.");
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setAuthModalOpen(false);
    showToast("Đã đăng xuất.");
  }

  // Cloud save from Photo Editor
  async function handleSaveToCloud(canvas, payload) {
    if (!user) {
      setAuthModalOpen(true);
      showToast("Đăng nhập tài khoản shop để lưu áo vào Kho hàng.");
      return;
    }
    try {
      const created = await createProductWithPhoto(user.id, canvas, payload);
      setProducts((prev) => [created, ...prev]);
      showToast(`Đã lưu ${created.code} vào Kho hàng.`);
    } catch (err) {
      showToast("Lỗi lưu kho: " + (err.message || err));
    }
  }

  // Product actions
  async function handleToggleReserve(p) {
    const nextStatus = p.status === "reserved" ? "available" : "reserved";
    try {
      const updated = await updateProductRecord(p.id, { status: nextStatus });
      setProducts((prev) => prev.map((x) => (x.id === p.id ? updated : x)));
      setSelectedProduct(null);
      showToast(nextStatus === "reserved" ? "Đã chuyển sang Giữ đơn." : "Đã mở bán lại.");
    } catch (err) {
      showToast("Lỗi cập nhật: " + err.message);
    }
  }

  async function handleReopen(p) {
    try {
      const updated = await updateProductRecord(p.id, { status: "available", sold_at: null });
      setProducts((prev) => prev.map((x) => (x.id === p.id ? updated : x)));
      setSelectedProduct(null);
      showToast("Đã đưa áo về lại trạng thái Đang bán.");
    } catch (err) {
      showToast("Lỗi: " + err.message);
    }
  }

  async function handleDeleteProduct(p) {
    if (!window.confirm(`Xóa vĩnh viễn ${p.code} khỏi kho?`)) return;
    try {
      await deleteProductRecord(p);
      setProducts((prev) => prev.filter((x) => x.id !== p.id));
      setSelectedProduct(null);
      showToast(`Đã xóa ${p.code}.`);
    } catch (err) {
      showToast("Lỗi xóa: " + err.message);
    }
  }

  async function handleQuickSell(p, orderInfo) {
    try {
      const order = await quickSellProductRecord(p, orderInfo);
      setProducts((prev) =>
        prev.map((x) => (x.id === p.id ? { ...x, status: "sold", sold_at: new Date().toISOString() } : x))
      );
      setOrders((prev) => [order, ...prev]);
      setSellProduct(null);
      showToast(`Đã chốt bán ${p.code} — ${formatVnd(order.sold_price)}.`);
    } catch (err) {
      showToast("Lỗi chốt đơn: " + err.message);
    }
  }

  async function handleConfirmOrder(o) {
    try {
      await confirmOrderRecord(o);
      setOrders((prev) => prev.map((x) => (x.id === o.id ? { ...x, status: "completed" } : x)));
      setProducts((prev) =>
        prev.map((x) =>
          x.id === o.product_id ? { ...x, status: "sold", sold_at: new Date().toISOString() } : x
        )
      );
      showToast(`Đã xác nhận đơn ${o.product_code}.`);
    } catch (err) {
      showToast("Lỗi: " + err.message);
    }
  }

  async function handleReturnOrder(o) {
    if (!window.confirm(`Xác nhận hoàn hàng ${o.product_code}? Áo sẽ tự quay lại Kho Đang bán.`)) return;
    try {
      await returnOrderRecord(o);
      setOrders((prev) => prev.map((x) => (x.id === o.id ? { ...x, status: "returned" } : x)));
      setProducts((prev) =>
        prev.map((x) => (x.id === o.product_id ? { ...x, status: "available", sold_at: null } : x))
      );
      showToast(`Đã hoàn hàng ${o.product_code} về lại kho.`);
    } catch (err) {
      showToast("Lỗi: " + err.message);
    }
  }

  // Batch & Expense actions
  async function handleCreateBatch(payload) {
    try {
      const created = await createBatchRecord(payload);
      setBatches((prev) => [created, ...prev]);
      setBatchModalOpen(false);
      showToast(`Đã thêm kiện "${created.name}".`);
    } catch (err) {
      showToast("Lỗi tạo kiện: " + err.message);
    }
  }

  async function handleDeleteBatch(b) {
    if (!window.confirm(`Xóa kiện "${b.name}"? (Các áo đã nhập vẫn giữ lại trong kho)`)) return;
    try {
      await deleteBatchRecord(b.id);
      setBatches((prev) => prev.filter((x) => x.id !== b.id));
      showToast("Đã xóa kiện hàng.");
    } catch (err) {
      showToast("Lỗi xóa kiện: " + err.message);
    }
  }

  async function handleCreateExpense(payload) {
    try {
      const created = await createExpenseRecord(payload);
      setExpenses((prev) => [created, ...prev]);
      setExpenseModalOpen(false);
      showToast("Đã ghi nhận chi phí.");
    } catch (err) {
      showToast("Lỗi lưu chi phí: " + err.message);
    }
  }

  async function handleDeleteExpense(id) {
    try {
      await deleteExpenseRecord(id);
      setExpenses((prev) => prev.filter((x) => x.id !== id));
      showToast("Đã xóa chi phí.");
    } catch (err) {
      showToast("Lỗi xóa chi phí: " + err.message);
    }
  }

  // Customers & Orders CRM handlers
  async function handleSaveCustomer(payload) {
    try {
      const saved = await upsertCustomerRecord(payload);
      setCustomers((prev) => {
        const idx = prev.findIndex((c) => c.customer_key === saved.customer_key);
        if (idx >= 0) return prev.map((c, i) => (i === idx ? saved : c));
        return [saved, ...prev];
      });
      showToast(`Đã lưu thông tin khách "${saved.name}".`);
      return saved;
    } catch (err) {
      showToast("Lỗi lưu khách hàng: " + (err.message || err));
      return null;
    }
  }

  async function handleDeleteCustomer(customer) {
    try {
      await deleteCustomerRecord(customer);
      setCustomers((prev) =>
        prev.filter((c) => c.customer_key !== customer.customer_key && c.id !== customer.id)
      );
      showToast("Đã xóa hồ sơ khách hàng.");
    } catch (err) {
      showToast("Lỗi xóa khách: " + (err.message || err));
    }
  }

  async function handleSaveBillOrder(payload) {
    try {
      // Đồng bộ / tạo hồ sơ khách hàng
      const existingCust = customers.find((c) => c.customer_key === payload.customer_key);
      const savedCust = await upsertCustomerRecord({
        customer_key: payload.customer_key,
        name: payload.customer_name || existingCust?.name || "Khách lẻ",
        tiktok_id: payload.tiktok_id || existingCust?.tiktok_id || "",
        phone: payload.phone || existingCust?.phone || "",
        address: payload.customer_address || existingCust?.address || "",
        channel: payload.channel || existingCust?.channel || "TikTok Live",
        note: existingCust?.note || "",
      });
      if (savedCust) {
        setCustomers((prev) => {
          const idx = prev.findIndex((c) => c.customer_key === savedCust.customer_key);
          if (idx >= 0) return prev.map((c, i) => (i === idx ? savedCust : c));
          return [savedCust, ...prev];
        });
      }

      let savedOrder = null;
      if (payload.id) {
        savedOrder = await updateBillOrderRecord(payload.id, payload);
        setOrders((prev) => prev.map((o) => (o.id === payload.id ? savedOrder : o)));
        showToast("Đã cập nhật đơn hàng.");
      } else {
        savedOrder = await createBillOrderRecord(payload);
        setOrders((prev) => [savedOrder, ...prev]);
        showToast(`Đã tạo đơn hàng cho ${payload.customer_name}.`);
      }
      return savedOrder;
    } catch (err) {
      showToast("Lỗi lưu đơn hàng: " + (err.message || err));
      return null;
    }
  }

  const handleSyncLiveDeposit = useCallback((dep) => {
    if (!dep?.unique_id) return;
    setLiveDeposits((prev) => {
      const idx = prev.findIndex((x) => x.unique_id === dep.unique_id);
      if (idx >= 0) return prev.map((x, i) => (i === idx ? dep : x));
      return [dep, ...prev];
    });
  }, []);

  const handleSaveLiveBill = useCallback(
    async (bill) => {
      if (!user || !bill?.unique_id) return;
      const key = normalizeCustomerKey({ tiktok_id: bill.unique_id });
      const existingCust = customers.find((c) => c.customer_key === key);

      const parts = [];
      const fQty = parseInt(bill.flatQty, 10) || 0;
      const fPrice = Number(bill.flatPrice) > 0
        ? Number(bill.flatPrice) < 1000
          ? Number(bill.flatPrice) * 1000
          : Number(bill.flatPrice)
        : 0;
      if (fQty > 0 && fPrice > 0) parts.push(`${fQty} áo ${formatShortVnd(fPrice)}`);
      (bill.otherRows || []).forEach((r) => {
        const q = parseInt(r.qty, 10) || 0;
        const pRaw = parseInt(String(r.price || "").replace(/[^0-9]/g, ""), 10) || 0;
        const p = pRaw > 0 && pRaw < 1000 ? pRaw * 1000 : pRaw;
        if (q > 0 && p > 0) parts.push(`${q} áo ${formatShortVnd(p)}`);
      });

      // Tìm đơn TikTok Live đang pending trong ngày hôm nay của khách này để cập nhật thay vì tạo trùng
      const todayStr = new Date().toDateString();
      const existingTodayPending = orders.find(
        (o) =>
          o.status === "pending" &&
          o.channel === "TikTok Live" &&
          (o.customer_key === key ||
            String(o.customer_contact || "").replace(/^@/, "").toLowerCase() === key) &&
          new Date(o.created_at).toDateString() === todayStr
      );

      const payload = {
        id: existingTodayPending?.id || null,
        customer_key: key,
        customer_name: existingCust?.name || bill.nickname || bill.unique_id,
        tiktok_id: bill.unique_id,
        phone: existingCust?.phone || "",
        customer_contact: existingCust?.phone || `@${bill.unique_id}`,
        customer_address: existingCust?.address || "",
        channel: "TikTok Live",
        status: existingTodayPending?.status || "pending",
        note: bill.note || existingTodayPending?.note || "",
        product_code: parts.join(" + ") || `Đơn ${bill.totalQty} áo`,
        sold_price: bill.goodsTotal,
        shipping_fee: bill.shipVnd,
        deposit_amount: bill.depositVnd,
        total_qty: bill.totalQty,
        bill_details: {
          flatQty: bill.flatQty,
          flatPrice: bill.flatPrice,
          otherRows: bill.otherRows,
          includeShip: bill.includeShip,
          ship: bill.ship,
        },
      };

      try {
        const savedCust = await upsertCustomerRecord({
          customer_key: key,
          name: payload.customer_name,
          tiktok_id: bill.unique_id,
          phone: existingCust?.phone || "",
          address: existingCust?.address || "",
          channel: "TikTok Live",
          note: existingCust?.note || bill.note || "",
        });
        if (savedCust) {
          setCustomers((prev) => {
            const idx = prev.findIndex((c) => c.customer_key === savedCust.customer_key);
            if (idx >= 0) return prev.map((c, i) => (i === idx ? savedCust : c));
            return [savedCust, ...prev];
          });
        }

        if (payload.id) {
          const updated = await updateBillOrderRecord(payload.id, payload);
          setOrders((prev) => prev.map((o) => (o.id === payload.id ? updated : o)));
        } else {
          const created = await createBillOrderRecord(payload);
          setOrders((prev) => [created, ...prev]);
        }
      } catch (err) {
        console.warn("Lỗi đồng bộ báo đơn sang tab Đơn hàng:", err.message);
      }
    },
    [customers, orders, user]
  );

  async function handleUpdateOrderStatus(order, nextStatus) {
    if (
      nextStatus === "returned" &&
      !window.confirm(`Xác nhận hoàn hàng đơn "${order.product_code || order.customer_name}"?`)
    ) {
      return;
    }
    try {
      await updateOrderStatusRecord(order, nextStatus);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)));
      if (order.product_id) {
        if (nextStatus === "completed") {
          setProducts((prev) =>
            prev.map((p) =>
              p.id === order.product_id
                ? { ...p, status: "sold", sold_at: new Date().toISOString() }
                : p
            )
          );
        } else if (nextStatus === "returned") {
          setProducts((prev) =>
            prev.map((p) =>
              p.id === order.product_id ? { ...p, status: "available", sold_at: null } : p
            )
          );
        }
      }
      const labels = {
        shipping: "Đã chuyển sang Đang giao.",
        completed: "Đã hoàn thành đơn — đã cộng vào Doanh thu.",
        returned: "Đã chuyển sang Hoàn hàng.",
      };
      showToast(labels[nextStatus] || "Đã cập nhật trạng thái đơn.");
    } catch (err) {
      showToast("Lỗi cập nhật đơn: " + (err.message || err));
    }
  }

  async function handleDeleteOrder(order) {
    if (!window.confirm(`Xóa vĩnh viễn đơn hàng của "${order.customer_name}"?`)) return;
    try {
      await deleteOrderRecord(order.id);
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      showToast("Đã xóa đơn hàng.");
    } catch (err) {
      showToast("Lỗi xóa đơn: " + (err.message || err));
    }
  }

  const getBatchName = (id) => batches.find((b) => b.id === id)?.name || "Lẻ / Không kiện";

  // Dedicated loading & full-screen Login screen before entering Admin workspace
  if (!authReady) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#f8fafc]">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-slate-900 to-blue-600 text-xl font-extrabold text-white shadow-lg shadow-blue-600/20 animate-pulse">
          D
        </div>
        <span className="text-xs font-semibold text-slate-400">Đang mở Dosila...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginScreen onSignIn={handleSignIn} onSignUp={handleSignUp} />
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              className="fixed bottom-8 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs md:text-sm font-semibold text-white shadow-xl whitespace-nowrap max-w-[92vw] truncate"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col md:flex-row bg-[#f4f6fb] overflow-x-hidden">
      {/* Hidden Global Photo Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handleFileChosen}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        hidden
        onChange={handleFileChosen}
      />

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-[248px] md:shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white px-3.5 py-5 sticky top-0 h-screen">
        <div className="flex flex-col gap-5">
          {/* Brand */}
          <div className="flex items-center gap-2.5 px-1.5">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-slate-900 to-blue-600 text-base font-extrabold text-white shadow-md shadow-blue-600/20">
              D
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-extrabold text-slate-900 leading-none">Dosila</h1>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-600">
                  Admin
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">Quản lý kho đồ si</p>
            </div>
          </div>

          {/* 5 Core Sidebar Tabs */}
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-colors cursor-pointer ${
                    active ? "text-blue-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebarActiveBg"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-blue-50 border-l-[3px] border-blue-600"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Links */}
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-3.5">
          <button
            type="button"
            onClick={() => {
              if (activeTab !== "drive") setPrevTab(activeTab);
              setActiveTab("drive");
            }}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
              activeTab === "drive"
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : "border-slate-200/80 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span>Album Google Drive</span>
            <span className="opacity-50">→</span>
          </button>
          <a
            href="/shop"
            className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            <span>Trang khách xem</span>
            <span className="opacity-50">↗</span>
          </a>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <span
              className={`h-2 w-2 rounded-full ${user ? "bg-emerald-500" : "bg-slate-400"}`}
            />
            <span className="truncate">{user ? user.email.split("@")[0] : "Đăng nhập chủ shop"}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Mobile Top Header: Avatar (Account) + Page Title + Trang khách */}
        <header
          style={{ paddingTop: "calc(10px + env(safe-area-inset-top))" }}
          className="sticky top-0 z-30 flex items-center justify-between gap-2.5 border-b border-slate-200/80 bg-white/95 px-3.5 pb-2.5 backdrop-blur-md md:hidden"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              aria-label="Tài khoản chủ shop"
              title="Tài khoản chủ shop"
              className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-slate-900 to-blue-600 text-sm font-extrabold text-white shadow-sm active:scale-95 transition cursor-pointer"
            >
              D
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                  user ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
            </button>
            <h1 className="text-[15px] font-extrabold tracking-tight text-slate-900 truncate">
              {activeTab === "editor"
                ? "Chỉnh sửa ảnh"
                : activeTab === "drive"
                  ? "Album Google Drive"
                  : NAV_ITEMS.find((item) => item.id === activeTab)?.label || "Dosila"}
            </h1>
          </div>

          <a
            href="/shop"
            className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 active:scale-95 transition"
          >
            Trang khách
          </a>
        </header>

        {/* Active View */}
        {activeTab === "editor" ? (
          <PhotoEditorView
            initialFile={pendingFile}
            driveFile={activeDriveFile}
            batches={batches}
            onPickCamera={triggerCamera}
            onPickGallery={triggerGallery}
            onSaveToCloud={handleSaveToCloud}
            onUpdateDriveFile={handleUpdateDriveFile}
            onDeleteDriveFile={handleDeleteDriveFile}
            onBack={() => setActiveTab(prevTab || "revenue")}
            showToast={showToast}
          />
        ) : activeTab === "drive" ? (
          <DriveAlbumView
            onEditFile={(file, driveMeta) => {
              setPrevTab("drive");
              setActiveDriveFile(driveMeta || null);
              setPendingFile(file);
              setActiveTab("editor");
            }}
            onBack={() => setActiveTab(prevTab && prevTab !== "drive" ? prevTab : "inventory")}
            showToast={showToast}
            updatedPreviews={driveUpdatedPreviews}
            deletedIds={driveDeletedIds}
          />
        ) : !authReady ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            Đang tải...
          </div>
        ) : !user ? (
          <div className="mx-auto my-12 w-full max-w-md px-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
              <h2 className="text-lg font-extrabold text-slate-900">Đăng nhập để quản lý Dosila</h2>
              <p className="mt-2 mb-5 text-sm text-slate-500">
                Đăng nhập tài khoản chủ shop để xem doanh thu, quản lý kho áo và kiện hàng.
              </p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 cursor-pointer"
              >
                Đăng nhập chủ shop
              </button>
            </div>
          </div>
        ) : activeTab === "revenue" ? (
          <RevenueView
            products={products}
            orders={orders}
            expenses={expenses}
            onOpenExpense={() => setExpenseModalOpen(true)}
            onConfirmOrder={handleConfirmOrder}
            onReturnOrder={handleReturnOrder}
            onDeleteExpense={handleDeleteExpense}
          />
        ) : activeTab === "orders" ? (
          <OrdersView
            orders={orders}
            customers={customers}
            liveDeposits={liveDeposits}
            onSaveCustomer={handleSaveCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onSaveBillOrder={handleSaveBillOrder}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onDeleteOrder={handleDeleteOrder}
            showToast={showToast}
          />
        ) : activeTab === "inventory" ? (
          <InventoryView
            products={products}
            batches={batches}
            onSelectProduct={setSelectedProduct}
            onOpenDrive={() => {
              setPrevTab("inventory");
              setActiveTab("drive");
            }}
          />
        ) : activeTab === "live" ? null : (
          <BatchesView
            batches={batches}
            products={products}
            orders={orders}
            onOpenNewBatch={() => setBatchModalOpen(true)}
            onDeleteBatch={handleDeleteBatch}
          />
        )}

        {/* Giữ TikTokLiveView luôn chạy ngầm khi chuyển sang tab khác để không mất kết nối & bình luận */}
        {authReady && user && (
          <div className={activeTab === "live" ? "flex-1 min-w-0" : "hidden"}>
            <TikTokLiveView
              user={user}
              showToast={showToast}
              onSaveLiveBill={handleSaveLiveBill}
              onSyncLiveDeposit={handleSyncLiveDeposit}
            />
          </div>
        )}
      </div>

      {/* Lucian UX/UI #011 Radial Floating Button (hidden inside Photo Editor) */}
      {activeTab !== "editor" && (
        <RadialAddFab
          onPickCamera={triggerCamera}
          onPickGallery={triggerGallery}
          onOpenNewBatch={() => setBatchModalOpen(true)}
          onOpenExpense={() => setExpenseModalOpen(true)}
        />
      )}

      {/* Mobile Bottom Tabbar (5 core tabs) */}
      <nav
        style={{ paddingBottom: "calc(6px + env(safe-area-inset-bottom))" }}
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 gap-1 border-t border-slate-200 bg-white/95 px-1.5 pt-1.5 backdrop-blur-md md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`rounded-xl py-2.5 text-[11px] font-semibold transition-colors truncate px-0.5 ${
                active ? "bg-blue-50 text-blue-700 font-bold" : "text-slate-500"
              }`}
            >
              {item.short}
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <AuthModal
        open={authModalOpen}
        user={user}
        onClose={() => setAuthModalOpen(false)}
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
        onSignOut={handleSignOut}
      />
      <ProductDetailModal
        product={selectedProduct}
        batchName={selectedProduct ? getBatchName(selectedProduct.batch_id) : ""}
        onClose={() => setSelectedProduct(null)}
        onOpenSell={(p) => {
          setSelectedProduct(null);
          setSellProduct(p);
        }}
        onToggleReserve={handleToggleReserve}
        onReopen={handleReopen}
        onDelete={handleDeleteProduct}
      />
      <QuickSellModal
        product={sellProduct}
        onClose={() => setSellProduct(null)}
        onConfirm={handleQuickSell}
      />
      <BatchModal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        onSubmit={handleCreateBatch}
      />
      <ExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        onSubmit={handleCreateExpense}
      />

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            className="fixed bottom-20 md:bottom-7 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs md:text-sm font-semibold text-white shadow-xl whitespace-nowrap max-w-[92vw] truncate"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
