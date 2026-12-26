// Keep-style Note Colors & Scenic Illustrated Backgrounds for SheetKeep
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SheetKeepThemes = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  // Exact mapping to SheetKeep backend keys while presenting Keep-style pastel palette in the editor sheet
  const SHEET_COLORS = [
    {
      key: "white",
      label: "Default",
      isNone: true,
      swatchLight: "#FFFFFF",
      swatchDark: "#1A2234",
      pageBgLight: "#EEF2F6",
      pageBgDark: "#111827",
      barBgLight: "rgba(218, 232, 246, 0.86)",
      barBgDark: "rgba(22, 30, 46, 0.90)",
      sheetBgLight: "#CFE2F6",
      sheetBgDark: "#1B2436",
      pillBgLight: "rgba(255, 255, 255, 0.52)",
      pillBgDark: "rgba(255, 255, 255, 0.08)",
      textLight: "#1B2026",
      textDark: "#F1F5F9"
    },
    {
      key: "coral",
      label: "Coral",
      swatchLight: "#FAAFA8",
      swatchDark: "#77172E",
      pageBgLight: "#FAAFA8",
      pageBgDark: "#431823",
      barBgLight: "rgba(241, 152, 145, 0.88)",
      barBgDark: "rgba(67, 24, 35, 0.90)",
      sheetBgLight: "#FBE3E0",
      sheetBgDark: "#3B1922",
      pillBgLight: "rgba(255, 255, 255, 0.42)",
      pillBgDark: "rgba(255, 255, 255, 0.10)",
      textLight: "#1F1718",
      textDark: "#FFF1F2"
    },
    {
      key: "yellow",
      label: "Peach",
      swatchLight: "#F39F76",
      swatchDark: "#692B17",
      pageBgLight: "#F8D59B",
      pageBgDark: "#3B2814",
      barBgLight: "rgba(235, 198, 134, 0.88)",
      barBgDark: "rgba(59, 40, 20, 0.90)",
      sheetBgLight: "#FDEBD0",
      sheetBgDark: "#332312",
      pillBgLight: "rgba(255, 255, 255, 0.44)",
      pillBgDark: "rgba(255, 255, 255, 0.10)",
      textLight: "#211B12",
      textDark: "#FEF3C7"
    },
    {
      key: "mint",
      label: "Mint",
      swatchLight: "#E2F6D3",
      swatchDark: "#0B3B2E",
      pageBgLight: "#D7F0DC",
      pageBgDark: "#122B24",
      barBgLight: "rgba(186, 224, 195, 0.88)",
      barBgDark: "rgba(18, 43, 36, 0.90)",
      sheetBgLight: "#E4F6E8",
      sheetBgDark: "#132922",
      pillBgLight: "rgba(255, 255, 255, 0.46)",
      pillBgDark: "rgba(255, 255, 255, 0.10)",
      textLight: "#15231B",
      textDark: "#ECFDF5"
    },
    {
      key: "sky",
      label: "Seafoam",
      swatchLight: "#B4DDD3",
      swatchDark: "#0D3A45",
      pageBgLight: "#C2E4E1",
      pageBgDark: "#102833",
      barBgLight: "rgba(167, 214, 211, 0.88)",
      barBgDark: "rgba(16, 40, 51, 0.90)",
      sheetBgLight: "#D8F0EE",
      sheetBgDark: "#112832",
      pillBgLight: "rgba(255, 255, 255, 0.46)",
      pillBgDark: "rgba(255, 255, 255, 0.10)",
      textLight: "#122325",
      textDark: "#E0F2FE"
    },
    {
      key: "indigo",
      label: "Dusk Blue",
      swatchLight: "#D4E4ED",
      swatchDark: "#1F2647",
      pageBgLight: "#D4E4F4",
      pageBgDark: "#1B213D",
      barBgLight: "rgba(186, 212, 238, 0.88)",
      barBgDark: "rgba(27, 33, 61, 0.90)",
      sheetBgLight: "#DCEAF8",
      sheetBgDark: "#1B233F",
      pillBgLight: "rgba(255, 255, 255, 0.48)",
      pillBgDark: "rgba(255, 255, 255, 0.10)",
      textLight: "#16202E",
      textDark: "#EEF2FF"
    }
  ];

  // Crisp inline-SVG data URLs matching the exact scenic backgrounds shown in the reference screenshots
  function makeSvgDataUrl(svg) {
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  const SUNSET_ARCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMax slice">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#C4D4DC"/>
        <stop offset="68%" stop-color="#CDDCE3"/>
        <stop offset="86%" stop-color="#E7E7DE"/>
        <stop offset="100%" stop-color="#F2EAE0"/>
      </linearGradient>
    </defs>
    <rect width="420" height="760" fill="url(#sky)"/>
    <g transform="translate(150 676)">
      <circle r="192" fill="#EC9A68"/>
      <circle r="168" fill="#EE9E6D" stroke="#F6C8A4" stroke-width="2" stroke-opacity="0.55"/>
      <circle r="144" fill="#F0A373" stroke="#F8D2B4" stroke-width="2" stroke-opacity="0.58"/>
      <circle r="120" fill="#F2AB7E" stroke="#FADBC2" stroke-width="2" stroke-opacity="0.6"/>
      <circle r="96" fill="#F5B890" stroke="#FDE5D2" stroke-width="2" stroke-opacity="0.62"/>
      <circle r="72" fill="#F7EAD8"/>
      <circle r="3" cy="-8" fill="#EC9A68"/>
    </g>
    <rect y="646" width="420" height="114" fill="#9DC4DF" fill-opacity="0.72"/>
    <rect x="82" y="646" width="112" height="114" fill="#C9DDEA" fill-opacity="0.45"/>
  </svg>`;

  const SUNSET_ARCH_THUMB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
    <rect width="80" height="80" fill="#C5D9E6"/>
    <circle cx="44" cy="54" r="30" fill="#EC9A68"/>
    <circle cx="44" cy="54" r="24" fill="#F0A87A" stroke="#F9DEC8" stroke-width="1.2"/>
    <circle cx="44" cy="54" r="18" fill="#F4B78F" stroke="#FCE7D5" stroke-width="1.2"/>
    <circle cx="44" cy="54" r="11" fill="#F7EAD8"/>
    <rect y="54" width="80" height="26" fill="#9FC5DE" fill-opacity="0.82"/>
    <rect x="18" y="54" width="32" height="26" fill="#DCEAF4" fill-opacity="0.65"/>
  </svg>`;

  const BEACH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMax slice">
    <rect width="420" height="760" fill="#CFE7EC"/>
    <rect y="560" width="420" height="200" fill="#89C9D6" fill-opacity="0.58"/>
    <rect y="630" width="420" height="130" fill="#F2E4C9" fill-opacity="0.85"/>
    <g transform="translate(275 560) rotate(-8)">
      <rect x="-4" y="-5" width="8" height="150" rx="4" fill="#5A7E75"/>
      <path d="M-92,0 A92,62 0 0 1 92,0 Z" fill="#F6F2EA"/>
      <path d="M-92,0 A92,62 0 0 1 -46,-54 L0,0 Z" fill="#DC6F42"/>
      <path d="M-46,-54 A92,62 0 0 1 0,-62 L0,0 Z" fill="#F6F2EA"/>
      <path d="M0,-62 A92,62 0 0 1 46,-54 L0,0 Z" fill="#DC6F42"/>
      <path d="M46,-54 A92,62 0 0 1 92,0 L0,0 Z" fill="#E89263"/>
    </g>
  </svg>`;

  const BEACH_THUMB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
    <rect width="80" height="80" fill="#CFE7EC"/>
    <rect y="50" width="80" height="30" fill="#86C8D6"/>
    <rect x="38" y="34" width="4" height="46" rx="2" fill="#4E7368"/>
    <path d="M8,38 A32,22 0 0 1 72,38 Z" fill="#F7F3EC"/>
    <path d="M8,38 A32,22 0 0 1 26,18 L40,38 Z" fill="#D96B3E"/>
    <path d="M40,16 A32,22 0 0 1 56,19 L40,38 Z" fill="#D96B3E"/>
    <path d="M56,19 A32,22 0 0 1 72,38 Z" fill="#E69265"/>
  </svg>`;

  const GROCERIES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMax slice">
    <rect width="420" height="760" fill="#F6C8A5"/>
    <g transform="translate(270 605)">
      <path d="M-24,48 L-10,-8 L14,-8 L22,48 Z" fill="#9BB598"/>
      <circle cx="-26" cy="-18" r="30" fill="#8DA98A"/>
      <circle cx="8" cy="-30" r="34" fill="#97B494"/>
      <circle cx="34" cy="-10" r="24" fill="#7F9B7C"/>
      <circle cx="-86" cy="24" r="24" fill="#EA7B60"/>
      <path d="M-92,0 L-86,8 L-80,0" stroke="#7F9B7C" stroke-width="5" stroke-linecap="round"/>
    </g>
  </svg>`;

  const GROCERIES_THUMB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
    <rect width="80" height="80" fill="#F4C09B"/>
    <rect x="40" y="42" width="12" height="24" rx="4" fill="#8FB08D" transform="rotate(-12 46 54)"/>
    <circle cx="36" cy="34" r="14" fill="#8BA888"/>
    <circle cx="52" cy="30" r="13" fill="#9BB698"/>
    <circle cx="24" cy="48" r="9" fill="#E8785D"/>
  </svg>`;

  const PENCIL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMax slice">
    <rect width="420" height="760" fill="#FBE59F"/>
    <g transform="translate(285 620)">
      <polygon points="-24,140 -24,-30 24,-30 24,140" fill="#F3BA52"/>
      <polygon points="-24,-30 0,-96 24,-30" fill="#F7D8AE"/>
      <polygon points="-8,-74 0,-96 8,-74" fill="#8B6334"/>
      <path d="M-90,140 Q0,-40 120,40 L120,140 Z" fill="#F8D26E" fill-opacity="0.55"/>
    </g>
  </svg>`;

  const PENCIL_THUMB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
    <rect width="80" height="80" fill="#FCE59A"/>
    <path d="M22,8 Q22,52 40,68 Q58,52 58,8 Z" fill="#F7C75C"/>
    <path d="M26,42 L40,68 L54,42 Z" fill="#F8E2B8"/>
    <path d="M36,60 L40,68 L44,60 Z" fill="#9C6A2E"/>
  </svg>`;

  const FOREST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMax slice">
    <rect width="420" height="760" fill="#DCE9C8"/>
    <path d="M0,630 Q140,590 290,625 Q360,640 420,615 L420,760 L0,760 Z" fill="#A8C483"/>
    <g fill="#5B7850" fill-opacity="0.82">
      <rect x="64" y="545" width="8" height="100" rx="4"/>
      <rect x="132" y="560" width="7" height="90" rx="3.5"/>
      <rect x="290" y="540" width="8" height="110" rx="4"/>
      <rect x="355" y="555" width="7" height="95" rx="3.5"/>
    </g>
    <g fill="#8BB06E">
      <circle cx="68" cy="520" r="46"/>
      <circle cx="136" cy="535" r="40"/>
      <circle cx="294" cy="516" r="48"/>
      <circle cx="358" cy="530" r="42"/>
    </g>
  </svg>`;

  const FOREST_THUMB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
    <rect width="80" height="80" fill="#DCE9C8"/>
    <rect y="54" width="80" height="26" fill="#A7C281"/>
    <rect x="16" y="34" width="4" height="28" fill="#5D7850"/>
    <rect x="36" y="38" width="4" height="26" fill="#5D7850"/>
    <rect x="56" y="34" width="4" height="28" fill="#5D7850"/>
    <circle cx="18" cy="28" r="14" fill="#8BB06E"/>
    <circle cx="38" cy="30" r="15" fill="#9BBF7D"/>
    <circle cx="58" cy="26" r="14" fill="#80A463"/>
  </svg>`;

  const BACKGROUNDS = [
    {
      key: "none",
      label: "No background",
      isNone: true,
      url: "",
      thumbUrl: "",
      pageBg: "",
      barBg: "",
      sheetBg: "",
      textColor: ""
    },
    {
      key: "sunset_arch",
      label: "Sunset arch",
      url: makeSvgDataUrl(SUNSET_ARCH_SVG),
      thumbUrl: makeSvgDataUrl(SUNSET_ARCH_THUMB),
      pageBg: "#C4D4DC",
      barBg: "rgba(155, 192, 219, 0.72)",
      sheetBg: "#CFE2F6",
      textColor: "#1B2026"
    },
    {
      key: "beach",
      label: "Beach",
      url: makeSvgDataUrl(BEACH_SVG),
      thumbUrl: makeSvgDataUrl(BEACH_THUMB),
      pageBg: "#CFE7EC",
      barBg: "rgba(162, 212, 224, 0.76)",
      sheetBg: "#D8EEF3",
      textColor: "#152529"
    },
    {
      key: "groceries",
      label: "Groceries",
      url: makeSvgDataUrl(GROCERIES_SVG),
      thumbUrl: makeSvgDataUrl(GROCERIES_THUMB),
      pageBg: "#F6C8A5",
      barBg: "rgba(235, 180, 140, 0.78)",
      sheetBg: "#FCE2CE",
      textColor: "#261B14"
    },
    {
      key: "notes_pencil",
      label: "Notes",
      url: makeSvgDataUrl(PENCIL_SVG),
      thumbUrl: makeSvgDataUrl(PENCIL_THUMB),
      pageBg: "#FBE59F",
      barBg: "rgba(236, 206, 122, 0.78)",
      sheetBg: "#FCF0C6",
      textColor: "#262010"
    },
    {
      key: "forest",
      label: "Forest",
      url: makeSvgDataUrl(FOREST_SVG),
      thumbUrl: makeSvgDataUrl(FOREST_THUMB),
      pageBg: "#DCE9C8",
      barBg: "rgba(182, 207, 152, 0.78)",
      sheetBg: "#E6F0D8",
      textColor: "#1B2415"
    }
  ];

  function getSheetColor(key) {
    const raw = String(key || "white").toLowerCase();
    return SHEET_COLORS.find((c) => c.key === raw) || SHEET_COLORS[0];
  }

  function getBackgroundTheme(key) {
    const raw = String(key || "none").toLowerCase();
    return BACKGROUNDS.find((b) => b.key === raw) || BACKGROUNDS[0];
  }

  return {
    SHEET_COLORS,
    BACKGROUNDS,
    getSheetColor,
    getBackgroundTheme
  };
});
