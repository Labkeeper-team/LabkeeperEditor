import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { lowerClassStaticBlocks } from './scripts/vite/lowerClassStaticBlocks.ts';
import { guardRegexLookbehind } from './scripts/vite/guardRegexLookbehind.ts';

const DEFAULT_MAJOR = '4';
const DEFAULT_MINOR = '';

function readCliArg(name: string): string | undefined {
    const prefix = `${name}=`;
    const withEquals = process.argv.find((arg) => arg.startsWith(prefix));
    if (withEquals) {
        return withEquals.slice(prefix.length);
    }

    const index = process.argv.indexOf(name);
    if (index !== -1) {
        return process.argv[index + 1];
    }

    return undefined;
}

function resolveBuildVersion(): { major: string; minor: string } {
    const revision = readCliArg('--build-version')?.trim() || '';

    let major = DEFAULT_MAJOR;
    let minor = DEFAULT_MINOR;

    if (revision && revision.includes('.')) {
        const parts = revision.split('.');
        major = parts[0] || DEFAULT_MAJOR;
        minor = parts.slice(1).join('.') || DEFAULT_MINOR;
    }

    return { major, minor };
}

export default defineConfig(() => {
    const { major, minor } = resolveBuildVersion();

    return {
        plugins: [
            react(),
            svgr(),
            lowerClassStaticBlocks(),
            guardRegexLookbehind(),
            viteStaticCopy({
                targets: [
                    {
                        src: 'node_modules/mathjax/es5/**/*',
                        dest: 'mathjax',
                        rename: { stripBase: 3 },
                    },
                    // GH-419: декодеры картинок, шрифты и таблицы символов pdf.js.
                    // Браузер качает их, только когда они нужны документу
                    ...['wasm', 'cmaps', 'standard_fonts', 'iccs'].map(
                        (folder) => ({
                            src: `node_modules/pdfjs-dist/${folder}/*`,
                            dest: `pdfjs/${folder}`,
                            rename: { stripBase: 3 },
                        })
                    ),
                ],
            }),
        ],
        // воркер pdf.js собирается отдельно, и старым браузерам нужно то же самое
        worker: {
            plugins: () => [lowerClassStaticBlocks(), guardRegexLookbehind()],
        },
        resolve: {
            dedupe: ['react', 'react-dom'],
        },
        optimizeDeps: {
            // эти пакеты нужны только воркерам, их сканер Vite не видит, и первый запуск воркера на холодном сервере перезагружал все открытые страницы
            include: ['nspell', 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'],
        },
        server: {
            port: 3000,
        },
        define: {
            __BUILD_INFO__: JSON.stringify({ major, minor }),
        },
        css: {
            preprocessorOptions: {
                scss: {
                    api: 'modern-compiler',
                },
            },
        },
    };
});
