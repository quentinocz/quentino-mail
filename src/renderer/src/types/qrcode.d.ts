/** Jen to, co okno z knihovny qrcode používá: mřížku pro kreslení na plátno (štítky produktů) */
declare module 'qrcode' {
  interface QRCodeModules { size: number; data: Uint8Array }
  interface QRCodeObject { modules: QRCodeModules }
  const QRCode: {
    create(text: string, options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }): QRCodeObject;
  };
  export default QRCode;
}
