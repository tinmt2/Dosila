import "dotenv/config";
import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import { TikTokLiveConnection, SignConfig, WebcastEvent } from "tiktok-live-connector";

const EULER_KEY = (process.env.EULERSTREAM_API_KEY || "").trim();
if (EULER_KEY) {
  SignConfig.apiKey = EULER_KEY;
  console.log("[EulerStream] Đã nạp EULERSTREAM_API_KEY.");
} else {
  console.warn("[EulerStream] Chưa có EULERSTREAM_API_KEY, đang dùng hạn mức công cộng.");
}

const app = express();
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

app.use(cors({ origin: ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN.split(",").map((s) => s.trim()) }));
app.use(express.json());

// Endpoint để kiểm tra và giữ server Render không ngủ trong lúc live
app.get("/", (_req, res) => {
  res.json({
    service: "dosila-tiktok-live-server",
    status: "ok",
    hasSignApiKey: Boolean(EULER_KEY),
    activeRooms: Array.from(activeRooms.keys()),
  });
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, ts: Date.now() });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN.split(",").map((s) => s.trim()),
    methods: ["GET", "POST"],
  },
});

// Map<username, { connection, connected, roomId, viewerCount, recentComments, graceTimer }>
const activeRooms = new Map();
const ROOM_GRACE_MS = 5 * 60 * 1000; // Giữ phòng live thêm 5 phút khi điện thoại tạm thoát ra ngoài
const MAX_RECENT_COMMENTS = 100;

function normalizeUsername(raw) {
  return String(raw || "").replace(/^@/, "").trim().toLowerCase();
}

function cancelGraceTimer(entry) {
  if (entry && entry.graceTimer) {
    clearTimeout(entry.graceTimer);
    entry.graceTimer = null;
  }
}

function cleanupRoomNow(username) {
  const roomSockets = io.sockets.adapter.rooms.get(username);
  if (!roomSockets || roomSockets.size === 0) {
    const entry = activeRooms.get(username);
    if (entry) {
      cancelGraceTimer(entry);
      try {
        entry.connection.disconnect();
      } catch (_) {}
      activeRooms.delete(username);
      console.log(`[Room ${username}] Đã ngắt kết nối (không còn người xem).`);
    }
  }
}

function scheduleRoomCleanup(username) {
  const roomSockets = io.sockets.adapter.rooms.get(username);
  if (roomSockets && roomSockets.size > 0) return;
  const entry = activeRooms.get(username);
  if (!entry) return;
  cancelGraceTimer(entry);
  console.log(`[Room ${username}] Không còn trình duyệt kết nối — giữ phòng thêm 5 phút chờ quay lại.`);
  entry.graceTimer = setTimeout(() => {
    cleanupRoomNow(username);
  }, ROOM_GRACE_MS);
}

function getOrCreateRoom(username) {
  if (activeRooms.has(username)) return activeRooms.get(username);

  const options = {};
  if (EULER_KEY) {
    options.signApiKey = EULER_KEY;
  }

  const connection = new TikTokLiveConnection(username, options);
  const entry = {
    connection,
    connected: false,
    roomId: null,
    viewerCount: 0,
    recentComments: [],
    graceTimer: null,
  };

  let loggedSampleChat = false;

  connection.on(WebcastEvent.CHAT, (data) => {
    const u = data.user || {};
    if (!loggedSampleChat) {
      loggedSampleChat = true;
      console.log("[Sample CHAT keys]", Object.keys(data), "user keys:", Object.keys(u));
    }

    const userId = String(data.userId || u.userId || "");
    const nickname = String(data.nickname || u.nickname || "").trim();
    const rawUniqueId = data.uniqueId || u.uniqueId || u.displayId || userId || nickname;
    const commentText =
      data.comment ||
      data.content ||
      data.text ||
      (data.emotes?.length ? "[Nhãn dán / Emote]" : "");

    const payload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      userId,
      uniqueId: normalizeUsername(rawUniqueId) || normalizeUsername(nickname) || "khach",
      nickname: nickname || rawUniqueId || "Khách",
      avatar: data.profilePictureUrl || u.profilePictureUrl || "",
      comment: String(commentText || ""),
      hostUsername: username,
      timestamp: Date.now(),
    };

    // Lưu đệm 100 bình luận gần nhất để gửi bù khi điện thoại quay lại
    entry.recentComments.unshift(payload);
    if (entry.recentComments.length > MAX_RECENT_COMMENTS) {
      entry.recentComments.length = MAX_RECENT_COMMENTS;
    }

    io.to(username).emit("new-comment", payload);
  });

  connection.on(WebcastEvent.ROOM_USER, (data) => {
    entry.viewerCount = Number(data.viewerCount || 0);
    io.to(username).emit("viewer-count", {
      username,
      viewerCount: entry.viewerCount,
    });
  });

  connection.on(WebcastEvent.STREAM_END, () => {
    entry.connected = false;
    cancelGraceTimer(entry);
    io.to(username).emit("live-status", {
      status: "ended",
      username,
      message: `Phiên live @${username} đã kết thúc.`,
    });
    activeRooms.delete(username);
  });

  connection.on("disconnected", () => {
    entry.connected = false;
    io.to(username).emit("live-status", {
      status: "disconnected",
      username,
      message: `Đã ngắt kết nối phòng live @${username}.`,
    });
  });

  activeRooms.set(username, entry);
  return entry;
}

io.on("connection", (socket) => {
  socket.data.currentRoom = null;

  socket.on("join-live", async ({ username }) => {
    const cleanUser = normalizeUsername(username);
    if (!cleanUser) {
      socket.emit("live-status", { status: "error", message: "Vui lòng nhập @username TikTok." });
      return;
    }

    // Rời phòng cũ nếu đang nghe nick khác
    if (socket.data.currentRoom && socket.data.currentRoom !== cleanUser) {
      const prev = socket.data.currentRoom;
      socket.leave(prev);
      cleanupRoomNow(prev);
    }

    socket.join(cleanUser);
    socket.data.currentRoom = cleanUser;

    const entry = getOrCreateRoom(cleanUser);
    cancelGraceTimer(entry);

    if (entry.connected) {
      socket.emit("live-status", {
        status: "connected",
        username: cleanUser,
        roomId: entry.roomId,
        viewerCount: entry.viewerCount,
      });
      if (entry.recentComments.length > 0) {
        socket.emit("comment-history", {
          username: cleanUser,
          comments: entry.recentComments,
        });
      }
      return;
    }

    socket.emit("live-status", {
      status: "connecting",
      username: cleanUser,
      message: `Đang kết nối tới @${cleanUser}...`,
    });

    try {
      const state = await entry.connection.connect();
      entry.connected = true;
      entry.roomId = state?.roomId || null;
      io.to(cleanUser).emit("live-status", {
        status: "connected",
        username: cleanUser,
        roomId: entry.roomId,
        viewerCount: entry.viewerCount,
      });
      console.log(`[Room ${cleanUser}] Kết nối thành công (roomId: ${entry.roomId})`);
    } catch (err) {
      cancelGraceTimer(entry);
      activeRooms.delete(cleanUser);
      socket.emit("live-status", {
        status: "error",
        username: cleanUser,
        message: err?.message || `Không kết nối được @${cleanUser} (kiểm tra xem nick đã bật live chưa).`,
      });
    }
  });

  socket.on("leave-live", ({ username }) => {
    const cleanUser = normalizeUsername(username || socket.data.currentRoom);
    if (!cleanUser) return;
    socket.leave(cleanUser);
    if (socket.data.currentRoom === cleanUser) {
      socket.data.currentRoom = null;
    }
    cleanupRoomNow(cleanUser);
    socket.emit("live-status", { status: "disconnected", username: cleanUser });
  });

  // Đồng bộ trạng thái tick cọc giữa nhiều máy đang cùng xem 1 phiên live
  socket.on("deposit-changed", ({ username, deposit }) => {
    const cleanUser = normalizeUsername(username || socket.data.currentRoom);
    if (!cleanUser || !deposit) return;
    socket.to(cleanUser).emit("deposit-updated", deposit);
  });

  socket.on("disconnect", () => {
    if (socket.data.currentRoom) {
      // Giữ phòng live thêm 5 phút phòng trường hợp điện thoại vừa chuyển sang app ngân hàng
      scheduleRoomCleanup(socket.data.currentRoom);
    }
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Dosila TikTok Live Server đang chạy tại port ${PORT}`);
});
