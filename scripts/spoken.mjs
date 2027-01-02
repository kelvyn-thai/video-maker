// Turns written text into spoken text: technical names from languages/say-<lang>.txt, and numbers as words. Captions keep
// the written form. Also compares a transcript with what was meant.
import fs from "node:fs";
import path from "node:path";

const folder = path.resolve(import.meta.dirname, "../languages");
/** Lines of "written = spoken". Longer names come first, so that "Node.js" wins over "Node". */
export const readDictionary = (lang, file = path.join(folder, `say-${lang}.txt`)) => fs.readFileSync(file, "utf8").split("\n")
  .filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => l.split("=").map((s) => s.trim())).sort((a, b) => b[0].length - a[0].length);

const EN = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const VI = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

/** A whole number from 0 to 999999999 in words. */
export function numberWords(n, lang) {
  if (n >= 1e6) {
    const rest = n % 1e6;
    return `${numberWords(Math.floor(n / 1e6), lang)} ${lang === "vi" ? "triệu" : "million"}${rest ? ` ${numberWords(rest, lang)}` : ""}`;
  }
  if (n >= 1000) {
    const rest = n % 1000;
    const head = `${numberWords(Math.floor(n / 1000), lang)} ${lang === "vi" ? "nghìn" : "thousand"}`;
    return rest ? `${head} ${lang === "vi" && rest < 100 ? "không trăm " : ""}${lang === "vi" && rest < 10 ? "lẻ " : ""}${numberWords(rest, lang)}` : head;
  }
  if (n >= 100) {
    const rest = n % 100;
    const head = `${(lang === "vi" ? VI : EN)[Math.floor(n / 100)]} ${lang === "vi" ? "trăm" : "hundred"}`;
    return rest ? `${head} ${lang === "vi" && rest < 10 ? "lẻ " : ""}${numberWords(rest, lang)}` : head;
  }
  if (lang === "en") return n < 20 ? EN[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${EN[n % 10]}` : "");
  if (n < 10) return VI[n];
  const unit = n % 10;
  const ten = n < 20 ? "mười" : `${VI[Math.floor(n / 10)]} mươi`;
  // 15 and 25 say "lăm", 21 and above say "mốt".
  return unit ? `${ten} ${unit === 5 ? "lăm" : unit === 1 && n > 20 ? "mốt" : VI[unit]}` : ten;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What the voice should say for a written sentence. */
export function spokenText(text, lang, dictionary = readDictionary(lang)) {
  let out = text.replaceAll("*", "").normalize("NFC");
  for (const [written, spoken] of dictionary) {
    // Names made of letters must stand alone; "k8s" must not match inside another word.
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(written)}(?![\\p{L}\\p{N}])`, "giu"), spoken);
  }
  const words = (n) => numberWords(Number(n), lang);
  // 1,000 in English is 1.000 in Vietnamese, where a comma starts the decimals. Version numbers such as 1.33 stay decimals.
  const grouped = lang === "vi" ? /(?<![\d.,])[1-9]\d{0,2}(?:\.\d{3})+(?![\d.]*\d)/g : /(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?!,?\d)/g;
  const decimal = lang === "vi" ? /\d+(?:[.,]\d+)+/g : /\d+(?:\.\d+)+/g;
  return out
    .replace(grouped, (n) => n.replace(/[.,]/g, ""))
    .replace(/(\d+)\s*[–-]\s*(\d+)/g, (_, a, b) => `${words(a)} ${lang === "vi" ? "đến" : "to"} ${words(b)}`)
    .replace(decimal, (n) => n.split(/[.,]/).map((part, i) => (i ? [...part].map(words).join(" ") : words(part))).join(lang === "vi" ? " phẩy " : " point "))
    .replace(/\d+/g, (n) => (Number(n) < 1e9 ? words(n) : [...n].map(words).join(" ")))
    .replace(/\s*%/g, lang === "vi" ? " phần trăm" : " percent")
    .replace(/\s*(→|->)\s*/g, ", ").replace(/\s*&\s*/g, lang === "vi" ? " và " : " and ")
    .replace(/\s+/g, " ").trim();
}

/** Letters and numbers only, with numbers as words, so that "96%" and "ninety-six percent" compare as equal. */
const plain = (text, lang, dictionary) => spokenText(text, lang, dictionary).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

/**
 * How far a transcript is from what was meant: wrong, missing and extra letters as a share of the meant ones. Letters, not
 * words, because a name such as "kube control" can be written in several ways and still be said correctly.
 */
export function mismatch(meant, heard, lang, dictionary = readDictionary(lang)) {
  const [a, b] = [meant, heard].map((t) => plain(t, lang, dictionary).join(""));
  if (!a.length) return b.length ? 1 : 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] / a.length;
}
