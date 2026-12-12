// Dosila TikTok Live UI — Đọc bình luận realtime & kiểm soát khách đã cọc theo từng user
window.DosilaLive = (() => {
  const Store = window.DosilaStore;
  const LS_DEPOSITS_FALLBACK = "dosila_live_deposits_local";
  const LS_ACCOUNTS_FALLBACK = "dosila_live_accounts_local";
  const MAX_COMMENTS = 300;

  // DOM elements
  const statusBadge = document.getElementById("liveStatusBadge");
  const demoBtn = document.getElementById("liveDemoBtn");
  const authPrompt = document.getElementById("liveAuthPrompt");
  const liveContent = document.getElementById("liveContent");

  const usernameInput = document.getElementById("liveUsernameInput");
  const connectBtn = document.getElementById("liveConnectBtn");
  const disconnectBtn = document.getElementById("liveDisconnectBtn");
  const saveAccountBtn = document.getElementById("liveSaveAccountBtn");
  const savedAccountsWrap = document.getElementById("liveSavedAccounts");

  const serverDetails = document.getElementById("liveServerDetails");
  const serverUrlInput = document.getElementById("liveServerUrlInput");
  const saveServerBtn = document.getElementById("liveSaveServerBtn");

  const filterPills = document.getElementById("liveFilterPills");
  const countAllEl = document.getElementById("liveCountAll");
  const countUnpaidEl = document.getElementById("liveCountUnpaid");
  const countPaidEl = document.getElementById("liveCountPaid");
  const countCustomersEl = document.getElementById("liveCountCustomers");
  const searchInput = document.getElementById("liveSearchInput");
  const clearCommentsBtn = document.getElementById("liveClearCommentsBtn");

  const commentFeed = document.getElementById("liveCommentFeed");
  const customersList = document.getElementById("liveCustomersList");

  // Note Modal
  const noteModal = document.getElementById("liveNoteModal");
  const noteForm = document.getElementById("liveNoteForm");
  const noteUserTitle = document.getElementById("liveNoteUserTitle");
  const noteUniqueIdInput = document.getElementById("liveNoteUniqueId");
  const noteNicknameInput = document.getElementById("liveNoteNickname");
  const noteIsDepositedInput = document.getElementById("liveNoteIsDeposited");
  const noteAmountInput = document.getElementById("liveNoteAmountInput");
  const noteTextInput = document.getElementById("liveNoteTextInput");

  if (!commentFeed) return {};

  let socket = null;
  let keepAliveTimer = null;
  let demoTimer = null;
  let supabaseReady = false;

  const state = {
    connectedUsername: "",
    status: "offline", // offline | connecting | connected | error | demo
    viewerCount: 0,
    filter: "all", // all | unpaid | paid | customers
    search: "",
    accounts: [], // [{ id, username, label }]
    deposits: new Map(), // unique_id -> { unique_id, nickname, is_deposited, deposit_amount, note, updated_at }
    comments: [], // [{ id, uniqueId, nickname, avatar, comment, timestamp }]
  };

  function toast(msg) {
    if (window.DosilaEditor && window.DosilaEditor.showToast) {
      window.DosilaEditor.showToast(msg);
    } else {
      console.log("[Live]", msg);
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normalizeUsername(raw) {
    return String(raw || "").replace(/^@/, "").trim().toLowerCase();
  }

  function formatTime(ts) {
    const d = new Date(ts || Date.now());
    return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function loadLocalFallback() {
    try {
      const rawDep = JSON.parse(localStorage.getItem(LS_DEPOSITS_FALLBACK) || "[]");
      state.deposits.clear();
      rawDep.forEach((row) => {
        if (row && row.unique_id) state.deposits.set(normalizeUsername(row.unique_id), row);
      });
    } catch (_) {}
    try {
      state.accounts = JSON.parse(localStorage.getItem(LS_ACCOUNTS_FALLBACK) || "[]");
    } catch (_) {
      state.accounts = [];
    }
  }

  function saveLocalFallback() {
    try {
      localStorage.setItem(LS_DEPOSITS_FALLBACK, JSON.stringify(Array.from(state.deposits.values())));
      localStorage.setItem(LS_ACCOUNTS_FALLBACK, JSON.stringify(state.accounts));
    } catch (_) {}
  }

  async function syncAuth() {
    const loggedIn = Boolean(Store && Store.getUser && Store.getUser());
    if (authPrompt) authPrompt.classList.toggle("hidden", loggedIn);

    if (serverUrlInput && Store && Store.getLiveServerUrl) {
      const url = Store.getLiveServerUrl();
      serverUrlInput.value = url;
      if (!url && serverDetails) serverDetails.open = true;
    }

    if (loggedIn) {
      try {
        const [accounts, deposits] = await Promise.all([
          Store.listLiveAccounts(),
          Store.listLiveDeposits(),
        ]);
        supabaseReady = true;
        state.accounts = accounts || [];
        state.deposits.clear();
        (deposits || []).forEach((row) => {
          state.deposits.set(normalizeUsername(row.unique_id), row);
        });
        saveLocalFallback();
      } catch (err) {
        supabaseReady = false;
        loadLocalFallback();
        console.warn("Chưa chạy supabase_live.sql hoặc lỗi tải dữ liệu live:", err.message);
      }
    } else {
      supabaseReady = false;
      loadLocalFallback();
    }

    renderSavedAccounts();
    renderAll();
  }

  function setStatus(status, text) {
    state.status = status;
    if (!statusBadge) return;
    statusBadge.className = `live-status-badge ${status}`;
    statusBadge.textContent = text;

    const isLive = status === "connected" || status === "connecting" || status === "demo";
    connectBtn.classList.toggle("hidden", isLive);
    disconnectBtn.classList.toggle("hidden", !isLive);
  }

  function renderSavedAccounts() {
    if (!savedAccountsWrap) return;
    if (!state.accounts.length) {
      savedAccountsWrap.innerHTML = `<span class="hint">Chưa lưu nick nào. Nhập @username rồi bấm <strong>+ Lưu nick</strong> để đổi nick 1 chạm.</span>`;
      return;
    }
    savedAccountsWrap.innerHTML = state.accounts
      .map((acc) => {
        const active = state.connectedUsername === acc.username ? "active" : "";
        return `
          <div class="live-account-chip ${active}">
            <button type="button" class="live-account-pick" data-username="${escapeHtml(acc.username)}">
              @${escapeHtml(acc.username)}
            </button>
            <button type="button" class="live-account-del" data-id="${escapeHtml(acc.id || acc.username)}" title="Xóa nick đã lưu">×</button>
          </div>
        `;
      })
      .join("");

    savedAccountsWrap.querySelectorAll(".live-account-pick").forEach((btn) => {
      btn.addEventListener("click", () => {
        usernameInput.value = btn.dataset.username;
        connectToLive(btn.dataset.username);
      });
    });

    savedAccountsWrap.querySelectorAll(".live-account-del").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.id;
        try {
          if (supabaseReady && Store.getUser()) {
            await Store.deleteLiveAccount(id);
          }
          state.accounts = state.accounts.filter((a) => String(a.id || a.username) !== String(id));
          saveLocalFallback();
          renderSavedAccounts();
          toast("Đã xóa nick khỏi danh sách nhanh.");
        } catch (err) {
          toast("Lỗi xóa nick: " + err.message);
        }
      });
    });
  }

  function getDepositInfo(uniqueId) {
    const key = normalizeUsername(uniqueId);
    return state.deposits.get(key) || {
      unique_id: key,
      nickname: key,
      is_deposited: false,
      deposit_amount: 0,
      note: "",
    };
  }

  async function saveDepositChange({ uniqueId, nickname, isDeposited, amount, note }) {
    const key = normalizeUsername(uniqueId);
    if (!key) return;
    const prev = getDepositInfo(key);
    const next = {
      unique_id: key,
      nickname: nickname || prev.nickname || key,
      is_deposited: typeof isDeposited === "boolean" ? isDeposited : prev.is_deposited,
      deposit_amount: amount !== undefined ? Store.parsePrice(amount) : (prev.deposit_amount || 0),
      note: note !== undefined ? String(note).trim() : (prev.note || ""),
      last_host_username: state.connectedUsername || prev.last_host_username || "",
      updated_at: new Date().toISOString(),
    };

    // Optimistic UI update immediately
    state.deposits.set(key, next);
    saveLocalFallback();
    renderAll();

    // Broadcast to other devices watching the same live
    if (socket && socket.connected && state.connectedUsername) {
      socket.emit("deposit-changed", {
        username: state.connectedUsername,
        deposit: next,
      });
    }

    // Persist to Supabase if logged in & table exists
    if (Store && Store.getUser && Store.getUser()) {
      try {
        const saved = await Store.upsertLiveDeposit(next);
        supabaseReady = true;
        if (saved) {
          state.deposits.set(key, saved);
          saveLocalFallback();
        }
      } catch (err) {
        console.warn("Lưu Supabase lỗi (đã lưu tạm trên máy):", err.message);
        if (!supabaseReady) {
          toast("Đã lưu trên máy. Hãy chạy file supabase_live.sql trên Supabase để đồng bộ nhiều thiết bị.");
        }
      }
    }
  }

  function updateCounters() {
    let unpaid = 0;
    let paid = 0;
    state.comments.forEach((c) => {
      if (getDepositInfo(c.uniqueId).is_deposited) paid++;
      else unpaid++;
    });

    let depositedCustomers = 0;
    state.deposits.forEach((d) => {
      if (d.is_deposited) depositedCustomers++;
    });

    if (countAllEl) countAllEl.textContent = String(state.comments.length);
    if (countUnpaidEl) countUnpaidEl.textContent = String(unpaid);
    if (countPaidEl) countPaidEl.textContent = String(paid);
    if (countCustomersEl) countCustomersEl.textContent = String(depositedCustomers);
  }

  function renderAll() {
    updateCounters();

    if (state.filter === "customers") {
      commentFeed.classList.add("hidden");
      customersList.classList.remove("hidden");
      renderCustomersList();
    } else {
      customersList.classList.add("hidden");
      commentFeed.classList.remove("hidden");
      renderCommentFeed();
    }
  }

  function renderCommentFeed() {
    const q = state.search.trim().toLowerCase();
    const filtered = state.comments.filter((c) => {
      const dep = getDepositInfo(c.uniqueId);
      if (state.filter === "paid" && !dep.is_deposited) return false;
      if (state.filter === "unpaid" && dep.is_deposited) return false;
      if (q) {
        const hay = `${c.uniqueId} ${c.nickname} ${c.comment} ${dep.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      commentFeed.innerHTML = `
        <div class="list-empty">
          ${
            state.comments.length === 0
              ? 'Nhập <strong>@username</strong> nick TikTok đang bật live rồi bấm <strong>Kết nối</strong>, hoặc bấm <strong>Chạy thử</strong> để xem trước giao diện tick cọc.'
              : "Không có bình luận nào khớp bộ lọc hiện tại."
          }
        </div>
      `;
      return;
    }

    commentFeed.innerHTML = filtered
      .map((c) => {
        const dep = getDepositInfo(c.uniqueId);
        const isPaid = Boolean(dep.is_deposited);
        const amountBadge = dep.deposit_amount > 0 ? ` · ${Store.formatShortVnd(dep.deposit_amount)}` : "";
        const noteLine = dep.note
          ? `<div class="live-user-note">Ghi chú: ${escapeHtml(dep.note)}</div>`
          : "";

        return `
          <div class="live-comment-item ${isPaid ? "is-deposited" : ""}" data-unique-id="${escapeHtml(c.uniqueId)}">
            <div class="live-comment-main">
              <div class="live-comment-head">
                <strong class="live-user-handle">@${escapeHtml(c.uniqueId)}</strong>
                ${
                  c.nickname && normalizeUsername(c.nickname) !== c.uniqueId
                    ? `<span class="live-user-nick">${escapeHtml(c.nickname)}</span>`
                    : ""
                }
                <span class="live-comment-time">${formatTime(c.timestamp)}</span>
              </div>
              <div class="live-comment-text">${escapeHtml(c.comment)}</div>
              ${noteLine}
            </div>
            <div class="live-comment-actions">
              <button
                type="button"
                class="live-deposit-toggle ${isPaid ? "checked" : ""}"
                data-action="toggle"
                data-unique-id="${escapeHtml(c.uniqueId)}"
                data-nickname="${escapeHtml(c.nickname)}"
                title="${isPaid ? "Bỏ đánh dấu đã cọc" : "Tick đánh dấu đã cọc"}"
              >
                <span class="live-check-box">${isPaid ? "✓" : ""}</span>
                <span class="live-check-label">${isPaid ? "Đã cọc" + amountBadge : "Chưa cọc"}</span>
              </button>
              <button
                type="button"
                class="btn btn-ghost btn-xs live-note-btn"
                data-action="note"
                data-unique-id="${escapeHtml(c.uniqueId)}"
                data-nickname="${escapeHtml(c.nickname)}"
              >
                Ghi chú
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderCustomersList() {
    const q = state.search.trim().toLowerCase();
    const list = Array.from(state.deposits.values())
      .filter((d) => d.is_deposited)
      .filter((d) => {
        if (!q) return true;
        return `${d.unique_id} ${d.nickname} ${d.note || ""}`.toLowerCase().includes(q);
      })
      .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));

    if (!list.length) {
      customersList.innerHTML = `<div class="list-empty">Chưa có khách nào được tick <strong>Đã cọc</strong>.</div>`;
      return;
    }

    customersList.innerHTML = list
      .map((d) => {
        const amountStr = d.deposit_amount > 0 ? Store.formatVnd(d.deposit_amount) : "Đã cọc";
        return `
          <div class="live-comment-item is-deposited">
            <div class="live-comment-main">
              <div class="live-comment-head">
                <strong class="live-user-handle">@${escapeHtml(d.unique_id)}</strong>
                ${d.nickname ? `<span class="live-user-nick">${escapeHtml(d.nickname)}</span>` : ""}
              </div>
              <div class="live-comment-text" style="font-size:13px;color:#065f46;font-weight:600;">
                ${escapeHtml(amountStr)}${d.last_host_username ? ` · Live @${escapeHtml(d.last_host_username)}` : ""}
              </div>
              ${d.note ? `<div class="live-user-note">Ghi chú: ${escapeHtml(d.note)}</div>` : ""}
            </div>
            <div class="live-comment-actions">
              <button
                type="button"
                class="live-deposit-toggle checked"
                data-action="toggle"
                data-unique-id="${escapeHtml(d.unique_id)}"
                data-nickname="${escapeHtml(d.nickname)}"
              >
                <span class="live-check-box">✓</span>
                <span class="live-check-label">Đã cọc</span>
              </button>
              <button
                type="button"
                class="btn btn-ghost btn-xs live-note-btn"
                data-action="note"
                data-unique-id="${escapeHtml(d.unique_id)}"
                data-nickname="${escapeHtml(d.nickname)}"
              >
                Sửa
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function openNoteModal(uniqueId, nickname) {
    const dep = getDepositInfo(uniqueId);
    noteUniqueIdInput.value = dep.unique_id;
    noteNicknameInput.value = nickname || dep.nickname || dep.unique_id;
    noteUserTitle.textContent = `@${dep.unique_id}`;
    noteIsDepositedInput.checked = Boolean(dep.is_deposited);
    noteAmountInput.value = dep.deposit_amount ? String(dep.deposit_amount) : "";
    noteTextInput.value = dep.note || "";
    noteModal.classList.remove("hidden");
  }

  function handleFeedClick(e) {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const uniqueId = btn.dataset.uniqueId;
    const nickname = btn.dataset.nickname || uniqueId;

    if (action === "toggle") {
      const cur = getDepositInfo(uniqueId);
      const nextPaid = !cur.is_deposited;
      saveDepositChange({ uniqueId, nickname, isDeposited: nextPaid });
      toast(nextPaid ? `Đã tick cọc cho @${uniqueId}` : `Đã bỏ tick cọc @${uniqueId}`);
    } else if (action === "note") {
      openNoteModal(uniqueId, nickname);
    }
  }

  commentFeed.addEventListener("click", handleFeedClick);
  customersList.addEventListener("click", handleFeedClick);

  noteForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    await saveDepositChange({
      uniqueId: noteUniqueIdInput.value,
      nickname: noteNicknameInput.value,
      isDeposited: noteIsDepositedInput.checked,
      amount: noteAmountInput.value,
      note: noteTextInput.value,
    });
    noteModal.classList.add("hidden");
    toast("Đã lưu thông tin cọc.");
  });

  // ==================== SOCKET.IO CONNECTION ====================
  function stopDemo() {
    if (demoTimer) {
      clearInterval(demoTimer);
      demoTimer = null;
    }
  }

  function stopKeepAlive() {
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  }

  function startKeepAlive(serverUrl) {
    stopKeepAlive();
    keepAliveTimer = setInterval(() => {
      fetch(`${serverUrl}/health`).catch(() => {});
    }, 10 * 60 * 1000);
  }

  function disconnectLive() {
    stopDemo();
    stopKeepAlive();
    if (socket) {
      if (state.connectedUsername) {
        socket.emit("leave-live", { username: state.connectedUsername });
      }
      socket.disconnect();
      socket = null;
    }
    state.connectedUsername = "";
    setStatus("offline", "Chưa kết nối");
    renderSavedAccounts();
  }

  function connectToLive(rawUsername) {
    const cleanUser = normalizeUsername(rawUsername || usernameInput.value);
    if (!cleanUser) {
      toast("Vui lòng nhập @username TikTok đang live.");
      usernameInput.focus();
      return;
    }

    const serverUrl = Store.getLiveServerUrl();
    if (!serverUrl) {
      if (serverDetails) serverDetails.open = true;
      toast("Chưa có URL máy chủ đọc Live (Render). Dán URL vào phần Cấu hình hoặc bấm 'Chạy thử'.");
      serverUrlInput && serverUrlInput.focus();
      return;
    }

    if (typeof window.io !== "function") {
      toast("Không tải được thư viện Socket.IO. Kiểm tra kết nối mạng.");
      return;
    }

    stopDemo();
    if (socket) {
      socket.disconnect();
      socket = null;
    }

    state.connectedUsername = cleanUser;
    usernameInput.value = cleanUser;
    renderSavedAccounts();
    setStatus("connecting", `Đang kết nối @${cleanUser}...`);

    socket = window.io(serverUrl, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 10,
    });

    socket.on("connect", () => {
      socket.emit("join-live", { username: cleanUser });
      startKeepAlive(serverUrl);
    });

    socket.on("live-status", (payload) => {
      if (payload.status === "connected") {
        setStatus("connected", `Đang live @${payload.username}`);
        toast(`Đã kết nối phòng live @${payload.username}`);
      } else if (payload.status === "connecting") {
        setStatus("connecting", payload.message || `Đang kết nối @${cleanUser}...`);
      } else if (payload.status === "ended") {
        setStatus("offline", "Phiên live đã kết thúc");
        toast(payload.message || "Phiên live đã kết thúc.");
        stopKeepAlive();
      } else if (payload.status === "error") {
        setStatus("error", "Lỗi kết nối");
        toast(payload.message || "Không thể kết nối phòng live.");
      } else if (payload.status === "disconnected") {
        setStatus("offline", "Đã ngắt kết nối");
      }
    });

    socket.on("viewer-count", (payload) => {
      state.viewerCount = Number(payload.viewerCount || 0);
      if (state.status === "connected") {
        statusBadge.textContent = `Đang live @${state.connectedUsername} · ${state.viewerCount} xem`;
      }
    });

    socket.on("new-comment", (msg) => {
      state.comments.unshift({
        id: msg.id || `${Date.now()}-${Math.random()}`,
        uniqueId: normalizeUsername(msg.uniqueId),
        nickname: msg.nickname || msg.uniqueId,
        avatar: msg.avatar || "",
        comment: msg.comment || "",
        timestamp: msg.timestamp || Date.now(),
      });
      if (state.comments.length > MAX_COMMENTS) {
        state.comments.length = MAX_COMMENTS;
      }
      renderAll();
    });

    socket.on("deposit-updated", (dep) => {
      if (!dep || !dep.unique_id) return;
      state.deposits.set(normalizeUsername(dep.unique_id), dep);
      saveLocalFallback();
      renderAll();
    });

    socket.on("connect_error", (err) => {
      setStatus("error", "Không gọi được server");
      toast(`Không kết nối được server Live (${err.message}). Nếu Render mới ngủ, chờ 30s rồi thử lại.`);
    });
  }

  // ==================== DEMO MODE (Test UI without server) ====================
  function startDemoMode() {
    disconnectLive();
    state.connectedUsername = "dosila.demo";
    setStatus("demo", "Chế độ chạy thử (Demo)");
    toast("Đang chạy thử bình luận mẫu — bạn bấm tick Đã cọc để test ngay!");

    const sampleUsers = [
      { uniqueId: "minhanh_99", nickname: "Minh Anh" },
      { uniqueId: "khanhlinh.shop", nickname: "Khánh Linh" },
      { uniqueId: "tuan_nguyen24", nickname: "Tuấn Nguyễn" },
      { uniqueId: "ha_phuong_dn", nickname: "Hà Phương" },
      { uniqueId: "ducanh_vintage", nickname: "Đức Anh" },
    ];
    const sampleComments = [
      "Chốt mã 01 nha shop ơi!",
      "Áo này dài rộng bao nhiêu vậy shop?",
      "Mình mới chuyển cọc 50k rồi nha shop kiểm tra giúp mình",
      "Lấy chiếc áo đen phía sau ạ, chốt luôn!",
      "Cho xem lại cận chất vải với ạ",
      "Chốt mã 05, mình đã cọc hôm qua rồi nha",
      "Còn size L không shop ơi?",
    ];

    const pushOne = () => {
      const u = sampleUsers[Math.floor(Math.random() * sampleUsers.length)];
      const text = sampleComments[Math.floor(Math.random() * sampleComments.length)];
      state.comments.unshift({
        id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        uniqueId: u.uniqueId,
        nickname: u.nickname,
        avatar: "",
        comment: text,
        timestamp: Date.now(),
      });
      if (state.comments.length > MAX_COMMENTS) state.comments.length = MAX_COMMENTS;
      renderAll();
    };

    pushOne();
    pushOne();
    demoTimer = setInterval(pushOne, 3200);
  }

  // ==================== EVENT LISTENERS ====================
  connectBtn.addEventListener("click", () => connectToLive());
  disconnectBtn.addEventListener("click", () => {
    disconnectLive();
    toast("Đã ngắt kết nối phòng live.");
  });
  demoBtn.addEventListener("click", () => startDemoMode());

  usernameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      connectToLive();
    }
  });

  saveAccountBtn.addEventListener("click", async () => {
    const clean = normalizeUsername(usernameInput.value);
    if (!clean) {
      toast("Nhập @username trước khi lưu.");
      return;
    }
    try {
      let saved = { id: clean, username: clean, label: "" };
      if (Store.getUser()) {
        try {
          saved = await Store.saveLiveAccount(clean);
          supabaseReady = true;
        } catch (err) {
          console.warn("Lưu nick lên Supabase lỗi, lưu tạm local:", err.message);
        }
      }
      if (!state.accounts.some((a) => a.username === clean)) {
        state.accounts.push(saved);
        saveLocalFallback();
      }
      renderSavedAccounts();
      toast(`Đã lưu nick @${clean} để chọn nhanh.`);
    } catch (err) {
      toast("Lỗi lưu nick: " + err.message);
    }
  });

  saveServerBtn.addEventListener("click", () => {
    const url = serverUrlInput.value.trim();
    Store.saveLiveServerUrl(url);
    if (url) {
      toast("Đã lưu URL máy chủ đọc Live.");
      if (serverDetails) serverDetails.open = false;
    } else {
      toast("Đã xóa URL máy chủ.");
    }
  });

  filterPills.querySelectorAll(".pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      filterPills.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.filter = pill.dataset.filter;
      renderAll();
    });
  });

  searchInput.addEventListener("input", () => {
    state.search = searchInput.value;
    renderAll();
  });

  clearCommentsBtn.addEventListener("click", () => {
    state.comments = [];
    renderAll();
    toast("Đã xóa bình luận trên màn hình (danh sách Đã cọc vẫn được giữ).");
  });

  // Initial local render before Supabase session completes
  loadLocalFallback();
  renderSavedAccounts();
  renderAll();

  return {
    syncAuth,
    connectToLive,
    disconnectLive,
  };
})();
