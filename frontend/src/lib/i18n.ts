import type { Language } from "@/types/sardigo";

export const UI_TEXT: Record<
  Language,
  {
    tagline: string;
    heroDesc: string;
    originPlaceholder: string;
    destPlaceholder: string;
    gps: string;
    check: string;
    bike: string;
    walk: string;
    bus: string;
    departure: string;
    now: string;
    briefingTitle: string;
    whyScore: string;
    formulaNote: string;
    outfitTitle: string;
    loadDemoOutfit: string;
    videoTab: string;
    photoTab: string;
    voiceTab: string;
    tapMic: string;
    listening: string;
    analyzeVoice: string;
    detectedGarments: string;
    hiddenLayers: string;
    addItemPlaceholder: string;
    addBtn: string;
  }
> = {
  en: {
    tagline: "Winter Commute Advisor",
    heroDesc: "Check if your outfit can handle the cold & AQI before you leave.",
    originPlaceholder: "From (e.g. Salt Lake Sector V, Kolkata)",
    destPlaceholder: "To (e.g. Esplanade, Kolkata)",
    gps: "GPS",
    check: "Check",
    bike: "Bike/Scooty",
    walk: "Walk",
    bus: "Bus",
    departure: "Departure",
    now: "Now",
    briefingTitle: "Commute Briefing",
    whyScore: "Why this score? (Sources & Formula)",
    formulaNote:
      "Grounded in IMD fog visibility (<200m dense fog), US EPA AQI, wind-chill apparent temp, and civil twilight (±30m sunrise/sunset).",
    outfitTitle: "Check My Outfit",
    loadDemoOutfit: "Demo Outfit",
    videoTab: "3-5s Video",
    photoTab: "2-Photo",
    voiceTab: "Voice Note",
    tapMic: "Tap Mic",
    listening: "Listening...",
    analyzeVoice: "Add & Analyze Voice",
    detectedGarments: "Detected Garments",
    hiddenLayers: "Hidden Layers (1-tap)",
    addItemPlaceholder: "+ Add item (e.g. sweater)",
    addBtn: "Add",
  },
  hi: {
    tagline: "सर्दियों की यात्रा सलाहकार",
    heroDesc: "निकलने से पहले जांचें कि आपके कपड़े ठंड और AQI के लिए सही हैं या नहीं।",
    originPlaceholder: "कहाँ से (जैसे Noida Sector 18, Delhi)",
    destPlaceholder: "कहाँ तक (जैसे Connaught Place, Delhi)",
    gps: "GPS",
    check: "जांचें",
    bike: "बाइक/स्कूटी",
    walk: "पैदल",
    bus: "बस",
    departure: "निकलने का समय",
    now: "अभी",
    briefingTitle: "यात्रा सारांश",
    whyScore: "यह स्कोर क्यों? (स्रोत और फॉर्मूला)",
    formulaNote:
      "IMD कोहरा दृश्यता (<200m घना कोहरा), US EPA AQI, विंड-चिल तापमान और सूर्योदय/सूर्यास्त (±30m) पर आधारित।",
    outfitTitle: "अपने कपड़े जांचें",
    loadDemoOutfit: "डेमो कपड़े",
    videoTab: "3-5s वीडियो",
    photoTab: "2-फोटो",
    voiceTab: "वॉइस नोट",
    tapMic: "माइक दबाएं",
    listening: "सुन रहे हैं...",
    analyzeVoice: "आवाज़ जोड़ें और जांचें",
    detectedGarments: "पहचाने गए कपड़े",
    hiddenLayers: "अंदर की परतें (1-टैप)",
    addItemPlaceholder: "+ कपड़ा जोड़ें (जैसे sweater)",
    addBtn: "जोड़ें",
  },
  bn: {
    tagline: "শীতের যাতায়াত পরামর্শদাতা",
    heroDesc: "বেরোনোর আগে যাচাই করুন আপনার পোশাক ঠান্ডা ও AQI-এর জন্য যথেষ্ট কিনা।",
    originPlaceholder: "কোথা থেকে (যেমন Salt Lake Sector V, Kolkata)",
    destPlaceholder: "কোথায় যাবেন (যেমন Esplanade, Kolkata)",
    gps: "GPS",
    check: "যাচাই",
    bike: "বাইক/স্কুটি",
    walk: "হাঁটা",
    bus: "বাস",
    departure: "বেরোনোর সময়",
    now: "এখন",
    briefingTitle: "যাতায়াত সারসংক্ষেপ",
    whyScore: "এই স্কোর কেন? (উৎস ও ফর্মুলা)",
    formulaNote:
      "IMD কুয়াশা দৃশ্যমানতা (<200m ঘন কুয়াশা), US EPA AQI, উইন্ড-চিল তাপমাত্রা এবং সূর্যোদয়/সূর্যাস্ত (±30m)-এর উপর ভিত্তি করে।",
    outfitTitle: "পোশাক যাচাই করুন",
    loadDemoOutfit: "ডেমো পোশাক",
    videoTab: "3-5s ভিডিও",
    photoTab: "২-ছবি",
    voiceTab: "ভয়েস নোট",
    tapMic: "মাইক চাপুন",
    listening: "শুনছি...",
    analyzeVoice: "ভয়েস যোগ ও যাচাই করুন",
    detectedGarments: "শনাক্ত করা পোশাক",
    hiddenLayers: "ভেতরের স্তর (১-ট্যাপ)",
    addItemPlaceholder: "+ পোশাক যোগ করুন (যেমন sweater)",
    addBtn: "যোগ",
  },
};
