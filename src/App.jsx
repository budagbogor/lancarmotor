import { useEffect, useMemo, useRef, useState } from 'react';
import './index.css';
import { BRANDS, BRAND_ABBR, CARS } from './data/cars';
import { PART_CATEGORIES } from './data/parts';
import { supabase } from './lib/supabaseClient';

const LEGACY_TABLE = 'lm_parts_price';
const MULTI_TABLE = 'lm_parts_price_multi';
const CUSTOM_PARTS_KEY = 'lancar_motor_custom_parts';

function normalizePartKey(part) {
  return part.replace(/\s+/g, '_');
}

function normalizePartName(name) {
  return (name || '').trim().replace(/\s+/g, ' ');
}

function loadCustomParts() {
  try {
    const raw = localStorage.getItem(CUSTOM_PARTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        category: normalizePartName(item?.category),
        name: normalizePartName(item?.name),
      }))
      .filter((item) => item.category && item.name);
  } catch {
    return [];
  }
}

function mergeCategories(baseCategories, customParts) {
  const next = baseCategories.map((c) => ({
    ...c,
    parts: Array.isArray(c.parts) ? [...c.parts] : [],
  }));

  const labelIndex = new Map(next.map((c, idx) => [c.label, idx]));
  for (const item of customParts || []) {
    const idx = labelIndex.get(item.category);
    if (idx === undefined) continue;
    const existing = new Set(next[idx].parts.map((p) => p.toLowerCase()));
    if (!existing.has(item.name.toLowerCase())) {
      next[idx].parts.push(item.name);
    }
  }

  return next;
}

function buildStorageKey(carId, part) {
  return `lm_${carId}_${normalizePartKey(part)}`;
}

function buildStorageKey2(carId, part) {
  return `lm_${carId}_${normalizePartKey(part)}_p2`;
}

function buildPriceKey(carId, part, slot = 1) {
  return slot === 2 ? buildStorageKey2(carId, part) : buildStorageKey(carId, part);
}

function buildBrandKey(carId, part) {
  return `lm_${carId}_brand_${normalizePartKey(part)}`;
}

function buildBrandKey2(carId, part) {
  return `lm_${carId}_brand2_${normalizePartKey(part)}`;
}

function buildBrandKeySlot(carId, part, slot = 1) {
  return slot === 2 ? buildBrandKey2(carId, part) : buildBrandKey(carId, part);
}

function normalizeBrandText(value) {
  return (value || '').trim().replace(/\s+/g, ' ');
}

function normalizeHeaderText(value) {
  return String(value || '').trim().toLowerCase();
}

function toRawDigits(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }
  return String(value).replace(/\D/g, '');
}

async function loadXlsx() {
  return await import('xlsx');
}

function App() {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [fillFilter, setFillFilter] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [priceData, setPriceData] = useState({});
  const [toast, setToast] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [customParts, setCustomParts] = useState([]);
  const [showAddPart, setShowAddPart] = useState(false);
  const [newPartCategory, setNewPartCategory] = useState(PART_CATEGORIES[0]?.label || '');
  const [newPartName, setNewPartName] = useState('');
  const multiTableSupportedRef = useRef(false);
  const warnedMultiMissingRef = useRef(false);
  const excelInputRef = useRef(null);

  const categories = useMemo(
    () => mergeCategories(PART_CATEGORIES, customParts),
    [customParts]
  );

  const allParts = useMemo(
    () => categories.flatMap((c) => c.parts),
    [categories]
  );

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
    setCustomParts(loadCustomParts());

    // 2. Fetch data terbaru dari Supabase
    async function fetchData() {
      if (!supabase) return;

      const [legacyRes, multiRes] = await Promise.all([
        supabase.from(LEGACY_TABLE).select('*'),
        supabase.from(MULTI_TABLE).select('*'),
      ]);

      const { data: legacyData, error: legacyError } = legacyRes;
      const { data: multiData, error: multiError } = multiRes;

      multiTableSupportedRef.current = !multiError;

      if (legacyError && multiError) {
        console.error('Error fetching data:', legacyError);
        return;
      }
      if (legacyError) {
        console.error('Error fetching data:', legacyError);
      }

      const newData = {};

      if (legacyData && legacyData.length > 0) {
        legacyData.forEach((row) => {
          if (row.price) {
            const key = buildPriceKey(row.car_id, row.part_name, 1);
            newData[key] = String(row.price);
          }
          if (row.part_brand && row.part_brand !== 'Original') {
            const brandKey = buildBrandKeySlot(row.car_id, row.part_name, 1);
            newData[brandKey] = row.part_brand;
          }
        });
      }

      if (!multiError && multiData && multiData.length > 0) {
        multiData.forEach((row) => {
          const slot = Number(row.slot) === 2 ? 2 : 1;
          if (row.price) {
            const key = buildPriceKey(row.car_id, row.part_name, slot);
            newData[key] = String(row.price);
          }
          if (row.part_brand && row.part_brand !== 'Original') {
            const brandKey = buildBrandKeySlot(row.car_id, row.part_name, slot);
            newData[brandKey] = row.part_brand;
          }
        });
      }

      if (Object.keys(newData).length > 0) {
        setPriceData((prev) => ({ ...prev, ...newData }));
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

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PARTS_KEY, JSON.stringify(customParts));
    } catch {
    }
  }, [customParts]);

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
      const filledCount = allParts.filter(
        (p) => getVal(priceData, car.id, p, 1) || getVal(priceData, car.id, p, 2)
      ).length;
      if (fillFilter === 'filled' && filledCount === 0) return false;
      if (fillFilter === 'empty' && filledCount > 0) return false;
      return true;
    });
  }, [search, brandFilter, fillFilter, priceData, allParts]);

  const statsFilledPercent = useMemo(() => {
    const total = CARS.length * allParts.length;
    const filled = CARS.reduce((sum, car) => {
      const carFilled = allParts.filter((p) => {
        const key1 = buildPriceKey(car.id, p, 1);
        const key2 = buildPriceKey(car.id, p, 2);
        return Boolean(priceData[key1] || priceData[key2]);
      }).length;
      return sum + carFilled;
    }, 0);
    if (!total) return 0;
    return Math.round((filled / total) * 100);
  }, [priceData, allParts]);

  function getVal(state, carId, part, slot = 1) {
    const key = buildPriceKey(carId, part, slot);
    return state[key] || '';
  }

  function getBrand(state, carId, part, slot = 1) {
    const key = buildBrandKeySlot(carId, part, slot);
    if (slot === 2) return state[key] || '';
    return state[key] || 'Original';
  }

  function setVal(carId, part, value, slot = 1) {
    setPriceData((prev) => {
      const key = buildPriceKey(carId, part, slot);
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  }

  function setBrand(carId, part, value, slot = 1) {
    setPriceData((prev) => {
      return setBrandInState(prev, carId, part, value, slot);
    });
  }

  function setBrandInState(state, carId, part, value, slot = 1) {
    const key = buildBrandKeySlot(carId, part, slot);
    const clean = normalizeBrandText(value);
    const next = { ...state };
    if (slot === 2) {
      if (clean && clean !== 'Original') next[key] = clean;
      else delete next[key];
    } else {
      if (clean && clean !== 'Original') next[key] = clean;
      else delete next[key];
    }
    return next;
  }

  function countFilled(carId) {
    return allParts.filter(
      (p) => getVal(priceData, carId, p, 1) || getVal(priceData, carId, p, 2)
    ).length;
  }

  function formatNum(n) {
    if (!n) return '';
    return Number(n).toLocaleString('id-ID');
  }

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 1800);
  }

  function buildLegacyPartRow(state, car, part) {
    const price = getVal(state, car.id, part, 1);
    const brand = getBrand(state, car.id, part, 1);
    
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

  function buildMultiPartRow(state, car, part, slot) {
    const price = getVal(state, car.id, part, slot);
    const brand = getBrand(state, car.id, part, slot);

    const isEmpty =
      slot === 2
        ? !price && !brand
        : !price && (!brand || brand === 'Original');

    if (isEmpty) {
      return { _action: 'delete', car_id: car.id, part_name: part, slot };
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
      slot,
      price: price ? Number(price) : null,
      part_brand: brand || (slot === 1 ? 'Original' : null),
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

    const useMulti = Boolean(multiTableSupportedRef.current);
    const rows = useMulti
      ? parts.flatMap((p) => [
          buildMultiPartRow(dataState, car, p, 1),
          buildMultiPartRow(dataState, car, p, 2),
        ])
      : parts.map((p) => buildLegacyPartRow(dataState, car, p));
    const toUpsert = rows.filter(r => r._action === 'upsert').map(({ _action, ...rest }) => rest);
    const toDelete = rows.filter(r => r._action === 'delete');

    // Proses upsert (simpan/update)
    if (toUpsert.length > 0) {
      const { error } = useMulti
        ? await supabase.from(MULTI_TABLE).upsert(toUpsert, { onConflict: 'car_id,part_name,slot' })
        : await supabase.from(LEGACY_TABLE).upsert(toUpsert, { onConflict: 'car_id,part_name' });
      if (error) {
        console.error('Supabase Upsert Error:', error);
        showToast('❌ Gagal simpan ke DB: ' + error.message);
      }
    }

    // Proses delete (hapus data kosong dari DB)
    if (toDelete.length > 0) {
      for (const item of toDelete) {
        const query = useMulti
          ? supabase.from(MULTI_TABLE).delete().match({
              car_id: item.car_id,
              part_name: item.part_name,
              slot: item.slot,
            })
          : supabase.from(LEGACY_TABLE).delete().match({
              car_id: item.car_id,
              part_name: item.part_name,
            });

        const { error } = await query;

        if (error) {
          console.error('Supabase Delete Error:', error);
        }
      }
    }
  }

  function warnMultiMissing() {
    if (warnedMultiMissingRef.current) return;
    warnedMultiMissingRef.current = true;
    showToast('⚠️ DB belum mendukung harga merk ke-2. Jalankan SQL migrasi Supabase.');
  }

  function clearSecondOffer(carId, part) {
    const nextState = { ...priceData };
    delete nextState[buildPriceKey(carId, part, 2)];
    delete nextState[buildBrandKeySlot(carId, part, 2)];
    setPriceData(nextState);
    showToast('🗑️ Merk kedua dihapus');
    updateTimestamp();

    if (!multiTableSupportedRef.current) {
      warnMultiMissing();
      return;
    }

    syncPartsToSupabase(carId, [part], nextState).catch(() => {});
  }

  async function handlePriceChange(carId, part, displayValue, slot = 1) {
    const raw = displayValue.replace(/\D/g, '');
    const key = buildPriceKey(carId, part, slot);
    const nextState = { ...priceData };
    if (raw) nextState[key] = raw;
    else delete nextState[key];

    const currentBrand = getBrand(nextState, carId, part, slot);
    const isEmpty =
      slot === 2
        ? !raw && !currentBrand
        : !raw && (!currentBrand || currentBrand === 'Original');

    setPriceData(nextState);
    showToast(
      isEmpty
        ? '🗑️ Data dihapus dari database'
        : slot === 2 && !multiTableSupportedRef.current
          ? '✓ Tersimpan lokal'
          : '✓ Tersimpan otomatis'
    );
    updateTimestamp();
    try {
      if (slot === 2 && !multiTableSupportedRef.current) {
        warnMultiMissing();
        return;
      }
      await syncPartsToSupabase(carId, [part], nextState);
    } catch (err) {
      console.error(err);
      showToast('❌ Error jaringan');
    }
  }

  function handlePriceInput(carId, part, displayValue, slot = 1) {
    const raw = displayValue.replace(/\D/g, '');
    setVal(carId, part, raw, slot);
  }

  function handleBrandInput(carId, part, slot, value) {
    setBrand(carId, part, value, slot);
  }

  async function handleBrandCommit(carId, part, slot, nextBrandValue) {
    const nextState =
      typeof nextBrandValue === 'string'
        ? setBrandInState(priceData, carId, part, nextBrandValue, slot)
        : priceData;
    const currentBrand = getBrand(nextState, carId, part, slot);
    const currentPrice = getVal(nextState, carId, part, slot);
    const isEmpty =
      slot === 2
        ? !currentPrice && !currentBrand
        : !currentPrice && (!currentBrand || currentBrand === 'Original');

    if (typeof nextBrandValue === 'string') {
      setPriceData(nextState);
    }
    showToast(
      isEmpty
        ? '🗑️ Data dihapus dari database'
        : slot === 2 && !multiTableSupportedRef.current
          ? '✓ Tersimpan lokal'
          : '✓ Merek tersimpan otomatis'
    );
    updateTimestamp();
    try {
      if (slot === 2 && !multiTableSupportedRef.current) {
        warnMultiMissing();
        return;
      }
      await syncPartsToSupabase(carId, [part], nextState);
    } catch {
    }
  }

  async function handleBulkFill(carId, category, priceValue, brandValue) {
    const raw = (priceValue || '').replace(/\D/g, '');
    const brandVal = (brandValue || '').trim();
    if (!raw && !brandVal) return;
    const parts = category.parts;
    parts.forEach((part) => {
      if (raw) setVal(carId, part, raw, 1);
      if (brandVal) setBrand(carId, part, brandVal, 1);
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
        const legacyDel = supabase.from(LEGACY_TABLE).delete().neq('car_id', '___');
        const multiDel = supabase.from(MULTI_TABLE).delete().neq('car_id', '___');

        const [legacyRes, multiRes] = await Promise.all([legacyDel, multiDel]);

        if (legacyRes.error && multiRes.error) {
          console.error('Reset DB Error:', legacyRes.error);
          showToast('❌ Gagal reset DB: ' + legacyRes.error.message);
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
    const partHeaders = allParts.flatMap((p) => [
      `${p} - Harga`,
      `${p} - Merek`,
      `${p} - Harga 2`,
      `${p} - Merek 2`,
    ]);
    const rows = [['Merek', 'Nama Mobil', 'Kode', 'Tahun', 'Engine', ...partHeaders]];
    CARS.forEach((car) => {
      const cols = allParts.flatMap((p) => [
        getVal(priceData, car.id, p, 1) || '',
        getBrand(priceData, car.id, p, 1),
        getVal(priceData, car.id, p, 2) || '',
        getBrand(priceData, car.id, p, 2),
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

  function buildExcelHeaders(parts, includeCarId = true) {
    const partHeaders = (parts || []).flatMap((p) => [
      `${p} - Harga`,
      `${p} - Merek`,
      `${p} - Harga 2`,
      `${p} - Merek 2`,
    ]);
    const base = ['Merek', 'Nama Mobil', 'Kode', 'Tahun', 'Engine'];
    return includeCarId ? ['Car ID', ...base, ...partHeaders] : [...base, ...partHeaders];
  }

  async function downloadExcelTemplate() {
    const XLSX = await loadXlsx();
    const headers = buildExcelHeaders(allParts, true);
    const rows = [headers];

    CARS.forEach((car) => {
      rows.push([
        car.id,
        car.brand || '',
        car.name || '',
        car.code || '',
        car.year || '',
        car.engine || '',
        ...new Array(allParts.length * 4).fill(''),
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');

    const info = [
      ['Petunjuk Import Excel'],
      ['1) Jangan ubah nama header kolom.'],
      ['2) Isi harga dengan angka (boleh pakai titik/koma, akan dibaca sebagai angka).'],
      ['3) Isi Merek 1 (kolom "... - Merek") dan Harga 1 (kolom "... - Harga").'],
      ['4) Jika ada merk kedua: isi "... - Merek 2" dan "... - Harga 2".'],
      ['5) Kolom "Car ID" digunakan untuk memastikan data masuk ke kendaraan yang tepat.'],
    ];
    const wsInfo = XLSX.utils.aoa_to_sheet(info);
    XLSX.utils.book_append_sheet(wb, wsInfo, 'INFO');

    XLSX.writeFile(wb, 'lancar_motor_template.xlsx');
    showToast('📥 Template Excel berhasil diunduh');
  }

  function triggerExcelImport() {
    if (excelInputRef.current) {
      excelInputRef.current.value = '';
      excelInputRef.current.click();
    }
  }

  async function handleExcelFile(file) {
    const XLSX = await loadXlsx();
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      showToast('❌ Sheet Excel tidak ditemukan');
      return;
    }

    const ws = wb.Sheets[firstSheetName];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (!Array.isArray(aoa) || aoa.length < 2) {
      showToast('❌ File Excel kosong');
      return;
    }

    const headerRow = aoa[0].map((h) => String(h || '').trim());
    const headerIndex = new Map(headerRow.map((h, idx) => [normalizeHeaderText(h), idx]));

    const colCarId = headerIndex.get('car id');
    const colBrand = headerIndex.get('merek');
    const colName = headerIndex.get('nama mobil');
    const colCode = headerIndex.get('kode');
    const colYear = headerIndex.get('tahun');
    const colEngine = headerIndex.get('engine');

    if (colBrand === undefined || colName === undefined || colEngine === undefined) {
      showToast('❌ Format template tidak sesuai');
      return;
    }

    const expectedHeaders = buildExcelHeaders(allParts, false);
    const missing = expectedHeaders.filter((h) => !headerIndex.has(normalizeHeaderText(h)));
    if (missing.length > 0) {
      showToast('❌ Template tidak sesuai: kolom part berbeda');
      return;
    }

    const normalizeCode = (v) => normalizePartName(v).replace(/\s+/g, '').toLowerCase();
    const carById = new Map(CARS.map((c) => [c.id, c]));
    const carByCode = new Map(CARS.filter((c) => c.code).map((c) => [normalizeCode(c.code), c]));

    const nextState = { ...priceData };
    const partsChangedByCar = new Map();
    let updatedCars = 0;
    let slot2Found = false;

    for (let r = 1; r < aoa.length; r++) {
      const row = aoa[r];
      if (!row || row.every((cell) => String(cell || '').trim() === '')) continue;

      const rawCarId = colCarId !== undefined ? normalizePartName(row[colCarId]) : '';
      const rawCode = colCode !== undefined ? row[colCode] : '';
      const rawName = colName !== undefined ? normalizePartName(row[colName]) : '';
      const rawYear = colYear !== undefined ? normalizePartName(row[colYear]) : '';
      const rawBrand = colBrand !== undefined ? normalizePartName(row[colBrand]) : '';

      let car = null;
      if (rawCarId && carById.has(rawCarId)) {
        car = carById.get(rawCarId);
      } else {
        const codeKey = normalizeCode(rawCode);
        if (codeKey && carByCode.has(codeKey)) {
          const cand = carByCode.get(codeKey);
          if (!rawBrand || cand.brand === rawBrand || cand.brand2 === rawBrand) {
            car = cand;
          }
        }
      }
      if (!car && rawName) {
        const candidates = CARS.filter((c) => c.name === rawName);
        if (candidates.length === 1) car = candidates[0];
        if (!car && rawYear) {
          const byYear = candidates.filter((c) => String(c.year || '') === rawYear);
          if (byYear.length === 1) car = byYear[0];
        }
      }

      if (!car) continue;

      const changedParts = new Set(partsChangedByCar.get(car.id) || []);
      let rowHasAny = false;

      for (const part of allParts) {
        const hP1 = normalizeHeaderText(`${part} - Harga`);
        const hB1 = normalizeHeaderText(`${part} - Merek`);
        const hP2 = normalizeHeaderText(`${part} - Harga 2`);
        const hB2 = normalizeHeaderText(`${part} - Merek 2`);

        const price1 = toRawDigits(row[headerIndex.get(hP1)]);
        const brand1Raw = normalizeBrandText(row[headerIndex.get(hB1)]);
        const brand1 = brand1Raw && brand1Raw !== 'Original' ? brand1Raw : '';

        const price2 = toRawDigits(row[headerIndex.get(hP2)]);
        const brand2Raw = normalizeBrandText(row[headerIndex.get(hB2)]);
        const brand2 = brand2Raw && brand2Raw !== 'Original' ? brand2Raw : '';

        if (price2 || brand2) slot2Found = true;

        const keys = [
          [buildPriceKey(car.id, part, 1), price1],
          [buildBrandKeySlot(car.id, part, 1), brand1],
          [buildPriceKey(car.id, part, 2), price2],
          [buildBrandKeySlot(car.id, part, 2), brand2],
        ];

        let partChanged = false;
        for (const [key, val] of keys) {
          const before = nextState[key] || '';
          if (val) {
            if (before !== val) partChanged = true;
            nextState[key] = val;
          } else {
            if (before) partChanged = true;
            delete nextState[key];
          }
        }

        if (partChanged) {
          changedParts.add(part);
          rowHasAny = true;
        }
      }

      if (rowHasAny) {
        partsChangedByCar.set(car.id, changedParts);
      }
    }

    if (Object.keys(nextState).length === Object.keys(priceData).length) {
      setPriceData(nextState);
    } else {
      setPriceData(nextState);
    }
    updateTimestamp();

    if (slot2Found && !multiTableSupportedRef.current) {
      warnedMultiMissingRef.current = false;
      showToast('⚠️ Ada data merk ke-2. DB belum mendukung, tersimpan lokal.');
    }

    for (const [carId, partsSet] of partsChangedByCar.entries()) {
      const parts = Array.from(partsSet);
      if (parts.length === 0) continue;
      updatedCars++;
      try {
        await syncPartsToSupabase(carId, parts, nextState);
      } catch {
      }
    }

    showToast(`✓ Import selesai: ${updatedCars} kendaraan`);
  }

  async function debugSupabase() {
    // Debug function removed
  }

  const tabs = useMemo(() => {
    return [
      { id: 'all', label: '📋 Semua' },
      ...categories.map((c) => ({ id: c.label, label: `${c.icon} ${c.label}` })),
    ];
  }, [categories]);

  const activeCategory =
    activeTab === 'all' ? null : categories.find((c) => c.label === activeTab) || null;

  function openAddPartModal() {
    const preferredCategory =
      activeTab !== 'all'
        ? activeTab
        : categories[0]?.label || PART_CATEGORIES[0]?.label || '';
    setNewPartCategory(preferredCategory);
    setNewPartName('');
    setShowAddPart(true);
  }

  function saveNewPart() {
    const name = normalizePartName(newPartName);
    const category = normalizePartName(newPartCategory);
    if (!category) {
      showToast('❌ Pilih kategori dulu');
      return;
    }
    if (!name) {
      showToast('❌ Nama part tidak boleh kosong');
      return;
    }

    const cat = categories.find((c) => c.label === category);
    if (!cat) {
      showToast('❌ Kategori tidak ditemukan');
      return;
    }

    const exists = cat.parts.some((p) => p.toLowerCase() === name.toLowerCase());
    if (exists) {
      showToast('ℹ️ Part sudah ada di kategori ini');
      setShowAddPart(false);
      setActiveTab(category);
      return;
    }

    setCustomParts((prev) => [...prev, { category, name }]);
    showToast('✓ Part baru ditambahkan');
    setShowAddPart(false);
    setActiveTab(category);
  }

  return (
    <>
      <div id="toast" className={toast ? 'show' : ''}>
        {toast || '✓ Data disimpan'}
      </div>
      {showAddPart && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddPart(false);
          }}
        >
          <div className="modal">
            <div className="modal-title">Tambah Part Baru</div>
            <div className="modal-body">
              <div className="modal-label">Kategori</div>
              <select
                className="modal-select"
                value={newPartCategory}
                onChange={(e) => setNewPartCategory(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.icon} {c.label}
                  </option>
                ))}
              </select>
              <div className="modal-label">Nama Part</div>
              <input
                className="modal-input"
                type="text"
                placeholder="Contoh: Seal Cover Valve"
                value={newPartName}
                onChange={(e) => setNewPartName(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button className="btn-clear" onClick={() => setShowAddPart(false)}>
                Batal
              </button>
              <button className="btn-export" onClick={saveNewPart}>
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}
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
            <button className="btn-clear" onClick={clearAll}>
              Reset
            </button>
            <button className="btn-add-part" onClick={openAddPartModal}>
              + Tambah Part
            </button>
            <button className="btn-template" onClick={downloadExcelTemplate}>
              Download Template
            </button>
            <button className="btn-import" onClick={triggerExcelImport}>
              Upload Excel
            </button>
            <input
              ref={excelInputRef}
              className="hidden-file-input"
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                handleExcelFile(file).catch(() => {
                  showToast('❌ Gagal import Excel');
                });
              }}
            />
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
              <div className="stat-num">{allParts.length}</div>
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
              categoriesAll={categories}
              allParts={allParts}
              getVal={getVal}
              getBrand={getBrand}
              formatNum={formatNum}
              countFilled={countFilled}
              onPriceChange={handlePriceChange}
              onPriceInput={handlePriceInput}
              onBrandInput={handleBrandInput}
              onBrandCommit={handleBrandCommit}
              onClearSecondOffer={clearSecondOffer}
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
  categoriesAll,
  allParts,
  getVal,
  getBrand,
  formatNum,
  countFilled,
  onPriceChange,
   onPriceInput,
  onBrandInput,
  onBrandCommit,
  onClearSecondOffer,
  onBulkFill,
}) {
  const [open, setOpen] = useState(false);
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkBrand, setBulkBrand] = useState('');
  const [extraBrandFields, setExtraBrandFields] = useState({});

  useEffect(() => {
    const saved = sessionStorage.getItem('open_' + car.id);
    if (saved) setOpen(true);
  }, [car.id]);

  useEffect(() => {
    if (open) sessionStorage.setItem('open_' + car.id, '1');
    else sessionStorage.removeItem('open_' + car.id);
  }, [open, car.id]);

  const filled = countFilled(car.id);
  const total = allParts.length;
  const pct = Math.round((filled / total) * 100);
  const brandAbbr = BRAND_ABBR[car.brand] || car.brand.substring(0, 3).toUpperCase();
  const brandClass = BRANDS[car.brand] || 'brand-toyota';
  const displayBrand = car.brand2 ? `${car.brand} / ${car.brand2}` : car.brand;

  const categories =
    activeTab === 'all'
      ? categoriesAll
      : categoriesAll.filter((c) => c.label === activeTab);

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
                  const value = getVal(priceData, car.id, part, 1);
                  const brandVal = getBrand(priceData, car.id, part, 1);
                  const value2 = getVal(priceData, car.id, part, 2);
                  const brandVal2 = getBrand(priceData, car.id, part, 2);
                  const isCustomBrand = brandVal !== 'Original';
                  const showSecondBrand =
                    Boolean(value2) || Boolean(brandVal2) || Boolean(extraBrandFields[part]);
                  const displayValue = value ? formatNum(value) : '';
                  const displayValue2 = value2 ? formatNum(value2) : '';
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
                            onPriceInput(car.id, part, e.target.value, 1);
                          }}
                          onBlur={(e) => {
                            onPriceChange(car.id, part, e.target.value, 1);
                          }}
                        />
                      </div>
                      <div className="part-brand-wrap">
                        <div className="part-brand-row">
                          <span className="part-brand-icon">🏷</span>
                          <input
                            className={`part-brand-input${
                              isCustomBrand ? ' custom-brand' : ''
                            }`}
                            type="text"
                            placeholder="Original"
                            value={brandVal}
                            onChange={(e) => onBrandInput(car.id, part, 1, e.target.value)}
                            onBlur={() => onBrandCommit(car.id, part, 1)}
                          />
                        </div>
                        {showSecondBrand ? (
                          <div className="part-brand-extra">
                            <div className="part-input-wrap">
                              <span className="rp">Rp</span>
                              <input
                                className="part-input"
                                type="text"
                                inputMode="numeric"
                                placeholder="0"
                                value={displayValue2}
                                onChange={(e) => {
                                  onPriceInput(car.id, part, e.target.value, 2);
                                }}
                                onBlur={(e) => {
                                  onPriceChange(car.id, part, e.target.value, 2);
                                }}
                              />
                            </div>
                            <div className="part-brand-row">
                              <span className="part-brand-icon">🏷</span>
                              <input
                                className="part-brand-input custom-brand"
                                type="text"
                                placeholder="Merk lain"
                                value={brandVal2}
                                onChange={(e) => onBrandInput(car.id, part, 2, e.target.value)}
                                onBlur={() => onBrandCommit(car.id, part, 2)}
                              />
                            </div>
                            <button
                              type="button"
                              className="part-brand-toggle"
                              onClick={() => {
                                setExtraBrandFields((prev) => ({ ...prev, [part]: false }));
                                onClearSecondOffer(car.id, part);
                              }}
                            >
                              Hapus merk kedua
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="part-brand-toggle"
                            onClick={() => {
                              setExtraBrandFields((prev) => ({ ...prev, [part]: true }));
                            }}
                          >
                            + Tambah merk
                          </button>
                        )}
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
