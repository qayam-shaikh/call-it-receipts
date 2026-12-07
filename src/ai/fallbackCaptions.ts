import type { Call } from "../engine/types";

const captions = {
  won: {
    safe: ["Called it. Calmly, like a professional.", "Bola tha na? Receipt dekh lo."],
    spicy: ["Spicy call, clean result. Frame this.", "Mirchi call, pakka result. Screenshot le lo."],
    moonshot: ["Nobody saw it coming. Except you.", "Kisi ko nahi pata tha. Sirf tumhe."],
  },
  lost: {
    safe: ["That was the easy one. Group chat has seen it.", "Itna aasaan tha yaar. Group ne dekh liya."],
    spicy: ["Brave call. The match had other plans.", "Himmat dikhai. Match ne alag plan banaya."],
    moonshot: ["Moonshot missed. Respect for aiming that high.", "Aim bada tha, result chhota. Respect."],
  },
};

function languageIndex(lang: Call["lang"]): number {
  return lang === "hinglish" ? 1 : 0;
}

export function fallbackCaption(
  call: Call,
  tone: Call["tone"],
  lang: Call["lang"],
): string {
  const lineIndex = languageIndex(lang);
  if (call.eval.status === "VOID") {
    return lang === "hinglish"
      ? "Match hi nahi hua. Receipt void."
      : "No result, no verdict. The receipt is void.";
  }
  if (call.eval.status === "LOST" && call.eval.nearMissBy !== undefined) {
    return lang === "hinglish"
      ? "Itna kareeb! Third umpire bhi confuse."
      : "So close the third umpire wants a look.";
  }
  if (call.eval.status === "WON" && call.eval.earlyByBalls !== undefined) {
    return lang === "hinglish"
      ? "Pehle hi bol diya, pehle hi hit. Gazab."
      : "Called it - and early. Show-off.";
  }
  const verdict = call.eval.status === "WON" ? "won" : "lost";
  const boldness = call.boldness.toLowerCase() as "safe" | "spicy" | "moonshot";
  return captions[verdict][boldness][lineIndex];
}
