"""Refresh the optional public page type subsets. Requires fonttools[woff]."""
from pathlib import Path
from fontTools import subset

root = Path(__file__).resolve().parents[2]
src = root / 'src'
fonts = root / 'public/fonts/frexsansgb'
sources = [
    src / 'branding.ts', src / 'seo/pages.ts', src / 'support/SupportPage.tsx',
    src / 'stages/SimulatorList.tsx', *src.glob('stages/*/manifest.ts'),
    src / 'studio/StudioDemo.tsx', src / 'studio/demoStory.ts',
    src / 'portfolio/works.ts', src / 'portfolio/storage.ts', *src.glob('portfolio/*.tsx'),
]
text = ''.join(sorted({char for file in sources for char in file.read_text(encoding='utf-8') if ord(char) > 127}))
for weight in ['Regular', 'Medium', 'SemiBold']:
    source, = fonts.glob(f'FrexSansGB_{weight}-*.woff2')
    subset.main([str(source), '--text=' + text, '--flavor=woff2', '--name-IDs=*',
                 '--name-languages=*', '--output-file=' + str(fonts / f'cinema-{weight}.woff2')])
