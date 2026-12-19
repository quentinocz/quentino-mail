import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

/*
 * Skryté okno tisku štítků (#tisk) nemá rozhraní — jen funkce pro hlavní
 * proces. React a zbytek aplikace se v něm nespouští.
 */
if (window.location.hash === '#tisk') {
  void import('./tisk/proces').then(m => m.spustTiskovyProces());
} else {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
