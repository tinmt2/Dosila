// Dosila Store — Kết nối Supabase (Auth, Storage, Kho hàng, Kiện hàng, Đơn hàng, Doanh thu)
window.DosilaStore = (() => {
  const LS_URL = "dosila_supabase_url";
  const LS_KEY = "dosila_supabase_key";

  let client = null;
  let currentUser = null;

  function getConfig() {
    const cfg = window.DOSILA_CONFIG || {};
    const url = (cfg.SUPABASE_URL || localStorage.getItem(LS_URL) || "").trim();
    const key = (cfg.SUPABASE_ANON_KEY || localStorage.getItem(LS_KEY) || "").trim();
    return { url, key };
  }

  function saveConfig(url, key) {
    localStorage.setItem(LS_URL, url.trim());
    localStorage.setItem(LS_KEY, key.trim());
    client = null;
    initClient();
  }

  function isConfigured() {
    const { url, key } = getConfig();
    return Boolean(url && key && url.startsWith("http"));
  }

  function initClient() {
    if (client) return client;
    const { url, key } = getConfig();
    if (!url || !key || !window.supabase) return null;
    client = window.supabase.createClient(url, key);
    return client;
  }

  // Parse Vietnamese price text like "250k", "250.000đ", "150000" -> number (VNĐ)
  function parsePrice(str) {
    if (typeof str === "number") return Math.max(0, Math.round(str));
    if (!str) return 0;
    const cleaned = String(str).toLowerCase().trim();
    if (!cleaned) return 0;
    if (cleaned.includes("k")) {
      const num = parseFloat(cleaned.replace(/[^0-9.,]/g, "").replace(",", "."));
      return isNaN(num) ? 0 : Math.round(num * 1000);
    }
    const digits = cleaned.replace(/[^0-9]/g, "");
    const val = parseInt(digits, 10);
    return isNaN(val) ? 0 : val;
  }

  function formatVnd(amount) {
    const n = Number(amount) || 0;
    return n.toLocaleString("vi-VN") + "đ";
  }

  function formatShortVnd(amount) {
    const n = Number(amount) || 0;
    if (Math.abs(n) >= 1000000) {
      const tr = n / 1000000;
      return (Number.isInteger(tr) ? tr : tr.toFixed(1).replace(/\.0$/, "")) + "tr";
    }
    if (Math.abs(n) >= 1000) {
      return Math.round(n / 1000) + "k";
    }
    return n + "đ";
  }

  // Auth
  async function getSession() {
    const sb = initClient();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    currentUser = data?.session?.user || null;
    return data?.session || null;
  }

  async function signIn(email, password) {
    const sb = initClient();
    if (!sb) throw new Error("Chưa cấu hình Supabase.");
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    currentUser = data.user;
    return data;
  }

  async function signUp(email, password) {
    const sb = initClient();
    if (!sb) throw new Error("Chưa cấu hình Supabase.");
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw error;
    currentUser = data.user;
    return data;
  }

  async function signOut() {
    const sb = initClient();
    if (!sb) return;
    await sb.auth.signOut();
    currentUser = null;
  }

  function getUser() {
    return currentUser;
  }

  // Compress canvas to crisp 1280px JPG (88% quality) for cloud inventory storage
  function canvasToCloudBlob(sourceCanvas, maxDim = 1280, quality = 0.88) {
    return new Promise((resolve, reject) => {
      const sw = sourceCanvas.width;
      const sh = sourceCanvas.height;
      let tw = sw;
      let th = sh;
      if (sw > maxDim || sh > maxDim) {
        const ratio = Math.min(maxDim / sw, maxDim / sh);
        tw = Math.round(sw * ratio);
        th = Math.round(sh * ratio);
      }
      const off = document.createElement("canvas");
      off.width = tw;
      off.height = th;
      const octx = off.getContext("2d");
      octx.drawImage(sourceCanvas, 0, 0, tw, th);
      off.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Không thể nén ảnh để lưu kho."));
        },
        "image/jpeg",
        quality
      );
    });
  }

  async function uploadShirtPhoto(sourceCanvas, code) {
    const sb = initClient();
    if (!sb || !currentUser) throw new Error("Bạn cần đăng nhập trước.");
    const blob = await canvasToCloudBlob(sourceCanvas, 1280, 0.88);
    const safeCode = code.replace(/[^a-zA-Z0-9_-]/g, "");
    const path = `${currentUser.id}/${Date.now()}-${safeCode}.jpg`;
    const { error } = await sb.storage.from("shirt-photos").upload(path, blob, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (error) throw error;
    const { data } = sb.storage.from("shirt-photos").getPublicUrl(path);
    return { url: data.publicUrl, path };
  }

  // Generate next sequential code like DS-0001
  async function generateNextCode() {
    const sb = initClient();
    if (!sb) return "DS-0001";
    const { count, error } = await sb
      .from("products")
      .select("id", { count: "exact", head: true });
    if (error) return `DS-${String(Date.now()).slice(-4)}`;
    const nextNum = (count || 0) + 1;
    return `DS-${String(nextNum).padStart(4, "0")}`;
  }

  // ==================== BATCHES (Kiện hàng) ====================
  async function listBatches() {
    const sb = initClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from("batches")
      .select("*")
      .order("import_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function createBatch(payload) {
    const sb = initClient();
    if (!sb) throw new Error("Chưa kết nối Supabase.");
    const { data, error } = await sb
      .from("batches")
      .insert({
        name: payload.name,
        supplier: payload.supplier || "",
        import_date: payload.import_date || new Date().toISOString().slice(0, 10),
        total_cost: parsePrice(payload.total_cost),
        estimated_qty: Math.max(1, parseInt(payload.estimated_qty, 10) || 1),
        note: payload.note || "",
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async function deleteBatch(id) {
    const sb = initClient();
    const { error } = await sb.from("batches").delete().eq("id", id);
    if (error) throw error;
  }

  // ==================== PRODUCTS (Kho áo) ====================
  async function listProducts() {
    const sb = initClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function createProductWithPhoto(sourceCanvas, payload) {
    const sb = initClient();
    if (!sb || !currentUser) throw new Error("Bạn cần đăng nhập để lưu vào kho.");
    const code = payload.code || (await generateNextCode());
    const { url, path } = await uploadShirtPhoto(sourceCanvas, code);
    const { data, error } = await sb
      .from("products")
      .insert({
        code,
        batch_id: payload.batch_id || null,
        image_url: url,
        image_path: path,
        length_cm: payload.length_cm || "",
        width_cm: payload.width_cm || "",
        note: payload.note || "",
        cost_price: parsePrice(payload.cost_price),
        sell_price: parsePrice(payload.sell_price),
        status: "available",
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async function updateProduct(id, updates) {
    const sb = initClient();
    const { data, error } = await sb
      .from("products")
      .update(updates)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async function deleteProduct(product) {
    const sb = initClient();
    if (product.image_path) {
      await sb.storage.from("shirt-photos").remove([product.image_path]);
    }
    const { error } = await sb.from("products").delete().eq("id", product.id);
    if (error) throw error;
  }

  // ==================== ORDERS (Đơn hàng & Chốt bán nhanh) ====================
  async function listOrders() {
    const sb = initClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function quickSellProduct(product, orderInfo) {
    const sb = initClient();
    const soldPrice = parsePrice(orderInfo.sold_price ?? product.sell_price);
    const { data: order, error: orderErr } = await sb
      .from("orders")
      .insert({
        product_id: product.id,
        product_code: product.code,
        customer_name: orderInfo.customer_name || "Khách lẻ",
        customer_contact: orderInfo.customer_contact || "",
        channel: orderInfo.channel || "Zalo",
        sold_price: soldPrice,
        cost_price: product.cost_price || 0,
        shipping_fee: parsePrice(orderInfo.shipping_fee || 0),
        status: "completed",
        note: orderInfo.note || "",
      })
      .select()
      .single();
    if (orderErr) throw orderErr;

    const { error: prodErr } = await sb
      .from("products")
      .update({ status: "sold", sold_at: new Date().toISOString() })
      .eq("id", product.id);
    if (prodErr) throw prodErr;

    return order;
  }

  async function confirmOrder(order) {
    const sb = initClient();
    const { error: ordErr } = await sb
      .from("orders")
      .update({ status: "completed" })
      .eq("id", order.id);
    if (ordErr) throw ordErr;

    if (order.product_id) {
      await sb
        .from("products")
        .update({ status: "sold", sold_at: new Date().toISOString() })
        .eq("id", order.product_id);
    }
  }

  async function returnOrder(order) {
    const sb = initClient();
    const { error: ordErr } = await sb
      .from("orders")
      .update({ status: "returned" })
      .eq("id", order.id);
    if (ordErr) throw ordErr;

    if (order.product_id) {
      await sb
        .from("products")
        .update({ status: "available", sold_at: null })
        .eq("id", order.product_id);
    }
  }

  // ==================== EXPENSES (Chi phí phát sinh) ====================
  async function listExpenses() {
    const sb = initClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from("expenses")
      .select("*")
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function createExpense(payload) {
    const sb = initClient();
    const { data, error } = await sb
      .from("expenses")
      .insert({
        title: payload.title,
        amount: parsePrice(payload.amount),
        expense_date: payload.expense_date || new Date().toISOString().slice(0, 10),
        note: payload.note || "",
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async function deleteExpense(id) {
    const sb = initClient();
    const { error } = await sb.from("expenses").delete().eq("id", id);
    if (error) throw error;
  }

  return {
    getConfig,
    saveConfig,
    isConfigured,
    initClient,
    parsePrice,
    formatVnd,
    formatShortVnd,
    getSession,
    signIn,
    signUp,
    signOut,
    getUser,
    listBatches,
    createBatch,
    deleteBatch,
    listProducts,
    createProductWithPhoto,
    updateProduct,
    deleteProduct,
    listOrders,
    quickSellProduct,
    confirmOrder,
    returnOrder,
    listExpenses,
    createExpense,
    deleteExpense,
  };
})();
