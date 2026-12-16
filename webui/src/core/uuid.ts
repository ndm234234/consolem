/** UUID v4. Свой, а не `crypto.randomUUID`: того нет на странице, открытой по HTTP не с этого компьютера. */
export function uuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte, i) => {
    if (i === 6) return (byte & 0x0f) | 0x40; // версия 4
    if (i === 8) return (byte & 0x3f) | 0x80; // вариант RFC 9562
    return byte;
  })
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
