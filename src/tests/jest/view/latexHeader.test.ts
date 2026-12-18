import {
    latexFooterFor,
    latexHeaderDisplayFor,
    latexHeaderFor,
} from '../../../view/pages/project/editor/ide/segments/latex-boundary-card/latexHeader.ts';
import { EditorConfig } from '../../../model/domain.ts';

describe('latexHeaderFor', () => {
    test('a project without a compiler gets the pdfLaTeX header', () => {
        const header = latexHeaderFor(undefined);

        expect(header).toBe(latexHeaderFor('pdflatex'));
        expect(header).toContain('\\usepackage[T2A]{fontenc}');
        expect(header).toContain('\\usepackage[utf8]{inputenc}');
        expect(header).toContain('cmap');
        expect(header).not.toContain('fontspec');
        expect(header).not.toContain('Umathcode');
    });

    test('XeLaTeX header loads fontspec instead of pdfTeX-only packages', () => {
        const header = latexHeaderFor('xelatex');

        expect(header).toContain('\\usepackage{fontspec}');
        expect(header).toContain('\\setmainfont{CMU Serif}');
        expect(header).toContain('\\setsansfont{CMU Sans Serif}');
        expect(header).toContain('\\setmonofont{CMU Typewriter Text}');
        // Cyrillic letters in formulas come from the main font
        expect(header).toContain('\\Umathcode\\count255="7 \\symcyrletters');
        expect(header).not.toContain('fontenc');
        expect(header).not.toContain('inputenc');
        expect(header).not.toContain('cmap');
    });

    test('both headers keep the shared preamble', () => {
        for (const compiler of ['pdflatex', 'xelatex'] as const) {
            const header = latexHeaderFor(compiler);

            expect(
                header.startsWith('\\documentclass[a4paper,12pt]{article}')
            ).toBe(true);
            expect(header).toContain('\\usepackage[english,russian]{babel}');
            for (const name of [
                'booktabs',
                'geometry',
                'graphicx',
                'listings',
                'soul',
            ]) {
                expect(header).toContain(`\\usepackage{${name}}`);
            }
            expect(header.endsWith('\\begin{document}\n')).toBe(true);
        }
    });

    // GH-327: как в автопреамбуле сервера, иначе \hypersetup после карточки не собирается
    test('both headers load hyperref like the server auto-preamble', () => {
        for (const compiler of ['pdflatex', 'xelatex'] as const) {
            expect(latexHeaderFor(compiler)).toContain(
                '\\usepackage{hyperref}'
            );
        }
    });

    // GH-354: [H] и subfigure из готовых фрагментов собираются с карточкой
    test('both headers load float and subcaption like the server', () => {
        for (const compiler of ['pdflatex', 'xelatex'] as const) {
            const header = latexHeaderFor(compiler);
            expect(header).toContain('\\usepackage{float}');
            expect(header).toContain('\\usepackage{subcaption}');
        }
    });

    test('card text names fontspec only for XeLaTeX', () => {
        expect(latexHeaderDisplayFor('xelatex')).toContain('fontspec');
        expect(latexHeaderDisplayFor('pdflatex')).not.toContain('fontspec');
        expect(latexHeaderDisplayFor(undefined)).toBe(
            latexHeaderDisplayFor('pdflatex')
        );
    });
});

// GH-354: с сервера приходят свои преамбулы и концовка, и карточки берут их
describe('editor config from the server', () => {
    const config: EditorConfig = {
        latex: {
            preamble: {
                pdflatex:
                    '\\documentclass{article}\n% pdf\n\\begin{document}\n',
                xelatex: '\\documentclass{article}\n% xe\n\\begin{document}\n',
            },
            footer: '% end\n\\end{document}',
        },
    };

    test('the header follows the engine', () => {
        expect(latexHeaderFor(undefined, config)).toBe(
            config.latex.preamble.pdflatex
        );
        expect(latexHeaderFor('pdflatex', config)).toBe(
            config.latex.preamble.pdflatex
        );
        expect(latexHeaderFor('xelatex', config)).toBe(
            config.latex.preamble.xelatex
        );
    });

    test('the footer comes from the server, without it the own one', () => {
        expect(latexFooterFor(config)).toBe(config.latex.footer);
        expect(latexFooterFor(null)).toBe('\\end{document}');
    });
});
