// Lucian UX/UI Prompt #011 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#011
import React, { useEffect, useRef } from "react";
import "./lucian-011.css";

export default function RadialAddFab({
  onPickCamera,
  onPickGallery,
  onOpenNewBatch,
  onOpenExpense,
}) {
  const rootRef = useRef(null);
  const scrimRef = useRef(null);
  const actionsRef = useRef({
    onPickCamera,
    onPickGallery,
    onOpenNewBatch,
    onOpenExpense,
  });

  useEffect(() => {
    actionsRef.current = {
      onPickCamera,
      onPickGallery,
      onOpenNewBatch,
      onOpenExpense,
    };
  }, [onPickCamera, onPickGallery, onOpenNewBatch, onOpenExpense]);

  useEffect(() => {
    const root = rootRef.current;
    const scrim = scrimRef.current;
    if (!root) return;

    const fab = root.querySelector(".u011-fab");
    const items = Array.prototype.slice.call(root.querySelectorAll(".u011-it"));
    const note = root.querySelector(".u011-note");
    const noteT = root.querySelector(".u011-note span");
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let t = 0;

    function setOpen(v) {
      root.classList.toggle("is-open", v);
      if (scrim) scrim.classList.toggle("is-open", v);
      fab.setAttribute("aria-expanded", String(v));
      fab.setAttribute("aria-label", v ? "Đóng menu thêm áo" : "Thêm áo mới");
      items.forEach((it) => {
        it.tabIndex = v ? 0 : -1;
      });
      if (v) note.classList.remove("is-on");
    }

    setOpen(false);

    function onFabClick() {
      setOpen(!root.classList.contains("is-open"));
    }
    fab.addEventListener("click", onFabClick);

    const itemCleanups = items.map((it, i) => {
      function onItemClick() {
        const action = it.dataset.action;
        it.classList.remove("is-picked");
        void it.offsetWidth;
        it.classList.add("is-picked");

        // Trigger file inputs synchronously inside click so iOS Safari allows camera/gallery
        if (action === "camera") {
          actionsRef.current.onPickCamera?.();
        } else if (action === "gallery") {
          actionsRef.current.onPickGallery?.();
        }

        clearTimeout(t);
        t = setTimeout(
          () => {
            if (!root.isConnected) return;
            setOpen(false);
            if (action === "batch") {
              actionsRef.current.onOpenNewBatch?.();
            } else if (action === "expense") {
              actionsRef.current.onOpenExpense?.();
            } else {
              noteT.textContent = it.dataset.done || "";
              note.classList.add("is-on");
              fab.focus({ preventScroll: true });
              t = setTimeout(() => {
                if (root.isConnected) note.classList.remove("is-on");
              }, 1800);
            }
          },
          rm ? 0 : 260
        );
      }

      function onItemKeyDown(e) {
        const d =
          e.key === "ArrowRight" || e.key === "ArrowDown"
            ? 1
            : e.key === "ArrowLeft" || e.key === "ArrowUp"
              ? -1
              : 0;
        if (d) {
          e.preventDefault();
          items[(i + d + items.length) % items.length].focus();
        }
      }

      it.addEventListener("click", onItemClick);
      it.addEventListener("keydown", onItemKeyDown);
      return () => {
        it.removeEventListener("click", onItemClick);
        it.removeEventListener("keydown", onItemKeyDown);
      };
    });

    function onRootKeyDown(e) {
      if (e.key === "Escape" && root.classList.contains("is-open")) {
        e.preventDefault();
        setOpen(false);
        fab.focus();
      }
    }
    root.addEventListener("keydown", onRootKeyDown);

    function onDocPointerDown(e) {
      if (root.isConnected && root.classList.contains("is-open") && !root.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onDocPointerDown);

    return () => {
      clearTimeout(t);
      fab.removeEventListener("click", onFabClick);
      root.removeEventListener("keydown", onRootKeyDown);
      document.removeEventListener("pointerdown", onDocPointerDown);
      itemCleanups.forEach((fn) => fn());
    };
  }, []);

  return (
    <>
      <div ref={scrimRef} className="u011-scrim" aria-hidden="true" />
      <div className="u011-dock">
        <div ref={rootRef} className="ux u011">
          <span className="u011-halo" aria-hidden="true" />

          <button
            className="u011-it"
            type="button"
            data-action="camera"
            data-done="Đang mở camera chụp áo"
            style={{
              "--i": 0,
              "--x": "-108px",
              "--y": "-30px",
              "--c": "linear-gradient(140deg,#FF8A65,#FF5A6E)",
            }}
          >
            <i aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <rect x="3.5" y="6" width="17" height="13" rx="3" />
                <circle cx="12" cy="12.5" r="3.4" />
                <path d="M8.5 6l1.3-2h4.4l1.3 2" />
              </svg>
            </i>
            <span>Chụp áo</span>
          </button>

          <button
            className="u011-it"
            type="button"
            data-action="gallery"
            data-done="Đang mở thư viện ảnh"
            style={{
              "--i": 1,
              "--x": "-56px",
              "--y": "-98px",
              "--c": "linear-gradient(140deg,#5B8CFF,#3D6BFF)",
            }}
          >
            <i aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
                <circle cx="9" cy="10" r="1.5" />
                <path d="M20.5 15.5l-4.5-4.5-6.5 6.5" />
              </svg>
            </i>
            <span>Tải ảnh</span>
          </button>

          <button
            className="u011-it"
            type="button"
            data-action="batch"
            data-done="Mở nhập kiện hàng"
            style={{
              "--i": 2,
              "--x": "56px",
              "--y": "-98px",
              "--c": "linear-gradient(140deg,#22C3A6,#119C72)",
            }}
          >
            <i aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 3.5l8 4.5v8l-8 4.5-8-4.5v-8z" />
                <path d="M12 12l8-4M12 12v8.5M12 12L4 8" />
              </svg>
            </i>
            <span>Nhập kiện</span>
          </button>

          <button
            className="u011-it"
            type="button"
            data-action="expense"
            data-done="Mở ghi chi phí"
            style={{
              "--i": 3,
              "--x": "108px",
              "--y": "-30px",
              "--c": "linear-gradient(140deg,#FFC24B,#F59E0B)",
            }}
          >
            <i aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M5 4.5h14v10l-5 5H5z" />
                <path d="M14 19.5v-5h5M8.5 9h7M8.5 12.5h4" />
              </svg>
            </i>
            <span>Chi phí</span>
          </button>

          <button
            className="u011-fab"
            type="button"
            aria-expanded="false"
            aria-label="Thêm áo mới"
          >
            <svg viewBox="0 0 28 28" aria-hidden="true">
              <path d="M14 6v16M6 14h16" />
            </svg>
          </button>

          <p className="u011-note" role="status">
            <i aria-hidden="true" />
            <span />
          </p>
        </div>
      </div>
    </>
  );
}
