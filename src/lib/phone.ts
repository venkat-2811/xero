// First digit (zero) of each script people here may type numbers in: Arabic, Persian, Hindi, Bengali, Punjabi,
// Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam, and full-width.
const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xff10];

/** Any way of writing an Indian number → its 10 digits. Returns "" if it isn't one. */
export function cleanPhone(input: string) {
  const digits = [...input]
    .map((c) => {
      const code = c.codePointAt(0)!;
      const zero = ZEROS.find((z) => code >= z && code <= z + 9);
      return zero === undefined ? c : String(code - zero);
    })
    .join("")
    .replace(/[^0-9]/g, "")
    .replace(/^0+/, "") // 093472… and 0091…
    .replace(/^91(?=\d{10}$)/, ""); // +91
  return digits.length === 10 ? digits : "";
}
