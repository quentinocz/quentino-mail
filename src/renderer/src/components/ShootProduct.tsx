import { useEffect, useRef, useState } from 'react';
import type { ProductHit } from '@shared/types';
import { api } from '../api';
import Icon from './Icon';

/**
 * Který produkt se právě fotí.
 *
 * Patrik (18. 12.): „koukni na focení, zda tě nenapadne, jak to vylepšit…
 * nové funkce, které by pomohly zefektivnit práci". Nejvíc času po focení
 * zabíralo **třídění**: dvacet kravat po čtyřech záběrech je osmdesát
 * souborů `foceni-001.jpg` … a u každého se pak dohledává, čí je, a ručně
 * nahrává k produktu do administrace.
 *
 * Teď se před sérií záběrů vybere produkt (kód naťukat nebo načíst
 * čtečkou — čtečka píše jako klávesnice a končí Enterem). Snímky se pak
 * jmenují podle kódu (`PMKVB-01.jpg`), v pásu je vidět, kde začíná další
 * produkt, a v kartě Hotovo se fotky nahrají rovnou k produktu na e-shop.
 */

const cache = new Map<string, ProductHit | null>();

/** Produkt z katalogu podle přesného kódu (s pamětí — v liště se ptá často). */
export async function productByCode(code: string): Promise<ProductHit | null> {
  const key = code.trim().toUpperCase();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key) ?? null;
  try {
    const hits = await api.products.search(code.trim());
    const hit = hits.find(one => one.code.toUpperCase() === key) ?? null;
    cache.set(key, hit);
    return hit;
  } catch {
    return null;
  }
}

export function productName(hit: ProductHit | null): string {
  if (!hit) return '';
  return hit.title.cz || hit.title.sk || hit.title.en || hit.code;
}

export default function ShootProduct({ code, count, open, onOpen, onChange }: {
  code: string;
  /** Kolik snímků produkt v tomhle focení už má */
  count: number;
  open: boolean;
  onOpen: (open: boolean) => void;
  onChange: (code: string) => void;
}) {
  const [hit, setHit] = useState<ProductHit | null>(null);
  const [text, setText] = useState('');
  const [hits, setHits] = useState<ProductHit[]>([]);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    setHit(null);
    if (code) productByCode(code).then(one => { if (alive) setHit(one); });
    return () => { alive = false; };
  }, [code]);

  useEffect(() => {
    if (!open) return;
    setText('');
    setHits([]);
    setActive(0);
    setTimeout(() => input.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = text.trim();
    if (q.length < 2) { setHits([]); return; }
    const timer = setTimeout(() => {
      api.products.search(q).then(found => { setHits(found.slice(0, 8)); setActive(0); }).catch(() => setHits([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [text, open]);

  /*
   * Enter bere **přesný kód** jako první — čtečka čárových kódů pošle kód
   * a Enter rychleji, než stihne doběhnout hledání. Až potom vybraný řádek
   * a nakonec cokoli napsaného (produkt, který ještě není ve feedu, se
   * nafotit dá; jen se k němu nedá nahrát).
   */
  const choose = async (value?: ProductHit) => {
    const typed = text.trim();
    if (value) { cache.set(value.code.toUpperCase(), value); onChange(value.code); onOpen(false); return; }
    if (!typed) return;
    const exact = await productByCode(typed);
    if (exact) { onChange(exact.code); onOpen(false); return; }
    if (hits[active]) { onChange(hits[active].code); onOpen(false); return; }
    onChange(typed.toUpperCase());
    onOpen(false);
  };

  return (
    <div className="sh-product">
      <button
        className={`sh-product-chip ${code ? 'on' : ''}`}
        onClick={() => onOpen(!open)}
        title={code ? `${productName(hit) || code} — změnit produkt (P)` : 'Vybrat produkt, který se fotí (P)'}
      >
        {code && hit?.image
          ? <img src={hit.image} alt="" />
          : <Icon name="bag" size={13} />}
        {code
          ? (
            <span className="sh-product-text">
              <b>{code}</b>
              <small>{hit ? productName(hit) : 'není v katalogu'}{count ? ` · ${count} ${count === 1 ? 'snímek' : count < 5 ? 'snímky' : 'snímků'}` : ''}</small>
            </span>
          )
          : <span className="sh-product-text"><b>Produkt</b><small>bez produktu</small></span>}
      </button>

      {open && (
        <div className="sh-product-pop" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onOpen(false); } }}>
          <input
            ref={input}
            value={text}
            placeholder="Kód nebo název — čtečka kódů funguje taky"
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); void choose(); }
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(hits.length - 1, i + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(0, i - 1)); }
              if (e.key === 'Escape') { e.preventDefault(); onOpen(false); }
            }}
          />
          <div className="sh-product-hits">
            {hits.map((one, index) => (
              <button key={one.code} className={index === active ? 'on' : ''}
                onMouseEnter={() => setActive(index)} onClick={() => void choose(one)}>
                {one.image ? <img src={one.image} alt="" /> : <span className="sh-product-noimg" />}
                <span>
                  <b>{one.code}</b>
                  <small>{productName(one)}</small>
                </span>
                {typeof one.stock === 'number' && (
                  <em className={one.stock <= 0 ? 'out' : ''}>{one.stock <= 0 ? 'vyprodáno' : `${one.stock} ks`}</em>
                )}
              </button>
            ))}
            {text.trim().length >= 2 && !hits.length && (
              <div className="sh-product-none">V katalogu nic — Enter vezme „{text.trim().toUpperCase()}" jako kód.</div>
            )}
          </div>
          <div className="sh-product-foot">
            {code && (
              <button className="sh-mini" onClick={() => { onChange(''); onOpen(false); }}>
                Fotit bez produktu
              </button>
            )}
            <small>Snímky se pojmenují podle kódu a v kartě Hotovo se nahrají k produktu.</small>
          </div>
        </div>
      )}
    </div>
  );
}
