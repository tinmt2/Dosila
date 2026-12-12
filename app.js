(() => {
  const canvas = document.getElementById("editorCanvas");
  const ctx = canvas.getContext("2d");

  const appShell = document.getElementById("appShell");
  const stylePanel = document.getElementById("stylePanel");
  const imageInput = document.getElementById("imageInput");
  const cameraInput = document.getElementById("cameraInput");
  const dropZone = document.getElementById("dropZone");
  const emptyState = document.getElementById("emptyState");
  const canvasContainer = document.getElementById("canvasContainer");

  const lengthInput = document.getElementById("lengthInput");
  const widthInput = document.getElementById("widthInput");
  const priceInput = document.getElementById("priceInput");
  const noteInput = document.getElementById("noteInput");

  const scaleSlider = document.getElementById("scaleSlider");
  const scaleVal = document.getElementById("scaleVal");
  const bgOpacitySlider = document.getElementById("bgOpacitySlider");
  const bgOpacityVal = document.getElementById("bgOpacityVal");
  const formatSelect = document.getElementById("formatSelect");

  const lineColorPicker = document.getElementById("lineColorPicker");
  const priceColorPicker = document.getElementById("priceColorPicker");

  const resetPosBtn = document.getElementById("resetPosBtn");
  const copyBtn = document.getElementById("copyBtn");
  const shareBtn = document.getElementById("shareBtn");
  const downloadBtn = document.getElementById("downloadBtn");
  const mobileShareBtn = document.getElementById("mobileShareBtn");
  const mobileDownloadBtn = document.getElementById("mobileDownloadBtn");
  const toastEl = document.getElementById("toast");

  const supportsFileShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function";
  if (supportsFileShare) {
    shareBtn.classList.remove("hidden");
    mobileShareBtn.classList.remove("hidden");
  } else {
    mobileDownloadBtn.classList.remove("btn-secondary");
    mobileDownloadBtn.classList.add("btn-primary");
  }

  // On mobile, keep advanced style options collapsed by default so Dài/Rộng/Giá are front & center
  if (stylePanel && window.matchMedia("(max-width: 900px)").matches) {
    stylePanel.removeAttribute("open");
  }

  let loadedImage = null;
  let fileNameBase = "ao-thong-so";
  let imgRect = { x: 0, y: 0, w: 0, h: 0 };

  // Normalized coordinates (0..1) relative to canvas width/height
  const state = {
    mode: "arrows", // 'arrows' | 'card'
    outsideMargin: false,
    length: "70",
    width: "54",
    price: "250k",
    note: "",
    scale: 1.0,
    lineColor: "#111827",
    priceColor: "#ef4444",
    bgOpacity: 0.85,

    // Positions (normalized 0..1)
    lengthLine: { x1: 0.14, y1: 0.5, x2: 0.14, y2: 0.5 },
    widthLine: { x1: 0.5, y1: 0.93, x2: 0.5, y2: 0.93 },
    pricePos: { x: 0.84, y: 0.1 },
    cardPos: { x: 0.05, y: 0.72 },
  };

  // Hitboxes computed during render (in canvas pixel space)
  let hitboxes = [];
  let dragging = null; // { id, offsetX, offsetY, startLine }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 2400);
  }

  function updateCanvasLayout() {
    if (!loadedImage) return;
    const maxDim = 2200;
    let w = loadedImage.naturalWidth;
    let h = loadedImage.naturalHeight;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }

    if (state.outsideMargin && state.mode === "arrows") {
      const padLeft = Math.round(w * 0.16);
      const padBottom = Math.round(h * 0.11);
      const padTop = Math.round(h * 0.03);
      const padRight = Math.round(w * 0.03);
      canvas.width = w + padLeft + padRight;
      canvas.height = h + padTop + padBottom;
      imgRect = { x: padLeft, y: padTop, w, h };
    } else {
      canvas.width = w;
      canvas.height = h;
      imgRect = { x: 0, y: 0, w, h };
    }
  }

  function resetPositions() {
    state.lengthLine = { x1: 0.14, y1: 0.5, x2: 0.14, y2: 0.5 };
    state.widthLine = { x1: 0.5, y1: 0.93, x2: 0.5, y2: 0.93 };
    state.pricePos = { x: 0.84, y: 0.1 };
    state.cardPos = { x: 0.05, y: 0.72 };
    render();
  }

  async function loadImageFile(file) {
    if (!file) {
      showToast("Vui lòng chọn tệp hình ảnh hợp lệ.");
      return;
    }
    const isHeic = /\.(heic|heif)$/i.test(file.name || "") || /heic|heif/i.test(file.type || "");
    const isImageMime = file.type && file.type.startsWith("image/");
    const isImageExt = /\.(jpe?g|png|webp|gif|bmp|jfif|avif|svg|ico|heic|heif)$/i.test(file.name || "");
    if (!isImageMime && !isImageExt) {
      showToast("Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WebP, HEIC...).");
      return;
    }

    fileNameBase = (file.name || "ao-thong-so").replace(/\.[^/.]+$/, "") || "ao-thong-so";

    let blobToRead = file;
    if (isHeic) {
      if (typeof window.HeicTo !== "undefined") {
        showToast("Đang xử lý ảnh HEIC từ iPhone...");
        try {
          const isReallyHeic = await window.HeicTo.isHeic(file);
          if (isReallyHeic) {
            blobToRead = await window.HeicTo({
              blob: file,
              type: "image/jpeg",
              quality: 0.92,
            });
          }
        } catch (err) {
          console.error("HEIC convert error:", err);
          // Fallback: thử đọc trực tiếp phòng trường hợp file thực chất là JPG đổi đuôi
        }
      } else {
        showToast("Cần kết nối mạng để tự động đọc ảnh HEIC từ iPhone.");
      }
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        loadedImage = img;
        updateCanvasLayout();

        appShell.classList.add("has-image");
        if (window.DosilaNav && window.DosilaNav.switchTab) {
          window.DosilaNav.switchTab("editor");
        }
        emptyState.classList.add("hidden");
        canvasContainer.classList.remove("hidden");
        resetPosBtn.disabled = false;
        copyBtn.disabled = false;
        shareBtn.disabled = false;
        downloadBtn.disabled = false;
        mobileShareBtn.disabled = false;
        mobileDownloadBtn.disabled = false;
        const saveCloudBtn = document.getElementById("saveToCloudBtn");
        const mobileSaveCloudBtn = document.getElementById("mobileSaveCloudBtn");
        if (saveCloudBtn) saveCloudBtn.disabled = false;
        if (mobileSaveCloudBtn) mobileSaveCloudBtn.disabled = false;

        resetPositions();
        if (window.matchMedia("(max-width: 900px)").matches) {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      };
      img.onerror = () => {
        showToast("Không thể đọc tệp ảnh này. Vui lòng thử ảnh JPG hoặc PNG.");
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(blobToRead);
  }

  // Helper: rounded rect
  function drawRoundRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function getContrastText(hex) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.62 ? "#111827" : "#ffffff";
  }

  function drawArrowLine(p1, p2, label, idPrefix, baseUnit) {
    if (!label) return;
    ctx.save();

    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const fontSize = Math.max(20, Math.round(baseUnit * 0.04 * state.scale));
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    const textMetrics = ctx.measureText(label);
    const padX = fontSize * 0.55;
    const padY = fontSize * 0.32;
    const boxW = textMetrics.width + padX * 2;
    const boxH = fontSize + padY * 2;
    const bx = mx - boxW / 2;
    const by = my - boxH / 2;

    if (state.bgOpacity > 0.02) {
      ctx.shadowColor = "rgba(0,0,0,0.22)";
      ctx.shadowBlur = Math.max(6, baseUnit * 0.012);
      ctx.fillStyle = `rgba(17, 24, 39, ${state.bgOpacity})`;
      drawRoundRect(bx, by, boxW, boxH, boxH / 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    ctx.fillStyle = state.lineColor === "#111827" && state.bgOpacity > 0.4 ? "#ffffff" : state.lineColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, mx, my + fontSize * 0.03);

    hitboxes.push({ type: "rect", id: `${idPrefix}-move`, x: bx, y: by, w: boxW, h: boxH });
    ctx.restore();
  }

  function drawArrowHead(x, y, angle, len) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * Math.cos(angle - Math.PI / 6), y - len * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * Math.cos(angle + Math.PI / 6), y - len * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  }

  function drawPriceBadge(baseUnit) {
    const priceText = state.price.trim();
    const noteText = state.note.trim();
    if (!priceText && !noteText) return;

    const cx = state.pricePos.x * canvas.width;
    const cy = state.pricePos.y * canvas.height;

    const priceSize = Math.max(24, Math.round(baseUnit * 0.052 * state.scale));
    const noteSize = Math.max(14, Math.round(baseUnit * 0.026 * state.scale));

    ctx.save();
    ctx.font = `800 ${priceSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    const priceW = priceText ? ctx.measureText(priceText).width : 0;

    ctx.font = `600 ${noteSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    const noteW = noteText ? ctx.measureText(noteText).width : 0;

    const padX = priceSize * 0.55;
    const padY = priceSize * 0.34;
    const gap = priceText && noteText ? noteSize * 0.35 : 0;

    const boxW = Math.max(priceW, noteW) + padX * 2;
    const boxH = (priceText ? priceSize : 0) + (noteText ? noteSize : 0) + gap + padY * 2;
    const bx = cx - boxW / 2;
    const by = cy - boxH / 2;

    ctx.shadowColor = "rgba(0,0,0,0.38)";
    ctx.shadowBlur = Math.max(10, baseUnit * 0.02);
    ctx.shadowOffsetY = Math.max(4, baseUnit * 0.006);

    ctx.fillStyle = state.priceColor;
    drawRoundRect(bx, by, boxW, boxH, Math.max(12, priceSize * 0.32));
    ctx.fill();

    ctx.shadowColor = "transparent";
    const textColor = getContrastText(state.priceColor);
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    let curY = by + padY;
    if (priceText) {
      ctx.font = `800 ${priceSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.fillText(priceText, cx, curY);
      curY += priceSize + gap;
    }
    if (noteText) {
      ctx.font = `600 ${noteSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.globalAlpha = 0.92;
      ctx.fillText(noteText, cx, curY);
    }

    hitboxes.push({ type: "rect", id: "price", x: bx, y: by, w: boxW, h: boxH });
    ctx.restore();
  }

  function drawSummaryCard(baseUnit) {
    const lines = [];
    if (state.length.trim()) lines.push(`Dài: ${state.length.trim()} cm`);
    if (state.width.trim()) lines.push(`Rộng: ${state.width.trim()} cm`);
    if (state.note.trim()) lines.push(state.note.trim());

    const priceText = state.price.trim();
    if (lines.length === 0 && !priceText) return;

    const x = state.cardPos.x * canvas.width;
    const y = state.cardPos.y * canvas.height;

    const infoSize = Math.max(18, Math.round(baseUnit * 0.034 * state.scale));
    const priceSize = Math.max(24, Math.round(baseUnit * 0.048 * state.scale));
    const padX = infoSize * 0.8;
    const padY = infoSize * 0.65;
    const lineGap = infoSize * 0.4;

    ctx.save();
    let maxW = 0;
    ctx.font = `700 ${infoSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    for (const l of lines) {
      maxW = Math.max(maxW, ctx.measureText(l).width);
    }
    if (priceText) {
      ctx.font = `800 ${priceSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      maxW = Math.max(maxW, ctx.measureText(priceText).width);
    }

    const infoHeight = lines.length * infoSize + Math.max(0, lines.length - 1) * lineGap;
    const dividerGap = priceText && lines.length > 0 ? infoSize * 0.65 : 0;
    const boxW = maxW + padX * 2;
    const boxH = padY * 2 + infoHeight + dividerGap + (priceText ? priceSize : 0);

    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = Math.max(12, baseUnit * 0.022);
    ctx.shadowOffsetY = Math.max(4, baseUnit * 0.008);

    ctx.fillStyle = `rgba(17, 24, 39, ${Math.max(0.15, state.bgOpacity)})`;
    drawRoundRect(x, y, boxW, boxH, Math.max(14, infoSize * 0.55));
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.lineWidth = Math.max(2, baseUnit * 0.003);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    let curY = y + padY;

    if (priceText) {
      ctx.font = `800 ${priceSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.fillStyle = state.priceColor === "#111827" ? "#facc15" : state.priceColor;
      ctx.fillText(priceText, x + padX, curY);
      curY += priceSize + dividerGap;
    }

    ctx.font = `700 ${infoSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = state.lineColor === "#111827" ? "#ffffff" : state.lineColor;
    for (const l of lines) {
      ctx.fillText(l, x + padX, curY);
      curY += infoSize + lineGap;
    }

    hitboxes.push({ type: "rect", id: "card", x, y, w: boxW, h: boxH });
    ctx.restore();
  }

  function render() {
    if (!loadedImage) return;
    hitboxes = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Clean white background when outer margin is enabled
    if (state.outsideMargin && state.mode === "arrows") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.drawImage(loadedImage, imgRect.x, imgRect.y, imgRect.w, imgRect.h);

    const baseUnit = Math.min(imgRect.w, imgRect.h);

    if (state.mode === "arrows") {
      if (state.length.trim()) {
        const p1 = { x: state.lengthLine.x1 * canvas.width, y: state.lengthLine.y1 * canvas.height };
        const p2 = { x: state.lengthLine.x2 * canvas.width, y: state.lengthLine.y2 * canvas.height };
        drawArrowLine(p1, p2, `Dài ${state.length.trim()}cm`, "len", baseUnit);
      }
      if (state.width.trim()) {
        const p1 = { x: state.widthLine.x1 * canvas.width, y: state.widthLine.y1 * canvas.height };
        const p2 = { x: state.widthLine.x2 * canvas.width, y: state.widthLine.y2 * canvas.height };
        drawArrowLine(p1, p2, `Rộng ${state.width.trim()}cm`, "wid", baseUnit);
      }
      drawPriceBadge(baseUnit);
    } else {
      drawSummaryCard(baseUnit);
    }
  }

  // Pointer coordinate mapping
  function getCanvasCoords(evt) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (evt.clientX - rect.left) * scaleX,
      y: (evt.clientY - rect.top) * scaleY,
    };
  }

  function hitTest(x, y) {
    // Check in reverse order (top-most drawn element first)
    for (let i = hitboxes.length - 1; i >= 0; i--) {
      const h = hitboxes[i];
      if (h.type === "point") {
        const dist = Math.hypot(x - h.x, y - h.y);
        if (dist <= h.r) return h;
      } else if (h.type === "rect") {
        if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
          return h;
        }
      }
    }
    return null;
  }

  function clamp01(v) {
    return Math.max(0.02, Math.min(0.98, v));
  }

  canvas.addEventListener("pointerdown", (evt) => {
    if (!loadedImage) return;
    const pt = getCanvasCoords(evt);
    const hit = hitTest(pt.x, pt.y);
    if (!hit) return;

    canvas.setPointerCapture(evt.pointerId);
    canvas.style.cursor = "grabbing";

    if (hit.id === "price") {
      dragging = {
        id: "price",
        offsetX: pt.x - state.pricePos.x * canvas.width,
        offsetY: pt.y - state.pricePos.y * canvas.height,
      };
    } else if (hit.id === "card") {
      dragging = {
        id: "card",
        offsetX: pt.x - state.cardPos.x * canvas.width,
        offsetY: pt.y - state.cardPos.y * canvas.height,
      };
    } else if (hit.id.endsWith("-move")) {
      const key = hit.id.startsWith("len") ? "lengthLine" : "widthLine";
      dragging = {
        id: hit.id,
        key,
        startX: pt.x,
        startY: pt.y,
        orig: { ...state[key] },
      };
    } else if (hit.type === "point") {
      dragging = { id: hit.id };
    }
  });

  canvas.addEventListener("pointermove", (evt) => {
    if (!loadedImage) return;
    const pt = getCanvasCoords(evt);

    if (!dragging) {
      const hit = hitTest(pt.x, pt.y);
      canvas.style.cursor = hit ? (hit.type === "point" ? "move" : "grab") : "default";
      return;
    }

    if (dragging.id === "price") {
      state.pricePos.x = clamp01((pt.x - dragging.offsetX) / canvas.width);
      state.pricePos.y = clamp01((pt.y - dragging.offsetY) / canvas.height);
    } else if (dragging.id === "card") {
      state.cardPos.x = Math.max(0, Math.min(0.9, (pt.x - dragging.offsetX) / canvas.width));
      state.cardPos.y = Math.max(0, Math.min(0.9, (pt.y - dragging.offsetY) / canvas.height));
    } else if (dragging.id.endsWith("-move")) {
      const dx = (pt.x - dragging.startX) / canvas.width;
      const dy = (pt.y - dragging.startY) / canvas.height;
      const o = dragging.orig;
      state[dragging.key] = {
        x1: clamp01(o.x1 + dx),
        y1: clamp01(o.y1 + dy),
        x2: clamp01(o.x2 + dx),
        y2: clamp01(o.y2 + dy),
      };
    } else if (dragging.id === "len-p1") {
      state.lengthLine.x1 = clamp01(pt.x / canvas.width);
      state.lengthLine.y1 = clamp01(pt.y / canvas.height);
    } else if (dragging.id === "len-p2") {
      state.lengthLine.x2 = clamp01(pt.x / canvas.width);
      state.lengthLine.y2 = clamp01(pt.y / canvas.height);
    } else if (dragging.id === "wid-p1") {
      state.widthLine.x1 = clamp01(pt.x / canvas.width);
      state.widthLine.y1 = clamp01(pt.y / canvas.height);
    } else if (dragging.id === "wid-p2") {
      state.widthLine.x2 = clamp01(pt.x / canvas.width);
      state.widthLine.y2 = clamp01(pt.y / canvas.height);
    }

    render();
  });

  function stopDrag(evt) {
    if (dragging) {
      dragging = null;
      canvas.style.cursor = "default";
      try {
        canvas.releasePointerCapture(evt.pointerId);
      } catch (_) {}
    }
  }

  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);

  // Inputs bindings
  lengthInput.addEventListener("input", () => {
    state.length = lengthInput.value;
    render();
  });

  widthInput.addEventListener("input", () => {
    state.width = widthInput.value;
    render();
  });

  priceInput.addEventListener("input", () => {
    state.price = priceInput.value;
    render();
  });

  noteInput.addEventListener("input", () => {
    state.note = noteInput.value;
    render();
  });

  // Quick price suffix chips
  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const suffix = chip.dataset.suffix;
      const raw = priceInput.value.replace(/(k|\.000đ|đ)$/i, "").trim();
      if (raw) {
        priceInput.value = raw + suffix;
        state.price = priceInput.value;
        render();
      }
    });
  });

  // Mode switch
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.mode = btn.dataset.mode;
      updateCanvasLayout();
      resetPositions();
    });
  });

  // Sliders
  scaleSlider.addEventListener("input", () => {
    state.scale = Number(scaleSlider.value) / 100;
    scaleVal.textContent = `${scaleSlider.value}%`;
    render();
  });

  bgOpacitySlider.addEventListener("input", () => {
    state.bgOpacity = Number(bgOpacitySlider.value) / 100;
    bgOpacityVal.textContent = `${bgOpacitySlider.value}%`;
    render();
  });

  // Swatches
  function bindSwatches(containerId, picker, onChange) {
    const container = document.getElementById(containerId);
    const swatches = container.querySelectorAll(".swatch");
    swatches.forEach((sw) => {
      sw.addEventListener("click", () => {
        swatches.forEach((s) => s.classList.remove("active"));
        sw.classList.add("active");
        picker.value = sw.dataset.color;
        onChange(sw.dataset.color);
      });
    });
    picker.addEventListener("input", () => {
      swatches.forEach((s) => s.classList.remove("active"));
      onChange(picker.value);
    });
  }

  bindSwatches("lineColorSwatches", lineColorPicker, (color) => {
    state.lineColor = color;
    render();
  });

  bindSwatches("priceColorSwatches", priceColorPicker, (color) => {
    state.priceColor = color;
    render();
  });

  // File input + camera + drag/drop + paste
  imageInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      loadImageFile(e.target.files[0]);
      imageInput.value = "";
    }
  });

  cameraInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      loadImageFile(e.target.files[0]);
      cameraInput.value = "";
    }
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("drag-over");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) loadImageFile(file);
  });

  window.addEventListener("paste", (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          loadImageFile(file);
          showToast("Đã dán ảnh từ clipboard!");
          break;
        }
      }
    }
  });

  // Reset positions
  resetPosBtn.addEventListener("click", () => {
    resetPositions();
    showToast("Đã đặt lại vị trí các nhãn.");
  });

  // Share / Save to Photos (mobile Web Share API)
  async function handleShareImage() {
    if (!loadedImage) return;
    const mime = formatSelect.value;
    const ext = mime === "image/png" ? "png" : "jpg";
    const fileName = `${fileNameBase}-thong-so.${ext}`;
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.94));
      if (!blob) throw new Error("Không tạo được tệp ảnh");
      const file = new File([blob], fileName, { type: mime });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Lưu ảnh áo",
        });
      } else {
        handleDownloadImage();
      }
    } catch (err) {
      if (err && err.name !== "AbortError") {
        handleDownloadImage();
      }
    }
  }

  shareBtn.addEventListener("click", handleShareImage);
  mobileShareBtn.addEventListener("click", handleShareImage);

  // Download directly to device using Blob URL (more reliable on iOS/Android than dataURL)
  function handleDownloadImage() {
    if (!loadedImage) return;
    const mime = formatSelect.value;
    const ext = mime === "image/png" ? "png" : "jpg";
    const fileName = `${fileNameBase}-thong-so.${ext}`;
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          showToast("Không thể xuất ảnh, vui lòng thử lại.");
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`Đã tải xuống ${fileName}`);
      },
      mime,
      0.94
    );
  }

  downloadBtn.addEventListener("click", handleDownloadImage);
  mobileDownloadBtn.addEventListener("click", handleDownloadImage);

  // Copy to clipboard
  copyBtn.addEventListener("click", async () => {
    if (!loadedImage) return;
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Đã sao chép ảnh! Bạn có thể dán (Ctrl+V) vào Zalo/Facebook.");
    } catch (err) {
      showToast("Trình duyệt không hỗ trợ sao chép trực tiếp, hãy dùng nút Tải ảnh xuống.");
    }
  });
  // Expose clean editor API for shop-ui.js
  window.DosilaEditor = {
    getCanvas: () => canvas,
    hasImage: () => Boolean(loadedImage),
    getFields: () => ({
      length_cm: lengthInput.value.trim(),
      width_cm: widthInput.value.trim(),
      sell_price: priceInput.value.trim(),
      note: noteInput.value.trim(),
    }),
    showToast,
  };
})();
