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
  if (dep.deposit_status === "pending" || dep.deposit_status === "deposited" || dep.deposit_status === "none") {
    return dep.deposit_status;
  }
  return dep.is_deposited ? "deposited" : "none";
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

export default function TikTokLiveView({ user, showToast }) {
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

  const [filter, setFilter] = useState("all"); // all | unpaid | paid | customers
  const [search, setSearch] = useState("");

  // Note modal state
  const [noteTarget, setNoteTarget] = useState(null); // { unique_id, nickname, is_deposited, deposit_amount, note }

  // Persist local fallback whenever accounts/deposits change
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
          nextMap[normalizeUsername(r.unique_id)] = r;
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
        deposit_amount: amount !== undefined ? parsePrice(amount) : prev.deposit_amount || 0,
        note: note !== undefined ? String(note).trim() : prev.note || "",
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
              [key]: { ...saved, deposit_status: getDepositStatus(saved) },
            }));
          }
        } catch (err) {
          console.warn("Lưu Supabase lỗi (đã lưu tạm trên máy):", err.message);
          if (!supabaseReadyRef.current) {
            showToast("Đã lưu tạm trên máy. Chạy file supabase_live.sql trên Supabase để đồng bộ.");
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
        setComments((prev) => [
          {
            id: msg.id || `${Date.now()}-${Math.random()}`,
            uniqueId: normalizeUsername(msg.uniqueId),
            nickname: msg.nickname || msg.uniqueId,
            comment: msg.comment || "",
            timestamp: msg.timestamp || Date.now(),
          },
          ...prev.slice(0, MAX_COMMENTS - 1),
        ]);
      });

      sock.on("deposit-updated", (dep) => {
        if (!dep || !dep.unique_id) return;
        setDepositsMap((m) => ({ ...m, [normalizeUsername(dep.unique_id)]: dep }));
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
    let none = 0;
    let pending = 0;
    let paid = 0;
    comments.forEach((c) => {
      const st = getDepositStatus(depositsMap[c.uniqueId]);
      if (st === "deposited") paid++;
      else if (st === "pending") pending++;
      else none++;
    });
    const allDeps = Object.values(depositsMap);
    const pendingCustomers = allDeps.filter((d) => getDepositStatus(d) === "pending").length;
    const paidCustomers = allDeps.filter((d) => getDepositStatus(d) === "deposited").length;
    return { all: comments.length, none, pending, paid, pendingCustomers, paidCustomers };
  }, [comments, depositsMap]);

  const filteredComments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return comments.filter((c) => {
      const dep = depositsMap[c.uniqueId];
      const st = getDepositStatus(dep);
      if (filter === "paid" && st !== "deposited") return false;
      if (filter === "pending" && st !== "pending") return false;
      if (filter === "none" && st !== "none") return false;
      if (q) {
        const hay = `${c.uniqueId} ${c.nickname} ${c.comment} ${dep?.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [comments, depositsMap, filter, search]);

  const customerListByFilter = useMemo(() => {
    if (filter !== "pending_customers" && filter !== "paid_customers") return [];
    const targetStatus = filter === "pending_customers" ? "pending" : "deposited";
    const q = search.trim().toLowerCase();
    return Object.values(depositsMap)
      .filter((d) => getDepositStatus(d) === targetStatus)
      .filter((d) => {
        if (!q) return true;
        return `${d.unique_id} ${d.nickname} ${d.note || ""}`.toLowerCase().includes(q);
      })
      .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
  }, [depositsMap, filter, search]);

  const isLiveActive = status === "connected" || status === "connecting";

  const statusBadgeClass =
    status === "connected"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : status === "connecting"
        ? "bg-amber-50 text-amber-700 border-amber-200"
        : status === "error"
          ? "bg-red-50 text-red-700 border-red-200"
          : "bg-slate-100 text-slate-600 border-slate-200";

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-3 pb-24 md:px-8 md:py-6 md:pb-10">
      {/* Compact Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg md:text-2xl font-extrabold text-slate-900">TikTok Live</h2>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-bold ${statusBadgeClass}`}
        >
          {statusText}
          {status === "connected" && viewerCount > 0 ? ` · ${viewerCount} xem` : ""}
        </span>
      </div>

      {/* Compact Connect Card */}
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

        {/* Saved Accounts (only shown when user has saved at least 1 nick) */}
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
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {[
            { id: "all", label: `Tất cả (${counts.all})`, activeCls: "bg-blue-600 text-white" },
            { id: "pending", label: `Chờ cọc (${counts.pending})`, activeCls: "bg-amber-500 text-white" },
            { id: "paid", label: `Đã cọc (${counts.paid})`, activeCls: "bg-emerald-600 text-white" },
            { id: "none", label: `Đang cmt (${counts.none})`, activeCls: "bg-slate-700 text-white" },
            { id: "pending_customers", label: `DS Chờ cọc (${counts.pendingCustomers})`, activeCls: "bg-amber-600 text-white" },
            { id: "paid_customers", label: `DS Đã cọc (${counts.paidCustomers})`, activeCls: "bg-emerald-700 text-white" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilter(p.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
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
              showToast("Đã dọn màn hình (danh sách Chờ cọc & Đã cọc vẫn giữ nguyên).");
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            Dọn
          </button>
        </div>
      </div>

      {/* Comment Feed or Customer Lists (DS Chờ cọc / DS Đã cọc) */}
      {filter === "pending_customers" || filter === "paid_customers" ? (
        <div className="space-y-2">
          {customerListByFilter.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              {filter === "pending_customers" ? (
                <>Chưa có khách nào đang <strong>Chờ cọc</strong>.</>
              ) : (
                <>Chưa có khách nào được tick <strong>Đã cọc</strong>.</>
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
                  className={`flex items-center justify-between gap-2.5 rounded-2xl border border-l-4 px-3 py-2.5 ${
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
                    <div
                      className={`mt-0.5 text-xs font-semibold ${
                        isPaid ? "text-emerald-800" : "text-amber-800"
                      }`}
                    >
                      {isPaid
                        ? d.deposit_amount > 0
                          ? `Đã cọc · ${formatVnd(d.deposit_amount)}`
                          : "Đã cọc · Đơn hợp lệ"
                        : "Chờ cọc · Đơn chưa hợp lệ"}
                      {d.last_host_username ? ` · Live @${d.last_host_username}` : ""}
                    </div>
                    {d.note && (
                      <div
                        className={`mt-1 text-xs ${
                          isPaid ? "text-emerald-700" : "text-amber-800"
                        }`}
                      >
                        Ghi chú: {d.note}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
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
                      onClick={() => setNoteTarget({ ...d, deposit_status: st })}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Sửa ghi chú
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
                "Không có bình luận nào khớp bộ lọc hiện tại."
              )}
            </div>
          ) : (
            filteredComments.map((c) => {
              const dep = getDepositInfo(c.uniqueId);
              const st = dep.deposit_status;
              const isPaid = st === "deposited";
              const isPending = st === "pending";
              const amtLabel =
                dep.deposit_amount > 0 ? ` · ${formatShortVnd(dep.deposit_amount)}` : "";

              return (
                <div
                  key={c.id}
                  className={`flex items-start justify-between gap-2.5 rounded-2xl border border-l-4 px-3 py-2.5 transition ${
                    isPaid
                      ? "border-emerald-200 border-l-emerald-500 bg-emerald-50/75"
                      : isPending
                        ? "border-amber-200 border-l-amber-500 bg-amber-50/80"
                        : "border-slate-200 border-l-slate-300 bg-white"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span className="text-[15px] font-semibold text-slate-900 break-words">
                        {c.nickname || `@${c.uniqueId}`}
                      </span>
                      <span className="text-xs text-slate-400 break-all">@{c.uniqueId}</span>
                      <span className="ml-auto text-[11px] text-slate-400">
                        {formatTime(c.timestamp)}
                      </span>
                    </div>
                    <div className="mt-1 text-sm text-slate-800 break-words leading-snug">
                      {c.comment}
                    </div>
                    {isPending && (
                      <div className="mt-1 inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        Chờ cọc · Đơn chưa hợp lệ
                      </div>
                    )}
                    {dep.note && (
                      <div
                        className={`mt-1 text-xs font-medium ${
                          isPaid ? "text-emerald-700" : isPending ? "text-amber-800" : "text-slate-600"
                        }`}
                      >
                        Ghi chú: {dep.note}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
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
                        {isPaid ? `✓ Đã cọc${amtLabel}` : "Đã cọc"}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setNoteTarget({
                          ...dep,
                          unique_id: c.uniqueId,
                          nickname: c.nickname || dep.nickname,
                          deposit_status: st,
                        })
                      }
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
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

      {/* Note & Deposit Status Modal */}
      {noteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNoteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {noteTarget.nickname || `@${noteTarget.unique_id}`}{" "}
                <span className="text-xs font-normal text-slate-400">@{noteTarget.unique_id}</span>
              </h3>
              <button
                type="button"
                onClick={() => setNoteTarget(null)}
                className="text-slate-400 hover:text-slate-700 text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form
              className="space-y-3.5"
              onSubmit={async (e) => {
                e.preventDefault();
                await saveDepositChange({
                  uniqueId: noteTarget.unique_id,
                  nickname: noteTarget.nickname,
                  depositStatus: noteTarget.deposit_status || "none",
                  amount: noteTarget.deposit_amount,
                  note: noteTarget.note,
                });
                setNoteTarget(null);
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
                    const active = (noteTarget.deposit_status || "none") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setNoteTarget((prev) => ({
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
                  Số tiền cọc (VNĐ, tùy chọn)
                </label>
                <input
                  type="text"
                  value={noteTarget.deposit_amount || ""}
                  onChange={(e) =>
                    setNoteTarget((prev) => ({ ...prev, deposit_amount: e.target.value }))
                  }
                  placeholder="VD: 50k hoặc 100k"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Ghi chú (SĐT / Mã áo / Đã CK...)
                </label>
                <input
                  type="text"
                  value={noteTarget.note || ""}
                  onChange={(e) => setNoteTarget((prev) => ({ ...prev, note: e.target.value }))}
                  placeholder="VD: 0901xxx - Chốt mã DS-0012"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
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
