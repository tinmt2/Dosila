import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

export default function LoginScreen({ onSignIn, onSignUp }) {
  const [mode, setMode] = useState("signin"); // signin | signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg("");
    const cleanEmail = email.trim();
    if (!cleanEmail || password.length < 6) {
      setErrorMsg("Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        await onSignIn(cleanEmail, password);
      } else {
        await onSignUp(cleanEmail, password);
      }
    } catch (err) {
      setErrorMsg(err?.message || "Không thể xử lý yêu cầu, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
      className="relative flex min-h-dvh w-full bg-white text-slate-900 overflow-hidden"
    >
      {/* Desktop Left Editorial Brand Panel */}
      <div className="relative hidden lg:flex lg:w-[46%] flex-col justify-between overflow-hidden bg-[#0b1120] p-12 text-white">
        {/* Subtle ambient radial glow & architectural grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, rgba(59, 130, 246, 0.45), transparent 50%), radial-gradient(circle at 80% 85%, rgba(99, 102, 241, 0.35), transparent 50%)",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-lg font-extrabold text-white shadow-lg shadow-blue-500/30">
            D
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-tight leading-none">Dosila</div>
            <div className="mt-1 text-xs font-medium text-slate-400">Admin Workspace</div>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h2 className="text-4xl font-extrabold tracking-tight leading-[1.15] text-white">
            Quản lý shop đồ si gọn gàng trên một màn hình.
          </h2>
          <p className="text-sm leading-relaxed text-slate-400">
            Chụp ảnh gắn thông số, theo dõi từng kiện hàng, quản lý khách &amp; báo đơn TikTok Live,
            cập nhật doanh thu và lãi ròng theo thời gian thực.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              { title: "Kho hàng", desc: "Ảnh & số đo" },
              { title: "Đơn & Khách", desc: "Báo đơn 1 chạm" },
              { title: "Doanh thu", desc: "Lãi ròng từng kiện" },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 backdrop-blur-sm"
              >
                <div className="text-xs font-bold text-white">{item.title}</div>
                <div className="mt-1 text-[11px] text-slate-400">{item.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500">
          <span>Dosila Studio</span>
          <a
            href="/shop"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-300 hover:text-white transition"
          >
            Trang trưng bày khách xem ↗
          </a>
        </div>
      </div>

      {/* Right / Mobile Fullscreen Form Surface */}
      <div className="relative flex flex-1 flex-col items-center justify-center px-5 py-10 sm:px-8 bg-[#f8fafc] lg:bg-white">
        {/* Subtle top ambient light on mobile */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-72 lg:hidden"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(37, 99, 235, 0.12), transparent 70%)",
          }}
        />

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 w-full max-w-[400px]"
        >
          {/* Mobile Brand Header */}
          <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-slate-900 to-blue-600 text-xl font-extrabold text-white shadow-lg shadow-blue-600/20 lg:hidden">
              D
            </div>
            <h1 className="text-2xl md:text-[28px] font-extrabold tracking-tight text-slate-900">
              {mode === "signin" ? "Chào mừng trở lại" : "Tạo tài khoản shop"}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === "signin"
                ? "Đăng nhập để quản lý kho áo, đơn hàng và doanh thu Dosila."
                : "Tạo tài khoản quản trị riêng cho shop đồ si của bạn."}
            </p>
          </div>

          {/* Card container on mobile, clean borderless on desktop */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl shadow-slate-900/[0.04] lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
            {/* Segmented Mode Switcher */}
            <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              {[
                { id: "signin", label: "Đăng nhập" },
                { id: "signup", label: "Tạo tài khoản" },
              ].map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setErrorMsg("");
                    }}
                    className={`relative rounded-lg py-2 text-xs md:text-sm font-bold transition-colors cursor-pointer ${
                      active ? "text-slate-900" : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="loginModePill"
                        transition={{ type: "spring", stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="loginEmail"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  Email chủ shop
                </label>
                <input
                  id="loginEmail"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-base md:text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="loginPassword"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-500"
                  >
                    Mật khẩu
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {showPass ? "Ẩn" : "Hiện"}
                  </button>
                </div>
                <input
                  id="loginPassword"
                  type={showPass ? "text" : "password"}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu (tối thiểu 6 ký tự)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-base md:text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10"
                />
              </div>

              <AnimatePresence>
                {errorMsg && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  >
                    {errorMsg}
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                whileTap={{ scale: 0.985 }}
                type="submit"
                disabled={busy}
                className="mt-2 w-full rounded-xl bg-gradient-to-r from-slate-900 via-slate-900 to-blue-700 py-3.5 text-sm font-bold text-white shadow-lg shadow-slate-900/15 transition hover:shadow-xl hover:shadow-blue-700/20 disabled:opacity-55 cursor-pointer"
              >
                {busy
                  ? "Đang xử lý..."
                  : mode === "signin"
                    ? "Đăng nhập vào Dosila"
                    : "Tạo tài khoản mới"}
              </motion.button>
            </form>
          </div>

          <div className="mt-6 flex items-center justify-center lg:justify-start">
            <a
              href="/shop"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 transition"
            >
              Xem trang trưng bày sản phẩm →
            </a>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
