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
} from "./lib/supabase";
import { formatVnd } from "./lib/format";
import AddPhotoButton from "./components/AddPhotoButton";
import RevenueView from "./components/RevenueView";
import InventoryView from "./components/InventoryView";
import BatchesView from "./components/BatchesView";
import TikTokLiveView from "./components/TikTokLiveView";
import PhotoEditorView from "./components/PhotoEditorView";
import PublicShopView from "./components/PublicShopView";
import {
  AuthModal,
  ProductDetailModal,
  QuickSellModal,
  BatchModal,
  ExpenseModal,
} from "./components/Modals";

const NAV_ITEMS = [
  { id: "revenue", label: "Tổng quan & Doanh thu", short: "Tổng quan" },
  { id: "inventory", label: "Kho hàng", short: "Kho hàng" },
  { id: "batches", label: "Kiện hàng & Nguồn", short: "Kiện hàng" },
  { id: "live", label: "TikTok Live", short: "TikTok Live" },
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

  const [batches, setBatches] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [expenses, setExpenses] = useState([]);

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
      }
    });
    return () => sub?.subscription?.unsubscribe();
  }, [refreshData]);

  function handleFileChosen(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (activeTab !== "editor") setPrevTab(activeTab);
    setPendingFile(file);
    setActiveTab("editor");
  }

  function triggerCamera() {
    cameraInputRef.current?.click();
  }

  function triggerGallery() {
    galleryInputRef.current?.click();
  }

  // Auth actions
  async function handleSignIn(email, password) {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setAuthModalOpen(false);
      showToast("Đăng nhập thành công.");
    } catch (err) {
      showToast("Lỗi đăng nhập: " + (err.message || err));
    }
  }

  async function handleSignUp(email, password) {
    try {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (data.session) {
        setAuthModalOpen(false);
        showToast("Đã tạo tài khoản và đăng nhập thành công.");
      } else {
        showToast("Đã tạo tài khoản. Kiểm tra email để xác nhận.");
      }
    } catch (err) {
      showToast("Lỗi tạo tài khoản: " + (err.message || err));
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

  const getBatchName = (id) => batches.find((b) => b.id === id)?.name || "Lẻ / Không kiện";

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

          {/* Single Unified Add Photo Dropdown */}
          <AddPhotoButton
            label="+ Thêm áo mới"
            onPickCamera={triggerCamera}
            onPickGallery={triggerGallery}
          />

          {/* 3 Core Sidebar Tabs */}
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
          <a
            href="/shop"
            target="_blank"
            rel="noopener noreferrer"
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
        {/* Mobile Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3.5 py-2.5 backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-slate-900 to-blue-600 text-sm font-extrabold text-white">
              D
            </div>
            <span className="text-sm font-extrabold text-slate-900">Dosila</span>
          </div>

          <div className="flex items-center gap-2">
            {activeTab !== "editor" && (
              <AddPhotoButton
                label="+ Thêm áo"
                align="right"
                onPickCamera={triggerCamera}
                onPickGallery={triggerGallery}
                className="w-auto"
              />
            )}
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <span className={`h-2 w-2 rounded-full ${user ? "bg-emerald-500" : "bg-slate-400"}`} />
              <span>Tài khoản</span>
            </button>
          </div>
        </header>

        {/* Active View */}
        {activeTab === "editor" ? (
          <PhotoEditorView
            initialFile={pendingFile}
            batches={batches}
            onPickCamera={triggerCamera}
            onPickGallery={triggerGallery}
            onSaveToCloud={handleSaveToCloud}
            onBack={() => setActiveTab(prevTab || "revenue")}
            showToast={showToast}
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
        ) : activeTab === "inventory" ? (
          <InventoryView
            products={products}
            batches={batches}
            onSelectProduct={setSelectedProduct}
          />
        ) : activeTab === "live" ? (
          <TikTokLiveView user={user} showToast={showToast} />
        ) : (
          <BatchesView
            batches={batches}
            products={products}
            orders={orders}
            onOpenNewBatch={() => setBatchModalOpen(true)}
            onDeleteBatch={handleDeleteBatch}
          />
        )}
      </div>

      {/* Mobile Bottom Tabbar (4 core tabs) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 gap-1 border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur-md md:hidden">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`rounded-xl py-2.5 text-xs font-semibold transition-colors ${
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
