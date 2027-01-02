import test from "node:test";
import assert from "node:assert/strict";
import { mismatch, numberWords, readDictionary, spokenText } from "./spoken.mjs";

test("numbers are read as a person says them", () => {
  const vi = { 0: "không", 5: "năm", 10: "mười", 15: "mười lăm", 21: "hai mươi mốt", 30: "ba mươi", 96: "chín mươi sáu", 105: "một trăm lẻ năm", 120: "một trăm hai mươi", 2026: "hai nghìn không trăm hai mươi sáu" };
  const en = { 0: "zero", 15: "fifteen", 21: "twenty-one", 30: "thirty", 96: "ninety-six", 105: "one hundred five", 120: "one hundred twenty", 2026: "two thousand twenty-six" };
  for (const [n, words] of Object.entries(vi)) assert.equal(numberWords(Number(n), "vi"), words);
  for (const [n, words] of Object.entries(en)) assert.equal(numberWords(Number(n), "en"), words);
});

test("written text becomes spoken text, and captions keep theirs", () => {
  assert.equal(spokenText("Mình đạt *96%* và dư khoảng 10–15 phút.", "vi"), "Mình đạt chín mươi sáu phần trăm và dư khoảng mười đến mười lăm phút.");
  assert.equal(spokenText("Terminal 1, Terminal 2 and 1.5 GB", "en"), "Terminal one, Terminal two and one point five GB");
  assert.equal(spokenText("1,200 pods & 3 nodes", "en"), "one thousand two hundred pods and three nodes");
  assert.equal(spokenText("kubectl on CKAD", "en"), "kube control on C K A D");
});

test("thousands and decimals follow the language", () => {
  assert.equal(spokenText("1.000 pod, 12.500 đồng", "vi"), "một nghìn pod, mười hai nghìn năm trăm đồng");
  assert.equal(spokenText("3,5 phút, Kubernetes 1.33", "vi"), "ba phẩy năm phút, Kubernetes một phẩy ba ba");
  assert.equal(spokenText("1.500.000 đồng", "vi"), "một triệu năm trăm nghìn đồng");
  assert.equal(spokenText("1.000.005 và 1.000.500", "vi"), "một triệu không nghìn không trăm lẻ năm và một triệu không nghìn năm trăm");
  assert.equal(spokenText("2.000.000.000 đồng", "vi"), "hai tỷ đồng");
  assert.equal(spokenText("3,5-4,5 phút, 1.000–2.000 pod", "vi"), "ba phẩy năm đến bốn phẩy năm phút, một nghìn đến hai nghìn pod");
  assert.equal(spokenText("1.5-2.5 GB", "en"), "one point five to two point five GB");
  assert.equal(spokenText("1,000,000 pods, 1.125 GB", "en"), "one million pods, one point one two five GB");
  assert.equal(spokenText("1,234.56", "en"), "one thousand two hundred thirty-four point five six");
  assert.equal(spokenText("version 1.33.2", "en"), "version one point three three point two");
  assert.equal(spokenText("1, 2, 3", "vi"), "một, hai, ba");
});

test("a name is replaced only where it stands alone, and the longer name wins", () => {
  const dictionary = [["Node.js", "node J S"], ["CKAD", "C K A D"], ["CKA", "C K A"]];
  assert.equal(spokenText("CKAD, CKA. Node.js, mockaCKAb", "en", dictionary), "C K A D, C K A. node J S, mockaCKAb");
});

test("every name of the two dictionaries has a reading", () => {
  for (const lang of ["en", "vi"]) for (const pair of readDictionary(lang)) assert.ok(pair.length === 2 && pair.every(Boolean), pair.join());
});

test("the comparison forgives spelling, not missing words", () => {
  assert.equal(mismatch("ninety-six percent", "96%.", "en"), 0);
  assert.ok(mismatch("I opened three terminals", "I opened three terminals and used them", "en") > 0.2);
  assert.ok(mismatch("Nhưng mình không làm ngay", "Nhưng mình", "vi") > 0.4);
  assert.equal(mismatch("abc", "", "en"), 1);
});
