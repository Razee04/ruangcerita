// Toggle navigasi pada layar kecil dan tutup menu setelah tautan dipilih.
const menuToggle = document.querySelector(".menu-toggle");
const menu = document.querySelector("#primary-menu");

if (menuToggle && menu) {
    menuToggle.addEventListener("click", () => {
        const isOpen = menu.classList.toggle("is-open");
        menuToggle.setAttribute("aria-expanded", String(isOpen));
        menuToggle.setAttribute("aria-label", isOpen ? "Tutup menu" : "Buka menu");
        menuToggle.textContent = isOpen ? "×" : "☰";
    });

    menu.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
            menu.classList.remove("is-open");
            menuToggle.setAttribute("aria-expanded", "false");
            menuToggle.setAttribute("aria-label", "Buka menu");
            menuToggle.textContent = "☰";
        });
    });
}

// Carousel portofolio
const carousel = document.querySelector(".portfolio-carousel");

if (carousel) {
    const slides = [...carousel.querySelectorAll(".carousel-slide")];
    const dotsContainer = carousel.querySelector(".carousel-dots");
    let activeSlide = 0;
    let autoplay;

    function showSlide(index) {
        activeSlide = (index + slides.length) % slides.length;
        slides.forEach((slide, slideIndex) => {
            const isActive = slideIndex === activeSlide;
            slide.classList.toggle("is-active", isActive);
            slide.setAttribute("aria-hidden", String(!isActive));
            dotsContainer.children[slideIndex].setAttribute("aria-current", String(isActive));
        });
    }

    function restartAutoplay() {
        window.clearInterval(autoplay);
        autoplay = window.setInterval(() => showSlide(activeSlide + 1), 3000);
    }

    slides.forEach((_, index) => {
        const dot = document.createElement("button");
        dot.className = "carousel-dot";
        dot.type = "button";
        dot.setAttribute("aria-label", `Tampilkan foto ${index + 1}`);
        dot.setAttribute("aria-current", String(index === activeSlide));
        dot.addEventListener("click", () => {
            showSlide(index);
            restartAutoplay();
        });
        dotsContainer.append(dot);
    });

    carousel.querySelector(".carousel-control--prev").addEventListener("click", () => {
        showSlide(activeSlide - 1);
        restartAutoplay();
    });
    carousel.querySelector(".carousel-control--next").addEventListener("click", () => {
        showSlide(activeSlide + 1);
        restartAutoplay();
    });
    carousel.addEventListener("mouseenter", () => window.clearInterval(autoplay));
    carousel.addEventListener("mouseleave", restartAutoplay);
    carousel.addEventListener("focusin", () => window.clearInterval(autoplay));
    carousel.addEventListener("focusout", (event) => {
        if (!carousel.contains(event.relatedTarget)) restartAutoplay();
    });
    restartAutoplay();
}

/* Login klien (tanpa database): cek kode + password, lalu arahkan ke halaman foto klien. */
(function () {
    const KEY = "rc_galeri_klien";
    const form = document.getElementById("login-form");
    if (!form) return;

    const err = document.getElementById("login-error");
    let gagal = 0, kunciSampai = 0;

    async function sha256(teks) {
        const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(teks));
        return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    const cari = (id) => (window.GALERI_KLIEN || []).find((k) => k.id === id);

    const sudah = cari(sessionStorage.getItem(KEY));
    if (sudah) { location.replace(sudah.halaman); return; }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        err.textContent = "";
        if (Date.now() < kunciSampai) { err.textContent = "Terlalu banyak percobaan. Coba lagi sebentar."; return; }
        const id = form.kode.value.trim().toLowerCase();
        const k = cari(id);
        const hash = await sha256(id + ":" + form.pw.value);
        if (k && hash === k.hash) {
            sessionStorage.setItem(KEY, id);
            location.href = k.halaman;
        } else {
            gagal++;
            if (gagal >= 5) { kunciSampai = Date.now() + 30000; gagal = 0; }
            err.textContent = "Kode atau password salah.";
        }
    });
})();

window.GALERI_KLIEN = [
    { id: "demo", nama: "Klien Demo", hash: "b0c2e639eedf612b7f964a045c290a0b0df0dff23a803fc606ebbaf5a9342b85", halaman: "klien/demo.html" }
];

/* ==========================================================================
   Sistem Booking Jadwal & QRIS DP 50% Terhubung ke Supabase
   ========================================================================== */
(function () {
    const bookingForm = document.getElementById("booking-form");
    if (!bookingForm) return;

    // GANTI 2 BARIS INI DENGAN KUNCI SUPABASE KAMU
    const SUPABASE_URL = "https://iltrkjqzwhqfgjgayree.supabase.co/rest/v1/";
    const SUPABASE_ANON_KEY = "sb_publishable_0HZrpL7lAMjKTrS6fJZfSA_KetNkLrA";
    const WA_ADMIN = "6282220052600";

    const PAKET_DATA = {
        intimate: { nama: "Paket Intimate", harga: 500000, durasi: "1 Jam" },
        storyteller: { nama: "Paket Storyteller", harga: 1000000, durasi: "2 Jam" },
        everlasting: { nama: "Paket Everlasting", harga: 1500000, durasi: "3 Jam" }
    };

    const JAM_SLOTS = [
        { id: "07:30", label: "07.30 WIB", ket: "Sesi Pagi (Cahaya Lembut)" },
        { id: "10:00", label: "10.00 WIB", ket: "Sesi Menjelang Siang" },
        { id: "13:30", label: "13.30 WIB", ket: "Sesi Siang" },
        { id: "16:00", label: "16.00 WIB", ket: "Sesi Sore (Golden Hour)" }
    ];

    const elPaket = document.getElementById("booking-paket");
    const elKategori = document.getElementById("booking-kategori");
    const elTanggal = document.getElementById("booking-tanggal");
    const elLokasi = document.getElementById("booking-lokasi");
    const elSlotGrid = document.getElementById("slot-grid");
    const elSlotHint = document.getElementById("slot-hint");
    const elInfoDurasi = document.getElementById("info-durasi");
    const elErr = document.getElementById("booking-error");
    const modal = document.getElementById("qris-modal");
    const btnCloseModal = document.getElementById("qris-close");

    let selectedSlot = "";
    const formatRupiah = (angka) => "Rp" + angka.toLocaleString("id-ID");

    const sbHeaders = {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json"
    };

    async function fetchBookedByDate(tanggal) {
        try {
            const res = await fetch(`${SUPABASE_URL}/rest/v1/bookings?tanggal=eq.${tanggal}&select=jam`, {
                headers: sbHeaders
            });
            if (!res.ok) return [];
            return await res.json();
        } catch (err) {
            console.error("Gagal mengambil slot dari Supabase:", err);
            return [];
        }
    }

    async function insertBookingToSupabase(payload) {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/bookings`, {
            method: "POST",
            headers: { ...sbHeaders, "Prefer": "return=representation" },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const detail = await res.text();
            throw new Error(detail);
        }
        return await res.json();
    }

    const todayStr = new Date().toISOString().split("T")[0];
    elTanggal.min = todayStr;
    elTanggal.value = todayStr;

    const params = new URLSearchParams(window.location.search);
    const paramPaket = params.get("paket");
    if (paramPaket && PAKET_DATA[paramPaket]) {
        elPaket.value = paramPaket;
    }

    async function renderSlots() {
        const tanggal = elTanggal.value;
        const paket = PAKET_DATA[elPaket.value];
        elSlotHint.textContent = "Mengecek ketersediaan jadwal real-time...";
        elSlotGrid.innerHTML = "";
        selectedSlot = "";

        const booked = await fetchBookedByDate(tanggal);

        JAM_SLOTS.forEach((slot) => {
            const isBooked = booked.some((b) => b.jam === slot.id);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "slot-btn";
            btn.disabled = isBooked;
            btn.innerHTML = `
                <strong>${slot.label} (${paket.durasi})</strong>
                <span>${isBooked ? "Sudah Dibooking (Penuh)" : slot.ket}</span>
            `;

            if (!isBooked) {
                btn.addEventListener("click", () => {
                    elSlotGrid.querySelectorAll(".slot-btn").forEach((b) => b.classList.remove("is-selected"));
                    btn.classList.add("is-selected");
                    selectedSlot = slot.label;
                    updateSummary();
                });
            }
            elSlotGrid.appendChild(btn);
        });

        elSlotHint.textContent = `Menampilkan ketersediaan fotografer untuk tanggal ${tanggal}.`;
        updateSummary();
    }

    function updateSummary() {
        const paket = PAKET_DATA[elPaket.value];
        const dp = paket.harga * 0.5;
        const sisa = paket.harga - dp;

        elInfoDurasi.textContent = `Durasi ${paket.durasi} / sesi`;
        document.getElementById("sum-paket-nama").textContent = paket.nama;
        document.getElementById("sum-durasi").textContent = `Durasi sesi: ${paket.durasi}`;
        document.getElementById("sum-kategori").textContent = elKategori.value;
        document.getElementById("sum-tanggal").textContent = elTanggal.value || "Belum dipilih";
        document.getElementById("sum-jam").textContent = selectedSlot ? `${selectedSlot} (${paket.durasi})` : "Belum dipilih";
        document.getElementById("sum-lokasi").textContent = elLokasi.value;

        document.getElementById("sum-harga-total").textContent = formatRupiah(paket.harga);
        document.getElementById("sum-harga-dp").textContent = formatRupiah(dp);
        document.getElementById("sum-harga-sisa").textContent = formatRupiah(sisa);
    }

    function generateQrisImage(kodeBooking, nominalText) {
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 440;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = "#202b25";
        ctx.font = "bold 22px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("QRIS • RUANG CERITA", 200, 38);

        ctx.font = "14px sans-serif";
        ctx.fillStyle = "#6d756e";
        ctx.fillText(`Kode: ${kodeBooking} | DP: ${nominalText}`, 200, 62);

        const size = 21;
        const cell = 12;
        const startX = (400 - size * cell) / 2;
        const startY = 85;
        ctx.fillStyle = "#202b25";

        for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
                const isFinder =
                    (r < 7 && c < 7) ||
                    (r < 7 && c >= size - 7) ||
                    (r >= size - 7 && c < 7);
                const finderBorder =
                    isFinder &&
                    (r === 0 || r === 6 || c === 0 || c === 6 ||
                     r === size - 1 || r === size - 7 || c === size - 1 || c === size - 7 ||
                     (r >= 2 && r <= 4 && c >= 2 && c <= 4) ||
                     (r >= 2 && r <= 4 && c >= size - 5 && c <= size - 3) ||
                     (r >= size - 5 && r <= size - 3 && c >= 2 && c <= 4));

                const seed = (kodeBooking.charCodeAt(r % kodeBooking.length) + r * 17 + c * 31) % 5;
                if (finderBorder || (!isFinder && seed < 2)) {
                    ctx.fillRect(startX + c * cell, startY + r * cell, cell - 1, cell - 1);
                }
            }
        }

        ctx.fillStyle = "#355847";
        ctx.font = "bold 14px sans-serif";
        ctx.fillText("Scan via m-Banking / E-Wallet", 200, 375);
        ctx.fillStyle = "#6d756e";
        ctx.font = "12px sans-serif";
        ctx.fillText("Simpan gambar ini sebagai bukti kode bayar", 200, 398);

        return canvas.toDataURL("image/png");
    }

    elPaket.addEventListener("change", renderSlots);
    elTanggal.addEventListener("change", renderSlots);
    elKategori.addEventListener("change", updateSummary);
    elLokasi.addEventListener("change", updateSummary);

    bookingForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        elErr.textContent = "";

        if (!selectedSlot) {
            elErr.textContent = "Silakan pilih salah satu jam sesi yang tersedia terlebih dahulu.";
            return;
        }

        const submitBtn = bookingForm.querySelector('button[type="submit"]');
        const oriBtnText = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.textContent = "Menyimpan Jadwal...";

        const nama = document.getElementById("booking-nama").value.trim();
        const wa = document.getElementById("booking-wa").value.trim();
        const emailInput = document.getElementById("booking-email");
        const email = emailInput ? emailInput.value.trim() : "";
        const catatan = document.getElementById("booking-catatan").value.trim();

        const paket = PAKET_DATA[elPaket.value];
        const dp = paket.harga * 0.5;
        const sisa = paket.harga - dp;
        const kodeBooking = "RC-" + Math.floor(1000 + Math.random() * 9000);
        const jamId = selectedSlot.split(" ")[0].replace(".", ":");

        try {
            await insertBookingToSupabase({
                kode: kodeBooking,
                tanggal: elTanggal.value,
                jam: jamId,
                jam_label: selectedSlot,
                lokasi: elLokasi.value,
                kategori: elKategori.value,
                paket: paket.nama,
                durasi: paket.durasi,
                harga_total: paket.harga,
                dp: dp,
                sisa: sisa,
                nama: nama,
                wa: wa,
                email: email,
                catatan: catatan,
                status: "MENUNGGU_DP"
            });

            const qrisDataUrl = generateQrisImage(kodeBooking, formatRupiah(dp));
            document.getElementById("qris-img").src = qrisDataUrl;
            const dlBtn = document.getElementById("btn-download-qris");
            dlBtn.href = qrisDataUrl;
            dlBtn.download = `QRIS-DP-${kodeBooking}.png`;

            document.getElementById("pay-kode").textContent = kodeBooking;
            document.getElementById("pay-nominal").textContent = formatRupiah(dp);

            const pesanWa =
                `Halo Ruang Cerita, saya sudah melakukan booking & pembayaran DP 50% via QRIS:%0A%0A` +
                `• Kode Booking: *${kodeBooking}*%0A` +
                `• Nama: ${nama} (${wa})%0A` +
                (email ? `• Email: ${email}%0A` : ``) +
                `• Paket: ${paket.nama} (${paket.durasi})%0A` +
                `• Momen: ${elKategori.value}%0A` +
                `• Jadwal: ${elTanggal.value} pukul ${selectedSlot}%0A` +
                `• Lokasi: ${elLokasi.value}%0A` +
                `• Nominal DP (50%): *${formatRupiah(dp)}*%0A` +
                (catatan ? `• Catatan: ${catatan}%0A` : ``) +
                `%0ABerikut saya lampirkan bukti transfer QRIS-nya.`;

            document.getElementById("btn-konfirmasi-wa").href = `https://wa.me/${WA_ADMIN}?text=${pesanWa}`;

            modal.classList.add("is-open");
            modal.setAttribute("aria-hidden", "false");
            await renderSlots();
        } catch (err) {
            console.error("Error simpan Supabase:", err);
            elErr.textContent = "Gagal menyimpan pesanan ke database. Periksa URL & Anon Key Supabase.";
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = oriBtnText;
        }
    });

    btnCloseModal.addEventListener("click", () => {
        modal.classList.remove("is-open");
        modal.setAttribute("aria-hidden", "true");
    });

    modal.addEventListener("click", (e) => {
        if (e.target === modal) {
            modal.classList.remove("is-open");
            modal.setAttribute("aria-hidden", "true");
        }
    });

    renderSlots();
})();