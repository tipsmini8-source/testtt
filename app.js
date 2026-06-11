// Ganti nilai ini dengan URL deployment Google Apps Script Web App Anda.
const API_URL = "https://script.google.com/macros/s/AKfycbz7FFzj9rqLkZqoijkoLZl9d2JLu71Vq8oA9E9oedV_mNC-bmspwz_TU1b818ZOrqXcbw/exec";

const state = {
  barang: [],
  laporan: [],
  loadingCount: 0,
  activePage: "dashboard"
};

const pageInfo = {
  dashboard: ["Dashboard", "Ringkasan kondisi stok usaha Anda"],
  barang: ["Master Barang", "Kelola daftar dan informasi barang"],
  mutasi: ["Mutasi Stok", "Catat pergerakan stok barang"],
  laporan: ["Laporan Stok", "Rekap posisi dan pergerakan stok"]
};

const el = {
  sidebar: document.getElementById("sidebar"),
  sidebarOverlay: document.getElementById("sidebarOverlay"),
  pageTitle: document.getElementById("pageTitle"),
  pageSubtitle: document.getElementById("pageSubtitle"),
  loadingOverlay: document.getElementById("loadingOverlay"),
  loadingText: document.getElementById("loadingText"),
  connectionStatus: document.getElementById("connectionStatus"),
  barangTableBody: document.getElementById("barangTableBody"),
  dashboardLowStock: document.getElementById("dashboardLowStock"),
  reportTableBody: document.getElementById("reportTableBody"),
  mutasiBarang: document.getElementById("mutasiBarang"),
  barangModal: document.getElementById("barangModal"),
  editBarangModal: document.getElementById("editBarangModal")
};

document.addEventListener("DOMContentLoaded", init);

function init() {
  setDefaultDates();
  bindEvents();
  document.getElementById("currentDate").textContent = new Intl.DateTimeFormat("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  }).format(new Date());

  renderBarang();
  renderLaporan();
  renderDashboard();

  if (!isApiConfigured()) {
    setConnectionStatus("error", "URL API belum diisi");
    showToast("Isi API_URL di app.js untuk mulai mengambil data.", "info", 6000);
    return;
  }

  loadInitialData();
}

function bindEvents() {
  document.querySelectorAll("[data-page], [data-go-page]").forEach((button) => {
    button.addEventListener("click", () => navigateTo(button.dataset.page || button.dataset.goPage));
  });

  document.getElementById("menuButton").addEventListener("click", toggleSidebar);
  el.sidebarOverlay.addEventListener("click", closeSidebar);
  document.getElementById("refreshButton").addEventListener("click", refreshActivePage);
  document.getElementById("openBarangModal").addEventListener("click", openBarangModal);
  document.querySelectorAll("[data-close-modal]").forEach((node) => node.addEventListener("click", closeBarangModal));
  document.querySelectorAll("[data-close-edit-modal]").forEach((node) => node.addEventListener("click", closeEditBarangModal));
  document.getElementById("barangForm").addEventListener("submit", submitBarang);
  document.getElementById("editBarangForm").addEventListener("submit", submitEditBarang);
  el.barangTableBody.addEventListener("click", handleBarangTableClick);
  document.getElementById("mutasiForm").addEventListener("submit", submitMutasi);
  document.getElementById("reportFilter").addEventListener("submit", (event) => {
    event.preventDefault();
    loadLaporan(true);
  });
  document.getElementById("barangSearch").addEventListener("input", (event) => renderBarang(event.target.value));
  document.getElementById("printReport").addEventListener("click", () => window.print());
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeBarangModal();
      closeEditBarangModal();
      closeSidebar();
    }
  });
}

async function loadInitialData() {
  showLoading("Menghubungkan ke server...");
  try {
    await pingApi();
    await loadBarang(false);
    await loadLaporan(false);
  } finally {
    hideLoading();
  }
}

async function pingApi() {
  try {
    await apiGet("ping", {}, true);
    setConnectionStatus("connected", "Terhubung");
  } catch (error) {
    setConnectionStatus("error", "Gagal terhubung");
    showToast(error.message, "error");
  }
}

async function loadBarang(showLoader = true) {
  if (!ensureApiConfigured()) return;
  if (showLoader) showLoading("Memuat daftar barang...");
  try {
    const response = await apiGet("getBarang");
    state.barang = extractArray(response);
    renderBarang(document.getElementById("barangSearch").value);
    populateBarangOptions();
    renderDashboard();
  } catch (error) {
    showToast(`Gagal memuat barang: ${error.message}`, "error");
  } finally {
    if (showLoader) hideLoading();
  }
}

async function loadLaporan(showLoader = true) {
  if (!ensureApiConfigured()) return;
  const start = document.getElementById("reportStart").value;
  const end = document.getElementById("reportEnd").value;

  if (!start || !end || start > end) {
    showToast("Rentang tanggal laporan tidak valid.", "error");
    return;
  }

  if (showLoader) showLoading("Menyusun laporan stok...");
  try {
    const response = await apiGet("getLaporanStok", { start, end });
    state.laporan = extractArray(response);
    renderLaporan();
    renderDashboard();
  } catch (error) {
    showToast(`Gagal memuat laporan: ${error.message}`, "error");
  } finally {
    if (showLoader) hideLoading();
  }
}

async function submitBarang(event) {
  event.preventDefault();
  if (!ensureApiConfigured()) return;

  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const formData = new FormData(form);
  const data = {
    nama_barang: formData.get("nama_barang").trim(),
    kategori: formData.get("kategori").trim(),
    satuan: formData.get("satuan").trim(),
    stok_awal: toNumber(formData.get("stok_awal")),
    stok_minimum: toNumber(formData.get("stok_minimum")),
    harga_jual: toNumber(formData.get("harga_jual"))
  };

  showLoading("Menyimpan barang...");
  try {
    await apiPost("addBarang", data);
    showToast("Barang berhasil ditambahkan.", "success");
    form.reset();
    closeBarangModal();
    await loadBarang(false);
    await loadLaporan(false);
  } catch (error) {
    showToast(`Gagal menambah barang: ${error.message}`, "error");
  } finally {
    hideLoading();
  }
}

async function submitEditBarang(event) {
  event.preventDefault();
  if (!ensureApiConfigured()) return;

  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const formData = new FormData(form);
  const data = {
    id_barang: formData.get("id_barang"),
    nama_barang: formData.get("nama_barang").trim(),
    kategori: formData.get("kategori").trim(),
    satuan: formData.get("satuan").trim(),
    stok_awal: toNumber(formData.get("stok_awal")),
    stok_minimum: toNumber(formData.get("stok_minimum")),
    harga_jual: toNumber(formData.get("harga_jual")),
    aktif: formData.get("aktif") === "on"
  };

  showLoading("Menyimpan perubahan barang...");
  try {
    await apiPost("updateBarang", data);
    closeEditBarangModal();
    showToast("Barang berhasil diperbarui.", "success");
    await loadBarang(false);
    await loadLaporan(false);
  } catch (error) {
    showToast(`Gagal memperbarui barang: ${error.message}`, "error");
  } finally {
    hideLoading();
  }
}

async function submitMutasi(event) {
  event.preventDefault();
  if (!ensureApiConfigured()) return;

  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const formData = new FormData(form);
  const selected = state.barang.find((item) => String(getBarangId(item)) === String(formData.get("id_barang")));

  if (!selected) {
    showToast("Barang yang dipilih tidak ditemukan.", "error");
    return;
  }

  const data = {
    tanggal: formData.get("tanggal"),
    jenis: formData.get("jenis"),
    id_barang: getBarangId(selected),
    nama_barang: selected.nama_barang || selected.nama || "",
    qty: toNumber(formData.get("qty")),
    keterangan: formData.get("keterangan").trim()
  };

  if (data.qty <= 0) {
    showToast("Qty harus lebih dari 0.", "error");
    return;
  }

  showLoading("Menyimpan mutasi stok...");
  try {
    await apiPost("addMutasi", data);
    showToast("Mutasi stok berhasil disimpan.", "success");
    form.reset();
    document.getElementById("mutasiTanggal").value = toDateInput(new Date());
    await loadBarang(false);
    await loadLaporan(false);
  } catch (error) {
    showToast(`Gagal menyimpan mutasi: ${error.message}`, "error");
  } finally {
    hideLoading();
  }
}

async function apiGet(action, params = {}, allowText = false) {
  const url = new URL(API_URL);
  url.searchParams.set("action", action);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

  const response = await fetch(url.toString(), { method: "GET", redirect: "follow" });
  return parseApiResponse(response, allowText);
}

async function apiPost(action, data) {
  const response = await fetch(API_URL, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, data })
  });
  return parseApiResponse(response);
}

async function parseApiResponse(response, allowText = false) {
  if (!response.ok) throw new Error(`Server merespons HTTP ${response.status}`);

  const text = await response.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    if (allowText && text.trim()) return { success: true, message: text.trim() };
    throw new Error("Respons server bukan JSON yang valid");
  }

  if (result && (result.success === false || result.status === "error" || result.error)) {
    throw new Error(result.message || result.error || "Terjadi kesalahan pada server");
  }
  return result;
}

function extractArray(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response?.result)) return response.result;
  if (Array.isArray(response?.items)) return response.items;
  return [];
}

function renderBarang(search = "") {
  const query = search.trim().toLowerCase();
  const items = state.barang.filter((item) => {
    const haystack = `${item.nama_barang || item.nama || ""} ${item.kategori || ""}`.toLowerCase();
    return haystack.includes(query);
  });

  document.getElementById("barangCount").textContent = `${formatNumber(items.length)} barang`;
  if (!items.length) {
    el.barangTableBody.innerHTML = emptyRow(9, query ? "Barang yang dicari tidak ditemukan." : "Belum ada data barang.");
    return;
  }

  el.barangTableBody.innerHTML = items.map((item, index) => {
    const stok = getCurrentStock(item);
    const minimum = toNumber(item.stok_minimum);
    const status = getStatus(item, stok, minimum);
    return `<tr>
      <td>${index + 1}</td>
      <td><strong>${escapeHtml(item.nama_barang || item.nama || "-")}</strong></td>
      <td>${escapeHtml(item.kategori || "-")}</td>
      <td>${escapeHtml(item.satuan || "-")}</td>
      <td><strong>${formatNumber(stok)}</strong></td>
      <td>${formatNumber(minimum)}</td>
      <td>${formatRupiah(item.harga_jual)}</td>
      <td>${statusBadge(status)}</td>
      <td><button class="action-button" type="button" data-edit-barang="${escapeHtml(getBarangId(item))}">Edit</button></td>
    </tr>`;
  }).join("");
}

function renderDashboard() {
  const lowStock = state.barang.filter((item) => {
    const stok = getCurrentStock(item);
    return getStatus(item, stok, toNumber(item.stok_minimum)) === "MINIM";
  });

  document.getElementById("statTotalBarang").textContent = formatNumber(state.barang.length);
  document.getElementById("statStokMinim").textContent = formatNumber(lowStock.length);
  document.getElementById("statMasuk").textContent = formatNumber(sumField(state.laporan, "masuk"));
  document.getElementById("statPakai").textContent = formatNumber(sumField(state.laporan, "pakai"));
  document.getElementById("statRusak").textContent = formatNumber(sumField(state.laporan, "rusak"));

  if (!lowStock.length) {
    el.dashboardLowStock.innerHTML = emptyRow(4, "Tidak ada barang dengan stok minim.");
    return;
  }

  el.dashboardLowStock.innerHTML = lowStock.slice(0, 6).map((item) => {
    const stok = getCurrentStock(item);
    return `<tr><td><strong>${escapeHtml(item.nama_barang || item.nama || "-")}</strong></td><td>${formatNumber(stok)} ${escapeHtml(item.satuan || "")}</td><td>${formatNumber(item.stok_minimum)}</td><td>${statusBadge("MINIM")}</td></tr>`;
  }).join("");
}

function renderLaporan() {
  const start = document.getElementById("reportStart").value;
  const end = document.getElementById("reportEnd").value;
  document.getElementById("reportPeriod").textContent = start && end
    ? `Periode ${formatDate(start)} - ${formatDate(end)}`
    : "Periode -";
  document.getElementById("reportCount").textContent = `${formatNumber(state.laporan.length)} data`;

  if (!state.laporan.length) {
    el.reportTableBody.innerHTML = emptyRow(11, "Belum ada data laporan pada periode ini.");
    return;
  }

  el.reportTableBody.innerHTML = state.laporan.map((item) => {
    const akhir = toNumber(item.stok_akhir);
    const minimum = toNumber(item.stok_minimum);
    const status = getStatus(item, akhir, minimum);
    return `<tr>
      <td><strong>${escapeHtml(item.nama_barang || item.nama || "-")}</strong></td>
      <td>${escapeHtml(item.kategori || "-")}</td>
      <td>${escapeHtml(item.satuan || "-")}</td>
      <td>${formatNumber(item.stok_awal)}</td>
      <td>${formatNumber(item.masuk)}</td>
      <td>${formatNumber(item.pakai)}</td>
      <td>${formatNumber(item.rusak)}</td>
      <td>${formatNumber(item.adjustment)}</td>
      <td><strong>${formatNumber(akhir)}</strong></td>
      <td>${formatNumber(minimum)}</td>
      <td>${statusBadge(status)}</td>
    </tr>`;
  }).join("");
}

function populateBarangOptions() {
  const selectedValue = el.mutasiBarang.value;
  el.mutasiBarang.innerHTML = `<option value="">Pilih barang</option>${state.barang.map((item) => {
    const id = getBarangId(item);
    const name = item.nama_barang || item.nama || "Tanpa nama";
    return `<option value="${escapeHtml(id)}">${escapeHtml(name)} - stok ${formatNumber(getCurrentStock(item))}</option>`;
  }).join("")}`;
  el.mutasiBarang.value = selectedValue;
}

function handleBarangTableClick(event) {
  const button = event.target.closest("[data-edit-barang]");
  if (!button) return;
  openEditBarangModal(button.dataset.editBarang);
}

function navigateTo(page) {
  state.activePage = page;
  document.querySelectorAll(".page").forEach((node) => node.classList.toggle("active", node.id === `page-${page}`));
  document.querySelectorAll(".nav-item").forEach((node) => node.classList.toggle("active", node.dataset.page === page));
  el.pageTitle.textContent = pageInfo[page][0];
  el.pageSubtitle.textContent = pageInfo[page][1];
  closeSidebar();

  if (page === "barang" && isApiConfigured() && !state.barang.length) loadBarang();
  if (page === "laporan" && isApiConfigured() && !state.laporan.length) loadLaporan();
}

function refreshActivePage() {
  if (state.activePage === "laporan") return loadLaporan();
  if (state.activePage === "barang") return loadBarang();
  if (state.activePage === "mutasi") return loadBarang();
  if (!ensureApiConfigured()) return;

  showLoading("Memperbarui dashboard...");
  Promise.all([loadBarang(false), loadLaporan(false)]).finally(hideLoading);
}

function setDefaultDates() {
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  document.getElementById("mutasiTanggal").value = toDateInput(today);
  document.getElementById("reportStart").value = toDateInput(firstDay);
  document.getElementById("reportEnd").value = toDateInput(today);
}

function getBarangId(item) {
  return item.id_barang ?? item.id ?? item.ID ?? "";
}

function getCurrentStock(item) {
  return toNumber(item.stok_akhir ?? item.stok_saat_ini ?? item.stok ?? item.stok_awal);
}

function getStatus(item, stok, minimum) {
  const apiStatus = String(item.status || "").toUpperCase();
  if (apiStatus === "MINIM" || apiStatus === "AMAN") return apiStatus;
  return stok <= minimum ? "MINIM" : "AMAN";
}

function sumField(items, field) {
  return items.reduce((total, item) => total + toNumber(item[field]), 0);
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(toNumber(value));
}

function formatRupiah(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0
  }).format(toNumber(value));
}

function formatDate(dateString) {
  if (!dateString) return "-";
  const [year, month, day] = dateString.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(new Date(year, month - 1, day));
}

function toDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function statusBadge(status) {
  const normalized = status === "MINIM" ? "MINIM" : "AMAN";
  return `<span class="status-badge ${normalized.toLowerCase()}">${normalized}</span>`;
}

function emptyRow(columns, message) {
  return `<tr><td class="empty-cell" colspan="${columns}">${escapeHtml(message)}</td></tr>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showLoading(message = "Memuat data...") {
  state.loadingCount += 1;
  el.loadingText.textContent = message;
  el.loadingOverlay.classList.add("show");
}

function hideLoading() {
  state.loadingCount = Math.max(0, state.loadingCount - 1);
  if (state.loadingCount === 0) el.loadingOverlay.classList.remove("show");
}

function showToast(message, type = "info", duration = 4000) {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.getElementById("toastContainer").appendChild(toast);
  setTimeout(() => toast.remove(), duration);
}

function setConnectionStatus(type, message) {
  el.connectionStatus.classList.remove("connected", "error");
  el.connectionStatus.classList.add(type);
  el.connectionStatus.querySelector("small").textContent = message;
}

function isApiConfigured() {
  return API_URL.startsWith("https://") && !API_URL.includes("ISI_URL_APPS_SCRIPT");
}

function ensureApiConfigured() {
  if (isApiConfigured()) return true;
  showToast("Isi API_URL di app.js terlebih dahulu.", "error");
  return false;
}

function openBarangModal() {
  el.barangModal.classList.add("open");
  el.barangModal.setAttribute("aria-hidden", "false");
  setTimeout(() => el.barangModal.querySelector("input").focus(), 100);
}

function closeBarangModal() {
  el.barangModal.classList.remove("open");
  el.barangModal.setAttribute("aria-hidden", "true");
}

function openEditBarangModal(idBarang) {
  const item = state.barang.find((barang) => String(getBarangId(barang)) === String(idBarang));
  if (!item) {
    showToast("Data barang tidak ditemukan.", "error");
    return;
  }

  const form = document.getElementById("editBarangForm");
  form.elements.id_barang.value = getBarangId(item);
  form.elements.nama_barang.value = item.nama_barang || item.nama || "";
  form.elements.kategori.value = item.kategori || "";
  form.elements.satuan.value = item.satuan || "";
  form.elements.stok_awal.value = toNumber(item.stok_awal);
  form.elements.stok_minimum.value = toNumber(item.stok_minimum);
  form.elements.harga_jual.value = toNumber(item.harga_jual);
  form.elements.aktif.checked = toBoolean(item.aktif, true);

  el.editBarangModal.classList.add("open");
  el.editBarangModal.setAttribute("aria-hidden", "false");
  setTimeout(() => form.elements.nama_barang.focus(), 100);
}

function closeEditBarangModal() {
  el.editBarangModal.classList.remove("open");
  el.editBarangModal.setAttribute("aria-hidden", "true");
}

function toBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || value === "") return defaultValue;
  if (typeof value === "string") return !["false", "0", "tidak", "nonaktif"].includes(value.toLowerCase());
  return Boolean(value);
}

function toggleSidebar() {
  el.sidebar.classList.toggle("open");
  el.sidebarOverlay.classList.toggle("show");
}

function closeSidebar() {
  el.sidebar.classList.remove("open");
  el.sidebarOverlay.classList.remove("show");
}
