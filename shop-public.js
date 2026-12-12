// Dosila Public Catalog — Trưng bày áo đang có sẵn & liên hệ Zalo (không đặt hàng trên web)
(() => {
  const cfg = window.DOSILA_CONFIG || {};
  const shopNameEl = document.getElementById("shopName");
  const shopTaglineEl = document.getElementById("shopTagline");
  const headerZaloBtn = document.getElementById("headerZaloBtn");

  const shopSearch = document.getElementById("shopSearch");
  const shopSort = document.getElementById("shopSort");
  const pricePills = document.getElementById("pricePills");
  const catalogCount = document.getElementById("catalogCount");
  const catalogGrid = document.getElementById("catalogGrid");
  const catalogEmpty = document.getElementById("catalogEmpty");
  const emptyTitle = document.getElementById("emptyTitle");
  const emptyDesc = document.getElementById("emptyDesc");

  const itemModal = document.getElementById("itemModal");
  const itemModalTitle = document.getElementById("itemModalTitle");
  const itemModalBody = document.getElementById("itemModalBody");
  const closeItemModal = document.getElementById("closeItemModal");
  const shopToast = document.getElementById("shopToast");

  if (cfg.SHOP_NAME) {
    shopNameEl.textContent = cfg.SHOP_NAME;
    document.title = cfg.SHOP_NAME;
  }
  if (cfg.SHOP_TAGLINE) {
    shopTaglineEl.textContent = cfg.SHOP_TAGLINE;
  }

  const zaloPhone = (cfg.ZALO_PHONE || "").replace(/[^0-9]/g, "");
  if (zaloPhone) {
    headerZaloBtn.href = `https://zalo.me/${zaloPhone}`;
    headerZaloBtn.classList.remove("hidden");
  }

  const sb =
    cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase
      ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
      : null;

  let allItems = [];
  let priceFilter = "all";
  let searchQuery = "";
  let sortMode = "newest";

  function showToast(msg) {
    shopToast.textContent = msg;
    shopToast.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => shopToast.classList.add("hidden"), 2800);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatVnd(n) {
    return (Number(n) || 0).toLocaleString("vi-VN") + "đ";
  }

  function formatShort(n) {
    const v = Number(n) || 0;
    if (v >= 1000 && v % 1000 === 0) return v / 1000 + "k";
    return formatVnd(v);
  }

  function buildItemMessage(item) {
    return `Shop ơi mình muốn hỏi áo mã ${item.code} (Dài ${item.length_cm || "-"}cm / Rộng ${item.width_cm || "-"}cm • ${formatShort(item.sell_price)})`;
  }

  function openZaloForItem(item) {
    const msg = buildItemMessage(item);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(msg).catch(() => {});
    }
    if (zaloPhone) {
      showToast("Đã copy mã áo! Đang mở Zalo shop...");
      window.open(`https://zalo.me/${zaloPhone}`, "_blank", "noopener");
    } else {
      showToast(`Đã copy: "${msg}". Bạn có thể dán gửi shop qua Zalo!`);
    }
  }

  function copyItemCode(item) {
    const msg = buildItemMessage(item);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(msg).then(
        () => showToast(`Đã sao chép thông tin áo ${item.code}!`),
        () => showToast(`Mã áo: ${item.code}`)
      );
    } else {
      showToast(`Mã áo: ${item.code}`);
    }
  }

  function renderCatalog() {
    const q = searchQuery.toLowerCase().trim();
    let list = allItems.filter((item) => {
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

    if (sortMode === "price-asc") {
      list = [...list].sort((a, b) => (a.sell_price || 0) - (b.sell_price || 0));
    } else if (sortMode === "price-desc") {
      list = [...list].sort((a, b) => (b.sell_price || 0) - (a.sell_price || 0));
    }

    catalogCount.textContent = `Hiện có ${list.length} mẫu đang có sẵn`;

    if (!list.length) {
      catalogGrid.innerHTML = "";
      catalogEmpty.classList.remove("hidden");
      return;
    }

    catalogEmpty.classList.add("hidden");
    catalogGrid.innerHTML = list
      .map((item) => {
        const dims = [
          item.length_cm ? `Dài ${item.length_cm}cm` : "",
          item.width_cm ? `Rộng ${item.width_cm}cm` : "",
        ]
          .filter(Boolean)
          .join(" • ");
        return `
          <article class="item-card" data-id="${item.id}">
            <div class="item-thumb-wrap">
              <img class="item-thumb" src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.code)}" loading="lazy" />
              <span class="item-code-badge">${escapeHtml(item.code)}</span>
            </div>
            <div class="item-body">
              <div class="item-price">${formatVnd(item.sell_price)}</div>
              <div class="item-dims">${escapeHtml(dims || "Xem chi tiết số đo")}</div>
              ${item.note ? `<div class="item-note">${escapeHtml(item.note)}</div>` : ""}
            </div>
          </article>
        `;
      })
      .join("");

    catalogGrid.querySelectorAll(".item-card").forEach((card) => {
      card.addEventListener("click", () => {
        const found = allItems.find((x) => x.id === card.dataset.id);
        if (found) openItemDetail(found);
      });
    });
  }

  function openItemDetail(item) {
    itemModalTitle.textContent = `Mẫu ${item.code}`;
    itemModalBody.innerHTML = `
      ${item.image_url ? `<img class="detail-photo" src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.code)}" />` : ""}
      <div class="detail-price-row">
        <span class="detail-price">${formatVnd(item.sell_price)}</span>
        <span class="detail-stock">● Còn 1 chiếc duy nhất</span>
      </div>
      <div class="detail-specs">
        <div class="spec-box"><span>Chiều dài</span><strong>${escapeHtml(item.length_cm ? item.length_cm + " cm" : "Đang cập nhật")}</strong></div>
        <div class="spec-box"><span>Chiều rộng</span><strong>${escapeHtml(item.width_cm ? item.width_cm + " cm" : "Đang cập nhật")}</strong></div>
      </div>
      ${item.note ? `<p class="detail-note">📝 ${escapeHtml(item.note)}</p>` : ""}
      <div class="cta-stack">
        <button type="button" class="btn-full btn-zalo-full" id="contactZaloItemBtn">💬 Liên hệ Zalo hỏi mẫu này</button>
        <button type="button" class="btn-full btn-outline" id="copyItemInfoBtn">📋 Sao chép mã áo (${escapeHtml(item.code)})</button>
      </div>
    `;

    document.getElementById("contactZaloItemBtn").addEventListener("click", () => openZaloForItem(item));
    document.getElementById("copyItemInfoBtn").addEventListener("click", () => copyItemCode(item));

    itemModal.classList.remove("hidden");
  }

  closeItemModal.addEventListener("click", () => itemModal.classList.add("hidden"));
  itemModal.addEventListener("click", (e) => {
    if (e.target === itemModal) itemModal.classList.add("hidden");
  });

  shopSearch.addEventListener("input", () => {
    searchQuery = shopSearch.value;
    renderCatalog();
  });

  shopSort.addEventListener("change", () => {
    sortMode = shopSort.value;
    renderCatalog();
  });

  pricePills.querySelectorAll(".fpill").forEach((pill) => {
    pill.addEventListener("click", () => {
      pricePills.querySelectorAll(".fpill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      priceFilter = pill.dataset.price;
      renderCatalog();
    });
  });

  async function loadCatalog() {
    if (!sb) {
      catalogCount.textContent = "Chưa cấu hình kết nối dữ liệu.";
      return;
    }
    try {
      const { data, error } = await sb.rpc("get_public_catalog");
      if (error) throw error;
      allItems = data || [];
      renderCatalog();
    } catch (err) {
      console.error("Catalog load error:", err);
      catalogCount.textContent = "Không tải được danh sách áo";
      emptyTitle.textContent = "Chưa kích hoạt chế độ xem công khai";
      emptyDesc.textContent = "Chủ shop cần chạy file supabase_public_shop.sql trong Supabase SQL Editor.";
      catalogEmpty.classList.remove("hidden");
    }
  }

  loadCatalog();
})();
