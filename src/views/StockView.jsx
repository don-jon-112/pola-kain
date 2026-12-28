import React from 'react';
import InventoryView from './InventoryView';
import GarmentStock from '../components/GarmentStock';
import { hasProduction } from '../services/firebase';

// Tab bahan baku kain disembunyikan dulu: hitungan kain ke bahan potong belum pasti.
// InventoryView tetap dipakai pada build tanpa Produksi.
export default function StockView() {
  if (!hasProduction) return <InventoryView />;
  return <div className="content-body"><GarmentStock /></div>;
}
