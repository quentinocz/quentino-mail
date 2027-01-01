import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './telefon.css';
import { hlidejKlavesnici } from './klavesnice';
import { hlidejTahZpet } from './tahZpet';
import { zapniTiskTelefonu } from './tisk/telefon';
import { jeIos } from './mobile';

/*
 * Skryté okno tisku štítků (#tisk) nemá rozhraní — jen funkce pro hlavní
 * proces. React a zbytek aplikace se v něm nespouští.
 */
/*
 * Soubor puštěný mimo místo, které ho umí převzít, by okno „otevřelo" —
 * prohlížeč by místo aplikace ukázal fotku a cesta zpátky by nebyla.
 * Přetažení souborů se teď nabízí i v článcích (Patrik, 23. 12.), takže se
 * puštění vedle zóny jen ignoruje. Zóny si soubory převezmou dřív (React
 * běží na prvcích, tohle až na okně).
 */
const jsouSoubory = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
window.addEventListener('dragover', e => { if (jsouSoubory(e)) e.preventDefault(); });
window.addEventListener('drop', e => { if (jsouSoubory(e)) e.preventDefault(); });

if (window.location.hash === '#tisk') {
  void import('./tisk/proces').then(m => m.spustTiskovyProces());
} else {
  hlidejKlavesnici();
  hlidejTahZpet();
  if (jeIos()) zapniTiskTelefonu();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
