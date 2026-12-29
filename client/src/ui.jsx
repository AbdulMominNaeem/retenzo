// Small shared pieces: icons, bottom sheets, toasts, headings.
import { useEffect, useRef } from 'react';

const paths = {
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zm-7 10c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 010 7.5M18 15c2.5.6 4 2.6 4 6',
  scan: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M7 12h10',
  register: 'M5 9h14v11H5zM8 9V4h8v5M9 14h2M13 14h2M9 17h6',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  heart: 'M12 20s-8-4.6-8-10.5A4.5 4.5 0 0112 6a4.5 4.5 0 018 3.5C20 15.400 12 20 12 20z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  gift: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-2-5-8-3-5 0M12 7c2-5 8-3 5 0',
  store: 'M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9c0 3.500 5 3.500 5 0 0 3.500 6 3.500 6 0 0 3.500 5 3.500 5 0M10 20v-5h4v5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5',
  logout: 'M9 4H5v16h4M15 8l4 4-4 4M19 12H9',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
  moon: 'M20 14.500A8 8 0 019.500 4 8 8 0 1020 14.500z',
  check: 'M5 13l4 4L19 7',
  chevron: 'M9 6l6 6-6 6',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  cup: 'M5 8h11v6a5 5 0 01-5 5h-1a5 5 0 01-5-5zM16 10h1.500a2.500 2.500 0 010 5H16M8 2v3M12 2v3',
};

export function Icon({ name, size = 22 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

// Slides up from the bottom on phones, centred dialog on wider screens.
export function Sheet({ open, onClose, title, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onClose={() => open && onClose()} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div className="sheet-inner">
          <header className="sheet-head"><h3>{title}</h3><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
          <div className="sheet-body">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export function Toast({ message, error, onClose }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onClose, error ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  return <div className={error ? 'toast error' : 'toast'} role={error ? 'alert' : 'status'} onClick={onClose}>{!error && <Icon name="check" size={18} />}<span>{message}</span></div>;
}

export function PageHead({ title, sub, children }) {
  return <header className="page-heading"><div><h2>{title}</h2>{sub && <p className="mute">{sub}</p>}</div>{children && <div className="page-actions">{children}</div>}</header>;
}

export function Loading() {
  return <div className="loading-inline"><span className="loader" />Loading…</div>;
}

// Tap-to-choose instead of a dropdown. options: [value, text, disabled?]
export function Choice({ label, options, value, onChange, stacked }) {
  return (
    <div className="field" role="group" aria-label={label}>
      {label && <span>{label}</span>}
      <div className={stacked ? 'choices stacked' : 'choices'}>
        {options.map(([v, text, disabled]) => <button type="button" key={v} disabled={disabled} aria-pressed={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{text}</button>)}
      </div>
    </div>
  );
}

export function Stepper({ label, value, onChange, min = 0, max = 999, step = 1 }) {
  const set = (n) => onChange(Math.min(max, Math.max(min, n)));
  return (
    <div className="counter" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="stepper">
        <button type="button" className="ghost" aria-label={`Less: ${label}`} disabled={Number(value) <= min} onClick={() => set(Number(value) - step)}><Icon name="minus" size={18} /></button>
        <b>{value}</b>
        <button type="button" className="ghost" aria-label={`More: ${label}`} disabled={Number(value) >= max} onClick={() => set(Number(value) + step)}><Icon name="plus" size={18} /></button>
      </div>
    </div>
  );
}

// The restaurant's logo, or the Retenzo mark for accounts without one.
export function BrandMark({ restaurant }) {
  return restaurant?.logo
    ? <img className="brand-mark logo" src={restaurant.logo} alt="" />
    : <span className="brand-mark">{(restaurant?.name || 'Retenzo').slice(0, 1).toUpperCase()}</span>;
}
