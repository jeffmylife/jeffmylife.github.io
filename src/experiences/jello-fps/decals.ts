// Small monochrome atlas, rasterized only at initialization. The material
// shader supplies light, glass, scan lines and weathering.
export function makeDecals() {
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 1024;
  const c = sheet.getContext("2d")!;
  c.fillStyle = "white";
  c.textAlign = "center";
  c.textBaseline = "middle";

  function cell(n: number) {
    c.setTransform(1, 0, 0, 1, (n % 4) * 256 + 128, (n >> 2) * 256 + 128);
  }
  function label(text: string, y: number, size: number, weight = 700) {
    c.font = `${weight} ${size}px Arial, sans-serif`;
    c.fillText(text, 0, y, 238);
  }
  function mark() {
    for (let i = 0; i < 4; i++) {
      const x = i * 40 - 80;
      c.beginPath();
      c.moveTo(x - 24, -75);
      c.lineTo(x + 4, -75);
      c.lineTo(x + 42, 0);
      c.lineTo(x + 4, 75);
      c.lineTo(x - 24, 75);
      c.lineTo(x + 14, 0);
      c.fill();
    }
  }
  cell(0);
  label("A R C A D E", 6, 152);
  cell(1);
  label("COMMIT GATE", 8, 185);
  for (let i = 0; i < 3; i++) {
    cell(2 + i);
    label(`0${i + 1}`, -5, 197);
    c.fillRect(-103, 86, 206, 3);
    label("S E C T O R    /    0 9", 105, 15);
  }
  cell(5);
  mark();
  cell(6);
  label("S – 0 9", 5, 137);
  cell(7);
  label("S P L I T", -63, 33);
  for (let i = 0; i < 8; i++) c.fillRect(i * 27 - 106, -14, 21, 65);
  c.fillRect(-106, 71, 210, 4);
  cell(8);
  label("B A N K", 5, 138);
  cell(9);
  label("←   W A I S T", 5, 193);
  // Four bespoke billboards. White coverage becomes luminous ink.
  cell(10);
  for (let i = 0; i < 5; i++) {
    c.save();
    c.translate(0, -91 + i * 45);
    c.scale(1, 0.26);
    label("WAIST"[i], 8, 188, 900);
    c.restore();
  }
  cell(11);
  c.save();
  c.scale(1, 0.68);
  c.beginPath();
  c.arc(0, -30, 104, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 10; i++) c.clearRect(-108, -84 + i * 16, 216, 1 + i);
  c.restore();
  label("N I G H T   S H I F T", 88, 25);
  cell(12);
  c.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    const r = 103 - i * 11;
    c.beginPath();
    c.moveTo(-r, -55);
    c.lineTo(0, -109 + 7 * i);
    c.lineTo(r, -55);
    c.lineTo(0, 83 - 11 * i);
    c.closePath();
    c.stroke();
  }
  label("S T R A T A", 96, 27);
  cell(13);
  label("09", -39, 170, 900);
  label("D I S T R I C T", 48, 29);
  for (let i = 0; i < 29; i++) c.fillRect(-106 + i * 7.2, 77, 1 + ((i * 7) % 5), 24);
  return sheet;
}
