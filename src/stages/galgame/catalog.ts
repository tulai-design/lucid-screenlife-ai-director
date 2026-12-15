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
  },
  "rooftop.dusk": {
    "type": "image",
    "file": "rooftop.jpg",
    "sha256": "7b3f03571ccc8edd457187f6d8d26121d60bc229b9f890b832076db91d1556bf"
  },
  "hallway.sunset": {
    "type": "image",
    "file": "hallway-sunset.jpg",
    "sha256": "5f9a7098c45477909e9da9f7edbc92003e2620ce0e691f5fceff9fa4559d8ad5"
  },
  "rain.road": {
    "type": "image",
    "file": "rain-road.jpg",
    "sha256": "43f2258fea4fc3ae994efd9128f95929f7a108abd312ebb47b5552ed3c5ad89f"
  },
  "linwan.tease": {
    "type": "image",
    "file": "linwan-tease.png",
    "sha256": "b3201908f80046c2f70416eed05f9520b6b0bfde138d12d905d0f8da66c451dc"
  },
  "linwan.laugh": {
    "type": "image",
    "file": "linwan-laugh.png",
    "sha256": "50bbea505741162a31870edddbe36f05c996bb50185d483b85f4d70de963dd36"
  },
  "bgm.upbeat": {
    "type": "audio",
    "file": "bgm-upbeat.mp3",
    "sha256": "72a1c62f239033926425b07dde9b0cb192bd49430828a2d84ca14d75188640cc"
  },
  "bgm.sunset": {
    "type": "audio",
    "file": "bgm-sunset.mp3",
    "sha256": "0cae8df611785305eb62fc05e773e697ff80ca94bb5768594cd1b842a94e64f5"
  },
  "bgs.breeze": {
    "type": "audio",
    "file": "bgs-breeze.mp3",
    "sha256": "7233c0101e7dc212f370f825e8c34f174b40b200abc0fe46d96944136f4b6def"
  },
  "se.rewind": {
    "type": "audio",
    "file": "se-rewind.mp3",
    "sha256": "51724e426599b4616e2fb3d21e221753291e7601102db4d1f2849513adf67728"
  },
  "se.powerdown": {
    "type": "audio",
    "file": "se-powerdown.mp3",
    "sha256": "e6c8d04a7501866a4a65864096085dbf5b745aa9acbc3ebaa9547cf95ca5f659"
  },
  "se.chime": {
    "type": "audio",
    "file": "se-chime.mp3",
    "sha256": "37bff82fb724f800dc2787ba9d86ec2afeeae68b06346056a52ed19997ccf3d6"
  },
  "se.vibe": {
    "type": "audio",
    "file": "se-vibe.mp3",
    "sha256": "42bfe16dff4dc5cb0ec6b0eee647f0e882aa5aea01fd93837fe93ae698faa5c8"
  }
} as const;
export const bundledUrl = (file: string) => `/galgame/last-train/${file}`;
export const SOUND_URLS = Object.fromEntries(Object.entries(builtins).filter(([, a]) => a.type === 'audio').map(([key, a]) => [key, bundledUrl(a.file)]));
