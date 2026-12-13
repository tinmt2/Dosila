import { createClient } from "@supabase/supabase-js";
import { parsePrice } from "./format";

export const APP_CONFIG = {
  SUPABASE_URL: "https://idcxyjdvxwbzzifxacfv.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_kZwo0tHIbE__jQYw9iGgBw_FX6TJvXX",
  SHOP_NAME: "Dosila — Shop Đồ Si Tuyển",
  SHOP_TAGLINE: "Mỗi mẫu chỉ có 1 chiếc duy nhất • Cập nhật theo kho thực tế",
  ZALO_PHONE: "0347931974",
  // URL backend đọc TikTok Live sau khi deploy lên Render (VD: "https://dosila-tiktok-live.onrender.com")
  TIKTOK_LIVE_SERVER_URL: "https://dosila-live-tiktok.onrender.com",
};

const LS_LIVE_SERVER = "dosila_tiktok_live_server_url";

export function getLiveServerUrl() {
  const saved = (localStorage.getItem(LS_LIVE_SERVER) || "").trim();
  const fromCfg = (APP_CONFIG.TIKTOK_LIVE_SERVER_URL || "").trim();
  return (saved || fromCfg).replace(/\/+$/, "");
}

export function saveLiveServerUrl(url) {
  const clean = String(url || "").trim().replace(/\/+$/, "");
  if (clean) localStorage.setItem(LS_LIVE_SERVER, clean);
  else localStorage.removeItem(LS_LIVE_SERVER);
}

export const supabase = createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_ANON_KEY);

// Compress canvas to crisp 1280px JPG (88% quality) for cloud inventory storage
export function canvasToCloudBlob(sourceCanvas, maxDim = 1280, quality = 0.88) {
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

export async function generateNextCode() {
  const { count, error } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true });
  if (error) return `DS-${String(Date.now()).slice(-4)}`;
  return `DS-${String((count || 0) + 1).padStart(4, "0")}`;
}

export async function uploadShirtPhoto(userId, sourceCanvas, code) {
  const blob = await canvasToCloudBlob(sourceCanvas, 1280, 0.88);
  const safeCode = code.replace(/[^a-zA-Z0-9_-]/g, "");
  const path = `${userId}/${Date.now()}-${safeCode}.jpg`;
  const { error } = await supabase.storage.from("shirt-photos").upload(path, blob, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from("shirt-photos").getPublicUrl(path);
  return { url: data.publicUrl, path };
}

export async function fetchAllAdminData() {
  const [batchesRes, productsRes, ordersRes, expensesRes, customersRes, liveDepsRes] =
    await Promise.all([
      supabase
        .from("batches")
        .select("*")
        .order("import_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("products").select("*").order("created_at", { ascending: false }),
      supabase.from("orders").select("*").order("created_at", { ascending: false }),
      supabase
        .from("expenses")
        .select("*")
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("customers")
        .select("*")
        .order("updated_at", { ascending: false })
        .then((r) => r)
        .catch(() => ({ data: null, error: true })),
      supabase
        .from("live_deposits")
        .select("*")
        .order("updated_at", { ascending: false })
        .then((r) => r)
        .catch(() => ({ data: null, error: true })),
    ]);

  if (batchesRes.error) throw batchesRes.error;
  if (productsRes.error) throw productsRes.error;
  if (ordersRes.error) throw ordersRes.error;
  if (expensesRes.error) throw expensesRes.error;

  const extrasMap = loadLocalOrderExtras();
  const hydratedOrders = (ordersRes.data || []).map((o) => {
    const ext = extrasMap[o.id];
    if (!ext) return o;
    return {
      ...ext,
      ...o,
      deposit_amount: o.deposit_amount !== undefined ? o.deposit_amount : ext.deposit_amount || 0,
      total_qty: o.total_qty !== undefined ? o.total_qty : ext.total_qty || 1,
      customer_key: o.customer_key || ext.customer_key || "",
      customer_address: o.customer_address || ext.customer_address || "",
      bill_details:
        o.bill_details && Object.keys(o.bill_details).length > 0
          ? o.bill_details
          : ext.bill_details || {},
    };
  });

  const remoteCustomers =
    !customersRes.error && Array.isArray(customersRes.data) ? customersRes.data : null;
  const customers = remoteCustomers !== null ? remoteCustomers : loadLocalCustomers();
  if (remoteCustomers !== null) {
    saveLocalCustomers(remoteCustomers);
  }

  const liveDeposits =
    !liveDepsRes.error && Array.isArray(liveDepsRes.data) ? liveDepsRes.data : [];

  return {
    batches: batchesRes.data || [],
    products: productsRes.data || [],
    orders: hydratedOrders,
    expenses: expensesRes.data || [],
    customers,
    liveDeposits,
  };
}

export async function createProductWithPhoto(userId, sourceCanvas, payload) {
  const code = payload.code || (await generateNextCode());
  const { url, path } = await uploadShirtPhoto(userId, sourceCanvas, code);
  const { data, error } = await supabase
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

export async function createBatchRecord(payload) {
  const { data, error } = await supabase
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

export async function deleteBatchRecord(id) {
  const { error } = await supabase.from("batches").delete().eq("id", id);
  if (error) throw error;
}

export async function updateProductRecord(id, updates) {
  const { data, error } = await supabase
    .from("products")
    .update(updates)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteProductRecord(product) {
  if (product.image_path) {
    await supabase.storage.from("shirt-photos").remove([product.image_path]);
  }
  const { error } = await supabase.from("products").delete().eq("id", product.id);
  if (error) throw error;
}

export async function quickSellProductRecord(product, orderInfo) {
  const soldPrice = parsePrice(orderInfo.sold_price ?? product.sell_price);
  const { data: order, error: orderErr } = await supabase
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

  const { error: prodErr } = await supabase
    .from("products")
    .update({ status: "sold", sold_at: new Date().toISOString() })
    .eq("id", product.id);
  if (prodErr) throw prodErr;

  return order;
}

export async function confirmOrderRecord(order) {
  const { error: ordErr } = await supabase
    .from("orders")
    .update({ status: "completed" })
    .eq("id", order.id);
  if (ordErr) throw ordErr;

  if (order.product_id) {
    await supabase
      .from("products")
      .update({ status: "sold", sold_at: new Date().toISOString() })
      .eq("id", order.product_id);
  }
}

export async function returnOrderRecord(order) {
  const { error: ordErr } = await supabase
    .from("orders")
    .update({ status: "returned" })
    .eq("id", order.id);
  if (ordErr) throw ordErr;

  if (order.product_id) {
    await supabase
      .from("products")
      .update({ status: "available", sold_at: null })
      .eq("id", order.product_id);
  }
}

export async function createExpenseRecord(payload) {
  const { data, error } = await supabase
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

export async function deleteExpenseRecord(id) {
  const { error } = await supabase.from("expenses").delete().eq("id", id);
  if (error) throw error;
}

// ==================== TIKTOK LIVE ACCOUNTS & DEPOSITS ====================
export async function listLiveAccounts() {
  const { data, error } = await supabase
    .from("live_accounts")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveLiveAccount(username, label = "") {
  const clean = String(username || "").replace(/^@/, "").trim().toLowerCase();
  if (!clean) throw new Error("Vui lòng nhập @username TikTok.");
  const { data, error } = await supabase
    .from("live_accounts")
    .upsert(
      { username: clean, label: String(label || "").trim() },
      { onConflict: "user_id,username" }
    )
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteLiveAccount(id) {
  const { error } = await supabase.from("live_accounts").delete().eq("id", id);
  if (error) throw error;
}

export async function listLiveDeposits() {
  const { data, error } = await supabase
    .from("live_deposits")
    .select("*")
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function upsertLiveDeposit(payload) {
  const clean = String(payload.unique_id || "").replace(/^@/, "").trim().toLowerCase();
  if (!clean) throw new Error("Thiếu unique_id của khách.");
  const depositStatus =
    payload.deposit_status || (payload.is_deposited ? "deposited" : "none");
  const orderItems = Array.isArray(payload.order_items) ? payload.order_items : [];
  const row = {
    unique_id: clean,
    nickname: payload.nickname || clean,
    is_deposited: depositStatus === "deposited",
    deposit_status: depositStatus,
    deposit_amount: parsePrice(payload.deposit_amount),
    note: String(payload.note || "").trim(),
    order_items: orderItems,
    last_host_username: String(payload.last_host_username || "").replace(/^@/, "").trim().toLowerCase(),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from("live_deposits")
    .upsert(row, { onConflict: "user_id,unique_id" })
    .select()
    .single();
  if (error) {
    // Fallback nếu bảng chưa thêm cột deposit_status hoặc order_items
    const msg = String(error.message || "");
    if (msg.includes("deposit_status") || msg.includes("order_items")) {
      const legacyRow = { ...row };
      if (msg.includes("deposit_status")) delete legacyRow.deposit_status;
      if (msg.includes("order_items")) delete legacyRow.order_items;
      const retry = await supabase
        .from("live_deposits")
        .upsert(legacyRow, { onConflict: "user_id,unique_id" })
        .select()
        .single();
      if (retry.error) {
        // Thử bỏ cả 2 cột mới nếu cả 2 đều chưa có
        const minimalRow = { ...row };
        delete minimalRow.deposit_status;
        delete minimalRow.order_items;
        const retry2 = await supabase
          .from("live_deposits")
          .upsert(minimalRow, { onConflict: "user_id,unique_id" })
          .select()
          .single();
        if (retry2.error) throw retry2.error;
        return { ...retry2.data, deposit_status: depositStatus, order_items: orderItems };
      }
      return { ...retry.data, deposit_status: depositStatus, order_items: orderItems };
    }
    throw error;
  }
  return data;
}

// ==================== CUSTOMERS & BILL ORDERS CRM ====================
const LS_CUSTOMERS = "dosila_customers_local";
const LS_ORDER_EXTRAS = "dosila_order_extras_local";

export function normalizeCustomerKey({ tiktok_id, phone, name, customer_key } = {}) {
  const raw =
    String(customer_key || "").trim() ||
    String(tiktok_id || "").replace(/^@/, "").trim() ||
    String(phone || "").replace(/[^0-9]/g, "").trim() ||
    String(name || "").trim();
  return raw.toLowerCase().replace(/\s+/g, " ");
}

function loadLocalCustomers() {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_CUSTOMERS) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveLocalCustomers(list) {
  try {
    localStorage.setItem(LS_CUSTOMERS, JSON.stringify(list || []));
  } catch {}
}

function loadLocalOrderExtras() {
  try {
    const obj = JSON.parse(localStorage.getItem(LS_ORDER_EXTRAS) || "{}");
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

function saveLocalOrderExtra(orderId, extra) {
  if (!orderId) return;
  try {
    const map = loadLocalOrderExtras();
    map[orderId] = extra;
    localStorage.setItem(LS_ORDER_EXTRAS, JSON.stringify(map));
  } catch {}
}

export async function upsertCustomerRecord(payload) {
  const tiktokId = String(payload.tiktok_id || "").replace(/^@/, "").trim().toLowerCase();
  const phone = String(payload.phone || "").trim();
  const name = String(payload.name || tiktokId || phone || "Khách lẻ").trim();
  const key = normalizeCustomerKey({
    customer_key: payload.customer_key,
    tiktok_id: tiktokId,
    phone,
    name,
  });
  if (!key) throw new Error("Vui lòng nhập tên, @TikTok hoặc SĐT khách hàng.");

  const row = {
    customer_key: key,
    name,
    tiktok_id: tiktokId,
    phone,
    address: String(payload.address || "").trim(),
    channel: payload.channel || (tiktokId ? "TikTok Live" : "Zalo"),
    note: String(payload.note || "").trim(),
    updated_at: new Date().toISOString(),
  };

  const localList = loadLocalCustomers();
  const existingIdx = localList.findIndex((c) => c.customer_key === key);
  const localRecord = {
    id: existingIdx >= 0 ? localList[existingIdx].id : `local-${Date.now()}`,
    created_at: existingIdx >= 0 ? localList[existingIdx].created_at : new Date().toISOString(),
    ...row,
  };
  if (existingIdx >= 0) localList[existingIdx] = localRecord;
  else localList.unshift(localRecord);
  saveLocalCustomers(localList);

  try {
    const { data, error } = await supabase
      .from("customers")
      .upsert(row, { onConflict: "user_id,customer_key" })
      .select()
      .single();
    if (error) throw error;
    const syncedList = loadLocalCustomers().map((c) => (c.customer_key === key ? data : c));
    saveLocalCustomers(syncedList);
    return data;
  } catch (err) {
    console.warn("Customers table chưa được tạo trên Supabase, dùng bộ nhớ tạm:", err.message);
    return localRecord;
  }
}

export async function deleteCustomerRecord(customer) {
  const key = customer.customer_key;
  const localList = loadLocalCustomers().filter(
    (c) => c.customer_key !== key && c.id !== customer.id
  );
  saveLocalCustomers(localList);
  if (customer.id && !String(customer.id).startsWith("local-")) {
    try {
      await supabase.from("customers").delete().eq("id", customer.id);
    } catch {}
  }
}

export async function createBillOrderRecord(payload) {
  const baseRow = {
    product_id: payload.product_id || null,
    product_code: payload.product_code || `Đơn ${payload.total_qty || 1} áo`,
    customer_name: payload.customer_name || "Khách lẻ",
    customer_contact: payload.customer_contact || "",
    channel: payload.channel || "TikTok Live",
    sold_price: parsePrice(payload.sold_price),
    cost_price: parsePrice(payload.cost_price || 0),
    shipping_fee: parsePrice(payload.shipping_fee || 0),
    status: payload.status || "pending",
    note: String(payload.note || "").trim(),
  };

  const extendedRow = {
    ...baseRow,
    customer_key: payload.customer_key || "",
    customer_address: String(payload.customer_address || "").trim(),
    deposit_amount: parsePrice(payload.deposit_amount || 0),
    total_qty: Math.max(1, parseInt(payload.total_qty, 10) || 1),
    bill_details: payload.bill_details || {},
  };

  let data = null;
  const res = await supabase.from("orders").insert(extendedRow).select().single();
  if (res.error) {
    const retry = await supabase.from("orders").insert(baseRow).select().single();
    if (retry.error) throw retry.error;
    data = {
      ...retry.data,
      customer_key: extendedRow.customer_key,
      customer_address: extendedRow.customer_address,
      deposit_amount: extendedRow.deposit_amount,
      total_qty: extendedRow.total_qty,
      bill_details: extendedRow.bill_details,
    };
  } else {
    data = res.data;
  }

  saveLocalOrderExtra(data.id, {
    customer_key: extendedRow.customer_key,
    customer_address: extendedRow.customer_address,
    deposit_amount: extendedRow.deposit_amount,
    total_qty: extendedRow.total_qty,
    bill_details: extendedRow.bill_details,
  });

  return data;
}

export async function updateBillOrderRecord(id, payload) {
  const baseRow = {
    product_code: payload.product_code || `Đơn ${payload.total_qty || 1} áo`,
    customer_name: payload.customer_name || "Khách lẻ",
    customer_contact: payload.customer_contact || "",
    channel: payload.channel || "TikTok Live",
    sold_price: parsePrice(payload.sold_price),
    shipping_fee: parsePrice(payload.shipping_fee || 0),
    status: payload.status || "pending",
    note: String(payload.note || "").trim(),
  };

  const extendedRow = {
    ...baseRow,
    customer_key: payload.customer_key || "",
    customer_address: String(payload.customer_address || "").trim(),
    deposit_amount: parsePrice(payload.deposit_amount || 0),
    total_qty: Math.max(1, parseInt(payload.total_qty, 10) || 1),
    bill_details: payload.bill_details || {},
  };

  let data = null;
  const res = await supabase.from("orders").update(extendedRow).eq("id", id).select().single();
  if (res.error) {
    const retry = await supabase.from("orders").update(baseRow).eq("id", id).select().single();
    if (retry.error) throw retry.error;
    data = {
      ...retry.data,
      customer_key: extendedRow.customer_key,
      customer_address: extendedRow.customer_address,
      deposit_amount: extendedRow.deposit_amount,
      total_qty: extendedRow.total_qty,
      bill_details: extendedRow.bill_details,
    };
  } else {
    data = res.data;
  }

  saveLocalOrderExtra(id, {
    customer_key: extendedRow.customer_key,
    customer_address: extendedRow.customer_address,
    deposit_amount: extendedRow.deposit_amount,
    total_qty: extendedRow.total_qty,
    bill_details: extendedRow.bill_details,
  });

  return data;
}

export async function updateOrderStatusRecord(order, nextStatus) {
  const { error: ordErr } = await supabase
    .from("orders")
    .update({ status: nextStatus })
    .eq("id", order.id);
  if (ordErr) throw ordErr;

  if (order.product_id) {
    if (nextStatus === "completed") {
      await supabase
        .from("products")
        .update({ status: "sold", sold_at: new Date().toISOString() })
        .eq("id", order.product_id);
    } else if (nextStatus === "returned") {
      await supabase
        .from("products")
        .update({ status: "available", sold_at: null })
        .eq("id", order.product_id);
    }
  }
}

export async function deleteOrderRecord(id) {
  const { error } = await supabase.from("orders").delete().eq("id", id);
  if (error) throw error;
  try {
    const map = loadLocalOrderExtras();
    delete map[id];
    localStorage.setItem(LS_ORDER_EXTRAS, JSON.stringify(map));
  } catch {}
}
