# ⚙️ Lancar Motor - Katalog Suku Cadang

Aplikasi web katalog harga suku cadang kendaraan yang responsif dan terintegrasi dengan database Supabase. Dibuat untuk memudahkan input dan manajemen harga sparepart mobil secara real-time.

## 🚀 Fitur Utama

- **Pencarian Cepat**: Cari kendaraan berdasarkan nama, kode mesin, atau tahun.
- **Kategori Sparepart**: Dikelompokkan berdasarkan sistem (Engine, Cooling, Brake, dll).
- **Auto-Save**: Data harga dan merek tersimpan otomatis ke database Supabase saat input selesai (onBlur).
- **Sinkronisasi Real-time**: Data yang diinput langsung tersinkronisasi dan aman di cloud.
- **Bulk Update**: Isi harga untuk satu kategori sekaligus dengan cepat.
- **Export CSV**: Unduh data harga dalam format CSV untuk laporan.
- **Responsive Design**: Tampilan optimal di Smartphone (Mobile) dan Komputer (Desktop).
- **Mode Offline (Cache)**: Data tersimpan sementara di LocalStorage untuk akses instan sebelum sinkronisasi.

## 🛠️ Teknologi

- **Frontend**: React.js, Vite
- **Database**: Supabase (PostgreSQL)
- **Styling**: CSS Modules (Custom Responsive Design)
- **State Management**: React Hooks (useState, useEffect, useMemo)

## 📦 Cara Install & Menjalankan

1.  **Clone Repository**
    ```bash
    git clone https://github.com/budagbogor/lancarmotor.git
    cd lancarmotor/app
    ```

2.  **Install Dependensi**
    ```bash
    npm install
    ```

3.  **Konfigurasi Environment Variables**
    Buat file `.env` di dalam folder `app/` dan tambahkan kredensial Supabase Anda:
    ```env
    VITE_SUPABASE_URL=https://your-project-url.supabase.co
    VITE_SUPABASE_ANON_KEY=your-anon-key
    ```

4.  **Jalankan Aplikasi**
    ```bash
    npm run dev
    ```
    Buka `http://localhost:5173` di browser.

## 🗄️ Struktur Database (Supabase)

Aplikasi ini menggunakan satu tabel utama: `lm_parts_price`.

### Skema Tabel

| Kolom        | Tipe        | Deskripsi                                      |
| ------------ | ----------- | ---------------------------------------------- |
| `car_id`     | `text`      | ID unik mobil (Primary Key Composite)          |
| `part_name`  | `text`      | Nama sparepart (Primary Key Composite)         |
| `price`      | `numeric`   | Harga sparepart                                |
| `part_brand` | `text`      | Merek sparepart (Default: 'Original')          |
| `updated_at` | `timestamp` | Waktu terakhir update                          |
| `car_name`   | `text`      | (Metadata) Nama mobil                          |
| `car_code`   | `text`      | (Metadata) Kode bodi                           |
| `car_brand`  | `text`      | (Metadata) Merek mobil (Toyota, Honda, dll)    |

### Konfigurasi RLS (Row Level Security)

Agar aplikasi dapat menyimpan data tanpa login (mode publik/anonim), jalankan SQL berikut di SQL Editor Supabase:

```sql
-- Aktifkan RLS
ALTER TABLE lm_parts_price ENABLE ROW LEVEL SECURITY;

-- Izinkan akses penuh untuk anonim (Public)
CREATE POLICY "Enable read access for all users" ON lm_parts_price FOR SELECT TO anon USING (true);
CREATE POLICY "Enable insert access for all users" ON lm_parts_price FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Enable update access for all users" ON lm_parts_price FOR UPDATE TO anon USING (true);
CREATE POLICY "Enable delete access for all users" ON lm_parts_price FOR DELETE TO anon USING (true);
```

## 📱 Penggunaan

1.  **Input Harga**: Ketik harga di kolom input. Data akan tersimpan otomatis saat Anda pindah ke kolom lain.
2.  **Input Merek**: Jika sparepart bukan original, ketik mereknya di kolom sebelah kanan harga.
3.  **Hapus Data**: Kosongkan harga dan merek, maka data akan otomatis dihapus dari database.
4.  **Reset**: Tombol "Reset" di header akan menghapus **SEMUA** data harga dari database (Hati-hati!).

---
Dibuat dengan ❤️ untuk Lancar Motor.
