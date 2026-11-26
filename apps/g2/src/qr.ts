// QR code as an SVG string (qrcode-generator, MIT). Always dark on white, even in dark mode: inverted codes scan badly.
// The caller wraps it in an element with role="img" and a label; the library's own description element is removed.
import qrcode from "qrcode-generator";

export function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr
    .createSvgTag({ cellSize: 4, margin: 2, scalable: true })
    .replace(/<description[^>]*>.*?<\/description>/, "")
    .replace(/ role="img" aria-labelledby="[^"]*"/, "")
    .replace("<svg ", '<svg aria-hidden="true" ');
}
