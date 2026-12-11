// Synthetic evidence only: no private conversations. Sharp is bundled as an optional Next.js dependency.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
await mkdir("public/fixtures", { recursive: true });
function make(dark, messages) {
  const color = dark ? { bg:"#111b21", header:"#20313a", a:"#22323b", b:"#145b49", text:"#f1f5f5", time:"#d1e2df", input:"#263840" } : { bg:"#e9eee5", header:"#075e54", a:"#ffffff", b:"#d8f5c7", text:"#182522", time:"#526a62", input:"#ffffff" };
  let y = 145;
  let bubbles = "";
  for (const { side, lines, time } of messages) {
    const width = Math.min(480, Math.max(190, Math.max(...lines.map(l => l.length)) * 15 + 56));
    const x = side === "left" ? 30 : 680 - width - 30;
    const height = lines.length * 36 + (time ? 35 : 20);
    bubbles += '<rect x="' + x + '" y="' + y + '" width="' + width + '" height="' + height + '" rx="14" fill="' + (side === "left" ? color.a : color.b) + '"/>';
    for (let i = 0; i < lines.length; i++) bubbles += '<text x="' + (x + 17) + '" y="' + (y + 31 + i * 36) + '" fill="' + color.text + '" font-size="27">' + lines[i] + '</text>';
    if (time) bubbles += '<text x="' + (side === "left" ? x + 17 : x + width - 76) + '" y="' + (y + height - 10) + '" font-size="18" fill="' + color.time + '">' + time + '</text>';
    y += height + 25;
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="680" height="930" viewBox="0 0 680 930"><rect width="680" height="930" fill="' + color.bg + '"/><rect width="680" height="100" fill="' + color.header + '"/><g font-family="Arial,sans-serif"><text x="30" y="62" fill="#ffffff" font-size="29" font-weight="bold">WhatsApp</text><text x="340" y="126" text-anchor="middle" font-size="18" fill="' + color.time + '">Today</text>' + bubbles + '<rect x="22" y="850" width="636" height="63" rx="30" fill="' + color.input + '"/><text x="55" y="888" font-size="24" fill="' + color.time + '">Type a message</text></g></svg>';
}
const messages = [
  { side:"left", lines:["Are we still meeting today?"], time:"10:12" },
  { side:"right", lines:["Yes, I thought we agreed", "to meet at the library."], time:"10:13" },
  { side:"left", lines:["I meant tomorrow."], time:"10:14" },
  { side:"right", lines:["Oh, I misunderstood."], time:"10:15" },
  { side:"left", lines:["No worries."], time:null },
  { side:"left", lines:["No worries."], time:null },
];
await sharp(Buffer.from(make(false, messages))).png().toFile("public/fixtures/sample-chat.png");
await sharp(Buffer.from(make(true, [...messages.slice(3), { side:"right", lines:["Thanks for clarifying."], time:"10:17" }]))).png().toFile("public/fixtures/sample-chat-dark.png");
