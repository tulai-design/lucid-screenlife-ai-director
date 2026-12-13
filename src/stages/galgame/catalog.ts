// Mirrored from the shipped package so the server and browser bind the same bytes.
export const builtins = {
  "station.night": {
    "type": "image",
    "file": "station.webp",
    "sha256": "023c29e34115b98405e44761bbfc5f462dbfd1bae62df777d53cf191370bf07b"
  },
  "platform.night": {
    "type": "image",
    "file": "platform.webp",
    "sha256": "aa01026c0fa9cdf26b632f87326f271bff51fecce30b91ecf825fb5e2efc8697"
  },
  "xia.quiet": {
    "type": "image",
    "file": "xia.webp",
    "sha256": "9860c51b25fabe89693c319a916dc4db537b7c9e2aff633fe5f9058f46569740"
  },
  "xia.smile": {
    "type": "image",
    "file": "smile.webp",
    "sha256": "f57a3575dcb079eb8ee104f0c8b44238d42f631373fcfa8d647994838cb8511a"
  },
  "rain": {
    "type": "audio",
    "file": "rain.mp3",
    "sha256": "cb9d07d1639bf240c267d4ec0b7e20659f10b5cc7b51bbaf8f5810737758acc2"
  },
  "bell": {
    "type": "audio",
    "file": "bell.mp3",
    "sha256": "2f9412fa18d0514907e5577ff1ed5ba29f15617d40c1b397bbecce63454f59c3"
  },
  "piano": {
    "type": "audio",
    "file": "piano.mp3",
    "sha256": "4166f188b33fe8f18d92595bc0cf3733d768a474ccf7a141e7ed918efec91ff7"
  },
  "mask.ripple": {
    "type": "image",
    "file": "ripple.png",
    "sha256": "5576ad484cfc691c1aee9edb006839c996d705158ba025a2676598f19685a893"
  }
} as const;
export const bundledUrl = (file: string) => `/galgame/last-train/${file}`;
export const SOUND_URLS = Object.fromEntries(Object.entries(builtins).filter(([, a]) => a.type === 'audio').map(([key, a]) => [key, bundledUrl(a.file)]));
