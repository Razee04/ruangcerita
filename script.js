// Toggle navigasi hamburger interaktif pada layar mobile (<= 900px)
const menuToggle = document.querySelector(".menu-toggle");
const menu = document.querySelector("#primary-menu");

if (menuToggle && menu) {
    function setMenuState(open) {
        menu.classList.toggle("is-open", open);
        menuToggle.classList.toggle("is-active", open);
        menuToggle.setAttribute("aria-expanded", String(open));
        menuToggle.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
    }

    menuToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = !menu.classList.contains("is-open");
        setMenuState(isOpen);
    });

    menu.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => setMenuState(false));
    });

    // Tutup menu otomatis saat pengguna menyentuh/klik di luar navbar pada HP
    document.addEventListener("click", (e) => {
        if (menu.classList.contains("is-open") && !menu.contains(e.target) && !menuToggle.contains(e.target)) {
            setMenuState(false);
        }
    });
}

/* Login klien: cek kode + password, lalu arahkan ke halaman foto klien. */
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
   Sistem Booking Jadwal Mahasiswa & Full Payment Demo (Supabase + EmailJS)
   ========================================================================== */
(function () {
    const bookingForm = document.getElementById("booking-form");
    if (!bookingForm) return;

    // Koneksi Supabase Ruang Cerita (Tempel Anon Public Key kamu di bawah)
    const SUPABASE_URL = "https://iltrkjqzwhqfgjgayree.supabase.co";
    const SUPABASE_ANON_KEY = "sb_publishable_0HZrpL7lAMjKTrS6fJZfSA_KetNkLrA";

    // Koneksi EmailJS untuk E-Receipt otomatis (jika pembeli mengisi email)
    const EJS_CFG = {
        publicKey: "MStBr23Yk6LkGsIS2",
        serviceKey: "service_gsi0gba",
        templateKey: "template_ka0jm8l"
    };
    if (window.emailjs) emailjs.init(EJS_CFG.publicKey);

    const PAKET_DATA = {
        solo: { nama: "Paket Solo / Sempro", harga: 150000, durasi: "45 Menit", edit: "All Files + 15 Foto Edit" },
        bestie: { nama: "Paket Bestie / Couple", harga: 250000, durasi: "1,5 Jam", edit: "All Files + 30 Foto Edit + Reels" },
        angkatan: { nama: "Paket Angkatan / Organisasi", harga: 450000, durasi: "2,5 Jam", edit: "All Files + 60 Foto Edit + Video" }
    };
    
    // Muat paket tambahan buatan admin dari Supabase ke dropdown booking
    (async function loadCustomPackagesToBooking() {
        try {
            const res = await fetch(`${SUPABASE_URL}/rest/v1/paket_custom?select=*&order=created_at.asc`, {
                headers: sbHeaders
            });
            if (!res.ok) return;
            const customList = await res.json();
            customList.forEach((p) => {
                PAKET_DATA[p.kode_paket] = {
                    nama: p.nama,
                    harga: Number(p.harga),
                    durasi: p.durasi,
                    edit: p.ringkasan_edit
                };
                const opt = document.createElement("option");
                opt.value = p.kode_paket;
                opt.textContent = `${p.nama} — ${formatRupiah(Number(p.harga))} (${p.durasi})`;
                elPaket.appendChild(opt);
            });
            if (paramPaket && PAKET_DATA[paramPaket]) {
                elPaket.value = paramPaket;
                renderSlots();
            }
        } catch (e) {}
    })();

    const JAM_SLOTS = [
        { id: "07:30", label: "07.30 WIB", ket: "Sesi Pagi (Cahaya Segar)" },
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
    let activeBooking = null;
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
            console.error("Gagal mengecek jadwal:", err);
            return [];
        }
    }

    async function insertBookingToSupabase(payload) {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/bookings`, {
            method: "POST",
            headers: { ...sbHeaders, "Prefer": "return=representation" },
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error(await res.text());
        return await res.json();
    }

    async function updateBookingStatus(kode, statusBaru) {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/bookings?kode=eq.${encodeURIComponent(kode)}`, {
            method: "PATCH",
            headers: sbHeaders,
            body: JSON.stringify({ status: statusBaru })
        });
        if (!res.ok) throw new Error(await res.text());
    }

    const todayStr = new Date().toISOString().split("T")[0];
    elTanggal.min = todayStr;
    elTanggal.value = todayStr;

    const params = new URLSearchParams(window.location.search);
    const paramPaket = params.get("paket");
    if (paramPaket && PAKET_DATA[paramPaket]) {
        elPaket.value = paramPaket;
    }

    // =========================================================================
    // POP-UP CARD PILIH REFERENSI GAYA POSE (Bawaan + Custom Admin Supabase)
    // =========================================================================
    const poseModal = document.getElementById("pose-picker-modal");
    const btnOpenPose = document.getElementById("btn-open-pose-modal");
    const btnClosePose = document.getElementById("btn-close-pose-modal");
    const btnConfirmPose = document.getElementById("btn-confirm-pose");
    const poseGrid = document.getElementById("pose-picker-grid");
    const poseCountEl = document.getElementById("pose-selected-count");
    const catatanInput = document.getElementById("booking-catatan");

    if (poseModal && btnOpenPose && poseGrid) {
        const DEFAULT_POSES = [
            {
                judul: "Berdiri Kompak Gandeng Sahabat",
                deskripsi: "Pose berdiri sejajar sambil menggandeng tangan sahabat dengan senyum hangat dan rapi di area kampus.",
                gambar_url: "asset/ac6266be07f56a7783b48922077b1f79.webp"
            },
            {
                judul: "Potret Semi-Formal Blazer (CV & Profil)",
                deskripsi: "Pose berdiri tegap dengan tangan bertaut rapi dan senyum natural untuk kebutuhan profil CV atau LinkedIn.",
                gambar_url: "asset/23c85ff338a8ee9ae9b3bf56f12789c0.webp"
            },
            {
                judul: "Walking Candid Gandeng Tangan",
                deskripsi: "Berjalan santai beriringan sambil bergandengan tangan dan tertawa lepas menyusuri area rindang kampus.",
                gambar_url: "asset/9dc08d8c5b7287666a88f1ad1b52fc1f.webp"
            },
            {
                judul: "Kolase Ceria & Lari Bareng",
                deskripsi: "Rangkaian pose dinamis dari jalan santai hingga berlari ceria di halaman gedung kampus bersama sahabat.",
                gambar_url: "asset/758369041b349345b8de7c359f349439.webp"
            },
            {
                judul: "Putar Lingkaran Candid Penuh Tawa",
                deskripsi: "Bergandengan tangan membentuk lingkaran lalu berputar bersama untuk menangkap ekspresi spontan yang hidup.",
                gambar_url: "asset/fce157aa7c89e960eddb1f265a293d81.webp"
            }
        ];

        let selectedPoses = new Set();
        let allPosesLoaded = false;

        function updatePoseCount() {
            poseCountEl.textContent = `${selectedPoses.size} gaya pose dipilih`;
        }

        async function loadAndRenderPoseCards() {
            if (allPosesLoaded) return;
            let combinedPoses = [...DEFAULT_POSES];
            try {
                const res = await fetch(`${SUPABASE_URL}/rest/v1/pose_referensi?select=*&order=created_at.asc`, {
                    headers: sbHeaders
                });
                if (res.ok) {
                    const adminPoses = await res.json();
                    adminPoses.forEach((ap) => {
                        combinedPoses.push({
                            judul: ap.judul.replace(/^\d+\.\s*/, ""),
                            deskripsi: ap.deskripsi,
                            gambar_url: ap.gambar_url
                        });
                    });
                }
            } catch (e) {}

            poseGrid.innerHTML = "";
            combinedPoses.forEach((pose) => {
                const card = document.createElement("div");
                card.className = "pose-pick-card";
                card.innerHTML = `
                    <span class="pose-pick-badge">✓</span>
                    <img src="${pose.gambar_url}" alt="${pose.judul}" onerror="this.src='asset/wisuda10.jpg'">
                    <div style="padding:14px;">
                        <h4 style="margin:0 0 6px; font:600 1rem var(--serif); color:var(--green);">${pose.judul}</h4>
                        <p style="margin:0; font-size:.8rem; color:var(--muted); line-height:1.45;">${pose.deskripsi}</p>
                    </div>
                `;

                card.addEventListener("click", () => {
                    if (selectedPoses.has(pose.judul)) {
                        selectedPoses.delete(pose.judul);
                        card.classList.remove("is-picked");
                    } else {
                        selectedPoses.add(pose.judul);
                        card.classList.add("is-picked");
                    }
                    updatePoseCount();
                });

                poseGrid.appendChild(card);
            });
            allPosesLoaded = true;
        }

        btnOpenPose.addEventListener("click", async () => {
            poseModal.style.display = "grid";
            await loadAndRenderPoseCards();
        });

        btnClosePose.addEventListener("click", () => {
            poseModal.style.display = "none";
        });

        poseModal.addEventListener("click", (e) => {
            if (e.target === poseModal) poseModal.style.display = "none";
        });

        btnConfirmPose.addEventListener("click", () => {
            if (selectedPoses.size > 0) {
                const daftarGaya = [...selectedPoses].join(", ");
                catatanInput.value = `Pilihan Katalog: ${daftarGaya}`;
            }
            poseModal.style.display = "none";
        });
    }

    async function renderSlots() {
        const tanggal = elTanggal.value;
        const paket = PAKET_DATA[elPaket.value];
        elSlotHint.textContent = "Mengecek ketersediaan jadwal fotografer...";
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
                <span>${isBooked ? "Sudah Dibooking" : slot.ket}</span>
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

        elSlotHint.textContent = `Menampilkan slot tersedia pada tanggal ${tanggal}.`;
        updateSummary();
    }

    function updateSummary() {
        const paket = PAKET_DATA[elPaket.value];
        elInfoDurasi.textContent = `(${paket.durasi})`;
        document.getElementById("sum-paket-nama").textContent = paket.nama;
        document.getElementById("sum-durasi").textContent = `${paket.durasi} • ${paket.edit}`;
        document.getElementById("sum-kategori").textContent = elKategori.value;
        document.getElementById("sum-tanggal").textContent = elTanggal.value || "Belum dipilih";
        document.getElementById("sum-jam").textContent = selectedSlot ? `${selectedSlot} (${paket.durasi})` : "Belum dipilih";
        document.getElementById("sum-lokasi").textContent = elLokasi.value;
        document.getElementById("sum-harga-total").textContent = formatRupiah(paket.harga);
    }

    function generateQrisImage(kodeBooking, nominalText) {
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 440;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = "#2C4A3E";
        ctx.font = "bold 21px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("QRIS DEMO • RUANG CERITA", 200, 38);

        ctx.font = "14px sans-serif";
        ctx.fillStyle = "#5C6861";
        ctx.fillText(`Kode: ${kodeBooking} | Lunas: ${nominalText}`, 200, 62);

        const size = 21;
        const cell = 12;
        const startX = (400 - size * cell) / 2;
        const startY = 85;
        ctx.fillStyle = "#1F2924";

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

        ctx.fillStyle = "#C87A4B";
        ctx.font = "bold 14px sans-serif";
        ctx.fillText("Simulasi Pembayaran Penuh (100%)", 200, 375);
        ctx.fillStyle = "#5C6861";
        ctx.font = "12px sans-serif";
        ctx.fillText("Klik 'Saya Sudah Bayar Lunas' di bawah", 200, 398);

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
        submitBtn.textContent = "Menyiapkan Kode Bayar...";

        const nama = document.getElementById("booking-nama").value.trim();
        const wa = document.getElementById("booking-wa").value.trim();
        const email = document.getElementById("booking-email").value.trim();
        if (!selectedSlot) {
            elErr.textContent = "Silakan pilih salah satu jam sesi yang tersedia terlebih dahulu.";
            return;
        }
        const catatan = document.getElementById("booking-catatan").value.trim();
        if (!catatan) {
            elErr.textContent = "Request gaya / konsep pose wajib diisi agar fotografer bisa menyiapkan arahan terbaik.";
            return;
        }

        const paket = PAKET_DATA[elPaket.value];
        const kodeBooking = "RC-" + Math.floor(1000 + Math.random() * 9000);
        const jamId = selectedSlot.split(" ")[0].replace(".", ":");

        const payload = {
            kode: kodeBooking,
            tanggal: elTanggal.value,
            jam: jamId,
            jam_label: selectedSlot,
            lokasi: elLokasi.value,
            kategori: elKategori.value,
            paket: paket.nama,
            durasi: paket.durasi,
            harga_total: paket.harga,
            dp: paket.harga,
            sisa: 0,
            nama: nama,
            wa: wa,
            email: email,
            catatan: catatan,
            status: "BELUM_BAYAR"
        };

        try {
            await insertBookingToSupabase(payload);
            activeBooking = payload;

            const qrisDataUrl = generateQrisImage(kodeBooking, formatRupiah(paket.harga));
            document.getElementById("qris-img").src = qrisDataUrl;
            const dlBtn = document.getElementById("btn-download-qris");
            dlBtn.href = qrisDataUrl;
            dlBtn.download = `QRIS-Lunas-${kodeBooking}.png`;

            document.getElementById("pay-kode").textContent = kodeBooking;
            document.getElementById("pay-nominal").textContent = formatRupiah(paket.harga);

            // Reset tampilan modal ke tahap bayar
            document.getElementById("step-bayar-wrap").style.display = "grid";
            document.getElementById("receipt-success").style.display = "none";

            modal.classList.add("is-open");
            modal.setAttribute("aria-hidden", "false");
            await renderSlots();
        } catch (err) {
            console.error("Error simpan Supabase:", err);
            elErr.textContent = "Error database: " + err.message;
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = oriBtnText;
        }
    });

    // Simulasi Pembayaran Otomatis: Pembeli klik sudah bayar -> sistem langsung mencatat & kirim e-receipt (jika email diisi)
    document.getElementById("btn-simulasi-lunas").addEventListener("click", async function () {
        if (!activeBooking) return;
        this.disabled = true;
        this.textContent = "Memproses Konfirmasi Otomatis...";

        try {
            await updateBookingStatus(activeBooking.kode, "SUDAH_BAYAR_MENUNGGU_ADMIN");

            // Jika pelanggan mengisi email opsional, kirim E-Receipt otomatis dari kimchioo044@gmail.com
            let extraEmailText = "";
            if (activeBooking.email && window.emailjs) {
                try {
                    await emailjs.send(EJS_CFG.serviceKey, EJS_CFG.templateKey, {
                        from_email: "kimchioo044@gmail.com",
                        to_email: activeBooking.email,
                        to_name: activeBooking.nama,
                        subject: `[Ruang Cerita] Bukti Pembayaran Lunas (${activeBooking.kode})`,
                        message:
                            `Halo ${activeBooking.nama},\n\n` +
                            `Pembayaran LUNAS sebesar ${formatRupiah(activeBooking.harga_total)} untuk sesi fotografi Ruang Cerita telah kami catat!\n\n` +
                            `• Kode Booking: ${activeBooking.kode}\n` +
                            `• Paket: ${activeBooking.paket} (${activeBooking.durasi})\n` +
                            `• Jadwal: ${activeBooking.tanggal} pukul ${activeBooking.jam_label}\n` +
                            `• Lokasi: ${activeBooking.lokasi}\n\n` +
                            `Catatan Penting: Setelah hasil foto dikirimkan oleh admin, batas masa berlaku akses link Google Drive (All Files) dan kode galeri adalah 7 hari (1 minggu) agar tidak memberatkan sistem.\n\n` +
                            `Kamu tidak perlu chat kami duluan — Admin Ruang Cerita akan segera menyapa nomor WhatsApp kamu (${activeBooking.wa}) untuk konfirmasi resmi kehadiran fotografer.\n\n` +
                            `Terima kasih telah mempercayakan ceritamu pada kami!\nTim Ruang Cerita Photography`
                    });
                    extraEmailText = ` Bukti pembayaran digital juga sudah dikirim otomatis ke email ${activeBooking.email}.`;
                } catch (e) {
                    console.warn("Email opsional tidak terkirim:", e);
                }
            }

            document.getElementById("rcp-nama").textContent = activeBooking.nama;
            document.getElementById("rcp-jadwal").textContent = `${activeBooking.tanggal} pukul ${activeBooking.jam_label} (${activeBooking.lokasi})`;
            document.getElementById("rcp-wa").textContent = activeBooking.wa;
            document.getElementById("rcp-notif-info").innerHTML =
                `<strong>Kamu tidak perlu chat admin duluan</strong> — Tim Ruang Cerita akan segera menyapa nomor WhatsApp <strong>${activeBooking.wa}</strong> untuk mengirimkan konfirmasi jadwal resmi.${extraEmailText}`;

            document.getElementById("step-bayar-wrap").style.display = "none";
            document.getElementById("receipt-success").style.display = "block";
        } catch (err) {
            alert("Gagal memperbarui status pembayaran. Coba klik lagi.");
        } finally {
            this.disabled = false;
            this.textContent = "✓ Simulasi: Saya Sudah Bayar Lunas";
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