import { useCallback, useEffect, useRef, useState } from 'react';

export type QrScannerProps = {
  onScan: (value: string) => void;
  disabled?: boolean;
};

export default function QrScanner({ onScan, disabled }: QrScannerProps) {
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const stop = useCallback(() => {
    setIsScanning(false);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => stop();
  }, [stop]);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setIsScanning(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível acessar a câmera.');
    }
  };

  const handleScan = useCallback(
    (value: string) => {
      onScan(value);
      stop();
    },
    [onScan, stop],
  );

  useEffect(() => {
    if (!isScanning || !videoRef.current) return;

    const video = videoRef.current;

    const detect = async () => {
      if (!isScanning) return;

      if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
        try {
          const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
          const barcodes = await detector.detect(video);
          const qr = (barcodes as Array<{ format: string; rawValue: string }>).find(
            (b) => b.format === 'qr_code',
          );
          if (qr && qr.rawValue) {
            handleScan(qr.rawValue);
            return;
          }
        } catch {
          // detector falhou, tenta no próximo frame
        }
      }

      rafRef.current = requestAnimationFrame(detect);
    };

    detect();
  }, [isScanning, handleScan]);

  if (disabled) return null;

  return (
    <div
      className="qr-scanner"
      style={{
        marginTop: '1rem',
        padding: '1rem',
        border: '1px dashed var(--border, #ccc)',
        borderRadius: '8px',
        background: 'var(--card, #fff)',
      }}
    >
      {error && (
        <div className="alert" role="alert" style={{ color: '#b00', marginBottom: '0.5rem' }}>
          {error}
        </div>
      )}

      {!isScanning ? (
        <button className="btn" type="button" onClick={start}>
          Iniciar câmera para escanear QR
        </button>
      ) : (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            style={{ width: '100%', maxWidth: '400px', background: '#000', borderRadius: '4px' }}
          />
          <p className="muted" style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
            Aponte a câmera para o QR Code do cartão do cliente.
          </p>
          <button className="btn ghost" type="button" onClick={stop} style={{ marginTop: '0.5rem' }}>
            Parar câmera
          </button>
        </>
      )}
    </div>
  );
}
