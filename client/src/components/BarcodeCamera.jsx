// Reads product barcodes with the camera. The reader library loads only when this opens.
import { useEffect, useRef } from 'react';

export default function BarcodeCamera({ onCode, onError }) {
  const video = useRef(null);
  const handler = useRef(onCode);
  handler.current = onCode;

  useEffect(() => {
    let controls, stopped = false, last = '', at = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return onError('The camera needs HTTPS. Type the barcode instead.');
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        const c = await new BrowserMultiFormatReader().decodeFromConstraints(
          { video: { facingMode: 'environment' } }, video.current,
          (result) => {
            const code = result?.getText();
            // The camera sees the same label many times a second; count it once every two seconds.
            if (!code || (code === last && Date.now() - at < 2000)) return;
            last = code; at = Date.now();
            handler.current(code);
          });
        stopped ? c.stop() : (controls = c);
      } catch { onError('The camera is not available. Allow it, or type the barcode instead.'); }
    })();
    return () => { stopped = true; controls?.stop(); };
  }, []);

  return <div className="viewfinder"><video ref={video} className="scan-video" playsInline muted /></div>;
}
