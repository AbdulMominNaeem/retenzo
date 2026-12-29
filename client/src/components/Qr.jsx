import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export default function Qr({ value, size = 220 }) {
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(value, { width: size * 2, margin: 1 }).then(setSrc); }, [value, size]);
  return src ? <img className="qr" src={src} width={size} height={size} alt="QR code" /> : null;
}
