import { useEffect, useMemo, useState } from 'react';
import './index.css';
import { BRANDS, BRAND_ABBR, CARS } from './data/cars';
import { ALL_PARTS, PART_CATEGORIES } from './data/parts';
import { supabase } from './lib/supabaseClient';

function buildStorageKey(carId, part) {
  return `lm_${carId}_${part.replace(/\s+/g, '_')}`;
}

function buildBrandKey(carId, part) {
  return `lm_${carId}_brand_${part.replace(/\s+/g, '_')}`;
}

function App() {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [fillFilter, setFillFilter] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [priceData, setPriceData] = useState({});
  const [toast, setToast] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);

  useEffect(() => {
    // 1. Load dari LocalStorage dulu untuk tampilan instan
    try {
      const saved = localStorage.getItem('lancar_motor_data');
      if (saved) {
        setPriceData(JSON.parse(saved));
      }
      const savedTime = localStorage.getItem('lancar_motor_last_update');
      if (savedTime) setLastUpdate(savedTime);
    } catch {
      setPriceData({});
    }

    // 2. Fetch data terbaru dari Supabase
    async function fetchData() {
      if (!supabase) return;
      
      const { data, error } = await supabase.from('lm_parts_price').select('*');
      
      if (error) {
        console.error('Error fetching data:', error);
        return;
      }
      
      if (data && data.length > 0) {
        // Konversi data dari format DB ke format state aplikasi
        const newData = {};
        data.forEach(row => {
          if (row.price) {
            const key = buildStorageKey(row.car_id, row.part_name);
            newData[key] = String(row.price);
          }
          if (row.part_brand && row.part_brand !== 'Original') {
            const brandKey = buildBrandKey(row.car_id, row.part_name);
            newData[brandKey] = row.part_brand;
          }
        });
        
        // Gabungkan dengan data lokal (prioritas data server jika ada, tapi jangan hapus lokal yang belum tersync)
        setPriceData(prev => ({ ...prev, ...newData }));
      }
    }

    fetchData();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('lancar_motor_data', JSON.stringify(priceData));
    } catch {
    }
  }, [priceData]);

  function updateTimestamp() {
    const now = new Date();
    const timeStr = now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    setLastUpdate(timeStr);
    localStorage.setItem('lancar_motor_last_update', timeStr);
  }

  const filteredCars = useMemo(() => {
    const q = search.toLowerCase();
    return CARS.filter((car) => {
      if (brandFilter && car.brand !== brandFilter && car.brand2 !== brandFilter) {
        return false;
      }
      if (q) {
        const match =
          car.name.toLowerCase().includes(q) ||
          (car.code || '').toLowerCase().includes(q) ||
          car.engine.toLowerCase().includes(q) ||
          car.brand.toLowerCase().includes(q) ||
          (car.year || '').includes(q);
        if (!match) return false;
      }
      const filledCount = ALL_PARTS.filter((p) => getVal(priceData, car.id, p)).length;
      if (fillFilter === 'filled' && filledCount === 0) return false;
      if (fillFilter === 'empty' && filledCount > 0) return false;
      return true;
    });
  }, [search, brandFilter, fillFilter, priceData]);

  const statsFilledPercent = useMemo(() => {
    const total = CARS.length * ALL_PARTS.length;
    const filled = Object.keys(priceData).length;
    if (!total) return 0;
    return Math.round((filled / total) * 100);
  }, [priceData]);

  function getVal(state, carId, part) {
    const key = buildStorageKey(carId, part);
    return state[key] || '';
  }

  function getBrand(state, carId, part) {
    const key = buildBrandKey(carId, part);
    return state[key] || 'Original';
  }

  function setVal(carId, part, value) {
    setPriceData((prev) => {
      const key = buildStorageKey(carId, part);
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  }

  function setBrand(carId, part, value) {
    setPriceData((prev) => {
      const key = buildBrandKey(carId, part);
      const clean = (value || '').trim();
      const next = { ...prev };
      if (clean && clean !== 'Original') next[key] = clean;
      else delete next[key];
      return next;
    });
  }

  function countFilled(carId) {
    return ALL_PARTS.filter((p) => getVal(priceData, carId, p)).length;
  }

  function formatNum(n) {
    if (!n) return '';
    return Number(n).toLocaleString('id-ID');
  }

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 1800);
  }

  function buildPartRow(state, car, part) {
    const price = getVal(state, car.id, part);
    const brand = getBrand(state, car.id, part);
    
    // Jika data kosong, kembalikan object khusus untuk indikasi delete
    if (!price && (!brand || brand === 'Original')) {
      return { _action: 'delete', car_id: car.id, part_name: part };
    }

    return {
      _action: 'upsert',
      car_id: car.id,
      car_name: car.name,
      car_code: car.code || null,
      car_brand: car.brand,
      car_brand2: car.brand2 || null,
      car_year: car.year || null,
      car_engine: car.engine || null,
      part_name: part,
      price: price ? Number(price) : null,
      part_brand: brand || 'Original',
      updated_at: new Date().toISOString(),
    };
  }

  async function syncPartsToSupabase(carId, parts, state) {
    const dataState = state || priceData;
    if (!supabase) {
      console.warn('Supabase client not initialized');
      return;
    }
    const car = CARS.find((c) => c.id === carId);
    if (!car) return;

    const rows = parts.map((p) => buildPartRow(dataState, car, p));
    const toUpsert = rows.filter(r => r._action === 'upsert').map(({ _action, ...rest }) => rest);
    const toDelete = rows.filter(r => r._action === 'delete');

    // Proses upsert (simpan/update)
    if (toUpsert.length > 0) {
      const { error } = await supabase.from('lm_parts_price').upsert(toUpsert, { onConflict: 'car_id,part_name' });
      if (error) {
        console.error('Supabase Upsert Error:', error);
        showToast('❌ Gagal simpan ke DB: ' + error.message);
      }
    }

    // Proses delete (hapus data kosong dari DB)
    if (toDelete.length > 0) {
      for (const item of toDelete) {
        const { error } = await supabase
          .from('lm_parts_price')
          .delete()
          .match({ car_id: item.car_id, part_name: item.part_name });
          
        if (error) {
          console.error('Supabase Delete Error:', error);
        }
      }
    }
  }

  async function handlePriceChange(carId, part, displayValue) {
    const raw = displayValue.replace(/\D/g, '');
    const key = buildStorageKey(carId, part);
    const nextState = { ...priceData };
    if (raw) nextState[key] = raw;
    else delete nextState[key];

    const currentBrand = getBrand(nextState, carId, part);
    const isEmpty = !raw && (!currentBrand || currentBrand === 'Original');

    setPriceData(nextState);
    showToast(isEmpty ? '🗑️ Data dihapus dari database' : '✓ Tersimpan otomatis');
    updateTimestamp();
    try {
      await syncPartsToSupabase(carId, [part], nextState);
    } catch (err) {
      console.error(err);
      showToast('❌ Error jaringan');
    }
  }

  function handlePriceInput(carId, part, displayValue) {
    const raw = displayValue.replace(/\D/g, '');
    setVal(carId, part, raw);
  }

  function handleBrandInput(carId, part, value) {
    setBrand(carId, part, value);
  }

  async function handleBrandCommit(carId, part) {
    const currentBrand = getBrand(priceData, carId, part);
    const currentPrice = getVal(priceData, carId, part);
    const isEmpty = !currentPrice && (!currentBrand || currentBrand === 'Original');

    showToast(isEmpty ? '🗑️ Data dihapus dari database' : '✓ Merek tersimpan otomatis');
    updateTimestamp();
    try {
      await syncPartsToSupabase(carId, [part]);
    } catch {
    }
  }

  async function handleBulkFill(carId, category, priceValue, brandValue) {
    const raw = (priceValue || '').replace(/\D/g, '');
    const brandVal = (brandValue || '').trim();
    if (!raw && !brandVal) return;
    const parts = category.parts;
    parts.forEach((part) => {
      if (raw) setVal(carId, part, raw);
      if (brandVal) setBrand(carId, part, brandVal);
    });
    showToast('✓ Bulk diterapkan');
    updateTimestamp();
    try {
      await syncPartsToSupabase(carId, parts);
    } catch {
    }
  }

  async function clearAll() {
    if (!window.confirm('Reset semua data harga? Data akan hilang permanen.')) return;
    setPriceData({});
    try {
      localStorage.removeItem('lancar_motor_data');
      if (supabase) {
        // Hapus semua data di tabel supabase
        // Filter: car_id tidak sama dengan string kosong (semua car_id pasti ada isinya)
        const { error } = await supabase.from('lm_parts_price').delete().neq('car_id', '___'); 
        
        if (error) {
           console.error('Reset DB Error:', error);
           showToast('❌ Gagal reset DB: ' + error.message);
        } else {
           showToast('🗑️ Semua data direset');
        }
      }
    } catch (err) {
      console.error(err);
      showToast('❌ Error reset');
    }
  }

  function exportCSV() {
    const partHeaders = ALL_PARTS.flatMap((p) => [`${p} - Harga`, `${p} - Merek`]);
    const rows = [['Merek', 'Nama Mobil', 'Kode', 'Tahun', 'Engine', ...partHeaders]];
    CARS.forEach((car) => {
      const cols = ALL_PARTS.flatMap((p) => [
        getVal(priceData, car.id, p) || '',
        getBrand(priceData, car.id, p),
      ]);
      rows.push([car.brand, car.name, car.code, car.year, car.engine, ...cols]);
    });
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lancar_motor_harga.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('📥 CSV berhasil diunduh');
  }

  async function debugSupabase() {
    if (!supabase) {
      alert('Supabase client not initialized (URL/Key missing)');
      return;
    }
    
    // 1. Cek Koneksi (Read)
    const { data, error } = await supabase.from('lm_parts_price').select('*').limit(1);
    if (error) {
      alert(`❌ Read Error: ${error.message}\nCode: ${error.code}\nHint: ${error.hint || 'Check RLS Policy'}`);
      return;
    }
    
    // 2. Cek Write (Insert Dummy)
    const dummy = { car_id: 999999, part_name: 'DEBUG_TEST', price: 12345 };
    const { error: writeError } = await supabase.from('lm_parts_price').upsert(dummy);
    
    if (writeError) {
      alert(`❌ Write Error: ${writeError.message}\nCode: ${writeError.code}\nHint: ${writeError.hint || 'Check RLS Policy for INSERT/UPDATE'}`);
    } else {
      // Cleanup
      await supabase.from('lm_parts_price').delete().match({ car_id: 999999 });
      alert('✅ Koneksi Supabase Sukses! (Read & Write OK)');
    }
  }

  const tabs = useMemo(
    () => [
      { id: 'all', label: '📋 Semua' },
      ...PART_CATEGORIES.map((c) => ({ id: c.label, label: `${c.icon} ${c.label}` })),
    ],
    []
  );

  const activeCategory =
    activeTab === 'all' ? null : PART_CATEGORIES.find((c) => c.label === activeTab) || null;

  return (
    <>
      <div id="toast" className={toast ? 'show' : ''}>
        {toast || '✓ Data disimpan'}
      </div>
      <header>
        <div className="header-inner">
          <div className="logo">
            <span>⚙️ Lancar</span>
            <span className="logo-dot">Motor</span>
            <span className="logo-badge">SUKU CADANG</span>
          </div>
          {lastUpdate && (
            <div className="last-update">
              Update: {lastUpdate}
            </div>
          )}
          <div className="header-actions">
            <button onClick={debugSupabase} style={{fontSize: '10px', padding: '4px', background: '#333', color: 'white', marginRight: '8px', border: 'none', borderRadius: '4px'}}>🔍 Cek DB</button>
            <button className="btn-clear" onClick={clearAll}>
              Reset
            </button>
            <button className="btn-export" onClick={exportCSV}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </header>
      <div className="hero">
        <div className="hero-inner">
          <h1>
            Katalog Harga
            <br />
            <span>Suku Cadang Kendaraan</span>
          </h1>
          <p>Isi harga untuk setiap komponen. Data tersimpan otomatis di browser Anda.</p>
          <div className="hero-stats">
            <div className="stat">
              <div>
                <div className="stat-num">{CARS.length}</div>
                <div className="stat-label">Kendaraan</div>
              </div>
            </div>
            <div className="stat">
              <div>
                <div className="stat-num">{ALL_PARTS.length}</div>
                <div className="stat-label">Tipe Komponen</div>
              </div>
            </div>
            <div className="stat">
              <div>
                <div className="stat-num">{statsFilledPercent}%</div>
                <div className="stat-label">Data Terisi</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="filters">
        <div className="filters-inner">
          <div className="search-wrap">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="search-input"
              placeholder="Cari nama mobil, kode, engine..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="filter-select"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
          >
            <option value="">Semua Merek</option>
            <option value="Toyota">Toyota</option>
            <option value="Daihatsu">Daihatsu</option>
            <option value="Honda">Honda</option>
            <option value="Suzuki">Suzuki</option>
            <option value="Mitsubishi">Mitsubishi</option>
            <option value="Nissan">Nissan</option>
          </select>
          <select
            className="filter-select"
            value={fillFilter}
            onChange={(e) => setFillFilter(e.target.value)}
          >
            <option value="">Semua</option>
            <option value="filled">Ada Data</option>
            <option value="empty">Belum Diisi</option>
          </select>
        </div>
      </div>
      <div className="tabs-wrap">
        <div className="tabs-inner">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`tab-btn${tab.id === activeTab ? ' active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <main>
        <div className="results-info">
          Menampilkan <span>{filteredCars.length}</span> dari {CARS.length} kendaraan
        </div>
        {filteredCars.length === 0 ? (
          <div className="empty-state">
            <svg
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <p>Tidak ada kendaraan ditemukan</p>
          </div>
        ) : (
          filteredCars.map((car) => (
            <CarCard
              key={car.id}
              car={car}
              activeTab={activeTab}
              activeCategory={activeCategory}
              priceData={priceData}
              getVal={getVal}
              getBrand={getBrand}
              formatNum={formatNum}
              countFilled={countFilled}
              onPriceChange={handlePriceChange}
              onPriceInput={handlePriceInput}
              onBrandInput={handleBrandInput}
              onBrandCommit={handleBrandCommit}
              onBulkFill={handleBulkFill}
            />
          ))
        )}
      </main>
    </>
  );
}

function CarCard({
  car,
  activeTab,
  activeCategory,
  priceData,
  getVal,
  getBrand,
  formatNum,
  countFilled,
  onPriceChange,
   onPriceInput,
  onBrandInput,
  onBrandCommit,
  onBulkFill,
}) {
  const [open, setOpen] = useState(false);
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkBrand, setBulkBrand] = useState('');

  useEffect(() => {
    const saved = sessionStorage.getItem('open_' + car.id);
    if (saved) setOpen(true);
  }, [car.id]);

  useEffect(() => {
    if (open) sessionStorage.setItem('open_' + car.id, '1');
    else sessionStorage.removeItem('open_' + car.id);
  }, [open, car.id]);

  const filled = countFilled(car.id);
  const total = ALL_PARTS.length;
  const pct = Math.round((filled / total) * 100);
  const brandAbbr = BRAND_ABBR[car.brand] || car.brand.substring(0, 3).toUpperCase();
  const brandClass = BRANDS[car.brand] || 'brand-toyota';
  const displayBrand = car.brand2 ? `${car.brand} / ${car.brand2}` : car.brand;

  const categories =
    activeTab === 'all'
      ? PART_CATEGORIES
      : PART_CATEGORIES.filter((c) => c.label === activeTab);

  return (
    <div className={`car-card${open ? ' open' : ''}`}>
      <div className="car-header" onClick={() => setOpen((v) => !v)}>
        <div className={`car-brand-badge ${brandClass}`}>{brandAbbr}</div>
        <div className="car-info">
          <div className="car-name">
            {car.name}{' '}
            <span style={{ fontWeight: 400, color: 'var(--muted)' }}>{car.code}</span>
          </div>
          <div className="car-meta">
            {displayBrand} · {car.year}
          </div>
          <div className="car-engine">{car.engine}</div>
          <div className="progress-wrap">
            <div className={`progress-bar${pct === 100 ? ' full' : ''}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className={`filled-count${filled > 0 ? ' has-data' : ''}`}>
          {filled}/{total}
        </div>
        <svg
          className="car-toggle"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>
      {open && (
        <div className="parts-body">
          {activeCategory && (
            <div className="bulk-fill-bar">
              <span className="bulk-label">
                Isi semua {activeCategory.icon} {activeCategory.label}:
              </span>
              <input
                className="bulk-input"
                type="text"
                inputMode="numeric"
                placeholder="Harga sama"
                value={bulkPrice}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, '');
                  setBulkPrice(raw ? formatNum(raw) : '');
                }}
              />
              <input
                className="bulk-input"
                type="text"
                placeholder="Merek (opsional)"
                value={bulkBrand}
                onChange={(e) => setBulkBrand(e.target.value)}
              />
              <button
                className="btn-bulk-apply"
                onClick={() => {
                  const priceRaw = bulkPrice.replace(/\D/g, '');
                  onBulkFill(car.id, activeCategory, priceRaw, bulkBrand);
                  setBulkPrice('');
                  setBulkBrand('');
                }}
              >
                Terapkan
              </button>
            </div>
          )}
          {categories.map((cat) => (
            <div key={cat.label}>
              <div className="parts-section-title">
                {cat.icon} {cat.label}
              </div>
              <div className="parts-grid">
                {cat.parts.map((part) => {
                  const value = getVal(priceData, car.id, part);
                  const brandVal = getBrand(priceData, car.id, part);
                  const isCustomBrand = brandVal !== 'Original';
                  const displayValue = value ? formatNum(value) : '';
                  return (
                    <div
                      key={part}
                      className={`part-field${value ? ' has-value' : ''}`}
                    >
                      <div className="part-label">{part}</div>
                      <div className="part-input-wrap">
                        <span className="rp">Rp</span>
                        <input
                          className="part-input"
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          value={displayValue}
                          onChange={(e) => {
                            onPriceInput(car.id, part, e.target.value);
                          }}
                          onBlur={(e) => {
                            onPriceChange(car.id, part, e.target.value);
                          }}
                        />
                      </div>
                      <div className="part-brand-wrap">
                        <span className="part-brand-icon">🏷</span>
                        <input
                          className={`part-brand-input${
                            isCustomBrand ? ' custom-brand' : ''
                          }`}
                          type="text"
                          placeholder="Original"
                          value={brandVal}
                          onChange={(e) => onBrandInput(car.id, part, e.target.value)}
                          onBlur={() => onBrandCommit(car.id, part)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
