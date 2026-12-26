import { useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from './Icon';
import type { DropItem } from './DropMenu';

/**
 * Rozdělené tlačítko: hlavní akce jedním kliknutím, šipka vedle otevře
 * nabídku s podrobnějšími volbami.
 *
 * Patrik (26. 12.): v Balení bylo tlačítko pro každého dopravce zvlášť
 * (PPL, Štítky PPL, Balíkovna, Zásilkovna…) — „jedno tlačítko, co odešle
 * vše vybrané, s dropdown šipkou, kde by se dalo zvolit po dopravcích".
 * Hlavní část dělá to nejčastější (všechno vybrané), šipka nabízí výběr.
 */
export type SplitItem = DropItem | { nadpis: string } | null | false;

export default function SplitMenu({ label, icon, onClick, disabled, busy, items, tip, menuTip, badge, tone = '', className = '' }: {
  label: ReactNode;
  icon?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Běží: místo ikony točítko, hlavní část nejde stisknout */
  busy?: boolean;
  items: SplitItem[];
  tip?: string;
  menuTip?: string;
  badge?: ReactNode;
  /** Barva: '' (obyčejné), 'accent' (hlavní akce) */
  tone?: '' | 'accent';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const list = items.filter(Boolean) as (DropItem | { nadpis: string })[];
  return (
    <div className={`sm ${tone} ${open ? 'open' : ''} ${className}`} ref={box}>
      <button className="sm-main" onClick={onClick} disabled={disabled || busy} data-tip={tip}>
        {busy ? <span className="spinner-inline" /> : icon ? <Icon name={icon} size={12} /> : null}
        <span className="sm-label">{label}</span>
        {badge}
      </button>
      <button className="sm-arrow" onClick={() => setOpen(v => !v)} aria-expanded={open}
        aria-label={menuTip ?? 'Další možnosti'} data-tip={menuTip}>
        <Icon name="chevDown" size={12} />
      </button>
      {open && (
        <div className="dm-pop right sm-pop" role="menu">
          {list.map((item, i) => 'nadpis' in item
            ? <div key={`n${i}`} className="sm-nadpis">{item.nadpis}</div>
            : (
              <button key={`${item.label}-${i}`} role="menuitem" disabled={item.disabled}
                className={`dm-item${item.danger ? ' danger' : ''}`}
                onClick={() => { setOpen(false); item.onClick(); }}>
                {item.icon && <Icon name={item.icon} size={14} />}
                <span>
                  <b>{item.label}</b>
                  {item.hint && <small>{item.hint}</small>}
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
