import { Icon } from '../ui.jsx';

export default function StampGrid({ stamps, required, logo }) {
  const columns = required <= 5 ? required : Math.min(5, Math.ceil(required / 2));
  return (
    <div className="stamp-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }} role="img" aria-label={`${stamps} of ${required} stamps`}>
      {Array.from({ length: required }, (_, i) => {
        const filled = i < stamps;
        return (
          // The key changes when a stamp is filled, so the new one plays its animation.
          <span key={`${i}-${filled}`} className={filled ? 'stamp filled' : i === required - 1 ? 'stamp prize' : 'stamp'}>
            {filled ? (logo ? <img src={logo} alt="" /> : <Icon name="cup" size={24} />) : i === required - 1 ? <Icon name="gift" size={22} /> : i + 1}
          </span>
        );
      })}
    </div>
  );
}
