// Mirrored from the shipped package so the server and browser bind the same bytes.
export const builtins = {
  "station.night": {
    "type": "image",
    "file": "station.webp",
    "sha256": "b0e47b0183eb5f79b5ba5bd49ec9e00e1989a1e91ac65859819725839e001180"
  },
  "platform.night": {
    "type": "image",
    "file": "platform.webp",
    "sha256": "aa01026c0fa9cdf26b632f87326f271bff51fecce30b91ecf825fb5e2efc8697"
  },
  "xia.quiet": {
    "type": "image",
    "file": "xia.webp",
    "sha256": "dc92bc3186803a3334c8f08b329f8f97c442a1869d33788dbd9627b326519836"
  },
  "xia.smile": {
    "type": "image",
    "file": "smile.webp",
    "sha256": "fdd2aa026be66dfbc9a596c9e2892651e67a2ac6e73c8ec7492d698fc5b72eff"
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
  },
  "xia.blush": {
    "type": "image",
    "file": "blush.webp",
    "sha256": "416d5ca07fb0f0b15a76d340e96913fdd2626334c07f95f32cc7eef1b57d3fa7"
  },
  "classroom.sunset": {
    "type": "image",
    "file": "classroom.webp",
    "sha256": "08abca010ebcee3dc9c0db96d9e91e3953183d4304467924f5b48d7eb225af4a"
  }
} as const;
export const bundledUrl = (file: string) => `/galgame/last-train/${file}`;
export const SOUND_URLS = Object.fromEntries(Object.entries(builtins).filter(([, a]) => a.type === 'audio').map(([key, a]) => [key, bundledUrl(a.file)]));
