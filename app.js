(function () {
  "use strict";

  const STORAGE_KEY = "ptit_smart_parking_state_v11";
  const CHANNEL_NAME = "ptit_smart_parking_sync_v11";
  const GUIDE_KEY = "ptit_parking_guide_seen_v1";
  const syncChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;

  // =========================================================================
  // HÌNH ẢNH MÔ PHỎNG VECTOR SẮC NÉT (KHI CHƯA BẬT CAMERA THẬT)
  // =========================================================================
  function makePlateSvg(line1, line2, muddy) {
    const mudOverlay = muddy
      ? `<g opacity="0.88">
           <ellipse cx="95" cy="78" rx="46" ry="20" fill="#6b4423"/>
           <ellipse cx="145" cy="95" rx="34" ry="18" fill="#5c3a1d"/>
           <circle cx="72" cy="92" r="14" fill="#7c5230"/>
         </g>`
      : "";
    const textOpacity = muddy ? "0.28" : "1";
    return `
      <svg viewBox="0 0 220 130" xmlns="http://www.w3.org/2000/svg">
        <rect width="220" height="130" fill="#1e293b"/>
        <rect x="26" y="16" width="168" height="98" rx="10" fill="#f8fafc" stroke="#0f172a" stroke-width="5"/>
        <rect x="33" y="23" width="154" height="84" rx="6" fill="none" stroke="#334155" stroke-width="1.5"/>
        <text x="110" y="59" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="25" fill="#0f172a" opacity="${textOpacity}">${escapeXml(line1)}</text>
        <text x="110" y="94" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="25" fill="#0f172a" opacity="${textOpacity}">${escapeXml(line2)}</text>
        ${mudOverlay}
      </svg>`;
  }

  function splitPlate(plate) {
    const parts = (plate || "29E2-584.19").split("-");
    if (parts.length >= 2) return [parts[0], parts.slice(1).join("-")];
    return [plate.slice(0, 4), plate.slice(4)];
  }

  function makeDriverSvg(variant) {
    const configs = {
      owner: {
        bg: "#1e3a8a",
        shirt: "#1d4ed8",
        helmet: "#dc2626",
        skin: "#f1c27d",
        mask: false,
        glasses: false,
        label: "Chủ xe: Nguyễn Văn An",
      },
      owner_mask: {
        bg: "#1e3a8a",
        shirt: "#1d4ed8",
        helmet: "#dc2626",
        skin: "#f1c27d",
        mask: true,
        glasses: false,
        label: "Đội mũ và khẩu trang kín",
      },
      guest: {
        bg: "#7c2d12",
        shirt: "#0f766e",
        helmet: "#f59e0b",
        skin: "#e0ac69",
        mask: false,
        glasses: true,
        label: "Khách ngoài trường",
      },
      intruder: {
        bg: "#7f1d1d",
        shirt: "#334155",
        helmet: "#111827",
        skin: "#d2996c",
        mask: false,
        glasses: true,
        label: "Người lạ (Khác ảnh lúc vào)",
      },
    };
    const c = configs[variant] || configs.owner;
    const maskPart = c.mask
      ? `<path d="M84 90 Q110 85 136 90 L132 114 Q110 121 88 114 Z" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1.5"/>`
      : `<path d="M99 102 Q110 109 121 102" fill="none" stroke="#7c2d12" stroke-width="2.5" stroke-linecap="round"/>`;
    const glassPart = c.glasses
      ? `<rect x="86" y="71" width="20" height="12" rx="3" fill="#0f172a" opacity="0.85"/>
         <rect x="114" y="71" width="20" height="12" rx="3" fill="#0f172a" opacity="0.85"/>
         <line x1="106" y1="76" x2="114" y2="76" stroke="#0f172a" stroke-width="2"/>`
      : `<circle cx="96" cy="77" r="3.2" fill="#0f172a"/><circle cx="124" cy="77" r="3.2" fill="#0f172a"/>`;
    const browPart = variant === "intruder"
      ? `<line x1="87" y1="67" x2="104" y2="70" stroke="#111827" stroke-width="3"/>
         <line x1="116" y1="70" x2="133" y2="67" stroke="#111827" stroke-width="3"/>`
      : `<path d="M88 68 Q96 64 104 68" fill="none" stroke="#1e293b" stroke-width="2.2"/>
         <path d="M116 68 Q124 64 132 68" fill="none" stroke="#1e293b" stroke-width="2.2"/>`;

    return `
      <svg viewBox="0 0 220 160" xmlns="http://www.w3.org/2000/svg">
        <rect width="220" height="160" fill="${c.bg}" opacity="0.22"/>
        <rect width="220" height="160" fill="#0f172a" opacity="0.55"/>
        <path d="M46 160 C52 124 80 116 110 116 C140 116 168 124 174 160 Z" fill="${c.shirt}"/>
        <rect x="98" y="102" width="24" height="22" rx="8" fill="${c.skin}"/>
        <ellipse cx="110" cy="80" rx="31" ry="36" fill="${c.skin}"/>
        <path d="M74 72 C74 36 146 36 146 72 L149 66 C149 26 71 26 71 66 Z" fill="${c.helmet}"/>
        <path d="M77 65 Q110 53 143 65" fill="none" stroke="#ffffff" stroke-width="2.5" opacity="0.65"/>
        ${browPart}
        ${glassPart}
        ${maskPart}
        <rect x="8" y="134" width="204" height="20" rx="4" fill="#0f172a" opacity="0.78"/>
        <text x="110" y="148" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" fill="#f8fafc">${escapeXml(c.label)}</text>
      </svg>`;
  }

  function makeQrSvg(memo) {
    let cells = "";
    const seed = memo.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 17);
    for (let r = 0; r < 11; r++) {
      for (let c = 0; c < 11; c++) {
        const isCorner = (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
        const on = isCorner || ((r * 13 + c * 7 + seed) % 3 !== 0);
        if (on) {
          cells += `<rect x="${12 + c * 12}" y="${12 + r * 12}" width="10" height="10" fill="#111827"/>`;
        }
      }
    }
    return `<svg viewBox="0 0 156 156" xmlns="http://www.w3.org/2000/svg"><rect width="156" height="156" fill="#ffffff"/>${cells}</svg>`;
  }

  function escapeXml(str) {
    return String(str).replace(/[<>&'"]/g, (ch) => ({
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      "'": "&apos;",
      '"': "&quot;",
    }[ch]));
  }

  // =========================================================================
  // TRẠNG THÁI MẶC ĐỊNH
  // =========================================================================
  function getDefaultState() {
    return {
      viewMode: "both",
      soundEnabled: true,
      lanesOpen: 2,
      activeLane: 1,
      avgExitSeconds: 2.2,
      autoRevenue: 945000,
      cashRevenue: 35000,
      alertCount: 0,
      pricing: {
        mode: "day",
        dayStudent: 3000,
        nightStudent: 5000,
        dayGuest: 5000,
        nightGuest: 7000,
        nightStartHour: 18,
      },
      selectedSimTarget: "STUDENT",
      guestSession: {
        tempId: "KH-0915-44",
        plate: "30K1-902.44",
        vehicleType: "Xe tay ga",
        entryTime: "09:15:20",
        entryLane: 1,
        entryFaceDataUrl: null,
        active: true,
      },
      student: {
        name: "Nguyễn Văn An",
        id: "B24DCCN018",
        activeVehicleId: "veh_1",
        vehicles: [
          { id: "veh_1", type: "Xe máy số", plate: "29E2-584.19", model: "Honda Wave Alpha • Xanh đen" },
          { id: "veh_2", type: "Xe tay ga", plate: "29F1-412.68", model: "Honda Vision • Trắng" },
          { id: "veh_3", type: "Xe máy điện", plate: "29MĐ1-805.24", model: "VinFast Evo200 • Đỏ" },
        ],
        balance: 15000,
        allowOverdraft: true,
        borrowEnabled: false,
        borrowerName: "Trần Minh Tuấn",
        borrowerId: "B24DCCN105",
        emergencyLock: false,
        parkedInLot: true,
        entryTime: "07:08:14",
        entryLane: 1,
        entryFaceDataUrl: null,
        theftBannerVisible: false,
        theftMessage: "",
      },
      currentCheck: {
        scenario: "idle",
        color: "idle",
        lampLabel: null,
        heading: "Chốt sẵn sàng",
        detail: "Chọn tình huống bên dưới để kiểm tra luồng nhận diện và đèn báo.",
        plateScore: "--",
        storageLabel: "Chờ ghi nhận",
        storageClass: "storage-idle",
        exitPlateText: "29E2-584.19",
        exitTime: "Đang chờ xe tới cổng ra",
        entryVariant: "owner",
        exitVariant: "owner",
        exitMuddy: false,
        exitFaceDataUrl: null,
        pendingAction: null,
        activeRecordId: null,
      },
      logs: [
        {
          recordId: "rec_init_1",
          time: "11:28:10",
          entryTime: "07:05:12",
          entryLane: 1,
          lane: 1,
          plate: "29E1-742.11",
          vehicleType: "Xe tay ga",
          ownerName: "Lê Minh Hoàng",
          ownerId: "B24DCCN092",
          color: "green",
          label: "Xanh lá",
          method: "Đọc rõ biển số, lưu ảnh vào/ra (2,0 giây)",
          fee: "3.000đ",
          entryVariant: "owner",
          exitVariant: "owner",
          exitMuddy: false,
          entryFaceDataUrl: null,
          exitFaceDataUrl: null,
          note: "Ảnh lúc vào và lúc ra khớp hoàn toàn",
        },
        {
          recordId: "rec_init_2",
          time: "11:27:45",
          entryTime: "07:10:02",
          entryLane: 2,
          lane: 2,
          plate: "29MĐ1-109.58",
          vehicleType: "Xe máy điện",
          ownerName: "Nguyễn Thị Lan",
          ownerId: "B24DCCN031",
          color: "green",
          label: "Xanh lá (Khớp mặt)",
          method: "Biển mờ, khớp khuôn mặt 96% tự duyệt",
          fee: "3.000đ",
          entryVariant: "owner",
          exitVariant: "owner",
          exitMuddy: true,
          entryFaceDataUrl: null,
          exitFaceDataUrl: null,
          note: "Khớp khuôn mặt lúc vào, bật đèn Xanh lá",
        },
        {
          recordId: "rec_init_3",
          time: "11:26:12",
          entryTime: "09:15:20",
          entryLane: 1,
          lane: 1,
          plate: "30H1-445.02",
          vehicleType: "Xe máy số",
          ownerName: "Khách ngoài trường",
          ownerId: "KH-0915-02",
          color: "green",
          label: "Xanh lá (Khách ngoài)",
          method: "Khách ngoài khớp mã tạm • Thu tiền mặt",
          fee: "5.000đ",
          entryVariant: "guest",
          exitVariant: "guest",
          exitMuddy: false,
          entryFaceDataUrl: null,
          exitFaceDataUrl: null,
          note: "Thu tiền mặt trực tiếp tại Làn 1",
        },
      ],
      parkedBikes: [
        { plate: "29E2-584.19", vehicleType: "Xe máy số", owner: "Nguyễn Văn An (B24DCCN018)", time: "07:08:14", lane: 1, status: "Đã liên kết web" },
        { plate: "29D1-883.20", vehicleType: "Xe tay ga", owner: "Lê Thị Thu Hà (B24DCCN044)", time: "07:10:02", lane: 2, status: "Đã liên kết web" },
        { plate: "29MĐ1-612.77", vehicleType: "Xe máy điện", owner: "Phạm Quốc Bảo (B24DT091)", time: "07:11:39", lane: 1, status: "Đã liên kết web" },
        { plate: "30K1-902.44", vehicleType: "Xe tay ga", owner: "Khách ngoài (KH-0915-44)", time: "09:15:20", lane: 1, status: "Mã tạm tự động" },
        { plate: "29G1-330.15", vehicleType: "Xe máy số", owner: "Hoàng Minh Đức (B23DCCN211)", time: "07:14:05", lane: 2, status: "Đã liên kết web" },
      ],
      history: [
        { id: 1, recordId: "rec_init_stu_in", type: "gate", title: "Vào bãi xe PTIT – Làn 1", sub: "Hôm nay, 07:08:14 • Xe máy số (29E2-584.19)", amount: "Đã lưu lượt", kind: "minus" },
        { id: 2, recordId: null, type: "topup", title: "Nạp tiền ví gửi xe qua mã QR", sub: "Hôm qua, 20:15 • Gói thông thường", amount: "+15.000đ", kind: "plus" },
        { id: 3, recordId: "rec_init_1", type: "gate", title: "Ra cổng tự động – Làn 2", sub: "Hôm qua, 17:32:08 • Đã lưu cặp ảnh vào/ra", amount: "-3.000đ", kind: "minus" },
      ],
    };
  }

  let state = loadState();
  let webcamStream = null;
  let audioCtx = null;
  let historyFilter = "all";
  let currentModalRecord = null;
  let selectedQrAmount = 30000;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return getDefaultState();
  }

  function saveAndSync(broadcast = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (broadcast && syncChannel) {
        syncChannel.postMessage({ type: "STATE_UPDATE", state });
      }
    } catch (_) {}
  }

  if (syncChannel) {
    syncChannel.onmessage = (ev) => {
      if (ev.data && ev.data.type === "STATE_UPDATE") {
        state = ev.data.state;
        renderAll();
      }
    };
  }

  // =========================================================================
  // HÀM HỖ TRỢ PHƯƠNG TIỆN & BẢNG GIÁ
  // =========================================================================
  function getActiveVehicle() {
    const list = state.student.vehicles || [];
    return list.find((v) => v.id === state.student.activeVehicleId) || list[0] || {
      id: "veh_default",
      type: "Xe máy số",
      plate: "29E2-584.19",
      model: "Honda Wave Alpha",
    };
  }

  function findVehicleByPlate(plate) {
    const norm = String(plate || "").trim().toUpperCase();
    const list = state.student.vehicles || [];
    return list.find((v) => v.plate.toUpperCase() === norm) || null;
  }

  function canUseOverdraft() {
    return Boolean(state.student.allowOverdraft && state.student.balance >= 0);
  }

  function isValidVnPlate(plate) {
    return /^\d{2}[A-ZĐ]{1,2}\d?-\d{3}\.\d{2}$|^\d{2}[A-ZĐ]{1,2}\d?-\d{4,5}$/.test(String(plate || "").trim().toUpperCase());
  }

  function generateGuestTempId(timeStr, plate) {
    const hhmm = String(timeStr || "09:15").replace(/:/g, "").slice(0, 4).padEnd(4, "0");
    const tail = String(plate || "00").replace(/[^A-Z0-9]/gi, "").slice(-2).toUpperCase() || "00";
    return `KH-${hhmm}-${tail}`;
  }

  function ensureGuestSession() {
    if (!state.guestSession) {
      state.guestSession = {
        tempId: "KH-0915-44",
        plate: "30K1-902.44",
        vehicleType: "Xe tay ga",
        entryTime: "09:15:20",
        entryLane: 1,
        entryFaceDataUrl: null,
        active: true,
      };
    }
    return state.guestSession;
  }

  function getActiveTariff() {
    const pr = state.pricing;
    const hour = new Date().getHours();
    let isNight = false;
    if (pr.mode === "night") {
      isNight = true;
    } else if (pr.mode === "auto") {
      isNight = hour >= pr.nightStartHour || hour < 6;
    }
    return {
      isNight,
      periodLabel: isNight ? "Buổi tối" : "Ban ngày",
      studentFee: isNight ? pr.nightStudent : pr.dayStudent,
      guestFee: isNight ? pr.nightGuest : pr.dayGuest,
    };
  }

  function switchStudentTab(tabKey) {
    document.querySelectorAll(".phone-nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.stuTab === tabKey);
    });
    document.querySelectorAll(".stu-tab-panel").forEach((p) => p.classList.remove("active"));
    const map = { home: "stuTabHome", history: "stuTabHistory", account: "stuTabAccount" };
    const target = document.getElementById(map[tabKey]);
    if (target) target.classList.add("active");
  }

  // =========================================================================
  // ÂM THANH TỔNG HỢP
  // =========================================================================
  function playTone(type) {
    if (!state.soundEnabled) return;
    try {
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCls) return;
      if (!audioCtx) audioCtx = new AudioContextCls();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const beep = (freq, start, dur, wave = "sine", gainVal = 0.12) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(gainVal, now + start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur);
      };

      if (type === "green") {
        beep(880, 0, 0.12);
        beep(1174, 0.11, 0.16);
      } else if (type === "orange" || type === "yellow") {
        beep(660, 0, 0.16, "triangle");
        beep(587, 0.18, 0.18, "triangle");
      } else if (type === "red") {
        beep(920, 0, 0.18, "sawtooth", 0.16);
        beep(640, 0.2, 0.18, "sawtooth", 0.16);
        beep(920, 0.4, 0.24, "sawtooth", 0.16);
      }
    } catch (_) {}
  }

  function nowTimeStr() {
    return new Date().toTimeString().slice(0, 8);
  }

  function formatVnd(n) {
    const sign = n < 0 ? "-" : "";
    return sign + Math.abs(n).toLocaleString("vi-VN") + "đ";
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  // =========================================================================
  // CAMERA THẬT (WEBCAM)
  // =========================================================================
  async function toggleWebcam() {
    const video = document.getElementById("webcamVideo");
    const preview = document.getElementById("exitFacePreview");
    const btn = document.getElementById("btnToggleWebcam");
    const actions = document.getElementById("webcamCaptureActions");

    if (webcamStream) {
      webcamStream.getTracks().forEach((t) => t.stop());
      webcamStream = null;
      video.srcObject = null;
      video.classList.add("hidden");
      preview.classList.remove("hidden");
      btn.textContent = "Bật Camera thật";
      btn.classList.remove("btn-dark");
      btn.classList.add("btn-outline");
      actions.classList.add("hidden");
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast("Trình duyệt cần mở qua localhost để cấp quyền Camera.");
      return;
    }

    try {
      webcamStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      video.srcObject = webcamStream;
      video.classList.remove("hidden");
      preview.classList.add("hidden");
      btn.textContent = "Tắt Camera";
      btn.classList.remove("btn-outline");
      btn.classList.add("btn-dark");
      document.getElementById("webcamStatusText").textContent = "Camera đang bật trực tiếp";
      actions.classList.remove("hidden");
      showToast("Đã bật Camera thật.");
    } catch (err) {
      showToast("Không truy cập được Camera (hãy cấp quyền hoặc mở qua chay_web.bat).");
    }
  }

  function captureWebcamFrame() {
    const video = document.getElementById("webcamVideo");
    const canvas = document.getElementById("webcamCanvas");
    if (!webcamStream || !video.videoWidth) return null;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  }

  // =========================================================================
  // LƯU DỮ LIỆU VÀO / RA ĐỂ ĐỐI CHIẾU
  // =========================================================================
  function createRecord(params) {
    const recId = "rec_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    const rec = {
      recordId: recId,
      time: params.time,
      entryTime: params.entryTime,
      entryLane: params.entryLane,
      lane: params.lane,
      plate: params.plate,
      vehicleType: params.vehicleType || "Xe máy",
      ownerName: params.ownerName,
      ownerId: params.ownerId,
      color: params.color,
      label: params.label,
      method: params.method,
      fee: params.fee,
      entryVariant: params.entryVariant || "owner",
      exitVariant: params.exitVariant || "owner",
      exitMuddy: Boolean(params.exitMuddy),
      entryFaceDataUrl: params.entryFaceDataUrl || null,
      exitFaceDataUrl: params.exitFaceDataUrl || null,
      note: params.note || "",
    };
    state.logs.unshift(rec);
    return rec;
  }

  function findRecordById(recId) {
    if (!recId) return null;
    const found = state.logs.find((r) => r.recordId === recId);
    if (found) return found;
    if (recId === "rec_init_stu_in") {
      const veh = getActiveVehicle();
      return {
        recordId: "rec_init_stu_in",
        time: state.student.entryTime,
        entryTime: state.student.entryTime,
        entryLane: state.student.entryLane,
        lane: state.student.entryLane,
        plate: veh.plate,
        vehicleType: veh.type,
        ownerName: state.student.name,
        ownerId: state.student.id,
        color: "navy",
        label: "Đang gửi",
        method: "Chụp ảnh biển số và người lái lúc vào",
        fee: "Đang gửi",
        entryVariant: "owner",
        exitVariant: "owner",
        exitMuddy: false,
        entryFaceDataUrl: state.student.entryFaceDataUrl,
        exitFaceDataUrl: null,
        note: "Xe đang ở trong bãi, chưa ghi nhận lượt ra",
      };
    }
    return null;
  }

  function runCheckIn(fromWebcam = false) {
    const t = nowTimeStr();
    let capturedUrl = null;
    if (fromWebcam) {
      capturedUrl = captureWebcamFrame();
      if (!capturedUrl) {
        showToast("Hãy đợi Camera khởi động xong rồi bấm chụp lại.");
        return;
      }
    }

    if (state.selectedSimTarget === "GUEST") {
      const g = ensureGuestSession();
      g.entryTime = t;
      g.entryLane = state.activeLane;
      g.tempId = generateGuestTempId(t, g.plate);
      g.active = true;
      if (capturedUrl) g.entryFaceDataUrl = capturedUrl;

      const idx = state.parkedBikes.findIndex((b) => b.plate === g.plate);
      const guestEntry = {
        plate: g.plate,
        vehicleType: g.vehicleType,
        owner: `Khách ngoài (${g.tempId})`,
        time: t,
        lane: state.activeLane,
        status: "Mã tạm tự động",
      };
      if (idx >= 0) state.parkedBikes[idx] = guestEntry;
      else state.parkedBikes.unshift(guestEntry);

      const rec = createRecord({
        time: t,
        entryTime: t,
        entryLane: state.activeLane,
        lane: state.activeLane,
        plate: g.plate,
        vehicleType: g.vehicleType,
        ownerName: "Khách ngoài trường",
        ownerId: g.tempId,
        color: "navy",
        label: "Vào bãi (Mã tạm)",
        method: `Tự cấp mã tạm ${g.tempId} lúc vào (không thẻ từ)`,
        fee: "Đang gửi",
        entryVariant: "guest",
        exitVariant: "guest",
        entryFaceDataUrl: g.entryFaceDataUrl,
        exitFaceDataUrl: null,
        note: `Khách ngoài không cần thẻ từ • Tự nối mã ${g.tempId} khi ra`,
      });

      state.currentCheck = {
        scenario: "checkin",
        color: "idle",
        lampLabel: null,
        heading: `Khách ngoài vào bãi • Mã tạm ${g.tempId}`,
        detail: `Biển ${g.plate} chưa có tài khoản hay thẻ từ; ảnh lúc vào đã gắn với mã này để tự nối khi ra.`,
        plateScore: "99%",
        storageLabel: `Mã ${g.tempId}`,
        storageClass: "storage-pending",
        exitPlateText: g.plate,
        exitTime: `${t} • Làn ${state.activeLane}`,
        entryVariant: "guest",
        exitVariant: "guest",
        exitMuddy: false,
        exitFaceDataUrl: null,
        pendingAction: null,
        activeRecordId: rec.recordId,
      };

      playTone("green");
      saveAndSync();
      renderAll();
      showToast(`Đã cấp mã tạm ${g.tempId} cho khách ngoài (${g.plate}).`);
      return;
    }

    const veh = getActiveVehicle();
    state.student.parkedInLot = true;
    state.student.entryTime = t;
    state.student.entryLane = state.activeLane;
    if (capturedUrl) state.student.entryFaceDataUrl = capturedUrl;
    state.student.theftBannerVisible = false;

    updateStudentBikeInParkedList();

    const rec = createRecord({
      time: t,
      entryTime: t,
      entryLane: state.activeLane,
      lane: state.activeLane,
      plate: veh.plate,
      vehicleType: veh.type,
      ownerName: state.student.name,
      ownerId: state.student.id,
      color: "navy",
      label: "Vào bãi",
      method: fromWebcam ? "Camera thật lưu ảnh vào bãi" : "Camera kép lưu dữ liệu lúc vào",
      fee: "Đang gửi",
      entryVariant: "owner",
      exitVariant: "owner",
      entryFaceDataUrl: state.student.entryFaceDataUrl,
      exitFaceDataUrl: null,
      note: `${veh.type} • Đã lưu ảnh vào bãi (Làn ${state.activeLane})`,
    });

    state.currentCheck = {
      scenario: "checkin",
      color: "idle",
      lampLabel: null,
      heading: `Đã lưu lượt vào • ${veh.plate}`,
      detail: `${veh.type} của ${state.student.name} đã lưu ảnh biển số và người lái tại Làn ${state.activeLane}.`,
      plateScore: "100%",
      storageLabel: "Đã lưu lúc vào",
      storageClass: "storage-pending",
      exitPlateText: veh.plate,
      exitTime: `${t} • Làn ${state.activeLane}`,
      entryVariant: "owner",
      exitVariant: "owner",
      exitMuddy: false,
      exitFaceDataUrl: null,
      pendingAction: null,
      activeRecordId: rec.recordId,
    };

    state.history.unshift({
      id: Date.now(),
      recordId: rec.recordId,
      type: "gate",
      title: `Vào bãi xe PTIT – Làn ${state.activeLane}`,
      sub: `Lúc ${t} • ${veh.type} (${veh.plate})`,
      amount: "Đã lưu lượt",
      kind: "minus",
    });

    playTone("green");
    saveAndSync();
    renderAll();
    showToast(`Đã lưu dữ liệu ${veh.type} (${veh.plate}) vào Làn ${state.activeLane}.`);
  }

  function updateStudentBikeInParkedList() {
    const veh = getActiveVehicle();
    const idx = state.parkedBikes.findIndex((b) => b.owner.includes(state.student.id));
    const entryObj = {
      plate: veh.plate,
      vehicleType: veh.type,
      owner: `${state.student.name} (${state.student.id})`,
      time: state.student.entryTime,
      lane: state.student.entryLane,
      status: "Đã liên kết web",
    };
    if (state.student.parkedInLot) {
      if (idx >= 0) state.parkedBikes[idx] = entryObj;
      else state.parkedBikes.unshift(entryObj);
    } else if (idx >= 0) {
      state.parkedBikes.splice(idx, 1);
    }
  }

  function chargeStudentAndArchive(amount, methodLabel, colorCode, labelText, exitVariant, exitMuddy, exitFaceDataUrl, noteText) {
    const t = nowTimeStr();
    const veh = getActiveVehicle();
    const tariff = getActiveTariff();
    const wasZeroAndAllowed = state.student.balance < amount && canUseOverdraft();
    state.student.balance -= amount;
    state.student.parkedInLot = false;
    state.student.theftBannerVisible = false;
    state.autoRevenue += amount;
    updateStudentBikeInParkedList();

    const fullMethod = wasZeroAndAllowed
      ? `${methodLabel} – ${tariff.periodLabel} (Ứng 1 lượt)`
      : `${methodLabel} – ${tariff.periodLabel}`;

    const rec = createRecord({
      time: t,
      entryTime: state.student.entryTime,
      entryLane: state.student.entryLane,
      lane: state.activeLane,
      plate: veh.plate,
      vehicleType: veh.type,
      ownerName: state.student.name,
      ownerId: state.student.id,
      color: colorCode,
      label: labelText,
      method: fullMethod,
      fee: formatVnd(amount),
      entryVariant: "owner",
      exitVariant,
      exitMuddy,
      entryFaceDataUrl: state.student.entryFaceDataUrl,
      exitFaceDataUrl,
      note: noteText,
    });

    state.history.unshift({
      id: Date.now(),
      recordId: rec.recordId,
      type: "gate",
      title: `Ra cổng – Làn ${state.activeLane} (${tariff.periodLabel})`,
      sub: `Lúc ${t} • ${veh.type} (${veh.plate})`,
      amount: `-${formatVnd(amount)}`,
      kind: "minus",
    });

    return { usedOverdraft: wasZeroAndAllowed, rec };
  }

  function runScenario(key, capturedUrl = null) {
    if (key === "checkin") {
      runCheckIn(Boolean(capturedUrl));
      return;
    }

    if (key !== "orange") {
      state.selectedSimTarget = "STUDENT";
    }

    const t = nowTimeStr();
    const veh = getActiveVehicle();
    const plate = veh.plate;
    const tariff = getActiveTariff();
    const feeStr = formatVnd(tariff.studentFee);
    const guestFeeStr = formatVnd(tariff.guestFee);

    if (key !== "orange" && !state.student.parkedInLot) {
      state.currentCheck = {
        scenario: "idle",
        color: "idle",
        lampLabel: "CHƯA VÀO BÃI",
        heading: `Xe ${plate} chưa có lượt vào bãi`,
        detail: "Cần ghi nhận lượt vào trước khi quét ra cổng để tránh trừ tiền trùng.",
        plateScore: "--",
        storageLabel: "Chưa có lượt vào",
        storageClass: "storage-idle",
        exitPlateText: plate,
        exitTime: `${t} • Làn ${state.activeLane}`,
        entryVariant: "owner",
        exitVariant: "owner",
        exitMuddy: false,
        exitFaceDataUrl: capturedUrl,
        pendingAction: null,
        activeRecordId: null,
      };
      playTone("orange");
      saveAndSync();
      renderAll();
      showToast("Xe chưa có lượt vào bãi — không trừ tiền.");
      return;
    }

    if (state.student.emergencyLock && (key === "green" || key === "blur_match" || key === "yellow")) {
      triggerTheftAlert(t, capturedUrl, "Chủ xe đang bật Khóa an ninh khẩn cấp", "99%", "owner");
      return;
    }

    if (key === "green") {
      if (state.student.balance < tariff.studentFee && !canUseOverdraft()) {
        state.currentCheck = {
          scenario: "green",
          color: "orange",
          lampLabel: "THU TIỀN",
          heading: `Ví không đủ ${feeStr} • Thu tiền mặt`,
          detail: `${state.student.name} (${plate}) còn ${formatVnd(state.student.balance)} và đang tắt ứng lượt.`,
          plateScore: "99%",
          storageLabel: "Chờ thu tiền mặt",
          storageClass: "storage-pending",
          exitPlateText: plate,
          exitTime: `${t} • Làn ${state.activeLane}`,
          entryVariant: "owner",
          exitVariant: "owner",
          exitMuddy: false,
          exitFaceDataUrl: capturedUrl,
          pendingAction: "collect_cash_student",
          activeRecordId: null,
        };
        playTone("orange");
        saveAndSync();
        renderAll();
        return;
      }

      const { usedOverdraft, rec } = chargeStudentAndArchive(
        tariff.studentFee,
        "Đọc rõ biển số (2,1 giây)",
        "green",
        "Xanh lá",
        "owner",
        false,
        capturedUrl,
        `${veh.type} • Đã lưu cặp ảnh đối chiếu • ${tariff.periodLabel} (${feeStr})`
      );

      state.currentCheck = {
        scenario: "green",
        color: "green",
        lampLabel: null,
        heading: usedOverdraft
          ? `Hợp lệ • Ứng 1 lượt (-${feeStr})`
          : `Hợp lệ • Tự trừ ${feeStr}`,
        detail: `${state.student.name} (${veh.type} • ${plate}) qua cổng 2,1 giây (${tariff.periodLabel}).`,
        plateScore: "99%",
        storageLabel: "Đã lưu cặp ảnh",
        storageClass: "storage-saved",
        exitPlateText: plate,
        exitTime: `${t} • Làn ${state.activeLane}`,
        entryVariant: "owner",
        exitVariant: "owner",
        exitMuddy: false,
        exitFaceDataUrl: capturedUrl,
        pendingAction: "view_current_record",
        activeRecordId: rec.recordId,
      };
      playTone("green");
    } else if (key === "blur_match") {
      if (state.student.balance < tariff.studentFee && !canUseOverdraft()) {
        state.currentCheck = {
          scenario: "blur_match",
          color: "orange",
          lampLabel: "THU TIỀN",
          heading: `Biển mờ, khớp mặt 96% • Ví thiếu ${feeStr}`,
          detail: `Số dư của ${state.student.name} (${plate}) còn ${formatVnd(state.student.balance)} và tắt ứng lượt.`,
          plateScore: "12% (Mờ) • Mặt 96%",
          storageLabel: "Chờ thu tiền mặt",
          storageClass: "storage-pending",
          exitPlateText: plate,
          exitTime: `${t} • Làn ${state.activeLane}`,
          entryVariant: "owner",
          exitVariant: "owner",
          exitMuddy: true,
          exitFaceDataUrl: capturedUrl,
          pendingAction: "collect_cash_student",
          activeRecordId: null,
        };
        playTone("orange");
        saveAndSync();
        renderAll();
        return;
      }

      const { usedOverdraft, rec } = chargeStudentAndArchive(
        tariff.studentFee,
        "Biển mờ, tự khớp khuôn mặt 96% (2,4 giây)",
        "green",
        "Xanh lá (Khớp mặt)",
        "owner",
        true,
        capturedUrl,
        "Nhận diện khuôn mặt khớp 96% ảnh lúc vào • Tự duyệt bật đèn Xanh lá"
      );

      state.currentCheck = {
        scenario: "blur_match",
        color: "green",
        lampLabel: null,
        heading: usedOverdraft
          ? `Biển mờ, khớp mặt 96% • Ứng 1 lượt (-${feeStr})`
          : `Biển mờ, khớp mặt 96% • Tự trừ ${feeStr}`,
        detail: `${plate} dính bùn nhưng khuôn mặt khớp ảnh lúc vào của ${state.student.name}; hệ thống tự duyệt bật Xanh lá.`,
        plateScore: "12% (Mờ) • Mặt 96%",
        storageLabel: "Tự duyệt • Đã lưu ảnh",
        storageClass: "storage-saved",
        exitPlateText: plate,
        exitTime: `${t} • Làn ${state.activeLane}`,
        entryVariant: "owner",
        exitVariant: "owner",
        exitMuddy: true,
        exitFaceDataUrl: capturedUrl,
        pendingAction: "view_current_record",
        activeRecordId: rec.recordId,
      };
      playTone("green");
    } else if (key === "orange") {
      const g = ensureGuestSession();
      state.selectedSimTarget = "GUEST";
      if (!g.active) {
        state.currentCheck = {
          scenario: "idle",
          color: "idle",
          lampLabel: "CHƯA VÀO BÃI",
          heading: `Khách ngoài ${g.plate} chưa có lượt vào mới`,
          detail: `Mã tạm ${g.tempId} đã đóng sau thanh toán. Cần lưu lượt vào mới trước khi quét ra.`,
          plateScore: "--",
          storageLabel: "Chưa có lượt vào",
          storageClass: "storage-idle",
          exitPlateText: g.plate,
          exitTime: `${t} • Làn ${state.activeLane}`,
          entryVariant: "guest",
          exitVariant: "guest",
          exitMuddy: false,
          exitFaceDataUrl: capturedUrl,
          pendingAction: null,
          activeRecordId: null,
        };
        playTone("orange");
        saveAndSync();
        renderAll();
        showToast("Khách ngoài đã hoàn tất lượt — cần lượt vào mới.");
        return;
      }
      if (!g.tempId) {
        g.tempId = generateGuestTempId(g.entryTime || "09:15:20", g.plate);
      }
      state.currentCheck = {
        scenario: "orange",
        color: "green",
        lampLabel: "KHỚP • THU TIỀN",
        heading: `Khách ngoài khớp mã ${g.tempId} • Thu ${guestFeeStr}`,
        detail: `Biển ${g.plate} tự nối lượt vào (${g.entryTime} • Làn ${g.entryLane}) không cần thẻ từ.`,
        plateScore: "98%",
        storageLabel: `Khớp ${g.tempId}`,
        storageClass: "storage-pending",
        exitPlateText: g.plate,
        exitTime: `${t} • Làn ${state.activeLane}`,
        entryVariant: "guest",
        exitVariant: "guest",
        exitMuddy: false,
        exitFaceDataUrl: capturedUrl,
        pendingAction: "confirm_guest_cash",
        activeRecordId: null,
      };
      playTone("green");
    } else if (key === "yellow") {
      state.currentCheck = {
        scenario: "yellow",
        color: "yellow",
        lampLabel: "HẠ KHẨU TRANG",
        heading: "Che khẩu trang kín • Chờ nhận diện mặt",
        detail: `Biển ${plate} khớp; yêu cầu hạ khẩu trang để camera tự đối chiếu.`,
        plateScore: "99%",
        storageLabel: "Chờ hạ khẩu trang",
        storageClass: "storage-pending",
        exitPlateText: plate,
        exitTime: `${t} • Làn ${state.activeLane}`,
        entryVariant: "owner",
        exitVariant: "owner_mask",
        exitMuddy: false,
        exitFaceDataUrl: capturedUrl,
        pendingAction: "mask_rescan",
        activeRecordId: null,
      };
      playTone("yellow");
    } else if (key === "red") {
      if (state.student.borrowEnabled) {
        const { rec } = chargeStudentAndArchive(
          tariff.studentFee,
          `Ủy quyền cho ${state.student.borrowerName} mượn xe`,
          "green",
          "Xanh lá (Ủy quyền)",
          "intruder",
          false,
          capturedUrl,
          `${veh.type} • Ủy quyền cho ${state.student.borrowerName} (${state.student.borrowerId})`
        );
        state.currentCheck = {
          scenario: "red",
          color: "green",
          lampLabel: "ỦY QUYỀN",
          heading: `Ủy quyền hợp lệ • Trừ ${feeStr}`,
          detail: `${state.student.borrowerName} (${state.student.borrowerId}) được ${state.student.name} cho mượn ${plate}.`,
          plateScore: "99%",
          storageLabel: "Đã lưu cặp ảnh",
          storageClass: "storage-saved",
          exitPlateText: plate,
          exitTime: `${t} • Làn ${state.activeLane}`,
          entryVariant: "owner",
          exitVariant: "intruder",
          exitMuddy: false,
          exitFaceDataUrl: capturedUrl,
          pendingAction: "view_current_record",
          activeRecordId: rec.recordId,
        };
        playTone("green");
      } else {
        triggerTheftAlert(
          t,
          capturedUrl,
          `Không khớp biển số & khuôn mặt • Bật đèn Đỏ chặn xe (${plate})`,
          "18% (Lệch) • Mặt 21%",
          "intruder"
        );
        return;
      }
    }

    saveAndSync();
    renderAll();
  }

  function triggerTheftAlert(t, capturedUrl, heading, plateScore, exitVariant) {
    const veh = getActiveVehicle();
    state.alertCount += 1;
    state.student.theftBannerVisible = true;
    state.student.theftMessage = `Lúc ${t} tại Làn ${state.activeLane}, phát hiện người lái ${veh.type} (${veh.plate}) khác ảnh lúc vào. Đã khóa lưu cặp ảnh đối chiếu.`;

    const rec = createRecord({
      time: t,
      entryTime: state.student.entryTime,
      entryLane: state.student.entryLane,
      lane: state.activeLane,
      plate: veh.plate,
      vehicleType: veh.type,
      ownerName: state.student.name,
      ownerId: state.student.id,
      color: "red",
      label: "Cảnh báo Đỏ",
      method: "Khác người lái lúc vào • Khóa lưu ảnh đối chiếu",
      fee: "Đã chặn",
      entryVariant: "owner",
      exitVariant,
      exitMuddy: false,
      entryFaceDataUrl: state.student.entryFaceDataUrl,
      exitFaceDataUrl: capturedUrl,
      note: heading,
    });

    state.currentCheck = {
      scenario: "red",
      color: "red",
      lampLabel: null,
      heading,
      detail: `Chưa có ủy quyền mượn xe; đã chặn tại lối hẹp và khóa biên bản 4 ảnh.`,
      plateScore,
      storageLabel: "Đã khóa hồ sơ",
      storageClass: "storage-locked",
      exitPlateText: veh.plate,
      exitTime: `${t} • Làn ${state.activeLane}`,
      entryVariant: "owner",
      exitVariant,
      exitMuddy: false,
      exitFaceDataUrl: capturedUrl,
      pendingAction: "open_forensic",
      activeRecordId: rec.recordId,
    };

    state.history.unshift({
      id: Date.now(),
      recordId: rec.recordId,
      type: "gate",
      title: `Cảnh báo an ninh tại Làn ${state.activeLane}`,
      sub: `Lúc ${t} • Lưu cặp ảnh ${veh.type} (${veh.plate})`,
      amount: "Đã báo động",
      kind: "alert",
    });

    playTone("red");
    saveAndSync();
    renderAll();
  }

  function handlePendingAction(action) {
    const t = nowTimeStr();
    const cc = state.currentCheck;
    const veh = getActiveVehicle();
    const tariff = getActiveTariff();
    const feeStr = formatVnd(tariff.studentFee);
    const guestFeeStr = formatVnd(tariff.guestFee);

    if (action === "unmask_match") {
      if (state.student.balance < tariff.studentFee && !canUseOverdraft()) {
        cc.color = "orange";
        cc.lampLabel = "THU TIỀN";
        cc.exitVariant = "owner";
        cc.plateScore = "99% • Mặt 97%";
        cc.storageLabel = "Chờ thu tiền mặt";
        cc.storageClass = "storage-pending";
        cc.heading = `Ví không đủ ${feeStr} • Thu tiền mặt`;
        cc.detail = `Khuôn mặt đã khớp nhưng số dư ${formatVnd(state.student.balance)} và đang tắt ứng lượt.`;
        cc.pendingAction = "collect_cash_student";
        playTone("orange");
        showToast("Đã khớp mặt sau khi hạ khẩu trang — thu tiền mặt.");
      } else {
        const { usedOverdraft, rec } = chargeStudentAndArchive(
          tariff.studentFee,
          "Hạ khẩu trang, tự khớp mặt 97%",
          "green",
          "Xanh lá (Tự đối chiếu)",
          "owner",
          false,
          cc.exitFaceDataUrl,
          "Tự nhận diện lại sau khi hạ khẩu trang • Bật đèn Xanh lá"
        );
        cc.color = "green";
        cc.lampLabel = "TỰ DUYỆT";
        cc.exitVariant = "owner";
        cc.plateScore = "99% • Mặt 97%";
        cc.storageLabel = "Tự duyệt • Đã lưu";
        cc.storageClass = "storage-saved";
        cc.activeRecordId = rec.recordId;
        cc.heading = usedOverdraft
          ? `Hạ khẩu trang, khớp mặt • Ứng 1 lượt (-${feeStr})`
          : `Hạ khẩu trang, khớp mặt • Trừ ví ${feeStr}`;
        cc.detail = `Trùng khớp 97% ảnh lúc vào của ${state.student.name}; hệ thống tự chuyển đèn Xanh lá.`;
        cc.pendingAction = "view_current_record";
        playTone("green");
        showToast("Khuôn mặt khớp — tự chuyển đèn Xanh lá.");
      }
    } else if (action === "unmask_mismatch") {
      if (state.student.borrowEnabled) {
        const { rec } = chargeStudentAndArchive(
          tariff.studentFee,
          `Hạ khẩu trang, ủy quyền cho ${state.student.borrowerName}`,
          "green",
          "Xanh lá (Ủy quyền)",
          "intruder",
          false,
          cc.exitFaceDataUrl,
          `${veh.type} • Ủy quyền cho ${state.student.borrowerName} (${state.student.borrowerId})`
        );
        cc.color = "green";
        cc.lampLabel = "ỦY QUYỀN";
        cc.exitVariant = "intruder";
        cc.plateScore = "99% • Ủy quyền";
        cc.storageLabel = "Đã lưu cặp ảnh";
        cc.storageClass = "storage-saved";
        cc.activeRecordId = rec.recordId;
        cc.heading = `Có ủy quyền mượn xe • Trừ ví ${feeStr}`;
        cc.detail = `Người mượn: ${state.student.borrowerName} (${state.student.borrowerId}).`;
        cc.pendingAction = "view_current_record";
        playTone("green");
        showToast("Khớp thông tin ủy quyền — tự chuyển Xanh lá.");
      } else {
        triggerTheftAlert(
          t,
          cc.exitFaceDataUrl,
          `Hạ khẩu trang • Sai người lái (${veh.plate})`,
          "99% • Mặt 18%",
          "intruder"
        );
        return;
      }
    } else if (action === "confirm_guest_cash") {
      const g = ensureGuestSession();
      state.cashRevenue += tariff.guestFee;
      const guestIdx = state.parkedBikes.findIndex((b) => b.plate === g.plate);
      if (guestIdx >= 0) state.parkedBikes.splice(guestIdx, 1);
      const rec = createRecord({
        time: t,
        entryTime: g.entryTime,
        entryLane: g.entryLane,
        lane: state.activeLane,
        plate: g.plate,
        vehicleType: g.vehicleType,
        ownerName: "Khách ngoài trường",
        ownerId: g.tempId,
        color: "green",
        label: "Xanh lá (Khách ngoài)",
        method: `Tự nối mã tạm ${g.tempId} • Thu tiền mặt Làn ${state.activeLane} (${tariff.periodLabel})`,
        fee: guestFeeStr,
        entryVariant: "guest",
        exitVariant: "guest",
        exitMuddy: false,
        entryFaceDataUrl: g.entryFaceDataUrl,
        exitFaceDataUrl: cc.exitFaceDataUrl,
        note: `Khách ngoài không thẻ từ (mã ${g.tempId}) đã thanh toán ${guestFeeStr}`,
      });
      g.active = false;
      cc.color = "green";
      cc.lampLabel = "ĐÃ THU TIỀN";
      cc.storageLabel = "Đã lưu cặp ảnh";
      cc.storageClass = "storage-saved";
      cc.activeRecordId = rec.recordId;
      cc.heading = `Đã thu ${guestFeeStr} (Mã ${g.tempId}) • Đóng lượt khách ngoài`;
      cc.pendingAction = "view_current_record";
      playTone("green");
      showToast(`Đã thu ${guestFeeStr} và đóng mã tạm ${g.tempId}.`);
    } else if (action === "collect_cash_student") {
      state.cashRevenue += tariff.studentFee;
      state.student.parkedInLot = false;
      updateStudentBikeInParkedList();
      const rec = createRecord({
        time: t,
        entryTime: state.student.entryTime,
        entryLane: state.student.entryLane,
        lane: state.activeLane,
        plate: veh.plate,
        vehicleType: veh.type,
        ownerName: state.student.name,
        ownerId: state.student.id,
        color: "orange",
        label: "Tiền mặt",
        method: `Ví hết tiền (tắt ứng lượt), thu trực tiếp (${tariff.periodLabel})`,
        fee: feeStr,
        entryVariant: "owner",
        exitVariant: "owner",
        exitMuddy: false,
        entryFaceDataUrl: state.student.entryFaceDataUrl,
        exitFaceDataUrl: cc.exitFaceDataUrl,
        note: `Đã đối chiếu ảnh vào/ra và thu ${feeStr} tiền mặt`,
      });
      cc.color = "green";
      cc.lampLabel = "ĐÃ THU TIỀN";
      cc.storageLabel = "Đã lưu cặp ảnh";
      cc.storageClass = "storage-saved";
      cc.activeRecordId = rec.recordId;
      cc.heading = `Đã thu ${feeStr} tiền mặt tại chốt`;
      cc.detail = `${state.student.name} (${veh.plate}) đã hoàn tất lượt ra và lưu cặp ảnh.`;
      cc.pendingAction = "view_current_record";
      playTone("green");
    } else if (action === "open_forensic" || action === "view_current_record") {
      const rec = findRecordById(cc.activeRecordId);
      if (rec) openCompareModal(rec);
      return;
    }

    saveAndSync();
    renderAll();
  }

  // =========================================================================
  // HỘP THOẠI ĐỐI CHIẾU 4 ẢNH & XUẤT PNG
  // =========================================================================
  function openCompareModal(rec) {
    if (!rec) return;
    currentModalRecord = rec;
    const isRed = rec.color === "red";

    document.getElementById("forensicModalHeader").className = isRed ? "modal-header modal-header-red" : "modal-header";
    document.getElementById("forensicModalTitle").textContent = isRed
      ? "HỒ SƠ CẢNH BÁO AN NINH – ĐỐI CHIẾU ẢNH VÀO / RA"
      : "CHI TIẾT DỮ LIỆU ẢNH VÀO / RA LƯU TRỮ";
    document.getElementById("forensicExitCard").className = isRed
      ? "forensic-photo-card forensic-photo-danger"
      : "forensic-photo-card";

    document.getElementById("forensicEntryFace").innerHTML = rec.entryFaceDataUrl
      ? `<img src="${rec.entryFaceDataUrl}" alt="Ảnh lúc vào"/>`
      : makeDriverSvg(rec.entryVariant || "owner");
    const [ep1, ep2] = splitPlate(rec.plate);
    document.getElementById("forensicEntryPlate").innerHTML = makePlateSvg(ep1, ep2, false);

    document.getElementById("forensicExitFace").innerHTML = rec.exitFaceDataUrl
      ? `<img src="${rec.exitFaceDataUrl}" alt="Ảnh lúc ra"/>`
      : makeDriverSvg(rec.exitVariant || "owner");
    document.getElementById("forensicExitPlate").innerHTML = makePlateSvg(ep1, ep2, Boolean(rec.exitMuddy));

    document.getElementById("forensicEntryCap").textContent = `${rec.entryTime || rec.time} • Làn ${rec.entryLane || rec.lane}`;
    document.getElementById("forensicExitCap").textContent = rec.color === "navy"
      ? "Chưa có lượt ra (Xe vẫn đang trong bãi)"
      : `${rec.time} • Làn ${rec.lane}`;

    document.getElementById("forensicMetaTable").innerHTML = `
      <div><strong>Mã bản ghi:</strong> ${escapeXml(rec.recordId)}</div>
      <div><strong>Trạng thái:</strong> ${escapeXml(rec.label)} (${escapeXml(rec.fee)})</div>
      <div><strong>Phương tiện:</strong> ${escapeXml(rec.vehicleType || "Xe máy")} – <strong>${escapeXml(rec.plate)}</strong></div>
      <div><strong>Chủ xe:</strong> ${escapeXml(rec.ownerName)} (${escapeXml(rec.ownerId)})</div>
      <div><strong>Lúc vào bãi:</strong> ${escapeXml(rec.entryTime || rec.time)} (Làn ${rec.entryLane || rec.lane})</div>
      <div><strong>Lúc ra cổng:</strong> ${rec.color === "navy" ? "Đang gửi trong bãi" : `${escapeXml(rec.time)} (Làn ${rec.lane})`}</div>
      <div><strong>Xử lý:</strong> ${escapeXml(rec.method)}</div>
      <div><strong>Ghi chú:</strong> ${escapeXml(rec.note || "Đã lưu đủ dữ liệu")}</div>
    `;

    document.getElementById("forensicModal").classList.remove("hidden");
  }

  function downloadForensicPng() {
    const rec = currentModalRecord;
    if (!rec) return;
    const canvas = document.getElementById("forensicExportCanvas");
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 960, 580);

    ctx.fillStyle = rec.color === "red" ? "#b91c1c" : "#111827";
    ctx.fillRect(0, 0, 960, 74);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px Segoe UI, Arial";
    ctx.fillText("BIÊN BẢN ĐỐI CHIẾU DỮ LIỆU VÀO / RA – BÃI XE PTIT", 28, 34);
    ctx.font = "14px Segoe UI, Arial";
    ctx.fillText(`Mã bản ghi: ${rec.recordId} • Trạng thái: ${rec.label} • Phí: ${rec.fee}`, 28, 58);

    ctx.fillStyle = "#f9fafb";
    ctx.fillRect(28, 90, 904, 112);
    ctx.strokeStyle = "#e5e7eb";
    ctx.strokeRect(28, 90, 904, 112);
    ctx.fillStyle = "#111827";
    ctx.font = "bold 16px Segoe UI, Arial";
    ctx.fillText(`${rec.vehicleType || "Xe máy"} • Biển số: ${rec.plate}    |    Chủ xe: ${rec.ownerName} (${rec.ownerId})`, 46, 122);
    ctx.font = "14px Segoe UI, Arial";
    ctx.fillText(`Lúc vào: ${rec.entryTime || rec.time} (Làn ${rec.entryLane || rec.lane})    |    Lúc ra: ${rec.color === "navy" ? "Chưa ra" : rec.time + " (Làn " + rec.lane + ")"}`, 46, 152);
    ctx.fillStyle = rec.color === "red" ? "#b91c1c" : "#374151";
    ctx.fillText(`Xử lý & ghi chú: ${rec.method} — ${rec.note || ""}`, 46, 182);

    const drawBox = (boxId, x, y, w, h, title) => {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(x, y + 24, w, h);
      ctx.fillStyle = "#111827";
      ctx.font = "bold 13px Segoe UI, Arial";
      ctx.fillText(title, x, y + 16);

      const box = document.getElementById(boxId);
      const imgEl = box.querySelector("img");
      if (imgEl) {
        ctx.drawImage(imgEl, x, y + 24, w, h);
        return Promise.resolve();
      }
      const svgEl = box.querySelector("svg");
      if (!svgEl) return Promise.resolve();
      const svgData = new XMLSerializer().serializeToString(svgEl);
      const blob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      return new Promise((resolve) => {
        const im = new Image();
        im.onload = () => {
          ctx.drawImage(im, x, y + 24, w, h);
          URL.revokeObjectURL(url);
          resolve();
        };
        im.onerror = resolve;
        im.src = url;
      });
    };

    Promise.all([
      drawBox("forensicEntryFace", 28, 222, 240, 290, "1. NGƯỜI LÁI LÚC VÀO"),
      drawBox("forensicEntryPlate", 278, 222, 185, 290, "2. BIỂN SỐ LÚC VÀO"),
      drawBox("forensicExitFace", 495, 222, 240, 290, "3. NGƯỜI LÁI LÚC RA"),
      drawBox("forensicExitPlate", 745, 222, 185, 290, "4. BIỂN SỐ LÚC RA"),
    ]).then(() => {
      const link = document.createElement("a");
      link.download = `Doi_chieu_${rec.plate.replace(/[^a-zA-Z0-9]/g, "_")}_${rec.recordId}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      showToast("Đã tải xuống ảnh đối chiếu (.PNG).");
    });
  }

  // =========================================================================
  // HIỂN THỊ GIAO DIỆN (RENDER)
  // =========================================================================
  function renderAll() {
    renderTopControls();
    renderGuardPanel();
    renderStudentPanel();
  }

  function renderTopControls() {
    const ws = document.getElementById("workspace");
    ws.className = `workspace mode-${state.viewMode}`;
    document.querySelectorAll(".view-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === state.viewMode);
    });
    const sDot = document.getElementById("soundDot");
    sDot.className = state.soundEnabled ? "dot dot-green" : "dot dot-muted";
    document.getElementById("soundText").textContent = state.soundEnabled ? "Âm thanh: Bật" : "Âm thanh: Tắt";
  }

  function renderGuardPanel() {
    const veh = getActiveVehicle();
    const tariff = getActiveTariff();
    const feeStr = formatVnd(tariff.studentFee);
    const guestFeeStr = formatVnd(tariff.guestFee);

    document.querySelectorAll(".lane-mode-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.lanes) === state.lanesOpen);
    });
    const badgesEl = document.getElementById("laneBadges");
    if (state.lanesOpen === 1) {
      if (state.activeLane !== 1) state.activeLane = 1;
      badgesEl.innerHTML = `<button type="button" class="lane-pill active" data-active-lane="1">Làn 1</button>`;
    } else {
      badgesEl.innerHTML = `
        <button type="button" class="lane-pill ${state.activeLane === 1 ? "active" : ""}" data-active-lane="1">Làn 1</button>
        <button type="button" class="lane-pill ${state.activeLane === 2 ? "active" : ""}" data-active-lane="2">Làn 2</button>
      `;
    }
    badgesEl.querySelectorAll(".lane-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.activeLane = Number(pill.dataset.activeLane);
        saveAndSync();
        renderGuardPanel();
      });
    });

    document.getElementById("kpiParkedCount").textContent = `${state.parkedBikes.length} xe`;
    document.getElementById("kpiParkedNote").textContent = `${state.lanesOpen} làn mở`;
    document.getElementById("kpiAvgTime").textContent = `${state.avgExitSeconds.toFixed(1).replace(".", ",")} giây`;
    document.getElementById("kpiRevenue").textContent = formatVnd(state.autoRevenue);
    document.getElementById("kpiCashNote").textContent = `Khách ngoài: ${formatVnd(state.cashRevenue)}`;
    document.getElementById("kpiAlerts").textContent = `${state.alertCount} vụ`;
    document.querySelector(".kpi-alert").classList.toggle("has-alert", state.alertCount > 0);
    document.getElementById("kpiAlertsNote").textContent =
      state.alertCount > 0 ? "Đã khóa ảnh đối chiếu" : "Bình thường";

    document.querySelectorAll(".tariff-mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tariff === state.pricing.mode);
      if (b.dataset.tariff === "day") b.textContent = `Ban ngày (${formatVnd(state.pricing.dayStudent)})`;
      if (b.dataset.tariff === "night") b.textContent = `Buổi tối (${formatVnd(state.pricing.nightStudent)})`;
    });
    document.getElementById("scenSubGreen").textContent = `Biển rõ • Trừ ${feeStr}`;
    document.getElementById("scenSubOrange").textContent = `Nối mã tạm • Thu ${guestFeeStr}`;

    document.querySelectorAll(".scen-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.scenario === state.currentCheck.scenario);
    });

    const g = ensureGuestSession();
    const isGuestSelected = state.selectedSimTarget === "GUEST";
    const simPlateSel = document.getElementById("guardSimPlateSelect");
    if (simPlateSel) {
      const stuOpts = (state.student.vehicles || []).map((v) =>
        `<option value="${escapeXml(v.plate)}" ${!isGuestSelected && v.plate === veh.plate ? "selected" : ""}>${escapeXml(v.plate)} (${escapeXml(v.type)} – SV)</option>`
      ).join("");
      const guestOpt = `<option value="GUEST::${escapeXml(g.plate)}" ${isGuestSelected ? "selected" : ""}>${escapeXml(g.plate)} (Khách ngoài – ${escapeXml(g.tempId)})</option>`;
      simPlateSel.innerHTML = stuOpts + guestOpt;
    }

    const cc = state.currentCheck;
    const entryFaceEl = document.getElementById("entryFacePreview");
    const entryPlateEl = document.getElementById("entryPlatePreview");
    const isGuest = cc.entryVariant === "guest" || (cc.scenario === "idle" && isGuestSelected);
    const entryPlate = isGuest ? g.plate : veh.plate;
    const [ep1, ep2] = splitPlate(entryPlate);
    entryPlateEl.innerHTML = makePlateSvg(ep1, ep2, false);

    if (isGuest && g.entryFaceDataUrl) {
      entryFaceEl.innerHTML = `<img src="${g.entryFaceDataUrl}" alt="Ảnh khách ngoài lúc vào"/>`;
    } else if (!isGuest && state.student.entryFaceDataUrl) {
      entryFaceEl.innerHTML = `<img src="${state.student.entryFaceDataUrl}" alt="Ảnh người lái lúc vào"/>`;
    } else {
      entryFaceEl.innerHTML = makeDriverSvg(cc.entryVariant || (isGuest ? "guest" : "owner"));
    }
    document.getElementById("entryMetaText").textContent = isGuest
      ? `${g.entryTime} • Làn ${g.entryLane}`
      : `${state.student.entryTime} • Làn ${state.student.entryLane}`;
    document.getElementById("entryFooterInfo").innerHTML = isGuest
      ? `Khách ngoài • <strong>${escapeXml(g.plate)}</strong> • Mã tạm <strong>${escapeXml(g.tempId)}</strong>`
      : `${escapeXml(state.student.name)} • ${escapeXml(veh.type)} • <strong>${escapeXml(veh.plate)}</strong>`;

    const exitFaceEl = document.getElementById("exitFacePreview");
    const exitPlateEl = document.getElementById("exitPlatePreview");
    const displayExitPlate = isGuest ? g.plate : (cc.scenario === "idle" ? veh.plate : (cc.exitPlateText || veh.plate));
    const [xp1, xp2] = splitPlate(displayExitPlate);
    exitPlateEl.innerHTML = makePlateSvg(xp1, xp2, Boolean(cc.exitMuddy));
    document.getElementById("exitMetaText").textContent = cc.exitTime;

    if (cc.exitFaceDataUrl) {
      exitFaceEl.innerHTML = `<img src="${cc.exitFaceDataUrl}" alt="Ảnh người lái lúc ra"/>`;
      if (webcamStream) {
        document.getElementById("webcamVideo").classList.add("hidden");
        exitFaceEl.classList.remove("hidden");
      }
    } else {
      exitFaceEl.innerHTML = makeDriverSvg(cc.exitVariant || "owner");
      if (webcamStream && cc.scenario === "idle") {
        document.getElementById("webcamVideo").classList.remove("hidden");
        exitFaceEl.classList.add("hidden");
      }
    }

    document.getElementById("plateMatchScore").textContent = cc.plateScore;
    const pNum = parseInt(cc.plateScore, 10);
    const pBar = document.getElementById("plateMatchBar");
    pBar.style.width = isNaN(pNum) ? "0%" : `${pNum}%`;
    pBar.style.background = !isNaN(pNum) && pNum < 50 ? "#c2410c" : "#16a34a";

    const storageBadge = document.getElementById("dataStorageBadge");
    storageBadge.textContent = cc.storageLabel;
    storageBadge.className = `storage-pill ${cc.storageClass || "storage-idle"}`;

    const banner = document.getElementById("guardStatusBanner");
    banner.className = `status-banner status-${cc.color}`;
    const pillLabels = {
      idle: "ĐÈN CHỜ",
      green: "TỰ DUYỆT",
      orange: "THU TIỀN",
      yellow: "KIỂM TRA",
      red: "CHẶN XE",
    };
    document.getElementById("statusColorLabel").textContent = cc.lampLabel || pillLabels[cc.color] || "ĐÈN CHỜ";
    document.getElementById("statusHeading").textContent = cc.heading;
    document.getElementById("statusDetail").textContent = cc.detail;

    const actionBox = document.getElementById("statusActionContainer");
    actionBox.innerHTML = "";
    if (cc.pendingAction === "mask_rescan") {
      actionBox.innerHTML = `
        <button type="button" class="btn btn-dark" data-pending="unmask_match">Hạ khẩu trang (Đúng người)</button>
        <button type="button" class="btn btn-danger" data-pending="unmask_mismatch">Hạ khẩu trang (Sai người)</button>
      `;
    } else if (cc.pendingAction === "confirm_guest_cash") {
      actionBox.innerHTML = `<button type="button" class="btn btn-dark" data-pending="confirm_guest_cash">Đã thu ${guestFeeStr} – Cho qua</button>`;
    } else if (cc.pendingAction === "collect_cash_student") {
      actionBox.innerHTML = `<button type="button" class="btn btn-dark" data-pending="collect_cash_student">Đã thu ${feeStr} – Cho qua</button>`;
    } else if (cc.pendingAction === "open_forensic") {
      actionBox.innerHTML = `<button type="button" class="btn btn-danger" data-pending="open_forensic">Xuất biên bản 4 ảnh</button>`;
    } else if (cc.pendingAction === "view_current_record" && cc.activeRecordId) {
      actionBox.innerHTML = `<button type="button" class="btn btn-outline" data-pending="view_current_record">Xem cặp ảnh</button>`;
    }
    actionBox.querySelectorAll("[data-pending]").forEach((btn) => {
      btn.addEventListener("click", () => handlePendingAction(btn.dataset.pending));
    });

    // Kho dữ liệu Vào / Ra
    const aq = (document.getElementById("archiveSearchInput").value || "").trim().toLowerCase();
    const af = document.getElementById("archiveStatusFilter").value;
    const filteredLogs = state.logs.filter((l) => {
      const matchColor = af === "all" || l.color === af;
      const matchText =
        !aq ||
        l.plate.toLowerCase().includes(aq) ||
        (l.vehicleType || "").toLowerCase().includes(aq) ||
        (l.ownerName || "").toLowerCase().includes(aq) ||
        l.method.toLowerCase().includes(aq);
      return matchColor && matchText;
    });

    const logBody = document.getElementById("guardLogBody");
    logBody.innerHTML = filteredLogs.slice(0, 20).map((l) => `
      <tr>
        <td>${escapeXml(l.time)}</td>
        <td>Làn ${l.lane}</td>
        <td><strong>${escapeXml(l.plate)}</strong><br/><small style="color:#6b7280">${escapeXml(l.vehicleType || "Xe máy")}</small></td>
        <td><span class="tag tag-${l.color}">${escapeXml(l.label)}</span></td>
        <td>${escapeXml(l.method)}</td>
        <td><strong>${escapeXml(l.fee)}</strong></td>
        <td>
          <button type="button" class="btn btn-xs btn-outline" data-inspect-rec="${escapeXml(l.recordId)}">Xem ảnh</button>
        </td>
      </tr>
    `).join("");

    logBody.querySelectorAll("[data-inspect-rec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = findRecordById(btn.dataset.inspectRec);
        if (rec) openCompareModal(rec);
      });
    });

    // Tab Bảng giá Sáng / Tối
    document.getElementById("cfgDayStudentFee").value = state.pricing.dayStudent;
    document.getElementById("cfgNightStudentFee").value = state.pricing.nightStudent;
    document.getElementById("cfgDayGuestFee").value = state.pricing.dayGuest;
    document.getElementById("cfgNightGuestFee").value = state.pricing.nightGuest;
    document.getElementById("cfgNightStartHour").value = String(state.pricing.nightStartHour);

    const modeLabelMap = { day: "Cố định Ban ngày", night: "Cố định Buổi tối", auto: `Tự động (tối từ ${state.pricing.nightStartHour}:00)` };
    document.getElementById("pricingSummaryBox").innerHTML = `
      <div class="ps-row"><span>Chế độ đang chọn</span><strong>${escapeXml(modeLabelMap[state.pricing.mode] || "Ban ngày")}</strong></div>
      <div class="ps-row"><span>Khung đang áp dụng</span><strong>${escapeXml(tariff.periodLabel)}</strong></div>
      <div class="ps-row"><span>Sinh viên (trừ ví web)</span><strong>${feeStr}/lượt</strong></div>
      <div class="ps-row"><span>Khách ngoài (thu tiền mặt)</span><strong>${guestFeeStr}/lượt</strong></div>
      <p class="ps-note">Sinh viên đi qua cổng tự động trừ ví trả trước (không dùng thẻ từ, không tiền mặt). Khách ngoài trường trả tiền mặt trực tiếp tại chốt có bảo vệ đối chiếu ảnh.</p>
    `;

    // Danh sách xe đang gửi
    const q = (document.getElementById("parkedSearchInput").value || "").trim().toLowerCase();
    const filteredBikes = state.parkedBikes.filter(
      (b) => b.plate.toLowerCase().includes(q) || b.owner.toLowerCase().includes(q) || (b.vehicleType || "").toLowerCase().includes(q)
    );
    document.getElementById("parkedListCount").textContent = String(state.parkedBikes.length);
    document.getElementById("parkedListBody").innerHTML = filteredBikes.map((b) => `
      <tr>
        <td><strong>${escapeXml(b.plate)}</strong><br/><small style="color:#6b7280">${escapeXml(b.vehicleType || "Xe máy")}</small></td>
        <td>${escapeXml(b.owner)}</td>
        <td>${escapeXml(b.time)}</td>
        <td>Làn ${b.lane}</td>
        <td><span class="tag ${b.status.includes("Chưa") ? "tag-orange" : "tag-green"}">${escapeXml(b.status)}</span></td>
      </tr>
    `).join("");

    // Biểu đồ lưu lượng
    const hours = [
      { lbl: "07:00", val: 380, peak: true },
      { lbl: "09:00", val: 145, peak: false },
      { lbl: "11:30", val: 420, peak: true },
      { lbl: "14:00", val: 170, peak: false },
      { lbl: "17:30", val: 435, peak: true },
      { lbl: "19:30", val: 110, peak: false },
    ];
    document.getElementById("trafficChart").innerHTML = hours.map((h) => `
      <div class="t-bar-col">
        <span class="t-bar-val">${h.val}</span>
        <div class="t-bar ${h.peak ? "peak" : ""}" style="height: ${Math.round((h.val / 450) * 100)}%"></div>
        <span class="t-bar-lbl">${h.lbl}</span>
      </div>
    `).join("");
  }

  function renderStudentPanel() {
    const s = state.student;
    const veh = getActiveVehicle();
    const tariff = getActiveTariff();
    const feeStr = formatVnd(tariff.studentFee);

    document.getElementById("stuHeaderName").textContent = s.name;
    document.getElementById("stuHeaderSub").textContent = s.id;

    const miniAv = document.getElementById("stuMiniAvatar");
    const entryThumb = document.getElementById("stuEntryThumb");
    if (s.entryFaceDataUrl) {
      miniAv.innerHTML = `<img src="${s.entryFaceDataUrl}" alt="Ảnh đại diện"/>`;
      entryThumb.innerHTML = `<img src="${s.entryFaceDataUrl}" alt="Ảnh lúc vào"/>`;
    } else {
      const initials = s.name.trim().split(" ").pop().charAt(0).toUpperCase() || "A";
      miniAv.textContent = initials;
      entryThumb.innerHTML = makeDriverSvg("owner");
    }

    const theftBox = document.getElementById("stuTheftAlertBox");
    theftBox.classList.toggle("hidden", !s.theftBannerVisible);
    if (s.theftBannerVisible) {
      document.getElementById("stuTheftText").textContent = s.theftMessage;
    }

    const badge = document.getElementById("stuParkingBadge");
    if (s.theftBannerVisible) {
      badge.className = "stu-badge stu-badge-alert";
      badge.textContent = "Đang bị chặn";
    } else if (s.parkedInLot) {
      badge.className = "stu-badge stu-badge-parked";
      badge.textContent = "Đang gửi";
    } else {
      badge.className = "stu-badge stu-badge-out";
      badge.textContent = "Đã ra bãi";
    }
    document.getElementById("stuPlateDisplay").textContent = veh.plate;
    document.getElementById("stuModelDisplay").textContent = `${veh.type} • ${veh.model}`;
    document.getElementById("stuParkTimeDisplay").textContent = s.parkedInLot
      ? `Vào lúc ${s.entryTime} • Làn ${s.entryLane}`
      : `Lượt gần nhất đã rời bãi`;

    document.getElementById("stuAutoPlateHint").textContent =
      `Đã liên kết ${s.vehicles.length} biển số • Tự nhận diện khi qua cổng`;

    const balEl = document.getElementById("stuBalanceText");
    balEl.textContent = formatVnd(s.balance);
    balEl.classList.toggle("negative", s.balance < 0);
    if (s.balance < 0) {
      document.getElementById("stuBalanceNote").textContent = "Đang dùng lượt ứng trước, vui lòng nạp bù.";
    } else {
      const rides = Math.floor(s.balance / Math.max(1, tariff.studentFee));
      document.getElementById("stuBalanceNote").textContent = `Đủ cho ${rides} lượt qua cổng (${feeStr}/lượt ${tariff.periodLabel.toLowerCase()})`;
    }
    document.getElementById("stuTariffInfo").textContent =
      `Ban ngày ${formatVnd(state.pricing.dayStudent)} • Từ ${state.pricing.nightStartHour}:00 tối ${formatVnd(state.pricing.nightStudent)}`;

    // Tóm tắt an toàn và gạt nhanh ủy quyền (Tab Trang chủ)
    const toggleBorrowHome = document.getElementById("toggleBorrowHome");
    if (toggleBorrowHome) toggleBorrowHome.checked = s.borrowEnabled;
    const borrowHomeSub = document.getElementById("stuBorrowHomeSub");
    if (borrowHomeSub) {
      borrowHomeSub.textContent = s.borrowEnabled
        ? `Đang ủy quyền: ${s.borrowerName} (${s.borrowerId})`
        : "Tắt • Gạt bật khi cho bạn mượn xe";
    }
    const homeSafeEl = document.getElementById("stuHomeSafetySummary");
    const lockText = s.emergencyLock ? "Khóa khẩn cấp: Bật" : `Ứng 1 lượt: ${s.allowOverdraft ? "Bật" : "Tắt"}`;
    homeSafeEl.textContent = lockText;
    homeSafeEl.style.color = s.emergencyLock ? "#b91c1c" : "";

    // Lịch sử
    const items = state.history.filter((h) => historyFilter === "all" || h.type === historyFilter);
    const listEl = document.getElementById("stuHistoryList");
    listEl.innerHTML = items.map((h) => `
      <div class="h-item">
        <div>
          <strong>${escapeXml(h.title)}</strong>
          <small>${escapeXml(h.sub)}</small>
        </div>
        <div class="h-right">
          <span class="h-amount ${h.kind}">${escapeXml(h.amount)}</span>
          ${h.recordId ? `<button type="button" class="btn btn-xs btn-outline" data-stu-rec="${escapeXml(h.recordId)}">Xem ảnh</button>` : ""}
        </div>
      </div>
    `).join("");

    listEl.querySelectorAll("[data-stu-rec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = findRecordById(btn.dataset.stuRec);
        if (rec) openCompareModal(rec);
      });
    });

    // Tab Tài khoản
    document.getElementById("toggleOverdraft").checked = s.allowOverdraft;
    document.getElementById("toggleBorrow").checked = s.borrowEnabled;
    document.getElementById("borrowerDetailsBox").classList.toggle("hidden", !s.borrowEnabled);
    document.getElementById("borrowerNameInput").value = s.borrowerName;
    document.getElementById("borrowerIdInput").value = s.borrowerId;
    document.getElementById("toggleEmergencyLock").checked = s.emergencyLock;

    document.getElementById("profName").value = s.name;
    document.getElementById("profId").value = s.id;

    const vehListEl = document.getElementById("stuVehicleList");
    vehListEl.innerHTML = s.vehicles.map((v) => {
      const isParkedThis = v.id === veh.id && s.parkedInLot;
      return `
        <div class="veh-item ${isParkedThis ? "active" : ""}">
          <div class="veh-info">
            <span class="veh-type-tag">${escapeXml(v.type)}</span>
            <strong>${escapeXml(v.plate)}</strong>
            <small>${escapeXml(v.model)}</small>
          </div>
          <div class="veh-actions">
            ${isParkedThis
              ? `<span class="tag tag-green">Đang gửi</span>`
              : `<span class="tag tag-navy">Tự nhận diện</span>`}
            ${s.vehicles.length > 1
              ? `<button type="button" class="btn btn-xs btn-outline" data-del-veh="${escapeXml(v.id)}">Xóa</button>`
              : ""}
          </div>
        </div>
      `;
    }).join("");

    vehListEl.querySelectorAll("[data-del-veh]").forEach((btn) => {
      btn.addEventListener("click", () => removeVehicle(btn.dataset.delVeh));
    });
  }

  function removeVehicle(vehId) {
    if (state.student.vehicles.length <= 1) {
      showToast("Cần giữ lại ít nhất 1 phương tiện liên kết.");
      return;
    }
    state.student.vehicles = state.student.vehicles.filter((v) => v.id !== vehId);
    if (state.student.activeVehicleId === vehId) {
      state.student.activeVehicleId = state.student.vehicles[0].id;
    }
    updateStudentBikeInParkedList();
    saveAndSync();
    renderAll();
    showToast("Đã xóa phương tiện khỏi tài khoản.");
  }

  // =========================================================================
  // GẮN SỰ KIỆN
  // =========================================================================
  function bindEvents() {
    document.querySelectorAll(".view-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewMode = btn.dataset.view;
        saveAndSync(false);
        renderTopControls();
      });
    });

    document.getElementById("btnSoundToggle").addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      saveAndSync(false);
      renderTopControls();
    });

    document.getElementById("btnResetDemo").addEventListener("click", () => {
      state = getDefaultState();
      saveAndSync();
      renderAll();
      showToast("Đã đặt lại dữ liệu mẫu ban đầu.");
    });

    document.querySelectorAll(".lane-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.lanesOpen = Number(btn.dataset.lanes);
        saveAndSync();
        renderGuardPanel();
      });
    });

    document.querySelectorAll(".tariff-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pricing.mode = btn.dataset.tariff;
        saveAndSync();
        renderAll();
        const t = getActiveTariff();
        showToast(`Đã chuyển khung ${t.periodLabel}: Sinh viên ${formatVnd(t.studentFee)}.`);
      });
    });

    document.getElementById("pricingConfigForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const dayStudent = Number(document.getElementById("cfgDayStudentFee").value);
      const nightStudent = Number(document.getElementById("cfgNightStudentFee").value);
      const dayGuest = Number(document.getElementById("cfgDayGuestFee").value);
      const nightGuest = Number(document.getElementById("cfgNightGuestFee").value);
      const vals = [dayStudent, nightStudent, dayGuest, nightGuest];
      if (vals.some((v) => !Number.isFinite(v) || v < 1000 || v > 50000)) {
        showToast("Giá vé phải nằm trong khoảng 1.000đ – 50.000đ.");
        return;
      }
      state.pricing.dayStudent = dayStudent;
      state.pricing.nightStudent = nightStudent;
      state.pricing.dayGuest = dayGuest;
      state.pricing.nightGuest = nightGuest;
      state.pricing.nightStartHour = Number(document.getElementById("cfgNightStartHour").value) || 18;
      saveAndSync();
      renderAll();
      if (dayGuest < dayStudent || nightGuest < nightStudent) {
        showToast("Đã lưu bảng giá (Lưu ý: giá khách ngoài đang thấp hơn giá sinh viên).");
      } else {
        showToast("Đã lưu thiết lập bảng giá.");
      }
    });

    document.querySelectorAll(".scen-btn").forEach((btn) => {
      btn.addEventListener("click", () => runScenario(btn.dataset.scenario));
    });

    document.getElementById("btnToggleWebcam").addEventListener("click", toggleWebcam);
    document.getElementById("btnCamCheckIn").addEventListener("click", () => runCheckIn(true));
    document.getElementById("btnCamExitValid").addEventListener("click", () => {
      const img = captureWebcamFrame();
      if (!img) { showToast("Chưa lấy được khung hình từ Camera."); return; }
      runScenario("green", img);
    });
    document.getElementById("btnCamExitTheft").addEventListener("click", () => {
      const img = captureWebcamFrame();
      if (!img) { showToast("Chưa lấy được khung hình từ Camera."); return; }
      runScenario("red", img);
    });

    document.querySelectorAll(".guard-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".guard-tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".guard-tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const map = { logs: "guardTabLogs", pricing: "guardTabPricing", parked: "guardTabParked", traffic: "guardTabTraffic" };
        document.getElementById(map[btn.dataset.guardTab]).classList.add("active");
      });
    });

    document.getElementById("archiveSearchInput").addEventListener("input", renderGuardPanel);
    document.getElementById("archiveStatusFilter").addEventListener("change", renderGuardPanel);
    document.getElementById("parkedSearchInput").addEventListener("input", renderGuardPanel);

    // Sinh viên: 3 tab đáy
    document.querySelectorAll(".phone-nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchStudentTab(btn.dataset.stuTab));
    });

    document.getElementById("btnGoToAccountTab").addEventListener("click", () => switchStudentTab("account"));

    document.getElementById("guardSimPlateSelect").addEventListener("change", (e) => {
      const val = e.target.value;
      if (val.startsWith("GUEST::")) {
        const g = ensureGuestSession();
        state.selectedSimTarget = "GUEST";
        state.currentCheck = {
          scenario: "idle",
          color: "idle",
          lampLabel: null,
          heading: `Nhận diện khách ngoài • ${g.tempId}`,
          detail: `Biển ${g.plate} gắn lượt vào ${g.entryTime} (Làn ${g.entryLane}), không cần thẻ từ.`,
          plateScore: "99%",
          storageLabel: `Mã ${g.tempId}`,
          storageClass: "storage-pending",
          exitPlateText: g.plate,
          exitTime: "Đang chờ xe tới cổng ra",
          entryVariant: "guest",
          exitVariant: "guest",
          exitMuddy: false,
          exitFaceDataUrl: null,
          pendingAction: null,
          activeRecordId: null,
        };
        saveAndSync();
        renderAll();
        showToast(`Đã chọn khách ngoài ${g.plate} (Mã tạm ${g.tempId}).`);
        return;
      }

      const veh = findVehicleByPlate(val);
      if (!veh) return;
      state.selectedSimTarget = "STUDENT";
      state.student.activeVehicleId = veh.id;
      state.currentCheck.lampLabel = null;
      state.currentCheck.exitPlateText = veh.plate;
      state.currentCheck.entryVariant = "owner";
      state.currentCheck.exitVariant = "owner";
      updateStudentBikeInParkedList();
      saveAndSync();
      renderAll();
      showToast(`Camera nhận diện biển ${veh.plate} (${veh.type}) của ${state.student.name}.`);
    });

    document.getElementById("btnZeroBalance").addEventListener("click", () => {
      state.student.balance = 0;
      saveAndSync();
      renderAll();
      showToast("Đã đặt số dư về 0đ.");
    });

    document.getElementById("btnOpenQrModal").addEventListener("click", () => {
      const memo = `GUIXE ${state.student.id}`;
      document.getElementById("qrMemoText").textContent = memo;
      document.getElementById("qrCodePreview").innerHTML = makeQrSvg(memo);
      document.getElementById("btnConfirmQrTopup").textContent = `Xác nhận đã chuyển +${formatVnd(selectedQrAmount)}`;
      document.getElementById("qrModal").classList.remove("hidden");
    });

    document.querySelectorAll(".qr-amt-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedQrAmount = Number(btn.dataset.qrAmt);
        document.querySelectorAll(".qr-amt-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById("btnConfirmQrTopup").textContent = `Xác nhận đã chuyển +${formatVnd(selectedQrAmount)}`;
      });
    });

    document.getElementById("btnConfirmQrTopup").addEventListener("click", () => {
      state.student.balance += selectedQrAmount;
      state.history.unshift({
        id: Date.now(),
        recordId: null,
        type: "topup",
        title: selectedQrAmount === 55000 ? "Mua gói 20 lượt qua mã QR" : "Nạp tiền ví gửi xe qua mã QR",
        sub: `Lúc ${nowTimeStr()} • Nội dung: GUIXE ${state.student.id}`,
        amount: `+${formatVnd(selectedQrAmount)}`,
        kind: "plus",
      });
      document.getElementById("qrModal").classList.add("hidden");
      playTone("green");
      saveAndSync();
      renderAll();
      showToast(`Đã nạp thành công ${formatVnd(selectedQrAmount)}.`);
    });

    const guideBanner = document.getElementById("quickGuideBanner");
    if (guideBanner) {
      try {
        if (localStorage.getItem(GUIDE_KEY) === "1") guideBanner.classList.add("hidden");
      } catch (_) {}
      document.getElementById("btnCloseGuide").addEventListener("click", () => {
        guideBanner.classList.add("hidden");
        try { localStorage.setItem(GUIDE_KEY, "1"); } catch (_) {}
      });
      document.getElementById("btnOpenGuide").addEventListener("click", () => {
        guideBanner.classList.toggle("hidden");
      });
    }

    document.getElementById("toggleBorrowHome").addEventListener("change", (e) => {
      state.student.borrowEnabled = e.target.checked;
      saveAndSync();
      renderAll();
      showToast(e.target.checked ? "Đã bật Ủy quyền cho bạn mượn xe." : "Đã tắt Ủy quyền mượn xe.");
    });

    document.getElementById("toggleOverdraft").addEventListener("change", (e) => {
      state.student.allowOverdraft = e.target.checked;
      saveAndSync();
      renderStudentPanel();
    });
    document.getElementById("toggleBorrow").addEventListener("change", (e) => {
      state.student.borrowEnabled = e.target.checked;
      saveAndSync();
      renderStudentPanel();
      showToast(e.target.checked ? "Đã bật Ủy quyền cho bạn mượn xe." : "Đã tắt Ủy quyền mượn xe.");
    });
    document.getElementById("borrowerNameInput").addEventListener("input", (e) => {
      state.student.borrowerName = e.target.value;
      saveAndSync();
    });
    document.getElementById("borrowerIdInput").addEventListener("input", (e) => {
      state.student.borrowerId = e.target.value;
      saveAndSync();
    });
    document.getElementById("toggleEmergencyLock").addEventListener("change", (e) => {
      state.student.emergencyLock = e.target.checked;
      saveAndSync();
      renderStudentPanel();
      showToast(e.target.checked ? "Đã bật Khóa an ninh khẩn cấp." : "Đã tắt Khóa an ninh khẩn cấp.");
    });

    document.getElementById("btnStuApproveBorrow").addEventListener("click", () => {
      state.student.theftBannerVisible = false;
      state.student.borrowEnabled = true;

      const cc = state.currentCheck;
      if (cc && cc.color === "red") {
        if (state.alertCount > 0) state.alertCount -= 1;
        const veh = getActiveVehicle();
        const tariff = getActiveTariff();
        const feeStr = formatVnd(tariff.studentFee);

        if (state.student.balance < tariff.studentFee && !canUseOverdraft()) {
          cc.color = "orange";
          cc.lampLabel = "THU TIỀN";
          cc.heading = `Chủ xe đã ủy quyền • Ví thiếu ${feeStr}`;
          cc.detail = `Thu tiền mặt tại làn và cho ${veh.plate} qua chốt.`;
          cc.storageLabel = "Chờ thu tiền mặt";
          cc.storageClass = "storage-pending";
          cc.pendingAction = "collect_cash_student";
          playTone("orange");
          showToast("Đã xác nhận cho mượn — ví thiếu tiền, chốt thu tiền mặt.");
        } else {
          const { usedOverdraft, rec } = chargeStudentAndArchive(
            tariff.studentFee,
            "Chủ xe xác nhận ủy quyền từ xa",
            "green",
            "Xanh lá (Ủy quyền)",
            cc.exitVariant || "intruder",
            false,
            cc.exitFaceDataUrl,
            `${veh.type} • Chủ xe xác nhận cho mượn trên điện thoại`
          );
          cc.color = "green";
          cc.lampLabel = "ỦY QUYỀN";
          cc.heading = usedOverdraft
            ? `Chủ xe đã ủy quyền • Ứng 1 lượt (-${feeStr})`
            : `Chủ xe đã ủy quyền • Trừ ví ${feeStr}`;
          cc.detail = `${state.student.name} xác nhận cho mượn ${veh.plate}; đèn tự chuyển Xanh lá.`;
          cc.storageLabel = "Đã ủy quyền • Đã lưu";
          cc.storageClass = "storage-saved";
          cc.activeRecordId = rec.recordId;
          cc.pendingAction = "view_current_record";
          playTone("green");
          showToast("Đã ủy quyền cho mượn — chốt tự chuyển đèn Xanh lá.");
        }
      } else {
        showToast("Đã bật Ủy quyền cho mượn xe.");
      }

      saveAndSync();
      renderAll();
    });

    document.getElementById("btnStuConfirmSafe").addEventListener("click", () => {
      state.student.theftBannerVisible = false;
      saveAndSync();
      renderStudentPanel();
    });

    document.querySelectorAll(".h-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        historyFilter = btn.dataset.hfilter;
        document.querySelectorAll(".h-filter-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        renderStudentPanel();
      });
    });

    document.getElementById("btnToggleAddVehicle").addEventListener("click", () => {
      document.getElementById("addVehicleBox").classList.toggle("hidden");
    });

    document.getElementById("stuProfileForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.student.name = document.getElementById("profName").value.trim() || state.student.name;
      state.student.id = document.getElementById("profId").value.trim() || state.student.id;
      updateStudentBikeInParkedList();
      saveAndSync();
      renderAll();
      showToast("Đã cập nhật thông tin sinh viên.");
    });

    document.getElementById("addVehicleForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const type = document.getElementById("newVehType").value;
      const plate = document.getElementById("newVehPlate").value.trim().toUpperCase();
      const model = document.getElementById("newVehModel").value.trim();
      if (!plate || !model) return;
      if (!isValidVnPlate(plate)) {
        showToast("Biển số sai định dạng VN (ví dụ: 29E2-584.19, 29MĐ1-805.24 hoặc 51F-12345).");
        return;
      }
      if (state.student.vehicles.some((v) => v.plate === plate)) {
        showToast("Biển số này đã được liên kết.");
        return;
      }
      const newId = "veh_" + Date.now();
      state.student.vehicles.push({ id: newId, type, plate, model });
      if (!state.student.parkedInLot) {
        state.student.activeVehicleId = newId;
      }
      document.getElementById("newVehPlate").value = "";
      document.getElementById("newVehModel").value = "";
      document.getElementById("addVehicleBox").classList.add("hidden");
      updateStudentBikeInParkedList();
      saveAndSync();
      renderAll();
      showToast(`Đã liên kết ${type} (${plate}). Camera cổng sẽ tự nhận diện biển số này.`);
    });

    document.getElementById("btnUpdateSampleFace").addEventListener("click", () => {
      const img = captureWebcamFrame();
      if (!img) {
        showToast("Hãy bật Camera thật ở màn hình Bảo vệ trước khi chụp ảnh tham khảo.");
        return;
      }
      state.student.entryFaceDataUrl = img;
      saveAndSync();
      renderAll();
      showToast("Đã cập nhật ảnh chủ xe từ Camera thật.");
    });

    document.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => {
        document.getElementById(el.dataset.closeModal).classList.add("hidden");
      });
    });

    document.getElementById("btnDownloadForensicPng").addEventListener("click", downloadForensicPng);
    document.getElementById("btnPrintForensic").addEventListener("click", () => window.print());

    const tickClock = () => {
      document.getElementById("phoneClock").textContent = new Date().toTimeString().slice(0, 5);
    };
    tickClock();
    setInterval(tickClock, 15000);
  }

  bindEvents();
  renderAll();
})();
