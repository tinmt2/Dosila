// Dosila Public Storefront — Khách xem áo & đặt hàng không cần đăng nhập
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

  function openZaloForItem(item) {
    const msg = `Shop ơi mình muốn hỏi/chốt áo mã ${item.code} (Dài ${item.length_cm || "-"} / Rộng ${item.width_cm || "-"} • ${formatShort(item.sell_price)})`;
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

    catalogCount.textContent = `Hiện có ${list.length} áo đang bán`;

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
    itemModalTitle.textContent = `Áo ${item.code}`;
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
        <button type="button" class="btn-full btn-buy" id="openOrderFormBtn">🛒 Đặt mua chiếc này ngay</button>
        <button type="button" class="btn-full btn-zalo-full" id="contactZaloItemBtn">💬 Nhắn Zalo hỏi / chốt áo</button>
      </div>
    `;

    document.getElementById("openOrderFormBtn").addEventListener("click", () => renderOrderForm(item));
    document.getElementById("contactZaloItemBtn").addEventListener("click", () => openZaloForItem(item));

    itemModal.classList.remove("hidden");
  }

  function buildVietQrUrl(amount, transferContent) {
    const bank = cfg.BANK || {};
    if (!bank.CODE || !bank.ACCOUNT_NO) return "";
    const params = new URLSearchParams({
      amount: String(Math.max(0, Math.round(Number(amount) || 0))),
      addInfo: transferContent,
      accountName: bank.ACCOUNT_NAME || "",
    });
    return `https://img.vietqr.io/image/${encodeURIComponent(bank.CODE)}-${encodeURIComponent(bank.ACCOUNT_NO)}-compact2.png?${params.toString()}`;
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(`Đã sao chép ${label}: ${text}`),
        () => showToast(`${label}: ${text}`)
      );
    } else {
      showToast(`${label}: ${text}`);
    }
  }

  function renderOrderForm(item) {
    itemModalTitle.textContent = `Đặt mua ${item.code} — ${formatShort(item.sell_price)}`;
    itemModalBody.innerHTML = `
      <form class="order-form" id="publicOrderForm">
        <div class="ofield">
          <label>Hình thức thanh toán</label>
          <div class="pay-methods" id="payMethods">
            <label class="pay-opt selected">
              <input type="radio" name="payMethod" value="vietqr" checked />
              <strong>🏦 Chuyển khoản QR</strong>
              <span>Quét mã VietQR nhanh</span>
            </label>
            <label class="pay-opt">
              <input type="radio" name="payMethod" value="cod" />
              <strong>🚚 Thanh toán COD</strong>
              <span>Trả tiền khi nhận hàng</span>
            </label>
          </div>
        </div>
        <div class="ofield">
          <label for="ordName">Họ tên của bạn *</label>
          <input type="text" id="ordName" required placeholder="VD: Nguyễn Minh Anh" />
        </div>
        <div class="ofield">
          <label for="ordPhone">Số điện thoại / Zalo liên hệ *</label>
          <input type="tel" id="ordPhone" required placeholder="VD: 0912345678" />
        </div>
        <div class="ofield">
          <label for="ordAddress">Địa chỉ nhận hàng *</label>
          <input type="text" id="ordAddress" required placeholder="Số nhà, đường, phường/xã, tỉnh/TP" />
        </div>
        <div class="ofield">
          <label for="ordNote">Ghi chú (tùy chọn)</label>
          <input type="text" id="ordNote" placeholder="VD: Giao giờ hành chính..." />
        </div>
        <button type="submit" class="btn-full btn-buy" id="submitOrderBtn">✅ Xác nhận đặt áo (${formatVnd(item.sell_price)})</button>
        <button type="button" class="btn-full btn-outline" id="backToDetailBtn">← Quay lại xem ảnh</button>
      </form>
    `;

    const payOpts = itemModalBody.querySelectorAll(".pay-opt");
    payOpts.forEach((opt) => {
      opt.addEventListener("click", () => {
        payOpts.forEach((o) => o.classList.remove("selected"));
        opt.classList.add("selected");
      });
    });

    document.getElementById("backToDetailBtn").addEventListener("click", () => openItemDetail(item));
    document.getElementById("publicOrderForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById("submitOrderBtn");
      const payMethod = itemModalBody.querySelector('input[name="payMethod"]:checked')?.value || "vietqr";
      const payTag = payMethod === "vietqr" ? "[CK VietQR]" : "[COD]";
      const userNote = document.getElementById("ordNote").value.trim();
      const combinedNote = [payTag, userNote].filter(Boolean).join(" ");

      submitBtn.disabled = true;
      submitBtn.textContent = "⏳ Đang gửi đơn hàng...";

      try {
        const { error } = await sb.rpc("place_public_order", {
          p_product_id: item.id,
          p_customer_name: document.getElementById("ordName").value.trim(),
          p_customer_contact: document.getElementById("ordPhone").value.trim(),
          p_address: document.getElementById("ordAddress").value.trim(),
          p_note: combinedNote,
        });
        if (error) throw error;

        // Remove item immediately from local available catalog
        allItems = allItems.filter((x) => x.id !== item.id);
        renderCatalog();

        const transferCode = `DOSILA ${item.code.replace(/[^a-zA-Z0-9]/g, "")}`;
        const qrUrl = buildVietQrUrl(item.sell_price, transferCode);
        const bank = cfg.BANK || {};

        itemModalTitle.textContent =
          payMethod === "vietqr" ? "Quét mã chuyển khoản VietQR" : "Đặt hàng thành công!";

        itemModalBody.innerHTML = `
          <div class="order-success">
            <div class="success-icon">${payMethod === "vietqr" ? "🏦" : "🎉"}</div>
            <h4>Đã giữ áo ${escapeHtml(item.code)} cho bạn!</h4>
            ${
              payMethod === "vietqr" && qrUrl
                ? `
              <p>Quét mã QR bên dưới bằng app ngân hàng (đã điền sẵn số tiền &amp; nội dung), sau đó gửi bill qua Zalo cho shop nhé!</p>
              <div class="vietqr-box">
                <img class="vietqr-img" src="${escapeHtml(qrUrl)}" alt="Mã VietQR thanh toán" />
                <div class="bank-info-list">
                  <div class="bank-row">
                    <span>Ngân hàng</span>
                    <strong>${escapeHtml(bank.NAME || bank.CODE)}</strong>
                  </div>
                  <div class="bank-row">
                    <span>Chủ TK</span>
                    <strong>${escapeHtml(bank.ACCOUNT_NAME)}</strong>
                  </div>
                  <div class="bank-row">
                    <span>Số TK</span>
                    <div>
                      <strong>${escapeHtml(bank.ACCOUNT_NO)}</strong>
                      <button type="button" class="copy-mini" id="copyStkBtn">Copy</button>
                    </div>
                  </div>
                  <div class="bank-row">
                    <span>Số tiền</span>
                    <strong style="color:#ef4444">${formatVnd(item.sell_price)}</strong>
                  </div>
                  <div class="bank-row">
                    <span>Nội dung CK</span>
                    <div>
                      <strong>${escapeHtml(transferCode)}</strong>
                      <button type="button" class="copy-mini" id="copyContentBtn">Copy</button>
                    </div>
                  </div>
                </div>
              </div>
              `
                : `<p>Shop đã nhận được đơn COD (${formatVnd(item.sell_price)}) và sẽ liên hệ xác nhận qua SĐT/Zalo của bạn sớm nhất.</p>`
            }
            <div class="cta-stack">
              ${
                zaloPhone
                  ? `<a class="btn-full btn-zalo-full" href="https://zalo.me/${zaloPhone}" target="_blank" rel="noopener">💬 ${payMethod === "vietqr" ? "Gửi bill / Nhắn Zalo shop" : "Nhắn Zalo shop xác nhận nhanh"}</a>`
                  : ""
              }
              <button type="button" class="btn-full btn-outline" id="doneOrderBtn">Tiếp tục xem áo khác</button>
            </div>
          </div>
        `;

        const copyStkBtn = document.getElementById("copyStkBtn");
        if (copyStkBtn) {
          copyStkBtn.addEventListener("click", () => copyText(bank.ACCOUNT_NO, "Số TK"));
        }
        const copyContentBtn = document.getElementById("copyContentBtn");
        if (copyContentBtn) {
          copyContentBtn.addEventListener("click", () => copyText(transferCode, "Nội dung CK"));
        }
        document.getElementById("doneOrderBtn").addEventListener("click", () => {
          itemModal.classList.add("hidden");
        });
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = `✅ Xác nhận đặt áo (${formatVnd(item.sell_price)})`;
        showToast(err.message || "Không thể đặt hàng lúc này, vui lòng nhắn Zalo shop!");
      }
    });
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
