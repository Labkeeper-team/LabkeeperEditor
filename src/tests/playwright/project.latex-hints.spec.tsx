import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Program } from '../../model/domain.ts';
import { RouteSetup } from './mock.routeSetUp.tsx';

/**
 * GH-316: подсказки к частым ошибкам LaTeX в панели ошибок. Тексты ошибок
 * сняты с сервера сборки 03.12.2026
 */

const uuid = '2cd18704-6c3f-48cb-96f1-9a923930f8cb';
const pdf = readFileSync(
    new URL('./fixtures/pdf-links-selection.pdf', import.meta.url)
);

test.use({ viewport: { width: 1360, height: 900 } });

const latexProgram = (...texts: string[]): Program => ({
    segments: texts.map((text, index) => ({
        id: index + 1,
        type: 'latex',
        text,
        parameters: { visible: true },
    })),
    parameters: { roundStrategy: 'noRound' },
});

const error = (latexErrorMessage: string, line = 0) => ({
    code: 700,
    payload: { segmentId: 1, line, latexErrorMessage },
});

/** Первая сборка отвечает ошибками, остальные удаются. Программы складывает */
async function openProject(
    page: Page,
    program: Program,
    firstErrors: ReturnType<typeof error>[],
    files: string[] = []
) {
    const builds: unknown[] = [];
    const routeSetup = new RouteSetup(page);
    await routeSetup.setupGetUserInfoRequest(true);
    await routeSetup.acceptCrossBorderConsentLocally();
    routeSetup.setupLatexProject();
    await routeSetup.setupGetProjectRequest(200, 'default', program);
    await routeSetup.setupGetAllProjectsRequest();
    await routeSetup.setupSaveProgramRequest();
    await routeSetup.setupListFilesCustom(
        files.map((fileName) => ({ fileName, url: `/files/${fileName}` }))
    );
    await routeSetup.setupAgentHistoryRequest([]);
    await routeSetup.setupAgentSocket([]);
    await page.route(`**/public/project/${uuid}/compile/pdf**`, (route) => {
        builds.push(route.request().url());
        return route.fulfill(
            builds.length === 1 && firstErrors.length
                ? {
                      status: 203,
                      json: {
                          errors: firstErrors,
                          unfinishedPdfUri: '/files/unfinished.pdf',
                      },
                  }
                : { json: { pdfUri: '/files/result.pdf' } }
        );
    });
    await page.route('**/files/*.pdf', (route) =>
        route.fulfill({ contentType: 'application/pdf', body: pdf })
    );
    await page.goto(`/project/${uuid}`);
    await expect(page.locator('#ide-segment-0 .cm-content')).toBeVisible({
        timeout: 20000,
    });
    await page.locator('.run-button').click();
    return { builds };
}

/** Строки редактора сегмента: так видно, что код поправлен */
const segmentLines = (page: Page, index: number) =>
    page.locator(`#ide-segment-${index} .cm-line`).allInnerTexts();

const hint = (page: Page, kind: string) =>
    page.locator(`.problem-viewer-hint[data-hint="${kind}"]`);

test('TikZ без пакета: кнопка ставит шапку с \\usepackage{tikz} и собирает заново', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\begin{tikzpicture}\n  \\draw (0,0) rectangle (1,1);\n\\end{tikzpicture}'
        ),
        [
            error('Undefined control sequence.', 1),
            error('LaTeX Error: Environment tikzpicture undefined.'),
        ]
    );

    await expect(hint(page, 'tikz_package_missing')).toContainText(
        'A TikZ picture needs \\usepackage{tikz} in the preamble'
    );
    await hint(page, 'tikz_package_missing')
        .getByRole('button', { name: 'Add \\usepackage{tikz}' })
        .click();

    await expect.poll(() => builds.length).toBe(2);
    // своей преамбулы не было: встали шапка с пакетом и концовка документа
    await expect
        .poll(() => segmentLines(page, 0))
        .toContain('\\usepackage{tikz}');
    const header = await segmentLines(page, 0);
    expect(header.indexOf('\\usepackage{tikz}')).toBe(
        header.indexOf('\\begin{document}') - 1
    );
    expect(await segmentLines(page, 1)).toContain('\\begin{tikzpicture}');
    expect(await segmentLines(page, 2)).toEqual(['\\end{document}']);
    await expect(hint(page, 'tikz_package_missing')).toHaveCount(0);
});

test('\\\\ перед [: кнопка ставит {} и собирает заново', async ({ page }) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\begin{document}\nЛисток\\\\[2026--2027 уч. г.]\n\\end{document}'
        ),
        [error('Illegal unit of measure (pt inserted).', 2)]
    );

    await expect(hint(page, 'bracket_after_line_break')).toContainText(
        'segment 1, line 3'
    );
    await hint(page, 'bracket_after_line_break')
        .locator('.problem-viewer-hint__fix')
        .click();

    await expect.poll(() => builds.length).toBe(2);
    expect(await segmentLines(page, 0)).toContain(
        'Листок\\\\{}[2026--2027 уч. г.]'
    );
});

test('второй документ: предупреждение и после чистой сборки', async ({
    page,
}) => {
    await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\begin{document}\nFirst.\n\\end{document}',
            '\\documentclass{article}\n\\begin{document}\nSecond is lost.\n\\end{document}'
        ),
        []
    );

    await expect(page.locator('.header-problem-title')).toContainText('(0)');
    await expect(hint(page, 'text_after_end_document')).toContainText(
        'will not get into the PDF'
    );
    // кнопки нет: какой документ нужен, решает человек
    await expect(
        hint(page, 'text_after_end_document').locator(
            '.problem-viewer-hint__fix'
        )
    ).toHaveCount(0);
});

test('вставка в LaTeX-сегмент заменяет неразрывные пробелы обычными', async ({
    page,
}) => {
    await openProject(
        page,
        latexProgram('\\begin{document}\n\\end{document}'),
        []
    );
    const editor = page.locator('#ide-segment-0 .cm-content');
    await editor.click();
    await page.keyboard.press('ControlOrMeta+End');

    await editor.evaluate((node) => {
        const data = new DataTransfer();
        data.setData(
            'text/plain',
            '\n\\begin{axis}[\u00a0\u00a0axis lines=middle]'
        );
        node.dispatchEvent(
            new ClipboardEvent('paste', {
                clipboardData: data,
                bubbles: true,
                cancelable: true,
            })
        );
    });

    await expect
        .poll(() => editor.evaluate((node) => (node as HTMLElement).innerText))
        .toContain('[  axis lines=middle]');
    expect(
        await editor.evaluate((node) => (node as HTMLElement).innerText)
    ).not.toMatch(/\u00a0/);
});

// GH-336: свой \Prob уже определён babel с опцией russian
test('макрос уже определён пакетом: кнопка ставит \\renewcommand и собирает заново', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\usepackage[russian]{babel}\n\\newcommand{\\Prob}{\\mathbb{P}}\n\\begin{document}\n$\\Prob(A)$\n\\end{document}'
        ),
        [error('LaTeX Error: Command \\Prob already defined.', 2)]
    );

    await expect(hint(page, 'command_already_defined')).toContainText(
        'A package already defines \\Prob (segment 1, line 3).'
    );
    await hint(page, 'command_already_defined')
        .getByRole('button', { name: 'Replace with \\renewcommand' })
        .click();

    await expect.poll(() => builds.length).toBe(2);
    await expect(hint(page, 'command_already_defined')).toHaveCount(0);
    expect((await segmentLines(page, 0))[2]).toBe(
        '\\renewcommand{\\Prob}{\\mathbb{P}}'
    );
});

// GH-328: класса вуза нет в проекте, кнопка открывает менеджер файлов
test('файла нет в проекте: кнопка открывает файлы, сборки нет', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\documentclass{mospolytech-report}\n\\begin{document}\nТекст\n\\end{document}'
        ),
        [error("LaTeX Error: File `mospolytech-report.cls' not found.", 0)]
    );

    await expect(hint(page, 'file_not_found')).toContainText(
        'The file mospolytech-report.cls is not in the project (segment 1, line 1).'
    );
    await hint(page, 'file_not_found')
        .getByRole('button', { name: 'Open files' })
        .click();

    await expect(page.getByText('Your files')).toBeVisible();
    expect(builds).toHaveLength(1);
});

// GH-328: сотни одинаковых ошибок идут одной строкой с числом повторов
test('одинаковые ошибки одного места идут одной строкой с числом', async ({
    page,
}) => {
    await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\begin{document}\nПривет\n\\end{document}'
        ),
        [
            error('LaTeX Error: Unicode character П (U+041F)', 2),
            error('Undefined control sequence.', 2),
            error('Undefined control sequence.', 2),
            error('Undefined control sequence.', 2),
        ]
    );

    // подсказка про кириллицу первой
    await expect(page.locator('.problem-viewer-hint').first()).toHaveAttribute(
        'data-hint',
        'cyrillic_without_t2a'
    );
    const repeated = page.locator('.error-item', {
        hasText: 'Undefined control sequence.',
    });
    await expect(repeated).toHaveCount(1);
    if (!(await repeated.isVisible())) {
        await page.locator('.header-problem-title').click();
    }
    await expect(repeated.locator('.error-item__count')).toHaveText('×3');
});

// GH-313: документ для pdfLaTeX под XeLaTeX теряет кириллицу
test('документ для pdfLaTeX под XeLaTeX: кнопка возвращает pdfLaTeX и собирает', async ({
    page,
}) => {
    const program = latexProgram(
        '\\documentclass{report}\n\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage[russian]{babel}\n\\begin{document}\nПривет\n\\end{document}'
    );
    program.parameters.latexCompiler = 'xelatex';
    const { builds } = await openProject(page, program, [
        error('Missing character: There is no П ("41F) in font larm1000.', 5),
    ]);

    await hint(page, 'back_to_pdflatex')
        .getByRole('button', { name: 'Switch back to pdfLaTeX' })
        .click();

    await expect.poll(() => builds.length).toBe(2);
    await page
        .locator('.code-settings-header-container .dropdown-menu-container')
        .first()
        .click();
    await expect(
        page.locator('.project-settings-dropdown .labkeeper-radio', {
            hasText: /^pdfLaTeX$/,
        })
    ).toHaveClass(/checked/);
});

// GH-313: polyglossia в преамбуле для pdfLaTeX: XeLaTeX не предлагаем
test('polyglossia в преамбуле для pdfLaTeX: вместо XeLaTeX кнопка ставит babel', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\documentclass{report}\n\\usepackage[T2A]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage{polyglossia}\n\\setdefaultlanguage{russian}\n\\begin{document}\nПривет\n\\end{document}'
        ),
        [
            error(
                'Package fontspec Error: The fontspec package requires either XeTeX or LuaTeX.',
                3
            ),
        ]
    );

    await expect(hint(page, 'polyglossia_with_pdflatex')).toBeVisible();
    await expect(
        page.getByRole('button', { name: 'Switch to XeLaTeX' })
    ).toHaveCount(0);

    await hint(page, 'polyglossia_with_pdflatex')
        .getByRole('button', { name: 'Replace with babel' })
        .click();

    await expect.poll(() => builds.length).toBe(2);
    const lines = await segmentLines(page, 0);
    expect(lines).toContain('\\usepackage[english,russian]{babel}');
    expect(lines.join('\n')).not.toContain('polyglossia');
});

// GH-340: картинка с другим расширением уже в проекте, кнопка меняет имя в коде
test('ненайденный файл: кнопка заменяет имя на файл проекта с другим расширением', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\n\\includegraphics{fig.png}\n\\end{document}'
        ),
        [
            error(
                "Package pdftex.def Error: File `fig.png' not found: using draft setting.",
                4
            ),
        ],
        ['fig.jpg']
    );

    await expect(hint(page, 'file_not_found')).toContainText('fig.png');
    await hint(page, 'file_not_found')
        .getByRole('button', { name: 'Replace with fig.jpg' })
        .click();

    await expect.poll(() => builds.length).toBe(2);
    expect(await segmentLines(page, 0)).toContain('\\includegraphics{fig.jpg}');
});

// GH-340: у незакрытого окружения кнопка дописывает \end
test('незакрытое окружение: кнопка дописывает \\end перед \\end{document}', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\begin{document}\n\\begin{itemize}\n\\item one\n\\end{document}'
        ),
        [
            error(
                'LaTeX Error: \\begin{itemize} on input line 3 ended by \\end{document}.',
                5
            ),
        ]
    );

    await hint(page, 'unclosed_environment')
        .getByRole('button', { name: 'Add \\end{itemize}' })
        .click();

    await expect.poll(() => builds.length).toBe(2);
    const lines = await segmentLines(page, 0);
    expect(lines.slice(-2)).toEqual(['\\end{itemize}', '\\end{document}']);
});

// GH-368: в свёрнутой панели от подсказки была видна одна строка с прокруткой:
// высота полосы считалась от панели, а та без списка ошибок низкая
test('a hint in the collapsed problems panel is shown whole, without its own scroll', async ({
    page,
}) => {
    await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\begin{document}\n\\begin{itemize}\n\\item a\n\\end{document}'
        ),
        [
            error(
                'LaTeX Error: \\begin{itemize} on input line 3 ended by \\end{document}.',
                4
            ),
            error('Emergency stop.', 4),
        ]
    );
    const panel = page.locator('.problem-viewer-hints');
    await expect(hint(page, 'unclosed_environment')).toBeVisible();
    const header = page.locator(
        '.labkeeper-problem-viewer-container .sector-header-container'
    );
    // список ошибок свёрнут или развёрнут: подсказка видна целиком в обоих
    for (let round = 0; round < 2; round++) {
        await expect
            .poll(() =>
                panel.evaluate((node) => node.scrollHeight - node.clientHeight)
            )
            .toBeLessThanOrEqual(1);
        await header.click();
    }
});

// GH-343: преамбулу приносит подключённый файл: подсказка называет его и открывает
test('a whole document included with \\input is named and opened from the hint', async ({
    page,
}) => {
    await page.route('**/files/final.tex', (route) =>
        route.fulfill({
            contentType: 'text/plain',
            body: '\\documentclass{article}\n\\begin{document}\nText\n\\end{document}',
        })
    );
    await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\begin{document}\nMain text\n\\input{final.tex}\n\\end{document}'
        ),
        [error('LaTeX Error: Can be used only in preamble.', 0)],
        ['final.tex']
    );

    const found = hint(page, 'full_document_input');
    await expect(found).toContainText('The file final.tex has a preamble');
    await found.getByRole('button', { name: 'Open final.tex' }).click();

    // у сегментов своя преамбула: второй документ не собрать, переносят только нужное
    await expect(page.locator('.tex-entry-note')).toContainText(
        'this file is a whole document with its own preamble'
    );
});

// GH-397: сборка удалась, а текст после 64,6% пропал из PDF без единой ошибки
test('голый % после числа: подсказка и после удачной сборки, кнопка ставит \\%', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram('Доля составила 64,6% от общего числа.'),
        []
    );
    await expect.poll(() => builds.length).toBe(1);

    await expect(hint(page, 'percent_comment')).toContainText(
        'A comment starts after % (segment 1, line 1)'
    );
    await hint(page, 'percent_comment')
        .getByRole('button', { name: 'Replace with \\%' })
        .click();

    await expect
        .poll(() => segmentLines(page, 0))
        .toEqual(['Доля составила 64,6\\% от общего числа.']);
    await expect(hint(page, 'percent_comment')).toHaveCount(0);
    // кнопка собирает заново, как и остальные
    await expect.poll(() => builds.length).toBe(2);
});

// GH-387: опечатку называет сервер, кнопка меняет её на известную команду
test('опечатка в команде: кнопка меняет \\aplha на \\alpha', async ({
    page,
}) => {
    await openProject(page, latexProgram('$R^{\\aplha + 1}$'), [
        error('Undefined control sequence: \\aplha', 0),
    ]);

    await expect(hint(page, 'command_typo')).toContainText(
        'Maybe it is a typo in \\alpha'
    );
    await hint(page, 'command_typo')
        .getByRole('button', { name: 'Replace with \\alpha' })
        .click();

    await expect
        .poll(() => segmentLines(page, 0))
        .toEqual(['$R^{\\alpha + 1}$']);
});

test('GH-416: текст изменён после сборки: подсказок по коду нет до пересборки', async ({
    page,
}) => {
    const { builds } = await openProject(page, latexProgram('Текст \\aplha'), [
        error('Undefined control sequence: \\aplha'),
    ]);
    await expect(hint(page, 'command_typo')).toBeVisible();

    // документ вставляют кусками: figure ещё не закрыт, но сборку уронил не он
    await page.locator('#ide-segment-0 .cm-content').click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.insertText('\n\\begin{figure}\nПодпись.\n');
    await expect(page.locator('#ide-segment-0')).toContainText('Подпись.');

    await expect(page.locator('.problem-viewer-hint')).toHaveCount(0);
    // ошибки прежней сборки на месте
    await expect(page.locator('.problem-list')).toContainText('aplha');

    await page.locator('.run-button').click();
    await expect.poll(() => builds.length).toBe(2);
});

test('GH-408: преамбула ниже текста: кнопка поднимает её и собирает заново', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\section{Text}',
            '\\documentclass{article}\n\\begin{document}\n\\end{document}'
        ),
        [
            error('Undefined control sequence: \\section'),
            error('LaTeX Error: Missing \\begin{document}.'),
        ]
    );

    await expect(page.locator('.problem-viewer-hint')).toHaveCount(1);
    await expect(hint(page, 'preamble_below_text')).toContainText(
        'Move segment 2 to the top'
    );
    await hint(page, 'preamble_below_text')
        .getByRole('button', { name: 'Move the preamble to the top' })
        .click();

    await expect.poll(() => builds.length).toBe(2);
    expect(await segmentLines(page, 0)).toEqual([
        '\\documentclass{article}',
        '\\begin{document}',
    ]);
    expect(await segmentLines(page, 1)).toEqual(['\\section{Text}']);
    expect(await segmentLines(page, 2)).toEqual(['\\end{document}']);
});

// GH-439: код в тексте виден сразу, а место ведёт к строке
test('код в подсказке моноширинный, а щелчок по месту ставит курсор на строку', async ({
    page,
}) => {
    await openProject(
        page,
        latexProgram(
            'Первый сегмент',
            '\\begin{itemize}\nТекст\n\\item A\n\\end{itemize}'
        ),
        [
            {
                code: 700,
                payload: {
                    segmentId: 2,
                    line: 2,
                    latexErrorMessage:
                        "LaTeX Error: Something's wrong--perhaps a missing \\item.",
                },
            },
        ]
    );
    const found = hint(page, 'text_before_item');
    const code = found.locator('code').first();
    await expect(code).toHaveText('\\item');
    await expect(code).toHaveCSS('font-family', 'monospace');

    await found.getByRole('button', { name: 'segment 2, line 2' }).click();
    await expect(page.locator('#ide-segment-1 .cm-content')).toBeFocused();
    await page.keyboard.type('X');
    await expect
        .poll(async () => (await segmentLines(page, 1))[1])
        .toBe('XТекст');
});

// GH-435: длинные подсказки и список ошибок вместе не отнимают у редактора экран
test('сотня символов и ошибок оставляет редактору больше половины экрана', async ({
    page,
}) => {
    const emoji = Array.from({ length: 79 }, (_, index) =>
        String.fromCodePoint(0x1f600 + index)
    );
    await openProject(
        page,
        latexProgram(`Текст ${emoji.join(' ')} 相 對`),
        [...emoji, '相', '對'].map((char) =>
            error(
                `LaTeX Error: Unicode character ${char} (U+${char.codePointAt(0)?.toString(16)})`
            )
        )
    );
    const found = hint(page, 'unicode_character');
    await expect(found).toContainText('fix 相 對 by hand');
    // список ошибок раскрыт сам: сборка с ошибками его открывает
    await expect(
        page.locator('.problem-list-container-expanded')
    ).toBeVisible();
    const editor = (await page.locator('.ide-container').boundingBox())!;
    expect(editor.height).toBeGreaterThan(900 / 2);
    // ошибки ниже подсказок достижимы той же прокруткой
    const last = page.locator('.error-item').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
});

// GH-428: сборка удачна, а текст после \\input пропал
test('\\end{document} в подключённом файле: подсказка после чистой сборки и полоса над файлом', async ({
    page,
}) => {
    await page.route('**/files/part.tex', (route) =>
        route.fulfill({
            contentType: 'text/plain',
            body: '\\usepackage{amsmath}\nText\n\\end{document}',
        })
    );
    await openProject(
        page,
        latexProgram('\\input{part.tex}\nContent after input'),
        [],
        ['part.tex']
    );
    const found = hint(page, 'included_end_document');
    await expect(found).toContainText(
        'The file part.tex has \\end{document} (segment 1, line 1)'
    );
    await found.getByRole('button', { name: 'Open part.tex' }).click();

    const note = page.locator('.tex-entry-note--partWithPreamble');
    await expect(note).toContainText(
        'nothing that follows \\input{part.tex} in the segments gets into the PDF'
    );
    await expect(note).toContainText('packages are loaded in the preamble');
});

// GH-415, пример 1
test('align внутри $$: кнопка убирает лишние $$ и собирает заново', async ({
    page,
}) => {
    const { builds } = await openProject(
        page,
        latexProgram(
            '\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\n$$\n\\begin{align*}\na &= b + c\n\\end{align*}\n$$\n\\end{document}'
        ),
        [
            error(
                "Package amsmath Error: Erroneous nesting of equation structures; trying to recover with `aligned'.",
                6
            ),
        ]
    );
    await hint(page, 'nested_display_math')
        .getByRole('button', { name: 'Remove $$' })
        .click();
    await expect.poll(() => builds.length).toBe(2);
    expect(await segmentLines(page, 0)).toEqual([
        '\\documentclass{article}',
        '\\usepackage{amsmath}',
        '\\begin{document}',
        '\\begin{align*}',
        'a &= b + c',
        '\\end{align*}',
        '\\end{document}',
    ]);
    await expect(page.locator('.problem-viewer-hint')).toHaveCount(0);
});
