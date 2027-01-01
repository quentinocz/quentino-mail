import { useState } from 'react';
import Icon from './Icon';
import type { ChatWaiting } from '@shared/types';
import type { Workspace, AiTool } from './WorkspaceSwitch';
import { nastroje } from './WorkspaceSwitch';
import { Sheet, SheetActions } from './Sheet';

const TABS: { id: Workspace | 'funcs'; icon: string; label: string }[] = [
  { id: 'mail', icon: 'mail', label: 'Pošta' },
  { id: 'chat', icon: 'chat', label: 'Chat' },
  { id: 'funcs', icon: 'sliders', label: 'Funkce' }
];

/** Co k sobě patří při práci — ne podle toho, čím to běží */
const SKUPINY: { nazev: string; id: AiTool[] }[] = [
  { nazev: 'Objednávky a sklad', id: ['packing', 'zasilky', 'catalog', 'vyfotit'] },
  { nazev: 'Obsah', id: ['instagram', 'schvaleni', 'reviews'] },
  { nazev: 'Čísla', id: ['digest', 'ads'] }
];
const KRATCE: Partial<Record<AiTool, string>> = {
  packing: 'Balení', catalog: 'Katalog a sklad', schvaleni: 'Ke schválení', reviews: 'Recenze'
};

/**
 * Spodní přepínač prostorů pro telefon.
 *
 * Na iPhonu je horní část obrazovky daleko od palce, proto hlavní navigace
 * patří dolů — stejně jako ji mají systémové aplikace. Lišta si sama nechá
 * místo na spodní ovládací proužek (`env(safe-area-inset-bottom)`), takže
 * o ni tlačítka nezavadí.
 *
 * Třetí místo nepatří jednomu prostoru, ale **všemu ostatnímu**: sociálním
 * sítím, přehledu dne, balení, katalogu. Dřív tam byl jen Instagram a zbytek
 * se schovával v zásuvce pod složkami — o dvě klepnutí dál, než má být, a
 * nebylo o tom vidět, že to existuje.
 */
export default function MobileTabs({ current, onChange, onAiTool, activeTool, onSettings, chatUnread, chatCeka }: {
  current: Workspace;
  onChange: (w: Workspace) => void;
  /** Otevření nástroje z nabídky Funkce */
  onAiTool?: (tool: AiTool) => void;
  /** Který nástroj je zrovna otevřený — kvůli zvýraznění lišty */
  activeTool?: AiTool;
  onSettings?: () => void;
  chatUnread?: number;
  /** Kdo čeká na odpověď — na telefonu musí být vidět i bez otevření chatu. */
  chatCeka?: ChatWaiting | null;
}) {
  const [funcs, setFuncs] = useState(false);
  // Sociální sítě jsou taky „funkce", takže při nich svítí třetí místo
  const funcsActive = current === 'instagram' || !!activeTool;

  return (
    <>
      <nav className="m-tabs" role="tablist">
        {TABS.map(tab => {
          const active = tab.id === 'funcs' ? funcsActive : current === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              className={active ? 'active' : ''}
              onClick={() => {
                if (tab.id === 'funcs') { setFuncs(true); return; }
                if (current !== tab.id) onChange(tab.id as Workspace);
              }}
            >
              <span className="m-tab-icon">
                <Icon name={tab.icon} size={22} />
                {/*
                  * Odznak svítí i u přečtené, ale nezodpovězené zprávy.
                  * Počítat jen nepřečtené znamenalo, že po otevření zprávy
                  * zhasl — a zákazník přitom čekal dál.
                  */}
                {tab.id === 'chat' && (chatUnread || chatCeka?.pocet) ? (
                  <span className={`m-tab-badge ${chatCeka?.pocet ? 'ceka' : ''}`}>
                    {(chatUnread || chatCeka?.pocet || 0) > 9 ? '9+' : (chatUnread || chatCeka?.pocet)}
                  </span>
                ) : null}
              </span>
              <span className="m-tab-label">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {funcs && (
        <Sheet title="Funkce" onClose={() => setFuncs(false)}>
          {SKUPINY.map(s => (
            <div key={s.nazev}>
              <div className="fn-skupina">{s.nazev}</div>
              <div className="fn-mrizka">
                {s.id.map(id => nastroje(true).find(t => t.id === id)).filter(t => !!t).map(tool => (
                  <button key={tool!.id}
                    className={`fn-dlazdice ${(tool!.id === 'instagram' ? current === 'instagram' : activeTool === tool!.id) ? 'on' : ''}`}
                    onClick={() => { setFuncs(false); onAiTool?.(tool!.id); }}>
                    <span style={{ color: tool!.color, lineHeight: 0 }}><Icon name={tool!.icon} size={24} /></span>
                    {KRATCE[tool!.id] ?? tool!.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="fn-nastaveni">
            <SheetActions onDone={() => setFuncs(false)} actions={[
              { icon: 'settings', label: 'Nastavení', hint: 'Účty, tisk, upozornění, AI, záloha', onClick: () => onSettings?.() }
            ]} />
          </div>
        </Sheet>
      )}
    </>
  );
}
