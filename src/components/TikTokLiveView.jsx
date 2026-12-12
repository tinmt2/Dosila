import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { io } from "socket.io-client";
import {
  getLiveServerUrl,
  listLiveAccounts,
  saveLiveAccount,
  deleteLiveAccount,
  listLiveDeposits,
  upsertLiveDeposit,
} from "../lib/supabase";
import { formatVnd, formatShortVnd, parsePrice } from "../lib/format";

const LS_DEPOSITS_FALLBACK = "dosila_live_deposits_local";
const LS_ACCOUNTS_FALLBACK = "dosila_live_accounts_local";
const LS_FLAT_CONFIG = "dosila_live_flat_price_config";
const MAX_COMMENTS = 300;

function normalizeUsername(raw) {
  return String(raw || "").replace(/^@/, "").trim().toLowerCase();
}

function formatTime(ts) {
  return new Date(ts || Date.now()).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getDepositStatus(dep) {
  if (!dep) return "none";
  if (
    dep.deposit_status === "pending" ||
    dep.deposit_status === "deposited" ||
    dep.deposit_status === "none"
  ) {
    return dep.deposit_status;
  }
  return dep.is_deposited ? "deposited" : "none";
}

function getOrderItems(dep) {
  return Array.isArray(dep?.order_items) ? dep.order_items : [];
}

function getOrderTotal(dep) {
  return getOrderItems(dep).reduce((sum, item) => sum + (Number(item.price) || 0), 0);
}

// Parse shorthand Vietnamese price: "65" -> 65000, "65k" -> 65000, "65000" -> 65000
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
  if (isNaN(n) || n <= 0) return 0;
  return n < 1000 ? n * 1000 : n;
}

// Extract item code & price from a TikTok comment
// - Ignores weights/heights/days like 50kg, 1m65, 365 ngày
// - 1 letter + number (VD: A35, s29, D39k) ALWAYS uses the trailing number as price (sale override even in Đồng giá mode)
// - Pure number (VD: 12, 65): uses flatPriceVnd when Đồng giá is ON, otherwise Mã = Giá
function detectItemFromComment(commentText, flatEnabled, flatPriceVnd) {
  const cleaned = String(commentText || "")
    .trim()
    .replace(/\b\d+\s*m\s*\d+\b/gi, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|ký|ki|cm|mm|ngày|tháng|năm|tuổi|giờ|phút)\b/gi, " ");

  // 1. Ưu tiên cú pháp 1 chữ cái + số (VD: A35, s29, D40k) => số phía sau là giá sale
  const saleMatch = cleaned.match(
    /(?:^|[\s,.;:!?()\-+])([a-zA-ZđĐ])(\d+(?:[.,]\d+)?)(k?)(?=$|[\s,.;:!?()\-+])/
  );
  if (saleMatch) {
    const letter = saleMatch[1].toUpperCase();
    const numPart = saleMatch[2];
    const kPart = saleMatch[3] || "";
    const digitsOnly = numPart.replace(/[^0-9]/g, "");
    if (digitsOnly.length > 0 && digitsOnly.length <= 7) {
      const salePrice = parseSmartPrice(`${numPart}${kPart}`);
      if (salePrice > 0) {
        return { code: `${letter}${numPart}`, price: salePrice, isSale: true };
      }
    }
  }

  // 2. Bắt số thường (tránh SĐT >= 8 chữ số)
  const matches = cleaned.match(/\d+(?:[.,]\d+)?k?/gi) || [];
  const validNumToken = matches.find((tok) => {
    const digitsOnly = tok.replace(/[^0-9]/g, "");
    return digitsOnly.length > 0 && digitsOnly.length <= 7;
  });

  if (flatEnabled && flatPriceVnd > 0) {
    if (validNumToken) {
      const code = validNumToken.replace(/k$/i, "");
      return { code, price: flatPriceVnd, isSale: false };
    }
    return { code: "", price: flatPriceVnd, isSale: false };
  }

  // Chế độ mặc định: Mã = Giá (VD: 65 -> 65k)
  if (!validNumToken) return null;
  const price = parseSmartPrice(validNumToken);
  if (!price) return null;
  const code = validNumToken.replace(/k$/i, "");
  return { code, price, isSale: false };
}

function loadLocalDeposits() {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_DEPOSITS_FALLBACK) || "[]");
    const map = {};
    arr.forEach((r) => {
      if (r && r.unique_id) map[normalizeUsername(r.unique_id)] = r;
    });
    return map;
  } catch {
    return {};
  }
}

function loadLocalAccounts() {
  try {
    return JSON.parse(localStorage.getItem(LS_ACCOUNTS_FALLBACK) || "[]");
  } catch {
    return [];
  }
}

function loadFlatConfig() {
  try {
    const cfg = JSON.parse(localStorage.getItem(LS_FLAT_CONFIG) || "{}");
    return {
      enabled: Boolean(cfg.enabled),
      priceInput: cfg.priceInput || "59",
    };
  } catch {
    return { enabled: false, priceInput: "59" };
  }
}

export default function TikTokLiveView({ user, showToast }) {
  const socketRef = useRef(null);
  const keepAliveRef = useRef(null);
  const supabaseReadyRef = useRef(false);

  const [usernameInput, setUsernameInput] = useState("");
  const [connectedUsername, setConnectedUsername] = useState("");
  const [status, setStatus] = useState("offline"); // offline | connecting | connected | error
  const [statusText, setStatusText] = useState("Chưa kết nối");
  const [viewerCount, setViewerCount] = useState(0);

  // Flat-price (Đồng giá) settings
  const [flatConfig, setFlatConfig] = useState(() => loadFlatConfig());
  const flatPriceVnd = useMemo(
    () => parseSmartPrice(flatConfig.priceInput),
    [flatConfig.priceInput]
  );

  const [accounts, setAccounts] = useState(() => loadLocalAccounts());
  const [depositsMap, setDepositsMap] = useState(() => loadLocalDeposits());
  const [comments, setComments] = useState([]);

  const [filter, setFilter] = useState("all"); // all | pending | paid | report
  const [search, setSearch] = useState("");

  // Order Detail / Note Modal state
  const [detailTarget, setDetailTarget] = useState(null);
  const [manualCode, setManualCode] = useState("");
  const [manualPrice, setManualPrice] = useState("");

  // Quick Bill Calculator state (Tab Báo đơn)
  const [billCustomer, setBillCustomer] = useState("");
  const [billFlatQty, setBillFlatQty] = useState("");
  const [billFlatPrice, setBillFlatPrice] = useState(() => loadFlatConfig().priceInput || "59");
  const [billOtherRows, setBillOtherRows] = useState([{ id: 1, qty: "", price: "" }]);
  const [billDeposit, setBillDeposit] = useState("");
  const [billShip, setBillShip] = useState("25");
  const [billIncludeShip, setBillIncludeShip] = useState(true);

  // Persist local fallbacks
  useEffect(() => {
    try {
      localStorage.setItem(LS_DEPOSITS_FALLBACK, JSON.stringify(Object.values(depositsMap)));
    } catch {}
  }, [depositsMap]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_ACCOUNTS_FALLBACK, JSON.stringify(accounts));
    } catch {}
  }, [accounts]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_FLAT_CONFIG, JSON.stringify(flatConfig));
    } catch {}
  }, [flatConfig]);

  // Load from Supabase when logged in
  useEffect(() => {
    let active = true;
    async function load() {
      if (!user) return;
      try {
        const [accs, deps] = await Promise.all([listLiveAccounts(), listLiveDeposits()]);
        if (!active) return;
        supabaseReadyRef.current = true;
        setAccounts(accs || []);
        const nextMap = {};
        (deps || []).forEach((r) => {
          const key = normalizeUsername(r.unique_id);
          nextMap[key] = {
            ...r,
            deposit_status: getDepositStatus(r),
            order_items: getOrderItems(r),
          };
        });
        setDepositsMap(nextMap);
      } catch (err) {
        supabaseReadyRef.current = false;
        console.warn("Chưa chạy supabase_live.sql:", err.message);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (keepAliveRef.current) clearInterval(keepAliveRef.current);
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, []);

  const getDepositInfo = useCallback(
    (uniqueId) => {
      const key = normalizeUsername(uniqueId);
      const existing = depositsMap[key];
      if (existing) {
        return {
          ...existing,
          deposit_status: getDepositStatus(existing),
          order_items: getOrderItems(existing),
        };
      }
      return {
        unique_id: key,
        nickname: key,
        is_deposited: false,
        deposit_status: "none",
        deposit_amount: 0,
        note: "",
        order_items: [],
      };
    },
    [depositsMap]
  );

  const saveDepositChange = useCallback(
    async ({ uniqueId, nickname, depositStatus, amount, note, orderItems }) => {
      const key = normalizeUsername(uniqueId);
      if (!key) return;
      const prev = getDepositInfo(key);
      const nextStatus = depositStatus || prev.deposit_status || "none";
      const nextItems = orderItems !== undefined ? orderItems : getOrderItems(prev);
      const next = {
        unique_id: key,
        nickname: nickname || prev.nickname || key,
        deposit_status: nextStatus,
        is_deposited: nextStatus === "deposited",
        deposit_amount: amount !== undefined ? parseSmartPrice(amount) : prev.deposit_amount || 0,
        note: note !== undefined ? String(note).trim() : prev.note || "",
        order_items: nextItems,
        last_host_username: connectedUsername || prev.last_host_username || "",
        updated_at: new Date().toISOString(),
      };

      setDepositsMap((m) => ({ ...m, [key]: next }));

      if (socketRef.current?.connected && connectedUsername) {
        socketRef.current.emit("deposit-changed", {
          username: connectedUsername,
          deposit: next,
        });
      }

      if (user) {
        try {
          const saved = await upsertLiveDeposit(next);
          supabaseReadyRef.current = true;
          if (saved) {
            setDepositsMap((m) => ({
              ...m,
              [key]: {
                ...saved,
                deposit_status: getDepositStatus(saved),
                order_items: Array.isArray(saved.order_items) ? saved.order_items : nextItems,
              },
            }));
          }
        } catch (err) {
          console.warn("Lưu Supabase lỗi (đã lưu tạm trên máy):", err.message);
          if (!supabaseReadyRef.current) {
            showToast("Đã lưu tạm trên máy. Chạy supabase_live.sql trên Supabase để đồng bộ.");
          }
        }
      }
    },
    [connectedUsername, getDepositInfo, showToast, user]
  );

  // Quick-claim an item directly from a comment
  const handleQuickClaim = useCallback(
    (commentObj, detected) => {
      const dep = getDepositInfo(commentObj.uniqueId);
      const existingItems = getOrderItems(dep);

      // If this exact comment was already claimed, toggle it off (undo)
      if (existingItems.some((it) => it.commentId === commentObj.id)) {
        const nextItems = existingItems.filter((it) => it.commentId !== commentObj.id);
        saveDepositChange({
          uniqueId: commentObj.uniqueId,
          nickname: commentObj.nickname,
          orderItems: nextItems,
        });
        showToast(`Đã hủy chốt món vừa rồi của ${commentObj.nickname || `@${commentObj.uniqueId}`}`);
        return;
      }

      if (!detected || !detected.price) {
        // Open detail modal to enter price manually
        setDetailTarget({
          ...dep,
          unique_id: commentObj.uniqueId,
          nickname: commentObj.nickname || dep.nickname,
        });
        setManualCode("");
        setManualPrice(flatConfig.enabled && flatPriceVnd > 0 ? String(flatPriceVnd / 1000) : "");
        return;
      }

      const newItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        commentId: commentObj.id,
        code: detected.code || formatShortVnd(detected.price),
        price: detected.price,
        comment: commentObj.comment,
        ts: Date.now(),
      };
      const nextItems = [...existingItems, newItem];
      const nextTotal = nextItems.reduce((s, it) => s + (Number(it.price) || 0), 0);

      // Auto-move from "none" -> "pending" (Chờ cọc); keep "deposited" if already deposited
      const nextStatus = dep.deposit_status === "none" ? "pending" : dep.deposit_status;

      saveDepositChange({
        uniqueId: commentObj.uniqueId,
        nickname: commentObj.nickname,
        depositStatus: nextStatus,
        orderItems: nextItems,
      });

      showToast(
        `Đã chốt ${formatShortVnd(detected.price)} cho ${commentObj.nickname || `@${commentObj.uniqueId}`} · Tổng: ${formatShortVnd(nextTotal)}`
      );
    },
    [flatConfig.enabled, flatPriceVnd, getDepositInfo, saveDepositChange, showToast]
  );

  const handleCopyBill = useCallback(
    async (dep) => {
      const items = getOrderItems(dep);
      const total = getOrderTotal(dep);
      const deposited = Number(dep.deposit_amount) || 0;
      const remain = Math.max(0, total - deposited);
      const name = dep.nickname || `@${dep.unique_id}`;

      const itemSummary = items.length
        ? items.map((it) => `Mã ${it.code} (${formatShortVnd(it.price)})`).join(", ")
        : "Chưa có mã món";

      const lines = [
        `Đơn live của ${name} (@${dep.unique_id}):`,
        items.length ? `- ${items.length} món: ${itemSummary}` : `- ${itemSummary}`,
        `- Tổng đơn: ${formatVnd(total)}`,
      ];
      if (deposited > 0) {
        lines.push(`- Đã cọc: ${formatVnd(deposited)}`);
        lines.push(`- Còn lại: ${formatVnd(remain)}`);
      } else if (getDepositStatus(dep) === "pending") {
        lines.push(`- Trạng thái: Chờ cọc để xác nhận đơn`);
      }

      const text = lines.join("\n");
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Đã copy báo đơn cho ${name}`);
      } catch {
        showToast("Không copy được tự động, bạn mở Chi tiết để xem tổng đơn.");
      }
    },
    [showToast]
  );

  const stopKeepAlive = () => {
    if (keepAliveRef.current) {
      clearInterval(keepAliveRef.current);
      keepAliveRef.current = null;
    }
  };

  const disconnectLive = useCallback(() => {
    stopKeepAlive();
    if (socketRef.current) {
      if (connectedUsername) {
        socketRef.current.emit("leave-live", { username: connectedUsername });
      }
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setConnectedUsername("");
    setViewerCount(0);
    setStatus("offline");
    setStatusText("Chưa kết nối");
  }, [connectedUsername]);

  const connectToLive = useCallback(
    (rawUser) => {
      const cleanUser = normalizeUsername(rawUser ?? usernameInput);
      if (!cleanUser) {
        showToast("Vui lòng nhập @username TikTok đang live.");
        return;
      }

      const url = getLiveServerUrl();
      if (!url) {
        showToast("Chưa cấu hình máy chủ đọc Live.");
        return;
      }

      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      setConnectedUsername(cleanUser);
      setUsernameInput(cleanUser);
      setStatus("connecting");
      setStatusText(`Đang kết nối @${cleanUser}...`);

      const sock = io(url, {
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionAttempts: 10,
      });
      socketRef.current = sock;

      sock.on("connect", () => {
        sock.emit("join-live", { username: cleanUser });
        stopKeepAlive();
        keepAliveRef.current = setInterval(() => {
          fetch(`${url}/health`).catch(() => {});
        }, 10 * 60 * 1000);
      });

      sock.on("live-status", (payload) => {
        if (payload.status === "connected") {
          setStatus("connected");
          setStatusText(`Đang live @${payload.username}`);
          showToast(`Đã kết nối phòng live @${payload.username}`);
        } else if (payload.status === "connecting") {
          setStatus("connecting");
          setStatusText(payload.message || `Đang kết nối @${cleanUser}...`);
        } else if (payload.status === "ended") {
          setStatus("offline");
          setStatusText("Phiên live đã kết thúc");
          stopKeepAlive();
          showToast(payload.message || "Phiên live đã kết thúc.");
        } else if (payload.status === "error") {
          setStatus("error");
          setStatusText("Lỗi kết nối");
          showToast(payload.message || "Không thể kết nối phòng live.");
        } else if (payload.status === "disconnected") {
          setStatus("offline");
          setStatusText("Đã ngắt kết nối");
        }
      });

      sock.on("viewer-count", (payload) => {
        setViewerCount(Number(payload.viewerCount || 0));
      });

      sock.on("new-comment", (msg) => {
        const uid = normalizeUsername(msg.uniqueId);
        const text = String(msg.comment || "").trim();
        const ts = msg.timestamp || Date.now();
        setComments((prev) => {
          // Bỏ qua bình luận bị TikTok gửi trùng trong vòng 5 giây
          const isDup = prev.some(
            (c) =>
              c.uniqueId === uid &&
              c.comment === text &&
              Math.abs((c.timestamp || 0) - ts) < 5000
          );
          if (isDup) return prev;
          return [
            {
              id: msg.id || `${ts}-${Math.random()}`,
              uniqueId: uid,
              nickname: msg.nickname || msg.uniqueId,
              comment: text,
              timestamp: ts,
            },
            ...prev.slice(0, MAX_COMMENTS - 1),
          ];
        });
      });

      sock.on("deposit-updated", (dep) => {
        if (!dep || !dep.unique_id) return;
        setDepositsMap((m) => ({
          ...m,
          [normalizeUsername(dep.unique_id)]: {
            ...dep,
            deposit_status: getDepositStatus(dep),
            order_items: getOrderItems(dep),
          },
        }));
      });

      sock.on("connect_error", (err) => {
        setStatus("error");
        setStatusText("Không gọi được server");
        showToast(`Lỗi kết nối server Live (${err.message}). Nếu Render mới ngủ, chờ 30s thử lại.`);
      });
    },
    [showToast, usernameInput]
  );

  async function handleSaveAccount() {
    const clean = normalizeUsername(usernameInput);
    if (!clean) {
      showToast("Nhập @username trước khi lưu.");
      return;
    }
    let saved = { id: clean, username: clean, label: "" };
    if (user) {
      try {
        saved = await saveLiveAccount(clean);
        supabaseReadyRef.current = true;
      } catch (err) {
        console.warn("Lưu nick lên Supabase lỗi, lưu tạm local:", err.message);
      }
    }
    setAccounts((prev) => (prev.some((a) => a.username === clean) ? prev : [...prev, saved]));
    showToast(`Đã lưu nick @${clean} để chọn nhanh.`);
  }

  async function handleDeleteAccount(acc) {
    try {
      if (supabaseReadyRef.current && user && acc.id) {
        await deleteLiveAccount(acc.id);
      }
      setAccounts((prev) => prev.filter((a) => a.username !== acc.username));
      showToast(`Đã xóa @${acc.username} khỏi danh sách nhanh.`);
    } catch (err) {
      showToast("Lỗi xóa nick: " + err.message);
    }
  }

  const counts = useMemo(() => {
    const allDeps = Object.values(depositsMap);
    const pendingCustomers = allDeps.filter((d) => getDepositStatus(d) === "pending").length;
    const paidCustomers = allDeps.filter((d) => getDepositStatus(d) === "deposited").length;
    const reportCustomers = allDeps.filter((d) => getOrderItems(d).length > 0).length;
    return { all: comments.length, pendingCustomers, paidCustomers, reportCustomers };
  }, [comments, depositsMap]);

  const filteredComments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return comments;
    return comments.filter((c) => {
      const dep = depositsMap[c.uniqueId];
      const hay = `${c.uniqueId} ${c.nickname} ${c.comment} ${dep?.note || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [comments, depositsMap, search]);

  const customerListByFilter = useMemo(() => {
    if (filter !== "pending" && filter !== "paid") return [];
    const targetStatus = filter === "pending" ? "pending" : "deposited";
    const q = search.trim().toLowerCase();
    return Object.values(depositsMap)
      .filter((d) => getDepositStatus(d) === targetStatus)
      .filter((d) => {
        if (!q) return true;
        return `${d.unique_id} ${d.nickname} ${d.note || ""}`.toLowerCase().includes(q);
      })
      .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
  }, [depositsMap, filter, search]);

  const quickBillCalc = useMemo(() => {
    const fQty = Math.max(0, parseInt(billFlatQty, 10) || 0);
    const fPrice = parseSmartPrice(billFlatPrice);
    const flatSubtotal = fQty * fPrice;

    const otherDetails = billOtherRows
      .map((r) => {
        const qty = Math.max(0, parseInt(r.qty, 10) || 0);
        const price = parseSmartPrice(r.price);
        return { ...r, qty, price, subtotal: qty * price };
      })
      .filter((r) => r.qty > 0 && r.price > 0);

    const otherSubtotal = otherDetails.reduce((s, r) => s + r.subtotal, 0);
    const totalQty = fQty + otherDetails.reduce((s, r) => s + r.qty, 0);
    const goodsTotal = flatSubtotal + otherSubtotal;
    const depositVnd = parseSmartPrice(billDeposit);
    const shipVnd = billIncludeShip ? parseSmartPrice(billShip) : 0;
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
  }, [billFlatQty, billFlatPrice, billOtherRows, billDeposit, billShip, billIncludeShip]);

  const handleCopyQuickBill = useCallback(async () => {
    const c = quickBillCalc;
    if (c.totalQty === 0) {
      showToast("Nhập số lượng áo trước khi copy báo đơn.");
      return;
    }
    const lines = [];
    lines.push(
      billCustomer.trim()
        ? `Báo đơn ${billCustomer.trim()} (${c.totalQty} áo):`
        : `Báo đơn (${c.totalQty} áo):`
    );
    if (c.fQty > 0 && c.fPrice > 0) {
      lines.push(
        `- ${c.fQty} áo đồng giá ${formatShortVnd(c.fPrice)} = ${formatVnd(c.flatSubtotal)}`
      );
    }
    c.otherDetails.forEach((r) => {
      lines.push(`- ${r.qty} áo giá ${formatShortVnd(r.price)} = ${formatVnd(r.subtotal)}`);
    });
    lines.push(`- Tiền hàng: ${formatVnd(c.goodsTotal)}`);
    if (c.depositVnd > 0) {
      lines.push(`- Đã cọc: -${formatVnd(c.depositVnd)}`);
    }
    if (c.shipVnd > 0) {
      lines.push(`- Ship toàn quốc: +${formatVnd(c.shipVnd)}`);
    } else {
      lines.push(`- Ship: Freeship (0đ)`);
    }
    lines.push(`=> Tổng thanh toán: ${formatVnd(c.finalTotal)}`);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast("Đã copy tin nhắn báo đơn!");
    } catch {
      showToast("Không copy được tự động.");
    }
  }, [billCustomer, quickBillCalc, showToast]);

  const openQuickBillForCustomer = useCallback(
    (d) => {
      const label = d.nickname ? `${d.nickname} (@${d.unique_id})` : `@${d.unique_id}`;
      setBillCustomer(label);
      setBillDeposit(d.deposit_amount > 0 ? String(Math.round(d.deposit_amount / 1000)) : "");
      setBillFlatPrice(flatConfig.priceInput || "59");
      setBillFlatQty("");
      setBillOtherRows([{ id: Date.now(), qty: "", price: "" }]);
      setFilter("report");
    },
    [flatConfig.priceInput]
  );

  const reportList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(depositsMap)
      .filter((d) => getOrderItems(d).length > 0)
      .filter((d) => {
        if (!q) return true;
        const itemsText = getOrderItems(d).map((i) => i.code).join(" ");
        return `${d.unique_id} ${d.nickname} ${d.note || ""} ${itemsText}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
  }, [depositsMap, search]);

  const reportSummary = useMemo(() => {
    let totalItems = 0;
    let totalMoney = 0;
    reportList.forEach((d) => {
      totalItems += getOrderItems(d).length;
      totalMoney += getOrderTotal(d);
    });
    return { customers: reportList.length, totalItems, totalMoney };
  }, [reportList]);

  const handleCopyAllBills = useCallback(async () => {
    if (!reportList.length) {
      showToast("Chưa có đơn nào để copy.");
      return;
    }
    const blocks = reportList.map((d, idx) => {
      const items = getOrderItems(d);
      const total = getOrderTotal(d);
      const st = getDepositStatus(d);
      const stLabel = st === "deposited" ? "Đã cọc" : st === "pending" ? "Chờ cọc" : "Chưa cọc";
      const codes = items.map((it) => `${it.code}(${formatShortVnd(it.price)})`).join(", ");
      return `${idx + 1}. ${d.nickname || `@${d.unique_id}`} (@${d.unique_id}) [${stLabel}] — ${items.length} món: ${codes} => Tổng: ${formatVnd(total)}`;
    });
    const text = `TỔNG HỢP BÁO ĐƠN LIVE (${reportSummary.customers} khách · ${reportSummary.totalItems} món · ${formatVnd(reportSummary.totalMoney)})\n\n${blocks.join("\n")}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Đã copy danh sách ${reportSummary.customers} đơn!`);
    } catch {
      showToast("Không copy được tự động.");
    }
  }, [reportList, reportSummary, showToast]);

  const isLiveActive = status === "connected" || status === "connecting";

  const statusBadgeClass =
    status === "connected"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : status === "connecting"
        ? "bg-amber-50 text-amber-700 border-amber-200"
        : status === "error"
          ? "bg-red-50 text-red-700 border-red-200"
          : "bg-slate-100 text-slate-600 border-slate-200";

  // Keep detail modal synced with latest depositsMap
  const liveDetailData = detailTarget ? getDepositInfo(detailTarget.unique_id) : null;

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-3 pb-24 md:px-8 md:py-6 md:pb-10 overflow-x-hidden">
      {/* Compact Header */}
      <div className="mb-3 flex items-center justify-between gap-2 min-w-0">
        <h2 className="text-lg md:text-2xl font-extrabold text-slate-900 shrink-0">TikTok Live</h2>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-bold truncate max-w-[62%] ${statusBadgeClass}`}
        >
          {statusText}
          {status === "connected" && viewerCount > 0 ? ` · ${viewerCount} xem` : ""}
        </span>
      </div>

      {/* Compact Connect + Đồng giá Card */}
      <div className="mb-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs space-y-2.5">
        <div className="flex items-center gap-1.5">
          <div className="flex flex-1 min-w-0 items-center rounded-xl border border-slate-200 bg-slate-50 px-2.5 focus-within:border-blue-500 focus-within:bg-white">
            <span className="font-bold text-slate-400 mr-1 text-sm">@</span>
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  connectToLive();
                }
              }}
              placeholder="Username đang live..."
              className="w-full min-w-0 bg-transparent py-2 text-sm text-slate-900 outline-none"
            />
          </div>

          {!isLiveActive ? (
            <button
              type="button"
              onClick={() => connectToLive()}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer shrink-0"
            >
              Kết nối
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                disconnectLive();
                showToast("Đã ngắt kết nối.");
              }}
              className="rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200 cursor-pointer shrink-0"
            >
              Ngắt
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveAccount}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
            title="Lưu nick để đổi nhanh 1 chạm"
          >
            + Lưu
          </button>
        </div>

        {/* Saved Accounts */}
        {accounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {accounts.map((acc) => {
              const active = connectedUsername === acc.username;
              return (
                <div
                  key={acc.username}
                  className={`inline-flex items-center rounded-full border text-xs font-semibold ${
                    active
                      ? "border-blue-500 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => connectToLive(acc.username)}
                    className="px-2.5 py-1 cursor-pointer"
                  >
                    @{acc.username}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(acc)}
                    className="pr-2 pl-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    title="Xóa nick"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Chế độ tính giá: Mã = Giá hoặc Đồng giá */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={() => setFlatConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              flatConfig.enabled
                ? "border-violet-600 bg-violet-600 text-white shadow-xs"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                flatConfig.enabled ? "bg-white" : "bg-slate-400"
              }`}
            />
            <span>
              {flatConfig.enabled ? "Đang bật Đồng giá" : "Đồng giá: Tắt (Mã = Giá)"}
            </span>
          </button>

          {flatConfig.enabled && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={flatConfig.priceInput}
                onChange={(e) =>
                  setFlatConfig((prev) => ({ ...prev, priceInput: e.target.value }))
                }
                placeholder="59"
                className="w-20 rounded-lg border border-violet-300 bg-violet-50/50 px-2.5 py-1 text-xs font-bold text-violet-900 outline-none focus:border-violet-600"
              />
              <span className="text-xs font-bold text-violet-700 whitespace-nowrap">
                = {formatVnd(flatPriceVnd)}
              </span>
              <span className="w-full text-[11px] text-slate-400">
                Cmt số → {formatShortVnd(flatPriceVnd)} · Cmt 1 chữ + số (VD: A35) → tính giá sale 35k
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mb-3 space-y-2">
        <div className="grid grid-cols-4 gap-1">
          {[
            { id: "all", label: `Tất cả (${counts.all})`, activeCls: "bg-blue-600 text-white" },
            {
              id: "pending",
              label: `Chờ cọc (${counts.pendingCustomers})`,
              activeCls: "bg-amber-500 text-white",
            },
            {
              id: "paid",
              label: `Đã cọc (${counts.paidCustomers})`,
              activeCls: "bg-emerald-600 text-white",
            },
            {
              id: "report",
              label: `Báo đơn (${counts.reportCustomers})`,
              activeCls: "bg-slate-900 text-white",
            },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilter(p.id)}
              className={`rounded-xl px-1 py-2 text-[11px] sm:text-xs font-bold transition cursor-pointer truncate ${
                filter === p.id
                  ? `${p.activeCls} shadow-xs`
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm @username hoặc bình luận..."
            className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={() => {
              setComments([]);
              showToast("Đã dọn màn hình (danh sách đơn & cọc vẫn giữ nguyên).");
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            Dọn
          </button>
        </div>
      </div>

      {/* Tab Báo đơn riêng */}
      {filter === "report" ? (
        <div className="space-y-3">
          {/* Quick Simple Bill Calculator */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">Tính &amp; Báo đơn nhanh</h3>
              <button
                type="button"
                onClick={() => {
                  setBillCustomer("");
                  setBillFlatQty("");
                  setBillOtherRows([{ id: Date.now(), qty: "", price: "" }]);
                  setBillDeposit("");
                  setBillShip("25");
                  setBillIncludeShip(true);
                }}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Làm mới
              </button>
            </div>

            {/* Khách hàng */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Tên / @username khách (tùy chọn)
              </label>
              <input
                type="text"
                value={billCustomer}
                onChange={(e) => setBillCustomer(e.target.value)}
                placeholder="VD: Thúy Vy (@bonbon7820)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            {/* Áo đồng giá */}
            <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-violet-900">Áo đồng giá</span>
                {quickBillCalc.flatSubtotal > 0 && (
                  <span className="font-bold text-violet-700">
                    = {formatVnd(quickBillCalc.flatSubtotal)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Số lượng</label>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={billFlatQty}
                    onChange={(e) => setBillFlatQty(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">
                    Giá đồng giá (VD: 59)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={billFlatPrice}
                    onChange={(e) => setBillFlatPrice(e.target.value)}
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
                {quickBillCalc.otherSubtotal > 0 && (
                  <span className="font-bold text-blue-700">
                    = {formatVnd(quickBillCalc.otherSubtotal)}
                  </span>
                )}
              </div>

              {billOtherRows.map((row, idx) => (
                <div key={row.id} className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={row.qty}
                    onChange={(e) =>
                      setBillOtherRows((prev) =>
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
                      setBillOtherRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, price: e.target.value } : r))
                      )
                    }
                    placeholder="Giá (VD: 35 hoặc 80)"
                    className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-semibold outline-none focus:border-blue-500"
                  />
                  {billOtherRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setBillOtherRows((prev) => prev.filter((r) => r.id !== row.id))
                      }
                      className="px-1.5 text-slate-400 hover:text-red-600 text-base font-bold cursor-pointer"
                      title="Xóa dòng"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setBillOtherRows((prev) => [...prev, { id: Date.now(), qty: "", price: "" }])
                }
                className="text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                + Thêm mức giá khác
              </button>
            </div>

            {/* Trừ cọc & Ship toàn quốc 25k */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Trừ cọc (VD: 50)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={billDeposit}
                  onChange={(e) => setBillDeposit(e.target.value)}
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
                      checked={billIncludeShip}
                      onChange={(e) => setBillIncludeShip(e.target.checked)}
                      className="accent-blue-600"
                    />
                    Tính ship
                  </label>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  disabled={!billIncludeShip}
                  value={billIncludeShip ? billShip : "0"}
                  onChange={(e) => setBillShip(e.target.value)}
                  placeholder="25"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
            </div>

            {/* Kết quả tổng đơn */}
            <div className="rounded-xl bg-slate-900 p-3.5 text-white space-y-1.5">
              <div className="flex justify-between text-xs text-slate-300">
                <span>Tiền hàng ({quickBillCalc.totalQty} áo)</span>
                <span>{formatVnd(quickBillCalc.goodsTotal)}</span>
              </div>
              {quickBillCalc.depositVnd > 0 && (
                <div className="flex justify-between text-xs text-emerald-400">
                  <span>Trừ đã cọc</span>
                  <span>-{formatVnd(quickBillCalc.depositVnd)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs text-slate-300">
                <span>Ship toàn quốc</span>
                <span>+{formatVnd(quickBillCalc.shipVnd)}</span>
              </div>
              <div className="flex items-baseline justify-between border-t border-white/15 pt-2">
                <span className="text-sm font-bold">Tổng thanh toán</span>
                <span className="text-xl font-extrabold text-amber-300">
                  {formatVnd(quickBillCalc.finalTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyQuickBill}
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer"
            >
              Copy tin nhắn báo đơn
            </button>
          </div>

          {/* Danh sách đơn đã chốt từ bình luận (nếu có) */}
          {reportList.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                  Đơn chốt từ bình luận ({reportSummary.customers} khách ·{" "}
                  {formatVnd(reportSummary.totalMoney)})
                </span>
                <button
                  type="button"
                  onClick={handleCopyAllBills}
                  className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Copy tất cả
                </button>
              </div>
              {reportList.map((d) => {
                const st = getDepositStatus(d);
                const isPaid = st === "deposited";
                const isPending = st === "pending";
                const items = getOrderItems(d);
                const total = getOrderTotal(d);
                const deposited = Number(d.deposit_amount) || 0;
                const remain = Math.max(0, total - deposited);

                return (
                  <div
                    key={d.unique_id}
                    className={`rounded-2xl border border-l-4 p-3 space-y-2 ${
                      isPaid
                        ? "border-emerald-200 border-l-emerald-500 bg-emerald-50/60"
                        : isPending
                          ? "border-amber-200 border-l-amber-500 bg-amber-50/70"
                          : "border-slate-200 border-l-blue-500 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="text-[15px] font-semibold text-slate-900 break-words">
                            {d.nickname || `@${d.unique_id}`}
                          </span>
                          <span className="text-xs text-slate-400 break-all">@{d.unique_id}</span>
                        </div>
                        <span
                          className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            isPaid
                              ? "bg-emerald-100 text-emerald-800"
                              : isPending
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {isPaid
                            ? "✓ Đã cọc · Hợp lệ"
                            : isPending
                              ? "Chờ cọc · Chưa hợp lệ"
                              : "Chưa cọc"}
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-base font-extrabold text-blue-700">
                          {formatVnd(total)}
                        </div>
                        <div className="text-[11px] text-slate-500">{items.length} món</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {items.map((it, idx) => (
                        <span
                          key={it.id || idx}
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700"
                        >
                          Mã {it.code} · {formatShortVnd(it.price)}
                        </span>
                      ))}
                    </div>

                    {deposited > 0 && (
                      <div className="text-xs font-semibold text-emerald-800">
                        Đã cọc: {formatVnd(deposited)} · Còn lại: {formatVnd(remain)}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-black/5">
                      <button
                        type="button"
                        onClick={() => handleCopyBill(d)}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        Copy báo đơn
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTarget({ ...d, deposit_status: st });
                          setManualCode("");
                          setManualPrice(
                            flatConfig.enabled && flatPriceVnd > 0
                              ? String(flatPriceVnd / 1000)
                              : ""
                          );
                        }}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer px-1"
                      >
                        Sửa đơn
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : filter === "pending" || filter === "paid" ? (
        <div className="space-y-2">
          {customerListByFilter.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              {filter === "pending" ? (
                <>
                  Chưa có khách nào đang <strong>Chờ cọc</strong>.
                </>
              ) : (
                <>
                  Chưa có khách nào được tick <strong>Đã cọc</strong>.
                </>
              )}
            </div>
          ) : (
            customerListByFilter.map((d) => {
              const st = getDepositStatus(d);
              const isPending = st === "pending";
              const isPaid = st === "deposited";
              const items = getOrderItems(d);
              const total = getOrderTotal(d);

              return (
                <div
                  key={d.unique_id}
                  className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-2xl border border-l-4 px-3 py-2.5 ${
                    isPaid
                      ? "border-emerald-200 border-l-emerald-500 bg-emerald-50/70"
                      : "border-amber-200 border-l-amber-500 bg-amber-50/75"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span className="text-[15px] font-semibold text-slate-900 break-words">
                        {d.nickname || `@${d.unique_id}`}
                      </span>
                      <span className="text-xs text-slate-400 break-all">@{d.unique_id}</span>
                    </div>

                    {/* Order total summary */}
                    {items.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">
                          {items.length} món · Tổng {formatVnd(total)}
                        </span>
                        <span className="text-xs text-slate-600 break-words">
                          ({items.map((it) => `${it.code}:${formatShortVnd(it.price)}`).join(", ")})
                        </span>
                      </div>
                    )}

                    <div
                      className={`mt-1 text-xs font-semibold ${
                        isPaid ? "text-emerald-800" : "text-amber-800"
                      }`}
                    >
                      {isPaid
                        ? d.deposit_amount > 0
                          ? `Đã cọc ${formatVnd(d.deposit_amount)}${
                              total > d.deposit_amount
                                ? ` · Còn ${formatVnd(total - d.deposit_amount)}`
                                : ""
                            }`
                          : "Đã cọc · Đơn hợp lệ"
                        : "Chờ cọc · Đơn chưa hợp lệ"}
                    </div>

                    {d.note && (
                      <div
                        className={`mt-0.5 text-xs ${
                          isPaid ? "text-emerald-700" : "text-amber-800"
                        }`}
                      >
                        Ghi chú: {d.note}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:flex-col sm:items-end gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t border-black/5 sm:border-0">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openQuickBillForCustomer(d)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 cursor-pointer"
                      >
                        Báo đơn
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = isPending ? "none" : "pending";
                          saveDepositChange({
                            uniqueId: d.unique_id,
                            nickname: d.nickname,
                            depositStatus: next,
                          });
                          showToast(
                            next === "pending"
                              ? `Chuyển @${d.unique_id} sang Chờ cọc`
                              : `Đã bỏ Chờ cọc @${d.unique_id}`
                          );
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isPending
                            ? "border-amber-500 bg-amber-500 text-white"
                            : "border-amber-300 bg-white text-amber-700 hover:bg-amber-50"
                        }`}
                      >
                        Chờ cọc
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = isPaid ? "none" : "deposited";
                          saveDepositChange({
                            uniqueId: d.unique_id,
                            nickname: d.nickname,
                            depositStatus: next,
                          });
                          showToast(
                            next === "deposited"
                              ? `Đã tick Đã cọc cho @${d.unique_id}`
                              : `Đã bỏ Đã cọc @${d.unique_id}`
                          );
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isPaid
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {isPaid ? "✓ Đã cọc" : "Đã cọc"}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDetailTarget({ ...d, deposit_status: st });
                        setManualCode("");
                        setManualPrice(
                          flatConfig.enabled && flatPriceVnd > 0 ? String(flatPriceVnd / 1000) : ""
                        );
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer px-1"
                    >
                      Chi tiết
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredComments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              {comments.length === 0 ? (
                <>
                  Nhập <strong>@username</strong> đang bật live rồi bấm <strong>Kết nối</strong>.
                </>
              ) : (
                "Không có bình luận nào khớp từ khóa tìm kiếm."
              )}
            </div>
          ) : (
            filteredComments.map((c) => {
              const dep = getDepositInfo(c.uniqueId);
              const st = dep.deposit_status;
              const isPaid = st === "deposited";
              const isPending = st === "pending";
              const items = getOrderItems(dep);
              const total = getOrderTotal(dep);
              const isThisCommentClaimed = items.some((it) => it.commentId === c.id);
              const detected = detectItemFromComment(c.comment, flatConfig.enabled, flatPriceVnd);

              return (
                <div
                  key={c.id}
                  className={`flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 rounded-2xl border border-l-4 px-3 py-2.5 transition ${
                    isPaid
                      ? "border-emerald-200 border-l-emerald-500 bg-emerald-50/75"
                      : isPending
                        ? "border-amber-200 border-l-amber-500 bg-amber-50/80"
                        : "border-slate-200 border-l-slate-300 bg-white"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="text-[15px] font-semibold text-slate-900 truncate">
                        {c.nickname || `@${c.uniqueId}`}
                      </span>
                      <span className="text-xs text-slate-400 truncate">@{c.uniqueId}</span>
                      <span className="ml-auto text-[11px] text-slate-400 shrink-0">
                        {formatTime(c.timestamp)}
                      </span>
                    </div>

                    <div className="mt-1 text-sm text-slate-800 break-words leading-snug">
                      {c.comment}
                    </div>

                    {/* Customer Order Total + Status Badges */}
                    {(items.length > 0 || isPending) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {items.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setDetailTarget({
                                ...dep,
                                unique_id: c.uniqueId,
                                nickname: c.nickname || dep.nickname,
                                deposit_status: st,
                              });
                              setManualCode("");
                              setManualPrice(
                                flatConfig.enabled && flatPriceVnd > 0
                                  ? String(flatPriceVnd / 1000)
                                  : ""
                              );
                            }}
                            className="inline-flex items-center rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white cursor-pointer hover:bg-blue-700"
                          >
                            {items.length} món · Tổng {formatShortVnd(total)}
                          </button>
                        )}
                        {isPending && (
                          <span className="inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            Chờ cọc · Chưa hợp lệ
                          </span>
                        )}
                      </div>
                    )}

                    {dep.note && (
                      <div
                        className={`mt-1 text-xs font-medium ${
                          isPaid
                            ? "text-emerald-700"
                            : isPending
                              ? "text-amber-800"
                              : "text-slate-600"
                        }`}
                      >
                        Ghi chú: {dep.note}
                      </div>
                    )}
                  </div>

                  {/* Mobile-friendly bottom action row */}
                  <div className="flex items-center justify-between sm:flex-col sm:items-end gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t border-black/5 sm:border-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleQuickClaim(c, detected)}
                        className={`min-h-[34px] rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isThisCommentClaimed
                            ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                            : detected?.isSale
                              ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                        }`}
                      >
                        {isThisCommentClaimed
                          ? "✓ Đã chốt"
                          : detected?.isSale
                            ? `+ Sale ${formatShortVnd(detected.price)}`
                            : detected?.price
                              ? `+ Chốt ${formatShortVnd(detected.price)}`
                              : "+ Chốt"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = isPending ? "none" : "pending";
                          saveDepositChange({
                            uniqueId: c.uniqueId,
                            nickname: c.nickname,
                            depositStatus: next,
                          });
                          showToast(
                            next === "pending"
                              ? `Đã đánh dấu Chờ cọc @${c.uniqueId}`
                              : `Đã bỏ Chờ cọc @${c.uniqueId}`
                          );
                        }}
                        className={`min-h-[34px] rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isPending
                            ? "border-amber-500 bg-amber-500 text-white shadow-xs"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
                        }`}
                      >
                        Chờ cọc
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = isPaid ? "none" : "deposited";
                          saveDepositChange({
                            uniqueId: c.uniqueId,
                            nickname: c.nickname,
                            depositStatus: next,
                          });
                          showToast(
                            next === "deposited"
                              ? `Đã tick Đã cọc cho @${c.uniqueId}`
                              : `Đã bỏ Đã cọc @${c.uniqueId}`
                          );
                        }}
                        className={`min-h-[34px] rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isPaid
                            ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                        }`}
                      >
                        {isPaid ? "✓ Đã cọc" : "Đã cọc"}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setDetailTarget({
                          ...dep,
                          unique_id: c.uniqueId,
                          nickname: c.nickname || dep.nickname,
                          deposit_status: st,
                        });
                        setManualCode("");
                        setManualPrice(
                          flatConfig.enabled && flatPriceVnd > 0 ? String(flatPriceVnd / 1000) : ""
                        );
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer px-1"
                    >
                      Chi tiết
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Order Detail, Items & Deposit Status Modal */}
      {detailTarget && liveDetailData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailTarget(null);
          }}
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {detailTarget.nickname || `@${detailTarget.unique_id}`}
                </h3>
                <p className="text-xs text-slate-400">@{detailTarget.unique_id}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="text-slate-400 hover:text-slate-700 text-lg cursor-pointer px-1"
              >
                ✕
              </button>
            </div>

            {/* Order Items & Total Box */}
            <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  Các món đã chốt ({getOrderItems(liveDetailData).length} món)
                </span>
                <span className="text-sm font-extrabold text-blue-700">
                  Tổng: {formatVnd(getOrderTotal(liveDetailData))}
                </span>
              </div>

              {getOrderItems(liveDetailData).length === 0 ? (
                <p className="text-xs text-slate-400">Chưa chốt món nào. Thêm nhanh bên dưới:</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {getOrderItems(liveDetailData).map((it, idx) => (
                    <div
                      key={it.id || idx}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs border border-slate-200/80"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-slate-800">
                          #{idx + 1} · Mã {it.code}
                        </span>
                        {it.comment && it.comment !== it.code && (
                          <span className="ml-1.5 text-slate-400 truncate">({it.comment})</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <strong className="text-blue-700">{formatVnd(it.price)}</strong>
                        <button
                          type="button"
                          onClick={() => {
                            const nextItems = getOrderItems(liveDetailData).filter(
                              (x) => x.id !== it.id
                            );
                            saveDepositChange({
                              uniqueId: liveDetailData.unique_id,
                              nickname: liveDetailData.nickname,
                              orderItems: nextItems,
                            });
                          }}
                          className="text-slate-400 hover:text-red-600 font-bold cursor-pointer"
                          title="Xóa món này"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Manual Add Item Row */}
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => {
                    const val = e.target.value;
                    setManualCode(val);
                    if (!flatConfig.enabled) {
                      setManualPrice(val);
                    }
                  }}
                  placeholder="Mã (VD: 65)"
                  className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                  placeholder="Giá (VD: 65k)"
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    const price = parseSmartPrice(manualPrice || manualCode);
                    if (!price) {
                      showToast("Nhập mã hoặc giá tiền (VD: 65).");
                      return;
                    }
                    const newItem = {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      code: manualCode.trim() || formatShortVnd(price),
                      price,
                      comment: "",
                      ts: Date.now(),
                    };
                    const nextItems = [...getOrderItems(liveDetailData), newItem];
                    const nextStatus =
                      liveDetailData.deposit_status === "none"
                        ? "pending"
                        : liveDetailData.deposit_status;
                    saveDepositChange({
                      uniqueId: liveDetailData.unique_id,
                      nickname: liveDetailData.nickname,
                      depositStatus: nextStatus,
                      orderItems: nextItems,
                    });
                    setManualCode("");
                    setManualPrice(
                      flatConfig.enabled && flatPriceVnd > 0 ? String(flatPriceVnd / 1000) : ""
                    );
                  }}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer shrink-0"
                >
                  + Thêm
                </button>
              </div>

              {getOrderItems(liveDetailData).length > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-blue-100">
                  <button
                    type="button"
                    onClick={() => handleCopyBill(liveDetailData)}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Copy báo đơn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm("Xóa toàn bộ các món đã chốt của khách này?")) return;
                      saveDepositChange({
                        uniqueId: liveDetailData.unique_id,
                        nickname: liveDetailData.nickname,
                        orderItems: [],
                      });
                    }}
                    className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                  >
                    Xóa hết món
                  </button>
                </div>
              )}
            </div>

            {/* Deposit Status + Amount + Note Form */}
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                await saveDepositChange({
                  uniqueId: detailTarget.unique_id,
                  nickname: detailTarget.nickname,
                  depositStatus: detailTarget.deposit_status || "none",
                  amount: detailTarget.deposit_amount,
                  note: detailTarget.note,
                });
                setDetailTarget(null);
                showToast("Đã lưu thông tin khách.");
              }}
            >
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Trạng thái khách
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: "none", label: "Đang cmt", cls: "border-slate-700 bg-slate-700 text-white" },
                    { id: "pending", label: "Chờ cọc", cls: "border-amber-500 bg-amber-500 text-white" },
                    { id: "deposited", label: "Đã cọc", cls: "border-emerald-600 bg-emerald-600 text-white" },
                  ].map((opt) => {
                    const active = (detailTarget.deposit_status || "none") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDetailTarget((prev) => ({
                            ...prev,
                            deposit_status: opt.id,
                            is_deposited: opt.id === "deposited",
                          }))
                        }
                        className={`rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                          active
                            ? opt.cls
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Số tiền đã cọc (VNĐ, tùy chọn)
                </label>
                <input
                  type="text"
                  value={detailTarget.deposit_amount || ""}
                  onChange={(e) =>
                    setDetailTarget((prev) => ({ ...prev, deposit_amount: e.target.value }))
                  }
                  placeholder="VD: 50 hoặc 50k"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Ghi chú (SĐT / Địa chỉ / Đã CK...)
                </label>
                <input
                  type="text"
                  value={detailTarget.note || ""}
                  onChange={(e) => setDetailTarget((prev) => ({ ...prev, note: e.target.value }))}
                  placeholder="VD: 0901xxx - Freeship"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
              >
                Lưu thông tin
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
