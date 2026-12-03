/**
 * @jest-environment node
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

// Файлы из public лежат в корне сайта: BFF отдаёт сборку редактора с /
const PUBLIC = join(__dirname, '../../../../public');
const MANIFEST_URL = 'https://labkeeper.io/icons/site.webmanifest';

const servedFile = (url: string) =>
    join(PUBLIC, decodeURIComponent(new URL(url).pathname));

// GH-301: иконки манифеста указывали в корень сайта, а лежат в /icons, и браузер получал 404
test('каждая иконка манифеста PWA лежит по своему адресу', () => {
    const manifest = JSON.parse(
        readFileSync(servedFile(MANIFEST_URL), 'utf8')
    ) as { icons: { src: string }[] };

    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
        // путь считается от адреса манифеста, как это делает браузер
        expect(
            existsSync(servedFile(new URL(icon.src, MANIFEST_URL).href))
        ).toBe(true);
    }
});

// GH-301: браузеры и поисковики просят /favicon.ico, не читая <link rel="icon">
test('/favicon.ico отдаётся из корня сайта той же иконкой', () => {
    const root = servedFile('https://labkeeper.io/favicon.ico');
    expect(existsSync(root)).toBe(true);
    expect(readFileSync(root)).toEqual(
        readFileSync(servedFile('https://labkeeper.io/icons/favicon.ico'))
    );
});
