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
const LS_QUICK_BILLS = "dosila_live_quick_bills_local";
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

function loadQuickBills() {
  try {
    return JSON.parse(localStorage.getItem(LS_QUICK_BILLS) || "{}");
  } catch {
    return {};
  }
}

export default function TikTokLiveView({ user, showToast, onSaveLiveBill, onSyncLiveDeposit }) {
  const socketRef = useRef(null);
  const keepAliveRef = useRef(null);
  const supabaseReadyRef = useRef(false);

  const [usernameInput, setUsernameInput] = useState("");
  const [connectedUsername, setConnectedUsername] = useState("");
  const [status, setStatus] = useState("offline"); // offline | connecting | connected | error
  const [statusText, setStatusText] = useState("Chưa kết nối");
  const [viewerCount, setViewerCount] = useState(0);

  const [accounts, setAccounts] = useState(() => loadLocalAccounts());
  const [depositsMap, setDepositsMap] = useState(() => loadLocalDeposits());
  const [comments, setComments] = useState([]);

  const [filter, setFilter] = useState("all"); // all | pending | paid
  const [search, setSearch] = useState("");

  // Note Modal state
  const [detailTarget, setDetailTarget] = useState(null);

  // Per-customer Quick Bill Modal state (persisted per unique_id)
  const [quickBillsMap, setQuickBillsMap] = useState(() => loadQuickBills());
  const [billModalUser, setBillModalUser] = useState(null); // { unique_id, nickname }
  const [billFlatQty, setBillFlatQty] = useState("");
  const [billFlatPrice, setBillFlatPrice] = useState("59");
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
      localStorage.setItem(LS_QUICK_BILLS, JSON.stringify(quickBillsMap));
    } catch {}
  }, [quickBillsMap]);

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
        };
      }
      return {
        unique_id: key,
        nickname: key,
        is_deposited: false,
        deposit_status: "none",
        deposit_amount: 0,
        note: "",
      };
    },
    [depositsMap]
  );

  const saveDepositChange = useCallback(
    async ({ uniqueId, nickname, depositStatus, amount, note }) => {
      const key = normalizeUsername(uniqueId);
      if (!key) return;
      const prev = getDepositInfo(key);
      const nextStatus = depositStatus || prev.deposit_status || "none";
      const next = {
        unique_id: key,
        nickname: nickname || prev.nickname || key,
        deposit_status: nextStatus,
        is_deposited: nextStatus === "deposited",
        deposit_amount: amount !== undefined ? parseSmartPrice(amount) : prev.deposit_amount || 0,
        note: note !== undefined ? String(note).trim() : prev.note || "",
        last_host_username: connectedUsername || prev.last_host_username || "",
        updated_at: new Date().toISOString(),
      };

      setDepositsMap((m) => ({ ...m, [key]: next }));
      if (onSyncLiveDeposit) onSyncLiveDeposit(next);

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
    return { all: comments.length, pendingCustomers, paidCustomers };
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

  const persistCurrentQuickBill = useCallback(() => {
    if (!billModalUser) return;
    const key = normalizeUsername(billModalUser.unique_id);
    const savedBill = {
      flatQty: billFlatQty,
      flatPrice: billFlatPrice,
      otherRows: billOtherRows,
      deposit: billDeposit,
      ship: billShip,
      includeShip: billIncludeShip,
      totalQty: quickBillCalc.totalQty,
      goodsTotal: quickBillCalc.goodsTotal,
      finalTotal: quickBillCalc.finalTotal,
      updatedAt: Date.now(),
    };
    setQuickBillsMap((prev) => ({ ...prev, [key]: savedBill }));

    // Đồng bộ luôn số tiền cọc vào hồ sơ khách
    const depInfo = getDepositInfo(key);
    saveDepositChange({
      uniqueId: billModalUser.unique_id,
      nickname: billModalUser.nickname,
      amount: quickBillCalc.depositVnd,
    });

    // Đồng bộ sang tab Đơn hàng & Khách hàng
    if (onSaveLiveBill && quickBillCalc.totalQty > 0) {
      onSaveLiveBill({
        unique_id: key,
        nickname: billModalUser.nickname || depInfo.nickname || key,
        note: depInfo.note || "",
        flatQty: billFlatQty,
        flatPrice: billFlatPrice,
        otherRows: billOtherRows,
        includeShip: billIncludeShip,
        ship: billShip,
        totalQty: quickBillCalc.totalQty,
        goodsTotal: quickBillCalc.goodsTotal,
        depositVnd: quickBillCalc.depositVnd,
        shipVnd: quickBillCalc.shipVnd,
        finalTotal: quickBillCalc.finalTotal,
      });
    }
  }, [
    billModalUser,
    billFlatQty,
    billFlatPrice,
    billOtherRows,
    billDeposit,
    billShip,
    billIncludeShip,
    quickBillCalc,
    getDepositInfo,
    onSaveLiveBill,
    saveDepositChange,
  ]);

  const handleCopyQuickBill = useCallback(async () => {
    const c = quickBillCalc;
    if (c.totalQty === 0) {
      showToast("Nhập số lượng áo trước khi copy báo đơn.");
      return;
    }
    persistCurrentQuickBill();

    const customerLabel = billModalUser
      ? `${billModalUser.nickname || `@${billModalUser.unique_id}`} (@${billModalUser.unique_id})`
      : "";
    const lines = [];
    lines.push(
      customerLabel
        ? `Báo đơn ${customerLabel} (${c.totalQty} áo):`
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
      showToast("Đã lưu & copy tin nhắn báo đơn!");
    } catch {
      showToast("Đã lưu báo đơn (không copy được tự động).");
    }
  }, [billModalUser, persistCurrentQuickBill, quickBillCalc, showToast]);

  const openQuickBillForCustomer = useCallback(
    (d) => {
      const key = normalizeUsername(d.unique_id);
      const saved = quickBillsMap[key];
      setBillModalUser({ unique_id: key, nickname: d.nickname || key });
      if (saved) {
        setBillFlatQty(saved.flatQty ?? "");
        setBillFlatPrice(saved.flatPrice || "59");
        setBillOtherRows(
          Array.isArray(saved.otherRows) && saved.otherRows.length > 0
            ? saved.otherRows
            : [{ id: Date.now(), qty: "", price: "" }]
        );
        setBillDeposit(
          saved.deposit !== undefined && saved.deposit !== ""
            ? saved.deposit
            : d.deposit_amount > 0
              ? String(Math.round(d.deposit_amount / 1000))
              : ""
        );
        setBillShip(saved.ship ?? "25");
        setBillIncludeShip(saved.includeShip !== undefined ? saved.includeShip : true);
      } else {
        setBillDeposit(d.deposit_amount > 0 ? String(Math.round(d.deposit_amount / 1000)) : "");
        setBillFlatPrice("59");
        setBillFlatQty("");
        setBillOtherRows([{ id: Date.now(), qty: "", price: "" }]);
        setBillShip("25");
        setBillIncludeShip(true);
      }
    },
    [quickBillsMap]
  );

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
      </div>

      {/* Filters & Search */}
      <div className="mb-3 space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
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
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilter(p.id)}
              className={`rounded-xl px-1.5 py-2 text-[11px] sm:text-xs font-bold transition cursor-pointer truncate ${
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

      {/* Comment Feed or Customer Lists (Chờ cọc / Đã cọc) */}
      {filter === "pending" || filter === "paid" ? (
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

                    {/* Saved Quick Bill Summary */}
                    {quickBillsMap[d.unique_id]?.totalQty > 0 && (
                      <div className="mt-1">
                        <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-amber-300">
                          Báo đơn: {quickBillsMap[d.unique_id].totalQty} áo · Thanh toán{" "}
                          {formatVnd(quickBillsMap[d.unique_id].finalTotal)}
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
                          ? `Đã cọc ${formatVnd(d.deposit_amount)}`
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
                      onClick={() => setDetailTarget({ ...d, deposit_status: st })}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer px-1"
                    >
                      Ghi chú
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

                    {isPending && (
                      <div className="mt-1.5">
                        <span className="inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          Chờ cọc · Chưa hợp lệ
                        </span>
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
                    <div className="flex items-center gap-1.5">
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
                      onClick={() =>
                        setDetailTarget({
                          ...dep,
                          unique_id: c.uniqueId,
                          nickname: c.nickname || dep.nickname,
                          deposit_status: st,
                        })
                      }
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer px-1"
                    >
                      Ghi chú
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Per-Customer Quick Bill Modal */}
      {billModalUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBillModalUser(null);
          }}
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  Báo đơn: {billModalUser.nickname || `@${billModalUser.unique_id}`}
                </h3>
                <p className="text-xs text-slate-400">@{billModalUser.unique_id}</p>
              </div>
              <button
                type="button"
                onClick={() => setBillModalUser(null)}
                className="text-slate-400 hover:text-slate-700 text-lg cursor-pointer px-1"
              >
                ✕
              </button>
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

              {billOtherRows.map((row) => (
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

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  persistCurrentQuickBill();
                  setBillModalUser(null);
                  showToast("Đã lưu báo đơn!");
                }}
                className="rounded-xl border border-slate-300 bg-white py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Lưu báo đơn
              </button>
              <button
                type="button"
                onClick={handleCopyQuickBill}
                className="rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer"
              >
                Lưu &amp; Copy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Note & Deposit Status Modal */}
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
