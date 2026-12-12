// Dosila Shop UI — Điều hướng 4 tab, Kho hàng, Kiện hàng, Chốt đơn, Doanh thu & Auth
(() => {
  const Store = window.DosilaStore;
  if (!Store) return;

  const appShell = document.getElementById("appShell");
  const topbarTitle = document.getElementById("topbarTitle");
  const accountBtn = document.getElementById("accountBtn");
  const accountDot = document.getElementById("accountDot");
  const accountBtnLabel = document.getElementById("accountBtnLabel");
  const mobileAccountBtn = document.getElementById("mobileAccountBtn");
  const mobileAccountDot = document.getElementById("mobileAccountDot");

  // Editor cloud controls
  const batchSelect = document.getElementById("batchSelect");
  const costPriceInput = document.getElementById("costPriceInput");
  const saveToCloudBtn = document.getElementById("saveToCloudBtn");
  const mobileSaveCloudBtn = document.getElementById("mobileSaveCloudBtn");

  // Inventory elements
  const invSummaryText = document.getElementById("invSummaryText");
  const invAuthPrompt = document.getElementById("invAuthPrompt");
  const invContent = document.getElementById("invContent");
  const invSearchInput = document.getElementById("invSearchInput");
  const invBatchFilter = document.getElementById("invBatchFilter");
  const invStatusPills = document.getElementById("invStatusPills");
  const inventoryGrid = document.getElementById("inventoryGrid");
  const inventoryEmpty = document.getElementById("inventoryEmpty");
  const invQuickAddBtn = document.getElementById("invQuickAddBtn");

  // Batch elements
  const batchAuthPrompt = document.getElementById("batchAuthPrompt");
  const batchContent = document.getElementById("batchContent");
  const batchList = document.getElementById("batchList");
  const batchEmpty = document.getElementById("batchEmpty");
  const openNewBatchBtn = document.getElementById("openNewBatchBtn");

  // Revenue elements
  const revAuthPrompt = document.getElementById("revAuthPrompt");
  const revContent = document.getElementById("revContent");
  const revPeriodPills = document.getElementById("revPeriodPills");
  const kpiRevenue = document.getElementById("kpiRevenue");
  const kpiOrderCount = document.getElementById("kpiOrderCount");
  const kpiCogs = document.getElementById("kpiCogs");
  const kpiStockValue = document.getElementById("kpiStockValue");
  const kpiExpenses = document.getElementById("kpiExpenses");
  const kpiProfit = document.getElementById("kpiProfit");
  const kpiMargin = document.getElementById("kpiMargin");
  const ordersList = document.getElementById("ordersList");
  const expensesList = document.getElementById("expensesList");
  const openExpenseBtn = document.getElementById("openExpenseBtn");

  // Modals
  const authModal = document.getElementById("authModal");
  const authForm = document.getElementById("authForm");
  const authLoggedInBox = document.getElementById("authLoggedInBox");
  const loggedInEmail = document.getElementById("loggedInEmail");
  const signOutBtn = document.getElementById("signOutBtn");
  const authEmail = document.getElementById("authEmail");
  const authPassword = document.getElementById("authPassword");
  const authSignUpBtn = document.getElementById("authSignUpBtn");
  const supabaseConfigDetails = document.getElementById("supabaseConfigDetails");
  const cfgSupabaseUrl = document.getElementById("cfgSupabaseUrl");
  const cfgSupabaseKey = document.getElementById("cfgSupabaseKey");
  const saveConfigBtn = document.getElementById("saveConfigBtn");

  const productModal = document.getElementById("productModal");
  const pmTitle = document.getElementById("pmTitle");
  const pmBody = document.getElementById("pmBody");

  const sellModal = document.getElementById("sellModal");
  const sellForm = document.getElementById("sellForm");
  const sellProductId = document.getElementById("sellProductId");
  const sellProductSummary = document.getElementById("sellProductSummary");
  const sellPriceInput = document.getElementById("sellPriceInput");
  const sellChannelSelect = document.getElementById("sellChannelSelect");
  const sellCustomerName = document.getElementById("sellCustomerName");
  const sellCustomerContact = document.getElementById("sellCustomerContact");
  const sellNote = document.getElementById("sellNote");

  const batchModal = document.getElementById("batchModal");
  const batchForm = document.getElementById("batchForm");
  const batchNameInput = document.getElementById("batchNameInput");
  const batchSupplierInput = document.getElementById("batchSupplierInput");
  const batchDateInput = document.getElementById("batchDateInput");
  const batchTotalCostInput = document.getElementById("batchTotalCostInput");
  const batchQtyInput = document.getElementById("batchQtyInput");
  const batchAvgCostHint = document.getElementById("batchAvgCostHint");
  const batchNoteInput = document.getElementById("batchNoteInput");

  const expenseModal = document.getElementById("expenseModal");
  const expenseForm = document.getElementById("expenseForm");
  const expenseTitleInput = document.getElementById("expenseTitleInput");
  const expenseAmountInput = document.getElementById("expenseAmountInput");
  const expenseDateInput = document.getElementById("expenseDateInput");

  // Local cache
  let state = {
    tab: "revenue",
    invStatus: "available",
    invSearch: "",
    invBatchId: "",
    revPeriod: "month",
    batches: [],
    products: [],
    orders: [],
    expenses: [],
  };

  function toast(msg) {
    if (window.DosilaEditor && window.DosilaEditor.showToast) {
      window.DosilaEditor.showToast(msg);
    } else {
      alert(msg);
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function daysBetween(isoDate) {
    if (!isoDate) return 0;
    const ms = Date.now() - new Date(isoDate).getTime();
    return Math.max(0, Math.floor(ms / 86400000));
  }

  function formatDateVi(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return d.toLocaleDateString("vi-VN");
  }

  // ==================== MODAL HELPERS ====================
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove("hidden");
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  }

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll(".modal-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.classList.add("hidden");
    });
  });

  // ==================== NAVIGATION TABS ====================
  const TAB_TITLES = {
    revenue: "📊 Tổng quan & Doanh thu",
    inventory: "👕 Kho hàng",
    batches: "📦 Kiện hàng & Nguồn",
    editor: "🎨 Chỉnh sửa ảnh & Nhập áo",
  };

  function closeAllPhotoMenus() {
    document.querySelectorAll("[data-photo-menu]").forEach((wrap) => {
      wrap.classList.remove("open");
      const dd = wrap.querySelector("[data-photo-dropdown]");
      if (dd) dd.classList.add("hidden");
    });
  }

  document.querySelectorAll("[data-photo-menu-toggle]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const wrap = btn.closest("[data-photo-menu]");
      const dd = wrap && wrap.querySelector("[data-photo-dropdown]");
      if (!dd) return;
      const willOpen = dd.classList.contains("hidden");
      closeAllPhotoMenus();
      if (willOpen) {
        wrap.classList.add("open");
        dd.classList.remove("hidden");
      }
    });
  });

  document.querySelectorAll(".photo-dropdown-item").forEach((item) => {
    item.addEventListener("click", () => {
      setTimeout(closeAllPhotoMenus, 50);
    });
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-photo-menu]")) {
      closeAllPhotoMenus();
    }
  });

  function switchTab(tabName) {
    state.tab = tabName;
    appShell.setAttribute("data-tab", tabName);
    if (topbarTitle && TAB_TITLES[tabName]) {
      topbarTitle.textContent = TAB_TITLES[tabName];
    }

    document.querySelectorAll(".nav-tab, .tabbar-item").forEach((el) => {
      el.classList.toggle("active", el.dataset.tab === tabName);
    });

    document.querySelectorAll(".tab-view").forEach((view) => {
      view.classList.toggle("active", view.id === `view-${tabName}`);
    });

    if (tabName !== "editor") {
      renderAllShopViews();
    }
  }

  window.DosilaNav = { switchTab };

  document.querySelectorAll(".nav-tab, .tabbar-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  invQuickAddBtn.addEventListener("click", () => switchTab("editor"));

  // ==================== AUTH & CONFIG ====================
  function updateAuthUI() {
    const user = Store.getUser();
    const configured = Store.isConfigured();

    if (user) {
      accountDot.classList.remove("offline");
      accountDot.classList.add("online");
      if (mobileAccountDot) {
        mobileAccountDot.classList.remove("offline");
        mobileAccountDot.classList.add("online");
      }
      accountBtnLabel.textContent = user.email.split("@")[0];
      authLoggedInBox.classList.remove("hidden");
      authForm.classList.add("hidden");
      loggedInEmail.textContent = user.email;
    } else {
      accountDot.classList.remove("online");
      accountDot.classList.add("offline");
      if (mobileAccountDot) {
        mobileAccountDot.classList.remove("online");
        mobileAccountDot.classList.add("offline");
      }
      accountBtnLabel.textContent = "Đăng nhập chủ shop";
      authLoggedInBox.classList.remove("hidden");
      authLoggedInBox.classList.add("hidden");
      authForm.classList.remove("hidden");
    }

    const cfg = Store.getConfig();
    cfgSupabaseUrl.value = cfg.url;
    cfgSupabaseKey.value = cfg.key;
    if (!configured) {
      supabaseConfigDetails.setAttribute("open", "");
    }

    // Show/hide auth gates on shop tabs
    const signedIn = Boolean(user);
    invAuthPrompt.classList.toggle("hidden", signedIn);
    invContent.classList.toggle("hidden", !signedIn);
    batchAuthPrompt.classList.toggle("hidden", signedIn);
    batchContent.classList.toggle("hidden", !signedIn);
    revAuthPrompt.classList.toggle("hidden", signedIn);
    revContent.classList.toggle("hidden", !signedIn);
  }

  function openAuthModal() {
    updateAuthUI();
    openModal("authModal");
  }

  accountBtn.addEventListener("click", openAuthModal);
  if (mobileAccountBtn) mobileAccountBtn.addEventListener("click", openAuthModal);
  document.querySelectorAll(".open-auth-btn").forEach((btn) => {
    btn.addEventListener("click", openAuthModal);
  });

  saveConfigBtn.addEventListener("click", async () => {
    const url = cfgSupabaseUrl.value.trim();
    const key = cfgSupabaseKey.value.trim();
    if (!url.startsWith("http") || !key) {
      toast("Vui lòng nhập đúng Project URL và Anon Key của Supabase.");
      return;
    }
    Store.saveConfig(url, key);
    toast("Đã lưu cấu hình Supabase! Hãy đăng nhập hoặc tạo tài khoản.");
    await Store.getSession();
    updateAuthUI();
    if (Store.getUser()) {
      await refreshAllData();
    }
  });

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!Store.isConfigured()) {
      supabaseConfigDetails.setAttribute("open", "");
      toast("Hãy nhập Supabase Project URL và Anon Key bên dưới trước.");
      return;
    }
    try {
      await Store.signIn(authEmail.value.trim(), authPassword.value);
      toast("Đăng nhập thành công!");
      closeModal("authModal");
      updateAuthUI();
      await refreshAllData();
    } catch (err) {
      toast("Lỗi đăng nhập: " + (err.message || err));
    }
  });

  authSignUpBtn.addEventListener("click", async () => {
    if (!Store.isConfigured()) {
      supabaseConfigDetails.setAttribute("open", "");
      toast("Hãy nhập Supabase Project URL và Anon Key bên dưới trước.");
      return;
    }
    const email = authEmail.value.trim();
    const pass = authPassword.value;
    if (!email || pass.length < 6) {
      toast("Nhập email và mật khẩu tối thiểu 6 ký tự.");
      return;
    }
    try {
      const data = await Store.signUp(email, pass);
      if (data.session) {
        toast("Đã tạo tài khoản và đăng nhập thành công!");
        closeModal("authModal");
        updateAuthUI();
        await refreshAllData();
      } else {
        toast("Đã tạo tài khoản! Kiểm tra email để xác nhận (hoặc tắt Confirm Email trong Supabase).");
      }
    } catch (err) {
      toast("Lỗi tạo tài khoản: " + (err.message || err));
    }
  });

  signOutBtn.addEventListener("click", async () => {
    await Store.signOut();
    state.batches = [];
    state.products = [];
    state.orders = [];
    state.expenses = [];
    updateAuthUI();
    populateBatchSelects();
    closeModal("authModal");
    toast("Đã đăng xuất.");
  });

  // ==================== DATA SYNC ====================
  async function refreshAllData() {
    if (!Store.getUser()) return;
    try {
      const [batches, products, orders, expenses] = await Promise.all([
        Store.listBatches(),
        Store.listProducts(),
        Store.listOrders(),
        Store.listExpenses(),
      ]);
      state.batches = batches;
      state.products = products;
      state.orders = orders;
      state.expenses = expenses;
      populateBatchSelects();
      renderAllShopViews();
    } catch (err) {
      console.error("Load data error:", err);
      toast("Lỗi tải dữ liệu Supabase: " + (err.message || err));
    }
  }

  function populateBatchSelects() {
    const prevEditorVal = batchSelect.value;
    const prevFilterVal = invBatchFilter.value;

    const optsHtml = state.batches
      .map((b) => {
        const avg = Math.round((b.total_cost || 0) / Math.max(1, b.estimated_qty || 1));
        return `<option value="${b.id}" data-avg="${avg}">${escapeHtml(b.name)} (~${Store.formatShortVnd(avg)}/cái)</option>`;
      })
      .join("");

    batchSelect.innerHTML = `<option value="">-- Không chọn kiện --</option>` + optsHtml;
    invBatchFilter.innerHTML = `<option value="">Tất cả kiện hàng</option>` + optsHtml;

    if (prevEditorVal) batchSelect.value = prevEditorVal;
    if (prevFilterVal) invBatchFilter.value = prevFilterVal;
  }

  batchSelect.addEventListener("change", () => {
    const opt = batchSelect.options[batchSelect.selectedIndex];
    const avg = opt && opt.dataset ? Number(opt.dataset.avg) : 0;
    if (avg > 0) {
      costPriceInput.value = Store.formatShortVnd(avg);
    }
  });

  // ==================== SAVE FROM PHOTO EDITOR TO CLOUD ====================
  async function handleSaveToCloud() {
    if (!window.DosilaEditor || !window.DosilaEditor.hasImage()) {
      toast("Hãy chụp hoặc chọn ảnh áo trước.");
      return;
    }
    if (!Store.getUser()) {
      openAuthModal();
      toast("Đăng nhập tài khoản shop để lưu áo vào Kho hàng.");
      return;
    }

    const fields = window.DosilaEditor.getFields();
    const btns = [saveToCloudBtn, mobileSaveCloudBtn].filter(Boolean);
    btns.forEach((b) => {
      b.disabled = true;
      b.dataset.origText = b.textContent;
      b.textContent = "⏳ Đang lưu...";
    });

    try {
      const created = await Store.createProductWithPhoto(window.DosilaEditor.getCanvas(), {
        batch_id: batchSelect.value || null,
        length_cm: fields.length_cm,
        width_cm: fields.width_cm,
        note: fields.note,
        cost_price: costPriceInput.value.trim(),
        sell_price: fields.sell_price,
      });
      state.products.unshift(created);
      renderAllShopViews();
      toast(`✅ Đã lưu ${created.code} vào Kho hàng!`);
    } catch (err) {
      console.error(err);
      toast("Lỗi lưu kho: " + (err.message || err));
    } finally {
      btns.forEach((b) => {
        b.disabled = false;
        if (b.dataset.origText) b.textContent = b.dataset.origText;
      });
    }
  }

  if (saveToCloudBtn) saveToCloudBtn.addEventListener("click", handleSaveToCloud);
  if (mobileSaveCloudBtn) mobileSaveCloudBtn.addEventListener("click", handleSaveToCloud);

  // ==================== RENDER INVENTORY ====================
  function getBatchName(batchId) {
    const b = state.batches.find((x) => x.id === batchId);
    return b ? b.name : "Lẻ / Không kiện";
  }

  function renderInventory() {
    if (!Store.getUser()) return;

    const availableProducts = state.products.filter((p) => p.status === "available");
    const stockCost = availableProducts.reduce((s, p) => s + (p.cost_price || 0), 0);
    const oldCount = availableProducts.filter((p) => daysBetween(p.created_at) >= 30).length;
    invSummaryText.textContent = `Đang bán: ${availableProducts.length} áo • Vốn tồn: ${Store.formatShortVnd(stockCost)}${oldCount ? ` • Tồn >30 ngày: ${oldCount}` : ""}`;

    const q = state.invSearch.toLowerCase().trim();
    const filtered = state.products.filter((p) => {
      if (state.invStatus === "old") {
        if (p.status !== "available" || daysBetween(p.created_at) < 30) return false;
      } else if (state.invStatus !== "all" && p.status !== state.invStatus) {
        return false;
      }
      if (state.invBatchId && p.batch_id !== state.invBatchId) return false;
      if (q) {
        const hay = `${p.code} ${p.length_cm} ${p.width_cm} ${p.note} ${getBatchName(p.batch_id)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      inventoryGrid.innerHTML = "";
      inventoryEmpty.classList.remove("hidden");
      return;
    }

    inventoryEmpty.classList.add("hidden");
    const statusLabel = {
      available: "Đang bán",
      reserved: "Đã giữ",
      sold: "Đã bán",
      cancelled: "Hủy",
    };

    inventoryGrid.innerHTML = filtered
      .map((p) => {
        const days = daysBetween(p.created_at);
        const dims = [p.length_cm ? `D${p.length_cm}` : "", p.width_cm ? `R${p.width_cm}` : ""].filter(Boolean).join(" • ");
        return `
          <article class="product-card" data-product-id="${p.id}">
            <div class="product-thumb-wrap">
              <img class="product-thumb" src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.code)}" loading="lazy" />
              <span class="product-badge ${p.status}">${statusLabel[p.status] || p.status}</span>
            </div>
            <div class="product-info">
              <div class="product-top-row">
                <span class="product-code">${escapeHtml(p.code)}</span>
                <span class="product-price">${Store.formatShortVnd(p.sell_price)}</span>
              </div>
              <div class="product-dims">${escapeHtml(dims || p.note || "Chưa ghi số đo")}</div>
              <div class="product-meta">
                <span>Vốn ${Store.formatShortVnd(p.cost_price)}</span>
                <span>${days === 0 ? "Hôm nay" : `${days} ngày`}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    inventoryGrid.querySelectorAll(".product-card").forEach((card) => {
      card.addEventListener("click", () => openProductDetail(card.dataset.productId));
    });
  }

  invSearchInput.addEventListener("input", () => {
    state.invSearch = invSearchInput.value;
    renderInventory();
  });

  invBatchFilter.addEventListener("change", () => {
    state.invBatchId = invBatchFilter.value;
    renderInventory();
  });

  invStatusPills.querySelectorAll(".pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      invStatusPills.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.invStatus = pill.dataset.status;
      renderInventory();
    });
  });

  // ==================== PRODUCT DETAIL & QUICK SELL ====================
  function openProductDetail(productId) {
    const p = state.products.find((x) => x.id === productId);
    if (!p) return;

    pmTitle.textContent = `${p.code} — ${Store.formatVnd(p.sell_price)}`;
    const days = daysBetween(p.created_at);
    const isSold = p.status === "sold";
    const isReserved = p.status === "reserved";

    pmBody.innerHTML = `
      ${p.image_url ? `<img class="pm-photo" src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.code)}" />` : ""}
      <div class="pm-grid">
        <div class="pm-cell"><span>Số đo</span><strong>Dài ${escapeHtml(p.length_cm || "-")} • Rộng ${escapeHtml(p.width_cm || "-")}</strong></div>
        <div class="pm-cell"><span>Kiện hàng</span><strong>${escapeHtml(getBatchName(p.batch_id))}</strong></div>
        <div class="pm-cell"><span>Giá vốn</span><strong>${Store.formatVnd(p.cost_price)}</strong></div>
        <div class="pm-cell"><span>Thời gian tồn</span><strong>${days === 0 ? "Nhập hôm nay" : `${days} ngày`}</strong></div>
      </div>
      ${p.note ? `<p class="modal-subtitle">Ghi chú: ${escapeHtml(p.note)}</p>` : ""}
      <div class="pm-actions">
        ${!isSold ? `<button type="button" class="btn btn-primary btn-lg btn-block" id="pmSellBtn">✅ Chốt bán áo này</button>` : ""}
        <div class="pm-actions-row">
          ${!isSold ? `<button type="button" class="btn btn-secondary" id="pmToggleReserveBtn">${isReserved ? "↩️ Mở bán lại" : "📌 Giữ đơn"}</button>` : `<button type="button" class="btn btn-secondary" id="pmReopenBtn">↩️ Đưa về kho</button>`}
          ${p.image_url ? `<a class="btn btn-secondary" href="${escapeHtml(p.image_url)}" target="_blank" download="${escapeHtml(p.code)}.jpg">⬇ Mở / Tải ảnh</a>` : ""}
        </div>
        <button type="button" class="btn btn-danger btn-block" id="pmDeleteBtn">🗑️ Xóa áo khỏi kho</button>
      </div>
    `;

    const pmSellBtn = document.getElementById("pmSellBtn");
    if (pmSellBtn) {
      pmSellBtn.addEventListener("click", () => {
        closeModal("productModal");
        openSellModal(p);
      });
    }

    const pmToggleReserveBtn = document.getElementById("pmToggleReserveBtn");
    if (pmToggleReserveBtn) {
      pmToggleReserveBtn.addEventListener("click", async () => {
        const nextStatus = isReserved ? "available" : "reserved";
        try {
          const updated = await Store.updateProduct(p.id, { status: nextStatus });
          Object.assign(p, updated);
          closeModal("productModal");
          renderAllShopViews();
          toast(nextStatus === "reserved" ? "Đã chuyển sang Giữ đơn." : "Đã mở bán lại.");
        } catch (err) {
          toast("Lỗi cập nhật: " + err.message);
        }
      });
    }

    const pmReopenBtn = document.getElementById("pmReopenBtn");
    if (pmReopenBtn) {
      pmReopenBtn.addEventListener("click", async () => {
        try {
          const updated = await Store.updateProduct(p.id, { status: "available", sold_at: null });
          Object.assign(p, updated);
          closeModal("productModal");
          renderAllShopViews();
          toast("Đã đưa áo về lại trạng thái Đang bán.");
        } catch (err) {
          toast("Lỗi: " + err.message);
        }
      });
    }

    const pmDeleteBtn = document.getElementById("pmDeleteBtn");
    pmDeleteBtn.addEventListener("click", async () => {
      if (!confirm(`Xóa vĩnh viễn ${p.code} khỏi kho?`)) return;
      try {
        await Store.deleteProduct(p);
        state.products = state.products.filter((x) => x.id !== p.id);
        closeModal("productModal");
        renderAllShopViews();
        toast(`Đã xóa ${p.code}.`);
      } catch (err) {
        toast("Lỗi xóa: " + err.message);
      }
    });

    openModal("productModal");
  }

  function openSellModal(p) {
    sellProductId.value = p.id;
    sellProductSummary.textContent = `${p.code} • Giá niêm yết: ${Store.formatVnd(p.sell_price)} • Giá vốn: ${Store.formatVnd(p.cost_price)}`;
    sellPriceInput.value = Store.formatShortVnd(p.sell_price);
    sellCustomerName.value = "";
    sellCustomerContact.value = "";
    sellNote.value = "";
    openModal("sellModal");
  }

  sellForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const p = state.products.find((x) => x.id === sellProductId.value);
    if (!p) return;
    try {
      const order = await Store.quickSellProduct(p, {
        sold_price: sellPriceInput.value,
        channel: sellChannelSelect.value,
        customer_name: sellCustomerName.value.trim(),
        customer_contact: sellCustomerContact.value.trim(),
        note: sellNote.value.trim(),
      });
      p.status = "sold";
      p.sold_at = new Date().toISOString();
      state.orders.unshift(order);
      closeModal("sellModal");
      renderAllShopViews();
      toast(`🎉 Đã chốt bán ${p.code} — ${Store.formatVnd(order.sold_price)}!`);
    } catch (err) {
      toast("Lỗi chốt đơn: " + err.message);
    }
  });

  // ==================== RENDER BATCHES (KIỆN HÀNG) ====================
  function renderBatches() {
    if (!Store.getUser()) return;
    if (!state.batches.length) {
      batchList.innerHTML = "";
      batchEmpty.classList.remove("hidden");
      return;
    }
    batchEmpty.classList.add("hidden");

    batchList.innerHTML = state.batches
      .map((b) => {
        const items = state.products.filter((p) => p.batch_id === b.id);
        const soldItems = items.filter((p) => p.status === "sold");
        const soldIds = new Set(soldItems.map((p) => p.id));
        const batchRevenue = state.orders
          .filter((o) => o.status === "completed" && soldIds.has(o.product_id))
          .reduce((s, o) => s + (o.sold_price || 0), 0);

        const totalCost = b.total_cost || 0;
        const avgCost = Math.round(totalCost / Math.max(1, b.estimated_qty || 1));
        const net = batchRevenue - totalCost;
        const pct = totalCost > 0 ? Math.min(100, Math.round((batchRevenue / totalCost) * 100)) : 0;

        return `
          <div class="batch-card">
            <div class="batch-head">
              <div>
                <div class="batch-name">${escapeHtml(b.name)}</div>
                <div class="batch-sub">${escapeHtml(b.supplier || "Chưa ghi nguồn")} • Nhập ${formatDateVi(b.import_date)}</div>
              </div>
              <button type="button" class="btn btn-ghost btn-xs delete-batch-btn" data-id="${b.id}" title="Xóa kiện">🗑️</button>
            </div>
            <div class="batch-stats">
              <div class="batch-stat"><span>Vốn kiện</span><strong>${Store.formatShortVnd(totalCost)}</strong></div>
              <div class="batch-stat"><span>Vốn TB / cái</span><strong>${Store.formatShortVnd(avgCost)}</strong></div>
              <div class="batch-stat"><span>Đã bán / Đã nhập</span><strong>${soldItems.length} / ${items.length}</strong></div>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${net >= 0 ? "profit" : ""}" style="width:${pct}%"></div>
            </div>
            <div class="batch-foot">
              <span>Đã thu: <strong>${Store.formatShortVnd(batchRevenue)}</strong> (${pct}%)</span>
              <span class="${net >= 0 ? "profit-pos" : "profit-neg"}">
                ${net >= 0 ? `Lãi +${Store.formatShortVnd(net)}` : `Thiếu ${Store.formatShortVnd(Math.abs(net))} hoàn vốn`}
              </span>
            </div>
          </div>
        `;
      })
      .join("");

    batchList.querySelectorAll(".delete-batch-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Xóa kiện hàng này? (Các áo đã nhập vẫn giữ lại trong kho)")) return;
        try {
          await Store.deleteBatch(btn.dataset.id);
          state.batches = state.batches.filter((x) => x.id !== btn.dataset.id);
          populateBatchSelects();
          renderAllShopViews();
          toast("Đã xóa kiện hàng.");
        } catch (err) {
          toast("Lỗi xóa kiện: " + err.message);
        }
      });
    });
  }

  function updateBatchAvgHint() {
    const total = Store.parsePrice(batchTotalCostInput.value);
    const qty = Math.max(1, parseInt(batchQtyInput.value, 10) || 1);
    const avg = Math.round(total / qty);
    batchAvgCostHint.innerHTML = `Giá vốn bình quân dự kiến: <strong>${Store.formatVnd(avg)} / cái</strong>`;
  }

  batchTotalCostInput.addEventListener("input", updateBatchAvgHint);
  batchQtyInput.addEventListener("input", updateBatchAvgHint);

  openNewBatchBtn.addEventListener("click", () => {
    if (!Store.getUser()) return openAuthModal();
    batchForm.reset();
    batchDateInput.value = new Date().toISOString().slice(0, 10);
    batchQtyInput.value = 50;
    updateBatchAvgHint();
    openModal("batchModal");
  });

  batchForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const created = await Store.createBatch({
        name: batchNameInput.value.trim(),
        supplier: batchSupplierInput.value.trim(),
        import_date: batchDateInput.value,
        total_cost: batchTotalCostInput.value,
        estimated_qty: batchQtyInput.value,
        note: batchNoteInput.value.trim(),
      });
      state.batches.unshift(created);
      populateBatchSelects();
      renderAllShopViews();
      closeModal("batchModal");
      toast(`Đã thêm kiện "${created.name}"!`);
    } catch (err) {
      toast("Lỗi tạo kiện: " + err.message);
    }
  });

  // ==================== RENDER REVENUE & EXPENSES ====================
  function isInPeriod(isoDate, period) {
    if (period === "all") return true;
    const d = new Date(isoDate);
    const now = new Date();
    if (period === "today") {
      return d.toDateString() === now.toDateString();
    }
    if (period === "week") {
      return now.getTime() - d.getTime() <= 7 * 86400000;
    }
    if (period === "month") {
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }
    return true;
  }

  function renderRevenue() {
    if (!Store.getUser()) return;

    const periodOrders = state.orders.filter(
      (o) => o.status === "completed" && isInPeriod(o.created_at, state.revPeriod)
    );
    const periodExpenses = state.expenses.filter((ex) =>
      isInPeriod(ex.expense_date || ex.created_at, state.revPeriod)
    );

    const revenue = periodOrders.reduce((s, o) => s + (o.sold_price || 0), 0);
    const cogs = periodOrders.reduce((s, o) => s + (o.cost_price || 0), 0);
    const expenses = periodExpenses.reduce((s, ex) => s + (ex.amount || 0), 0);
    const profit = revenue - cogs - expenses;
    const margin = revenue > 0 ? Math.round((profit / revenue) * 100) : 0;

    const stockValue = state.products
      .filter((p) => p.status === "available")
      .reduce((s, p) => s + (p.cost_price || 0), 0);

    kpiRevenue.textContent = Store.formatVnd(revenue);
    kpiOrderCount.textContent = `${periodOrders.length} đơn hoàn thành`;
    kpiCogs.textContent = Store.formatVnd(cogs);
    kpiStockValue.textContent = `Vốn tồn kho: ${Store.formatShortVnd(stockValue)}`;
    kpiExpenses.textContent = Store.formatVnd(expenses);
    kpiProfit.textContent = Store.formatVnd(profit);
    kpiMargin.textContent = `Biên lãi ròng: ${margin}%`;

    // Recent Orders
    const shownOrders = state.orders.slice(0, 30);
    if (!shownOrders.length) {
      ordersList.innerHTML = `<div class="list-empty">Chưa có đơn hàng nào. Vào <strong>Kho hàng</strong> → chọn áo → bấm <strong>Chốt bán</strong>.</div>`;
    } else {
      ordersList.innerHTML = shownOrders
        .map((o) => {
          const isReturned = o.status === "returned";
          const isPending = o.status === "pending";
          const itemProfit = (o.sold_price || 0) - (o.cost_price || 0);
          return `
            <div class="record-item" style="${isPending ? "border-color:#f59e0b;background:#fffbeb;" : ""}">
              <div class="record-main">
                <div class="record-title">
                  ${isPending ? "🆕 " : ""}${escapeHtml(o.product_code || "SP")} • ${escapeHtml(o.customer_name || "Khách lẻ")}
                </div>
                <div class="record-meta">
                  ${escapeHtml(o.channel)}${o.customer_contact ? ` • ${escapeHtml(o.customer_contact)}` : ""} • ${formatDateVi(o.created_at)}${o.note ? ` • ${escapeHtml(o.note)}` : ""}
                </div>
              </div>
              <div class="record-right">
                <strong style="color:${isReturned ? "#9ca3af" : "#111827"};${isReturned ? "text-decoration:line-through" : ""}">${Store.formatVnd(o.sold_price)}</strong>
                ${
                  isReturned
                    ? `<span class="record-meta">Đã hủy / hoàn</span>`
                    : isPending
                    ? `<span class="record-meta" style="color:#d97706;font-weight:700">Chờ xác nhận</span>
                       <div style="display:flex;gap:4px;">
                         <button type="button" class="btn btn-primary btn-xs confirm-order-btn" data-id="${o.id}">✅ Xác nhận bán</button>
                         <button type="button" class="btn btn-secondary btn-xs return-order-btn" data-id="${o.id}">↩️ Hủy</button>
                       </div>`
                    : `<span class="record-meta" style="color:#059669">Lãi +${Store.formatShortVnd(itemProfit)}</span>
                       <button type="button" class="btn btn-secondary btn-xs return-order-btn" data-id="${o.id}">↩️ Hoàn hàng</button>`
                }
              </div>
            </div>
          `;
        })
        .join("");

      ordersList.querySelectorAll(".confirm-order-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const order = state.orders.find((x) => x.id === btn.dataset.id);
          if (!order) return;
          try {
            await Store.confirmOrder(order);
            order.status = "completed";
            const prod = state.products.find((x) => x.id === order.product_id);
            if (prod) {
              prod.status = "sold";
              prod.sold_at = new Date().toISOString();
            }
            renderAllShopViews();
            toast(`✅ Đã xác nhận đơn ${order.product_code} — đã cộng vào Doanh thu!`);
          } catch (err) {
            toast("Lỗi xác nhận đơn: " + err.message);
          }
        });
      });

      ordersList.querySelectorAll(".return-order-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const order = state.orders.find((x) => x.id === btn.dataset.id);
          if (!order || !confirm(`Xác nhận hoàn hàng ${order.product_code}? Áo sẽ tự quay lại Kho Đang bán.`)) return;
          try {
            await Store.returnOrder(order);
            order.status = "returned";
            const prod = state.products.find((x) => x.id === order.product_id);
            if (prod) {
              prod.status = "available";
              prod.sold_at = null;
            }
            renderAllShopViews();
            toast(`Đã hoàn hàng ${order.product_code} về lại kho.`);
          } catch (err) {
            toast("Lỗi hoàn hàng: " + err.message);
          }
        });
      });
    }

    // Expenses
    if (!state.expenses.length) {
      expensesList.innerHTML = `<div class="list-empty">Chưa ghi khoản chi phí nào.</div>`;
    } else {
      expensesList.innerHTML = state.expenses
        .slice(0, 20)
        .map(
          (ex) => `
          <div class="record-item">
            <div class="record-main">
              <div class="record-title">${escapeHtml(ex.title)}</div>
              <div class="record-meta">${formatDateVi(ex.expense_date || ex.created_at)}</div>
            </div>
            <div class="record-right">
              <strong style="color:#b91c1c">-${Store.formatVnd(ex.amount)}</strong>
              <button type="button" class="btn btn-ghost btn-xs del-expense-btn" data-id="${ex.id}">Xóa</button>
            </div>
          </div>
        `
        )
        .join("");

      expensesList.querySelectorAll(".del-expense-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await Store.deleteExpense(btn.dataset.id);
            state.expenses = state.expenses.filter((x) => x.id !== btn.dataset.id);
            renderRevenue();
            toast("Đã xóa chi phí.");
          } catch (err) {
            toast("Lỗi xóa chi phí: " + err.message);
          }
        });
      });
    }
  }

  revPeriodPills.querySelectorAll(".pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      revPeriodPills.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.revPeriod = pill.dataset.period;
      renderRevenue();
    });
  });

  openExpenseBtn.addEventListener("click", () => {
    if (!Store.getUser()) return openAuthModal();
    expenseForm.reset();
    expenseDateInput.value = new Date().toISOString().slice(0, 10);
    openModal("expenseModal");
  });

  expenseForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const created = await Store.createExpense({
        title: expenseTitleInput.value.trim(),
        amount: expenseAmountInput.value,
        expense_date: expenseDateInput.value,
      });
      state.expenses.unshift(created);
      closeModal("expenseModal");
      renderRevenue();
      toast("Đã ghi nhận chi phí.");
    } catch (err) {
      toast("Lỗi lưu chi phí: " + err.message);
    }
  });

  function renderAllShopViews() {
    renderInventory();
    renderBatches();
    renderRevenue();
  }

  // ==================== INIT ====================
  async function boot() {
    if (Store.isConfigured()) {
      try {
        await Store.getSession();
      } catch (err) {
        console.warn("Session init warning:", err);
      }
    }
    updateAuthUI();
    if (Store.getUser()) {
      await refreshAllData();
    }
  }

  boot();
})();
